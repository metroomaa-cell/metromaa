package com.shakilpay.connect;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.List;
import java.util.concurrent.TimeUnit;

public final class PaymentSmsWorker extends Worker {
    private static final String UNIQUE_QUEUE_WORK = "shakil-pay-sms-queue-drain";

    public PaymentSmsWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    static void enqueueNow(Context context) {
        Constraints network = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(PaymentSmsWorker.class)
                .setConstraints(network)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS)
                .build();
        WorkManager.getInstance(context.getApplicationContext())
                .enqueueUniqueWork(UNIQUE_QUEUE_WORK, ExistingWorkPolicy.APPEND_OR_REPLACE, req);
    }

    @NonNull @Override public Result doWork() {
        Context ctx = getApplicationContext();
        List<PaymentQueueStore.QueueItem> all = PaymentQueueStore.getAll(ctx);
        boolean anyRetryable = false;

        for (PaymentQueueStore.QueueItem item : all) {
            if (!PaymentQueueStore.STATE_PENDING.equals(item.state)) continue;
            PaymentStore.StoreAccount store = PaymentStore.getStoreById(ctx, item.storeId);
            if (store == null) {
                PaymentQueueStore.markSynced(ctx, item);
                continue;
            }
            if (!store.enabled) continue;

            PaymentSmsClient.ForwardOutcome out = PaymentSmsClient.forward(ctx, store, item);
            if (out.ok) {
                PaymentQueueStore.markSynced(ctx, item);
                PaymentStore.recordStoreSyncSuccess(ctx, store.id);
                PaymentStore.addLog(ctx, store.host(), "ok", out.summary);
            } else if (out.retryable) {
                anyRetryable = true;
                PaymentQueueStore.markAttemptError(ctx, item.id, out.summary, false);
                PaymentStore.recordStoreFailure(ctx, store.id, out.summary);
                PaymentStore.addLog(ctx, store.host(), "warn", out.summary);
            } else {
                PaymentQueueStore.markAttemptError(ctx, item.id, out.summary, true);
                PaymentStore.recordStoreFailure(ctx, store.id, out.summary);
                PaymentStore.addLog(ctx, store.host(), "error", out.summary);
            }
        }

        PaymentSyncService.refreshIfRunning(ctx);
        return anyRetryable ? Result.retry() : Result.success();
    }
}
