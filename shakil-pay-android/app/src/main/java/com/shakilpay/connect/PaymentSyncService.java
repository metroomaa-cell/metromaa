package com.shakilpay.connect;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import java.text.DateFormat;
import java.util.Date;

public final class PaymentSyncService extends Service {
    private static final String CHANNEL_ID = "shakil_pay_bg_sync";
    private static final int NOTIF_ID = 4102;
    private static final String ACTION_REFRESH = "com.shakilpay.connect.REFRESH_SYNC_NOTIF";
    private static volatile boolean running = false;

    static void syncServiceState(Context context, boolean shouldRun) {
        Context app = context.getApplicationContext();
        if (!shouldRun) {
            if (running) {
                try { app.stopService(new Intent(app, PaymentSyncService.class)); } catch (Exception ignored) {}
            }
            return;
        }
        Intent intent = new Intent(app, PaymentSyncService.class);
        intent.setAction(ACTION_REFRESH);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) app.startForegroundService(intent);
            else app.startService(intent);
        } catch (Exception ignored) {
            // Android 12+ background start restrictions: WorkManager continues safely in background
        }
    }

    static void refreshIfRunning(Context context) {
        if (!running) return;
        try {
            NotificationManager nm = (NotificationManager) context.getApplicationContext().getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(NOTIF_ID, buildNotification(context.getApplicationContext()));
        } catch (Exception ignored) {}
    }

    @Override public void onCreate() {
        super.onCreate();
        ensureChannel(this);
        running = true;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notification = buildNotification(this);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIF_ID, notification);
        }
        return START_STICKY;
    }

    @Override public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    private static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Payment SMS Background Sync",
                NotificationManager.IMPORTANCE_LOW
        );
        ch.setDescription("Visible status while Shakil Pay Connect listens for bKash/Nagad/Rocket SMS");
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
    }

    private static Notification buildNotification(Context ctx) {
        boolean en = "en".equals(PaymentStore.getLanguage(ctx));
        int activeStores = PaymentStore.countEnabledStores(ctx);
        int pending = PaymentQueueStore.countPending(ctx);
        int failed = PaymentQueueStore.countFailed(ctx);
        long last = PaymentStore.getLastSyncAt(ctx);
        String lastStr = last > 0 ? DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(last)) : (en ? "None" : "এখনো না");

        String title = en
                ? ("Shakil Pay Active · " + activeStores + " store(s)")
                : ("Shakil Pay চালু · " + activeStores + "টি স্টোর");
        String body = en
                ? ("Pending: " + pending + " · Failed: " + failed + " · Last sync: " + lastStr)
                : ("পেন্ডিং: " + pending + " · ব্যর্থ: " + failed + " · শেষ সিঙ্ক: " + lastStr);

        Intent open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? (PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent contentIntent = PendingIntent.getActivity(ctx, 0, open, piFlags);

        Notification.Builder b = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(ctx, CHANNEL_ID)
                : new Notification.Builder(ctx);
        return b.setContentTitle(title)
                .setContentText(body)
                .setSmallIcon(R.drawable.ic_shakil_pay)
                .setOngoing(true)
                .setContentIntent(contentIntent)
                .build();
    }
}
