import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadIdentityStore, normalizeIdentityPhone, buildIdentityKey } from './customer_identity_shield.js';

const DEFAULT_MARKETING_CONFIG = {
  enabled: true,
  channels: {
    messenger: true,
    instagram: true,
    telegram: true,
    tiktok: true,
    whatsapp: true,
  },
  whatsappBridgeEnabled: true,
  metaSafeOnlyDefault: true,
  delayMs: {
    socialMin: 2500,
    socialMax: 5000,
    whatsappMin: 22000,
    whatsappMax: 38000,
  },
  maxDailyPerChannel: {
    messenger: 250,
    instagram: 200,
    telegram: 1000,
    tiktok: 200,
    whatsapp: 80,
  },
  flows: {
    abandoned_chat: {
      enabled: false,
      delayHours: 3,
      maxWindowHours: 23,
      template: 'আসসালামু আলাইকুম {name}! 🌸 একটু আগে আপনি আমাদের প্রোডাক্ট সম্পর্কে জানতে চেয়েছিলেন। কোনো প্রশ্ন থাকলে বা ক্যাশ অন ডেলিভারিতে অর্ডার করতে চাইলে এখানেই রিপ্লাই দিন — দ্রুত ডেলিভারি পাবেন! ✨\n(অফার মেসেজ না চাইলে STOP লিখুন)',
    },
    post_delivery_review: {
      enabled: false,
      delayHours: 24,
      couponCode: 'VIP100',
      template: 'আসসালামু আলাইকুম {name}! 💖 {store} থেকে আপনার #{order_id} অর্ডারটি হাতে পেয়ে কেমন লাগলো? একটি ছোট রিভিউ বা ছবি পাঠালে আপনার পরবর্তী অর্ডারে পাবেন ৳১০০ স্পেশাল ছাড় (কুপন: {coupon_code})! ✨\n(মেসেজ না চাইলে STOP লিখুন)',
    },
    cancelled_winback: {
      enabled: false,
      delayHours: 48,
      offerText: 'ফ্রি ডেলিভারি',
      template: 'প্রিয় {name}! 🌸 {store}-এ আপনার #{order_id} অর্ডারটি বাতিল হয়েছিল। আপনার জন্য স্পেশাল অফার: {offer} দিয়ে অর্ডারটি পুনরায় কনফার্ম করতে চাইলে শুধু "অর্ডার করবো" লিখে রিপ্লাই দিন! 🎁\n(মেসেজ না চাইলে STOP লিখুন)',
    },
    refill_repeat: {
      enabled: false,
      delayDays: 25,
      couponCode: 'REPEAT10',
      template: 'আসসালামু আলাইকুম {name}! ✨ আশা করি {store}-এর পণ্যটি আপনার দারুণ লেগেছে। আপনার জন্য রয়েছে VIP রিপিট ডিসকাউন্ট (কুপন: {coupon_code})! নতুন অফার দেখতে রিপ্লাই দিন। 💖\n(মেসেজ না চাইলে STOP লিখুন)',
    },
  },
  orderTemplates: {
    confirmed: {
      enabled: true,
      template: '✅ ধন্যবাদ {name}! আপনার অর্ডার #{order_id} কনফার্ম (Approved) করা হয়েছে।\n📦 পণ্য: {items}\n💰 মোট বিল: ৳{total} (ক্যাশ অন ডেলিভারি)\n🚚 খুব শীঘ্রই পার্সেলটি প্যাকিং করে কুরিয়ারে হস্তান্তর করা হবে। — {store}',
    },
    processing: {
      enabled: true,
      template: '📦 প্রিয় {name}, আপনার অর্ডার #{order_id} ({items}) বর্তমানে প্যাকিং চলছে! কুরিয়ারে হ্যান্ডওভার হলেই ট্র্যাকিং আপডেট জানিয়ে দেব। — {store}',
    },
    shipped: {
      enabled: true,
      template: '🚚 দারুণ খবর {name}! আপনার অর্ডার #{order_id} ({items}) কুরিয়ারে পাঠানো হয়েছে।\n💰 পরিশোধযোগ্য বিল: ৳{total}{courier_line}{tracking_line}\n📞 ডেলিভারি ম্যান কল দিলে অনুগ্রহ করে রিসিভ করবেন! — {store}',
    },
    out_for_delivery: {
      enabled: true,
      template: '🔔 ডেলিভারি রিমাইন্ডার ({name}): আপনার অর্ডার #{order_id} ({items}, বিল ৳{total}) ডেলিভারির পথে রয়েছে! কুরিয়ার রাইডার কল করলে অনুগ্রহ করে ফোনটি রিসিভ করে পার্সেলটি বুঝে নেবেন। ধন্যবাদ! — {store}',
    },
    delivered: {
      enabled: true,
      template: '💖 ধন্যবাদ {name}! আপনার অর্ডার #{order_id} সফলভাবে ডেলিভারি সম্পন্ন হয়েছে। প্রোডাক্টটি কেমন লাগলো আমাদের জানাবেন{domain_line}! — {store}',
    },
    awaiting_advance: {
      enabled: true,
      template: '💳 প্রিয় {name}, আপনার অর্ডার #{order_id} ({items}, মোট ৳{total}) কনফার্ম করে পাঠানোর জন্য শুধু ৳{advance_amount} অগ্রিম ডেলিভারি চার্জ প্রযোজ্য (বাকি ৳{due_amount} পণ্য হাতে পেয়ে দেবেন)। অগ্রিম পাঠিয়ে স্ক্রিনশট বা শেষ ৪ ডিজিট দিলেই পার্সেল পাঠিয়ে দেব! — {store}',
    },
    cancelled: {
      enabled: true,
      template: 'ℹ️ প্রিয় {name}, আপনার অর্ডার #{order_id} বাতিল (Cancelled) করা হয়েছে। পুনরায় অর্ডার করতে বা যেকোনো সহায়তার জন্য আমাদের মেসেজ করুন। — {store}',
    },
  },
};

const STOP_OPT_OUT_RE = /^(?:stop|unsubscribe|opt\s*out|cancel\s*msg|বন্ধ|বন্ধ\s*কর|বন্ধ\s*করুন|মেসেজ\s*বন্ধ|মেসেজ\s*দিও\s*না|মেসেজ\s*দিবেন\s*না|অফার\s*বন্ধ)$/i;

function deepMergeConfig(base, saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  return {
    ...base,
    ...s,
    channels: { ...base.channels, ...(s.channels || {}) },
    delayMs: { ...base.delayMs, ...(s.delayMs || {}) },
    maxDailyPerChannel: { ...base.maxDailyPerChannel, ...(s.maxDailyPerChannel || {}) },
    flows: {
      abandoned_chat: { ...base.flows.abandoned_chat, ...(s.flows?.abandoned_chat || {}) },
      post_delivery_review: { ...base.flows.post_delivery_review, ...(s.flows?.post_delivery_review || {}) },
      cancelled_winback: { ...base.flows.cancelled_winback, ...(s.flows?.cancelled_winback || {}) },
      refill_repeat: { ...base.flows.refill_repeat, ...(s.flows?.refill_repeat || {}) },
    },
    orderTemplates: {
      confirmed: { ...base.orderTemplates.confirmed, ...(s.orderTemplates?.confirmed || {}) },
      processing: { ...base.orderTemplates.processing, ...(s.orderTemplates?.processing || {}) },
      shipped: { ...base.orderTemplates.shipped, ...(s.orderTemplates?.shipped || {}) },
      out_for_delivery: { ...base.orderTemplates.out_for_delivery, ...(s.orderTemplates?.out_for_delivery || {}) },
      delivered: { ...base.orderTemplates.delivered, ...(s.orderTemplates?.delivered || {}) },
      awaiting_advance: { ...base.orderTemplates.awaiting_advance, ...(s.orderTemplates?.awaiting_advance || {}) },
      cancelled: { ...base.orderTemplates.cancelled, ...(s.orderTemplates?.cancelled || {}) },
    },
  };
}

function renderTemplate(tpl, vars = {}) {
  return String(tpl || '').replace(/\{([a-z0-9_]+)\}/gi, (_, key) => {
    const val = vars[key];
    return val === undefined || val === null ? '' : String(val);
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, Math.max(0, Number(ms) || 0)));
}

function randomBetween(min, max) {
  const lo = Math.max(500, Number(min) || 2000);
  const hi = Math.max(lo, Number(max) || lo + 1500);
  return Math.floor(lo + Math.random() * (hi - lo));
}

function todayKeyBD() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch (_) {
    return new Date().toISOString().slice(0, 10);
  }
}

export function registerOmnichannelMarketingRoutes(app, deps) {
  const {
    adminAuth,
    getPersistentDataDirectory,
    uploadsDir,
    getSettings,
    getCatalog,
    getLandings,
    getOrders,
    getIntegrations,
    getWaInboxThreads,
    sendBaileysMessage,
    resolveStoreBrand,
    cleanBDPhone,
    getStorefrontChatGeminiKey,
    getCallCenterGeminiApiKey,
    // From registerOmnichannelRoutes
    sendChannelOutbound,
    getOmniConfig,
    loadOmniStore,
    saveOmniStore,
    markBotSentMetaMid,
  } = deps;

  const getMarketingFile = () => {
    const dir = getPersistentDataDirectory();
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    return join(dir, 'omnichannel_marketing.json');
  };

  function loadMarketingStore() {
    const fp = getMarketingFile();
    try {
      if (existsSync(fp)) {
        const parsed = JSON.parse(readFileSync(fp, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return {
            config: deepMergeConfig(DEFAULT_MARKETING_CONFIG, parsed.config),
            optOuts: Array.isArray(parsed.optOuts) ? parsed.optOuts : [],
            metaOptIns: parsed.metaOptIns && typeof parsed.metaOptIns === 'object' ? parsed.metaOptIns : {},
            campaigns: Array.isArray(parsed.campaigns) ? parsed.campaigns : [],
            flowSentKeys: parsed.flowSentKeys && typeof parsed.flowSentKeys === 'object' ? parsed.flowSentKeys : {},
            dailyCounts: parsed.dailyCounts && typeof parsed.dailyCounts === 'object' ? parsed.dailyCounts : {},
            logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          };
        }
      }
    } catch (_) {}
    return {
      config: deepMergeConfig(DEFAULT_MARKETING_CONFIG, {}),
      optOuts: [],
      metaOptIns: {},
      campaigns: [],
      flowSentKeys: {},
      dailyCounts: {},
      logs: [],
    };
  }

  function saveMarketingStore(data) {
    const fp = getMarketingFile();
    const safe = {
      config: deepMergeConfig(DEFAULT_MARKETING_CONFIG, data.config),
      optOuts: Array.isArray(data.optOuts) ? data.optOuts.slice(-2000) : [],
      metaOptIns: data.metaOptIns && typeof data.metaOptIns === 'object' ? data.metaOptIns : {},
      campaigns: Array.isArray(data.campaigns) ? data.campaigns.slice(0, 60) : [],
      flowSentKeys: data.flowSentKeys && typeof data.flowSentKeys === 'object' ? data.flowSentKeys : {},
      dailyCounts: data.dailyCounts && typeof data.dailyCounts === 'object' ? data.dailyCounts : {},
      logs: Array.isArray(data.logs) ? data.logs.slice(0, 350) : [],
    };
    writeFileSync(fp, JSON.stringify(safe, null, 2), 'utf8');
    return safe;
  }

  function isOptedOut(store, { channel = '', externalUserId = '', phone = '' } = {}) {
    const chKey = buildIdentityKey(channel, externalUserId);
    const cleanPh = normalizeIdentityPhone(phone);
    return (store.optOuts || []).some((o) => (chKey && o.key === chKey) || (cleanPh && o.phone && o.phone === cleanPh));
  }

  function recordOptOut({ channel = '', externalUserId = '', phone = '', reason = 'Customer replied STOP' } = {}) {
    const store = loadMarketingStore();
    const chKey = buildIdentityKey(channel, externalUserId);
    const cleanPh = normalizeIdentityPhone(phone);
    if (!chKey && !cleanPh) return false;
    if (!isOptedOut(store, { channel, externalUserId, phone })) {
      store.optOuts.push({
        key: chKey,
        channel: String(channel || '').toLowerCase(),
        externalUserId: String(externalUserId || ''),
        phone: cleanPh,
        reason,
        at: new Date().toISOString(),
      });
      saveMarketingStore(store);
    }
    return true;
  }

  function removeOptOut({ key = '', phone = '' } = {}) {
    const store = loadMarketingStore();
    const cleanPh = normalizeIdentityPhone(phone);
    const before = store.optOuts.length;
    store.optOuts = store.optOuts.filter((o) => {
      if (key && o.key === key) return false;
      if (cleanPh && o.phone === cleanPh) return false;
      return true;
    });
    if (store.optOuts.length !== before) saveMarketingStore(store);
    return before - store.optOuts.length;
  }

  function recordMetaMarketingOptIn({ channel = 'messenger', externalUserId = '', token = '', title = '', frequency = 'DAILY', expiresAt = '' } = {}) {
    const chKey = buildIdentityKey(channel, externalUserId);
    if (!chKey || !token) return false;
    const store = loadMarketingStore();
    store.metaOptIns[chKey] = {
      channel: String(channel).toLowerCase(),
      externalUserId: String(externalUserId),
      token: String(token),
      title: String(title || 'Offer & Discount Alerts'),
      frequency: String(frequency || 'DAILY'),
      expiresAt: expiresAt ? String(expiresAt) : '',
      capturedAt: new Date().toISOString(),
    };
    saveMarketingStore(store);
    return true;
  }

  function getValidMetaOptInToken(store, channel, externalUserId) {
    const chKey = buildIdentityKey(channel, externalUserId);
    const entry = store.metaOptIns?.[chKey];
    if (!entry || !entry.token) return '';
    if (entry.expiresAt) {
      const expMs = new Date(entry.expiresAt).getTime();
      if (!isNaN(expMs) && expMs < Date.now()) return '';
    }
    return entry.token;
  }

  function checkAndIncrementDailyCap(store, channel, dryRun = false) {
    const day = todayKeyBD();
    const ch = String(channel || '').toLowerCase();
    const cap = Number(store.config?.maxDailyPerChannel?.[ch] ?? 200);
    if (!store.dailyCounts[day]) store.dailyCounts[day] = {};
    const used = Number(store.dailyCounts[day][ch] || 0);
    if (cap > 0 && used >= cap) return { allowed: false, used, cap };
    if (!dryRun) {
      store.dailyCounts[day][ch] = used + 1;
      // Keep only last 7 days of daily counters
      const keys = Object.keys(store.dailyCounts).sort();
      while (keys.length > 7) delete store.dailyCounts[keys.shift()];
    }
    return { allowed: true, used: used + (dryRun ? 0 : 1), cap };
  }

  function appendDeliveryLog(store, entry) {
    store.logs.unshift({
      id: `mlog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      ...entry,
    });
    if (store.logs.length > 350) store.logs = store.logs.slice(0, 350);
  }

  /**
   * Send official Meta Marketing Messages (Recurring Notifications) Opt-In Prompt on Messenger!
   * When customer taps "Get Daily/Weekly Offers", Meta sends us a `notification_messages_token` via webhook.
   */
  async function sendMetaMarketingOptInPrompt({ externalUserId, title = '🎁 স্পেশাল অফার ও ডিসকাউন্ট অ্যালার্ট', frequency = 'DAILY' } = {}) {
    const omniCfg = getOmniConfig();
    const token = omniCfg?.messenger?.pageAccessToken;
    const pageNode = omniCfg?.messenger?.pageId || 'me';
    if (!token) return { ok: false, error: 'Facebook Page Access Token সেট করা নেই' };
    if (!externalUserId) return { ok: false, error: 'Messenger User ID (PSID) পাওয়া যায়নি' };
    try {
      const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(pageNode)}/messages?access_token=${encodeURIComponent(token)}`;
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { id: String(externalUserId) },
          message: {
            attachment: {
              type: 'template',
              payload: {
                template_type: 'notification_messages',
                title: String(title).slice(0, 65),
                payload: 'MARKETING_OFFERS_OPTIN',
                notification_messages_frequency: frequency === 'WEEKLY' ? 'WEEKLY' : 'DAILY',
                notification_messages_reoptin: 'ENABLED',
              },
            },
          },
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return { ok: false, error: j?.error?.message || `Meta HTTP ${r.status}` };
      if (j.message_id && typeof markBotSentMetaMid === 'function') markBotSentMetaMid(j.message_id);
      return { ok: true, externalMsgId: j.message_id || '' };
    } catch (e) {
      return { ok: false, error: e?.message || 'Meta Opt-In request failed' };
    }
  }

  /**
   * Send a marketing message directly using Meta's official `notification_messages_token` (legal >24h!).
   */
  async function sendViaMetaMarketingToken({ token, text = '', imageUrl = '' } = {}) {
    const omniCfg = getOmniConfig();
    const pageToken = omniCfg?.messenger?.pageAccessToken;
    const pageNode = omniCfg?.messenger?.pageId || 'me';
    if (!pageToken || !token) return { ok: false, error: 'Missing Meta Page Token or Marketing Opt-in Token' };
    try {
      const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(pageNode)}/messages?access_token=${encodeURIComponent(pageToken)}`;
      let lastMid = '';
      if (text) {
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipient: { notification_messages_token: String(token) },
            message: { text: String(text).slice(0, 1950) },
          }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return { ok: false, error: j?.error?.message || `Meta Marketing HTTP ${r.status}` };
        lastMid = j.message_id || '';
        if (lastMid && typeof markBotSentMetaMid === 'function') markBotSentMetaMid(lastMid);
      }
      if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
        try {
          const rImg = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipient: { notification_messages_token: String(token) },
              message: { attachment: { type: 'image', payload: { url: imageUrl, is_reusable: false } } },
            }),
          });
          const jImg = await rImg.json().catch(() => ({}));
          if (rImg.ok && jImg.message_id && typeof markBotSentMetaMid === 'function') markBotSentMetaMid(jImg.message_id);
        } catch (_) {}
      }
      return { ok: true, externalMsgId: lastMid };
    } catch (e) {
      return { ok: false, error: e?.message || 'Meta Marketing Token send error' };
    }
  }

  /**
   * Build unified, deduplicated marketing audience across Messenger, Instagram, Telegram, TikTok & WhatsApp.
   * Computes exact platform policy eligibility (24h/48h window, Meta Marketing Opt-in Token, WhatsApp Bridge).
   */
  function buildAudienceContacts({ channels = ['messenger', 'instagram', 'telegram', 'tiktok'], segment = 'active_window', whatsappBridge = true, metaSafeOnly = true } = {}) {
    const allowedCh = new Set((Array.isArray(channels) ? channels : []).map((c) => String(c).toLowerCase()));
    const mStore = loadMarketingStore();
    const omniStore = loadOmniStore();
    const idStore = loadIdentityStore();
    const allOrders = typeof getOrders === 'function' ? (getOrders() || []) : [];
    const nowMs = Date.now();

    // Index orders by normalized phone & chatOrigin
    const ordersByPhone = new Map();
    const ordersByOrigin = new Map();
    for (const o of allOrders) {
      if (!o) continue;
      const ph = normalizeIdentityPhone(o.customer?.phone || '');
      if (ph) {
        if (!ordersByPhone.has(ph)) ordersByPhone.set(ph, []);
        ordersByPhone.get(ph).push(o);
      }
      if (o.chatOrigin?.channel && o.chatOrigin?.externalUserId) {
        const ok = buildIdentityKey(o.chatOrigin.channel, o.chatOrigin.externalUserId);
        if (ok) {
          if (!ordersByOrigin.has(ok)) ordersByOrigin.set(ok, []);
          ordersByOrigin.get(ok).push(o);
        }
      }
    }

    // Index identity profiles by channelKey and phone
    const profByKey = new Map();
    const profByPhone = new Map();
    for (const p of (idStore.profiles || [])) {
      if (!p) continue;
      for (const ck of (p.channelKeys || [])) profByKey.set(ck, p);
      for (const ph of (p.phones || [])) {
        const np = normalizeIdentityPhone(ph);
        if (np) profByPhone.set(np, p);
      }
    }

    const contacts = [];
    const seenKeys = new Set();

    const pushContact = (raw) => {
      const ch = String(raw.channel || '').toLowerCase();
      if (!allowedCh.has(ch)) return;
      const extId = String(raw.externalUserId || '').trim();
      if (!extId) return;
      const key = buildIdentityKey(ch, extId);
      if (!key || seenKeys.has(key)) return;

      const prof = profByKey.get(key) || (raw.phone ? profByPhone.get(normalizeIdentityPhone(raw.phone)) : null);
      if (prof?.blacklisted) return; // Never market to blacklisted scammers!

      const phone = normalizeIdentityPhone(raw.phone || prof?.primaryPhone || '');
      if (isOptedOut(mStore, { channel: ch, externalUserId: extId, phone })) return;

      // Combine orders from both chatOrigin & phone
      const ordMap = new Map();
      for (const o of (ordersByOrigin.get(key) || [])) ordMap.set(o.id, o);
      if (phone) {
        for (const o of (ordersByPhone.get(phone) || [])) ordMap.set(o.id, o);
      }
      const matchedOrds = Array.from(ordMap.values()).sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      let delivered = 0;
      let returned = 0;
      let cancelled = 0;
      for (const o of matchedOrds) {
        const st = String(o.status || '').toLowerCase();
        if (st === 'delivered') delivered++;
        else if (st === 'returned' || st === 'return') returned++;
        else if (st === 'cancelled' || st === 'canceled') cancelled++;
      }
      const latestOrder = matchedOrds[0] || null;
      const daysSinceLastOrder = latestOrder?.createdAt ? Math.floor((nowMs - new Date(latestOrder.createdAt).getTime()) / 86400000) : null;

      const lastInboundMs = raw.lastInboundAt ? new Date(raw.lastInboundAt).getTime() : 0;
      const hoursSinceInbound = lastInboundMs ? (nowMs - lastInboundMs) / 3600000 : 9999;

      // Exact platform messaging window compliance
      let withinWindow = false;
      if (ch === 'telegram' || ch === 'whatsapp') withinWindow = true;
      else if (ch === 'messenger' || ch === 'instagram') withinWindow = hoursSinceInbound <= 23.5;
      else if (ch === 'tiktok') withinWindow = hoursSinceInbound <= 47.5;

      const metaOptInToken = (ch === 'messenger' || ch === 'instagram') ? getValidMetaOptInToken(mStore, ch, extId) : '';

      // Determine delivery mode
      let deliveryMode = 'direct';
      if (!withinWindow) {
        if (metaOptInToken) deliveryMode = 'meta_optin';
        else if (whatsappBridge && phone && /^01[3-9]\d{8}$/.test(phone)) deliveryMode = 'whatsapp_bridge';
        else if (!metaSafeOnly && (ch === 'messenger' || ch === 'instagram')) deliveryMode = 'direct';
        else deliveryMode = 'skipped_window';
      }

      // Segment filter
      if (segment === 'active_window') {
        if (!withinWindow && !metaOptInToken) return;
      } else if (segment === 'unconverted_leads') {
        if (matchedOrds.length > 0) return;
      } else if (segment === 'vip_repeat') {
        if (delivered < 1 || returned > 0) return;
      } else if (segment === 'past_buyers') {
        if (delivered < 1 || daysSinceLastOrder === null || daysSinceLastOrder < 14) return;
      } else if (segment === 'cancelled_winback') {
        if (cancelled < 1 || delivered > 0) return;
      }

      seenKeys.add(key);
      contacts.push({
        key,
        channel: ch,
        externalUserId: extId,
        businessConnectionId: String(raw.businessConnectionId || ''),
        name: String(raw.name || prof?.name || latestOrder?.customer?.name || 'সম্মানিত কাস্টমার').trim(),
        phone,
        lastInboundAt: raw.lastInboundAt || '',
        hoursSinceInbound: Number.isFinite(hoursSinceInbound) ? Number(hoursSinceInbound.toFixed(1)) : 9999,
        withinWindow,
        metaOptInToken,
        deliveryMode,
        totalOrders: matchedOrds.length,
        deliveredCount: delivered,
        cancelledCount: cancelled,
        returnedCount: returned,
        lastOrderId: latestOrder?.id || '',
      });
    };

    // 1. Pull Messenger, Instagram, Telegram, TikTok threads from Omnichannel Inbox
    for (const th of (omniStore.threads || [])) {
      if (!th || !['messenger', 'instagram', 'telegram', 'tiktok'].includes(th.channel)) continue;
      const lastIn = [...(th.messages || [])].reverse().find((m) => m.direction === 'in');
      pushContact({
        channel: th.channel,
        externalUserId: th.externalUserId,
        businessConnectionId: th.businessConnectionId || '',
        name: th.customerName || '',
        phone: th.customerPhone || '',
        lastInboundAt: lastIn?.at || th.lastMessageAt || '',
      });
    }

    // 2. Pull WhatsApp contacts (from live WhatsApp inbox + orders)
    if (allowedCh.has('whatsapp')) {
      const waThreads = typeof getWaInboxThreads === 'function' ? (getWaInboxThreads() || []) : [];
      for (const wt of waThreads) {
        const ph = normalizeIdentityPhone(wt?.phone || String(wt?.remoteJid || '').split('@')[0]);
        if (!/^01[3-9]\d{8}$/.test(ph)) continue;
        pushContact({
          channel: 'whatsapp',
          externalUserId: ph,
          name: wt?.name || '',
          phone: ph,
          lastInboundAt: wt?.lastAt || '',
        });
      }
      for (const o of allOrders) {
        const ph = normalizeIdentityPhone(o?.customer?.phone || '');
        if (!/^01[3-9]\d{8}$/.test(ph)) continue;
        pushContact({
          channel: 'whatsapp',
          externalUserId: ph,
          name: o?.customer?.name || '',
          phone: ph,
          lastInboundAt: o?.createdAt || '',
        });
      }
    }

    const summary = {
      totalMatched: contacts.length,
      directReachable: contacts.filter((c) => c.deliveryMode === 'direct').length,
      metaOptInReachable: contacts.filter((c) => c.deliveryMode === 'meta_optin').length,
      whatsappBridgeReachable: contacts.filter((c) => c.deliveryMode === 'whatsapp_bridge').length,
      skippedWindow: contacts.filter((c) => c.deliveryMode === 'skipped_window').length,
      totalReachable: contacts.filter((c) => c.deliveryMode !== 'skipped_window').length,
      byChannel: {
        messenger: contacts.filter((c) => c.channel === 'messenger' && c.deliveryMode !== 'skipped_window').length,
        instagram: contacts.filter((c) => c.channel === 'instagram' && c.deliveryMode !== 'skipped_window').length,
        telegram: contacts.filter((c) => c.channel === 'telegram' && c.deliveryMode !== 'skipped_window').length,
        tiktok: contacts.filter((c) => c.channel === 'tiktok' && c.deliveryMode !== 'skipped_window').length,
        whatsapp: contacts.filter((c) => c.channel === 'whatsapp' && c.deliveryMode !== 'skipped_window').length,
      },
      optOutCount: (mStore.optOuts || []).length,
      metaOptInTotal: Object.keys(mStore.metaOptIns || {}).length,
    };

    return { contacts, summary };
  }

  /**
   * Deliver ONE marketing message to ONE contact cleanly, honoring Meta 24h / Meta Opt-in Token / TikTok 48h / WhatsApp Bridge!
   */
  async function deliverSingleMarketingMessage({ contact, text, imageUrl = '', campaignId = '', flowType = '' } = {}) {
    const mStore = loadMarketingStore();
    const omniCfg = getOmniConfig();
    const settings = typeof getSettings === 'function' ? (getSettings() || {}) : {};
    const brand = typeof resolveStoreBrand === 'function' ? resolveStoreBrand() : { name: 'Store', domain: '' };
    const storeName = settings.storeName || brand.name || 'Store';

    const renderedText = renderTemplate(text, {
      name: contact.name || 'সম্মানিত কাস্টমার',
      store: storeName,
      order_id: contact.lastOrderId || '',
      domain: brand.domain ? `https://${brand.domain}` : '',
    }).trim();

    if (!renderedText) return { ok: false, status: 'failed', error: 'Empty message' };

    if (isOptedOut(mStore, contact)) {
      return { ok: false, status: 'skipped', reason: 'Customer opted out (STOP)' };
    }

    if (contact.deliveryMode === 'skipped_window') {
      appendDeliveryLog(mStore, {
        campaignId,
        flowType,
        channel: contact.channel,
        actualChannel: contact.channel,
        fallbackUsed: false,
        customerName: contact.name,
        externalUserId: contact.externalUserId,
        phone: contact.phone,
        preview: renderedText.slice(0, 110),
        status: 'skipped',
        error: `${contact.channel.toUpperCase()} window closed (>24h/48h) & no WhatsApp/Opt-in`,
      });
      saveMarketingStore(mStore);
      return { ok: false, status: 'skipped', reason: 'Outside messaging window' };
    }

    // Check daily anti-ban cap for actual target channel
    const actualTargetCh = contact.deliveryMode === 'whatsapp_bridge' ? 'whatsapp' : contact.channel;
    const capCheck = checkAndIncrementDailyCap(mStore, actualTargetCh, false);
    if (!capCheck.allowed) {
      appendDeliveryLog(mStore, {
        campaignId,
        flowType,
        channel: contact.channel,
        actualChannel: actualTargetCh,
        fallbackUsed: contact.deliveryMode === 'whatsapp_bridge',
        customerName: contact.name,
        externalUserId: contact.externalUserId,
        phone: contact.phone,
        preview: renderedText.slice(0, 110),
        status: 'skipped',
        error: `Daily anti-ban limit reached (${capCheck.used}/${capCheck.cap}) on ${actualTargetCh}`,
      });
      saveMarketingStore(mStore);
      return { ok: false, status: 'skipped', reason: 'Daily anti-ban cap reached' };
    }

    let sendRes = { ok: false, error: 'Not sent' };
    let actualChannel = contact.channel;
    let fallbackUsed = false;

    if (contact.channel === 'whatsapp' || contact.deliveryMode === 'whatsapp_bridge') {
      actualChannel = 'whatsapp';
      fallbackUsed = contact.deliveryMode === 'whatsapp_bridge';
      if (typeof sendBaileysMessage === 'function' && contact.phone) {
        const waMsg = imageUrl && /^https?:\/\//i.test(imageUrl) ? `${renderedText}\n🖼️ ${imageUrl}` : renderedText;
        const wr = await sendBaileysMessage(contact.phone, waMsg, contact.lastOrderId || '', flowType || 'marketing_campaign');
        sendRes = { ok: Boolean(wr?.sent), externalMsgId: wr?.id || '', error: wr?.reason || '' };
      } else {
        sendRes = { ok: false, error: 'WhatsApp Baileys connected নয় বা ফোন নম্বর নেই' };
      }
    } else if (contact.deliveryMode === 'meta_optin' && contact.metaOptInToken) {
      sendRes = await sendViaMetaMarketingToken({ token: contact.metaOptInToken, text: renderedText, imageUrl });
    } else {
      sendRes = await sendChannelOutbound({
        channel: contact.channel,
        externalUserId: contact.externalUserId,
        text: renderedText,
        imageUrl,
        cfg: omniCfg,
        businessConnectionId: contact.businessConnectionId || '',
      });
      // Auto WhatsApp bridge fallback if Messenger/IG/TikTok rejects delivery AND phone is known!
      if (!sendRes.ok && mStore.config.whatsappBridgeEnabled && contact.phone && typeof sendBaileysMessage === 'function') {
        const waMsg = imageUrl && /^https?:\/\//i.test(imageUrl) ? `${renderedText}\n🖼️ ${imageUrl}` : renderedText;
        const wr = await sendBaileysMessage(contact.phone, waMsg, contact.lastOrderId || '', `mkt_fallback_${flowType || 'camp'}`);
        if (wr?.sent) {
          sendRes = { ok: true, externalMsgId: 'wa_bridge' };
          actualChannel = 'whatsapp';
          fallbackUsed = true;
        }
      }
    }

    // Log into Omnichannel Inbox thread so staff can see full context when customer replies!
    if (['messenger', 'instagram', 'telegram', 'tiktok'].includes(contact.channel)) {
      try {
        const freshOmni = loadOmniStore();
        const th = freshOmni.threads.find((t) => t.id === `${contact.channel}:${contact.externalUserId}`);
        if (th) {
          const atIso = new Date().toISOString();
          th.messages.push({
            id: `omk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            externalMsgId: sendRes.externalMsgId || '',
            direction: 'out',
            senderType: 'ai',
            senderName: fallbackUsed ? '📣 Marketing (via WhatsApp)' : (flowType ? `⚡ Auto-Marketing (${flowType})` : '📣 Marketing Campaign'),
            text: renderedText,
            imageUrl: imageUrl || '',
            delivered: Boolean(sendRes.ok),
            deliveryError: sendRes.ok ? '' : (sendRes.error || ''),
            at: atIso,
          });
          th.lastMessage = `📣 ${renderedText}`.slice(0, 120);
          th.lastMessageAt = atIso;
          th.lastDirection = 'out';
          th.updatedAt = atIso;
          saveOmniStore(freshOmni);
        }
      } catch (_) {}
    }

    appendDeliveryLog(mStore, {
      campaignId,
      flowType,
      channel: contact.channel,
      actualChannel,
      fallbackUsed,
      customerName: contact.name,
      externalUserId: contact.externalUserId,
      phone: contact.phone,
      preview: renderedText.slice(0, 110),
      status: sendRes.ok ? 'sent' : 'failed',
      error: sendRes.ok ? '' : (sendRes.error || 'Delivery failed'),
    });
    saveMarketingStore(mStore);

    return {
      ok: Boolean(sendRes.ok),
      status: sendRes.ok ? 'sent' : 'failed',
      actualChannel,
      fallbackUsed,
      error: sendRes.error || '',
    };
  }

  // Active background campaign runner guard (one active runner per campaignId)
  const activeRunners = new Set();

  async function runCampaignLoop(campaignId) {
    if (activeRunners.has(campaignId)) return;
    activeRunners.add(campaignId);
    try {
      while (true) {
        const store = loadMarketingStore();
        const camp = store.campaigns.find((c) => c.id === campaignId);
        if (!camp || camp.status !== 'running') break;

        const nextIdx = (camp.recipients || []).findIndex((r) => r.status === 'pending');
        if (nextIdx < 0) {
          camp.status = 'completed';
          camp.finishedAt = new Date().toISOString();
          saveMarketingStore(store);
          break;
        }

        const rec = camp.recipients[nextIdx];
        const res = await deliverSingleMarketingMessage({
          contact: rec,
          text: camp.message,
          imageUrl: camp.imageUrl || '',
          campaignId: camp.id,
        });

        // Re-read fresh store after async send so pause/cancel actions are never overwritten!
        const fresh = loadMarketingStore();
        const freshCamp = fresh.campaigns.find((c) => c.id === campaignId);
        if (!freshCamp) break;
        const freshRec = freshCamp.recipients?.[nextIdx];
        if (freshRec) {
          freshRec.status = res.status;
          freshRec.actualChannel = res.actualChannel || rec.channel;
          freshRec.fallbackUsed = Boolean(res.fallbackUsed);
          freshRec.error = res.error || res.reason || '';
          freshRec.sentAt = new Date().toISOString();
        }
        // Recompute live stats accurately
        const recs = freshCamp.recipients || [];
        freshCamp.stats = {
          total: recs.length,
          sent: recs.filter((x) => x.status === 'sent').length,
          fallbackWa: recs.filter((x) => x.status === 'sent' && x.fallbackUsed).length,
          skippedWindow: recs.filter((x) => x.status === 'skipped').length,
          failed: recs.filter((x) => x.status === 'failed').length,
          pending: recs.filter((x) => x.status === 'pending').length,
        };
        if (freshCamp.stats.pending === 0 && freshCamp.status === 'running') {
          freshCamp.status = 'completed';
          freshCamp.finishedAt = new Date().toISOString();
        }
        saveMarketingStore(fresh);

        if (freshCamp.status !== 'running' || freshCamp.stats.pending === 0) break;

        // Anti-ban randomized delay (faster for Messenger/TG/IG/TikTok, slower for WhatsApp!)
        const dCfg = fresh.config?.delayMs || DEFAULT_MARKETING_CONFIG.delayMs;
        const delay = res.actualChannel === 'whatsapp'
          ? randomBetween(dCfg.whatsappMin, dCfg.whatsappMax)
          : randomBetween(dCfg.socialMin, dCfg.socialMax);
        await sleep(delay);
      }
    } catch (err) {
      console.error('[Omnichannel Marketing Runner Error]:', err?.message || err);
    } finally {
      activeRunners.delete(campaignId);
    }
  }

  /**
   * 24/7 Background Scheduler:
   * 1) Auto-launches scheduled marketing campaigns when `scheduledAt <= now`
   * 2) Runs enabled Always-On Auto-Marketing Flows (Abandoned Chat, 24h Review Coupon, 48h Win-back, 25d Refill)
   */
  let schedulerBusy = false;
  async function runMarketingSchedulerTick() {
    if (schedulerBusy) return;
    schedulerBusy = true;
    try {
      const store = loadMarketingStore();
      if (store.config?.enabled === false) return;
      const nowMs = Date.now();

      // 1. Launch any due scheduled campaigns
      let dirty = false;
      const toLaunch = [];
      for (const camp of (store.campaigns || [])) {
        if (camp.status === 'scheduled' && camp.scheduledAt) {
          const schedMs = new Date(camp.scheduledAt).getTime();
          if (!isNaN(schedMs) && schedMs <= nowMs) {
            camp.status = 'running';
            camp.startedAt = new Date().toISOString();
            toLaunch.push(camp.id);
            dirty = true;
          }
        }
      }
      if (dirty) saveMarketingStore(store);
      for (const cid of toLaunch) runCampaignLoop(cid).catch(() => {});

      // 2. Always-On Automated Marketing Flows (send at most 3 flow messages per tick to stay ultra-safe!)
      const flows = store.config?.flows || {};
      const omniStore = loadOmniStore();
      const allOrders = typeof getOrders === 'function' ? (getOrders() || []) : [];
      const enabledSocialChs = ['messenger', 'instagram', 'telegram', 'tiktok'].filter((c) => store.config?.channels?.[c] !== false);
      let sentThisTick = 0;

      // Flow A: Abandoned Chat Follow-up (inside 23h window, customer asked & never ordered!)
      if (flows.abandoned_chat?.enabled && sentThisTick < 3) {
        const delayMs = Math.max(1, Number(flows.abandoned_chat.delayHours || 3)) * 3600 * 1000;
        const maxWinMs = Math.min(23.5, Math.max(4, Number(flows.abandoned_chat.maxWindowHours || 23))) * 3600 * 1000;
        for (const th of (omniStore.threads || [])) {
          if (sentThisTick >= 3) break;
          if (!enabledSocialChs.includes(th.channel)) continue;
          const lastIn = [...(th.messages || [])].reverse().find((m) => m.direction === 'in');
          if (!lastIn?.at) continue;
          const ageMs = nowMs - new Date(lastIn.at).getTime();
          if (isNaN(ageMs) || ageMs < delayMs || ageMs > maxWinMs) continue;
          // Skip if already ordered
          const ph = normalizeIdentityPhone(th.customerPhone || '');
          const hasOrdered = allOrders.some((o) =>
            (o.chatOrigin?.channel === th.channel && String(o.chatOrigin?.externalUserId) === String(th.externalUserId))
            || (ph && normalizeIdentityPhone(o.customer?.phone) === ph && (nowMs - new Date(o.createdAt || 0).getTime()) < 7 * 86400000)
          );
          if (hasOrdered) continue;
          const flowKey = `abandoned_chat:${th.id}:${lastIn.at.slice(0, 10)}`;
          if (store.flowSentKeys[flowKey]) continue;

          store.flowSentKeys[flowKey] = new Date().toISOString();
          saveMarketingStore(store);
          await deliverSingleMarketingMessage({
            contact: {
              key: buildIdentityKey(th.channel, th.externalUserId),
              channel: th.channel,
              externalUserId: th.externalUserId,
              businessConnectionId: th.businessConnectionId || '',
              name: th.customerName || 'সম্মানিত কাস্টমার',
              phone: ph,
              deliveryMode: 'direct',
            },
            text: flows.abandoned_chat.template,
            flowType: 'abandoned_chat',
          });
          sentThisTick++;
        }
      }

      // Helper to resolve omnichannel contact for an order
      const resolveOrderContact = (o) => {
        const ph = normalizeIdentityPhone(o.customer?.phone || '');
        let ch = String(o.chatOrigin?.channel || '').toLowerCase();
        let extId = String(o.chatOrigin?.externalUserId || '').trim();
        let bizId = String(o.chatOrigin?.businessConnectionId || '').trim();
        let lastInboundMs = o.chatOrigin?.customerLastInboundAt ? new Date(o.chatOrigin.customerLastInboundAt).getTime() : 0;

        if ((!ch || !extId) && ph) {
          const mt = (omniStore.threads || []).find((t) => enabledSocialChs.includes(t.channel) && normalizeIdentityPhone(t.customerPhone || '') === ph);
          if (mt) {
            ch = mt.channel;
            extId = mt.externalUserId;
            bizId = mt.businessConnectionId || '';
            const li = [...(mt.messages || [])].reverse().find((m) => m.direction === 'in');
            if (li?.at) lastInboundMs = new Date(li.at).getTime();
          }
        }
        if (!ch || !extId || !enabledSocialChs.includes(ch)) return null;
        const hrs = lastInboundMs ? (nowMs - lastInboundMs) / 3600000 : 9999;
        const withinWin = ch === 'telegram' || (ch === 'tiktok' ? hrs <= 47.5 : hrs <= 23.5);
        const optToken = (ch === 'messenger' || ch === 'instagram') ? getValidMetaOptInToken(store, ch, extId) : '';
        const mode = withinWin ? 'direct' : optToken ? 'meta_optin' : (store.config.whatsappBridgeEnabled && ph ? 'whatsapp_bridge' : 'skipped_window');
        if (mode === 'skipped_window') return null;
        return {
          key: buildIdentityKey(ch, extId),
          channel: ch,
          externalUserId: extId,
          businessConnectionId: bizId,
          name: o.customer?.name || 'সম্মানিত কাস্টমার',
          phone: ph,
          metaOptInToken: optToken,
          deliveryMode: mode,
          lastOrderId: o.id,
        };
      };

      // Flow B: Post-Delivery Review + VIP Coupon
      if (flows.post_delivery_review?.enabled && sentThisTick < 3) {
        const delayMs = Math.max(2, Number(flows.post_delivery_review.delayHours || 24)) * 3600 * 1000;
        const maxAgeMs = delayMs + 72 * 3600 * 1000;
        for (const o of allOrders) {
          if (sentThisTick >= 3) break;
          if (String(o.status || '').toLowerCase() !== 'delivered') continue;
          const delHist = [...(o.history || [])].reverse().find((h) => String(h.status || '').toLowerCase() === 'delivered');
          const refTime = new Date(delHist?.at || o.updatedAt || o.createdAt || 0).getTime();
          const ageMs = nowMs - refTime;
          if (isNaN(ageMs) || ageMs < delayMs || ageMs > maxAgeMs) continue;
          const flowKey = `post_delivery_review:${o.id}`;
          if (store.flowSentKeys[flowKey]) continue;
          const contact = resolveOrderContact(o);
          if (!contact) continue;
          store.flowSentKeys[flowKey] = new Date().toISOString();
          saveMarketingStore(store);
          const txt = renderTemplate(flows.post_delivery_review.template, {
            coupon_code: flows.post_delivery_review.couponCode || 'VIP100',
            order_id: o.id,
          });
          await deliverSingleMarketingMessage({ contact, text: txt, flowType: 'post_delivery_review' });
          sentThisTick++;
        }
      }

      // Flow C: Cancelled Order 48h Win-back
      if (flows.cancelled_winback?.enabled && sentThisTick < 3) {
        const delayMs = Math.max(4, Number(flows.cancelled_winback.delayHours || 48)) * 3600 * 1000;
        const maxAgeMs = delayMs + 72 * 3600 * 1000;
        for (const o of allOrders) {
          if (sentThisTick >= 3) break;
          if (!['cancelled', 'canceled'].includes(String(o.status || '').toLowerCase())) continue;
          const cHist = [...(o.history || [])].reverse().find((h) => ['cancelled', 'canceled'].includes(String(h.status || '').toLowerCase()));
          const refTime = new Date(cHist?.at || o.updatedAt || o.createdAt || 0).getTime();
          const ageMs = nowMs - refTime;
          if (isNaN(ageMs) || ageMs < delayMs || ageMs > maxAgeMs) continue;
          const flowKey = `cancelled_winback:${o.id}`;
          if (store.flowSentKeys[flowKey]) continue;
          const contact = resolveOrderContact(o);
          if (!contact) continue;
          store.flowSentKeys[flowKey] = new Date().toISOString();
          saveMarketingStore(store);
          const txt = renderTemplate(flows.cancelled_winback.template, {
            offer: flows.cancelled_winback.offerText || 'ফ্রি ডেলিভারি',
            order_id: o.id,
          });
          await deliverSingleMarketingMessage({ contact, text: txt, flowType: 'cancelled_winback' });
          sentThisTick++;
        }
      }

      // Flow D: Refill / Repeat-Buy Reminder (e.g. 25 days post-delivery)
      if (flows.refill_repeat?.enabled && sentThisTick < 3) {
        const delayMs = Math.max(7, Number(flows.refill_repeat.delayDays || 25)) * 86400 * 1000;
        const maxAgeMs = delayMs + 5 * 86400 * 1000;
        for (const o of allOrders) {
          if (sentThisTick >= 3) break;
          if (String(o.status || '').toLowerCase() !== 'delivered') continue;
          const refTime = new Date(o.createdAt || 0).getTime();
          const ageMs = nowMs - refTime;
          if (isNaN(ageMs) || ageMs < delayMs || ageMs > maxAgeMs) continue;
          const flowKey = `refill_repeat:${o.id}`;
          if (store.flowSentKeys[flowKey]) continue;
          const contact = resolveOrderContact(o);
          if (!contact) continue;
          store.flowSentKeys[flowKey] = new Date().toISOString();
          saveMarketingStore(store);
          const txt = renderTemplate(flows.refill_repeat.template, {
            coupon_code: flows.refill_repeat.couponCode || 'REPEAT10',
            order_id: o.id,
          });
          await deliverSingleMarketingMessage({ contact, text: txt, flowType: 'refill_repeat' });
          sentThisTick++;
        }
      }
    } catch (err) {
      console.error('[Omnichannel Marketing Scheduler Error]:', err?.message || err);
    } finally {
      schedulerBusy = false;
    }
  }

  // Start background marketing scheduler (runs every 60 seconds, unref so clean exit works)
  const schedulerTimer = setInterval(() => {
    runMarketingSchedulerTick().catch(() => {});
  }, 60 * 1000);
  if (typeof schedulerTimer.unref === 'function') schedulerTimer.unref();

  /**
   * AI Marketing Copywriter & Rough Idea Polisher (Saika Copywriter)
   * Supports BOTH:
   *  1) Polishing admin's rough Bengali/Banglish/English idea (`roughIdea`) into a gorgeous marketing message
   *  2) Generating fresh marketing copy from a selected product + offer type
   */
  async function generateAiMarketingCopy({
    roughIdea = '',
    productId = '',
    offerType = 'flash_sale',
    discountText = '',
    extraNote = '',
    tone = 'sales',
    language = 'bn',
  } = {}) {
    const settings = typeof getSettings === 'function' ? (getSettings() || {}) : {};
    const brand = typeof resolveStoreBrand === 'function' ? resolveStoreBrand() : { name: 'Store', domain: '' };
    const storeName = settings.storeName || brand.name || 'Store';
    const catalog = typeof getCatalog === 'function' ? (getCatalog() || []) : [];
    const landings = typeof getLandings === 'function' ? (getLandings() || []) : [];

    let prod = catalog.find((p) => String(p.id) === String(productId)) || null;
    if (!prod && String(productId).startsWith('lp_')) {
      const slug = String(productId).slice(3);
      const lp = landings.find((l) => String(l.slug) === slug);
      if (lp) {
        const pk = Array.isArray(lp.packages) ? lp.packages[0] : null;
        prod = {
          id: productId,
          name: lp.title || lp.productTitle || lp.slug,
          price: Number(pk?.salePrice ?? pk?.price ?? 0),
          image: lp.heroImage || pk?.image || '',
        };
      }
    }

    const offerLabels = {
      flash_sale: 'লিমিটেড টাইম ফ্ল্যাশ সেল',
      free_delivery: 'সম্পূর্ণ ফ্রি ডেলিভারি অফার',
      vip_coupon: 'VIP কাস্টমার স্পেশাল ডিসকাউন্ট',
      new_arrival: 'নতুন কালেকশন লঞ্চ',
      combo_deal: 'সুপার কম্বো সেভিংস অফার',
      restock: 'জনপ্রিয় প্রোডাক্ট রিস্টক অ্যালার্ট',
      festival: 'স্পেশাল ফেস্টিভ্যাল / ঈদ অফার',
    };
    const toneGuides = {
      sales: 'Energetic, persuasive, high-converting offer style with clear urgency and 3-4 clean emojis.',
      premium: 'Polite, warm, luxury boutique style (আপনি/সম্মানিত) with refined wording and 2 subtle emojis.',
      short: 'Ultra-crisp 3-4 short lines max, punchy and easy to read in 3 seconds on mobile.',
    };
    const offerName = offerLabels[offerType] || offerType || 'স্পেশাল অফার';
    const toneDesc = toneGuides[tone] || toneGuides.sales;
    const prodPrice = prod ? Number(prod.salePrice || prod.price || 0) : 0;
    const cleanIdea = String(roughIdea || '').trim();
    const prodImage = prod?.image || (Array.isArray(prod?.images) ? prod.images[0] : '') || '';

    const fallbackCopy = cleanIdea
      ? (language === 'en'
        ? `Hello {name}! ✨\n\n${cleanIdea}\n${prod ? `🛍️ ${prod.name}${prodPrice ? ` — ৳${prodPrice}` : ''}\n` : ''}\n✅ 100% Authentic & Cash on Delivery across Bangladesh\nReply right here to confirm your order! — ${storeName}\n(Reply STOP to opt out)`
        : `আসসালামু আলাইকুম {name}! 🌸\n\n✨ ${storeName}-এর বিশেষ বার্তা:\n${cleanIdea}\n${prod ? `🛍️ প্রোডাক্ট: ${prod.name}${prodPrice ? ` (৳${prodPrice})` : ''}\n` : ''}\n✅ ১০০% অরিজিনাল প্রোডাক্ট ও ক্যাশ অন ডেলিভারি\n📩 অর্ডার করতে বা বিস্তারিত জানতে এখনই রিপ্লাই দিন!\n(অফার মেসেজ না চাইলে STOP লিখুন)`)
      : (language === 'en'
        ? `Hello {name}! ✨ ${storeName} brings you a special ${offerName}${prod ? ` on ${prod.name}${prodPrice ? ` (৳${prodPrice})` : ''}` : ''}${discountText ? ` — ${discountText}` : ''}!\n\n✅ 100% Authentic & Cash on Delivery\n🚚 Fast delivery across Bangladesh\n\nReply "ORDER" right here to grab yours!\n(Reply STOP to opt out)`
        : `আসসালামু আলাইকুম {name}! ✨ ${storeName}-এ চলছে দারুণ ${offerName}${prod ? ` — ${prod.name}${prodPrice ? ` (মাত্র ৳${prodPrice})` : ''}` : ''}${discountText ? ` (${discountText})` : ''}!\n\n✅ ১০০% অরিজিনাল প্রোডাক্ট ও ক্যাশ অন ডেলিভারি\n🚚 সারা বাংলাদেশে দ্রুত হোম ডেলিভারি\n\nঅর্ডার করতে বা বিস্তারিত জানতে এখনই এখানে রিপ্লাই দিন! 🛍️\n(অফার মেসেজ না চাইলে STOP লিখুন)`);

    const keys = [];
    const pushK = (k) => { const s = String(k || '').trim(); if (s && s.length > 10 && !keys.includes(s)) keys.push(s); };
    try { pushK(getStorefrontChatGeminiKey?.()); } catch (_) {}
    try { pushK(getCallCenterGeminiApiKey?.()); } catch (_) {}
    try {
      const ig = getIntegrations?.() || {};
      pushK(ig?.saikaConfig?.geminiApiKey);
      if (Array.isArray(ig?.saikaConfig?.geminiApiKeys)) ig.saikaConfig.geminiApiKeys.forEach(pushK);
    } catch (_) {}
    pushK(process.env.GEMINI_API_KEY);

    if (keys.length === 0) return { ok: true, message: fallbackCopy, imageUrl: prodImage, aiGenerated: false };

    const prompt = cleanIdea
      ? `You are an expert Bangladeshi e-commerce copywriter for "${storeName}".
The store owner shared this rough marketing idea (may be in Banglish, Bangla, or English):
"""
${cleanIdea}
"""
${prod ? `Linked Product: "${prod.name}", Price: ৳${prodPrice}` : ''}
${discountText ? `Extra Discount/Coupon Info: ${discountText}` : ''}
Tone Style: ${toneDesc}

TASK: Rewrite and polish the owner's EXACT idea into a crystal-clear, super attractive, natural direct chat marketing message (for Facebook Messenger, Instagram, Telegram, TikTok & WhatsApp).
STRICT RULES:
1. Keep EVERY concrete detail from the owner's idea (discounts, prices, free delivery conditions, deadlines, product names) 100% accurate — do NOT invent fake prices or fake promises.
2. Language: ${language === 'en' ? 'Natural, polished English' : 'Pure, warm, trustworthy Bangladeshi Bengali (বাংলা) — convert any Banglish into clean natural Bangla!'}.
3. Start with a polite greeting containing the exact placeholder {name} (e.g., "আসসালামু আলাইকুম {name}!").
4. Gender-neutral respectful address ONLY ("আপনি") — never assume "আপু" or "ভাইয়া".
5. Format cleanly for mobile screens (short scannable lines, 2-4 tasteful emojis, NEVER use "**bold**" double asterisks!).
6. End with a clear 1-line order CTA and this exact opt-out line: "${language === 'en' ? '(Reply STOP to opt out)' : '(অফার মেসেজ না চাইলে STOP লিখুন)'}".
7. Output ONLY the final polished message text — no intro, no explanation, no quotes.`
      : `Write ONE short, ultra-high-converting direct chat marketing message (for Facebook Messenger / Instagram / Telegram / TikTok / WhatsApp) for Bangladeshi e-commerce store "${storeName}".
Offer Type: ${offerName}
Tone Style: ${toneDesc}
${prod ? `Product: "${prod.name}", Price: ৳${prodPrice}` : 'General Store Offer'}
${discountText ? `Special Offer / Discount / Coupon: ${discountText}` : ''}
${extraNote ? `Admin Extra Note: ${extraNote}` : ''}
STRICT RULES:
- Language: ${language === 'en' ? 'Polite, energetic English' : 'Natural, warm, trustworthy Bangladeshi Bengali (বাংলা)'}.
- Start greeting with {name} placeholder so each customer gets a personalized message.
- Gender-neutral respectful address ONLY ("আপনি") — never assume "আপু" or "ভাইয়া".
- Keep it concise (4-6 short lines max), mobile-friendly with 2-4 clean emojis.
- NEVER use "**bold**" double asterisks!
- End with a clear 1-line CTA (e.g. reply to order) and the polite opt-out footer: "${language === 'en' ? '(Reply STOP to opt out)' : '(অফার মেসেজ না চাইলে STOP লিখুন)'}".
- Return ONLY the message text, nothing else.`;

    const modelOrder = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
    for (const modelName of modelOrder) {
      for (const key of keys.slice(0, 2)) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 14000);
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(key)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.72, maxOutputTokens: 600 },
            }),
          });
          clearTimeout(t);
          if (!r.ok) continue;
          const j = await r.json();
          const txt = j?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought)?.map((p) => p.text || '').join('').trim();
          if (txt && txt.length > 20) {
            const cleanTxt = txt.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^["'`]+|["'`]+$/g, '').trim();
            return { ok: true, message: cleanTxt, imageUrl: prodImage, aiGenerated: true, model: modelName };
          }
        } catch (_) {}
      }
    }

    return {
      ok: true,
      message: fallbackCopy,
      imageUrl: prodImage,
      aiGenerated: false,
    };
  }

  // ==================== ADMIN REST API ROUTES ====================

  // 1. Overview: config, campaigns, live daily stats, opt-outs, Meta opt-ins, recent logs
  app.get('/api/admin/omnichannel/marketing/overview', adminAuth, (_req, res) => {
    try {
      const store = loadMarketingStore();
      const day = todayKeyBD();
      const campaigns = (store.campaigns || []).map((c) => ({
        ...c,
        recipients: undefined, // keep payload fast; send stats only
      }));
      res.json({
        ok: true,
        config: store.config,
        campaigns,
        todayCounts: store.dailyCounts?.[day] || {},
        optOutCount: (store.optOuts || []).length,
        optOuts: (store.optOuts || []).slice(-50).reverse(),
        metaOptInCount: Object.keys(store.metaOptIns || {}).length,
        logs: (store.logs || []).slice(0, 120),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load marketing overview' });
    }
  });

  // 2. Save marketing config (channels, delays, caps, 4 auto-marketing flows, editable order lifecycle templates)
  app.post('/api/admin/omnichannel/marketing/config', adminAuth, (req, res) => {
    try {
      const store = loadMarketingStore();
      store.config = deepMergeConfig(store.config, req.body || {});
      saveMarketingStore(store);
      res.json({ ok: true, config: store.config });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to save marketing config' });
    }
  });

  // 3. Live Audience Preview + Selectable Manual Contacts List (before sending campaign!)
  app.post('/api/admin/omnichannel/marketing/audience-preview', adminAuth, (req, res) => {
    try {
      const channels = Array.isArray(req.body?.channels) && req.body.channels.length > 0
        ? req.body.channels
        : ['messenger', 'instagram', 'telegram', 'tiktok'];
      const segment = String(req.body?.segment || 'active_window');
      const whatsappBridge = req.body?.whatsappBridge !== false;
      const metaSafeOnly = req.body?.metaSafeOnly !== false;
      const { contacts, summary } = buildAudienceContacts({ channels, segment, whatsappBridge, metaSafeOnly });
      const actionable = contacts.filter((c) => c.deliveryMode !== 'skipped_window');
      res.json({
        ok: true,
        summary,
        contacts: actionable.slice(0, 150).map((c) => ({
          key: c.key,
          channel: c.channel,
          externalUserId: c.externalUserId,
          name: c.name,
          phone: c.phone,
          deliveryMode: c.deliveryMode,
          hoursSinceInbound: c.hoursSinceInbound,
          totalOrders: c.totalOrders,
          deliveredCount: c.deliveredCount,
        })),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Audience preview failed' });
    }
  });

  // 4. AI Marketing Copywriter & Rough Idea Polisher
  app.post('/api/admin/omnichannel/marketing/ai-copy', adminAuth, async (req, res) => {
    try {
      const out = await generateAiMarketingCopy({
        roughIdea: req.body?.roughIdea || '',
        productId: req.body?.productId || '',
        offerType: req.body?.offerType || 'flash_sale',
        discountText: req.body?.discountText || '',
        extraNote: req.body?.extraNote || '',
        tone: req.body?.tone || 'sales',
        language: req.body?.language === 'en' ? 'en' : 'bn',
      });
      res.json(out);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'AI copy generation failed' });
    }
  });

  // 4b. Custom Marketing Banner / Image Upload (base64 data URI -> public /uploads/marketing/ URL)
  app.post('/api/admin/omnichannel/marketing/upload-image', adminAuth, (req, res) => {
    try {
      const dataUrl = String(req.body?.dataUrl || '').trim();
      const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/i);
      if (!match) return res.status(400).json({ error: 'সঠিক ছবি (PNG/JPG/WEBP) আপলোড করুন' });
      const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
      if (!buf.length || buf.length > 5 * 1024 * 1024) {
        return res.status(400).json({ error: 'ছবির সাইজ ৫MB-এর কম হতে হবে' });
      }
      const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
      const ext = extMap[match[1].toLowerCase()] || 'jpg';
      const baseDir = uploadsDir || join(getPersistentDataDirectory(), 'uploads');
      const mktDir = join(baseDir, 'marketing');
      if (!existsSync(mktDir)) mkdirSync(mktDir, { recursive: true });
      const fname = `mkt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      writeFileSync(join(mktDir, fname), buf);
      const brand = typeof resolveStoreBrand === 'function' ? resolveStoreBrand() : { domain: '' };
      const relUrl = `/uploads/marketing/${fname}`;
      const absUrl = brand.domain ? `https://${brand.domain}${relUrl}` : relUrl;
      res.json({ ok: true, url: absUrl, relativeUrl: relUrl });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Image upload failed' });
    }
  });

  // 5. Create & Launch (or Schedule) a Multi-Channel Marketing Campaign (supports Segment OR Hand-Picked Contacts OR Manual Phones!)
  app.post('/api/admin/omnichannel/marketing/campaigns', adminAuth, async (req, res) => {
    try {
      const name = String(req.body?.name || '').trim() || `Campaign ${new Date().toLocaleDateString('bn-BD')}`;
      const channels = Array.isArray(req.body?.channels) && req.body.channels.length > 0
        ? req.body.channels.map((c) => String(c).toLowerCase())
        : ['messenger', 'instagram', 'telegram', 'tiktok'];
      const segment = String(req.body?.segment || 'active_window');
      const message = String(req.body?.message || '').trim();
      const imageUrl = String(req.body?.imageUrl || '').trim();
      const productId = String(req.body?.productId || '').trim();
      const whatsappBridge = req.body?.whatsappBridge !== false;
      const metaSafeOnly = req.body?.metaSafeOnly !== false;
      const scheduledAt = req.body?.scheduledAt ? String(req.body.scheduledAt).trim() : '';
      const selectedKeys = Array.isArray(req.body?.selectedKeys) ? req.body.selectedKeys.map(String).filter(Boolean) : [];
      const manualPhonesRaw = String(req.body?.manualPhones || '').trim();

      if (!message || message.length < 4) {
        return res.status(400).json({ error: 'মার্কেটিং মেসেজ লিখুন (কমপক্ষে ৪ অক্ষর)' });
      }

      const { contacts, summary } = buildAudienceContacts({ channels, segment, whatsappBridge, metaSafeOnly });
      let actionable = contacts.filter((c) => c.deliveryMode !== 'skipped_window');
      if (selectedKeys.length > 0) {
        const keySet = new Set(selectedKeys);
        actionable = actionable.filter((c) => keySet.has(c.key));
      }

      // Optional manual WhatsApp phone numbers pasted directly by admin
      if (manualPhonesRaw) {
        const mStore = loadMarketingStore();
        const existingKeys = new Set(actionable.map((c) => c.key));
        const rawTokens = manualPhonesRaw.split(/[\s,;\n]+/).map((s) => s.trim()).filter(Boolean);
        for (const tok of rawTokens) {
          const ph = normalizeIdentityPhone(tok);
          if (!/^01[3-9]\d{8}$/.test(ph)) continue;
          const k = buildIdentityKey('whatsapp', ph);
          if (existingKeys.has(k) || isOptedOut(mStore, { channel: 'whatsapp', externalUserId: ph, phone: ph })) continue;
          existingKeys.add(k);
          actionable.push({
            key: k,
            channel: 'whatsapp',
            externalUserId: ph,
            businessConnectionId: '',
            name: 'সম্মানিত কাস্টমার',
            phone: ph,
            withinWindow: true,
            metaOptInToken: '',
            deliveryMode: 'direct',
            totalOrders: 0,
            deliveredCount: 0,
            cancelledCount: 0,
            returnedCount: 0,
            lastOrderId: '',
          });
        }
      }

      if (actionable.length === 0) {
        return res.status(400).json({
          error: 'এই ফিল্টারে কোনো মেসেজ পাঠানোর উপযোগী কাস্টমার পাওয়া যায়নি (Meta 24h উইন্ডো বন্ধ থাকলে WhatsApp Bridge চালু করুন অথবা Telegram/WhatsApp সিলেক্ট করুন)।',
          summary,
        });
      }

      const isScheduled = Boolean(scheduledAt && !isNaN(new Date(scheduledAt).getTime()) && new Date(scheduledAt).getTime() > Date.now() + 15000);
      const campId = `mkt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      const campaign = {
        id: campId,
        name,
        status: isScheduled ? 'scheduled' : 'running',
        channels,
        segment,
        message,
        imageUrl,
        productId,
        whatsappBridge,
        metaSafeOnly,
        scheduledAt: isScheduled ? new Date(scheduledAt).toISOString() : '',
        createdAt: nowIso,
        startedAt: isScheduled ? '' : nowIso,
        finishedAt: '',
        stats: {
          total: actionable.length,
          sent: 0,
          fallbackWa: 0,
          skippedWindow: summary.skippedWindow,
          failed: 0,
          pending: actionable.length,
        },
        recipients: actionable.map((c) => ({
          ...c,
          status: 'pending',
          actualChannel: c.channel,
          fallbackUsed: false,
          error: '',
        })),
      };

      const store = loadMarketingStore();
      store.campaigns.unshift(campaign);
      saveMarketingStore(store);

      if (!isScheduled) {
        runCampaignLoop(campId).catch(() => {});
      }

      res.json({
        ok: true,
        campaign: { ...campaign, recipients: undefined },
        summary,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Campaign creation failed' });
    }
  });

  // 6. Pause / Resume / Cancel / Retry Failed on a Campaign
  app.post('/api/admin/omnichannel/marketing/campaigns/:id/:action', adminAuth, (req, res) => {
    try {
      const id = String(req.params.id || '');
      const action = String(req.params.action || '').toLowerCase();
      const store = loadMarketingStore();
      const camp = store.campaigns.find((c) => c.id === id);
      if (!camp) return res.status(404).json({ error: 'Campaign not found' });

      if (action === 'pause' && camp.status === 'running') {
        camp.status = 'paused';
      } else if (action === 'resume' && (camp.status === 'paused' || camp.status === 'scheduled')) {
        camp.status = 'running';
        if (!camp.startedAt) camp.startedAt = new Date().toISOString();
      } else if (action === 'cancel') {
        camp.status = 'cancelled';
        camp.finishedAt = new Date().toISOString();
      } else if (action === 'retry') {
        let retried = 0;
        for (const r of (camp.recipients || [])) {
          if (r.status === 'failed') {
            r.status = 'pending';
            r.error = '';
            retried++;
          }
        }
        if (retried > 0) {
          camp.status = 'running';
          camp.stats.failed = 0;
          camp.stats.pending = (camp.recipients || []).filter((r) => r.status === 'pending').length;
        }
      } else if (action === 'delete') {
        store.campaigns = store.campaigns.filter((c) => c.id !== id);
        saveMarketingStore(store);
        return res.json({ ok: true, deleted: true });
      }

      saveMarketingStore(store);
      if (camp.status === 'running') runCampaignLoop(camp.id).catch(() => {});
      res.json({ ok: true, campaign: { ...camp, recipients: undefined } });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Campaign action failed' });
    }
  });

  // 7. Send 1-Click Test Marketing Message (to any thread or WhatsApp phone before launching!)
  app.post('/api/admin/omnichannel/marketing/test-send', adminAuth, async (req, res) => {
    try {
      const channel = String(req.body?.channel || 'messenger').toLowerCase();
      const target = String(req.body?.target || '').trim();
      const message = String(req.body?.message || '').trim();
      const imageUrl = String(req.body?.imageUrl || '').trim();
      if (!target || !message) return res.status(400).json({ error: 'Target ID/Phone এবং মেসেজ দিন' });

      const cleanPh = normalizeIdentityPhone(target);
      const out = await deliverSingleMarketingMessage({
        contact: {
          key: buildIdentityKey(channel, channel === 'whatsapp' ? cleanPh : target),
          channel,
          externalUserId: channel === 'whatsapp' ? cleanPh : target,
          name: 'Test Customer',
          phone: cleanPh,
          deliveryMode: 'direct',
        },
        text: message,
        imageUrl,
        flowType: 'test_send',
      });
      res.json(out);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Test send failed' });
    }
  });

  // 8. Send Official Meta Marketing Opt-in Request Card to a Messenger Thread
  app.post('/api/admin/omnichannel/marketing/send-optin', adminAuth, async (req, res) => {
    try {
      const externalUserId = String(req.body?.externalUserId || '').trim();
      const title = String(req.body?.title || '🎁 স্পেশাল অফার ও ডিসকাউন্ট অ্যালার্ট').trim();
      const frequency = String(req.body?.frequency || 'DAILY').toUpperCase();
      const out = await sendMetaMarketingOptInPrompt({ externalUserId, title, frequency });
      res.json(out);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Opt-in prompt failed' });
    }
  });

  // 9. Remove someone from STOP Opt-Out list
  app.post('/api/admin/omnichannel/marketing/optout/remove', adminAuth, (req, res) => {
    try {
      const removed = removeOptOut({ key: req.body?.key || '', phone: req.body?.phone || '' });
      res.json({ ok: true, removed });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Opt-out remove failed' });
    }
  });

  return {
    isStopOptOutMessage: (text) => STOP_OPT_OUT_RE.test(String(text || '').trim()),
    recordOptOut,
    recordMetaMarketingOptIn,
    getOrderTemplateConfig: () => loadMarketingStore().config?.orderTemplates || DEFAULT_MARKETING_CONFIG.orderTemplates,
    getChannelEnabledMap: () => loadMarketingStore().config?.channels || DEFAULT_MARKETING_CONFIG.channels,
    buildAudienceContacts,
    runMarketingSchedulerTick,
    loadMarketingStore,
  };
}
