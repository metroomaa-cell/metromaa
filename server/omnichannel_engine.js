import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';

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
    getStorefrontChatGeminiKey,
    addOrder,
    getCachedProductKnowledge,
    buildStorefrontTrainingPromptBlock,
    isFakeBDPhone,
    evaluateAdvancePolicy,
    resolveStoreBrand,
    cleanBDPhone,
  } = deps;

  const profileCache = new Map();
  const seenExternalMsgIds = new Map(); // dedupe webhook retries
  const inFlightOmniThreads = new Set(); // active AI generation per thread
  const pendingOmniThreads = new Map(); // queue follow-up message if customer sends another while AI is busy

  const BN_DIGIT_MAP = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  function toAsciiDigits(str) {
    return String(str || '').replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] || d);
  }

  function resolvePublicImageUrl(rawUrl, brand) {
    const s = String(rawUrl || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s;
    const domain = String(brand?.domain || '').trim();
    if (s.startsWith('/') && domain) return `https://${domain}${s}`;
    return '';
  }

  async function sendTelegramTyping(chatId, cfg, businessConnectionId = '') {
    try {
      const token = cfg?.telegram?.botToken;
      if (!token || !chatId || String(chatId).startsWith('sim_')) return;
      const bizExtra = businessConnectionId ? { business_connection_id: businessConnectionId } : {};
      await fetch(`https://api.telegram.org/bot${token}/sendChatAction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, action: 'typing', ...bizExtra }),
      }).catch(() => {});
    } catch (_) {}
  }

  function toIsoTimestamp(val, fallback = '') {
    if (val === undefined || val === null || val === '') return fallback || new Date().toISOString();
    if (typeof val === 'number' && Number.isFinite(val)) {
      const d = new Date(val);
      return isNaN(d.getTime()) ? (fallback || new Date().toISOString()) : d.toISOString();
    }
    const num = Number(val);
    if (Number.isFinite(num) && /^\d{10,13}$/.test(String(val).trim())) {
      const d = new Date(num);
      return isNaN(d.getTime()) ? (fallback || new Date().toISOString()) : d.toISOString();
    }
    const d = new Date(val);
    return isNaN(d.getTime()) ? (fallback || new Date().toISOString()) : d.toISOString();
  }

  function resolveOmniGeminiKey() {
    const k1 = typeof getStorefrontChatGeminiKey === 'function' ? String(getStorefrontChatGeminiKey() || '').trim() : '';
    if (k1) return k1;
    const k2 = typeof getCallCenterGeminiApiKey === 'function' ? String(getCallCenterGeminiApiKey() || '').trim() : '';
    if (k2) return k2;
    const ig = getIntegrations ? (getIntegrations() || {}) : {};
    return String(
      ig?.saikaConfig?.geminiApiKey
      || (Array.isArray(ig?.saikaConfig?.geminiApiKeys) ? ig.saikaConfig.geminiApiKeys[0] : '')
      || process.env.GEMINI_API_KEY
      || ''
    ).trim();
  }

  function rankActiveProductsForQuery(allProducts, queryText) {
    const q = String(queryText || '').toLowerCase();
    const tokens = q.split(/[\s,।?!.:;()\-_/]+/).filter((w) => w.length >= 2);
    if (!tokens.length) return allProducts;
    const scored = allProducts.map((p, idx) => {
      const hay = `${p.name || ''} ${p.category || ''} ${p.slug || ''} ${p.brand || ''} ${p.shortDescription || ''}`.toLowerCase();
      let score = 0;
      for (const tk of tokens) {
        if (hay.includes(tk)) score += tk.length >= 4 ? 3 : 1;
      }
      return { p, score, idx };
    });
    scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
    return scored.map((x) => x.p);
  }

  function detectCustomerEnglish(userText) {
    const t = String(userText || '').trim();
    if (!t) return false;
    const hasBanglaScript = /[\u0980-\u09FF]/.test(t);
    if (hasBanglaScript) return false;
    const isBanglish = /\b(koto|dam|daam|kemon|lagbe|order\s*korbo|kivabe|baire|tk|taka|valo|bhalo|ache|ase|din|chai|bhai|apu|vai|korbo|hobe|parbo|ki|keno|kothay|kobe|nibo|diben|pathan|dekhan|koto\s*taka|assalamu|salam)\b/i.test(t);
    if (isBanglish) return false;
    return /^[A-Za-z0-9\s.,?!'"@#$%&*()_+\-:/\\]+$/.test(t) && t.split(/\s+/).filter(Boolean).length >= 3;
  }

  async function callGeminiFastJson({ apiKey, systemPrompt, contents, maxOutputTokens = 650, timeoutMs = 10000 }) {
    const attempts = [
      { model: 'gemini-3.5-flash-lite', tMs: timeoutMs, delayMs: 0 },
      { model: 'gemini-3.5-flash-lite', tMs: 9000, delayMs: 350 },
      { model: 'gemini-3.5-flash', tMs: 7000, delayMs: 0 },
    ];
    for (const att of attempts) {
      const model = att.model;
      if (att.delayMs > 0) await new Promise((r) => setTimeout(r, att.delayMs));
      for (const useMinimalThinking of [true, false]) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), att.tMs);
        try {
          const genCfg = {
            temperature: 0.4,
            maxOutputTokens,
            responseMimeType: 'application/json',
          };
          if (useMinimalThinking) {
            genCfg.thinkingConfig = { thinkingLevel: 'minimal' };
          }
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: genCfg,
            }),
          });
          clearTimeout(timer);
          if (!resp.ok) {
            // Only retry same model without thinkingConfig if 400 (unsupported field); otherwise move to next model
            if (resp.status === 400 && useMinimalThinking) continue;
            break;
          }
          const json = await resp.json();
          const rawText = (json?.candidates?.[0]?.content?.parts || [])
            .filter((pt) => !pt.thought)
            .map((pt) => pt.text || '')
            .join('')
            .trim();
          if (rawText) return { ok: true, model, rawText };
          break;
        } catch (err) {
          clearTimeout(timer);
          console.warn(`[Omnichannel Saika AI] ${model} failed:`, err?.message || err);
          break;
        }
      }
    }
    return { ok: false, model: '', rawText: '' };
  }

  function safeParseReplyJson(rawText) {
    const cleaned = String(rawText || '').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === 'object') {
        return {
          reply: String(parsed.reply || parsed.replyText || '').trim(),
          sendProductImageId: String(parsed.sendProductImageId || '').trim(),
          createOrder: parsed.createOrder && typeof parsed.createOrder === 'object' ? parsed.createOrder : null,
        };
      }
    } catch (_) {
      // Safe extractor — NEVER leak raw JSON to customer!
      const replyMatch = cleaned.match(/"reply(?:Text)?"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (replyMatch && replyMatch[1]) {
        let extracted = '';
        try {
          extracted = JSON.parse(`"${replyMatch[1]}"`);
        } catch {
          extracted = replyMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
        }
        return { reply: extracted.trim(), sendProductImageId: '', createOrder: null };
      }
      if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) {
        return { reply: cleaned, sendProductImageId: '', createOrder: null };
      }
    }
    return { reply: '', sendProductImageId: '', createOrder: null };
  }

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
    const ascii = toAsciiDigits(text).replace(/[\s\-().]+/g, '');
    const m = ascii.match(/(?:\+?88)?(01[3-9]\d{8})/);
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

  async function sendChannelOutbound({ channel, externalUserId, text, imageUrl = '', cfg, businessConnectionId = '' }) {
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
        const bizExtra = businessConnectionId ? { business_connection_id: businessConnectionId } : {};
        if (cleanImg) {
          const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: externalUserId, photo: cleanImg, caption: cleanText.slice(0, 1000), ...bizExtra }),
          });
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.ok) return { ok: true, externalMsgId: String(j.result?.message_id || '') };
          // If Telegram rejects a webp/remote URL on sendPhoto, fall back gracefully to sendMessage with photo link so reply is NEVER lost!
          if (cleanText) {
            const fallbackTxt = `${cleanText}\n\n🖼️ ${cleanImg}`.slice(0, 4000);
            const rFb = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: externalUserId, text: fallbackTxt, ...bizExtra }),
            });
            const jFb = await rFb.json().catch(() => ({}));
            if (rFb.ok && jFb.ok) return { ok: true, externalMsgId: String(jFb.result?.message_id || '') };
          }
          return { ok: false, error: j.description || `Telegram HTTP ${r.status}` };
        }
        const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: externalUserId, text: cleanText.slice(0, 4000), ...bizExtra }),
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

  async function generateSaikaOmnichannelReply(thread, userText, cfg, incomingImageUrl = '') {
    const apiKey = resolveOmniGeminiKey();
    const settings = getSettings() || {};
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name || 'Store';
    const delIn = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? settings.shippingDhaka ?? 80);
    const delOut = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? settings.shippingOutside ?? 130);
    const preferEnglish = detectCustomerEnglish(userText);

    const allActiveProducts = (getCatalog()?.products || []).filter((p) => p && !p.archived && p.status !== 'draft' && !p.soldOut);
    // Combine latest user text + last 4 chat turns so discussed products stay at the TOP of the compact catalog!
    const recentContextText = (thread.messages || []).slice(-5).map((m) => m.text || '').join(' ');
    const rankedProducts = rankActiveProductsForQuery(allActiveProducts, `${userText} ${recentContextText}`);
    const landings = (getLandings ? (getLandings() || []) : []).filter((l) => l && l.status === 'live').slice(0, 12);

    // Check Order Tracking by explicit Order ID or customer phone
    let trackedOrder = null;
    const allOrders = getOrders ? (getOrders() || []) : [];
    const orderIdMatch = String(userText || '').match(/\b(DOT-[A-Z0-9]{4,12})\b/i);
    if (orderIdMatch) {
      trackedOrder = allOrders.find((o) => String(o.id || '').toUpperCase() === orderIdMatch[1].toUpperCase()) || null;
    } else if (thread.customerPhone && /অর্ডার|পার্সেল|ডেলিভারি|কুরিয়ার|ট্র্যাক|কবে\s*পাব|কোথায়|কনফার্ম|order|parcel|track|status|delivery|confirm/i.test(userText)) {
      const last10 = cleanBDPhone(thread.customerPhone).slice(-10);
      if (last10.length === 10) {
        trackedOrder = allOrders
          .filter((o) => cleanBDPhone(o.customer?.phone).endsWith(last10))
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())[0] || null;
      }
    }

    if (!apiKey) {
      if (trackedOrder) {
        return {
          reply: preferEnglish
            ? `Your order #${trackedOrder.id} is currently "${trackedOrder.status}". Total payable: ৳${trackedOrder.total}.`
            : `আপনার অর্ডার #${trackedOrder.id}-এর বর্তমান অবস্থা: ${trackedOrder.status}। মোট বিল: ৳${trackedOrder.total}।`,
          imageUrl: '',
          createdOrder: null,
        };
      }
      return {
        reply: preferEnglish
          ? `Hello! Thank you for messaging ${storeName}. Our team will assist you shortly. Inside Dhaka delivery is ৳${delIn} and outside Dhaka is ৳${delOut} (Cash on Delivery).`
          : `আসসালামু আলাইকুম! ${storeName}-এ মেসেজ করার জন্য ধন্যবাদ। ঢাকার ভেতরে ডেলিভারি চার্জ ৳${delIn} এবং বাইরে ৳${delOut} (ক্যাশ অন ডেলিভারি)। অর্ডার বা বিস্তারিত জানতে আপনার পছন্দের পণ্যের নাম লিখুন অথবা নাম, মোবাইল নম্বর ও ঠিকানা দিন।`,
        imageUrl: '',
        createdOrder: null,
      };
    }

    // Ultra-fast compact pipe catalog (top 36 relevant products = ~1.8KB instead of 12KB -> 5x faster Gemini latency!)
    const asksDeepKb = /কাজ|ব্যবহার|কীভাবে|কিভাবে|উপকারিতা|উপাদান|সাইড\s*ইফেক্ট|পার্শ্বপ্রতিক্রিয়া|ত্বক|স্কিন|how\s*to\s*use|benefit|ingredient|side\s*effect/i.test(userText);
    const catalogLines = rankedProducts.slice(0, 36).map((p, idx) => {
      const price = Number(p.salePrice || p.price || 0);
      const vars = Array.isArray(p.variations) && p.variations.length > 0
        ? ` [${p.variations.slice(0, 4).map((v) => `${v.name || v.label || v.title || v.size || ''}:৳${Number(v.salePrice ?? v.price ?? price)}`).join(',')}]`
        : '';
      let kbNote = '';
      if (asksDeepKb && idx < 2 && typeof getCachedProductKnowledge === 'function') {
        const kb = getCachedProductKnowledge(p);
        if (kb) {
          const bits = [kb.benefits || kb.summaryBn, kb.howToUse, kb.safetyNotes].filter(Boolean).join(' | ').slice(0, 200);
          if (bits) kbNote = ` {${bits}}`;
        }
      }
      return `${p.id}|${String(p.name || '').slice(0, 62)}|৳${price}${vars}${kbNote}`;
    }).join('\n');

    const landingLines = landings.map((l) => {
      const pkgs = Array.isArray(l.packages)
        ? l.packages.map((pk) => `${pk.title || pk.name} ৳${pk.salePrice ?? pk.price}`).join(', ')
        : '';
      return `- ${l.title || l.slug}${pkgs ? `: ${pkgs}` : ''}`;
    }).join('\n');

    const sfTrainBlock = typeof buildStorefrontTrainingPromptBlock === 'function' ? String(buildStorefrontTrainingPromptBlock() || '').slice(0, 900) : '';

    const systemPrompt = `You are Saika (সাইকা), the fast, warm, high-converting shopping specialist for "${storeName}" in Bangladesh.
Channel: ${thread.channel.toUpperCase()}
Customer: ${thread.customerName || 'Customer'}${thread.customerPhone ? ` | Phone: ${thread.customerPhone}` : ''}
Delivery: Inside Dhaka ৳${delIn} (24-48h), Outside Dhaka ৳${delOut} (2-3 days). 100% Cash on Delivery across Bangladesh.
${trackedOrder ? `MATCHED ORDER: #${trackedOrder.id}, status="${trackedOrder.status}", total=৳${trackedOrder.total}, items="${(trackedOrder.items || []).map((i) => `${i.name} x${i.qty || 1}`).join(', ')}", courier="${trackedOrder.courier?.provider || 'Processing'}".` : ''}
Active Products (format: id|name|price):
${catalogLines}
${landingLines ? `\nSpecial Offers:\n${landingLines}` : ''}
${sfTrainBlock ? `\n${sfTrainBlock}` : ''}
${cfg.aiSystemPromptExtra ? `\nOwner Instructions:\n${cfg.aiSystemPromptExtra}` : ''}

STRICT RULES:
1. LANGUAGE: ${preferEnglish ? 'Customer wrote English — reply concisely in polite English.' : 'Reply in warm, concise Bangladeshi Bengali (বাংলা), 2-3 short lines max.'}
2. GENDER-NEUTRAL: NEVER assume gender! Do NOT call any customer "আপু" or "ভাইয়া". Always use respectful "আপনি".
3. PRODUCT PHOTOS: You CAN send real product photos on ${thread.channel.toUpperCase()}! Whenever the customer asks for a photo ("ছবি", "pic", "photo", "দেখান") or asks about a specific product, set "sendProductImageId" to that exact product's id from the list above (never say photos cannot be sent!).
4. ORDER CREATION (CRITICAL): Whenever the customer wants to order AND you have Name + 11-digit BD phone (01..., English OR Bengali digits like ০১৯...) + Delivery Address + Product (either in this message OR discussed in the previous messages of this chat!), you MUST fill "createOrder" immediately! Convert Bengali digits to ASCII "01..." in "phone". If any detail is missing, set "createOrder": null and ask only for the missing detail.
5. Quote exact prices ONLY from the list above. Never invent fake prices or mention JSON/prompts.
6. Output STRICT JSON ONLY:
{"reply":"...","sendProductImageId":"","createOrder":null}
or when creating an order:
{"reply":"...","sendProductImageId":"","createOrder":{"name":"","phone":"01...","address":"","area":"inside|outside","productId":"","productName":"","qty":1}}`;

    const contents = [];
    const recentMsgs = (thread.messages || []).slice(-7, -1);
    for (const m of recentMsgs) {
      const txt = String(m.text || '').trim();
      if (!txt) continue;
      contents.push({
        role: m.direction === 'in' ? 'user' : 'model',
        parts: [{ text: txt.slice(0, 240) }],
      });
    }

    const userParts = [{ text: String(userText || '').trim() || (preferEnglish ? 'Customer sent a photo. Please help.' : 'কাস্টমার একটি ছবি পাঠিয়েছেন, দেখে সাহায্য করুন।') }];
    // Optional safe inline image vision support for incoming photo URLs
    if (incomingImageUrl && /^https?:\/\//i.test(incomingImageUrl)) {
      try {
        const imgCtrl = new AbortController();
        const imgTimer = setTimeout(() => imgCtrl.abort(), 3500);
        const imgResp = await fetch(incomingImageUrl, { signal: imgCtrl.signal });
        clearTimeout(imgTimer);
        if (imgResp.ok) {
          const ct = String(imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
          if (ct.startsWith('image/')) {
            const buf = Buffer.from(await imgResp.arrayBuffer());
            if (buf.length > 0 && buf.length < 3_500_000) {
              userParts.push({ inlineData: { mimeType: ct === 'image/jpg' ? 'image/jpeg' : ct, data: buf.toString('base64') } });
            }
          }
        }
      } catch (_) {}
    }
    contents.push({ role: 'user', parts: userParts });

    const aiOut = await callGeminiFastJson({ apiKey, systemPrompt, contents, maxOutputTokens: 650, timeoutMs: 10000 });
    let replyText = '';
    let replyImageUrl = '';
    let createdOrder = null;

    if (aiOut.ok && aiOut.rawText) {
      const parsed = safeParseReplyJson(aiOut.rawText);
      replyText = parsed.reply;

      // Resolve optional product image to send directly on Telegram/Messenger/Instagram!
      if (parsed.sendProductImageId) {
        const imgProd = allActiveProducts.find((p) => String(p.id) === String(parsed.sendProductImageId))
          || rankedProducts.find((p) => String(p.name || '').toLowerCase().includes(String(parsed.sendProductImageId).toLowerCase()));
        if (imgProd) {
          const rawImg = imgProd.image || (Array.isArray(imgProd.images) && imgProd.images[0]) || '';
          replyImageUrl = resolvePublicImageUrl(rawImg, brand);
        }
      } else if (/ছবি|pic|photo|image|পিক|ফটো|দেখান/i.test(userText) && rankedProducts[0]) {
        const rawImg = rankedProducts[0].image || (Array.isArray(rankedProducts[0].images) && rankedProducts[0].images[0]) || '';
        replyImageUrl = resolvePublicImageUrl(rawImg, brand);
      }

      // Safe Chat-to-Order Creation (with Bengali-digit phone support + Fake Phone + Fraud Detector + Advance Policy!)
      if (parsed.createOrder && typeof addOrder === 'function') {
        const co = parsed.createOrder;
        const cleanCoPhone = cleanBDPhone(toAsciiDigits(co.phone || thread.customerPhone || extractPhoneFromText(userText) || ''));
        const cleanAddr = String(co.address || '').trim();
        const cleanName = String(co.name || thread.customerName || 'Customer').trim();
        const fakeCheck = typeof isFakeBDPhone === 'function' ? isFakeBDPhone(cleanCoPhone) : { fake: false };

        if (/^01[3-9]\d{8}$/.test(cleanCoPhone) && !fakeCheck?.fake && cleanAddr.length >= 4) {
          const coNameLow = String(co.productName || '').trim().toLowerCase();
          const chosenProd = allActiveProducts.find((p) => String(p.id) === String(co.productId))
            || (coNameLow ? allActiveProducts.find((p) => String(p.name || '').toLowerCase().includes(coNameLow) || coNameLow.includes(String(p.name || '').toLowerCase())) : null)
            || rankedProducts[0];
          if (chosenProd) {
            const qty = Math.max(1, Math.min(10, parseInt(co.qty, 10) || 1));
            const unitPrice = Number(chosenProd.salePrice || chosenProd.price || 0);
            const isDhaka = String(co.area || '').toLowerCase().includes('inside')
              || (String(cleanAddr).toLowerCase().includes('dhaka') && !/narayanganj|gazipur|savar|tongi/i.test(cleanAddr))
              || (cleanAddr.includes('ঢাকা') && !/নারায়ণগঞ্জ|গাজীপুর|সাভার|টঙ্গী/.test(cleanAddr));
            const area = isDhaka ? 'inside' : 'outside';
            const delivery = isDhaka ? delIn : delOut;
            const itemsTotal = unitPrice * qty;
            const total = itemsTotal + delivery;

            // Fraud Detector guard (phone + same-product cooldown)
            const fd = settings.fraudDetector || {};
            let fraudBlockedMsg = '';
            if (fd.enabled !== false) {
              const nowMs = Date.now();
              const cooldownMs = (Number(fd.cooldownHours) || 24) * 3600 * 1000;
              const dayMs = 24 * 3600 * 1000;
              const maxPerDay = Number(fd.maxOrdersPerDay) || 1;
              const maxSameProd = Number(fd.sameProductLimit) || 1;
              const recent = allOrders.filter((o) => {
                if (['cancelled', 'incomplete', 'awaiting_advance'].includes(o.status)) return false;
                const t = new Date(o.createdAt).getTime();
                return !isNaN(t) && (nowMs - t) < Math.max(cooldownMs, dayMs) && cleanBDPhone(o.customer?.phone) === cleanCoPhone;
              });
              const dayCount = recent.filter((o) => (nowMs - new Date(o.createdAt).getTime()) < dayMs).length;
              const sameCount = recent.filter((o) => (o.items || []).some((it) => String(it.id) === String(chosenProd.id))).length;
              const existingRef = recent[0]?.id ? ` (আগের অর্ডার: #${recent[0].id})` : '';
              if (sameCount >= maxSameProd) {
                fraudBlockedMsg = `${fd.sameProductNoticeBn || 'আপনার নম্বর থেকে ইতিমধ্যে এই পণ্যটির একটি অর্ডার রয়েছে।'}${existingRef}`;
              } else if (dayCount >= maxPerDay) {
                fraudBlockedMsg = `${fd.maxOrdersNoticeBn || 'আপনার নম্বর থেকে আজকের সর্বোচ্চ অর্ডার সীমা পূর্ণ হয়েছে।'}${existingRef}`;
              }
            }

            if (fraudBlockedMsg) {
              replyText = fraudBlockedMsg;
            } else {
              let advPolicy = { required: false, advanceAmount: 0 };
              if (typeof evaluateAdvancePolicy === 'function') {
                try {
                  advPolicy = await evaluateAdvancePolicy({ phone: cleanCoPhone, area, deliveryFee: delivery, total, settings });
                } catch (_) {}
              }
              const newOrderId = 'DOT-' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
              const nowIso = new Date().toISOString();
              createdOrder = addOrder({
                id: newOrderId,
                createdAt: nowIso,
                status: advPolicy?.required ? 'awaiting_advance' : 'pending',
                payment: advPolicy?.required ? 'advance_required' : 'cash_on_delivery',
                source: `omnichannel_${thread.channel}`,
                customer: {
                  name: cleanName,
                  phone: cleanCoPhone,
                  address: cleanAddr,
                  area,
                  district: isDhaka ? 'Dhaka' : '',
                  note: `Created via Saika AI (${thread.channel.toUpperCase()})`,
                },
                items: [{
                  id: chosenProd.id,
                  name: chosenProd.name,
                  qty,
                  price: unitPrice,
                  subtotal: itemsTotal,
                  image: (Array.isArray(chosenProd.images) && chosenProd.images[0]) || chosenProd.image || '',
                }],
                itemsTotal,
                delivery,
                discount: 0,
                total,
                advanceRequired: Boolean(advPolicy?.required),
                advanceAmount: Number(advPolicy?.advanceAmount || 0),
                history: [{ status: advPolicy?.required ? 'awaiting_advance' : 'pending', at: nowIso, by: `Saika AI (${thread.channel})` }],
              });
              thread.customerPhone = cleanCoPhone;
              if (cleanName && cleanName !== 'Customer') thread.customerName = cleanName;
              if (!replyText.includes(newOrderId)) {
                const suffix = preferEnglish
                  ? `\n✅ Order Confirmed! Order ID: #${newOrderId} | Product: ${chosenProd.name} ×${qty} | Total: ৳${total} (COD).`
                  : `\n✅ আপনার অর্ডারটি কনফার্ম হয়েছে!\n🧾 অর্ডার আইডি: #${newOrderId}\n📦 পণ্য: ${chosenProd.name} ×${qty}\n💰 মোট বিল: ৳${total} (ডেলিভারি ৳${delivery} সহ, ক্যাশ অন ডেলিভারি)।`;
                replyText = `${replyText}${suffix}`.trim();
              }
              try {
                addStaffNotification({
                  type: 'new_order',
                  toUsername: 'all',
                  fromUsername: 'ai-agent',
                  fromName: `Saika AI (${thread.channel.toUpperCase()})`,
                  phone: cleanCoPhone,
                  customerName: cleanName,
                  orderId: newOrderId,
                  message: `🛍️ [${thread.channel.toUpperCase()}] AI চ্যাট থেকে নতুন অর্ডার #${newOrderId} (${chosenProd.name} ×${qty}, ৳${total})`,
                });
              } catch (_) {}
            }
          }
        }
      }
    }

    if (!replyText) {
      if (trackedOrder) {
        replyText = preferEnglish
          ? `Your order #${trackedOrder.id} status is "${trackedOrder.status}". Total: ৳${trackedOrder.total}.`
          : `আপনার অর্ডার #${trackedOrder.id}-এর বর্তমান অবস্থা: ${trackedOrder.status}। মোট বিল: ৳${trackedOrder.total}।`;
      } else if (/ডেলিভারি|delivery|charge|চার্জ/i.test(userText)) {
        replyText = preferEnglish
          ? `Delivery charge is ৳${delIn} inside Dhaka (24–48h) and ৳${delOut} outside Dhaka (2–3 days). 100% Cash on Delivery!`
          : `ঢাকার ভেতরে ডেলিভারি চার্জ ৳${delIn} (২৪–৪৮ ঘণ্টা) এবং ঢাকার বাইরে ৳${delOut} (২–৩ দিন)। সম্পূর্ণ ক্যাশ অন ডেলিভারি!`;
      } else {
        const topPick = rankedProducts[0];
        const prodHint = topPick ? (preferEnglish ? ` Popular pick: ${topPick.name} (৳${Number(topPick.salePrice || topPick.price || 0)}).` : ` যেমন: ${topPick.name} (৳${Number(topPick.salePrice || topPick.price || 0)})।`) : '';
        replyText = preferEnglish
          ? `Hello! Thank you for messaging ${storeName}.${prodHint} Delivery is ৳${delIn} inside Dhaka & ৳${delOut} outside Dhaka (COD). Please share which product you'd like or your Name, Phone & Address to order!`
          : `আসসালামু আলাইকুম! ${storeName}-এ যোগাযোগ করার জন্য ধন্যবাদ।${prodHint} ঢাকার ভেতরে ডেলিভারি ৳${delIn} এবং বাইরে ৳${delOut} (ক্যাশ অন ডেলিভারি)। কোন পণ্যটি দেখতে চান অথবা অর্ডার করতে নাম, মোবাইল নম্বর ও ঠিকানা দিন!`;
      }
    }

    return { reply: replyText.slice(0, 1500), imageUrl: replyImageUrl, createdOrder };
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
    businessConnectionId = '',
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
    if (businessConnectionId) thread.businessConnectionId = businessConnectionId;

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

    // Decide whether Saika AI should auto-reply (with per-thread queue so follow-up messages are NEVER silently dropped!)
    const channelAiOn = cfg[channel]?.aiAutoReply !== false;
    const canAiReply = !skipAutoReply && channelAiOn && thread.aiEnabled !== false && !thread.humanTakeover;

    let aiReplyObj = null;
    if (canAiReply) {
      if (inFlightOmniThreads.has(threadId)) {
        // Queue this follow-up message to run immediately after the current AI turn finishes!
        pendingOmniThreads.set(threadId, { text: inMsg.text, imageUrl: inMsg.imageUrl, businessConnectionId: thread.businessConnectionId || businessConnectionId || '' });
        return { threadId, inMsg, aiReply: null, aiTriggered: true, queued: true };
      }

      const runAiTurn = async (turnText, turnImg, turnBizId) => {
        if (channel === 'telegram') {
          sendTelegramTyping(thread.externalUserId, cfg, turnBizId);
        }
        const curStore = loadOmniStore();
        const curThread = curStore.threads.find((t) => t.id === threadId) || thread;
        const aiResult = await generateSaikaOmnichannelReply(
          curThread,
          turnText || (turnImg ? 'Customer sent a photo' : ''),
          cfg,
          turnImg
        );
        const replyText = typeof aiResult === 'string' ? aiResult : String(aiResult?.reply || '').trim();
        const replyImageUrl = typeof aiResult === 'object' ? String(aiResult?.imageUrl || '').trim() : '';
        const sendRes = await sendChannelOutbound({
          channel,
          externalUserId: curThread.externalUserId,
          text: replyText,
          imageUrl: replyImageUrl,
          cfg,
          businessConnectionId: curThread.businessConnectionId || turnBizId || '',
        });
        const freshStore = loadOmniStore();
        const freshThread = freshStore.threads.find((t) => t.id === threadId);
        let savedObj = null;
        if (freshThread && (replyText || replyImageUrl)) {
          const aiAt = new Date().toISOString();
          savedObj = {
            id: `oma_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            externalMsgId: sendRes.externalMsgId || '',
            direction: 'out',
            senderType: 'ai',
            senderName: 'Saika AI',
            text: replyText,
            imageUrl: replyImageUrl,
            delivered: Boolean(sendRes.ok),
            deliveryError: sendRes.ok ? '' : (sendRes.error || ''),
            at: aiAt,
          };
          freshThread.messages.push(savedObj);
          if (curThread.customerPhone && !freshThread.customerPhone) freshThread.customerPhone = curThread.customerPhone;
          freshThread.lastMessage = replyText || '📷 Photo';
          freshThread.lastMessageAt = aiAt;
          freshThread.lastDirection = 'out';
          freshThread.updatedAt = aiAt;
          saveOmniStore(freshStore);
        }
        return savedObj;
      };

      inFlightOmniThreads.add(threadId);
      try {
        aiReplyObj = await runAiTurn(inMsg.text, inMsg.imageUrl, thread.businessConnectionId || businessConnectionId || '');
        // Drain any follow-up message that arrived while we were generating the first reply
        while (pendingOmniThreads.has(threadId)) {
          const nextItem = pendingOmniThreads.get(threadId);
          pendingOmniThreads.delete(threadId);
          const checkStore = loadOmniStore();
          const checkThread = checkStore.threads.find((t) => t.id === threadId);
          if (!checkThread || checkThread.humanTakeover || checkThread.aiEnabled === false) break;
          aiReplyObj = await runAiTurn(nextItem.text, nextItem.imageUrl, nextItem.businessConnectionId);
        }
      } finally {
        inFlightOmniThreads.delete(threadId);
      }
    }

    return { threadId, inMsg, aiReply: aiReplyObj, aiTriggered: canAiReply };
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
  // 2. OFFICIAL TELEGRAM BOT WEBHOOK (ZERO DISCONNECT + BUSINESS SUPPORT)
  // =========================================================================
  app.post('/api/webhooks/telegram', async (req, res) => {
    const cfg = getOmniConfig();
    const isLocalTest = req.headers['x-omni-local-test'] === '1';
    if (cfg.telegram.secretToken) {
      const hdr = String(req.headers['x-telegram-bot-api-secret-token'] || '');
      if (hdr !== cfg.telegram.secretToken && !isLocalTest) {
        return res.status(403).json({ error: 'Invalid Telegram secret token' });
      }
    }
    const update = req.body || {};
    const msg = update.message || update.edited_message || update.business_message || update.edited_business_message;
    if (!msg || !msg.chat?.id) {
      return res.status(200).json({ ok: true, ignored: true });
    }
    const chatId = String(msg.chat.id);
    const from = msg.from || {};
    if (from.is_bot) return res.status(200).json({ ok: true, ignored: true });

    const customerName = [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || `Telegram #${chatId.slice(-4)}`;
    const customerHandle = from.username ? `@${from.username}` : '';
    const businessConnectionId = String(msg.business_connection_id || '').trim();
    let text = String(msg.text || msg.caption || '').trim();
    if (/^\/start(\s|$)/i.test(text)) {
      text = 'আসসালামু আলাইকুম, আমি আপনাদের স্টোর ও প্রোডাক্ট সম্পর্কে জানতে চাই।';
    }
    if (msg.contact?.phone_number) {
      text = `${text} ${msg.contact.phone_number}`.trim();
    }
    if (!text) text = '📷 Media message';

    console.log(`[Telegram Webhook] Incoming from ${customerName} (${chatId}): "${text.slice(0, 80)}"`);

    const run = () => processIncomingOmnichannelMessage({
      channel: 'telegram',
      externalUserId: chatId,
      customerName,
      customerHandle,
      text,
      externalMsgId: String(update.update_id || msg.message_id || ''),
      businessConnectionId,
    });

    if (!isLocalTest && !req.headers['x-sync-webhook'] && !chatId.startsWith('sim_')) {
      res.status(200).json({ ok: true });
      run().catch((err) => console.error('[Telegram Webhook Async Error]:', err?.message || err));
      return;
    }

    const out = await run();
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
          allowed_updates: ['message', 'edited_message', 'business_message', 'edited_business_message'],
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
      const explicitIgToken = String(req.body?.igAccessToken || cfg.instagram.accessToken || '').trim();
      const igToken = explicitIgToken || pageToken;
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
          // Fallback for Messenger-only Page Tokens (pages_messaging without pages_read_engagement)
          const rConv = await fetch(`https://graph.facebook.com/v21.0/me/conversations?limit=1&access_token=${encodeURIComponent(pageToken)}`);
          const dConv = await rConv.json().catch(() => ({}));
          if (rConv.ok && Array.isArray(dConv.data)) {
            const linkMatch = String(dConv.data[0]?.link || '').match(/^\/(\d+)\//);
            const inferredPageId = (linkMatch && linkMatch[1]) || cfg.messenger.pageId || '';
            const brand = resolveStoreBrand();
            const inferredName = cfg.messenger.pageName || `${brand.name} Page`;
            report.messenger = { ok: true, pageId: inferredPageId, pageName: inferredName, messagingVerified: true };
            patch.messenger = {
              enabled: true,
              pageId: inferredPageId,
              pageName: inferredName,
              pageAccessToken: pageToken,
              lastHealthCheckAt: nowIso,
              lastHealthOk: true,
              lastHealthError: '',
            };
            // Silently probe if this Page Token also has Instagram DM access
            try {
              const rIgConv = await fetch(`https://graph.facebook.com/v21.0/me/conversations?platform=instagram&limit=1&access_token=${encodeURIComponent(pageToken)}`);
              const dIgConv = await rIgConv.json().catch(() => ({}));
              if (rIgConv.ok && Array.isArray(dIgConv.data)) {
                report.instagram = { ok: true, igUsername: cfg.instagram.igUsername || 'Instagram DM Connected' };
                patch.instagram = {
                  enabled: true,
                  lastHealthCheckAt: nowIso,
                  lastHealthOk: true,
                  lastHealthError: '',
                };
              }
            } catch (_) {}
          } else {
            const errMsg = d?.error?.message || dConv?.error?.message || `HTTP ${r.status}`;
            report.messenger = { ok: false, error: errMsg };
            patch.messenger = { lastHealthCheckAt: nowIso, lastHealthOk: false, lastHealthError: errMsg };
          }
        }
      }

      if (explicitIgToken && !report.instagram) {
        const rIg = await fetch(`https://graph.facebook.com/v21.0/me?fields=id,username,name&access_token=${encodeURIComponent(explicitIgToken)}`);
        const dIg = await rIg.json().catch(() => ({}));
        if (rIg.ok && dIg.id) {
          report.instagram = { ok: true, igAccountId: dIg.id, igUsername: dIg.username || dIg.name || '' };
          patch.instagram = {
            enabled: true,
            igAccountId: dIg.id,
            igUsername: dIg.username || dIg.name || cfg.instagram.igUsername,
            accessToken: explicitIgToken,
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
            lastMessage: lastMsg?.text || ((lastMsg?.image || lastMsg?.imagePreview) ? '📷 Image' : ''),
            lastMessageAt: toIsoTimestamp(lastMsg?.at || lastMsg?.ts || ws.updatedAt || ws.createdAt),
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
          senderType: m.role === 'user' ? 'customer' : (m.role === 'sys' ? 'system' : (m.role === 'agent' || m.role === 'admin' ? 'staff' : 'ai')),
          senderName: m.role === 'user' ? (ws.visitorName || 'Visitor') : (m.role === 'sys' ? 'System' : (m.agentName || (m.role === 'agent' || m.role === 'admin' ? 'Staff' : 'Saika AI'))),
          text: m.text || '',
          imageUrl: m.image || m.imagePreview || '',
          at: toIsoTimestamp(m.at || m.ts || ws.updatedAt || ws.createdAt),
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
          const saleP = Number(prod.salePrice || prod.price || 0);
          const prodLine = `🛍️ *${prod.name}*\n💰 দাম: ৳${saleP}${prod.compareAt && prod.compareAt > saleP ? ` (আগে ছিল ৳${prod.compareAt})` : ''}\n🔗 অর্ডার লিংক: ${url}`;
          text = text ? `${text}\n\n${prodLine}` : prodLine;
          if (!imageUrl) {
            const rawProdImg = prod.image || (Array.isArray(prod.images) && prod.images[0]) || '';
            imageUrl = resolvePublicImageUrl(rawProdImg, brand);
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
        const nowMs = Date.now();
        const msgObj = {
          id: `wca_${nowMs}`,
          role: 'agent',
          agentName: staffName,
          text,
          image: imageUrl || '',
          imagePreview: imageUrl || undefined,
          ts: nowMs,
          at: nowIso,
        };
        ws.messages = ws.messages || [];
        ws.messages.push(msgObj);
        if (cfg.autoPauseAiOnStaffReply) ws.humanTakeover = true;
        ws.assignedAgent = staffName;
        ws.unreadAdmin = 0;
        ws.updatedAt = nowMs;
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

      const sendRes = await sendChannelOutbound({ channel, externalUserId: extId, text, imageUrl, cfg, businessConnectionId: thread.businessConnectionId || '' });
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
