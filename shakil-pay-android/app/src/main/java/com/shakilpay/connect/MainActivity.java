package com.shakilpay.connect;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;

import java.text.DateFormat;
import java.util.Date;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int REQ_SMS = 42;
    private static final int REQ_NOTIF = 43;

    private static final int BG = Color.rgb(245, 247, 251);
    private static final int NAVY = Color.rgb(28, 43, 72);
    private static final int BLUE = Color.rgb(44, 82, 168);
    private static final int GREEN = Color.rgb(22, 138, 86);
    private static final int AMBER = Color.rgb(180, 110, 20);
    private static final int RED = Color.rgb(185, 55, 55);
    private static final int MUTED = Color.rgb(108, 122, 144);
    private static final int BORDER = Color.rgb(226, 232, 242);

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable updateCheckLoop = new Runnable() {
        @Override public void run() {
            AppUpdateManager.checkForUpdate(MainActivity.this);
            main.postDelayed(this, 5L * 60L * 1000L);
        }
    };
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private LinearLayout root;
    private boolean awaitingEnableAfterSmsPerm;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(BG);
        getWindow().setNavigationBarColor(Color.WHITE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
            );
        }
        renderScreen();
        main.postDelayed(updateCheckLoop, 1800L);
    }

    @Override protected void onResume() {
        super.onResume();
        if (root != null) renderScreen();
        AppUpdateManager.onResume(this);
        main.removeCallbacks(updateCheckLoop);
        main.postDelayed(updateCheckLoop, 5000L);
    }

    @Override protected void onPause() {
        main.removeCallbacks(updateCheckLoop);
        super.onPause();
    }

    private boolean isEn() {
        return "en".equals(PaymentStore.getLanguage(this));
    }

    private String t(String bn, String en) {
        return isEn() ? en : bn;
    }

    private void renderScreen() {
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(BG);

        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(16), dp(16), dp(16), dp(28));
        scroll.addView(root);
        setContentView(scroll);

        boolean smsGranted = checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED;
        boolean notifGranted = Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        boolean batteryFree = isIgnoringBatteryOptimizations();
        List<PaymentStore.StoreAccount> stores = PaymentStore.getStores(this);
        int enabledStores = PaymentStore.countEnabledStores(this);
        int pendingCount = PaymentQueueStore.countPending(this);
        int failedCount = PaymentQueueStore.countFailed(this);
        boolean masterOn = PaymentStore.isSyncEnabled(this);
        boolean activeBg = masterOn && smsGranted && enabledStores > 0;

        PaymentHeartbeatWorker.setEnabled(this, activeBg);
        PaymentSyncService.syncServiceState(this, activeBg);

        // 1. HEADER + LANGUAGE SWITCH
        LinearLayout header = row();
        header.setGravity(Gravity.CENTER_VERTICAL);
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.ic_shakil_pay);
        header.addView(logo, new LinearLayout.LayoutParams(dp(40), dp(40)));

        LinearLayout titleCol = column();
        titleCol.setPadding(dp(10), 0, 0, 0);
        titleCol.addView(text("Shakil Pay Connect", 17, NAVY, true));
        titleCol.addView(text(t("মাল্টি-ডোমেইন পেমেন্ট SMS সিঙ্ক", "Multi-Domain Payment SMS Sync"), 10, MUTED, true));
        header.addView(titleCol, new LinearLayout.LayoutParams(0, -2, 1));

        Button langBtn = smallButton(isEn() ? "বাংলা" : "EN", Color.WHITE, BLUE, BORDER);
        langBtn.setOnClickListener(v -> {
            PaymentStore.setLanguage(this, isEn() ? "bn" : "en");
            renderScreen();
        });
        header.addView(langBtn);
        root.addView(header);
        root.addView(space(14));

        // 2. HOME SUMMARY DASHBOARD CARD
        LinearLayout home = card();
        LinearLayout homeTop = row();
        homeTop.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout masterCopy = column();
        masterCopy.addView(text(t("ব্যাকগ্রাউন্ড পেমেন্ট সিঙ্ক", "Background Payment Sync"), 13, NAVY, true));
        masterCopy.addView(text(
                activeBg
                        ? t("● চালু আছে (নোটিফিকেশনে লাইভ স্ট্যাটাস দেখাবে)", "● Active (visible foreground status running)")
                        : t("বন্ধ আছে · স্টোর ও পারমিশন চালু করুন", "Paused · enable a store & SMS permission"),
                10,
                activeBg ? GREEN : MUTED,
                true
        ));
        homeTop.addView(masterCopy, new LinearLayout.LayoutParams(0, -2, 1));

        Switch masterSwitch = new Switch(this);
        masterSwitch.setChecked(masterOn);
        masterSwitch.setOnCheckedChangeListener((b, checked) -> {
            if (checked) enableMasterSync();
            else {
                PaymentStore.setSyncEnabled(this, false);
                renderScreen();
            }
        });
        homeTop.addView(masterSwitch);
        home.addView(homeTop);

        // 3 Metric Boxes: Connected | Pending | Failed
        LinearLayout stats = row();
        stats.setPadding(0, dp(12), 0, 0);
        stats.addView(statBox(String.valueOf(enabledStores) + "/" + stores.size(), t("সংযুক্ত স্টোর", "Stores"), BLUE), weightParams(1, 0, 6));
        stats.addView(statBox(String.valueOf(pendingCount), t("পেন্ডিং", "Pending"), pendingCount > 0 ? AMBER : NAVY), weightParams(1, 3, 3));
        stats.addView(statBox(String.valueOf(failedCount), t("ব্যর্থ", "Failed"), failedCount > 0 ? RED : GREEN), weightParams(1, 6, 0));
        home.addView(stats);

        long lastSync = PaymentStore.getLastSyncAt(this);
        String lastSyncStr = lastSync > 0
                ? DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(new Date(lastSync))
                : t("এখনো হয়নি", "Not yet");
        addTop(home, text(t("সর্বশেষ সফল সিঙ্ক: ", "Last successful sync: ") + lastSyncStr, 10, MUTED, false), 10);

        if (failedCount > 0 || pendingCount > 0) {
            Button retryBtn = primaryButton(
                    failedCount > 0
                            ? t("↻ ব্যর্থ সিঙ্ক আবার চেষ্টা করুন (" + failedCount + ")", "↻ Retry Failed Sync (" + failedCount + ")")
                            : t("↻ পেন্ডিং কিউ এখনই সিঙ্ক করুন (" + pendingCount + ")", "↻ Sync Pending Queue Now (" + pendingCount + ")"),
                    failedCount > 0 ? RED : AMBER
            );
            retryBtn.setOnClickListener(v -> {
                int requeued = PaymentQueueStore.retryAllFailed(this);
                PaymentSmsWorker.enqueueNow(this);
                Toast.makeText(this, t("পুনরায় সিঙ্ক শুরু হয়েছে (" + Math.max(requeued, pendingCount) + ")", "Sync queued (" + Math.max(requeued, pendingCount) + ")"), Toast.LENGTH_SHORT).show();
                renderScreen();
            });
            home.addView(retryBtn, topParams(10));
        }
        root.addView(home);
        root.addView(space(12));

        // 3. CONNECTED STORES (MULTI-DOMAIN)
        LinearLayout storesCard = card();
        LinearLayout storesHead = row();
        storesHead.setGravity(Gravity.CENTER_VERTICAL);
        storesHead.addView(text(t("সংযুক্ত স্টোরসমূহ", "Connected Stores"), 13, NAVY, true), new LinearLayout.LayoutParams(0, -2, 1));
        Button addStoreBtn = smallButton(t("+ QR দিয়ে স্টোর যোগ", "+ Add Store (QR)"), BLUE, Color.WHITE, BLUE);
        addStoreBtn.setOnClickListener(v -> launchQrScanner());
        storesHead.addView(addStoreBtn);
        storesCard.addView(storesHead);

        if (stores.isEmpty()) {
            addTop(storesCard, text(
                    t("কোনো স্টোর যুক্ত নেই। আপনার অ্যাডমিন প্যানেলের Payment Gateways থেকে QR কোড তৈরি করে স্ক্যান করুন।",
                            "No store connected yet. Generate a QR code from your store Admin → Payment Gateways and scan it."),
                    11, MUTED, false), 10);
        } else {
            for (PaymentStore.StoreAccount s : stores) {
                storesCard.addView(buildStoreRow(s), topParams(10));
            }
        }
        root.addView(storesCard);
        root.addView(space(12));

        // 4. SETUP CHECKLIST & PERMISSION EXPLANATIONS
        LinearLayout setup = card();
        setup.addView(text(t("সেটআপ চেকলিস্ট ও পারমিশন", "Setup Checklist & Permissions"), 13, NAVY, true));
        addTop(setup, text(
                t("পেমেন্ট SMS নিরাপদে ও নির্ভরযোগ্যভাবে যাচাই করার জন্য নিচের ধাপগুলো সবুজ রাখুন:",
                        "Keep these checks green for reliable background payment sync:"),
                10, MUTED, false), 4);

        setup.addView(checkRow(
                smsGranted,
                t("SMS পারমিশন (আবশ্যক)", "SMS Permission (Required)"),
                t("শুধু bKash, Nagad ও Rocket লেনদেনের SMS পড়ে TrxID যাচাই করতে লাগে।", "Needed only to read bKash, Nagad & Rocket TrxID SMS."),
                t("অনুমতি দিন", "Allow"),
                () -> requestPermissions(new String[]{Manifest.permission.RECEIVE_SMS}, REQ_SMS)
        ), topParams(10));

        setup.addView(checkRow(
                notifGranted,
                t("নোটিফিকেশন পারমিশন", "Notification Permission"),
                t("অ্যাপ বন্ধ/স্লিপ থাকলেও ব্যাকগ্রাউন্ড সিঙ্ক চালু আছে তা দেখানোর জন্য।", "Shows visible background sync status while app is closed or sleeping."),
                t("চালু করুন", "Enable"),
                () -> {
                    if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF);
                }
        ), topParams(8));

        setup.addView(checkRow(
                batteryFree,
                t("ব্যাটারি Unrestricted", "Battery Unrestricted"),
                t("ফোন লক থাকলেও যেন Android ব্যাকগ্রাউন্ড সিঙ্ক বন্ধ না করে দেয়।", "Prevents Android from pausing background sync during sleep."),
                t("সেটিংস", "Settings"),
                this::openBatterySettings
        ), topParams(8));

        root.addView(setup);
        root.addView(space(12));

        // 5. SANITIZED SYNC LOGS (ZERO SECRETS)
        LinearLayout logsCard = card();
        LinearLayout logsHead = row();
        logsHead.setGravity(Gravity.CENTER_VERTICAL);
        logsHead.addView(text(t("সাম্প্রতিক সিঙ্ক লগ", "Recent Sync Logs"), 13, NAVY, true), new LinearLayout.LayoutParams(0, -2, 1));
        Button clearLogsBtn = smallButton(t("মুছুন", "Clear"), Color.WHITE, MUTED, BORDER);
        clearLogsBtn.setOnClickListener(v -> { PaymentStore.clearLogs(this); renderScreen(); });
        logsHead.addView(clearLogsBtn);
        logsCard.addView(logsHead);

        List<PaymentStore.LogEntry> logs = PaymentStore.getLogs(this);
        if (logs.isEmpty()) {
            addTop(logsCard, text(t("এখনো কোনো সিঙ্ক লগ নেই।", "No sync activity logged yet."), 10, MUTED, false), 8);
        } else {
            int max = Math.min(logs.size(), 12);
            for (int i = 0; i < max; i++) {
                PaymentStore.LogEntry le = logs.get(i);
                int c = "error".equals(le.level) ? RED : ("warn".equals(le.level) ? AMBER : GREEN);
                String tm = DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(le.at));
                TextView rowTv = text("• [" + tm + "] " + le.domain + " — " + le.message, 10, c, false);
                addTop(logsCard, rowTv, 5);
            }
        }
        root.addView(logsCard);
        root.addView(space(12));

        // 6. PRIVACY & SECURITY NOTE
        LinearLayout priv = card();
        priv.addView(text(t("🔒 নিরাপত্তা ও গোপনীয়তা", "🔒 Security & Privacy"), 11, GREEN, true));
        addTop(priv, text(
                t("সব স্টোর টোকেন Android Keystore-এ AES-256-GCM দিয়ে এনক্রিপ্ট করা থাকে। কোনো টোকেন বা সিক্রেট কখনো স্ক্রিনে বা লগে দেখানো হয় না। অর্ডার ম্যাচিং ও TrxID যাচাই সম্পূর্ণ সার্ভারে হয়।",
                        "All store tokens are encrypted with Android Keystore AES-256-GCM. Tokens/secrets are never shown in UI or logs. Order matching and TrxID verification run strictly on the server."),
                10, MUTED, false), 4);
        root.addView(priv);

        Button updateBtn = smallButton(
                t("🔄 নতুন আপডেট চেক করুন", "🔄 Check for updates"),
                Color.WHITE, BLUE, BORDER
        );
        updateBtn.setOnClickListener(v -> AppUpdateManager.checkForUpdateNow(this));
        root.addView(updateBtn, topParams(12));
    }

    private LinearLayout buildStoreRow(PaymentStore.StoreAccount s) {
        LinearLayout box = column();
        box.setPadding(dp(12), dp(12), dp(12), dp(12));
        box.setBackground(roundStroke(Color.rgb(249, 251, 254), BORDER, 10));

        LinearLayout top = row();
        top.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout info = column();
        info.addView(text(s.label, 13, NAVY, true));
        info.addView(text(s.host(), 10, MUTED, false));
        top.addView(info, new LinearLayout.LayoutParams(0, -2, 1));

        Switch sw = new Switch(this);
        sw.setChecked(s.enabled);
        sw.setOnCheckedChangeListener((b, checked) -> {
            PaymentStore.setStoreEnabled(this, s.id, checked);
            renderScreen();
        });
        top.addView(sw);
        box.addView(top);

        // Status + Routing summary
        String statusStr = !s.enabled
                ? t("বিরতি (Paused)", "Paused")
                : ("error".equals(s.status) ? t("ত্রুটি — আবার যাচাই করুন", "Error — check connection") : t("সংযুক্ত (Connected)", "Connected"));
        int statusColor = !s.enabled ? MUTED : ("error".equals(s.status) ? RED : GREEN);
        String routeStr = formatRoutingLabel(s);
        addTop(box, text("● " + statusStr + "  ·  " + routeStr, 10, statusColor, true), 6);

        String lastStr = s.lastSyncAt > 0
                ? DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT).format(new Date(s.lastSyncAt))
                : t("এখনো না", "None");
        addTop(box, text(t("শেষ সিঙ্ক: ", "Last sync: ") + lastStr + "  ·  OK: " + s.syncedCount + "  ·  Fail: " + s.failedCount, 9.5f, MUTED, false), 3);

        if (s.lastError != null && !s.lastError.isEmpty()) {
            addTop(box, text(t("ত্রুটি: ", "Error: ") + s.lastError, 9.5f, RED, false), 4);
        }

        // Action Buttons Row: Test | Route | Rename | Remove
        LinearLayout actions = row();
        actions.setPadding(0, dp(9), 0, 0);

        Button testBtn = smallButton(t("টেস্ট", "Test"), Color.rgb(236, 243, 255), BLUE, Color.rgb(205, 220, 248));
        testBtn.setOnClickListener(v -> testStoreConnection(s));
        actions.addView(testBtn, weightParams(1, 0, 4));

        Button routeBtn = smallButton(t("রাউট", "Route"), Color.WHITE, NAVY, BORDER);
        routeBtn.setOnClickListener(v -> showRoutingDialog(s));
        actions.addView(routeBtn, weightParams(1, 2, 4));

        Button renameBtn = smallButton(t("নাম", "Rename"), Color.WHITE, NAVY, BORDER);
        renameBtn.setOnClickListener(v -> showRenameDialog(s));
        actions.addView(renameBtn, weightParams(1, 2, 4));

        Button delBtn = smallButton(t("মুছুন", "Remove"), Color.WHITE, RED, Color.rgb(242, 216, 216));
        delBtn.setOnClickListener(v -> confirmRemoveStore(s));
        actions.addView(delBtn, weightParams(1, 2, 0));

        box.addView(actions);
        return box;
    }

    private String formatRoutingLabel(PaymentStore.StoreAccount s) {
        String r = s.routingRule == null ? PaymentStore.RULE_ALL : s.routingRule;
        if (PaymentStore.RULE_BKASH.equals(r)) return "bKash Only";
        if (PaymentStore.RULE_NAGAD.equals(r)) return "Nagad Only";
        if (PaymentStore.RULE_ROCKET.equals(r)) return "Rocket Only";
        if (PaymentStore.RULE_RECEIVER.equals(r)) {
            return "Receiver: " + (s.receiverHint == null || s.receiverHint.isEmpty() ? "Any" : s.receiverHint);
        }
        return t("সব পেমেন্ট SMS", "All Payment SMS");
    }

    private void testStoreConnection(PaymentStore.StoreAccount store) {
        Toast.makeText(this, t("সংযোগ যাচাই হচ্ছে…", "Testing connection…"), Toast.LENGTH_SHORT).show();
        worker.execute(() -> {
            PaymentSmsClient.ForwardOutcome res = PaymentSmsClient.heartbeat(this, store);
            PaymentStore.recordStoreHeartbeat(this, store.id, res.ok, res.ok ? "" : res.summary);
            PaymentStore.addLog(this, store.host(), res.ok ? "ok" : "error", "Test: " + res.summary);
            main.post(() -> {
                Toast.makeText(this, (res.ok ? "✓ " : "✗ ") + store.label + ": " + res.summary, Toast.LENGTH_LONG).show();
                renderScreen();
            });
        });
    }

    private void showRenameDialog(PaymentStore.StoreAccount store) {
        EditText input = new EditText(this);
        input.setText(store.label);
        input.setSingleLine(true);
        new AlertDialog.Builder(this)
                .setTitle(t("স্টোরের নাম পরিবর্তন", "Rename Store"))
                .setView(input)
                .setNegativeButton(t("বাতিল", "Cancel"), null)
                .setPositiveButton(t("সেভ করুন", "Save"), (d, w) -> {
                    PaymentStore.renameStore(this, store.id, input.getText().toString());
                    renderScreen();
                }).show();
    }

    private void showRoutingDialog(PaymentStore.StoreAccount store) {
        String[] rules = {PaymentStore.RULE_ALL, PaymentStore.RULE_BKASH, PaymentStore.RULE_NAGAD, PaymentStore.RULE_ROCKET, PaymentStore.RULE_RECEIVER};
        String[] labels = {
                t("সব পেমেন্ট SMS (bKash/Nagad/Rocket)", "All Payment SMS (bKash/Nagad/Rocket)"),
                "bKash Only",
                "Nagad Only",
                "Rocket Only",
                t("নির্দিষ্ট রিসিভার নম্বর ম্যাচ", "Match Receiver Number")
        };
        int cur = 0;
        for (int i = 0; i < rules.length; i++) if (rules[i].equals(store.routingRule)) cur = i;
        final int[] picked = {cur};
        new AlertDialog.Builder(this)
                .setTitle(t("SMS রাউটিং রুল · ", "SMS Routing Rule · ") + store.label)
                .setSingleChoiceItems(labels, cur, (d, which) -> picked[0] = which)
                .setNegativeButton(t("বাতিল", "Cancel"), null)
                .setPositiveButton(t("পরবর্তী", "Save"), (d, w) -> {
                    String chosen = rules[picked[0]];
                    if (PaymentStore.RULE_RECEIVER.equals(chosen)) {
                        EditText rx = new EditText(this);
                        rx.setHint("e.g. 017XXXXXXXX or last 4 digits");
                        rx.setText(store.receiverHint);
                        new AlertDialog.Builder(this)
                                .setTitle(t("রিসিভার নম্বর দিন", "Receiver Account Digits"))
                                .setView(rx)
                                .setNegativeButton(t("বাতিল", "Cancel"), null)
                                .setPositiveButton(t("সেভ", "Save"), (d2, w2) -> {
                                    PaymentStore.updateStoreRouting(this, store.id, chosen, rx.getText().toString());
                                    renderScreen();
                                }).show();
                    } else {
                        PaymentStore.updateStoreRouting(this, store.id, chosen, "");
                        renderScreen();
                    }
                }).show();
    }

    private void confirmRemoveStore(PaymentStore.StoreAccount store) {
        new AlertDialog.Builder(this)
                .setTitle(t("স্টোর মুছবেন?", "Remove Store?"))
                .setMessage(store.label + " (" + store.host() + ") — " + t("এই স্টোরের সিঙ্ক ও কিউ মুছে যাবে।", "Sync & pending queue for this store will be removed."))
                .setNegativeButton(t("ফিরে যান", "Cancel"), null)
                .setPositiveButton(t("মুছে ফেলুন", "Remove"), (d, w) -> {
                    PaymentStore.removeStore(this, store.id);
                    renderScreen();
                }).show();
    }

    private void launchQrScanner() {
        IntentIntegrator scanner = new IntentIntegrator(this);
        scanner.setPrompt(t("স্টোরের Payment Gateways থেকে Shakil Pay QR স্ক্যান করুন", "Scan Shakil Pay QR from Store Admin → Payment Gateways"));
        scanner.setBeepEnabled(false);
        scanner.setOrientationLocked(false);
        scanner.setDesiredBarcodeFormats(IntentIntegrator.QR_CODE);
        scanner.initiateScan();
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        IntentResult scan = IntentIntegrator.parseActivityResult(requestCode, resultCode, data);
        if (scan == null || scan.getContents() == null) return;
        Uri qr = Uri.parse(scan.getContents());
        if (!"shakilpay".equals(qr.getScheme()) || !"pair".equals(qr.getHost())) {
            Toast.makeText(this, t("এটি Shakil Pay pairing QR নয়", "Not a valid Shakil Pay pairing QR"), Toast.LENGTH_LONG).show();
            return;
        }
        String origin = qr.getQueryParameter("site");
        String token = qr.getQueryParameter("token");
        if (origin == null || token == null || token.length() < 32) {
            Toast.makeText(this, t("QR তথ্য অসম্পূর্ণ", "Incomplete QR payload"), Toast.LENGTH_LONG).show();
            return;
        }
        String host = Uri.parse(origin).getHost();
        if (host == null || !origin.startsWith("https://")) {
            Toast.makeText(this, t("শুধু নিরাপদ HTTPS ওয়েবসাইট যুক্ত করা যাবে", "Only HTTPS websites are allowed"), Toast.LENGTH_LONG).show();
            return;
        }
        new AlertDialog.Builder(this)
                .setTitle(t("স্টোর যুক্ত করুন?", "Connect Store?"))
                .setMessage(host + " — " + t("শুধু bKash/Nagad/Rocket পেমেন্ট SMS এই স্টোরে সিঙ্ক হবে।", "Only bKash/Nagad/Rocket payment SMS will sync to this store."))
                .setNegativeButton(t("বাতিল", "Cancel"), null)
                .setPositiveButton(t("যুক্ত করুন", "Connect"), (d, w) -> claimPair(origin, token))
                .show();
    }

    private void claimPair(String origin, String token) {
        Toast.makeText(this, t("সংযোগ যাচাই হচ্ছে…", "Verifying QR pairing…"), Toast.LENGTH_SHORT).show();
        worker.execute(() -> {
            try {
                PairingClient.PairResult result = PairingClient.claim(origin, token);
                PaymentStore.StoreAccount acc = PaymentStore.upsertPairedStore(this, result.origin, result.token);
                main.post(() -> {
                    Toast.makeText(this, "✓ " + acc.host() + " " + t("সফলভাবে যুক্ত হয়েছে", "connected securely"), Toast.LENGTH_LONG).show();
                    renderScreen();
                });
            } catch (Exception err) {
                main.post(() -> {
                    Toast.makeText(this, err.getMessage() == null ? t("QR সংযোগ হয়নি", "QR pairing failed") : err.getMessage(), Toast.LENGTH_LONG).show();
                    renderScreen();
                });
            }
        });
    }

    private void enableMasterSync() {
        if (!PaymentStore.hasAnyPairedStore(this)) {
            Toast.makeText(this, t("আগে অন্তত একটি স্টোর QR স্ক্যান করে যুক্ত করুন", "Scan a store QR first to connect a store"), Toast.LENGTH_LONG).show();
            renderScreen();
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED) {
            PaymentStore.setSyncEnabled(this, true);
            renderScreen();
            return;
        }
        awaitingEnableAfterSmsPerm = true;
        requestPermissions(new String[]{Manifest.permission.RECEIVE_SMS}, REQ_SMS);
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == REQ_SMS) {
            boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
            if (awaitingEnableAfterSmsPerm && granted) PaymentStore.setSyncEnabled(this, true);
            awaitingEnableAfterSmsPerm = false;
            if (!granted) Toast.makeText(this, t("SMS permission ছাড়া পেমেন্ট সিঙ্ক কাজ করবে না", "SMS permission is required for auto-sync"), Toast.LENGTH_LONG).show();
            renderScreen();
        } else if (code == REQ_NOTIF) {
            renderScreen();
        }
    }

    private boolean isIgnoringBatteryOptimizations() {
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    private void openBatterySettings() {
        if (isIgnoringBatteryOptimizations()) {
            Toast.makeText(this, t("ব্যাটারি Unrestricted আগেই চালু আছে", "Battery is already unrestricted"), Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
        } catch (Exception e) {
            try { startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); }
            catch (Exception ignored) {}
        }
    }

    private LinearLayout checkRow(boolean ok, String title, String desc, String actionLabel, Runnable action) {
        LinearLayout r = row();
        r.setGravity(Gravity.CENTER_VERTICAL);
        r.setPadding(dp(10), dp(9), dp(10), dp(9));
        r.setBackground(roundStroke(ok ? Color.rgb(242, 251, 246) : Color.rgb(255, 250, 240), ok ? Color.rgb(198, 235, 213) : Color.rgb(244, 224, 185), 9));

        LinearLayout copy = column();
        copy.addView(text((ok ? "✓ " : "⚠ ") + title, 11, ok ? GREEN : AMBER, true));
        copy.addView(text(desc, 9.5f, MUTED, false));
        r.addView(copy, new LinearLayout.LayoutParams(0, -2, 1));

        if (!ok) {
            Button b = smallButton(actionLabel, Color.WHITE, BLUE, BORDER);
            b.setOnClickListener(v -> action.run());
            r.addView(b);
        }
        return r;
    }

    private LinearLayout statBox(String num, String label, int numColor) {
        LinearLayout b = column();
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(8), dp(10), dp(8), dp(10));
        b.setBackground(roundStroke(Color.rgb(248, 250, 253), BORDER, 9));
        TextView n = text(num, 16, numColor, true); n.setGravity(Gravity.CENTER);
        TextView l = text(label, 9.5f, MUTED, true); l.setGravity(Gravity.CENTER);
        b.addView(n); b.addView(l);
        return b;
    }

    private LinearLayout card() {
        LinearLayout v = column();
        v.setPadding(dp(15), dp(14), dp(15), dp(14));
        v.setBackground(roundStroke(Color.WHITE, BORDER, 12));
        return v;
    }

    private LinearLayout column() { LinearLayout v = new LinearLayout(this); v.setOrientation(LinearLayout.VERTICAL); return v; }
    private LinearLayout row() { LinearLayout v = new LinearLayout(this); v.setOrientation(LinearLayout.HORIZONTAL); return v; }

    private TextView text(String val, float size, int color, boolean bold) {
        TextView v = new TextView(this);
        v.setText(val);
        v.setTextColor(color);
        v.setTextSize(size);
        if (bold) v.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return v;
    }

    private Button primaryButton(String label, int bgColor) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextSize(11);
        b.setTextColor(Color.WHITE);
        b.setAllCaps(false);
        b.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        b.setMinHeight(dp(40));
        b.setBackground(roundDrawable(bgColor, 8));
        return b;
    }

    private Button smallButton(String label, int bg, int fg, int stroke) {
        Button b = new Button(this);
        b.setText(label);
        b.setTextSize(10);
        b.setTextColor(fg);
        b.setAllCaps(false);
        b.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        b.setMinHeight(dp(32));
        b.setMinimumWidth(0);
        b.setPadding(dp(10), dp(4), dp(10), dp(4));
        b.setBackground(roundStroke(bg, stroke, 7));
        return b;
    }

    private View space(int h) { View v = new View(this); v.setLayoutParams(new LinearLayout.LayoutParams(1, dp(h))); return v; }
    private LinearLayout.LayoutParams topParams(int m) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2); p.topMargin = dp(m); return p; }
    private LinearLayout.LayoutParams weightParams(float w, int l, int r) { LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, -2, w); p.leftMargin = dp(l); p.rightMargin = dp(r); return p; }
    private void addTop(LinearLayout p, View c, int m) { p.addView(c, topParams(m)); }
    private GradientDrawable roundDrawable(int color, int r) { GradientDrawable d = new GradientDrawable(); d.setColor(color); d.setCornerRadius(dp(r)); return d; }
    private GradientDrawable roundStroke(int color, int stroke, int r) { GradientDrawable d = roundDrawable(color, r); d.setStroke(dp(1), stroke); return d; }
    private int dp(int n) { return (int) (n * getResources().getDisplayMetrics().density + 0.5f); }
}
