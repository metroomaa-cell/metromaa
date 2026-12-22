/**
 * SMART "ORDER LATER" AUTO-REMINDER ENGINE
 * 100% Per-Store Isolated via store.js getExternalDir()
 *
 * - Detects when a customer says "একটু পর অর্ডার করবো", "রাতে নিবো", "কালকে অর্ডার করবো", "বাসায় গিয়ে দিব", etc.
 * - Schedules 1 polite reminder (respects 10:30 PM - 9:00 AM BD quiet hours & Meta 24h free window!)
 * - Auto-cancels if the customer places an order OR messages again before due time
 * - Works across Messenger, Instagram, TikTok DM, Telegram, and WhatsApp
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { getExternalDir, getOrders, getSettings } from './store.js';

const BD_OFFSET_MS = 6 * 60 * 60 * 1000;

function getFile() {
  const dir = getExternalDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return join(dir, 'order_reminders.json');
}

export function loadOrderReminders() {
  try {
    const f = getFile();
    if (existsSync(f)) {
      const arr = JSON.parse(readFileSync(f, 'utf8'));
      return Array.isArray(arr) ? arr : [];
    }
  } catch (_) {}
  return [];
}

function saveOrderReminders(list) {
  try {
    writeFileSync(getFile(), JSON.stringify(list.slice(0, 300), null, 2));
  } catch (_) {}
}

/**
 * Detect "order later" intent & compute ideal dueAt timestamp (respecting BD quiet hours 22:30 - 09:00
 * and Meta/TikTok 24h free messaging window).
 */
export function detectOrderLaterIntent(text = '', channel = 'messenger') {
  const t = String(text || '').trim().toLowerCase();
  if (!t || t.length < 4) return null;

  // Must express intent to order/buy/take/confirm later
  const hasLaterPhrase =
    /(?:একটু\s*পর|পরে\s*(?:অর্ডার|নিব|নেব|কনফার্ম|জানাব|করব)|বাসায়\s*গিয়ে|রাতে\s*(?:অর্ডার|নিব|নেব|করব|জানাব)|সন্ধ্যায়\s*(?:অর্ডার|নিব|নেব|করব)|কালকে\s*(?:অর্ডার|নিব|নেব|করব|জানাব)|আগামীকাল\s*(?:অর্ডার|নিব|নেব|করব)|order\s*later|buy\s*later|confirm\s*later|will\s*order\s*(?:later|tonight|tomorrow)|tonight|tomorrow|ektu\s*por|pore\s*(?:order|nibo|korbo)|rate\s*(?:order|nibo|korbo)|kalke\s*(?:order|nibo|korbo)|bashay\s*giye)/i.test(t);

  if (!hasLaterPhrase) return null;
  // Don't trigger on pure rejection ("লাগবে না", "অর্ডার করবো না")
  if (/(?:লাগবে\s*না|নিব\s*না|নেব\s*না|করব\s*না|ক্যান্সেল|cancel|not\s*interested|don'?t\s*want)/i.test(t)) return null;

  const nowMs = Date.now();
  const nowBd = new Date(nowMs + BD_OFFSET_MS);
  const bdHour = nowBd.getUTCHours();

  let delayMs = 2 * 3600 * 1000; // Default: 2 hours ("একটু পর / বাসায় গিয়ে")
  let labelBn = '২ ঘণ্টা পর';

  if (/(?:কালকে|আগামীকাল|tomorrow|kalke)/i.test(t)) {
    // Tomorrow 11:00 AM BD (kept within 22h for Meta 24h free window!)
    const tomBd = new Date(nowBd);
    tomBd.setUTCDate(tomBd.getUTCDate() + 1);
    tomBd.setUTCHours(11, 0, 0, 0);
    delayMs = Math.max(3 * 3600 * 1000, tomBd.getTime() - nowBd.getTime());
    labelBn = 'আগামীকাল সকাল ১১টায়';
  } else if (/(?:রাতে|সন্ধ্যায়|tonight|rate\s)/i.test(t)) {
    // Today 8:30 PM BD (or if already past 8:30 PM, 90 mins later)
    const eveBd = new Date(nowBd);
    eveBd.setUTCHours(20, 30, 0, 0);
    delayMs = eveBd.getTime() > nowBd.getTime() + 30 * 60000
      ? (eveBd.getTime() - nowBd.getTime())
      : (90 * 60 * 1000);
    labelBn = 'আজ রাত ৮:৩০ টায়';
  } else if (/(?:১\s*ঘণ্টা|এক\s*ঘণ্টা|1\s*hour|ek\s*ghonta)/i.test(t)) {
    delayMs = 60 * 60 * 1000;
    labelBn = '১ ঘণ্টা পর';
  }

  let dueMs = nowMs + delayMs;

  // Respect quiet hours: 22:30 - 09:00 BD -> shift to 09:30 AM BD
  const dueBd = new Date(dueMs + BD_OFFSET_MS);
  const dH = dueBd.getUTCHours();
  const dM = dueBd.getUTCMinutes();
  if (dH > 22 || (dH === 22 && dM >= 30)) {
    dueBd.setUTCDate(dueBd.getUTCDate() + 1);
    dueBd.setUTCHours(9, 30, 0, 0);
    dueMs = dueBd.getTime() - BD_OFFSET_MS;
  } else if (dH < 9) {
    dueBd.setUTCHours(9, 30, 0, 0);
    dueMs = dueBd.getTime() - BD_OFFSET_MS;
  }

  // Meta/Instagram/TikTok 24-hour policy window guard: cap at 22.5 hours from now
  const isWindowedChannel = ['messenger', 'instagram', 'tiktok'].includes(String(channel || '').toLowerCase());
  if (isWindowedChannel && dueMs - nowMs > 22.5 * 3600 * 1000) {
    dueMs = nowMs + 22 * 3600 * 1000;
  }

  return {
    dueAt: new Date(dueMs).toISOString(),
    labelBn,
  };
}

export function scheduleOrderReminder({
  channel,
  externalUserId,
  customerName = '',
  customerPhone = '',
  productName = '',
  productId = '',
  dueAt,
  reasonText = '',
}) {
  if (!channel || !externalUserId || !dueAt) return null;
  const list = loadOrderReminders();
  // Dedupe: replace any existing pending reminder for same channel + user
  const filtered = list.filter(
    (r) => !(r.status === 'pending' && r.channel === channel && r.externalUserId === String(externalUserId))
  );
  const item = {
    id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    channel: String(channel),
    externalUserId: String(externalUserId),
    customerName: String(customerName || '').trim(),
    customerPhone: String(customerPhone || '').trim(),
    productName: String(productName || '').trim(),
    productId: String(productId || '').trim(),
    dueAt,
    reasonText: String(reasonText || '').slice(0, 140),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  filtered.unshift(item);
  saveOrderReminders(filtered);
  return item;
}

export function cancelPendingRemindersForUser(channel, externalUserId, reason = 'customer_replied') {
  const list = loadOrderReminders();
  let changed = false;
  for (const r of list) {
    if (r.status === 'pending' && r.channel === channel && r.externalUserId === String(externalUserId)) {
      r.status = 'cancelled';
      r.cancelledAt = new Date().toISOString();
      r.cancelReason = reason;
      changed = true;
    }
  }
  if (changed) saveOrderReminders(list);
}

export function deleteOrderReminder(id) {
  const list = loadOrderReminders();
  const next = list.filter((r) => r.id !== id);
  if (next.length === list.length) return false;
  saveOrderReminders(next);
  return true;
}

export function startOrderReminderScheduler({ sendChannelMessage }) {
  const runSweep = async () => {
    if (!sendChannelMessage) return;
    const list = loadOrderReminders();
    const nowMs = Date.now();
    const orders = getOrders() || [];
    const storeName = String(getSettings()?.storeName || process.env.STORE_BRAND || 'Store').trim();
    let dirty = false;

    for (const r of list) {
      if (r.status !== 'pending') continue;
      const dueMs = new Date(r.dueAt || 0).getTime();
      if (!dueMs || dueMs > nowMs) continue;

      // Auto-cancel if customer already placed an order after the reminder was created!
      const p10 = String(r.customerPhone || '').replace(/\D/g, '').slice(-10);
      const createdMs = new Date(r.createdAt || 0).getTime();
      const orderedAlready = p10.length === 10 && orders.some((o) =>
        o.status !== 'incomplete' &&
        o.status !== 'cancelled' &&
        String(o.customer?.phone || '').replace(/\D/g, '').slice(-10) === p10 &&
        new Date(o.createdAt || 0).getTime() >= createdMs
      );
      if (orderedAlready) {
        r.status = 'cancelled';
        r.cancelReason = 'order_placed';
        dirty = true;
        continue;
      }

      const prodLabel = r.productName ? `*${r.productName}*` : 'আপনার পছন্দের পণ্যটি';
      const msg =
        `আসসালামু আলাইকুম${r.customerName ? ` ${r.customerName.split(/\s+/)[0]}` : ''}! 🌸\n\n` +
        `আপনি একটু আগে ${storeName} থেকে ${prodLabel} অর্ডার করতে চেয়েছিলেন — ভদ্রভাবে একবার মনে করিয়ে দিলাম যাতে অফারটি মিস না হয়।\n\n` +
        `এখন কি আপনার অর্ডারটি কনফার্ম করে দেব? শুধু আপনার নাম, মোবাইল নাম্বার আর ঠিকানাটা এখানেই লিখে দিলেই কনফার্ম হয়ে যাবে!`;

      try {
        const out = await sendChannelMessage({
          channel: r.channel,
          externalUserId: r.externalUserId,
          text: msg,
        });
        r.status = out?.ok !== false ? 'sent' : 'failed';
        r.sentAt = new Date().toISOString();
        if (out?.error) r.error = String(out.error);
        dirty = true;
      } catch (e) {
        r.status = 'failed';
        r.error = e?.message || 'Send failed';
        dirty = true;
      }
    }

    if (dirty) saveOrderReminders(list);
  };

  setTimeout(() => { runSweep().catch(() => {}); }, 60 * 1000);
  setInterval(() => { runSweep().catch(() => {}); }, 5 * 60 * 1000);
}
