package com.shakilpay.connect;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

final class PaymentSmsClient {
    static final class ForwardOutcome {
        final boolean ok;
        final boolean retryable;
        final boolean authFailed;
        final String summary;

        ForwardOutcome(boolean ok, boolean retryable, boolean authFailed, String summary) {
            this.ok = ok;
            this.retryable = retryable;
            this.authFailed = authFailed;
            this.summary = summary;
        }
    }

    private PaymentSmsClient() {}

    static ForwardOutcome forward(Context context, PaymentStore.StoreAccount store, PaymentQueueStore.QueueItem item) {
        if (store == null || store.origin == null || store.origin.isEmpty()) {
            return new ForwardOutcome(false, false, false, "Store removed");
        }
        HttpURLConnection connection = null;
        try {
            String token = PaymentStore.decryptStoreToken(store);
            if (token.isEmpty()) {
                return new ForwardOutcome(false, false, true, "Missing secure token — reconnect QR");
            }
            connection = (HttpURLConnection) new URL(store.origin + "/api/payment-sms/ingest").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(12000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("X-Webhook-Secret", token);
            if (item.trxId != null && !item.trxId.isEmpty()) {
                connection.setRequestProperty("X-Idempotency-Key", item.trxId);
            }

            JSONObject payload = new JSONObject();
            payload.put("sender", item.sender);
            payload.put("body", item.body);
            payload.put("receivedAt", item.receivedAt);
            payload.put("source", "shakil_pay_connect_android");
            payload.put("siteOrigin", store.origin);
            payload.put("receiverHint", store.receiverHint == null ? "" : store.receiverHint);

            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = connection.getResponseCode();
            String respText = readBody(code >= 200 && code < 300 ? connection.getInputStream() : connection.getErrorStream());
            if (code >= 200 && code < 300) {
                String trxLabel = item.trxId.isEmpty() ? "SMS" : ("TrxID " + item.trxId);
                String note = trxLabel + " synced";
                try {
                    JSONObject j = new JSONObject(respText);
                    if (j.optBoolean("manualReviewRequired")) note = trxLabel + " -> Manual review";
                    else if (j.optBoolean("duplicate")) note = trxLabel + " (already synced)";
                    else if (!j.optString("matchedOrderId", "").isEmpty()) note = trxLabel + " -> Matched #" + j.optString("matchedOrderId");
                } catch (Exception ignored) {}
                return new ForwardOutcome(true, false, false, note);
            }
            if (code == 401 || code == 403) {
                return new ForwardOutcome(false, false, true, "Auth rejected (" + code + ") — re-scan store QR");
            }
            if (code >= 500 || code == 408 || code == 429) {
                return new ForwardOutcome(false, true, false, "Temporary server error (" + code + "), will retry");
            }
            return new ForwardOutcome(false, false, false, "Rejected (" + code + ")");
        } catch (java.io.IOException io) {
            return new ForwardOutcome(false, true, false, "Network offline/timeout, queued for retry");
        } catch (Exception ex) {
            return new ForwardOutcome(false, false, false, PaymentStore.sanitizeLogText(ex.getMessage()));
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    static ForwardOutcome heartbeat(Context context, PaymentStore.StoreAccount store) {
        if (store == null || store.origin == null || store.origin.isEmpty()) {
            return new ForwardOutcome(false, false, false, "Invalid store");
        }
        HttpURLConnection connection = null;
        try {
            String token = PaymentStore.decryptStoreToken(store);
            if (token.isEmpty()) {
                return new ForwardOutcome(false, false, true, "Secure token unavailable — reconnect QR");
            }
            boolean smsPermission = context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED;
            connection = (HttpURLConnection) new URL(store.origin + "/api/payment-sms/heartbeat").openConnection();
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("X-Webhook-Secret", token);

            JSONObject payload = new JSONObject();
            payload.put("syncEnabled", store.enabled && PaymentStore.isSyncEnabled(context));
            payload.put("smsPermission", smsPermission);
            payload.put("pendingQueue", PaymentQueueStore.countPending(context));
            payload.put("failedQueue", PaymentQueueStore.countFailed(context));

            try (OutputStream output = connection.getOutputStream()) {
                output.write(payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = connection.getResponseCode();
            if (code >= 200 && code < 300) {
                return new ForwardOutcome(true, false, false, "Connected (HTTP " + code + ")");
            }
            if (code == 401 || code == 403) {
                return new ForwardOutcome(false, false, true, "Token revoked/invalid (" + code + ") — scan new QR");
            }
            if (code == 404) {
                return new ForwardOutcome(false, false, false, "Server missing /heartbeat endpoint (404)");
            }
            if (code >= 500 || code == 408 || code == 429) {
                return new ForwardOutcome(false, true, false, "Server busy (" + code + ")");
            }
            return new ForwardOutcome(false, false, false, "HTTP " + code);
        } catch (java.io.IOException io) {
            return new ForwardOutcome(false, true, false, "Network unreachable");
        } catch (Exception ex) {
            return new ForwardOutcome(false, false, false, PaymentStore.sanitizeLogText(ex.getMessage()));
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String readBody(InputStream stream) {
        if (stream == null) return "";
        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null && sb.length() < 1024) sb.append(line);
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }
}
