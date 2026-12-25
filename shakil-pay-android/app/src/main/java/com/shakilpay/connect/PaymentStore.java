package com.shakilpay.connect;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class PaymentStore {
    static final String RULE_ALL = "ALL";
    static final String RULE_BKASH = "BKASH_ONLY";
    static final String RULE_NAGAD = "NAGAD_ONLY";
    static final String RULE_ROCKET = "ROCKET_ONLY";
    static final String RULE_RECEIVER = "RECEIVER_MATCH";

    static final class StoreAccount {
        String id;
        String label;
        String origin;
        String encryptedToken;
        boolean enabled;
        String routingRule;
        String receiverHint;
        long lastSyncAt;
        long lastHeartbeatAt;
        String lastError;
        String status; // connected | paused | error | pending
        int syncedCount;
        int failedCount;

        JSONObject toJson() throws Exception {
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("label", label);
            o.put("origin", origin);
            o.put("encryptedToken", encryptedToken);
            o.put("enabled", enabled);
            o.put("routingRule", routingRule == null ? RULE_ALL : routingRule);
            o.put("receiverHint", receiverHint == null ? "" : receiverHint);
            o.put("lastSyncAt", lastSyncAt);
            o.put("lastHeartbeatAt", lastHeartbeatAt);
            o.put("lastError", lastError == null ? "" : lastError);
            o.put("status", status == null ? "connected" : status);
            o.put("syncedCount", syncedCount);
            o.put("failedCount", failedCount);
            return o;
        }

        static StoreAccount fromJson(JSONObject o) {
            StoreAccount a = new StoreAccount();
            a.id = o.optString("id", UUID.randomUUID().toString());
            a.origin = o.optString("origin", "").replaceAll("/+$", "");
            String host = Uri.parse(a.origin).getHost();
            a.label = o.optString("label", host == null ? a.origin : host);
            a.encryptedToken = o.optString("encryptedToken", "");
            a.enabled = o.optBoolean("enabled", true);
            a.routingRule = o.optString("routingRule", RULE_ALL);
            a.receiverHint = o.optString("receiverHint", "");
            a.lastSyncAt = o.optLong("lastSyncAt", 0);
            a.lastHeartbeatAt = o.optLong("lastHeartbeatAt", 0);
            a.lastError = o.optString("lastError", "");
            a.status = o.optString("status", a.enabled ? "connected" : "paused");
            a.syncedCount = o.optInt("syncedCount", 0);
            a.failedCount = o.optInt("failedCount", 0);
            return a;
        }

        String host() {
            String h = Uri.parse(origin == null ? "" : origin).getHost();
            return (h == null || h.isEmpty()) ? (origin == null ? "" : origin) : h;
        }
    }

    static final class LogEntry {
        long at;
        String domain;
        String level; // ok | warn | error
        String message;

        JSONObject toJson() throws Exception {
            JSONObject o = new JSONObject();
            o.put("at", at);
            o.put("domain", domain == null ? "" : domain);
            o.put("level", level == null ? "ok" : level);
            o.put("message", message == null ? "" : message);
            return o;
        }

        static LogEntry fromJson(JSONObject o) {
            LogEntry e = new LogEntry();
            e.at = o.optLong("at", 0);
            e.domain = o.optString("domain", "");
            e.level = o.optString("level", "ok");
            e.message = o.optString("message", "");
            return e;
        }
    }

    private static final String PREFS = "shakil_pay_connect";
    private static final String KEY_ALIAS = "shakil_pay_sms_webhook_key";
    private static final String KEY_STORES = "stores_v2";
    private static final String KEY_LOGS = "sync_logs_v2";
    private static final String KEY_LANG = "ui_lang";

    private PaymentStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // One-time seamless migration from v1 single-store prefs to v2 multi-domain list
    private static synchronized void ensureMigrated(Context context) {
        SharedPreferences p = prefs(context);
        if (p.contains(KEY_STORES)) return;
        String oldOrigin = p.getString("origin", "");
        String oldToken = p.getString("token", "");
        if (!oldOrigin.isEmpty() && !oldToken.isEmpty()) {
            try {
                StoreAccount migrated = new StoreAccount();
                migrated.id = UUID.randomUUID().toString();
                migrated.origin = oldOrigin.replaceAll("/+$", "");
                migrated.label = migrated.host();
                migrated.encryptedToken = oldToken;
                migrated.enabled = true;
                migrated.routingRule = RULE_ALL;
                migrated.receiverHint = "";
                migrated.lastSyncAt = p.getLong("last_sync_at", 0);
                migrated.status = "connected";
                JSONArray arr = new JSONArray();
                arr.put(migrated.toJson());
                p.edit().putString(KEY_STORES, arr.toString()).remove("origin").remove("token").apply();
                return;
            } catch (Exception ignored) {}
        }
        p.edit().putString(KEY_STORES, "[]").apply();
    }

    static synchronized List<StoreAccount> getStores(Context context) {
        ensureMigrated(context);
        List<StoreAccount> list = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs(context).getString(KEY_STORES, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null) list.add(StoreAccount.fromJson(o));
            }
        } catch (Exception ignored) {}
        return list;
    }

    static synchronized StoreAccount getStoreById(Context context, String id) {
        if (id == null || id.isEmpty()) return null;
        for (StoreAccount s : getStores(context)) {
            if (id.equals(s.id)) return s;
        }
        return null;
    }

    static synchronized void saveStores(Context context, List<StoreAccount> stores) {
        try {
            JSONArray arr = new JSONArray();
            for (StoreAccount s : stores) arr.put(s.toJson());
            prefs(context).edit().putString(KEY_STORES, arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    static synchronized StoreAccount upsertPairedStore(Context context, String origin, String accessToken) throws Exception {
        String cleanOrigin = String.valueOf(origin == null ? "" : origin).trim().replaceAll("/+$", "");
        String packed = encryptToken(accessToken);
        List<StoreAccount> stores = getStores(context);
        StoreAccount existing = null;
        for (StoreAccount s : stores) {
            if (cleanOrigin.equalsIgnoreCase(s.origin)) { existing = s; break; }
        }
        if (existing != null) {
            existing.encryptedToken = packed;
            existing.enabled = true;
            existing.status = "connected";
            existing.lastError = "";
            existing.lastHeartbeatAt = System.currentTimeMillis();
            saveStores(context, stores);
            addLog(context, existing.host(), "ok", "Re-paired securely via QR");
            return existing;
        }
        StoreAccount created = new StoreAccount();
        created.id = UUID.randomUUID().toString();
        created.origin = cleanOrigin;
        created.label = created.host();
        created.encryptedToken = packed;
        created.enabled = true;
        created.routingRule = RULE_ALL;
        created.receiverHint = "";
        created.status = "connected";
        created.lastHeartbeatAt = System.currentTimeMillis();
        stores.add(created);
        saveStores(context, stores);
        addLog(context, created.host(), "ok", "Store paired via QR");
        return created;
    }

    static synchronized void renameStore(Context context, String storeId, String newLabel) {
        List<StoreAccount> stores = getStores(context);
        for (StoreAccount s : stores) {
            if (s.id.equals(storeId)) {
                String clean = newLabel == null ? "" : newLabel.trim();
                s.label = clean.isEmpty() ? s.host() : clean.substring(0, Math.min(48, clean.length()));
                break;
            }
        }
        saveStores(context, stores);
    }

    static synchronized void setStoreEnabled(Context context, String storeId, boolean enabled) {
        List<StoreAccount> stores = getStores(context);
        for (StoreAccount s : stores) {
            if (s.id.equals(storeId)) {
                s.enabled = enabled;
                s.status = enabled ? (s.lastError != null && !s.lastError.isEmpty() ? "error" : "connected") : "paused";
                break;
            }
        }
        saveStores(context, stores);
    }

    static synchronized void updateStoreRouting(Context context, String storeId, String rule, String receiverHint) {
        List<StoreAccount> stores = getStores(context);
        for (StoreAccount s : stores) {
            if (s.id.equals(storeId)) {
                s.routingRule = (rule == null || rule.isEmpty()) ? RULE_ALL : rule;
                s.receiverHint = receiverHint == null ? "" : receiverHint.replaceAll("[^0-9+]", "");
                break;
            }
        }
        saveStores(context, stores);
    }

    static synchronized void removeStore(Context context, String storeId) {
        List<StoreAccount> stores = getStores(context);
        List<StoreAccount> next = new ArrayList<>();
        String removedHost = "";
        for (StoreAccount s : stores) {
            if (s.id.equals(storeId)) removedHost = s.host();
            else next.add(s);
        }
        saveStores(context, next);
        PaymentQueueStore.removeByStore(context, storeId);
        if (!removedHost.isEmpty()) addLog(context, removedHost, "warn", "Store removed from device");
    }

    static synchronized void recordStoreSyncSuccess(Context context, String storeId) {
        long now = System.currentTimeMillis();
        List<StoreAccount> stores = getStores(context);
        for (StoreAccount s : stores) {
            if (s.id.equals(storeId)) {
                s.lastSyncAt = now;
                s.lastError = "";
                s.status = s.enabled ? "connected" : "paused";
                s.syncedCount++;
                break;
            }
        }
        saveStores(context, stores);
        setLastSyncAt(context, now);
    }

    static synchronized void recordStoreHeartbeat(Context context, String storeId, boolean ok, String error) {
        long now = System.currentTimeMillis();
        List<StoreAccount> stores = getStores(context);
        for (StoreAccount s : stores) {
            if (s.id.equals(storeId)) {
                if (ok) {
                    s.lastHeartbeatAt = now;
                    s.lastError = "";
                    s.status = s.enabled ? "connected" : "paused";
                } else {
                    s.lastError = sanitizeLogText(error);
                    s.status = "error";
                }
                break;
            }
        }
        saveStores(context, stores);
    }

    static synchronized void recordStoreFailure(Context context, String storeId, String error) {
        List<StoreAccount> stores = getStores(context);
        for (StoreAccount s : stores) {
            if (s.id.equals(storeId)) {
                s.lastError = sanitizeLogText(error);
                s.status = "error";
                s.failedCount++;
                break;
            }
        }
        saveStores(context, stores);
    }

    static boolean hasAnyPairedStore(Context context) { return !getStores(context).isEmpty(); }

    static int countEnabledStores(Context context) {
        int c = 0;
        for (StoreAccount s : getStores(context)) if (s.enabled) c++;
        return c;
    }

    static boolean isSyncEnabled(Context context) { return prefs(context).getBoolean("sync_enabled", false); }
    static void setSyncEnabled(Context context, boolean enabled) { prefs(context).edit().putBoolean("sync_enabled", enabled).apply(); }
    static long getLastSyncAt(Context context) { return prefs(context).getLong("last_sync_at", 0); }
    static void setLastSyncAt(Context context, long value) { prefs(context).edit().putLong("last_sync_at", value).apply(); }
    static String getLanguage(Context context) { return prefs(context).getString(KEY_LANG, "bn"); }
    static void setLanguage(Context context, String lang) { prefs(context).edit().putString(KEY_LANG, "en".equals(lang) ? "en" : "bn").apply(); }

    static synchronized void addLog(Context context, String domain, String level, String message) {
        try {
            JSONArray arr = new JSONArray(prefs(context).getString(KEY_LOGS, "[]"));
            LogEntry entry = new LogEntry();
            entry.at = System.currentTimeMillis();
            entry.domain = domain == null ? "" : domain;
            entry.level = level == null ? "ok" : level;
            entry.message = sanitizeLogText(message);
            JSONArray next = new JSONArray();
            next.put(entry.toJson());
            int cap = Math.min(arr.length(), 49);
            for (int i = 0; i < cap; i++) next.put(arr.get(i));
            prefs(context).edit().putString(KEY_LOGS, next.toString()).apply();
        } catch (Exception ignored) {}
    }

    static synchronized List<LogEntry> getLogs(Context context) {
        List<LogEntry> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs(context).getString(KEY_LOGS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null) out.add(LogEntry.fromJson(o));
            }
        } catch (Exception ignored) {}
        return out;
    }

    static synchronized void clearLogs(Context context) {
        prefs(context).edit().putString(KEY_LOGS, "[]").apply();
    }

    // Never allow bearer tokens or webhook secrets to leak into UI or logs
    static String sanitizeLogText(String raw) {
        if (raw == null) return "";
        String s = raw.replaceAll("(?i)(token|secret|authorization|bearer)\\s*[:=]\\s*[^\\s,;]+", "$1=[REDACTED]");
        return s.length() > 180 ? s.substring(0, 180) + "…" : s;
    }

    static String decryptStoreToken(StoreAccount store) throws Exception {
        if (store == null || store.encryptedToken == null || !store.encryptedToken.contains(".")) return "";
        String[] parts = store.encryptedToken.split("\\.", 2);
        byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
        byte[] data = Base64.decode(parts[1], Base64.NO_WRAP);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getKey(), new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(data), StandardCharsets.UTF_8);
    }

    private static String encryptToken(String plainToken) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getKey());
        byte[] encrypted = cipher.doFinal(plainToken.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + "." + Base64.encodeToString(encrypted, Base64.NO_WRAP);
    }

    private static SecretKey getKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY_ALIAS)) return (SecretKey) store.getKey(KEY_ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
        return generator.generateKey();
    }
}
