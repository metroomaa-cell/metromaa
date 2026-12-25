package com.shakilpay.connect;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class PaymentQueueStore {
    static final String STATE_PENDING = "pending";
    static final String STATE_FAILED = "failed";

    private static final String PREFS = "shakil_pay_queue_v2";
    private static final String KEY_ITEMS = "queue_items";
    private static final String KEY_SYNCED_KEYS = "synced_trx_keys";
    private static final int MAX_QUEUE_SIZE = 200;
    private static final int MAX_DEDUPE_KEYS = 400;

    private static final Pattern TRX_PATTERN = Pattern.compile("(?i)(?:trx\\s*id|trxid|txnid|transaction\\s*id)\\s*[:#\\-]?\\s*([A-Z0-9]{6,20})");

    static final class QueueItem {
        String id;
        String storeId;
        String storeHost;
        String trxId;
        String sender;
        String body;
        long receivedAt;
        long createdAt;
        String state; // pending | failed
        int attempts;
        String lastError;

        JSONObject toJson() throws Exception {
            JSONObject o = new JSONObject();
            o.put("id", id);
            o.put("storeId", storeId);
            o.put("storeHost", storeHost == null ? "" : storeHost);
            o.put("trxId", trxId == null ? "" : trxId);
            o.put("sender", sender == null ? "" : sender);
            o.put("body", body == null ? "" : body);
            o.put("receivedAt", receivedAt);
            o.put("createdAt", createdAt);
            o.put("state", state == null ? STATE_PENDING : state);
            o.put("attempts", attempts);
            o.put("lastError", lastError == null ? "" : lastError);
            return o;
        }

        static QueueItem fromJson(JSONObject o) {
            QueueItem q = new QueueItem();
            q.id = o.optString("id", UUID.randomUUID().toString());
            q.storeId = o.optString("storeId", "");
            q.storeHost = o.optString("storeHost", "");
            q.trxId = o.optString("trxId", "");
            q.sender = o.optString("sender", "");
            q.body = o.optString("body", "");
            q.receivedAt = o.optLong("receivedAt", 0);
            q.createdAt = o.optLong("createdAt", 0);
            q.state = o.optString("state", STATE_PENDING);
            q.attempts = o.optInt("attempts", 0);
            q.lastError = o.optString("lastError", "");
            return q;
        }
    }

    private PaymentQueueStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String extractTrxId(String body) {
        if (body == null) return "";
        Matcher m = TRX_PATTERN.matcher(body);
        return m.find() ? m.group(1).trim().toUpperCase() : "";
    }

    private static String dedupeKey(String storeId, String trxId) {
        return storeId + "|" + (trxId == null ? "" : trxId.trim().toUpperCase());
    }

    private static Set<String> loadSyncedKeys(Context context) {
        Set<String> set = new LinkedHashSet<>();
        try {
            JSONArray arr = new JSONArray(prefs(context).getString(KEY_SYNCED_KEYS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                String k = arr.optString(i, "");
                if (!k.isEmpty()) set.add(k);
            }
        } catch (Exception ignored) {}
        return set;
    }

    private static void saveSyncedKeys(Context context, Set<String> keys) {
        List<String> list = new ArrayList<>(keys);
        if (list.size() > MAX_DEDUPE_KEYS) list = list.subList(list.size() - MAX_DEDUPE_KEYS, list.size());
        JSONArray arr = new JSONArray();
        for (String k : list) arr.put(k);
        prefs(context).edit().putString(KEY_SYNCED_KEYS, arr.toString()).apply();
    }

    static synchronized List<QueueItem> getAll(Context context) {
        List<QueueItem> out = new ArrayList<>();
        try {
            JSONArray arr = new JSONArray(prefs(context).getString(KEY_ITEMS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o != null) out.add(QueueItem.fromJson(o));
            }
        } catch (Exception ignored) {}
        return out;
    }

    private static synchronized void saveAll(Context context, List<QueueItem> items) {
        try {
            int start = Math.max(0, items.size() - MAX_QUEUE_SIZE);
            JSONArray arr = new JSONArray();
            for (int i = start; i < items.size(); i++) arr.put(items.get(i).toJson());
            prefs(context).edit().putString(KEY_ITEMS, arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    // Enqueues SMS for a specific store with TrxID deduplication (returns false if duplicate)
    static synchronized boolean enqueue(Context context, PaymentStore.StoreAccount store, String sender, String body, long receivedAt) {
        if (store == null || store.id == null || store.id.isEmpty()) return false;
        String trxId = extractTrxId(body);
        if (!trxId.isEmpty()) {
            String dk = dedupeKey(store.id, trxId);
            if (loadSyncedKeys(context).contains(dk)) {
                PaymentStore.addLog(context, store.host(), "warn", "Skipped duplicate TrxID " + trxId);
                return false;
            }
            for (QueueItem existing : getAll(context)) {
                if (store.id.equals(existing.storeId) && trxId.equalsIgnoreCase(existing.trxId)) {
                    return false;
                }
            }
        }
        List<QueueItem> items = getAll(context);
        QueueItem item = new QueueItem();
        item.id = UUID.randomUUID().toString();
        item.storeId = store.id;
        item.storeHost = store.host();
        item.trxId = trxId;
        item.sender = sender;
        item.body = body;
        item.receivedAt = receivedAt;
        item.createdAt = System.currentTimeMillis();
        item.state = STATE_PENDING;
        item.attempts = 0;
        item.lastError = "";
        items.add(item);
        saveAll(context, items);
        return true;
    }

    static synchronized void markSynced(Context context, QueueItem item) {
        if (item == null) return;
        List<QueueItem> next = new ArrayList<>();
        for (QueueItem q : getAll(context)) {
            if (!q.id.equals(item.id)) next.add(q);
        }
        saveAll(context, next);
        if (item.trxId != null && !item.trxId.isEmpty()) {
            Set<String> keys = loadSyncedKeys(context);
            keys.add(dedupeKey(item.storeId, item.trxId));
            saveSyncedKeys(context, keys);
        }
    }

    static synchronized void markAttemptError(Context context, String itemId, String error, boolean permanentFail) {
        List<QueueItem> items = getAll(context);
        for (QueueItem q : items) {
            if (q.id.equals(itemId)) {
                q.attempts++;
                q.lastError = PaymentStore.sanitizeLogText(error);
                if (permanentFail || q.attempts >= 5) q.state = STATE_FAILED;
                break;
            }
        }
        saveAll(context, items);
    }

    static synchronized int retryAllFailed(Context context) {
        List<QueueItem> items = getAll(context);
        int count = 0;
        for (QueueItem q : items) {
            if (STATE_FAILED.equals(q.state)) {
                q.state = STATE_PENDING;
                q.attempts = 0;
                q.lastError = "";
                count++;
            }
        }
        if (count > 0) saveAll(context, items);
        return count;
    }

    static synchronized void removeByStore(Context context, String storeId) {
        List<QueueItem> next = new ArrayList<>();
        for (QueueItem q : getAll(context)) {
            if (!storeId.equals(q.storeId)) next.add(q);
        }
        saveAll(context, next);
    }

    static int countPending(Context context) {
        int c = 0;
        for (QueueItem q : getAll(context)) if (STATE_PENDING.equals(q.state)) c++;
        return c;
    }

    static int countFailed(Context context) {
        int c = 0;
        for (QueueItem q : getAll(context)) if (STATE_FAILED.equals(q.state)) c++;
        return c;
    }
}
