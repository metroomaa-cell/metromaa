import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { normalizeBDAddress, verifyChatOrderWithFraudAndGeo, getAutoApproveConfig } from './saika_order_verifier.js';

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
    updateOrder,
    getCachedProductKnowledge,
    buildStorefrontTrainingPromptBlock,
    isFakeBDPhone,
    evaluateAdvancePolicy,
    fraudCheck,
    pauseWaAiForChat,
    resumeWaAiForChat,
    isWaAiPausedForChat,
    resolveStoreBrand,
    cleanBDPhone,
  } = deps;

  const profileCache = new Map();
  const seenExternalMsgIds = new Map(); // dedupe webhook retries
  const recentBotSentMetaIds = new Map(); // avoid treating our own bot messages as staff is_echo
  const inFlightOmniThreads = new Set(); // active AI generation per thread
  const pendingOmniThreads = new Map(); // non-overwriting merged queue for follow-up messages while AI is busy
  const debounceOmniBuffers = new Map(); // smart 2.2s message batching buffer for rapid split bubbles (photo+text, name+addr+phone)

  const ORDER_STATUS_BN_MAP = {
    pending: 'পেন্ডিং (কনফার্মেশনের অপেক্ষায়)',
    confirmed: 'কনফার্মড',
    processing: 'প্যাকিং ও প্রসেসিং চলছে',
    shipped: 'কুরিয়ারে পাঠানো হয়েছে',
    in_transit: 'ডেলিভারির পথে আছে',
    delivered: 'ডেলিভারি সম্পন্ন হয়েছে',
    cancelled: 'বাতিল করা হয়েছে',
    returned: 'রিটার্ন হয়েছে',
    awaiting_advance: 'অ্যাডভান্স পেমেন্টের অপেক্ষায়',
    incomplete: 'অসম্পূর্ণ অর্ডার',
  };

  function markBotSentMetaMid(mid) {
    if (!mid) return;
    const now = Date.now();
    for (const [k, ts] of recentBotSentMetaIds) {
      if (now - ts > 15 * 60 * 1000) recentBotSentMetaIds.delete(k);
    }
    recentBotSentMetaIds.set(String(mid), now);
  }

  async function sendMetaTyping(psid, channel, cfg) {
    try {
      if (!psid || String(psid).startsWith('sim_')) return;
      const token = channel === 'instagram'
        ? (cfg?.instagram?.accessToken || cfg?.messenger?.pageAccessToken)
        : cfg?.messenger?.pageAccessToken;
      if (!token) return;
      const targetNode = channel === 'instagram'
        ? (cfg.instagram.igAccountId && !cfg.instagram.accessToken ? cfg.instagram.igAccountId : 'me')
        : (cfg.messenger.pageId || 'me');
      const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(targetNode)}/messages?access_token=${encodeURIComponent(token)}`;
      // Fire mark_seen + typing_on without blocking AI generation!
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient: { id: psid }, sender_action: 'mark_seen' }),
      }).catch(() => {});
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient: { id: psid }, sender_action: 'typing_on' }),
      }).catch(() => {});
    } catch (_) {}
  }

  async function resolveTelegramFileUrl(fileId, botToken) {
    if (!fileId || !botToken) return '';
    try {
      const ctrl = new AbortController();
      const tmr = setTimeout(() => ctrl.abort(), 4000);
      const r = await fetch(`https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`, { signal: ctrl.signal });
      clearTimeout(tmr);
      const j = await r.json().catch(() => ({}));
      const fp = j?.result?.file_path;
      return fp ? `https://api.telegram.org/file/bot${botToken}/${fp}` : '';
    } catch (_) {
      return '';
    }
  }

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

  const MEDIA_PLACEHOLDER_RE = /^(?:customer\s+sent\s+a\s+photo|📷\s*(?:photo|ছবি\s*পাঠানো\s*হয়েছে|media\s*message)|🎤\s*voice\s*message|🎥\s*video\s*attachment|📎\s*\S+\s*attachment|👍|new\s+message)$/i;

  function isEnglishTextStrict(text) {
    const t = String(text || '').trim();
    if (!t || MEDIA_PLACEHOLDER_RE.test(t)) return false;
    const hasBanglaScript = /[\u0980-\u09FF]/.test(t);
    if (hasBanglaScript) return false;
    const isBanglish = /\b(koto|dam|daam|kemon|lagbe|order\s*korbo|kivabe|baire|tk|taka|valo|bhalo|ache|ase|din|chai|bhai|apu|vai|korbo|hobe|parbo|ki|keno|kothay|kobe|nibo|diben|pathan|dekhan|koto\s*taka|assalamu|salam|amar|ami|apni|tumi|dhaka|narayanganj|chittagong|sylhet|rajshahi|khulna|barisal|rangpur|mymensingh|comilla|gazipur|savar|uttara|mirpur|dhanmondi|banani|gulshan)\b/i.test(t);
    if (isBanglish) return false;
    return /^[A-Za-z0-9\s.,?!'"@#$%&*()_+\-:/\\]+$/.test(t) && t.split(/\s+/).filter(Boolean).length >= 3;
  }

  function detectCustomerEnglish(userText, thread = null) {
    const t = String(userText || '').trim();
    if (t && !MEDIA_PLACEHOLDER_RE.test(t)) {
      return isEnglishTextStrict(t);
    }
    // Media-only / empty message: inherit language from customer's recent real text messages (default Bengali!)
    const recentIn = (thread?.messages || [])
      .filter((m) => m && m.direction === 'in' && String(m.text || '').trim() && !MEDIA_PLACEHOLDER_RE.test(String(m.text || '').trim()))
      .slice(-3);
    if (recentIn.length > 0) {
      return isEnglishTextStrict(recentIn[recentIn.length - 1].text);
    }
    return false;
  }

  async function callGeminiFastJson({ apiKey, systemPrompt, contents, maxOutputTokens = 650, timeoutMs = 14000, hasMedia = false }) {
    const firstTimeout = hasMedia ? Math.max(timeoutMs, 20000) : Math.max(timeoutMs, 14000);
    const attempts = [
      { model: 'gemini-3.5-flash-lite', tMs: firstTimeout, delayMs: 0 },
      { model: 'gemini-3.5-flash-lite', tMs: Math.max(12000, Math.round(firstTimeout * 0.85)), delayMs: 300 },
      { model: 'gemini-3.5-flash', tMs: 14000, delayMs: 0 },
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
          photoProductNotAvailable: Boolean(parsed.photoProductNotAvailable),
          approvePendingOrderId: String(parsed.approvePendingOrderId || '').trim(),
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
        return { reply: extracted.trim(), sendProductImageId: '', photoProductNotAvailable: false, approvePendingOrderId: '', createOrder: null };
      }
      if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) {
        return { reply: cleaned, sendProductImageId: '', photoProductNotAvailable: false, approvePendingOrderId: '', createOrder: null };
      }
    }
    return { reply: '', sendProductImageId: '', photoProductNotAvailable: false, approvePendingOrderId: '', createOrder: null };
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
      staffTakeoverResumeMinutes: Number.isFinite(Number(raw.staffTakeoverResumeMinutes)) ? Math.max(0, Number(raw.staffTakeoverResumeMinutes)) : 30,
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
      autoApprove: getAutoApproveConfig({ omnichannel: raw }),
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
      autoApprove: { ...cur.autoApprove, ...(patch.autoApprove || {}) },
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
      if (resp.ok) {
        const d = await resp.json();
        const name = channel === 'instagram'
          ? (d.name || (d.username ? `@${d.username}` : ''))
          : [d.first_name, d.last_name].filter(Boolean).join(' ');
        if (name) {
          const data = { name, handle: d.username ? `@${d.username}` : '', avatarUrl: d.profile_pic || '' };
          profileCache.set(cacheKey, { at: Date.now(), data });
          return data;
        }
      }
      // Fallback for Messenger-only tokens without pages_read_engagement: read real sender name from /me/conversations!
      const platformParam = channel === 'instagram' ? '&platform=instagram' : '';
      const convResp = await fetch(`https://graph.facebook.com/v21.0/me/conversations?user_id=${encodeURIComponent(psid)}&fields=senders&limit=1${platformParam}&access_token=${encodeURIComponent(token)}`);
      if (convResp.ok) {
        const convJson = await convResp.json().catch(() => ({}));
        const senders = convJson?.data?.[0]?.senders?.data || [];
        const matched = senders.find((s) => String(s.id) === String(psid));
        if (matched?.name) {
          const data = { name: String(matched.name).trim(), handle: '', avatarUrl: '' };
          profileCache.set(cacheKey, { at: Date.now(), data });
          return data;
        }
      }
      return null;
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
        // Send text FIRST for instant perceived delivery (no waiting on Meta remote image fetch!)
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
          markBotSentMetaMid(jTxt.message_id);
        }
        if (cleanImg) {
          try {
            const rImg = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { id: externalUserId },
                messaging_type: 'RESPONSE',
                message: { attachment: { type: 'image', payload: { url: cleanImg, is_reusable: false } } },
              }),
            });
            const jImg = await rImg.json().catch(() => ({}));
            if (rImg.ok && jImg.message_id) {
              lastMsgId = jImg.message_id;
              markBotSentMetaMid(jImg.message_id);
            } else if (!cleanText) {
              return { ok: false, error: jImg?.error?.message || `Meta HTTP ${rImg.status}` };
            }
          } catch (imgErr) {
            if (!cleanText) return { ok: false, error: imgErr?.message || 'Meta image send error' };
          }
        }
        return { ok: true, externalMsgId: lastMsgId };
      } catch (e) {
        return { ok: false, error: e?.message || 'Meta Graph API error' };
      }
    }

    return { ok: false, error: `Unsupported channel: ${channel}` };
  }

  async function generateSaikaOmnichannelReply(thread, userText, cfg, incomingImageUrl = '', incomingAudioUrl = '') {
    const apiKey = resolveOmniGeminiKey();
    const settings = getSettings() || {};
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name || 'Store';
    const delIn = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? settings.shippingDhaka ?? 80);
    const delOut = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? settings.shippingOutside ?? 130);
    const preferEnglish = detectCustomerEnglish(userText, thread);

    const allActiveProducts = (getCatalog()?.products || []).filter((p) => p && !p.archived && p.status !== 'draft' && !p.soldOut);
    // If customer just sent an unavailable photo < 5 min ago, do NOT wrongly suggest an older unrelated product!
    const recentUnavailablePhotoMs = thread.lastPhotoUnavailableAt ? (Date.now() - new Date(thread.lastPhotoUnavailableAt).getTime()) : Infinity;
    const recentUnavailablePhotoActive = Number.isFinite(recentUnavailablePhotoMs) && recentUnavailablePhotoMs >= 0 && recentUnavailablePhotoMs < 5 * 60 * 1000;
    const lastDiscussedProd = (thread.lastDiscussedProductId && !recentUnavailablePhotoActive)
      ? allActiveProducts.find((p) => String(p.id) === String(thread.lastDiscussedProductId)) || null
      : null;
    const recentContextText = [
      lastDiscussedProd ? lastDiscussedProd.name : '',
      ...(thread.messages || []).slice(-8).map((m) => m.text || ''),
    ].filter(Boolean).join(' ');
    const rankedRaw = rankActiveProductsForQuery(allActiveProducts, `${userText} ${recentContextText}`);
    const rankedProducts = lastDiscussedProd
      ? [lastDiscussedProd, ...rankedRaw.filter((p) => String(p.id) !== String(lastDiscussedProd.id))]
      : rankedRaw;
    const landings = (getLandings ? (getLandings() || []) : []).filter((l) => l && l.status === 'live').slice(0, 12);

    // Check Order Tracking by explicit Order ID or customer phone
    let trackedOrder = null;
    const allOrders = getOrders ? (getOrders() || []) : [];
    const orderIdMatch = String(userText || '').match(/\b(DOT-[A-Z0-9]{4,12})\b/i);
    const asksOrderOrApprove = /অর্ডার|পার্সেল|ডেলিভারি|কুরিয়ার|ট্র্যাক|কবে\s*পাব|কোথায়|কনফার্ম|এপ্রুভ|অ্যাপ্রুভ|পেন্ডিং|রিসিভ|order|parcel|track|status|delivery|confirm|approve|pending|receive/i.test(userText);
    if (orderIdMatch) {
      trackedOrder = allOrders.find((o) => String(o.id || '').toUpperCase() === orderIdMatch[1].toUpperCase()) || null;
    } else if (thread.customerPhone && asksOrderOrApprove) {
      const last10 = cleanBDPhone(thread.customerPhone).slice(-10);
      if (last10.length === 10) {
        trackedOrder = allOrders
          .filter((o) => cleanBDPhone(o.customer?.phone).endsWith(last10))
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())[0] || null;
      }
    }
    const trackedStatusBn = trackedOrder
      ? (ORDER_STATUS_BN_MAP[String(trackedOrder.status || '').toLowerCase()] || trackedOrder.status || 'পেন্ডিং')
      : '';

    // Deterministic 100% accurate Order Tracking response when customer sends an explicit Order ID (DOT-XXXX) or asks for tracking
    // (Skip early tracking return if customer is explicitly asking to approve/confirm a pending order!)
    const wantsPendingApproval = /(?:এপ্রুভ|অ্যাপ্রুভ|approve|কনফার্ম\s*কর|confirm\s*(?:it|my\s*order|order))/i.test(userText);
    if (trackedOrder && !wantsPendingApproval && (orderIdMatch || /স্ট্যাটাস|অবস্থা|কোথায়|কবে\s*পাব|ট্র্যাক|বিল\s*কত|status|track|where\s*is\s*my\s*order/i.test(userText))) {
      const itemsStr = (trackedOrder.items || []).map((i) => `${i.name} ×${i.qty || 1}`).join(', ') || 'Store Item';
      const courierName = trackedOrder.courier?.provider || '';
      const trackingCode = trackedOrder.courier?.consignmentCode || trackedOrder.courier?.trackingCode || '';
      const trackingUrl = trackedOrder.courier?.trackingUrl || '';
      const replyTrack = preferEnglish
        ? `📦 Order Tracking #${trackedOrder.id}\n• Status: ${trackedOrder.status}\n• Product: ${itemsStr}\n• Total Payable (incl. delivery): ৳${trackedOrder.total}${courierName ? `\n• Courier: ${courierName}${trackingCode ? ` (Code: ${trackingCode})` : ''}` : ''}${trackingUrl ? `\n🔗 Track: ${trackingUrl}` : ''}`
        : `📦 আপনার অর্ডার #${trackedOrder.id}-এর লাইভ আপডেট:\n• স্ট্যাটাস: ${trackedStatusBn}\n• পণ্য: ${itemsStr}\n• ডেলিভারিসহ মোট বিল: ৳${trackedOrder.total}${courierName ? `\n• কুরিয়ার: ${courierName}${trackingCode ? ` (কোড: ${trackingCode})` : ''}` : ''}${trackingUrl ? `\n🔗 ট্র্যাকিং লিংক: ${trackingUrl}` : ''}`;
      return {
        reply: replyTrack,
        imageUrl: '',
        imageProdId: '',
        createdOrder: null,
        discussedProduct: lastDiscussedProd,
      };
    }

    if (!apiKey) {
      if (trackedOrder) {
        return {
          reply: preferEnglish
            ? `Your order #${trackedOrder.id} is currently "${trackedOrder.status}". Total payable (incl. delivery): ৳${trackedOrder.total}.`
            : `আপনার অর্ডার #${trackedOrder.id}-এর বর্তমান অবস্থা: ${trackedStatusBn}। ডেলিভারিসহ মোট বিল: ৳${trackedOrder.total}।`,
          imageUrl: '',
          createdOrder: null,
          discussedProduct: lastDiscussedProd,
        };
      }
      return {
        reply: preferEnglish
          ? `Hello! Thank you for messaging ${storeName}. Our team will assist you shortly. Inside Dhaka delivery is ৳${delIn} and outside Dhaka is ৳${delOut} (Cash on Delivery).`
          : `আসসালামু আলাইকুম! ${storeName}-এ মেসেজ করার জন্য ধন্যবাদ। ঢাকার ভেতরে ডেলিভারি চার্জ ৳${delIn} এবং বাইরে ৳${delOut} (ক্যাশ অন ডেলিভারি)। অর্ডার বা বিস্তারিত জানতে আপনার পছন্দের পণ্যের নাম লিখুন অথবা নাম, মোবাইল নম্বর ও ঠিকানা দিন।`,
        imageUrl: '',
        createdOrder: null,
        discussedProduct: lastDiscussedProd,
      };
    }

    // Ultra-fast compact pipe catalog (24 items when photo/audio attached to keep Vision fast; 34 for text)
    const hasMedia = Boolean(incomingImageUrl || incomingAudioUrl);
    const catalogLimit = hasMedia ? 24 : 34;
    const asksDeepKb = /কাজ|ব্যবহার|কীভাবে|কিভাবে|উপকারিতা|উপাদান|সাইড\s*ইফেক্ট|পার্শ্বপ্রতিক্রিয়া|ত্বক|স্কিন|how\s*to\s*use|benefit|ingredient|side\s*effect/i.test(userText);
    const catalogLines = rankedProducts.slice(0, catalogLimit).map((p, idx) => {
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
Channel: ${thread.channel.toUpperCase()} (TEXT CHAT ONLY — there are NO clickable buttons or product cards!)
Customer: ${thread.customerName || 'Customer'}${thread.customerPhone ? ` | Phone: ${thread.customerPhone}` : ''}
Delivery: Inside Dhaka ৳${delIn} (24-48h), Outside Dhaka ৳${delOut} (2-3 days). 100% Cash on Delivery across Bangladesh.
${lastDiscussedProd ? `LAST DISCUSSED PRODUCT IN THIS CHAT: id="${lastDiscussedProd.id}", name="${lastDiscussedProd.name}", price=৳${Number(lastDiscussedProd.salePrice || lastDiscussedProd.price || 0)}. (Use this product automatically if customer gives Name+Phone+Address to order without repeating the product name!)` : ''}
${recentUnavailablePhotoActive ? `RECENT PHOTO CONTEXT: Less than 5 minutes ago, the customer sent a photo of a product that is NOT available in our catalog (${thread.lastPhotoUnavailableSummary || 'unavailable item'}). If they ask "এই প্রডাক্ট টা কি আছে?" or follow up about that photo, confirm politely that the photo's product is NOT in stock — NEVER pretend an unrelated catalog product is the one from their photo!` : ''}
${trackedOrder ? `MATCHED LIVE ORDER TO REPORT EXACTLY: Order ID=#${trackedOrder.id}, Status="${trackedStatusBn}" (raw: ${trackedOrder.status}), Items="${(trackedOrder.items || []).map((i) => `${i.name} x${i.qty || 1}`).join(', ')}", TOTAL_PAYABLE_INCLUDING_DELIVERY=৳${trackedOrder.total} (Delivery=৳${trackedOrder.delivery || 0}), Courier="${trackedOrder.courier?.provider || 'কুরিয়ার অ্যাসাইন হয়নি'}". IMPORTANT: Quote ONLY TOTAL_PAYABLE_INCLUDING_DELIVERY (৳${trackedOrder.total}) and exact Status "${trackedStatusBn}"!` : ''}
Active Products (format: id|name|price):
${catalogLines}
${landingLines ? `\nSpecial Offers:\n${landingLines}` : ''}
${sfTrainBlock ? `\n${sfTrainBlock}` : ''}
${cfg.aiSystemPromptExtra ? `\nOwner Instructions:\n${cfg.aiSystemPromptExtra}` : ''}

STRICT RULES:
1. LANGUAGE: ${preferEnglish ? 'Customer wrote English — reply concisely in polite English.' : 'Reply in warm, concise Bangladeshi Bengali (বাংলা), 2-3 short lines max.'}
2. GENDER-NEUTRAL & EXACT NAME: NEVER assume gender! Do NOT call any customer "আপু", "ভাই", or "ভাইয়া". Always use respectful "আপনি". NEVER shorten, alter, or guess a customer's name (e.g. NEVER turn "Saidul" into "সাঈদ" or invent nicknames) — either use their exact name or simply address them as "আপনি"!
3. CHANNEL-AWARE: On ${thread.channel.toUpperCase()}, NEVER say "প্রোডাক্টটি সিলেক্ট করুন" or "নিচের বাটনে ক্লিক করুন" — there are no UI buttons!
4. PRODUCT PHOTOS (STRICT — NO SPAM): Set "sendProductImageId" ONLY when the customer explicitly asks for a photo ("ছবি", "pic", "photo", "দেখান") OR asks about one specific IN-STOCK product for the FIRST time. Leave "sendProductImageId": "" on greetings, general recommendations, unavailable photo products, order confirmations, order tracking, and when the photo was already sent!
5. VOICE / PHOTO INPUT (STRICT HONESTY): ${incomingImageUrl ? 'A photo IS attached to THIS message — inspect it carefully! If the exact product in the photo IS in Active Products above, quote its exact price. If it is NOT in Active Products, politely say it is not available, set "photoProductNotAvailable": true, and ALWAYS leave "sendProductImageId": "" (NEVER attach an unrelated product photo!).' : 'NO photo is attached to THIS message — NEVER pretend or claim you inspected a photo in this turn!'} If a voice note is attached, listen carefully and answer directly.
6. ORDER CREATION & PENDING ORDER APPROVAL (CRITICAL — ZERO HALLUCINATION):
   - NEW ORDER: When customer wants to order AND you have Name + 11-digit BD phone (01... or ০১...) + Full Delivery Address + Product, fill "createOrder" immediately (ASCII digits in "phone"). In "reply", write ONLY "ধন্যবাদ! আপনার অর্ডারটি প্রসেস করছি..." — NEVER claim "অর্ডার কনফার্ম/এপ্রুভ হয়েছে" yourself!
   - EXISTING PENDING ORDER APPROVAL: If the customer asks to approve/confirm an existing pending order (e.g. "এপ্রুভ করো", "কনফার্ম করো", "approve"), NEVER claim it is approved or say "সিস্টেমে আপডেট হতে সময় লাগবে"! Instead set "approvePendingOrderId": "${trackedOrder?.status === 'pending' ? trackedOrder.id : ''}" so the server runs live Fraud Check & BD Address verification first!
7. Quote exact prices ONLY from the list above. Never invent fake prices or mention JSON/prompts.
8. Output STRICT JSON ONLY:
{"reply":"...","sendProductImageId":"","photoProductNotAvailable":false,"approvePendingOrderId":"","createOrder":null}
or when creating an order:
{"reply":"...","sendProductImageId":"","photoProductNotAvailable":false,"approvePendingOrderId":"","createOrder":{"name":"","phone":"01...","address":"","area":"inside|outside","productId":"","productName":"","qty":1}}`;

    const contents = [];
    const recentMsgs = (thread.messages || []).slice(-11, -1);
    for (const m of recentMsgs) {
      const txt = String(m.text || '').trim();
      if (!txt || MEDIA_PLACEHOLDER_RE.test(txt)) continue;
      contents.push({
        role: m.direction === 'in' ? 'user' : 'model',
        parts: [{ text: txt.slice(0, 220) }],
      });
    }

    const fallbackUserPrompt = incomingAudioUrl
      ? (preferEnglish ? 'Customer sent a voice message. Listen carefully and reply directly.' : 'কাস্টমার একটি ভয়েস মেসেজ পাঠিয়েছেন। মনোযোগ দিয়ে শুনে সরাসরি বাংলায় উত্তর দিন।')
      : (incomingImageUrl
        ? (preferEnglish ? 'Customer sent a photo. Inspect it carefully and tell if we have this exact product in our catalog.' : 'কাস্টমার একটি ছবি পাঠিয়েছেন। ছবিটি ভালো করে দেখে আমাদের ক্যাটালগে এই নির্দিষ্ট প্রোডাক্টটি আছে কি না এবং থাকলে দাম বাংলায় জানান। না থাকলে বিনয়ের সাথে বলুন এটি আমাদের কাছে নেই।')
        : 'হ্যালো');
    const cleanUserTurnText = MEDIA_PLACEHOLDER_RE.test(String(userText || '').trim()) ? '' : String(userText || '').trim();
    const userParts = [{ text: cleanUserTurnText || fallbackUserPrompt }];

    // Optional safe inline image vision support (Messenger / Instagram / Telegram photos!)
    if (incomingImageUrl && /^https?:\/\//i.test(incomingImageUrl)) {
      try {
        const imgCtrl = new AbortController();
        const imgTimer = setTimeout(() => imgCtrl.abort(), 4500);
        const imgResp = await fetch(incomingImageUrl, { signal: imgCtrl.signal });
        clearTimeout(imgTimer);
        if (imgResp.ok) {
          let ct = String(imgResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
          if (!ct.startsWith('image/')) {
            ct = /\.png$/i.test(incomingImageUrl) ? 'image/png' : /\.webp$/i.test(incomingImageUrl) ? 'image/webp' : 'image/jpeg';
          }
          const buf = Buffer.from(await imgResp.arrayBuffer());
          if (buf.length > 0 && buf.length < 4_500_000) {
            userParts.push({ inlineData: { mimeType: ct === 'image/jpg' ? 'image/jpeg' : ct, data: buf.toString('base64') } });
          }
        }
      } catch (_) {}
    }

    // Optional safe inline voice note audio support (Messenger / Instagram / Telegram voice notes!)
    if (incomingAudioUrl && /^https?:\/\//i.test(incomingAudioUrl)) {
      try {
        const audCtrl = new AbortController();
        const audTimer = setTimeout(() => audCtrl.abort(), 5000);
        const audResp = await fetch(incomingAudioUrl, { signal: audCtrl.signal });
        clearTimeout(audTimer);
        if (audResp.ok) {
          let ct = String(audResp.headers.get('content-type') || 'audio/ogg').split(';')[0].trim();
          if (!ct.startsWith('audio/') && ct !== 'video/mp4') {
            ct = /\.mp4$|\.m4a$/i.test(incomingAudioUrl) ? 'audio/mp4' : /\.mp3$/i.test(incomingAudioUrl) ? 'audio/mpeg' : 'audio/ogg';
          }
          if (ct === 'video/mp4') ct = 'audio/mp4';
          const buf = Buffer.from(await audResp.arrayBuffer());
          if (buf.length > 0 && buf.length < 5_000_000) {
            userParts.push({ inlineData: { mimeType: ct, data: buf.toString('base64') } });
          }
        }
      } catch (_) {}
    }

    contents.push({ role: 'user', parts: userParts });

    const aiOut = await callGeminiFastJson({ apiKey, systemPrompt, contents, maxOutputTokens: 650, timeoutMs: hasMedia ? 20000 : 14000, hasMedia });
    let replyText = '';
    let replyImageUrl = '';
    let replyImageProdId = '';
    let createdOrder = null;
    let approvedOrder = null;
    let photoNotAvailable = false;
    let photoNotAvailableSummary = '';
    let discussedProduct = lastDiscussedProd;

    if (aiOut.ok && aiOut.rawText) {
      const parsed = safeParseReplyJson(aiOut.rawText);
      replyText = parsed.reply;

      // Detect if customer sent a photo of an UNAVAILABLE product — NEVER attach random product photo/link or poison lastDiscussedProduct!
      const replyIndicatesUnavailable = /(?:আমাদের\s*(?:কাছে|ক্যাটালগে|স্টকে)\s*(?:বর্তমানে\s*)?(?:নেই|নাই|পাওয়া\s*যাচ্ছে\s*না|স্টক\s*নেই)|not\s+available|unavailable|don't\s+(?:carry|have|stock)|currently\s+out\s+of\s+stock)/i.test(replyText);
      if (incomingImageUrl && (parsed.photoProductNotAvailable || replyIndicatesUnavailable)) {
        photoNotAvailable = true;
        photoNotAvailableSummary = replyText.slice(0, 120);
        discussedProduct = null;
      }

      // Detect product mentioned in AI reply or requested image to persist in thread memory!
      const alreadySentImgs = Array.isArray(thread.sentProductImageIds) ? thread.sentProductImageIds : [];
      const explicitPhotoAsk = /ছবি|pic|photo|image|পিক|ফটো|দেখি|দেখান/i.test(cleanUserTurnText);
      const isSimpleGreeting = /^(?:আসসালামু\s*আলাইকুম|সালাম|হাই|হ্যালো|হেলো|কেমন\s*আছেন|hi|hello|hey|salam|👍)[!?.।\s]*$/i.test(cleanUserTurnText);
      const isOrderIntentOnly = /অর্ডার\s*(?:করতে\s*চাই|করতে\s*চাচ্ছি|করবো|করব|দিতে\s*চাই)/i.test(cleanUserTurnText) && !explicitPhotoAsk;

      let imgProd = null;
      if (!photoNotAvailable) {
        if (parsed.sendProductImageId) {
          imgProd = allActiveProducts.find((p) => String(p.id) === String(parsed.sendProductImageId))
            || rankedProducts.find((p) => String(p.name || '').toLowerCase().includes(String(parsed.sendProductImageId).toLowerCase()))
            || null;
        } else if (explicitPhotoAsk && rankedProducts[0]) {
          imgProd = rankedProducts[0];
        }
        if (imgProd) discussedProduct = imgProd;
        else if (replyText && !replyIndicatesUnavailable) {
          const mentionedInReply = allActiveProducts.find((p) => {
            const pn = String(p.name || '').toLowerCase();
            return pn.length >= 6 && replyText.toLowerCase().includes(pn.slice(0, Math.min(pn.length, 22)));
          });
          if (mentionedInReply) discussedProduct = mentionedInReply;
        }
      }

      // Strict anti-spam image guard: NEVER send image on unavailable photo, greeting, tracking, order-only ask, or duplicate already-sent product!
      if (imgProd && !photoNotAvailable && !trackedOrder && !isSimpleGreeting && !isOrderIntentOnly && !parsed.createOrder) {
        const alreadySentThis = alreadySentImgs.includes(String(imgProd.id));
        if (explicitPhotoAsk || !alreadySentThis) {
          const rawImg = imgProd.image || (Array.isArray(imgProd.images) && imgProd.images[0]) || '';
          const resolvedImg = resolvePublicImageUrl(rawImg, brand);
          if (resolvedImg) {
            replyImageUrl = resolvedImg;
            replyImageProdId = String(imgProd.id);
            if (imgProd.slug && brand.domain && !replyText.includes('/product/')) {
              replyText = `${replyText}\n🔗 https://${brand.domain}/product/${imgProd.slug}`.trim();
            }
          }
        }
      }

      // Verified Pending Order Approval (Real Fraud Check + BD Geo before EVER approving an existing pending order!)
      let orderAttemptBlocked = false;
      const customerAsksApprove = /(?:এপ্রুভ|অ্যাপ্রুভ|approve|কনফার্ম\s*কর|confirm\s*(?:it|my\s*order|order))/i.test(cleanUserTurnText);
      const targetPendingId = parsed.approvePendingOrderId || (customerAsksApprove && trackedOrder?.status === 'pending' ? trackedOrder.id : '');
      if (targetPendingId && !parsed.createOrder && typeof updateOrder === 'function') {
        const pendingOrd = allOrders.find((o) => String(o.id || '').toUpperCase() === String(targetPendingId).toUpperCase());
        const threadPhone10 = cleanBDPhone(thread.customerPhone || '').slice(-10);
        const ordPhone10 = cleanBDPhone(pendingOrd?.customer?.phone || '').slice(-10);
        const belongsToCustomer = Boolean(pendingOrd && ((threadPhone10 && threadPhone10 === ordPhone10) || (trackedOrder && trackedOrder.id === pendingOrd.id)));
        if (pendingOrd && belongsToCustomer) {
          if (String(pendingOrd.status || '').toLowerCase() !== 'pending') {
            const stBn = ORDER_STATUS_BN_MAP[String(pendingOrd.status || '').toLowerCase()] || pendingOrd.status;
            replyImageUrl = '';
            replyText = preferEnglish
              ? `Your order #${pendingOrd.id} is already "${pendingOrd.status}" (Total ৳${pendingOrd.total}).`
              : `আপনার অর্ডার #${pendingOrd.id} বর্তমানে "${stBn}" অবস্থায় রয়েছে (মোট বিল ৳${pendingOrd.total})।`;
          } else {
            const verPending = await verifyChatOrderWithFraudAndGeo({
              phone: cleanBDPhone(pendingOrd.customer?.phone || thread.customerPhone || ''),
              address: String(pendingOrd.customer?.address || ''),
              hintedArea: pendingOrd.customer?.area || '',
              total: Number(pendingOrd.total || 0),
              deliveryFee: Number(pendingOrd.delivery || 0),
              settings,
              integrations: getIntegrations ? (getIntegrations() || {}) : {},
              fraudCheck,
              evaluateAdvancePolicy,
            });
            if (verPending.ok && verPending.status === 'confirmed') {
              const nowIso = new Date().toISOString();
              const prevHist = Array.isArray(pendingOrd.history) ? pendingOrd.history : [];
              approvedOrder = updateOrder(pendingOrd.id, {
                status: 'confirmed',
                customer: {
                  ...pendingOrd.customer,
                  address: verPending.geo?.normalizedAddress || pendingOrd.customer?.address,
                  district: verPending.geo?.district || pendingOrd.customer?.district || '',
                  thana: verPending.geo?.thana || pendingOrd.customer?.thana || '',
                  area: verPending.geo?.area || pendingOrd.customer?.area || '',
                },
                saikaVerification: verPending.verificationRecord,
                history: [...prevHist, {
                  status: 'confirmed',
                  at: nowIso,
                  by: `Saika AI Verified Approval (${thread.channel})`,
                  note: verPending.verificationRecord?.reasonBn || 'Verified via live fraud & geo check',
                }],
              });
              replyImageUrl = '';
              replyText = preferEnglish
                ? `✅ Verified! Your order #${pendingOrd.id} (Total ৳${pendingOrd.total}) has now been officially confirmed (Approved) and will be dispatched shortly.`
                : `✅ যাচাই সম্পন্ন! আপনার অর্ডার #${pendingOrd.id} (মোট বিল ৳${pendingOrd.total}) সফলভাবে কনফার্ম (Approved) করা হয়েছে। খুব শীঘ্রই কুরিয়ারে পাঠানো হবে!`;
              try {
                addStaffNotification({
                  type: 'order_confirmed',
                  toUsername: 'all',
                  fromUsername: 'ai-agent',
                  fromName: `Saika AI (${thread.channel.toUpperCase()})`,
                  phone: pendingOrd.customer?.phone || '',
                  customerName: pendingOrd.customer?.name || thread.customerName,
                  orderId: pendingOrd.id,
                  message: `✅ [Chat Verified Approval] #${pendingOrd.id} (৳${pendingOrd.total}) · ${verPending.verificationRecord?.reasonBn || ''}`,
                });
              } catch (_) {}
            } else {
              // Did NOT meet auto-approval criteria — NEVER lie! Honestly explain real status!
              orderAttemptBlocked = true;
              replyImageUrl = '';
              const honestReasonBn = !verPending.ok
                ? (verPending.messageBn || 'ঠিকানা যাচাই প্রয়োজন')
                : (verPending.advPolicy?.required
                  ? `কনফার্ম করার জন্য ৳${verPending.advPolicy.advanceAmount} অগ্রিম পেমেন্ট প্রযোজ্য।`
                  : 'আমাদের ভেরিফিকেশন টিম অর্ডারটি যাচাই করে খুব শীঘ্রই কনফার্ম করবেন।');
              replyText = preferEnglish
                ? `Thank you! Your order #${pendingOrd.id} (Total ৳${pendingOrd.total}) is currently still "Pending" — our verification team will review and confirm it shortly.`
                : `ধন্যবাদ! আপনার অর্ডার #${pendingOrd.id} (মোট বিল ৳${pendingOrd.total}) বর্তমানে এখনো "পেন্ডিং" অবস্থায় আছে। ${honestReasonBn}`;
            }
          }
        }
      }

      // Safe Chat-to-Order Creation (with Bengali-digit phone + Fake Phone + Fraud Detector + Advance Policy + Zero Hallucination!)
      if (!approvedOrder && parsed.createOrder && typeof addOrder === 'function') {
        const co = parsed.createOrder;
        const cleanCoPhone = cleanBDPhone(toAsciiDigits(co.phone || thread.customerPhone || extractPhoneFromText(userText) || ''));
        const cleanAddr = String(co.address || '').trim();
        const cleanName = String(co.name || thread.customerName || 'Customer').trim();
        const fakeCheck = typeof isFakeBDPhone === 'function' ? isFakeBDPhone(cleanCoPhone) : { fake: false };

        if (!/^01[3-9]\d{8}$/.test(cleanCoPhone) || fakeCheck?.fake) {
          orderAttemptBlocked = true;
          replyImageUrl = '';
          replyText = preferEnglish
            ? 'Please share a valid 11-digit Bangladesh mobile number (starting with 01...) so I can confirm your order!'
            : 'অর্ডারটি কনফার্ম করতে অনুগ্রহ করে একটি সঠিক ১১ ডিজিটের মোবাইল নম্বর (01...) লিখে দিন!';
        } else if (cleanAddr.length < 4) {
          orderAttemptBlocked = true;
          replyImageUrl = '';
          replyText = preferEnglish
            ? 'Please share your full delivery address (Area, Thana & District) so I can confirm your order!'
            : 'অর্ডারটি কনফার্ম করতে অনুগ্রহ করে আপনার সম্পূর্ণ ডেলিভারি ঠিকানা (এলাকা, থানা ও জেলা) লিখে দিন!';
        } else {
          const coNameLow = String(co.productName || '').trim().toLowerCase();
          const chosenProd = allActiveProducts.find((p) => String(p.id) === String(co.productId))
            || (coNameLow ? allActiveProducts.find((p) => String(p.name || '').toLowerCase().includes(coNameLow) || coNameLow.includes(String(p.name || '').toLowerCase())) : null)
            || lastDiscussedProd
            || rankedProducts[0];
          if (chosenProd) {
            discussedProduct = chosenProd;
            const qty = Math.max(1, Math.min(10, parseInt(co.qty, 10) || 1));
            const unitPrice = Number(chosenProd.salePrice || chosenProd.price || 0);

            // Step A: BD 64-District & 500+ Thana Auto-Fix + Completeness Verification
            const geoPreview = normalizeBDAddress(cleanAddr, co.area);
            if (!geoPreview.isAddressComplete) {
              orderAttemptBlocked = true;
              replyImageUrl = '';
              replyText = preferEnglish ? geoPreview.missingAddressReasonEn : geoPreview.missingAddressReasonBn;
            } else {
              const area = geoPreview.area;
              const delivery = area === 'inside' ? delIn : delOut;
              const itemsTotal = unitPrice * qty;
              const total = itemsTotal + delivery;

              // Step B: Fraud Detector guard (phone + same-product cooldown)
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
                const existingOrd = recent[0];
                const existingStBn = existingOrd ? (ORDER_STATUS_BN_MAP[String(existingOrd.status || '').toLowerCase()] || existingOrd.status) : '';
                const existingRef = existingOrd?.id ? ` (আগের অর্ডার: #${existingOrd.id} — স্ট্যাটাস: ${existingStBn})` : '';
                const cleanChatNotice = (rawMsg, fallbackBn) => String(rawMsg || fallbackBn)
                  .replace(/আপনার\s*ডিভাইস\s*থেকে/g, 'আপনার নম্বর থেকে')
                  .replace(/from\s+this\s+device/gi, 'from your number');
                if (sameCount >= maxSameProd) {
                  fraudBlockedMsg = `${cleanChatNotice(fd.sameProductNoticeBn, 'আপনার নম্বর থেকে ইতিমধ্যে এই পণ্যটির একটি অর্ডার রয়েছে।')}${existingRef}`;
                } else if (dayCount >= maxPerDay) {
                  fraudBlockedMsg = `${cleanChatNotice(fd.maxOrdersNoticeBn, 'আপনার নম্বর থেকে আজকের সর্বোচ্চ অর্ডার সীমা পূর্ণ হয়েছে।')}${existingRef}`;
                }
              }

              if (fraudBlockedMsg) {
                orderAttemptBlocked = true;
                replyImageUrl = '';
                replyText = fraudBlockedMsg;
              } else {
                // Step C: Live Courier Fraud Check + Trust Score Auto-Approve Decision!
                const ver = await verifyChatOrderWithFraudAndGeo({
                  phone: cleanCoPhone,
                  address: cleanAddr,
                  hintedArea: co.area,
                  total,
                  deliveryFee: delivery,
                  settings,
                  integrations: getIntegrations ? (getIntegrations() || {}) : {},
                  fraudCheck,
                  evaluateAdvancePolicy,
                });
                const advPolicy = ver.advPolicy || { required: false, advanceAmount: 0 };
                const finalStatus = ver.status || 'pending';
                const finalPayment = ver.payment || 'cash_on_delivery';
                const finalGeo = ver.geo || geoPreview;
                const newOrderId = 'DOT-' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
                const nowIso = new Date().toISOString();
                createdOrder = addOrder({
                  id: newOrderId,
                  createdAt: nowIso,
                  status: finalStatus,
                  payment: finalPayment,
                  source: `omnichannel_${thread.channel}`,
                  customer: {
                    name: cleanName,
                    phone: cleanCoPhone,
                    address: finalGeo.normalizedAddress || cleanAddr,
                    rawAddress: cleanAddr,
                    area: finalGeo.area,
                    district: finalGeo.district || (finalGeo.area === 'inside' ? 'Dhaka' : ''),
                    thana: finalGeo.thana || '',
                    note: `Created via Saika AI (${thread.channel.toUpperCase()}) · ${ver.verificationRecord?.reasonBn || ''}`,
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
                  saikaVerification: ver.verificationRecord,
                  history: [{
                    status: finalStatus,
                    at: nowIso,
                    by: finalStatus === 'confirmed' ? `Saika AI Auto-Approved (${thread.channel})` : `Saika AI (${thread.channel})`,
                    note: ver.verificationRecord?.reasonBn || '',
                  }],
                });
                thread.customerPhone = cleanCoPhone;
                if (cleanName && cleanName !== 'Customer') thread.customerName = cleanName;
                replyImageUrl = '';
                const isAutoApproved = finalStatus === 'confirmed';
                const addrDisplay = finalGeo.normalizedAddress || cleanAddr;
                if (advPolicy?.required) {
                  replyText = preferEnglish
                    ? `⚠️ Thank you ${cleanName}! Your order #${newOrderId} (${chosenProd.name} ×${qty}, Total ৳${total}) has been placed. An advance of ৳${advPolicy.advanceAmount} is required to confirm dispatch.\n📍 Address: ${addrDisplay}`
                    : `⚠️ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি গ্রহণ করা হয়েছে।\n🧾 অর্ডার আইডি: #${newOrderId}\n📦 পণ্য: ${chosenProd.name} ×${qty}\n💰 মোট বিল: ৳${total} (ডেলিভারি ৳${delivery} সহ)\n💳 কনফার্ম করার জন্য ৳${advPolicy.advanceAmount} অগ্রিম পেমেন্ট প্রযোজ্য।\n📍 ঠিকানা: ${addrDisplay}`;
                } else if (isAutoApproved) {
                  replyText = preferEnglish
                    ? `✅ Thank you ${cleanName}! Your order is verified & confirmed.\n🧾 Order ID: #${newOrderId}\n📦 Product: ${chosenProd.name} ×${qty}\n💰 Total Payable: ৳${total} (incl. ৳${delivery} delivery — Cash on Delivery)\n📍 Address: ${addrDisplay}`
                    : `✅ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি সফলভাবে যাচাই ও কনফার্ম (Approved) হয়েছে।\n🧾 অর্ডার আইডি: #${newOrderId}\n📦 পণ্য: ${chosenProd.name} ×${qty}\n💰 মোট বিল: ৳${total} (ডেলিভারি ৳${delivery} সহ, ক্যাশ অন ডেলিভারি)\n📍 ঠিকানা: ${addrDisplay}`;
                } else {
                  replyText = preferEnglish
                    ? `✅ Thank you ${cleanName}! We received your order #${newOrderId} (${chosenProd.name} ×${qty}, Total ৳${total} COD). Our team will review & dispatch shortly!\n📍 Address: ${addrDisplay}`
                    : `✅ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি গ্রহণ করা হয়েছে (ভেরিফিকেশন চলছে)।\n🧾 অর্ডার আইডি: #${newOrderId}\n📦 পণ্য: ${chosenProd.name} ×${qty}\n💰 মোট বিল: ৳${total} (ডেলিভারি ৳${delivery} সহ, ক্যাশ অন ডেলিভারি)\n📍 ঠিকানা: ${addrDisplay}`;
                }
                try {
                  addStaffNotification({
                    type: ver.isHighRisk ? 'fraud_alert' : 'new_order',
                    toUsername: 'all',
                    fromUsername: 'ai-agent',
                    fromName: `Saika AI (${thread.channel.toUpperCase()})`,
                    phone: cleanCoPhone,
                    customerName: cleanName,
                    orderId: newOrderId,
                    message: `${isAutoApproved ? '✅ [Auto-Approved]' : (ver.isHighRisk ? '🔴 [High-Risk Hold]' : '🛍️ [Pending Review]')} [${thread.channel.toUpperCase()}] #${newOrderId} (${chosenProd.name} ×${qty}, ৳${total}) · ${ver.verificationRecord?.reasonBn || ''}`,
                  });
                } catch (_) {}
              }
            }
          }
        }
      } else if (!createdOrder && !approvedOrder && !orderAttemptBlocked && /(?:অর্ডার(?:টি)?\s*(?:সফলভাবে\s*)?(?:কনফার্ম|এপ্রুভ|অ্যাপ্রুভ)\s*(?:হয়েছে|করা\s*হয়েছে|করে\s*দেওয়া\s*হলো|হয়ে\s*গেল)|স্ট্যাটাস\s*(?:একটু\s*পরেই\s*)?(?:কনফার্ম|এপ্রুভ)\s*দেখাবে|আপডেট\s*হতে\s*একটু\s*সময়\s*নিতে\s*পারে|order\s+(?:is\s+|has\s+been\s+)?(?:confirmed|approved))/i.test(replyText)) {
        // Bulletproof Anti-Hallucination Guard: NEVER let AI falsely claim an order is confirmed/approved or updating in Admin Panel!
        if (trackedOrder) {
          replyText = preferEnglish
            ? `Your order #${trackedOrder.id} (Total ৳${trackedOrder.total}) is currently "${trackedOrder.status}". Our team will review and update it shortly.`
            : `আপনার অর্ডার #${trackedOrder.id} (মোট বিল ৳${trackedOrder.total}) বর্তমানে "${trackedStatusBn}" অবস্থায় রয়েছে। আমাদের টিম যাচাই করে শীঘ্রই আপডেট জানাবেন।`;
        } else {
          replyText = preferEnglish
            ? 'To confirm your order, please share your Full Name, valid 11-digit Mobile Number (01...), Full Delivery Address, and Product Name.'
            : 'অর্ডারটি কনফার্ম করার জন্য অনুগ্রহ করে আপনার পূর্ণ নাম, সঠিক ১১ ডিজিটের মোবাইল নম্বর (01...), সম্পূর্ণ ঠিকানা এবং প্রোডাক্টের নাম জানিয়ে দিন!';
        }
      }
    }

    if (!replyText) {
      if (trackedOrder) {
        replyText = preferEnglish
          ? `Your order #${trackedOrder.id} status is "${trackedOrder.status}". Total payable (incl. delivery): ৳${trackedOrder.total}.`
          : `আপনার অর্ডার #${trackedOrder.id}-এর বর্তমান অবস্থা: ${trackedStatusBn}। ডেলিভারিসহ মোট বিল: ৳${trackedOrder.total}।`;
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

    return {
      reply: replyText.slice(0, 1500),
      imageUrl: replyImageUrl,
      imageProdId: replyImageProdId,
      createdOrder,
      approvedOrder,
      photoNotAvailable,
      photoNotAvailableSummary,
      discussedProduct,
    };
  }

  function mergePendingPayload(prev, next) {
    if (!prev) return { ...next };
    const cleanPart = (s) => {
      const t = String(s || '').trim();
      return (!t || MEDIA_PLACEHOLDER_RE.test(t)) ? '' : t;
    };
    const mergedText = [cleanPart(prev.text), cleanPart(next.text)].filter(Boolean).join('\n');
    return {
      text: mergedText,
      imageUrl: next.imageUrl || prev.imageUrl || '',
      audioUrl: next.audioUrl || prev.audioUrl || '',
      businessConnectionId: next.businessConnectionId || prev.businessConnectionId || '',
    };
  }

  async function processIncomingOmnichannelMessage({
    channel,
    externalUserId,
    customerName = '',
    customerHandle = '',
    avatarUrl = '',
    text = '',
    imageUrl = '',
    audioUrl = '',
    externalMsgId = '',
    skipAutoReply = false,
    skipDebounce = false,
    businessConnectionId = '',
  }) {
    if (!externalUserId) return null;
    if (externalMsgId && isDuplicateExternalId(`${channel}:${externalMsgId}`)) return null;

    const cfg = getOmniConfig();
    const store = loadOmniStore();
    const threadId = `${channel}:${externalUserId}`;
    const nowIso = new Date().toISOString();
    let thread = store.threads.find((t) => t.id === threadId);

    // Fetch Meta profile if missing name OR still placeholder ("Messenger User" / "Instagram User")
    let resolvedName = customerName;
    let resolvedHandle = customerHandle;
    let resolvedAvatar = avatarUrl;
    const needsMetaProfile = (channel === 'messenger' || channel === 'instagram') && (
      !resolvedName
      || !thread
      || thread.customerName === 'Messenger User'
      || thread.customerName === 'Instagram User'
    );
    if (needsMetaProfile) {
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
        staffRepliedAt: null,
        lastDiscussedProductId: '',
        lastDiscussedProductName: '',
        sentProductImageIds: [],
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

    // Auto-resume AI after staff inactivity window (default 30 min; set 0 to keep paused forever)
    const resumeMins = Number(cfg.staffTakeoverResumeMinutes ?? 30);
    if (thread.humanTakeover && thread.aiEnabled !== false && resumeMins > 0) {
      const lastStaffMs = new Date(thread.staffRepliedAt || thread.updatedAt || 0).getTime();
      if (!isNaN(lastStaffMs) && (Date.now() - lastStaffMs) >= resumeMins * 60 * 1000) {
        thread.humanTakeover = false;
      }
    }

    const inMsg = {
      id: `omi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      externalMsgId: externalMsgId || '',
      direction: 'in',
      senderType: 'customer',
      senderName: thread.customerName,
      text: String(text || '').trim(),
      imageUrl: String(imageUrl || '').trim(),
      audioUrl: String(audioUrl || '').trim(),
      at: nowIso,
    };
    thread.messages.push(inMsg);
    thread.unreadCount = (Number(thread.unreadCount) || 0) + 1;
    thread.lastMessage = inMsg.text || (inMsg.imageUrl ? '📷 Photo' : (inMsg.audioUrl ? '🎤 Voice message' : 'New message'));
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
        message: `💬 [${chLabel}] ${thread.customerName}: ${(inMsg.text || (inMsg.audioUrl ? 'ভয়েস মেসেজ পাঠিয়েছেন' : 'ছবি পাঠিয়েছেন')).slice(0, 90)}`,
      });
    } catch (_) {}

    // Decide whether Saika AI should auto-reply (with Smart 2.2s Message-Batching Debounce + Non-Overwriting Queue + Stale-Reply Guard!)
    const channelAiOn = cfg[channel]?.aiAutoReply !== false;
    const canAiReply = !skipAutoReply && channelAiOn && thread.aiEnabled !== false && !thread.humanTakeover;

    const executeThreadAiLoop = async (initialPayload) => {
      const runAiTurn = async (turnText, turnImg, turnAudio, turnBizId) => {
        if (channel === 'telegram') {
          sendTelegramTyping(thread.externalUserId, cfg, turnBizId);
        } else if (channel === 'messenger' || channel === 'instagram') {
          sendMetaTyping(thread.externalUserId, channel, cfg);
        }
        const curStore = loadOmniStore();
        const curThread = curStore.threads.find((t) => t.id === threadId) || thread;
        const aiResult = await generateSaikaOmnichannelReply(
          curThread,
          turnText || '',
          cfg,
          turnImg,
          turnAudio
        );
        // STALE REPLY GUARD: If customer sent a newer message (e.g. phone number or photo caption) while AI was thinking,
        // and this turn did NOT create/approve an order, skip sending the outdated reply and immediately merge with the newer message!
        if (pendingOmniThreads.has(threadId) && !aiResult?.createdOrder && !aiResult?.approvedOrder) {
          const queued = pendingOmniThreads.get(threadId);
          pendingOmniThreads.set(threadId, mergePendingPayload({ text: turnText, imageUrl: turnImg, audioUrl: turnAudio, businessConnectionId: turnBizId }, queued));
          return null;
        }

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
          if (aiResult?.photoNotAvailable) {
            freshThread.lastDiscussedProductId = '';
            freshThread.lastDiscussedProductName = '';
            freshThread.lastPhotoUnavailableAt = aiAt;
            freshThread.lastPhotoUnavailableSummary = String(aiResult.photoNotAvailableSummary || '').slice(0, 140);
          } else if (aiResult?.discussedProduct?.id) {
            freshThread.lastDiscussedProductId = String(aiResult.discussedProduct.id);
            freshThread.lastDiscussedProductName = String(aiResult.discussedProduct.name || '');
            freshThread.lastPhotoUnavailableAt = '';
            freshThread.lastPhotoUnavailableSummary = '';
          }
          if (aiResult?.imageProdId) {
            const prevImgs = Array.isArray(freshThread.sentProductImageIds) ? freshThread.sentProductImageIds : [];
            if (!prevImgs.includes(aiResult.imageProdId)) {
              freshThread.sentProductImageIds = [...prevImgs.slice(-19), aiResult.imageProdId];
            }
          }
          freshThread.lastMessage = replyText || '📷 Photo';
          freshThread.lastMessageAt = aiAt;
          freshThread.lastDirection = 'out';
          freshThread.updatedAt = aiAt;
          saveOmniStore(freshStore);
        }
        return savedObj;
      };

      inFlightOmniThreads.add(threadId);
      let lastSaved = null;
      try {
        lastSaved = await runAiTurn(initialPayload.text, initialPayload.imageUrl, initialPayload.audioUrl, initialPayload.businessConnectionId);
        let guardLoops = 0;
        while (pendingOmniThreads.has(threadId) && guardLoops < 5) {
          guardLoops++;
          const nextItem = pendingOmniThreads.get(threadId);
          pendingOmniThreads.delete(threadId);
          const checkStore = loadOmniStore();
          const checkThread = checkStore.threads.find((t) => t.id === threadId);
          if (!checkThread || checkThread.humanTakeover || checkThread.aiEnabled === false) break;
          lastSaved = await runAiTurn(nextItem.text, nextItem.imageUrl, nextItem.audioUrl, nextItem.businessConnectionId);
        }
      } finally {
        inFlightOmniThreads.delete(threadId);
      }
      return lastSaved;
    };

    let aiReplyObj = null;
    if (canAiReply) {
      const incomingPayload = {
        text: inMsg.text,
        imageUrl: inMsg.imageUrl,
        audioUrl: inMsg.audioUrl,
        businessConnectionId: thread.businessConnectionId || businessConnectionId || '',
      };

      if (inFlightOmniThreads.has(threadId)) {
        // Non-overwriting merge queue while AI turn is in flight!
        pendingOmniThreads.set(threadId, mergePendingPayload(pendingOmniThreads.get(threadId), incomingPayload));
        return { threadId, inMsg, aiReply: null, aiTriggered: true, queued: true };
      }

      if (!skipDebounce && !String(externalUserId).startsWith('sim_')) {
        // Show typing indicator immediately while waiting 2.2s to batch rapid split bubbles (photo + question, or name + address + phone)!
        if (channel === 'telegram') {
          sendTelegramTyping(thread.externalUserId, cfg, incomingPayload.businessConnectionId);
        } else if (channel === 'messenger' || channel === 'instagram') {
          sendMetaTyping(thread.externalUserId, channel, cfg);
        }
        const existingBuf = debounceOmniBuffers.get(threadId);
        const mergedPayload = mergePendingPayload(existingBuf?.payload, incomingPayload);
        const firstQueuedAt = existingBuf?.firstQueuedAt || Date.now();
        if (existingBuf?.timer) clearTimeout(existingBuf.timer);
        const elapsed = Date.now() - firstQueuedAt;
        // Wait 2200ms after the latest bubble, capped at 4500ms total wait from the first bubble
        const waitMs = Math.max(250, Math.min(2200, 4500 - elapsed));
        const timer = setTimeout(() => {
          const ready = debounceOmniBuffers.get(threadId);
          debounceOmniBuffers.delete(threadId);
          if (!ready?.payload) return;
          if (inFlightOmniThreads.has(threadId)) {
            pendingOmniThreads.set(threadId, mergePendingPayload(pendingOmniThreads.get(threadId), ready.payload));
            return;
          }
          executeThreadAiLoop(ready.payload).catch((err) => console.error('[Omnichannel Debounce AI Error]:', err?.message || err));
        }, waitMs);
        debounceOmniBuffers.set(threadId, { payload: mergedPayload, firstQueuedAt, timer });
        return { threadId, inMsg, aiReply: null, aiTriggered: true, batched: true };
      }

      aiReplyObj = await executeThreadAiLoop(incomingPayload);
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
          if (!msg) continue;

          // Sync human staff replies sent directly from Facebook Page App / Meta Business Suite (is_echo) + auto-pause AI!
          if (msg.is_echo) {
            const recipientId = String(ev?.recipient?.id || '').trim();
            if (!recipientId || recipientId === cfg.messenger.pageId || recipientId === cfg.instagram.igAccountId) continue;
            if (msg.mid && recentBotSentMetaIds.has(String(msg.mid))) continue;
            const echoText = String(msg.text || '').trim();
            if (!echoText) continue;
            const store = loadOmniStore();
            const echoThreadId = `${channel}:${recipientId}`;
            const th = store.threads.find((t) => t.id === echoThreadId);
            if (th) {
              const nowIso = new Date().toISOString();
              th.messages.push({
                id: `ome_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                externalMsgId: msg.mid || '',
                direction: 'out',
                senderType: 'staff',
                senderName: 'Page Inbox Staff',
                text: echoText,
                delivered: true,
                at: nowIso,
              });
              th.lastMessage = echoText;
              th.lastMessageAt = nowIso;
              th.lastDirection = 'out';
              th.updatedAt = nowIso;
              th.staffRepliedAt = nowIso;
              if (cfg.autoPauseAiOnStaffReply) th.humanTakeover = true;
              saveOmniStore(store);
            }
            continue;
          }

          let text = String(msg.text || '').trim();
          const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
          const isSticker = Boolean(msg.sticker_id || atts.some((a) => a.payload?.sticker_id));
          const imgAtt = !isSticker ? atts.find((a) => a.type === 'image' && a.payload?.url) : null;
          const audioAtt = atts.find((a) => a.type === 'audio' && a.payload?.url);
          if (!text && isSticker) {
            text = '👍';
          } else if (!text && !imgAtt && audioAtt) {
            text = '🎤 Voice message';
          } else if (!text && !imgAtt && atts.length > 0) {
            const firstType = String(atts[0]?.type || 'media');
            text = firstType === 'video' ? '🎥 Video attachment' : `📎 ${firstType} attachment`;
          }
          if (!text && !imgAtt && !audioAtt) continue;

          const out = await processIncomingOmnichannelMessage({
            channel,
            externalUserId: senderId,
            text,
            imageUrl: imgAtt?.payload?.url || '',
            audioUrl: audioAtt?.payload?.url || '',
            externalMsgId: msg.mid || '',
            skipDebounce: Boolean(isLocalTest || req.headers['x-sync-webhook']),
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
    const photoArr = Array.isArray(msg.photo) ? msg.photo : [];
    const docMime = String(msg.document?.mime_type || '').toLowerCase();
    const docImageFileId = docMime.startsWith('image/') ? String(msg.document?.file_id || '') : '';
    const docAudioFileId = docMime.startsWith('audio/') ? String(msg.document?.file_id || '') : '';
    const bestPhotoFileId = (photoArr.length > 0 ? photoArr[photoArr.length - 1]?.file_id : '') || docImageFileId;
    const voiceFileId = msg.voice?.file_id || msg.audio?.file_id || docAudioFileId || '';
    const isTgSticker = Boolean(msg.sticker);
    if (!text) {
      text = isTgSticker ? '👍' : voiceFileId ? '🎤 Voice message' : bestPhotoFileId ? '📷 ছবি পাঠানো হয়েছে' : '📷 Media message';
    }

    console.log(`[Telegram Webhook] Incoming from ${customerName} (${chatId}): "${text.slice(0, 80)}"${bestPhotoFileId ? ' [PHOTO]' : ''}${voiceFileId ? ' [VOICE]' : ''}`);

    const run = async () => {
      const [tgImageUrl, tgAudioUrl] = await Promise.all([
        bestPhotoFileId ? resolveTelegramFileUrl(bestPhotoFileId, cfg.telegram.botToken) : Promise.resolve(''),
        voiceFileId ? resolveTelegramFileUrl(voiceFileId, cfg.telegram.botToken) : Promise.resolve(''),
      ]);
      return processIncomingOmnichannelMessage({
        channel: 'telegram',
        externalUserId: chatId,
        customerName,
        customerHandle,
        text,
        imageUrl: tgImageUrl,
        audioUrl: tgAudioUrl,
        externalMsgId: String(update.update_id || msg.message_id || ''),
        businessConnectionId,
        skipDebounce: Boolean(isLocalTest || req.headers['x-sync-webhook'] || chatId.startsWith('sim_')),
      });
    };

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
            // Auto-subscribe Page webhooks (messages + messaging_postbacks) cleanly!
            let subscribedOk = false;
            if (inferredPageId) {
              try {
                const subR = await fetch(
                  `https://graph.facebook.com/v21.0/${encodeURIComponent(inferredPageId)}/subscribed_apps?subscribed_fields=messages,messaging_postbacks&access_token=${encodeURIComponent(pageToken)}`,
                  { method: 'POST' }
                );
                const subD = await subR.json().catch(() => ({}));
                subscribedOk = Boolean(subR.ok && subD.success);
              } catch (_) {}
            }
            report.messenger = { ok: true, pageId: inferredPageId, pageName: inferredName, messagingVerified: true, subscribedOk };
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
            humanTakeover: Boolean(wt.humanTakeover || (typeof isWaAiPausedForChat === 'function' && isWaAiPausedForChat(wt.remoteJid || '', phone))),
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
        const waJid = String(req.query.remoteJid || '');
        const rawMsgs = getWaMessages ? getWaMessages(extId, waJid) : [];
        const messages = rawMsgs.map((m, idx) => ({
          id: m.id || `wa_${idx}`,
          direction: m.fromMe || m.direction === 'out' || m.type === 'outbound' ? 'out' : 'in',
          senderType: m.fromMe || m.direction === 'out' ? (m.event?.includes('ai') || m.event?.includes('bot') ? 'ai' : 'staff') : 'customer',
          senderName: m.fromMe || m.direction === 'out' ? (m.event?.includes('ai') ? 'Saika AI' : 'Staff') : (m.pushName || extId),
          text: m.text || m.body || m.message || '',
          imageUrl: m.mediaUrl || m.imageUrl || '',
          at: m.at || m.timestamp || m.createdAt || new Date().toISOString(),
        }));
        const waPaused = Boolean(typeof isWaAiPausedForChat === 'function' && isWaAiPausedForChat(waJid, extId));
        const ordInfo = enrichCustomerOrders(extId);
        return res.json({
          thread: {
            id: threadId,
            channel: 'whatsapp',
            externalUserId: extId,
            remoteJid: waJid,
            customerName: extId,
            customerPhone: extId,
            aiEnabled: getOmniConfig().whatsapp.aiAutoReply !== false && !waPaused,
            humanTakeover: waPaused,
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
        if (cfg.autoPauseAiOnStaffReply && typeof pauseWaAiForChat === 'function') {
          try { pauseWaAiForChat(remoteJid || '', extId, 'omnichannel_staff_reply'); } catch (_) {}
        }
        return res.json({
          ok: true,
          humanTakeover: Boolean(cfg.autoPauseAiOnStaffReply),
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
        if (cfg.autoPauseAiOnStaffReply) {
          ws.humanTakeover = true;
          ws.staffRepliedAt = nowMs;
        }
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
      if (cfg.autoPauseAiOnStaffReply) {
        thread.humanTakeover = true;
        thread.staffRepliedAt = nowIso;
      }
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
        const waJid = String(b.remoteJid || '').trim();
        const shouldPause = typeof b.humanTakeover === 'boolean' ? b.humanTakeover : (typeof b.aiEnabled === 'boolean' ? !b.aiEnabled : null);
        if (shouldPause === true && typeof pauseWaAiForChat === 'function') {
          pauseWaAiForChat(waJid, extId, 'omnichannel_manual_pause');
        } else if (shouldPause === false && typeof resumeWaAiForChat === 'function') {
          resumeWaAiForChat(waJid, extId);
        }
        return res.json({ ok: true, humanTakeover: Boolean(shouldPause), aiEnabled: !shouldPause });
      }

      const store = loadOmniStore();
      const thread = store.threads.find((t) => t.id === threadId);
      if (!thread) return res.status(404).json({ error: 'Thread not found' });
      if (typeof b.humanTakeover === 'boolean') {
        thread.humanTakeover = b.humanTakeover;
        if (b.humanTakeover) thread.staffRepliedAt = new Date().toISOString();
      }
      if (typeof b.aiEnabled === 'boolean') {
        thread.aiEnabled = b.aiEnabled;
        if (b.aiEnabled) {
          thread.humanTakeover = false;
          thread.staffRepliedAt = null;
        }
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
