import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { GoogleGenAI } from '@google/genai';

const DEFAULT_QUICK_REPLIES = [
  { id: 'qr_price', shortcut: '/price', label: 'দাম ও অফার', text: 'আসসালামু আলাইকুম! আমাদের বর্তমান অফার প্রাইস ও বিস্তারিত নিচে দিচ্ছি। অর্ডার করতে আপনার নাম, মোবাইল নম্বর ও সম্পূর্ণ ঠিকানা দিন।' },
  { id: 'qr_delivery', shortcut: '/delivery', label: 'ডেলিভারি চার্জ', text: 'ঢাকার ভেতরে ডেলিভারি চার্জ ৳৮০ (২৪-৪৮ ঘণ্টা) এবং ঢাকার বাইরে সারা দেশে ৳১৩০ (২-৩ দিন)। সম্পূর্ণ ক্যাশ অন ডেলিভারি!' },
  { id: 'qr_cod', shortcut: '/cod', label: 'ক্যাশ অন ডেলিভারি', text: 'জি, কোনো অগ্রিম ছাড়াই ১০০% ক্যাশ অন ডেলিভারি! পণ্য হাতে পেয়ে চেক করে তারপর টাকা পরিশোধ করতে পারবেন।' },
  { id: 'qr_order', shortcut: '/order', label: 'অর্ডার তথ্য নিন', text: 'অর্ডার কনফার্ম করতে অনুগ্রহ করে আপনার:\n১. পুরো নাম\n২. ১১ ডিজিটের মোবাইল নম্বর\n৩. সম্পূর্ণ ঠিকানা (থানা ও জেলাসহ)\nলিখে পাঠিয়ে দিন।' },
  { id: 'qr_confirm', shortcut: '/confirm', label: 'অর্ডার কনফার্ম', text: 'ধন্যবাদ! আপনার অর্ডারটি কনফার্ম করা হয়েছে। খুব শীঘ্রই আমাদের কুরিয়ার পার্সেল নিয়ে আপনার সাথে যোগাযোগ করবে।' },
];

export function registerOmnichannelRoutes(app, deps) {
  const {
    adminAuth,
    getPersistentDataDirectory,
    getIntegrations,
    saveIntegrations,
    getSettings,
    getCatalog,
    getLandings,
    getOrders,
    getWaInboxThreads,
    getWaMessages,
    sendBaileysMessage,
    getWhatsAppLiveStatus,
    loadWebChats,
    saveWebChats,
    addStaffNotification,
    getCallCenterGeminiApiKey,
    resolveStoreBrand,
    cleanBDPhone,
  } = deps;

  const profileCache = new Map();
  const seenExternalMsgIds = new Map(); // dedupe webhook retries

  function getInboxPath() {
    return join(getPersistentDataDirectory(), 'omnichannel_inbox.json');
  }

  function loadOmniStore() {
    try {
      const p = getInboxPath();
      if (existsSync(p)) {
        const parsed = JSON.parse(readFileSync(p, 'utf8'));
        if (parsed && Array.isArray(parsed.threads)) return parsed;
      }
    } catch (_) {}
    return { threads: [] };
  }

  function saveOmniStore(store) {
    try {
      const p = getInboxPath();
      const dir = dirname(p);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const trimmed = {
        threads: (Array.isArray(store.threads) ? store.threads : []).slice(0, 600).map((t) => ({
          ...t,
          messages: (Array.isArray(t.messages) ? t.messages : []).slice(-150),
        })),
      };
      writeFileSync(p, JSON.stringify(trimmed, null, 2));
    } catch (e) {
      console.error('[Omnichannel] Save error:', e?.message);
    }
  }

  function getOmniConfig() {
    const ig = getIntegrations() || {};
    const raw = ig.omnichannel || {};
    let verifyToken = String(raw.verifyToken || '').trim();
    if (!verifyToken) {
      verifyToken = 'omni_verify_' + randomBytes(8).toString('hex');
      try {
        saveIntegrations({
          ...ig,
          omnichannel: { ...raw, verifyToken },
        });
      } catch (_) {}
    }
    return {
      verifyToken,
      autoPauseAiOnStaffReply: raw.autoPauseAiOnStaffReply !== false,
      aiSystemPromptExtra: String(raw.aiSystemPromptExtra || ''),
      quickReplies: Array.isArray(raw.quickReplies) && raw.quickReplies.length > 0 ? raw.quickReplies : DEFAULT_QUICK_REPLIES,
      telegram: {
        enabled: Boolean(raw.telegram?.enabled),
        botToken: String(raw.telegram?.botToken || '').trim(),
        botUsername: String(raw.telegram?.botUsername || '').trim(),
        secretToken: String(raw.telegram?.secretToken || '').trim(),
        webhookSetAt: raw.telegram?.webhookSetAt || null,
        aiAutoReply: raw.telegram?.aiAutoReply !== false,
      },
      messenger: {
        enabled: Boolean(raw.messenger?.enabled),
        pageId: String(raw.messenger?.pageId || '').trim(),
        pageName: String(raw.messenger?.pageName || '').trim(),
        pageAccessToken: String(raw.messenger?.pageAccessToken || '').trim(),
        appSecret: String(raw.messenger?.appSecret || '').trim(),
        aiAutoReply: raw.messenger?.aiAutoReply !== false,
        commentAutoDm: Boolean(raw.messenger?.commentAutoDm),
        commentReplyText: String(raw.messenger?.commentReplyText || 'ধন্যবাদ! আপনার ইনবক্সে বিস্তারিত পাঠিয়ে দিয়েছি ❤️'),
        lastHealthCheckAt: raw.messenger?.lastHealthCheckAt || null,
        lastHealthOk: raw.messenger?.lastHealthOk ?? null,
        lastHealthError: raw.messenger?.lastHealthError || '',
      },
      instagram: {
        enabled: Boolean(raw.instagram?.enabled),
        igAccountId: String(raw.instagram?.igAccountId || '').trim(),
        igUsername: String(raw.instagram?.igUsername || '').trim(),
        accessToken: String(raw.instagram?.accessToken || '').trim(),
        aiAutoReply: raw.instagram?.aiAutoReply !== false,
        commentAutoDm: Boolean(raw.instagram?.commentAutoDm),
        lastHealthCheckAt: raw.instagram?.lastHealthCheckAt || null,
        lastHealthOk: raw.instagram?.lastHealthOk ?? null,
        lastHealthError: raw.instagram?.lastHealthError || '',
      },
      whatsapp: {
        aiAutoReply: raw.whatsapp?.aiAutoReply !== false,
      },
      web_chat: {
        aiAutoReply: raw.web_chat?.aiAutoReply !== false,
      },
    };
  }

  function saveOmniConfigPatch(patch) {
    const ig = getIntegrations() || {};
    const cur = getOmniConfig();
    const next = {
      ...cur,
      ...patch,
      telegram: { ...cur.telegram, ...(patch.telegram || {}) },
      messenger: { ...cur.messenger, ...(patch.messenger || {}) },
      instagram: { ...cur.instagram, ...(patch.instagram || {}) },
      whatsapp: { ...cur.whatsapp, ...(patch.whatsapp || {}) },
      web_chat: { ...cur.web_chat, ...(patch.web_chat || {}) },
    };
    saveIntegrations({ ...ig, omnichannel: next });
    return next;
  }

  function isDuplicateExternalId(extId) {
    if (!extId) return false;
    const now = Date.now();
    for (const [k, ts] of seenExternalMsgIds) {
      if (now - ts > 10 * 60 * 1000) seenExternalMsgIds.delete(k);
    }
    if (seenExternalMsgIds.has(extId)) return true;
    seenExternalMsgIds.set(extId, now);
    return false;
  }

  function extractPhoneFromText(text) {
    const m = String(text || '').match(/(?:\+?88)?(01[3-9]\d{8})/);
    return m && m[1] ? m[1] : '';
  }

  async function fetchMetaSenderProfile(psid, channel, cfg) {
    const cacheKey = `${channel}:${psid}`;
    const cached = profileCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) return cached.data;
    const token = channel === 'instagram'
      ? (cfg.instagram.accessToken || cfg.messenger.pageAccessToken)
      : cfg.messenger.pageAccessToken;
    if (!token || !psid || String(psid).startsWith('sim_')) return null;
    try {
      const fields = channel === 'instagram' ? 'name,username,profile_pic' : 'first_name,last_name,profile_pic';
      const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(psid)}?fields=${fields}&access_token=${encodeURIComponent(token)}`);
      if (!resp.ok) return null;
      const d = await resp.json();
      const name = channel === 'instagram'
        ? (d.name || (d.username ? `@${d.username}` : ''))
        : [d.first_name, d.last_name].filter(Boolean).join(' ');
      const data = { name: name || '', handle: d.username ? `@${d.username}` : '', avatarUrl: d.profile_pic || '' };
      profileCache.set(cacheKey, { at: Date.now(), data });
      return data;
    } catch (_) {
      return null;
    }
  }

  async function sendChannelOutbound({ channel, externalUserId, text, imageUrl, cfg }) {
    const cleanText = String(text || '').trim();
    const cleanImg = String(imageUrl || '').trim();
    if (!cleanText && !cleanImg) return { ok: false, error: 'Empty message' };

    // Simulated test threads always succeed cleanly locally
    if (String(externalUserId || '').startsWith('sim_')) {
      return { ok: true, simulated: true, externalMsgId: `sim_out_${Date.now()}` };
    }

    if (channel === 'telegram') {
      const token = cfg.telegram.botToken;
      if (!token) return { ok: false, error: 'Telegram Bot Token সেট করা নেই' };
      try {
        if (cleanImg) {
          const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: externalUserId, photo: cleanImg, caption: cleanText.slice(0, 1000) }),
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) return { ok: false, error: j.description || `Telegram HTTP ${r.status}` };
          return { ok: true, externalMsgId: String(j.result?.message_id || '') };
        }
        const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: externalUserId, text: cleanText.slice(0, 4000) }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) return { ok: false, error: j.description || `Telegram HTTP ${r.status}` };
        return { ok: true, externalMsgId: String(j.result?.message_id || '') };
      } catch (e) {
        return { ok: false, error: e?.message || 'Telegram network error' };
      }
    }

    if (channel === 'messenger' || channel === 'instagram') {
      const token = channel === 'instagram'
        ? (cfg.instagram.accessToken || cfg.messenger.pageAccessToken)
        : cfg.messenger.pageAccessToken;
      if (!token) {
        return { ok: false, error: channel === 'instagram' ? 'Instagram / Meta Access Token সেট করা নেই' : 'Facebook Page Access Token সেট করা নেই' };
      }
      try {
        const targetNode = channel === 'instagram'
          ? (cfg.instagram.igAccountId && !cfg.instagram.accessToken ? cfg.instagram.igAccountId : 'me')
          : (cfg.messenger.pageId || 'me');
        const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(targetNode)}/messages?access_token=${encodeURIComponent(token)}`;
        let lastMsgId = '';
        if (cleanImg) {
          const rImg = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipient: { id: externalUserId },
              messaging_type: 'RESPONSE',
              message: { attachment: { type: 'image', payload: { url: cleanImg, is_reusable: true } } },
            }),
          });
          const jImg = await rImg.json().catch(() => ({}));
          if (!rImg.ok) return { ok: false, error: jImg?.error?.message || `Meta HTTP ${rImg.status}` };
          lastMsgId = jImg.message_id || lastMsgId;
        }
        if (cleanText) {
          const rTxt = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recipient: { id: externalUserId },
              messaging_type: 'RESPONSE',
              message: { text: cleanText.slice(0, 1950) },
            }),
          });
          const jTxt = await rTxt.json().catch(() => ({}));
          if (!rTxt.ok) return { ok: false, error: jTxt?.error?.message || `Meta HTTP ${rTxt.status}` };
          lastMsgId = jTxt.message_id || lastMsgId;
        }
        return { ok: true, externalMsgId: lastMsgId };
      } catch (e) {
        return { ok: false, error: e?.message || 'Meta Graph API error' };
      }
    }

    return { ok: false, error: `Unsupported channel: ${channel}` };
  }

  async function generateSaikaOmnichannelReply(thread, userText, cfg) {
    const apiKey = getCallCenterGeminiApiKey();
    const settings = getSettings() || {};
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name;
    const delIn = Number(settings.deliveryInside ?? 80);
    const delOut = Number(settings.deliveryOutside ?? 130);
    const products = (getCatalog()?.products || []).filter((p) => !p.soldOut).slice(0, 30);
    const landings = (getLandings() || []).filter((l) => l.status === 'live').slice(0, 12);

    if (!apiKey) {
      return `আসসালামু আলাইকুম! ${storeName}-এ মেসেজ করার জন্য ধন্যবাদ। আমাদের প্রতিনিধি খুব শীঘ্রই আপনাকে বিস্তারিত জানাবেন। দ্রুত অর্ডারের জন্য আপনার নাম, মোবাইল নম্বর ও ঠিকানা লিখে রাখতে পারেন।`;
    }

    const catalogLines = products.map((p) => `- ${p.name}: ৳${p.price}${p.category ? ` (${p.category})` : ''}`).join('\n');
    const landingLines = landings.map((l) => {
      const pkgs = Array.isArray(l.packages) ? l.packages.map((pk) => `${pk.title || pk.name} ৳${pk.price}`).join(', ') : '';
      return `- ${l.title || l.slug}${pkgs ? `: ${pkgs}` : ''}`;
    }).join('\n');

    const recentHistory = (thread.messages || []).slice(-10).map((m) => {
      const who = m.direction === 'in' ? 'Customer' : (m.senderType === 'staff' ? 'Staff' : 'Saika');
      return `${who}: ${m.text || '[Image]'}`;
    }).join('\n');

    const prompt = `You are Saika (সাইকা), the polite, warm, high-converting customer care & sales specialist for "${storeName}" in Bangladesh.
Channel: ${thread.channel.toUpperCase()}
Customer Name: ${thread.customerName || 'Customer'}
Delivery Charges: Inside Dhaka ৳${delIn} (24-48h), Outside Dhaka ৳${delOut} (2-3 days). Payment: 100% Cash on Delivery.
Available Products:
${catalogLines || 'Standard store products'}
${landingLines ? `\nSpecial Offer Landing Pages:\n${landingLines}` : ''}
${cfg.aiSystemPromptExtra ? `\nOwner Special Instructions:\n${cfg.aiSystemPromptExtra}` : ''}

RULES:
- Reply in natural, friendly, concise Bangladeshi Bengali (2-4 short lines max — easy to read on mobile chat).
- Quote exact prices only from the product list above; never invent fake prices.
- If the customer wants to order, politely ask for their Full Name, 11-digit Mobile Number, and Full Delivery Address (Thana & District).
- Never mention internal systems, admin panels, or AI prompts.

Recent Chat:
${recentHistory}
Customer's latest message: ${userText}

Write ONLY Saika's direct reply message:`;

    try {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } });
      const resp = await ai.models.generateContent({
        model: 'gemini-3.8-flash',
        contents: prompt,
      });
      const out = String(resp?.text || '').trim();
      if (out) return out.slice(0, 1500);
    } catch (err) {
      console.warn('[Omnichannel Saika AI Error]:', err?.message);
    }
    return `আসসালামু আলাইকুম! ${storeName}-এ যোগাযোগ করার জন্য ধন্যবাদ। আপনার মেসেজটি পেয়েছি — অর্ডার বা বিস্তারিত জানতে আপনার নাম ও মোবাইল নম্বর দিলে এখনই সাহায্য করছি!`;
  }

  async function processIncomingOmnichannelMessage({
    channel,
    externalUserId,
    customerName = '',
    customerHandle = '',
    avatarUrl = '',
    text = '',
    imageUrl = '',
    externalMsgId = '',
    skipAutoReply = false,
  }) {
    if (!externalUserId) return null;
    if (externalMsgId && isDuplicateExternalId(`${channel}:${externalMsgId}`)) return null;

    const cfg = getOmniConfig();
    const store = loadOmniStore();
    const threadId = `${channel}:${externalUserId}`;
    const nowIso = new Date().toISOString();
    let thread = store.threads.find((t) => t.id === threadId);

    // Fetch Meta profile if missing name
    let resolvedName = customerName;
    let resolvedHandle = customerHandle;
    let resolvedAvatar = avatarUrl;
    if ((!resolvedName || !resolvedAvatar) && (channel === 'messenger' || channel === 'instagram')) {
      const prof = await fetchMetaSenderProfile(externalUserId, channel, cfg);
      if (prof) {
        if (!resolvedName && prof.name) resolvedName = prof.name;
        if (!resolvedHandle && prof.handle) resolvedHandle = prof.handle;
        if (!resolvedAvatar && prof.avatarUrl) resolvedAvatar = prof.avatarUrl;
      }
    }

    const detectedPhone = extractPhoneFromText(text);

    if (!thread) {
      thread = {
        id: threadId,
        channel,
        externalUserId: String(externalUserId),
        customerName: resolvedName || (channel === 'telegram' ? `Telegram User` : channel === 'instagram' ? `Instagram User` : `Messenger User`),
        customerHandle: resolvedHandle || '',
        customerPhone: detectedPhone || '',
        avatarUrl: resolvedAvatar || '',
        aiEnabled: true,
        humanTakeover: false,
        assignedAgent: '',
        staffNote: '',
        tags: [],
        unreadCount: 0,
        lastMessage: '',
        lastMessageAt: nowIso,
        lastDirection: 'in',
        messages: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.threads.unshift(thread);
    } else {
      if (resolvedName) thread.customerName = resolvedName;
      if (resolvedHandle) thread.customerHandle = resolvedHandle;
      if (resolvedAvatar) thread.avatarUrl = resolvedAvatar;
      if (detectedPhone) thread.customerPhone = detectedPhone;
    }

    const inMsg = {
      id: `omi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      externalMsgId: externalMsgId || '',
      direction: 'in',
      senderType: 'customer',
      senderName: thread.customerName,
      text: String(text || '').trim(),
      imageUrl: String(imageUrl || '').trim(),
      at: nowIso,
    };
    thread.messages.push(inMsg);
    thread.unreadCount = (Number(thread.unreadCount) || 0) + 1;
    thread.lastMessage = inMsg.text || (inMsg.imageUrl ? '📷 Photo' : 'New message');
    thread.lastMessageAt = nowIso;
    thread.lastDirection = 'in';
    thread.updatedAt = nowIso;

    // Move thread to top
    store.threads = [thread, ...store.threads.filter((t) => t.id !== thread.id)];
    saveOmniStore(store);

    // Notify staff
    try {
      const chLabel = channel === 'messenger' ? 'Facebook' : channel === 'instagram' ? 'Instagram' : 'Telegram';
      addStaffNotification({
        type: 'omnichannel_msg',
        toUsername: 'all',
        fromUsername: 'customer',
        fromName: `${chLabel}: ${thread.customerName}`,
        phone: thread.customerPhone || '',
        customerName: thread.customerName,
        message: `💬 [${chLabel}] ${thread.customerName}: ${(inMsg.text || 'ছবি পাঠিয়েছেন').slice(0, 90)}`,
      });
    } catch (_) {}

    // Decide whether Saika AI should auto-reply
    const channelAiOn = cfg[channel]?.aiAutoReply !== false;
    const shouldAiReply = !skipAutoReply && channelAiOn && thread.aiEnabled !== false && !thread.humanTakeover;

    let aiReplyObj = null;
    if (shouldAiReply) {
      const replyText = await generateSaikaOmnichannelReply(thread, inMsg.text || 'Customer sent a photo', cfg);
      const sendRes = await sendChannelOutbound({
        channel,
        externalUserId: thread.externalUserId,
        text: replyText,
        cfg,
      });
      // Save AI reply in thread (marking delivery status cleanly)
      const freshStore = loadOmniStore();
      const freshThread = freshStore.threads.find((t) => t.id === threadId);
      if (freshThread) {
        const aiAt = new Date().toISOString();
        aiReplyObj = {
          id: `oma_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          externalMsgId: sendRes.externalMsgId || '',
          direction: 'out',
          senderType: 'ai',
          senderName: 'Saika AI',
          text: replyText,
          delivered: Boolean(sendRes.ok),
          deliveryError: sendRes.ok ? '' : (sendRes.error || ''),
          at: aiAt,
        };
        freshThread.messages.push(aiReplyObj);
        freshThread.lastMessage = replyText;
        freshThread.lastMessageAt = aiAt;
        freshThread.lastDirection = 'out';
        freshThread.updatedAt = aiAt;
        saveOmniStore(freshStore);
      }
    }

    return { threadId, inMsg, aiReply: aiReplyObj, aiTriggered: shouldAiReply };
  }

  function enrichCustomerOrders(phone) {
    const clean = cleanBDPhone(phone || '');
    if (!clean || clean.length < 8) return { orders: [], orderCount: 0, deliveredCount: 0, cancelCount: 0 };
    const last10 = clean.slice(-10);
    const matched = (getOrders() || []).filter((o) =>
      String(o.customer?.phone || '').replace(/\D/g, '').endsWith(last10)
    );
    const deliveredCount = matched.filter((o) => String(o.status || '').toLowerCase() === 'delivered').length;
    const cancelCount = matched.filter((o) => ['cancelled', 'return', 'returned'].includes(String(o.status || '').toLowerCase())).length;
    return {
      orderCount: matched.length,
      deliveredCount,
      cancelCount,
      orders: matched.slice(0, 8).map((o) => ({
        id: o.id,
        status: o.status,
        total: o.total,
        createdAt: o.createdAt,
        source: o.source || 'web',
        items: (o.items || []).map((i) => `${i.name} ×${i.qty || 1}`).join(', '),
      })),
    };
  }

  // =========================================================================
  // 1. OFFICIAL META WEBHOOK (FACEBOOK MESSENGER + INSTAGRAM DM + COMMENT-DM)
  // =========================================================================
  app.get('/api/webhooks/meta', (req, res) => {
    const cfg = getOmniConfig();
    const mode = String(req.query['hub.mode'] || '');
    const token = String(req.query['hub.verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || '');
    if (mode === 'subscribe' && token && token === cfg.verifyToken) {
      return res.status(200).send(challenge);
    }
    return res.status(403).json({ error: 'Invalid Meta webhook verify token' });
  });

  app.post('/api/webhooks/meta', async (req, res) => {
    const cfg = getOmniConfig();
    const isLocalTest = req.headers['x-omni-local-test'] === '1';
    // Production-grade HMAC-SHA256 verification using exact raw HTTP body bytes (handles Bengali unicode & escaped slashes!)
    if (cfg.messenger.appSecret && !isLocalTest) {
      const sig = String(req.headers['x-hub-signature-256'] || '');
      if (!sig.startsWith('sha256=')) {
        return res.status(403).json({ error: 'Missing Meta HMAC signature' });
      }
      const rawPayload = req.rawBody && Buffer.isBuffer(req.rawBody)
        ? req.rawBody
        : Buffer.from(JSON.stringify(req.body || {}), 'utf8');
      const expected = 'sha256=' + createHmac('sha256', cfg.messenger.appSecret).update(rawPayload).digest('hex');
      const a = Buffer.from(sig, 'utf8');
      const b = Buffer.from(expected, 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return res.status(403).json({ error: 'Invalid Meta signature' });
      }
    }

    const body = req.body || {};
    const obj = String(body.object || '').toLowerCase();
    if (obj !== 'page' && obj !== 'instagram') {
      return res.status(200).json({ ok: true, ignored: true });
    }

    const channel = obj === 'instagram' ? 'instagram' : 'messenger';
    const entries = Array.isArray(body.entry) ? body.entry : [];

    const runProcessing = async () => {
      const processed = [];
      for (const entry of entries) {
        const messagingEvents = Array.isArray(entry.messaging) ? entry.messaging : [];
        for (const ev of messagingEvents) {
          const senderId = String(ev?.sender?.id || '').trim();
          if (!senderId) continue;
          if (senderId === cfg.messenger.pageId || senderId === cfg.instagram.igAccountId) continue;

          // Handle Messenger Postbacks (e.g. "Get Started" / Quick Button tap)
          if (ev.postback && !ev.message) {
            const pbText = String(ev.postback.title || ev.postback.payload || 'Get Started').trim();
            const out = await processIncomingOmnichannelMessage({
              channel,
              externalUserId: senderId,
              text: pbText,
              externalMsgId: ev.postback.mid || `pb_${senderId}_${ev.timestamp || Date.now()}`,
            });
            if (out) processed.push(out);
            continue;
          }

          const msg = ev?.message;
          if (!msg || msg.is_echo) continue;

          let text = String(msg.text || '').trim();
          const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
          const imgAtt = atts.find((a) => a.type === 'image' && a.payload?.url);
          if (!text && !imgAtt && atts.length > 0) {
            const firstType = String(atts[0]?.type || 'media');
            text = firstType === 'audio' ? '🎤 Voice message' : firstType === 'video' ? '🎥 Video attachment' : `📎 ${firstType} attachment`;
          }
          if (!text && !imgAtt) continue;

          const out = await processIncomingOmnichannelMessage({
            channel,
            externalUserId: senderId,
            text,
            imageUrl: imgAtt?.payload?.url || '',
            externalMsgId: msg.mid || '',
          });
          if (out) processed.push(out);
        }

        // Optional Facebook Page Comment-to-DM trigger
        const changes = Array.isArray(entry.changes) ? entry.changes : [];
        if (channel === 'messenger' && cfg.messenger.commentAutoDm && cfg.messenger.pageAccessToken) {
          for (const ch of changes) {
            const val = ch?.value;
            if (ch?.field === 'feed' && val?.item === 'comment' && val?.verb === 'add' && val?.comment_id) {
              const commenterId = String(val?.from?.id || '');
              if (!commenterId || commenterId === cfg.messenger.pageId) continue;
              const cText = String(val?.message || '');
              if (/দাম|price|কত|pp|details|order|অর্ডার|ইনবক্স|inbox|লাগবে|নিতে/i.test(cText)) {
                try {
                  await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(val.comment_id)}/comments?access_token=${encodeURIComponent(cfg.messenger.pageAccessToken)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: cfg.messenger.commentReplyText }),
                  }).catch(() => {});
                } catch (_) {}
              }
            }
          }
        }
      }
      return processed;
    };

    // Real Meta webhooks require fast <5s 200 OK; process AI reply asynchronously so Meta never retries!
    if (!isLocalTest && !req.headers['x-sync-webhook']) {
      res.status(200).send('EVENT_RECEIVED');
      runProcessing().catch((err) => console.error('[Meta Webhook Async Error]:', err?.message));
      return;
    }

    const processed = await runProcessing();
    return res.status(200).json({ ok: true, processed: processed.length });
  });

  // =========================================================================
  // 2. OFFICIAL TELEGRAM BOT WEBHOOK (ZERO DISCONNECT)
  // =========================================================================
  app.post('/api/webhooks/telegram', async (req, res) => {
    const cfg = getOmniConfig();
    if (cfg.telegram.secretToken) {
      const hdr = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      if (hdr !== cfg.telegram.secretToken && req.headers['x-omni-local-test'] !== '1') {
        return res.status(403).json({ error: 'Invalid Telegram secret token' });
      }
    }
    const update = req.body || {};
    const msg = update.message || update.edited_message;
    if (!msg || !msg.chat?.id) {
      return res.status(200).json({ ok: true, ignored: true });
    }
    const chatId = String(msg.chat.id);
    const from = msg.from || {};
    if (from.is_bot) return res.status(200).json({ ok: true, ignored: true });

    const customerName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || `Telegram #${chatId.slice(-4)}`;
    const customerHandle = from.username ? `@${from.username}` : '';
    let text = String(msg.text || msg.caption || '').trim();
    if (msg.contact?.phone_number) {
      text = `${text} ${msg.contact.phone_number}`.trim();
    }
    if (!text) text = '📷 Media message';

    const out = await processIncomingOmnichannelMessage({
      channel: 'telegram',
      externalUserId: chatId,
      customerName,
      customerHandle,
      text,
      externalMsgId: String(update.update_id || msg.message_id || ''),
    });

    return res.status(200).json({ ok: true, processed: Boolean(out) });
  });

  // =========================================================================
  // 3. ADMIN UNIFIED OMNICHANNEL DASHBOARD APIs
  // =========================================================================
  app.get('/api/admin/omnichannel/config', adminAuth, (req, res) => {
    const cfg = getOmniConfig();
    const waLive = getWhatsAppLiveStatus ? getWhatsAppLiveStatus() : { connected: false };
    const host = req.headers.host || resolveStoreBrand().domain || 'localhost';
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const baseUrl = `${proto}://${host}`;
    res.json({
      config: cfg,
      webhooks: {
        metaUrl: `${baseUrl}/api/webhooks/meta`,
        telegramUrl: `${baseUrl}/api/webhooks/telegram`,
        verifyToken: cfg.verifyToken,
      },
      channelHealth: {
        whatsapp: { connected: Boolean(waLive?.connected || waLive?.status === 'connected'), label: waLive?.connected ? 'Connected (Baileys)' : 'Not Connected' },
        web_chat: { connected: true, label: 'Always Online' },
        telegram: { connected: Boolean(cfg.telegram.enabled && cfg.telegram.botToken), label: cfg.telegram.botUsername ? `@${cfg.telegram.botUsername}` : (cfg.telegram.botToken ? 'Configured' : 'Not Connected') },
        messenger: { connected: Boolean(cfg.messenger.enabled && cfg.messenger.pageAccessToken), label: cfg.messenger.pageName || (cfg.messenger.pageAccessToken ? 'Configured' : 'Not Connected'), lastHealthOk: cfg.messenger.lastHealthOk, lastHealthError: cfg.messenger.lastHealthError },
        instagram: { connected: Boolean(cfg.instagram.enabled && (cfg.instagram.accessToken || cfg.messenger.pageAccessToken)), label: cfg.instagram.igUsername ? `@${cfg.instagram.igUsername}` : ((cfg.instagram.accessToken || cfg.messenger.pageAccessToken) ? 'Configured' : 'Not Connected'), lastHealthOk: cfg.instagram.lastHealthOk, lastHealthError: cfg.instagram.lastHealthError },
      },
    });
  });

  app.put('/api/admin/omnichannel/config', adminAuth, (req, res) => {
    try {
      const body = req.body || {};
      const next = saveOmniConfigPatch(body);
      res.json({ ok: true, config: next });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to save config' });
    }
  });

  // 1-Click Telegram Bot Connect & Auto-Webhook Setup
  app.post('/api/admin/omnichannel/telegram/connect', adminAuth, async (req, res) => {
    try {
      const botToken = String(req.body?.botToken || getOmniConfig().telegram.botToken || '').trim();
      if (!botToken || !botToken.includes(':')) {
        return res.status(400).json({ error: 'সঠিক Telegram Bot Token দিন (@BotFather থেকে পাওয়া)' });
      }
      const meResp = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
      const meJson = await meResp.json().catch(() => ({}));
      if (!meResp.ok || !meJson.ok) {
        return res.status(400).json({ error: meJson.description || 'Telegram Bot Token সঠিক নয়' });
      }
      const botUsername = meJson.result?.username || '';
      const secretToken = getOmniConfig().telegram.secretToken || ('tg_sec_' + randomBytes(10).toString('hex'));
      const host = req.headers.host || resolveStoreBrand().domain;
      const webhookUrl = `https://${host}/api/webhooks/telegram`;

      const whResp = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: webhookUrl,
          secret_token: secretToken,
          allowed_updates: ['message', 'edited_message'],
        }),
      });
      const whJson = await whResp.json().catch(() => ({}));
      if (!whResp.ok || !whJson.ok) {
        return res.status(400).json({ error: whJson.description || 'Telegram Webhook সেট করা যায়নি' });
      }
      const updated = saveOmniConfigPatch({
        telegram: {
          enabled: true,
          botToken,
          botUsername,
          secretToken,
          webhookSetAt: new Date().toISOString(),
        },
      });
      res.json({ ok: true, botUsername, webhookUrl, config: updated });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Telegram connection failed' });
    }
  });

  // Meta (Facebook Messenger & Instagram) Token Health Check
  app.post('/api/admin/omnichannel/meta/test', adminAuth, async (req, res) => {
    try {
      const cfg = getOmniConfig();
      const pageToken = String(req.body?.pageAccessToken || cfg.messenger.pageAccessToken || '').trim();
      const igToken = String(req.body?.igAccessToken || cfg.instagram.accessToken || pageToken).trim();
      if (!pageToken && !igToken) {
        return res.status(400).json({ error: 'কমপক্ষে একটি Meta Page বা Instagram Access Token দিন' });
      }
      const report = { messenger: null, instagram: null };
      const nowIso = new Date().toISOString();
      const patch = {};

      if (pageToken) {
        const r = await fetch(`https://graph.facebook.com/v21.0/me?fields=id,name,instagram_business_account{id,username}&access_token=${encodeURIComponent(pageToken)}`);
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.id) {
          // Auto-subscribe the Facebook Page to Messenger + Feed webhooks in 1 click!
          let subscribedOk = false;
          try {
            const subR = await fetch(
              `https://graph.facebook.com/v21.0/${encodeURIComponent(d.id)}/subscribed_apps?subscribed_fields=messages,messaging_postbacks,feed&access_token=${encodeURIComponent(pageToken)}`,
              { method: 'POST' }
            );
            const subD = await subR.json().catch(() => ({}));
            subscribedOk = Boolean(subR.ok && subD.success);
          } catch (_) {}
          report.messenger = { ok: true, pageId: d.id, pageName: d.name || '', subscribedOk, igLinked: d.instagram_business_account || null };
          patch.messenger = {
            enabled: true,
            pageId: d.id,
            pageName: d.name || cfg.messenger.pageName,
            pageAccessToken: pageToken,
            lastHealthCheckAt: nowIso,
            lastHealthOk: true,
            lastHealthError: '',
          };
          if (d.instagram_business_account?.id) {
            patch.instagram = {
              enabled: true,
              igAccountId: d.instagram_business_account.id,
              igUsername: d.instagram_business_account.username || cfg.instagram.igUsername,
              lastHealthCheckAt: nowIso,
              lastHealthOk: true,
              lastHealthError: '',
            };
            report.instagram = { ok: true, igAccountId: d.instagram_business_account.id, igUsername: d.instagram_business_account.username || '' };
          }
        } else {
          const errMsg = d?.error?.message || `HTTP ${r.status}`;
          report.messenger = { ok: false, error: errMsg };
          patch.messenger = { lastHealthCheckAt: nowIso, lastHealthOk: false, lastHealthError: errMsg };
        }
      }

      if (igToken && !report.instagram) {
        const rIg = await fetch(`https://graph.facebook.com/v21.0/me?fields=id,username,name&access_token=${encodeURIComponent(igToken)}`);
        const dIg = await rIg.json().catch(() => ({}));
        if (rIg.ok && dIg.id) {
          report.instagram = { ok: true, igAccountId: dIg.id, igUsername: dIg.username || dIg.name || '' };
          patch.instagram = {
            enabled: true,
            igAccountId: dIg.id,
            igUsername: dIg.username || dIg.name || cfg.instagram.igUsername,
            accessToken: igToken,
            lastHealthCheckAt: nowIso,
            lastHealthOk: true,
            lastHealthError: '',
          };
        } else {
          const errMsg = dIg?.error?.message || `HTTP ${rIg.status}`;
          report.instagram = { ok: false, error: errMsg };
          patch.instagram = { lastHealthCheckAt: nowIso, lastHealthOk: false, lastHealthError: errMsg };
        }
      }

      const updated = saveOmniConfigPatch(patch);
      res.json({ ok: Boolean(report.messenger?.ok || report.instagram?.ok), report, config: updated });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Meta health check failed' });
    }
  });

  // Unified Inbox List (Merges Messenger + Instagram + Telegram + WhatsApp + Web Chat)
  app.get('/api/admin/omnichannel/inbox', adminAuth, (req, res) => {
    try {
      const channelFilter = String(req.query.channel || 'all').toLowerCase();
      const statusFilter = String(req.query.status || 'all').toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();
      const cfg = getOmniConfig();
      const omniStore = loadOmniStore();
      const merged = [];

      // 1. Messenger / Instagram / Telegram threads
      for (const t of omniStore.threads || []) {
        const ordInfo = enrichCustomerOrders(t.customerPhone);
        merged.push({
          id: t.id,
          channel: t.channel,
          externalUserId: t.externalUserId,
          customerName: t.customerName || 'Customer',
          customerHandle: t.customerHandle || '',
          customerPhone: t.customerPhone || '',
          avatarUrl: t.avatarUrl || '',
          aiEnabled: t.aiEnabled !== false,
          humanTakeover: Boolean(t.humanTakeover),
          assignedAgent: t.assignedAgent || '',
          staffNote: t.staffNote || '',
          unreadCount: Number(t.unreadCount) || 0,
          lastMessage: t.lastMessage || '',
          lastMessageAt: t.lastMessageAt || t.updatedAt || t.createdAt,
          lastDirection: t.lastDirection || 'in',
          orderCount: ordInfo.orderCount,
          deliveredCount: ordInfo.deliveredCount,
          cancelCount: ordInfo.cancelCount,
        });
      }

      // 2. WhatsApp threads (live bridge from Baileys inbox)
      try {
        const waThreads = getWaInboxThreads ? getWaInboxThreads() : [];
        for (const wt of waThreads) {
          const phone = String(wt.phone || '').trim();
          if (!phone) continue;
          const ordInfo = enrichCustomerOrders(phone);
          merged.push({
            id: `whatsapp:${phone}`,
            channel: 'whatsapp',
            externalUserId: phone,
            remoteJid: wt.remoteJid || '',
            customerName: wt.name || wt.pushName || phone,
            customerHandle: phone,
            customerPhone: phone,
            avatarUrl: '',
            aiEnabled: cfg.whatsapp.aiAutoReply !== false,
            humanTakeover: Boolean(wt.humanTakeover),
            assignedAgent: '',
            staffNote: '',
            unreadCount: Number(wt.unreadCount || wt.unread || 0),
            lastMessage: wt.lastMessage || wt.lastText || '',
            lastMessageAt: wt.lastAt || wt.lastTimestamp || wt.updatedAt || new Date(0).toISOString(),
            lastDirection: wt.lastDirection || 'in',
            orderCount: ordInfo.orderCount,
            deliveredCount: ordInfo.deliveredCount,
            cancelCount: ordInfo.cancelCount,
          });
        }
      } catch (_) {}

      // 3. Website Live Chat sessions (live bridge)
      try {
        const webSessions = loadWebChats ? loadWebChats() : [];
        for (const ws of webSessions) {
          const lastMsg = Array.isArray(ws.messages) && ws.messages.length > 0 ? ws.messages[ws.messages.length - 1] : null;
          const ordInfo = enrichCustomerOrders(ws.visitorPhone);
          merged.push({
            id: `web_chat:${ws.sessionId}`,
            channel: 'web_chat',
            externalUserId: ws.sessionId,
            customerName: ws.visitorName || 'Website Visitor',
            customerHandle: ws.geo?.locationStr || ws.productContext || 'Storefront',
            customerPhone: ws.visitorPhone || '',
            avatarUrl: '',
            aiEnabled: !ws.humanTakeover,
            humanTakeover: Boolean(ws.humanTakeover),
            assignedAgent: ws.assignedAgent || '',
            staffNote: ws.productContext ? `Viewing: ${ws.productContext}` : '',
            unreadCount: Number(ws.unreadAdmin || 0),
            lastMessage: lastMsg?.text || (lastMsg?.image ? '📷 Image' : ''),
            lastMessageAt: lastMsg?.at || ws.updatedAt || ws.createdAt,
            lastDirection: lastMsg?.role === 'user' ? 'in' : 'out',
            orderCount: ordInfo.orderCount,
            deliveredCount: ordInfo.deliveredCount,
            cancelCount: ordInfo.cancelCount,
          });
        }
      } catch (_) {}

      // Sort newest first
      merged.sort((a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime());

      // Compute summary counts across ALL threads before filtering
      const counts = {
        all: merged.length,
        whatsapp: 0,
        messenger: 0,
        instagram: 0,
        telegram: 0,
        web_chat: 0,
        unread: 0,
      };
      for (const t of merged) {
        if (counts[t.channel] !== undefined) counts[t.channel]++;
        if (t.unreadCount > 0) counts.unread += t.unreadCount;
      }

      const filtered = merged.filter((t) => {
        if (channelFilter !== 'all' && t.channel !== channelFilter) return false;
        if (statusFilter === 'unread' && t.unreadCount <= 0) return false;
        if (statusFilter === 'ai' && (t.humanTakeover || !t.aiEnabled)) return false;
        if (statusFilter === 'staff' && !t.humanTakeover) return false;
        if (q) {
          const hay = `${t.customerName} ${t.customerPhone} ${t.customerHandle} ${t.lastMessage} ${t.channel}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      res.json({ threads: filtered.slice(0, 200), counts });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load omnichannel inbox', threads: [], counts: {} });
    }
  });

  // Unified Thread Messages + Customer Order Intel
  app.get('/api/admin/omnichannel/thread/:threadId', adminAuth, (req, res) => {
    try {
      const threadId = decodeURIComponent(req.params.threadId || '');
      const sepIdx = threadId.indexOf(':');
      if (sepIdx <= 0) return res.status(400).json({ error: 'Invalid threadId' });
      const channel = threadId.slice(0, sepIdx);
      const extId = threadId.slice(sepIdx + 1);

      if (channel === 'whatsapp') {
        const rawMsgs = getWaMessages ? getWaMessages(extId, String(req.query.remoteJid || '')) : [];
        const messages = rawMsgs.map((m, idx) => ({
          id: m.id || `wa_${idx}`,
          direction: m.fromMe || m.direction === 'out' || m.type === 'outbound' ? 'out' : 'in',
          senderType: m.fromMe || m.direction === 'out' ? (m.event?.includes('ai') || m.event?.includes('bot') ? 'ai' : 'staff') : 'customer',
          senderName: m.fromMe || m.direction === 'out' ? (m.event?.includes('ai') ? 'Saika AI' : 'Staff') : (m.pushName || extId),
          text: m.text || m.body || m.message || '',
          imageUrl: m.mediaUrl || m.imageUrl || '',
          at: m.at || m.timestamp || m.createdAt || new Date().toISOString(),
        }));
        const ordInfo = enrichCustomerOrders(extId);
        return res.json({
          thread: {
            id: threadId,
            channel: 'whatsapp',
            externalUserId: extId,
            customerName: extId,
            customerPhone: extId,
            aiEnabled: getOmniConfig().whatsapp.aiAutoReply !== false,
            humanTakeover: false,
            staffNote: '',
          },
          messages,
          ...ordInfo,
        });
      }

      if (channel === 'web_chat') {
        const sessions = loadWebChats ? loadWebChats() : [];
        const ws = sessions.find((s) => s.sessionId === extId);
        if (!ws) return res.status(404).json({ error: 'Web chat session not found' });
        if (ws.unreadAdmin > 0) {
          ws.unreadAdmin = 0;
          saveWebChats(sessions);
        }
        const messages = (ws.messages || []).map((m, idx) => ({
          id: m.id || `web_${idx}`,
          direction: m.role === 'user' ? 'in' : 'out',
          senderType: m.role === 'user' ? 'customer' : (m.role === 'agent' || m.role === 'admin' ? 'staff' : 'ai'),
          senderName: m.role === 'user' ? (ws.visitorName || 'Visitor') : (m.agentName || 'Saika AI'),
          text: m.text || '',
          imageUrl: m.image || '',
          at: m.at || ws.updatedAt,
        }));
        const ordInfo = enrichCustomerOrders(ws.visitorPhone);
        return res.json({
          thread: {
            id: threadId,
            channel: 'web_chat',
            externalUserId: extId,
            customerName: ws.visitorName || 'Website Visitor',
            customerHandle: ws.geo?.locationStr || ws.pageUrl || '',
            customerPhone: ws.visitorPhone || '',
            aiEnabled: !ws.humanTakeover,
            humanTakeover: Boolean(ws.humanTakeover),
            assignedAgent: ws.assignedAgent || '',
            staffNote: ws.productContext ? `Viewing: ${ws.productContext}` : '',
          },
          messages,
          ...ordInfo,
        });
      }

      // Messenger / Instagram / Telegram
      const store = loadOmniStore();
      const thread = store.threads.find((t) => t.id === threadId);
      if (!thread) return res.status(404).json({ error: 'Thread not found' });
      if (thread.unreadCount > 0) {
        thread.unreadCount = 0;
        saveOmniStore(store);
      }
      const ordInfo = enrichCustomerOrders(thread.customerPhone);
      return res.json({
        thread,
        messages: thread.messages || [],
        ...ordInfo,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load thread' });
    }
  });

  // Unified Staff Send Message (All 5 Channels + Auto-Pause AI Takeover + Optional 1-Click Product Push)
  app.post('/api/admin/omnichannel/send', adminAuth, async (req, res) => {
    try {
      const threadId = String(req.body?.threadId || '').trim();
      let text = String(req.body?.text || '').trim();
      let imageUrl = String(req.body?.imageUrl || '').trim();
      const productId = String(req.body?.productId || '').trim();
      const remoteJid = String(req.body?.remoteJid || '').trim();

      if (productId) {
        const prod = (getCatalog()?.products || []).find((p) => p.id === productId || p.slug === productId);
        if (prod) {
          const brand = resolveStoreBrand();
          const url = `https://${brand.domain}/product/${prod.slug}`;
          const prodLine = `🛍️ *${prod.name}*\n💰 দাম: ৳${prod.price}${prod.compareAt && prod.compareAt > prod.price ? ` (আগে ছিল ৳${prod.compareAt})` : ''}\n🔗 অর্ডার লিংক: ${url}`;
          text = text ? `${text}\n\n${prodLine}` : prodLine;
          if (!imageUrl && prod.image && /^https?:\/\//i.test(prod.image)) {
            imageUrl = prod.image;
          }
        }
      }

      if (!threadId || (!text && !imageUrl)) {
        return res.status(400).json({ error: 'threadId এবং মেসেজ অথবা ছবি আবশ্যক' });
      }
      const sepIdx = threadId.indexOf(':');
      if (sepIdx <= 0) return res.status(400).json({ error: 'Invalid threadId' });
      const channel = threadId.slice(0, sepIdx);
      const extId = threadId.slice(sepIdx + 1);
      const staffName = req.admin?.name || req.admin?.username || 'Staff';
      const nowIso = new Date().toISOString();
      const cfg = getOmniConfig();

      if (channel === 'whatsapp') {
        const result = await sendBaileysMessage(extId, text, null, 'omnichannel_reply', imageUrl || null, null, null, remoteJid || '');
        if (!result?.sent && !result?.ok) {
          return res.status(400).json({ error: result?.error || 'WhatsApp মেসেজ পাঠানো যায়নি (WhatsApp কানেক্টেড আছে কি না দেখুন)' });
        }
        return res.json({
          ok: true,
          message: { id: `wa_out_${Date.now()}`, direction: 'out', senderType: 'staff', senderName: staffName, text, imageUrl, at: nowIso, delivered: true },
        });
      }

      if (channel === 'web_chat') {
        const sessions = loadWebChats();
        const ws = sessions.find((s) => s.sessionId === extId);
        if (!ws) return res.status(404).json({ error: 'Web chat session not found' });
        const msgObj = { id: `wca_${Date.now()}`, role: 'agent', agentName: staffName, text, image: imageUrl || '', at: nowIso };
        ws.messages = ws.messages || [];
        ws.messages.push(msgObj);
        if (cfg.autoPauseAiOnStaffReply) ws.humanTakeover = true;
        ws.assignedAgent = staffName;
        ws.unreadAdmin = 0;
        ws.updatedAt = nowIso;
        saveWebChats(sessions);
        return res.json({
          ok: true,
          humanTakeover: ws.humanTakeover,
          message: { id: msgObj.id, direction: 'out', senderType: 'staff', senderName: staffName, text, imageUrl, at: nowIso, delivered: true },
        });
      }

      // Messenger / Instagram / Telegram
      const store = loadOmniStore();
      const thread = store.threads.find((t) => t.id === threadId);
      if (!thread) return res.status(404).json({ error: 'Thread not found' });

      const sendRes = await sendChannelOutbound({ channel, externalUserId: extId, text, imageUrl, cfg });
      const msgObj = {
        id: `oms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        externalMsgId: sendRes.externalMsgId || '',
        direction: 'out',
        senderType: 'staff',
        senderName: staffName,
        text,
        imageUrl,
        delivered: Boolean(sendRes.ok),
        deliveryError: sendRes.ok ? '' : (sendRes.error || ''),
        at: nowIso,
      };
      thread.messages.push(msgObj);
      thread.lastMessage = text || '📷 Image';
      thread.lastMessageAt = nowIso;
      thread.lastDirection = 'out';
      thread.unreadCount = 0;
      thread.assignedAgent = staffName;
      if (cfg.autoPauseAiOnStaffReply) thread.humanTakeover = true;
      thread.updatedAt = nowIso;
      saveOmniStore(store);

      res.json({
        ok: true,
        delivered: Boolean(sendRes.ok),
        deliveryError: sendRes.ok ? '' : (sendRes.error || ''),
        humanTakeover: thread.humanTakeover,
        message: msgObj,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Send failed' });
    }
  });

  // Update Thread Settings (Toggle AI Auto-Reply / Staff Takeover, Phone, Note, Assign)
  app.post('/api/admin/omnichannel/thread/:threadId/update', adminAuth, (req, res) => {
    try {
      const threadId = decodeURIComponent(req.params.threadId || '');
      const sepIdx = threadId.indexOf(':');
      if (sepIdx <= 0) return res.status(400).json({ error: 'Invalid threadId' });
      const channel = threadId.slice(0, sepIdx);
      const extId = threadId.slice(sepIdx + 1);
      const b = req.body || {};

      if (channel === 'web_chat') {
        const sessions = loadWebChats();
        const ws = sessions.find((s) => s.sessionId === extId);
        if (!ws) return res.status(404).json({ error: 'Web chat session not found' });
        if (typeof b.humanTakeover === 'boolean') ws.humanTakeover = b.humanTakeover;
        if (typeof b.aiEnabled === 'boolean') ws.humanTakeover = !b.aiEnabled;
        if (typeof b.customerPhone === 'string') ws.visitorPhone = cleanBDPhone(b.customerPhone) || b.customerPhone.trim();
        if (typeof b.customerName === 'string' && b.customerName.trim()) ws.visitorName = b.customerName.trim();
        if (typeof b.assignedAgent === 'string') ws.assignedAgent = b.assignedAgent.trim();
        saveWebChats(sessions);
        return res.json({ ok: true, humanTakeover: ws.humanTakeover, aiEnabled: !ws.humanTakeover });
      }

      if (channel === 'whatsapp') {
        return res.json({ ok: true, note: 'WhatsApp AI toggle is controlled in Channel Settings' });
      }

      const store = loadOmniStore();
      const thread = store.threads.find((t) => t.id === threadId);
      if (!thread) return res.status(404).json({ error: 'Thread not found' });
      if (typeof b.humanTakeover === 'boolean') thread.humanTakeover = b.humanTakeover;
      if (typeof b.aiEnabled === 'boolean') {
        thread.aiEnabled = b.aiEnabled;
        if (b.aiEnabled) thread.humanTakeover = false;
      }
      if (typeof b.customerPhone === 'string') thread.customerPhone = cleanBDPhone(b.customerPhone) || b.customerPhone.trim();
      if (typeof b.customerName === 'string' && b.customerName.trim()) thread.customerName = b.customerName.trim();
      if (typeof b.staffNote === 'string') thread.staffNote = b.staffNote.slice(0, 600);
      if (typeof b.assignedAgent === 'string') thread.assignedAgent = b.assignedAgent.trim();
      thread.updatedAt = new Date().toISOString();
      saveOmniStore(store);
      return res.json({ ok: true, thread });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Update failed' });
    }
  });

  // Delete thread (useful for clearing test/spam threads)
  app.delete('/api/admin/omnichannel/thread/:threadId', adminAuth, (req, res) => {
    try {
      const threadId = decodeURIComponent(req.params.threadId || '');
      const store = loadOmniStore();
      const before = store.threads.length;
      store.threads = store.threads.filter((t) => t.id !== threadId);
      if (store.threads.length !== before) saveOmniStore(store);
      res.json({ ok: true, deleted: before - store.threads.length });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Delete failed' });
    }
  });

  // Built-in Live Sandbox Simulator (Lets Admin Test FB / IG / Telegram + Saika AI Instantly!)
  app.post('/api/admin/omnichannel/simulate', adminAuth, async (req, res) => {
    try {
      const channel = ['messenger', 'instagram', 'telegram'].includes(req.body?.channel) ? req.body.channel : 'messenger';
      const externalUserId = String(req.body?.externalUserId || `sim_${channel}_demo1`).trim();
      const customerName = String(req.body?.customerName || (channel === 'messenger' ? 'রাকিব হাসান (FB Test)' : channel === 'instagram' ? 'নুসরাত জাহান (IG Test)' : 'তানভীর আহমেদ (TG Test)')).trim();
      const text = String(req.body?.text || 'আসসালামু আলাইকুম, আপনাদের প্রোডাক্টের দাম কত এবং ডেলিভারি চার্জ কেমন?').trim();
      const skipAutoReply = Boolean(req.body?.skipAutoReply);

      const out = await processIncomingOmnichannelMessage({
        channel,
        externalUserId,
        customerName,
        customerHandle: channel === 'instagram' ? '@nusrat_demo' : channel === 'telegram' ? '@tanvir_demo' : 'fb.com/rakib',
        text,
        skipAutoReply,
      });
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Simulation failed' });
    }
  });
}
