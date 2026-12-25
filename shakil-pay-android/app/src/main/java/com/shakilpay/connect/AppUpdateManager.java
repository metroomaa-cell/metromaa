package com.shakilpay.connect;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.webkit.URLUtil;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class AppUpdateManager {
    private static final String MANIFEST_URL =
            "https://raw.githubusercontent.com/metroomaa-cell/metromaa/main/web/dist/ShakilPay-update.json";
    private static final String APK_PREFIX =
            "https://raw.githubusercontent.com/metroomaa-cell/metromaa/main/web/dist/ShakilPayConnect.apk";
    private static final String PREFS = "shakil_pay_update";
    private static final long CHECK_INTERVAL_MS = 4L * 60L * 1000L;
    private static final long MAX_APK_BYTES = 80L * 1024L * 1024L;
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static JSONObject pendingUpdate;
    private static boolean checking;
    private static boolean downloading;
    private static ProgressDialog progress;

    private AppUpdateManager() {}

    static void checkForUpdate(Activity activity) {
        checkForUpdate(activity, false);
    }

    static void checkForUpdateNow(Activity activity) {
        checkForUpdate(activity, true);
    }

    private static void checkForUpdate(final Activity activity, final boolean force) {
        if (activity == null || activity.isFinishing() || checking) return;
        long last = activity.getSharedPreferences(PREFS, 0).getLong("last_check", 0L);
        if (!force && System.currentTimeMillis() - last < CHECK_INTERVAL_MS) return;
        checking = true;
        IO.execute(new Runnable() {
            @Override public void run() {
                JSONObject update = null;
                String checkError = null;
                HttpURLConnection connection = null;
                try {
                    String checkUrl = MANIFEST_URL + "?check=" + System.currentTimeMillis();
                    connection = (HttpURLConnection) new URL(checkUrl).openConnection();
                    connection.setConnectTimeout(8000);
                    connection.setReadTimeout(10000);
                    connection.setRequestProperty("Cache-Control", "no-cache");
                    int responseCode = connection.getResponseCode();
                    if (responseCode == HttpURLConnection.HTTP_OK) {
                        BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), "UTF-8"));
                        StringBuilder body = new StringBuilder();
                        String line;
                        while ((line = reader.readLine()) != null) body.append(line);
                        reader.close();
                        JSONObject candidate = new JSONObject(body.toString());
                        String apkUrl = candidate.optString("apkUrl", "");
                        String host = Uri.parse(apkUrl).getHost();
                        if (candidate.optInt("versionCode", 0) > currentVersionCode(activity)
                                && URLUtil.isHttpsUrl(apkUrl)
                                && "raw.githubusercontent.com".equalsIgnoreCase(host)
                                && apkUrl.startsWith(APK_PREFIX)
                                && candidate.optString("sha256", "").matches("(?i)[0-9a-f]{64}")) {
                            update = candidate;
                        }
                    } else checkError = "Update server returned HTTP " + responseCode + ".";
                } catch (Exception e) {
                    checkError = e.getMessage() != null ? e.getMessage() : "Network error.";
                    Log.i("ShakilPayUpdate", "Update check skipped: " + e.getMessage());
                } finally {
                    if (connection != null) connection.disconnect();
                }
                final JSONObject available = update;
                final String failure = checkError;
                activity.runOnUiThread(new Runnable() {
                    @Override public void run() {
                        checking = false;
                        if (activity.isFinishing()) return;
                        activity.getSharedPreferences(PREFS, 0).edit()
                                .putLong("last_check", System.currentTimeMillis()).apply();
                        if (available != null) showUpdate(activity, available);
                        else if (force && failure != null) {
                            new AlertDialog.Builder(activity)
                                    .setTitle("en".equals(PaymentStore.getLanguage(activity)) ? "Update check failed" : "আপডেট চেক করা যায়নি")
                                    .setMessage("en".equals(PaymentStore.getLanguage(activity))
                                            ? "Could not reach the update server. Check your connection and try again."
                                            : "আপডেট সার্ভারে সংযোগ হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।")
                                    .setPositiveButton("en".equals(PaymentStore.getLanguage(activity)) ? "OK" : "ঠিক আছে", null).show();
                        } else if (force) {
                            new AlertDialog.Builder(activity)
                                    .setTitle("en".equals(PaymentStore.getLanguage(activity)) ? "Update check" : "আপডেট চেক")
                                    .setMessage("en".equals(PaymentStore.getLanguage(activity))
                                            ? "Shakil Pay is already up to date."
                                            : "Shakil Pay ইতিমধ্যেই সর্বশেষ ভার্সনে আছে।")
                                    .setPositiveButton("en".equals(PaymentStore.getLanguage(activity)) ? "OK" : "ঠিক আছে", null).show();
                        }
                    }
                });
            }
        });
    }

    static void onResume(Activity activity) {
        if (pendingUpdate != null && Build.VERSION.SDK_INT >= 26
                && activity.getPackageManager().canRequestPackageInstalls()) {
            JSONObject update = pendingUpdate;
            pendingUpdate = null;
            downloadAndInstall(activity, update);
        }
    }

    private static int currentVersionCode(Activity activity) {
        try {
            if (Build.VERSION.SDK_INT >= 28) return (int) activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).getLongVersionCode();
            return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionCode;
        } catch (Exception ignored) { return 0; }
    }

    private static void showUpdate(final Activity activity, final JSONObject update) {
        if (activity.isFinishing()) return;
        final boolean en = "en".equals(PaymentStore.getLanguage(activity));
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            pendingUpdate = update;
            new AlertDialog.Builder(activity)
                    .setTitle(en ? "Shakil Pay update ready" : "Shakil Pay আপডেট প্রস্তুত")
                    .setMessage(en
                            ? "Allow installs from Shakil Pay once. The APK will be downloaded and verified; Android will ask you to confirm installation."
                            : "Shakil Pay থেকে install করার অনুমতি একবার দিন। APK নামিয়ে যাচাই হবে; Android install নিশ্চিত করতে বলবে।")
                    .setNegativeButton(en ? "Later" : "পরে", null)
                    .setPositiveButton(en ? "Open settings" : "সেটিংস খুলুন", new DialogInterface.OnClickListener() {
                        @Override public void onClick(DialogInterface dialog, int which) {
                            Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                    Uri.parse("package:" + activity.getPackageName()));
                            activity.startActivity(settings);
                        }
                    }).show();
            return;
        }
        downloadAndInstall(activity, update);
    }

    private static void downloadAndInstall(final Activity activity, final JSONObject update) {
        if (downloading || activity.isFinishing()) return;
        downloading = true;
        final boolean en = "en".equals(PaymentStore.getLanguage(activity));
        progress = new ProgressDialog(activity);
        progress.setTitle(en ? "Updating Shakil Pay" : "Shakil Pay আপডেট হচ্ছে");
        progress.setMessage(en ? "Downloading and verifying update…" : "আপডেট নামানো ও যাচাই করা হচ্ছে…");
        progress.setIndeterminate(true);
        progress.setCancelable(false);
        progress.show();

        IO.execute(new Runnable() {
            @Override public void run() {
                String error = null;
                File apk = null;
                HttpURLConnection connection = null;
                try {
                    connection = (HttpURLConnection) new URL(update.getString("apkUrl")).openConnection();
                    connection.setConnectTimeout(15000);
                    connection.setReadTimeout(30000);
                    if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) throw new Exception("The update file could not be reached.");
                    apk = new File(activity.getCacheDir(), "ShakilPayConnect-update.apk");
                    try (InputStream input = new BufferedInputStream(connection.getInputStream());
                         FileOutputStream output = new FileOutputStream(apk)) {
                        byte[] buffer = new byte[16 * 1024];
                        long total = 0;
                        int count;
                        while ((count = input.read(buffer)) != -1) {
                            total += count;
                            if (total > MAX_APK_BYTES) throw new Exception("The update file is larger than expected.");
                            output.write(buffer, 0, count);
                        }
                        output.flush();
                    }
                    String actual = sha256(apk);
                    String expected = update.getString("sha256").toLowerCase(Locale.US);
                    if (!actual.equals(expected)) throw new Exception("Update verification failed. Please try again later.");
                } catch (Exception e) {
                    error = e.getMessage() != null ? e.getMessage() : "The update could not be downloaded.";
                } finally {
                    if (connection != null) connection.disconnect();
                }
                final String failure = error;
                final File verifiedApk = apk;
                activity.runOnUiThread(new Runnable() {
                    @Override public void run() {
                        downloading = false;
                        if (progress != null && progress.isShowing()) progress.dismiss();
                        if (activity.isFinishing()) return;
                        if (failure != null || verifiedApk == null) {
                            new AlertDialog.Builder(activity).setTitle(en ? "Update unavailable" : "আপডেট পাওয়া যায়নি")
                                    .setMessage(failure != null ? failure : (en ? "Try again later." : "কিছুক্ষণ পর আবার চেষ্টা করুন।"))
                                    .setPositiveButton(en ? "OK" : "ঠিক আছে", null).show();
                            return;
                        }
                        try {
                            Uri uri = Uri.parse("content://com.shakilpay.connect.updatefiles/" + verifiedApk.getName());
                            Intent install = new Intent(Intent.ACTION_INSTALL_PACKAGE);
                            install.setDataAndType(uri, "application/vnd.android.package-archive");
                            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            activity.startActivity(install);
                        } catch (Exception e) {
                            new AlertDialog.Builder(activity).setTitle(en ? "Installer did not open" : "ইনস্টলার চালু হয়নি")
                                    .setMessage(en ? "Download the latest Shakil Pay APK and try again." : "Shakil Pay-এর সর্বশেষ APK ডাউনলোড করে আবার চেষ্টা করুন।")
                                    .setPositiveButton(en ? "OK" : "ঠিক আছে", null).show();
                        }
                    }
                });
            }
        });
    }

    private static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        InputStream input = new BufferedInputStream(new FileInputStream(file));
        byte[] buffer = new byte[16 * 1024];
        int count;
        while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        input.close();
        StringBuilder result = new StringBuilder();
        for (byte b : digest.digest()) result.append(String.format(Locale.US, "%02x", b & 0xff));
        return result.toString();
    }
}
