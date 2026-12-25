package com.shakilpay.connect;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.List;
import java.util.concurrent.TimeUnit;

public final class PaymentHeartbeatWorker extends Worker {
    private static final String PERIODIC = "shakil-pay-connection-heartbeat";

    public PaymentHeartbeatWorker(@NonNull Context context, @NonNull WorkerParameters parameters) {
        super(context, parameters);
    }

    @NonNull @Override public Result doWork() {
        Context ctx = getApplicationContext();
        List<PaymentStore.StoreAccount> stores = PaymentStore.getStores(ctx);
        boolean anyRetryable = false;

        for (PaymentStore.StoreAccount store : stores) {
            if (!store.enabled) continue;
            PaymentSmsClient.ForwardOutcome res = PaymentSmsClient.heartbeat(ctx, store);
            PaymentStore.recordStoreHeartbeat(ctx, store.id, res.ok, res.ok ? "" : res.summary);
            if (!res.ok && res.retryable) anyRetryable = true;
        }

        if (PaymentQueueStore.countPending(ctx) > 0) {
            PaymentSmsWorker.enqueueNow(ctx);
        }
        PaymentSyncService.refreshIfRunning(ctx);
        return anyRetryable ? Result.retry() : Result.success();
    }

    static void setEnabled(Context context, boolean enabled) {
        WorkManager manager = WorkManager.getInstance(context.getApplicationContext());
        if (!enabled) {
            manager.cancelUniqueWork(PERIODIC);
            manager.cancelUniqueWork(PERIODIC + "-now");
            return;
        }
        Constraints constraints = new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
        OneTimeWorkRequest now = new OneTimeWorkRequest.Builder(PaymentHeartbeatWorker.class).setConstraints(constraints).build();
        PeriodicWorkRequest periodic = new PeriodicWorkRequest.Builder(PaymentHeartbeatWorker.class, 15, TimeUnit.MINUTES).setConstraints(constraints).build();
        manager.enqueueUniqueWork(PERIODIC + "-now", ExistingWorkPolicy.REPLACE, now);
        manager.enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.UPDATE, periodic);
    }
}
