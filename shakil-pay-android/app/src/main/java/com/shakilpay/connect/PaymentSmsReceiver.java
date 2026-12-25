package com.shakilpay.connect;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.List;

public final class PaymentSmsReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        if (!PaymentStore.isSyncEnabled(context) || !PaymentStore.hasAnyPairedStore(context)) return;

        SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (messages == null || messages.length == 0) return;

        StringBuilder body = new StringBuilder();
        long receivedAt = 0;
        String sender = "";
        for (SmsMessage message : messages) {
            if (message == null) continue;
            if (sender.isEmpty()) sender = message.getOriginatingAddress() == null ? "" : message.getOriginatingAddress();
            body.append(message.getMessageBody());
            receivedAt = Math.max(receivedAt, message.getTimestampMillis());
        }
        String text = body.toString().trim();
        if (!isPaymentSms(sender, text)) return;

        int enqueued = 0;
        List<PaymentStore.StoreAccount> stores = PaymentStore.getStores(context);
        for (PaymentStore.StoreAccount store : stores) {
            if (!store.enabled) continue;
            if (!matchesRoutingRule(store, sender, text)) continue;
            if (PaymentQueueStore.enqueue(context, store, sender, text, receivedAt)) {
                enqueued++;
            }
        }

        if (enqueued > 0) {
            PaymentSmsWorker.enqueueNow(context);
            PaymentSyncService.refreshIfRunning(context);
        }
    }

    static boolean isPaymentSms(String sender, String body) {
        String text = (sender + " " + body).toLowerCase();
        boolean brand = text.contains("bkash") || text.contains("b-kash") || text.contains("nagad") || text.contains("rocket") || text.contains("dbbl");
        boolean transaction = text.matches("(?s).*(trx\\s*id|trxid|txnid|transaction\\s*id).*");
        boolean money = text.matches("(?s).*(tk\\.?|bdt|amount|টাকা).*");
        return brand && transaction && money;
    }

    static boolean matchesRoutingRule(PaymentStore.StoreAccount store, String sender, String body) {
        String combined = (sender + " " + body).toLowerCase();
        String rule = store.routingRule == null ? PaymentStore.RULE_ALL : store.routingRule;
        if (PaymentStore.RULE_BKASH.equals(rule)) {
            if (!(combined.contains("bkash") || combined.contains("b-kash"))) return false;
        } else if (PaymentStore.RULE_NAGAD.equals(rule)) {
            if (!combined.contains("nagad")) return false;
        } else if (PaymentStore.RULE_ROCKET.equals(rule)) {
            if (!(combined.contains("rocket") || combined.contains("dbbl"))) return false;
        }
        if (PaymentStore.RULE_RECEIVER.equals(rule) && store.receiverHint != null && !store.receiverHint.isEmpty()) {
            String digits = store.receiverHint.replaceAll("[^0-9]", "");
            if (digits.length() >= 4 && !body.replaceAll("[^0-9]", "").contains(digits)) {
                return false;
            }
        }
        return true;
    }
}
