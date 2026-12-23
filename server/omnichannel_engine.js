import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { catalogSources, recordQualityReply } from './saika_quality.js';
import { metaAdContext, recentAdContext, conversationReply, adProductMatch } from './conversation_context.js';
import { dirname, join } from 'path';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { normalizeBDAddress, verifyChatOrderWithFraudAndGeo, getAutoApproveConfig } from './saika_order_verifier.js';
import { createCommentAutomationEngine } from './comment_automation_engine.js';
import {
  recordCustomerIdentity,
  resolveCustomerIdentityIntelligence,
  setCustomerIdentityFlag,
} from './customer_identity_shield.js';
import { extractLiveLandingProducts, resolvePreferredProductUrl, isOrderItemsFreeDelivery, sanitizeAiSalesReply } from './landing_product_extractor.js';
import { getProductCostsMap, getProfitSettings } from './ads_profit_engine.js';
import {
  detectOrderLaterIntent,
  scheduleOrderReminder,
  cancelPendingRemindersForUser,
  loadOrderReminders,
  deleteOrderReminder,
  startOrderReminderScheduler,
} from './order_reminder_engine.js';

function computeSafeNegotiationDiscount(prod, pSettings, costMap) {
  const price = Number(prod?.salePrice || prod?.price || 0);
  if (price < 350) return 0;
  const saved = costMap?.[String(prod?.id || '')] || {};
  const buyingCost = Number(saved.buyingCost ?? prod?.costPrice ?? prod?.buyingCost ?? 0) || 0;
  const packaging = Number(pSettings?.packagingCostPerOrder ?? 30);
  if (buyingCost > 0) {
    // Keep at least ৳180 net profit cushion per unit after buying cost & packaging
    const headroom = Math.max(0, price - buyingCost - packaging - 180);
    return Math.min(100, Math.floor(headroom / 10) * 10);
  }
  // Safe conservative cap when buyingCost isn't entered yet (~6%, max ৳50)
  return Math.min(50, Math.floor((price * 0.06) / 10) * 10);
}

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
    generateAutoVoice,
  } = deps;

  const profileCache = new Map();
  const pendingMetaAds = new Map();
  const seenExternalMsgIds = new Map(); // dedupe webhook retries
  const recentBotSentMetaIds = new Map(); // avoid treating our own bot messages as staff is_echo
  const sentOrderLifecycleKeys = new Map(); // idempotent dedupe for cross-platform order status notifications
  let marketingHooks = null;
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

  const commentEngine = createCommentAutomationEngine({
    getPersistentDataDirectory,
    getIntegrations,
    saveIntegrations,
    getSettings,
    getCatalog,
    getLandings,
    resolveStoreBrand,
    resolveOmniGeminiKey: () => resolveOmniGeminiKey(),
    getOmniConfig: () => getOmniConfig(),
    addStaffNotification,
    cleanBDPhone,
  });

  function resolveOmniGeminiKeys() {
    const keys = [];
    const push = (k) => {
      const s = String(k || '').trim();
      if (s && s.length > 10 && !keys.includes(s)) keys.push(s);
    };
    if (typeof getStorefrontChatGeminiKey === 'function') push(getStorefrontChatGeminiKey());
    if (typeof getCallCenterGeminiApiKey === 'function') push(getCallCenterGeminiApiKey());
    const ig = getIntegrations ? (getIntegrations() || {}) : {};
    push(ig?.saikaConfig?.geminiApiKey);
    if (Array.isArray(ig?.saikaConfig?.geminiApiKeys)) {
      for (const k of ig.saikaConfig.geminiApiKeys) push(k);
    }
    push(process.env.GEMINI_API_KEY);
    return keys;
  }

  function resolveOmniGeminiKey() {
    return resolveOmniGeminiKeys()[0] || '';
  }

  const ADULT_INTIMATE_PRODUCT_RE = /(?:কনডম|কন্ডোম|condom|love\s*lock|লাভ\s*লক|পেনিস|penis|sex|intimate|delay\s*spray|timing\s*spray|timing\s*gel|ম্যাজিক\s*কনডম|লিঙ্গ|সিলিকন\s*কনডম|ড্রাগন\s*কনডম)/i;
  const EXPLICIT_ADULT_QUERY_RE = /(?:কনডম|কন্ডোম|condom|love\s*lock|লাভ\s*লক|পেনিস|penis|লিঙ্গ|ইঞ্চি|inch|সাইজ|size|delay|timing|টাইমিং|সিলিকন|ড্রাগন|ম্যাজিক|sex|intimate|যৌন|সহবাস)/i;

  function rankActiveProductsForQuery(allProducts, queryText, { hasMedia = false } = {}) {
    const q = String(queryText || '').toLowerCase();
    const tokens = q.split(/[\s,।?!.:;()\-_/]+/).filter((w) => w.length >= 2);
    const wantsAdult = hasMedia || EXPLICIT_ADULT_QUERY_RE.test(q);
    const scored = allProducts.map((p, idx) => {
      const hay = `${p.name || ''} ${p.category || ''} ${p.slug || ''} ${p.brand || ''} ${p.shortDescription || ''} ${p.searchText || ''}`.toLowerCase();
      let score = 0;
      for (const tk of tokens) {
        if (hay.includes(tk)) score += tk.length >= 4 ? 3 : 1;
      }
      // Demote intimate/adult items ONLY on text-only general browsing queries (NEVER when photo/voice attached or store only sells them!)
      if (!wantsAdult && ADULT_INTIMATE_PRODUCT_RE.test(hay)) {
        score -= 20;
      }
      return { p, score, idx };
    });
    scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
    return scored.map((x) => x.p);
  }

  function sanitizeOmniReplyText(text) {
    return String(text || '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/(?:আরোহী\s+)?ভাই\s*\/\s*বোন[,]?\s*/g, '')
      .trim();
  }

  const MEDIA_PLACEHOLDER_RE = /^(?:customer\s+sent\s+a\s+photo|📷\s*(?:photo|ছবি\s*পাঠানো\s*হয়েছে|ছবি\s*পাঠিয়েছেন|media\s*message)|🎤\s*(?:voice\s*message|ভয়েস\s*মেসেজ\s*পাঠিয়েছেন)|🎥\s*video\s*attachment|📎\s*\S+\s*attachment|👍|new\s+message)$/i;
  const EXPLICIT_ENGLISH_REQ_RE = /\b(?:talk|speak|reply|chat|write)\s*(?:to|in)?\s*english\b|\benglish\s*please\b|\bin\s+english\b/i;
  const EXPLICIT_BANGLA_REQ_RE = /(?:বাংলায়|বাংলাতে|bangla(?:y|te)?\s*(?:bolo|bolun|kotha|reply|talk))/i;
  const BANGLISH_WORDS_RE = /\b(koto|dam|daam|kemon|lagbe|order\s*korbo|kivabe|baire|tk|taka|valo|bhalo|ache|ase|din|chai|bhai|apu|vai|korbo|hobe|parbo|ki|keno|kothay|kobe|nibo|diben|pathan|dekhan|koto\s*taka|assalamu|salam|amar|ami|apni|tumi|dhaka|narayanganj|chittagong|sylhet|rajshahi|khulna|barisal|rangpur|mymensingh|comilla|gazipur|savar|uttara|mirpur|dhanmondi|banani|gulshan|na|ji|ji\s*vai|accha|acha|thik|thk|hoy|hoye|dekhbo|pathao)\b/i;

  function isEnglishTextStrict(text) {
    const t = String(text || '').trim();
    if (!t || MEDIA_PLACEHOLDER_RE.test(t)) return false;
    if (/[\u0980-\u09FF]/.test(t)) return false;
    if (EXPLICIT_BANGLA_REQ_RE.test(t)) return false;
    if (EXPLICIT_ENGLISH_REQ_RE.test(t)) return true;
    if (BANGLISH_WORDS_RE.test(t)) return false;
    return /^[A-Za-z0-9\s.,?!'"@#$%&*()_+\-:/\\]+$/.test(t) && t.split(/\s+/).filter(Boolean).length >= 3;
  }

  function detectCustomerEnglish(userText, thread = null) {
    const t = String(userText || '').trim();
    if (EXPLICIT_BANGLA_REQ_RE.test(t) || /[\u0980-\u09FF]/.test(t)) return false;
    if (EXPLICIT_ENGLISH_REQ_RE.test(t)) return true;

    const recentIn = (thread?.messages || [])
      .filter((m) => m && m.direction === 'in' && String(m.text || '').trim() && !MEDIA_PLACEHOLDER_RE.test(String(m.text || '').trim()))
      .slice(-6);

    // If customer explicitly requested English recently (and hasn't switched back to Bangla), keep English sticky!
    let stickyEnglish = false;
    for (const m of recentIn) {
      const mt = String(m.text || '').trim();
      if (EXPLICIT_BANGLA_REQ_RE.test(mt) || /[\u0980-\u09FF]/.test(mt)) stickyEnglish = false;
      else if (EXPLICIT_ENGLISH_REQ_RE.test(mt) || isEnglishTextStrict(mt)) stickyEnglish = true;
    }

    if (t && !MEDIA_PLACEHOLDER_RE.test(t)) {
      if (BANGLISH_WORDS_RE.test(t)) return false;
      if (isEnglishTextStrict(t)) return true;
      // Short 1-2 word pure ASCII message (e.g. "Price?", "Yes", "Girlfriend", "Thanks") inherits recent English mode!
      if (/^[A-Za-z0-9\s.,?!'"@#$%&*()_+\-:/\\]+$/.test(t)) return stickyEnglish;
      return false;
    }
    return stickyEnglish;
  }

  async function callGeminiFastJson({ apiKey, apiKeys = [], systemPrompt, contents, maxOutputTokens = 850, timeoutMs = 25000, hasMedia = false }) {
    const keyPool = (Array.isArray(apiKeys) && apiKeys.length > 0 ? apiKeys : [apiKey]).filter(Boolean);
    const firstTimeout = hasMedia ? Math.max(timeoutMs, 30000) : Math.max(timeoutMs, 25000);
    const attempts = [
      { model: 'gemini-3.5-flash', tMs: firstTimeout, delayMs: 0 },
      { model: 'gemini-3.8-flash', tMs: firstTimeout, delayMs: 150 },
      { model: 'gemini-3.5-flash-lite', tMs: 22000, delayMs: 0 },
    ];
    for (const att of attempts) {
      const model = att.model;
      if (att.delayMs > 0) await new Promise((r) => setTimeout(r, att.delayMs));
      for (const activeKey of keyPool.slice(0, 3)) {
        let shouldRotateKey = false;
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
            const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(activeKey)}`, {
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
              if (resp.status === 400 && useMinimalThinking) continue;
              if (resp.status === 429 || resp.status === 401 || resp.status === 403 || resp.status === 503) {
                shouldRotateKey = true;
              }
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
        if (!shouldRotateKey) break;
      }
    }
    return { ok: false, model: '', rawText: '' };
  }

  function safeParseReplyJson(rawText) {
    const cleaned = String(rawText || '').replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const emptyOut = {
      reply: '',
      transcript: '',
      sendProductImageIds: [],
      photoProductNotAvailable: false,
      approvePendingOrderId: '',
      updateExistingOrder: null,
      createOrder: null,
    };
    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === 'object') {
        const rawImgIds = [];
        if (Array.isArray(parsed.sendProductImageIds)) {
          for (const x of parsed.sendProductImageIds) {
            const s = String(x || '').trim();
            if (s && !rawImgIds.includes(s)) rawImgIds.push(s);
          }
        }
        const singleImg = String(parsed.sendProductImageId || '').trim();
        if (singleImg && !rawImgIds.includes(singleImg)) rawImgIds.push(singleImg);
        return {
          reply: String(parsed.reply || parsed.replyText || '').trim(),
          transcript: String(parsed.transcript || '').trim(),
          sendProductImageIds: rawImgIds.slice(0, 3),
          photoProductNotAvailable: Boolean(parsed.photoProductNotAvailable),
          approvePendingOrderId: String(parsed.approvePendingOrderId || '').trim(),
          updateExistingOrder: parsed.updateExistingOrder && typeof parsed.updateExistingOrder === 'object' ? parsed.updateExistingOrder : null,
          createOrder: parsed.createOrder && typeof parsed.createOrder === 'object' ? parsed.createOrder : null,
        };
      }
    } catch (_) {
      // Safe extractor (supports BOTH complete and truncated JSON strings) — NEVER leak raw JSON to customer!
      const replyMatch = cleaned.match(/"reply(?:Text)?"\s*:\s*"((?:[^"\\]|\\.)*)"/)
        || cleaned.match(/"reply(?:Text)?"\s*:\s*"((?:[^"\\]|\\.)*)$/);
      if (replyMatch && replyMatch[1]) {
        let extracted = '';
        try {
          extracted = JSON.parse(`"${replyMatch[1].replace(/\\$/, '')}"`);
        } catch {
          extracted = replyMatch[1].replace(/\\$/, '').replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
        }
        return { ...emptyOut, reply: extracted.trim() };
      }
      if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) {
        return { ...emptyOut, reply: cleaned };
      }
    }
    return emptyOut;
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
      tiktok: {
        enabled: Boolean(raw.tiktok?.enabled),
        businessId: String(raw.tiktok?.businessId || '').trim(),
        username: String(raw.tiktok?.username || '').trim(),
        accessToken: String(raw.tiktok?.accessToken || '').trim(),
        appSecret: String(raw.tiktok?.appSecret || '').trim(),
        aiAutoReply: raw.tiktok?.aiAutoReply !== false,
        lastHealthCheckAt: raw.tiktok?.lastHealthCheckAt || null,
        lastHealthOk: raw.tiktok?.lastHealthOk ?? null,
        lastHealthError: raw.tiktok?.lastHealthError || '',
      },
      imo: {
        enabled: raw.imo?.enabled !== false,
        bridgeSecret: String(raw.imo?.bridgeSecret || '').trim(),
        aiAutoReply: raw.imo?.aiAutoReply !== false,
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
      tiktok: { ...cur.tiktok, ...(patch.tiktok || {}) },
      imo: { ...cur.imo, ...(patch.imo || {}) },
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

  async function sendChannelOutbound({ channel, externalUserId, text, imageUrl = '', imageUrls = [], audioUrl = '', audioFilePath = '', preferVoiceOnly = false, cfg, businessConnectionId = '', metaTag = '' }) {
    const cleanText = String(text || '').trim();
    const cleanAudioUrl = String(audioUrl || '').trim();
    const cleanImgs = [];
    for (const u of [...(Array.isArray(imageUrls) ? imageUrls : []), imageUrl]) {
      const s = String(u || '').trim();
      if (s && !cleanImgs.includes(s)) cleanImgs.push(s);
    }
    const finalImgs = cleanImgs.slice(0, 3);
    if (!cleanText && finalImgs.length === 0 && !cleanAudioUrl) return { ok: false, error: 'Empty message' };

    // Simulated test threads always succeed cleanly locally
    if (String(externalUserId || '').startsWith('sim_')) {
      return { ok: true, simulated: true, externalMsgId: `sim_out_${Date.now()}` };
    }

    if (channel === 'telegram') {
      const token = cfg.telegram.botToken;
      if (!token) return { ok: false, error: 'Telegram Bot Token সেট করা নেই' };
      try {
        const bizExtra = businessConnectionId ? { business_connection_id: businessConnectionId } : {};
        if (finalImgs.length > 0) {
          let firstMsgId = '';
          let firstOk = false;
          const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: externalUserId, photo: finalImgs[0], caption: cleanText.slice(0, 1000), ...bizExtra }),
          });
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.ok) {
            firstOk = true;
            firstMsgId = String(j.result?.message_id || '');
          } else if (cleanText) {
            // If Telegram rejects a webp/remote URL on sendPhoto, fall back gracefully to sendMessage with photo link so reply is NEVER lost!
            const fallbackTxt = `${cleanText}\n\n🖼️ ${finalImgs[0]}`.slice(0, 4000);
            const rFb = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: externalUserId, text: fallbackTxt, ...bizExtra }),
            });
            const jFb = await rFb.json().catch(() => ({}));
            if (rFb.ok && jFb.ok) {
              firstOk = true;
              firstMsgId = String(jFb.result?.message_id || '');
            }
          }
          // Send any additional combo product photos cleanly right after the first!
          for (const extraImg of finalImgs.slice(1)) {
            try {
              const rEx = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: externalUserId, photo: extraImg, ...bizExtra }),
              });
              const jEx = await rEx.json().catch(() => ({}));
              if (rEx.ok && jEx.ok && jEx.result?.message_id) {
                firstOk = true;
                firstMsgId = String(jEx.result.message_id);
              }
            } catch (_) {}
          }
          if (firstOk) return { ok: true, externalMsgId: firstMsgId };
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
        // Send text FIRST for instant perceived delivery (supports Meta official POST_PURCHASE_UPDATE tag after 24h!)
        if (cleanText && !preferVoiceOnly) {
          const metaPayload = {
            recipient: { id: externalUserId },
            messaging_type: metaTag ? 'MESSAGE_TAG' : 'RESPONSE',
            ...(metaTag ? { tag: metaTag } : {}),
            message: { text: cleanText.slice(0, 1950) },
          };
          const rTxt = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(metaPayload),
          });
          const jTxt = await rTxt.json().catch(() => ({}));
          if (!rTxt.ok) return { ok: false, error: jTxt?.error?.message || `Meta HTTP ${rTxt.status}` };
          lastMsgId = jTxt.message_id || lastMsgId;
          markBotSentMetaMid(jTxt.message_id);
        }
        // Send up to 3 product photos in sequence (for combo / multi-product photo requests!)
        for (const imgU of finalImgs) {
          try {
            const rImg = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { id: externalUserId },
                messaging_type: 'RESPONSE',
                message: { attachment: { type: 'image', payload: { url: imgU, is_reusable: false } } },
              }),
            });
            const jImg = await rImg.json().catch(() => ({}));
            if (rImg.ok && jImg.message_id) {
              lastMsgId = jImg.message_id;
              markBotSentMetaMid(jImg.message_id);
            } else if (!cleanText && finalImgs.length === 1) {
              return { ok: false, error: jImg?.error?.message || `Meta HTTP ${rImg.status}` };
            }
          } catch (imgErr) {
            if (!cleanText && finalImgs.length === 1) return { ok: false, error: imgErr?.message || 'Meta image send error' };
          }
        }
        // Send Saika AI / Staff voice message attachment if available (public HTTPS MP3 URL)
        let audioOk = false;
        let audioError = '';
        if (cleanAudioUrl && /^https:\/\//i.test(cleanAudioUrl)) {
          try {
            const rAud = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { id: externalUserId },
                messaging_type: 'RESPONSE',
                message: { attachment: { type: 'audio', payload: { url: cleanAudioUrl, is_reusable: false } } },
              }),
            });
            const jAud = await rAud.json().catch(() => ({}));
            if (rAud.ok && jAud.message_id) {
              lastMsgId = jAud.message_id;
              markBotSentMetaMid(jAud.message_id);
              audioOk = true;
            } else if (!cleanText && finalImgs.length === 0) {
              audioError = jAud?.error?.message || `Meta audio HTTP ${rAud.status}`;
            } else {
              audioError = jAud?.error?.message || `Meta audio HTTP ${rAud.status}`;
            }
          } catch (audErr) {
            audioError = audErr?.message || 'Meta audio send error';
          }
        }
        // Messenger may reject a public URL attachment; upload the generated local MP3 and send its reusable attachment id.
        if (!audioOk && channel === 'messenger' && audioFilePath) {
          try {
            const fs = await import('node:fs');
            const bytes = fs.readFileSync(audioFilePath);
            const form = new FormData();
            form.append('message', JSON.stringify({ attachment: { type: 'audio', payload: { is_reusable: true } } }));
            form.append('filedata', new Blob([bytes], { type: 'audio/mpeg' }), 'reply.mp3');
            const uploadUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(targetNode)}/message_attachments?access_token=${encodeURIComponent(token)}`;
            const uploadRes = await fetch(uploadUrl, { method: 'POST', body: form });
            const uploadJson = await uploadRes.json().catch(() => ({}));
            if (!uploadRes.ok || !uploadJson.attachment_id) throw new Error(uploadJson?.error?.message || `Meta attachment upload HTTP ${uploadRes.status}`);
            const sendRes = await fetch(endpoint, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ recipient: { id: externalUserId }, messaging_type: 'RESPONSE', message: { attachment: { type: 'audio', payload: { attachment_id: uploadJson.attachment_id } } } }),
            });
            const sendJson = await sendRes.json().catch(() => ({}));
            if (!sendRes.ok || !sendJson.message_id) throw new Error(sendJson?.error?.message || `Meta audio send HTTP ${sendRes.status}`);
            lastMsgId = sendJson.message_id;
            markBotSentMetaMid(sendJson.message_id);
            audioOk = true;
            audioError = '';
          } catch (uploadErr) {
            audioError = uploadErr?.message || 'Meta audio upload/send error';
          }
        }
        // Send one format for simple conversational turns. If Meta rejects the voice,
        // fall back to text so the customer still receives a reply.
        if (!audioOk && preferVoiceOnly && cleanText) {
          try {
            const fallbackRes = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { id: externalUserId },
                messaging_type: metaTag ? 'MESSAGE_TAG' : 'RESPONSE',
                ...(metaTag ? { tag: metaTag } : {}),
                message: { text: cleanText.slice(0, 1950) },
              }),
            });
            const fallbackJson = await fallbackRes.json().catch(() => ({}));
            if (fallbackRes.ok && fallbackJson.message_id) {
              lastMsgId = fallbackJson.message_id;
              markBotSentMetaMid(fallbackJson.message_id);
            } else if (!lastMsgId) {
              return { ok: false, error: fallbackJson?.error?.message || `Meta text fallback HTTP ${fallbackRes.status}`, audioOk, audioError };
            }
          } catch (fallbackErr) {
            if (!lastMsgId) return { ok: false, error: fallbackErr?.message || 'Meta text fallback failed', audioOk, audioError };
          }
        }
        return { ok: true, externalMsgId: lastMsgId, audioOk, audioError };
      } catch (e) {
        return { ok: false, error: e?.message || 'Meta Graph API error' };
      }
    }

    if (channel === 'imo') {
      return {
        ok: false,
        bridged: true,
        error: 'imo-র অফিশিয়াল API নেই (শুধু অটো-রিপ্লাই কাজ করে) — ম্যানুয়াল মেসেজ ফোনের imo অ্যাপ থেকে পাঠান।',
      };
    }

    if (channel === 'tiktok') {
      const tkCfg = cfg.tiktok || {};
      if (!tkCfg.accessToken || !tkCfg.businessId) {
        return { ok: false, error: 'TikTok Business ID বা Access Token সেট করা নেই (Omnichannel Settings → TikTok)' };
      }
      try {
        const endpoint = 'https://business-api.tiktok.com/open_api/v1.3/business/message/send/';
        let lastMsgId = '';
        const imgLines = finalImgs.length > 0 ? `\n\n📸 প্রোডাক্ট ছবি: ${finalImgs[0]}` : '';
        const textToSend = (cleanText ? `${cleanText}${finalImgs.length > 0 ? imgLines : ''}` : (finalImgs[0] || '')).slice(0, 1950);
        if (textToSend) {
          const payload = {
            business_id: tkCfg.businessId,
            recipient_type: 'CONVERSATION',
            recipient: externalUserId,
            message_type: 'TEXT',
            text: { body: textToSend },
          };
          const rTxt = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Access-Token': tkCfg.accessToken,
            },
            body: JSON.stringify(payload),
          });
          const jTxt = await rTxt.json().catch(() => ({}));
          if (!rTxt.ok || (typeof jTxt.code === 'number' && jTxt.code !== 0)) {
            return { ok: false, error: jTxt?.message || `TikTok API HTTP ${rTxt.status}` };
          }
          lastMsgId = String(jTxt?.data?.message_id || jTxt?.data?.msg_id || '');
        }
        return { ok: true, externalMsgId: lastMsgId };
      } catch (e) {
        return { ok: false, error: e?.message || 'TikTok Business Messaging API error' };
      }
    }

    return { ok: false, error: `Unsupported channel: ${channel}` };
  }

  /**
   * Cross-Platform Order Lifecycle Notification Dispatcher:
   * Automatically sends Approve / Processing / Shipped / Delivery Reminder / Delivered / Advance / Cancelled updates
   * directly to the EXACT platform the customer ordered from (Messenger, Instagram, TikTok, Telegram)!
   * Uses Meta POST_PURCHASE_UPDATE tag after 24h + Automatic WhatsApp fallback if channel rejects delivery.
   */
  async function sendOmnichannelOrderNotification({ order, eventType = '', customMessage = '', force = false } = {}) {
    if (!order || !order.id) return { ok: false, skipped: true, reason: 'Missing order' };
    const statusKey = String(eventType || order.status || '').toLowerCase().trim();
    if (!statusKey) return { ok: false, skipped: true, reason: 'Missing eventType' };

    const dedupeKey = `${order.id}:${statusKey}`;
    const nowMs = Date.now();
    for (const [k, ts] of sentOrderLifecycleKeys) {
      if (nowMs - ts > 6 * 3600 * 1000) sentOrderLifecycleKeys.delete(k);
    }
    if (!force && sentOrderLifecycleKeys.has(dedupeKey)) {
      return { ok: true, skipped: true, reason: 'Already notified recently' };
    }

    const cfg = getOmniConfig();
    const settings = getSettings() || {};
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name || 'Store';
    const domain = brand.domain || '';
    const custName = String(order.customer?.name || 'সম্মানিত কাস্টমার').trim();
    const custPhone = cleanBDPhone(order.customer?.phone || '');
    const itemsStr = (order.items || []).map((i) => `${i.name} ×${i.qty || 1}`).join(', ') || 'আপনার পণ্য';
    const total = Number(order.total || 0);
    const courierName = order.courier?.provider || order.courier?.name || '';
    const trackingCode = order.courier?.consignmentCode || order.courier?.consignment || order.courier?.trackingCode || '';
    const trackingUrl = order.courier?.trackingUrl || '';
    const advAmt = Number(order.advanceAmount || order.delivery || 80);

    // Resolve target chat origin (order.chatOrigin first, or match recent omnichannel thread by phone!)
    let targetChannel = String(order.chatOrigin?.channel || '').toLowerCase();
    let targetExtId = String(order.chatOrigin?.externalUserId || '').trim();
    let targetBizId = String(order.chatOrigin?.businessConnectionId || '').trim();
    let lastInboundMs = order.chatOrigin?.customerLastInboundAt ? new Date(order.chatOrigin.customerLastInboundAt).getTime() : 0;

    const omniStore = loadOmniStore();
    if (!targetChannel || !targetExtId) {
      if (custPhone && custPhone.length >= 10) {
        const last10 = custPhone.slice(-10);
        const matchedThread = omniStore.threads.find((t) => t && ['messenger', 'instagram', 'telegram', 'tiktok'].includes(t.channel) && cleanBDPhone(t.customerPhone || '').endsWith(last10));
        if (matchedThread) {
          targetChannel = matchedThread.channel;
          targetExtId = matchedThread.externalUserId;
          targetBizId = matchedThread.businessConnectionId || '';
          const lastIn = [...(matchedThread.messages || [])].reverse().find((m) => m.direction === 'in');
          if (lastIn?.at) lastInboundMs = new Date(lastIn.at).getTime();
        }
      }
    } else {
      const matchedThread = omniStore.threads.find((t) => t.id === `${targetChannel}:${targetExtId}`);
      if (matchedThread) {
        if (!targetBizId && matchedThread.businessConnectionId) targetBizId = matchedThread.businessConnectionId;
        const lastIn = [...(matchedThread.messages || [])].reverse().find((m) => m.direction === 'in');
        if (lastIn?.at) lastInboundMs = new Date(lastIn.at).getTime();
      }
    }

    // Build natural Bangladeshi Bengali lifecycle message (respects Admin editable templates & ON/OFF toggles!)
    const tplMap = typeof marketingHooks?.getOrderTemplateConfig === 'function' ? (marketingHooks.getOrderTemplateConfig() || {}) : {};
    const chEnabledMap = typeof marketingHooks?.getChannelEnabledMap === 'function' ? (marketingHooks.getChannelEnabledMap() || {}) : {};
    const tplKey = (statusKey === 'confirmed' || statusKey === 'approved') ? 'confirmed'
      : statusKey === 'processing' ? 'processing'
      : (statusKey === 'shipped' || statusKey === 'in_transit') ? 'shipped'
      : (statusKey === 'out_for_delivery' || statusKey === 'delivery_reminder') ? 'out_for_delivery'
      : statusKey === 'delivered' ? 'delivered'
      : (statusKey === 'awaiting_advance' || statusKey === 'advance_reminder') ? 'awaiting_advance'
      : (statusKey === 'cancelled' || statusKey === 'canceled') ? 'cancelled'
      : '';

    if (!force && tplKey && tplMap[tplKey] && tplMap[tplKey].enabled === false) {
      return { ok: false, skipped: true, reason: `Trigger ${tplKey} disabled in Marketing/Auto-Message settings` };
    }

    let msgText = String(customMessage || '').trim();
    if (!msgText && tplKey && tplMap[tplKey]?.template) {
      const dueAmt = Math.max(0, total - advAmt);
      const courierLine = courierName ? `\n🏢 কুরিয়ার: ${courierName}` : '';
      const trackingLine = `${trackingCode ? `\n🔎 ট্র্যাকিং কোড: ${trackingCode}` : ''}${trackingUrl ? `\n🔗 ট্র্যাক লিংক: ${trackingUrl}` : ''}`;
      const domainLine = domain ? ` — আবারো ভিজিট করুন: https://${domain}` : '';
      msgText = String(tplMap[tplKey].template).replace(/\{([a-z0-9_]+)\}/gi, (_, k) => ({
        name: custName,
        order_id: order.id,
        items: itemsStr,
        total,
        advance_amount: advAmt,
        due_amount: dueAmt,
        courier: courierName,
        consignment: trackingCode,
        tracking_url: trackingUrl,
        courier_line: courierLine,
        tracking_line: trackingLine,
        domain_line: domainLine,
        store: storeName,
      }[k] ?? ''));
    }
    if (!msgText) {
      if (statusKey === 'confirmed' || statusKey === 'approved') {
        msgText = `✅ ধন্যবাদ ${custName}! আপনার অর্ডার #${order.id} কনফার্ম (Approved) করা হয়েছে।\n📦 পণ্য: ${itemsStr}\n💰 মোট বিল: ৳${total} (ক্যাশ অন ডেলিভারি)\n🚚 খুব শীঘ্রই পার্সেলটি প্যাকিং করে কুরিয়ারে হস্তান্তর করা হবে। — ${storeName}`;
      } else if (statusKey === 'processing') {
        msgText = `📦 প্রিয় ${custName}, আপনার অর্ডার #${order.id} (${itemsStr}) বর্তমানে প্যাকিং চলছে! কুরিয়ারে হ্যান্ডওভার হলেই ট্র্যাকিং আপডেট জানিয়ে দেব। — ${storeName}`;
      } else if (statusKey === 'shipped' || statusKey === 'in_transit') {
        msgText = `🚚 দারুণ খবর ${custName}! আপনার অর্ডার #${order.id} (${itemsStr}) কুরিয়ারে পাঠানো হয়েছে।\n💰 পরিশোধযোগ্য বিল: ৳${total}${courierName ? `\n🏢 কুরিয়ার: ${courierName}` : ''}${trackingCode ? `\n🔎 ট্র্যাকিং কোড: ${trackingCode}` : ''}${trackingUrl ? `\n🔗 ট্র্যাক লিংক: ${trackingUrl}` : ''}\n📞 ডেলিভারি ম্যান কল দিলে অনুগ্রহ করে রিসিভ করবেন!`;
      } else if (statusKey === 'out_for_delivery' || statusKey === 'delivery_reminder') {
        msgText = `🔔 ডেলিভারি রিমাইন্ডার (${custName}): আপনার অর্ডার #${order.id} (${itemsStr}, বিল ৳${total}) ডেলিভারির পথে রয়েছে! কুরিয়ার রাইডার কল করলে অনুগ্রহ করে ফোনটি রিসিভ করে পার্সেলটি বুঝে নেবেন। ধন্যবাদ! — ${storeName}`;
      } else if (statusKey === 'delivered') {
        msgText = `💖 ধন্যবাদ ${custName}! আপনার অর্ডার #${order.id} সফলভাবে ডেলিভারি সম্পন্ন হয়েছে। প্রোডাক্টটি কেমন লাগলো আমাদের জানাবেন${domain ? ` — আবারো ভিজিট করুন: https://${domain}` : ''}! — ${storeName}`;
      } else if (statusKey === 'awaiting_advance' || statusKey === 'advance_reminder') {
        msgText = `💳 প্রিয় ${custName}, আপনার অর্ডার #${order.id} (${itemsStr}, মোট ৳${total}) কনফার্ম করে পাঠানোর জন্য শুধু ৳${advAmt} অগ্রিম ডেলিভারি চার্জ প্রযোজ্য (বাকি ৳${Math.max(0, total - advAmt)} পণ্য হাতে পেয়ে দেবেন)। অগ্রিম পাঠিয়ে স্ক্রিনশট বা শেষ ৪ ডিজিট দিলেই আমরা সাথে সাথে পার্সেল পাঠিয়ে দেব! — ${storeName}`;
      } else if (statusKey === 'cancelled' || statusKey === 'canceled') {
        msgText = `ℹ️ প্রিয় ${custName}, আপনার অর্ডার #${order.id} বাতিল (Cancelled) করা হয়েছে। পুনরায় অর্ডার করতে বা যেকোনো সহায়তার জন্য আমাদের মেসেজ করুন। — ${storeName}`;
      } else {
        return { ok: false, skipped: true, reason: `Unsupported notification status: ${statusKey}` };
      }
    }

    // Only auto-dispatch non-WhatsApp channels here (WhatsApp already has its own dedicated Baileys status triggers unless manually forced!)
    if (!targetChannel || !targetExtId || (targetChannel === 'whatsapp' && !force)) {
      return { ok: false, skipped: true, reason: 'No omnichannel origin or handled by WhatsApp triggers' };
    }
    if (!force && chEnabledMap[targetChannel] === false) {
      return { ok: false, skipped: true, reason: `Auto-messages disabled for channel ${targetChannel}` };
    }

    sentOrderLifecycleKeys.set(dedupeKey, nowMs);

    if (targetChannel === 'whatsapp' && force && typeof sendBaileysMessage === 'function' && custPhone) {
      const waRes = await sendBaileysMessage(custPhone, msgText, order.id, `order_lifecycle_${statusKey}`);
      return { ok: Boolean(waRes?.sent), channel: 'whatsapp', fallbackUsed: false, error: waRes?.reason || '' };
    }

    if (!['messenger', 'instagram', 'telegram', 'tiktok'].includes(targetChannel)) {
      return { ok: false, skipped: true, reason: `Channel ${targetChannel} not push-capable` };
    }

    // For Messenger / Instagram: automatically use Meta official POST_PURCHASE_UPDATE tag when >23h since customer's last inbound message!
    const isMetaCh = targetChannel === 'messenger' || targetChannel === 'instagram';
    const outside24h = isMetaCh && (!lastInboundMs || (nowMs - lastInboundMs) > 23 * 3600 * 1000);
    let sendRes = await sendChannelOutbound({
      channel: targetChannel,
      externalUserId: targetExtId,
      text: msgText,
      cfg,
      businessConnectionId: targetBizId,
      metaTag: outside24h ? 'POST_PURCHASE_UPDATE' : '',
    });

    // If Messenger/IG failed with RESPONSE (e.g. window closed), retry immediately once with POST_PURCHASE_UPDATE tag!
    if (!sendRes.ok && isMetaCh && !outside24h) {
      sendRes = await sendChannelOutbound({
        channel: targetChannel,
        externalUserId: targetExtId,
        text: msgText,
        cfg,
        businessConnectionId: targetBizId,
        metaTag: 'POST_PURCHASE_UPDATE',
      });
    }

    let fallbackUsed = false;
    // Smart Automatic WhatsApp Fallback: if Messenger/IG/TikTok blocks delivery (e.g. >48h TikTok window), send via WhatsApp so ZERO reminders are missed!
    if (!sendRes.ok && custPhone && typeof sendBaileysMessage === 'function') {
      try {
        const waFallback = await sendBaileysMessage(custPhone, msgText, order.id, `omni_fallback_${statusKey}`);
        if (waFallback?.sent) {
          fallbackUsed = true;
          sendRes = { ok: true, externalMsgId: 'wa_fallback' };
        }
      } catch (_) {}
    }

    // Record notification into Omnichannel Inbox thread so staff can see it in the conversation!
    try {
      const freshStore = loadOmniStore();
      const th = freshStore.threads.find((t) => t.id === `${targetChannel}:${targetExtId}`);
      if (th) {
        const atIso = new Date().toISOString();
        th.messages.push({
          id: `omn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          externalMsgId: sendRes.externalMsgId || '',
          direction: 'out',
          senderType: 'ai',
          senderName: fallbackUsed ? 'Order Alert (WA Fallback)' : 'Order Alert (Auto)',
          text: msgText,
          delivered: Boolean(sendRes.ok),
          deliveryError: sendRes.ok ? '' : (sendRes.error || ''),
          at: atIso,
        });
        th.lastMessage = msgText.slice(0, 120);
        th.lastMessageAt = atIso;
        th.lastDirection = 'out';
        th.updatedAt = atIso;
        saveOmniStore(freshStore);
      }
    } catch (_) {}

    return { ok: Boolean(sendRes.ok), channel: fallbackUsed ? 'whatsapp_fallback' : targetChannel, fallbackUsed, error: sendRes.ok ? '' : (sendRes.error || '') };
  }

  async function generateSaikaOmnichannelReply(thread, userText, cfg, incomingImageUrl = '', incomingAudioUrl = '') {
    const apiKey = resolveOmniGeminiKey();
    const settings = getSettings() || {};
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name || 'Store';
    const delIn = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? settings.shippingDhaka ?? 80);
    const delOut = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? settings.shippingOutside ?? 130);
    const preferEnglish = detectCustomerEnglish(userText, thread);

    const catalogProds = (getCatalog()?.products || []).filter((p) => {
      if (!p || p.archived || p.status === 'draft' || p.soldOut === true) return false;
      const stock = p.stock ?? p.quantity;
      return stock === '' || stock == null || !Number.isFinite(Number(stock)) || Number(stock) > 0;
    });
    const landings = (getLandings ? (getLandings() || []) : []).filter((l) => l && l.status === 'live').slice(0, 25);
    // Unify ALL live Landing Pages (BOTH Custom HTML `mode: 'html'` AND Builder) as first-class products with full extracted HTML knowledge, offers, variants & images!
    const landingAsProducts = extractLiveLandingProducts(landings, catalogProds);
    const allActiveProducts = [...catalogProds, ...landingAsProducts];
    if (!incomingImageUrl && !incomingAudioUrl) {
      const ad = recentAdContext(thread.adContext);
      const reply = conversationReply(userText, {
        ad, freshAd: Boolean(thread.messages?.at(-1)?.adContext),
        products: [...(getCatalog()?.products || []), ...landingAsProducts],
        pins: getIntegrations()?.omnichannel?.commentAutomation?.postProductPins || [],
      });
      if (reply) return { reply, imageUrl: '', imageUrls: [], imageProdIds: [], sentLinkIds: [], createdOrder: null, discussedProducts: [] };
    }
    const adFocus = adProductMatch(recentAdContext(thread.adContext), allActiveProducts,
      getIntegrations()?.omnichannel?.commentAutomation?.postProductPins || []).product;

    // If customer just sent an unavailable photo < 5 min ago, do NOT wrongly suggest an older unrelated product!
    const recentUnavailablePhotoMs = thread.lastPhotoUnavailableAt ? (Date.now() - new Date(thread.lastPhotoUnavailableAt).getTime()) : Infinity;
    const recentUnavailablePhotoActive = Number.isFinite(recentUnavailablePhotoMs) && recentUnavailablePhotoMs >= 0 && recentUnavailablePhotoMs < 5 * 60 * 1000;

    // Multi-product memory (up to 4 recently discussed products so combo orders & multi-photo requests NEVER drop a 2nd product!)
    const rememberedProdIds = [];
    if (!recentUnavailablePhotoActive) {
      if (Array.isArray(thread.lastDiscussedProducts)) {
        for (const rp of thread.lastDiscussedProducts) {
          const rid = String(rp?.id || rp || '').trim();
          if (rid && !rememberedProdIds.includes(rid)) rememberedProdIds.push(rid);
        }
      }
      if (thread.lastDiscussedProductId && !rememberedProdIds.includes(String(thread.lastDiscussedProductId))) {
        rememberedProdIds.push(String(thread.lastDiscussedProductId));
      }
    }
    const lastDiscussedProds = rememberedProdIds
      .map((rid) => allActiveProducts.find((p) => String(p.id) === rid))
      .filter(Boolean)
      .slice(-4);
    const lastDiscussedProd = lastDiscussedProds[lastDiscussedProds.length - 1] || null;
    const recentContextText = [
      ...lastDiscussedProds.map((p) => p.name),
      ...(thread.messages || []).slice(-10).map((m) => m.text || ''),
    ].filter(Boolean).join(' ');
    const hasMedia = Boolean(incomingImageUrl || incomingAudioUrl);
    const rankedRaw = rankActiveProductsForQuery(allActiveProducts, `${userText} ${recentContextText}`, { hasMedia });
    const discussedIdSet = new Set(lastDiscussedProds.map((p) => String(p.id)));
    const rankedProducts = lastDiscussedProds.length > 0
      ? [...lastDiscussedProds, ...rankedRaw.filter((p) => !discussedIdSet.has(String(p.id)))]
      : rankedRaw;

    // Check Order Tracking & Recent Modifiable Order by explicit Order ID or customer phone
    let trackedOrder = null;
    const allOrders = getOrders ? (getOrders() || []) : [];
    const orderIdMatch = String(userText || '').match(/\b(DOT-[A-Z0-9]{4,12})\b/i);
    const asksOrderOrApprove = /অর্ডার|পার্সেল|ডেলিভারি|কুরিয়ার|ট্র্যাক|কবে\s*পাব|কোথায়|কনফার্ম|এপ্রুভ|অ্যাপ্রুভ|পেন্ডিং|রিসিভ|যোগ|অ্যাড|এড|২\s*টা|দুইটা|দুটি|কম্বো|কম্ভো|জ্বি|জি|হ্যাঁ|হ্যা|order|parcel|track|status|delivery|confirm|approve|pending|receive|add|both|combo/i.test(userText);
    let recentModifiableOrder = null;
    // Repeat customer saved profile & Cross-Channel Anti-Fraud Identity Intelligence (FB / IG / TikTok / TG / WA)
    const fdEarly = settings.fraudDetector || {};
    const identityIntel = resolveCustomerIdentityIntelligence({
      channel: thread.channel,
      externalUserId: thread.externalUserId,
      phone: thread.customerPhone || extractPhoneFromText(userText) || '',
      orders: allOrders,
      deliveryInside: delIn,
      deliveryOutside: delOut,
      maxOrdersPerDay: Number(fdEarly.maxOrdersPerDay) || 2,
    });
    const savedCustomerProfile = identityIntel.hasSavedProfile
      ? {
          name: identityIntel.savedName,
          phone: identityIntel.savedPhone,
          address: identityIntel.savedAddress,
          area: identityIntel.savedArea,
        }
      : null;

    if (thread.customerPhone || identityIntel.savedPhone) {
      const last10 = cleanBDPhone(thread.customerPhone || identityIntel.savedPhone).slice(-10);
      if (last10.length === 10) {
        const custSorted = allOrders
          .filter((o) => cleanBDPhone(o.customer?.phone).endsWith(last10))
          .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        recentModifiableOrder = custSorted.find((o) => {
          const st = String(o.status || '').toLowerCase();
          const ageMs = Date.now() - new Date(o.createdAt || 0).getTime();
          return (st === 'pending' || st === 'confirmed') && !isNaN(ageMs) && ageMs < 24 * 3600 * 1000;
        }) || null;
        if (!orderIdMatch && asksOrderOrApprove) {
          trackedOrder = custSorted[0] || null;
        }
      }
    }
    if (orderIdMatch) {
      trackedOrder = allOrders.find((o) => String(o.id || '').toUpperCase() === orderIdMatch[1].toUpperCase()) || null;
      if (trackedOrder && ['pending', 'confirmed'].includes(String(trackedOrder.status || '').toLowerCase())) {
        recentModifiableOrder = trackedOrder;
      }
    }
    const trackedStatusBn = trackedOrder
      ? (ORDER_STATUS_BN_MAP[String(trackedOrder.status || '').toLowerCase()] || trackedOrder.status || 'পেন্ডিং')
      : '';

    // Deterministic 100% accurate Order Tracking response when customer sends an explicit Order ID (DOT-XXXX) or asks for tracking
    // (Skip early tracking return if customer is asking to approve/confirm OR add/modify items on an order!)
    const wantsPendingApproval = /(?:এপ্রুভ|অ্যাপ্রুভ|approve|কনফার্ম\s*কর|confirm\s*(?:it|my\s*order|order)|যোগ|অ্যাড|এড\s*কর|add\s+)/i.test(userText);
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

    // Full compact catalog when photo/audio attached (up to 220 items!) so Vision NEVER falsely claims an in-stock item is unavailable!
    const catalogLimit = hasMedia ? 220 : 60;
    const asksDeepKb = /কাজ|ব্যবহার|কীভাবে|কিভাবে|উপকারিতা|উপাদান|সাইড\s*ইফেক্ট|পার্শ্বপ্রতিক্রিয়া|ত্বক|স্কিন|how\s*to\s*use|benefit|ingredient|side\s*effect/i.test(userText);
    const catalogLines = rankedProducts.slice(0, catalogLimit).map((p, idx) => {
      const price = Number(p.salePrice || p.price || 0);
      const vars = Array.isArray(p.variations) && p.variations.length > 0
        ? ` [${p.variations.slice(0, 4).map((v) => `${v.name || v.label || v.title || v.size || ''}:৳${Number(v.salePrice ?? v.price ?? price)}`).join(',')}]`
        : '';
      let kbNote = '';
      if (p.htmlKnowledge && idx < 6) {
        kbNote = ` {${String(p.htmlKnowledge).slice(0, idx < 2 ? 750 : 280)}}`;
      } else if (asksDeepKb && idx < 2 && typeof getCachedProductKnowledge === 'function') {
        const kb = getCachedProductKnowledge(p);
        if (kb) {
          const bits = [kb.benefits || kb.summaryBn, kb.howToUse, kb.safetyNotes].filter(Boolean).join(' | ').slice(0, 200);
          if (bits) kbNote = ` {${bits}}`;
        }
      }
      const prefUrl = resolvePreferredProductUrl(p, landings, brand.domain || '');
      const delTag = p.freeDelivery ? '|FREE_DELIVERY' : `|DELIVERY_৳${delIn}_IN_৳${delOut}_OUT`;
      const pSettingsNow = getProfitSettings();
      const costMapNow = getProductCostsMap();
      const maxBargainDisc = computeSafeNegotiationDiscount(p, pSettingsNow, costMapNow);
      const bargainTag = maxBargainDisc > 0 ? `|MAX_NEGOTIATION_DISCOUNT:৳${maxBargainDisc}` : '|FIXED_PRICE_NO_DISCOUNT';
      const colorNames = Array.isArray(p.colors) && p.colors.length > 0
        ? `|Colors:${p.colors.map((c) => typeof c === 'string' ? c : (c.name || '')).filter(Boolean).join('/')}`
        : '';
      const shortDesc = p.description ? `|Info:${String(p.description).slice(0, 180)}` : '';
      return `${p.id}|${String(p.name || '').slice(0, 72)}|৳${price}${delTag}${bargainTag}${colorNames}${prefUrl ? `|${prefUrl}` : ''}${vars}${kbNote}${shortDesc}`;
    }).join('\n');

    const landingLines = landingAsProducts.map((lp) => {
      const vars = Array.isArray(lp.variations) && lp.variations.length > 0
        ? lp.variations.slice(0, 6).map((v) => `${v.name} ৳${v.salePrice ?? v.price}`).join(', ')
        : (lp.price > 0 ? `৳${lp.price}` : '');
      const lpUrl = resolvePreferredProductUrl(lp, landings, brand.domain || '');
      const details = lp.htmlKnowledge ? ` — Details: ${String(lp.htmlKnowledge).slice(0, 520)}` : '';
      const hasMultiOptions = Array.isArray(lp.variations) && lp.variations.length > 1;
      const freeTag = lp.freeDelivery && !hasMultiOptions ? ' | FREE DELIVERY' : '';
      return `- [id=${lp.id}] ${lp.name} | LANDING_URL: ${lpUrl}${vars ? ` | Price/Options: ${vars}` : ''}${freeTag}${details}`;
    }).join('\n');

    const sfTrainBlock = typeof buildStorefrontTrainingPromptBlock === 'function' ? String(buildStorefrontTrainingPromptBlock() || '').slice(0, 900) : '';

    const systemPrompt = `You are Saika (সাইকা), the fast, warm, high-converting shopping specialist for "${storeName}" in Bangladesh.
Channel: ${thread.channel.toUpperCase()} (TEXT CHAT ONLY — there are NO clickable buttons or product cards!)
Customer: ${thread.customerName || 'Customer'}${thread.customerPhone ? ` | Phone: ${thread.customerPhone}` : ''}
Standard delivery fees: Inside Dhaka ৳${delIn}, Outside Dhaka ৳${delOut}. Use product-specific delivery rules when provided. Do not promise delivery times or payment terms unless verified in the store information.
${adFocus ? `AD PRODUCT CONTEXT: ${adFocus.name} (id=${adFocus.id}). Use only when the customer refers to this ad; do not push an order or substitute another product.` : ""}
${identityIntel.aiPromptBlock ? `${identityIntel.aiPromptBlock}` : (savedCustomerProfile ? `REPEAT CUSTOMER SAVED PROFILE (USE IF CUSTOMER SAYS "আগের ঠিকানাতেই দাও" / "তোমার কাছেই আছে"): Name="${savedCustomerProfile.name}", Phone="${savedCustomerProfile.phone}", Address="${savedCustomerProfile.address}"` : '')}
${lastDiscussedProds.length > 0 ? `RECENTLY DISCUSSED PRODUCTS IN THIS CHAT:\n${lastDiscussedProds.map((p, i) => `${i + 1}) id="${p.id}", name="${p.name}", price=৳${Number(p.salePrice || p.price || 0)}`).join('\n')}\n(If customer wants BOTH / multiple discussed products together, include ALL of them in "createOrder.items" or "sendProductImageIds"!)` : ''}
${recentUnavailablePhotoActive ? `RECENT PHOTO CONTEXT: Less than 5 minutes ago, the customer sent a photo of a product that is NOT available in our catalog (${thread.lastPhotoUnavailableSummary || 'unavailable item'}). If they ask "এই প্রডাক্ট টা কি আছে?" or follow up about that photo, confirm politely that the photo's product is NOT in stock — NEVER pretend an unrelated catalog product is the one from their photo!` : ''}
${trackedOrder ? `MATCHED LIVE ORDER TO REPORT EXACTLY: Order ID=#${trackedOrder.id}, Status="${trackedStatusBn}" (raw: ${trackedOrder.status}), Items="${(trackedOrder.items || []).map((i) => `${i.name} x${i.qty || 1}`).join(', ')}", TOTAL_PAYABLE_INCLUDING_DELIVERY=৳${trackedOrder.total} (Delivery=৳${trackedOrder.delivery || 0}), Courier="${trackedOrder.courier?.provider || 'কুরিয়ার অ্যাসাইন হয়নি'}". IMPORTANT: Quote ONLY TOTAL_PAYABLE_INCLUDING_DELIVERY (৳${trackedOrder.total}) and exact Status "${trackedStatusBn}"!` : ''}
${recentModifiableOrder ? `RECENT UNSHIPPED ORDER (CAN ADD ITEMS DIRECTLY): Order ID=#${recentModifiableOrder.id}, Status="${recentModifiableOrder.status}", Current Items="${(recentModifiableOrder.items || []).map((i) => `${i.name} x${i.qty || 1}`).join(', ')}", Delivery=৳${recentModifiableOrder.delivery || 0}, Total=৳${recentModifiableOrder.total}. If customer says they also wanted another product / both products / add item to this order, use "updateExistingOrder" to ADD the missing item(s) directly into #${recentModifiableOrder.id} (NEVER create a duplicate order!).` : ''}
Active Products (format: id|name|price):
${catalogLines}
${landingLines ? `\nSpecial Offers:\n${landingLines}` : ''}
${sfTrainBlock ? `\n${sfTrainBlock}` : ''}
${cfg.aiSystemPromptExtra ? `\nOwner Instructions:\n${cfg.aiSystemPromptExtra}` : ''}

STRICT RULES:
0. DIRECT, HONEST & ON-TOPIC ANSWERS ONLY (HIGHEST PRIORITY):
   - Answer ONLY the exact question or intent in the customer's LATEST message. NEVER force an order pitch or ask for Name/Phone/Address on a greeting or small talk (e.g., "আসসালামু আলাইকুম", "আলহামদুলিল্লাহ", "ভালো আছি", "Hi") — just reply warmly and ask how you can help!
   - NEVER LIE ABOUT IMAGINARY COLLECTIONS OR DODGE "OTHER PRODUCTS" QUESTIONS: When the customer asks "আর কোন প্রোডাক্ট আছে?", "এগুলো ছাড়া অন্য প্রোডাক্ট আছে?", or "কি কি প্রোডাক্ট আছে?", list ONLY the exact items in "Active Products" above. If there are NO other products beyond those, say honestly & directly in 1-2 polite lines (e.g., "জি না, বর্তমানে আমাদের স্টোরে শুধুমাত্র [exact Active Products] রয়েছে—এর বাইরে অন্য কোনো প্রোডাক্ট এখনো স্টকে আসেনি।"). NEVER claim "আমাদের আরও চমৎকার গিফট কালেকশন রয়েছে" or "আপনি কী খুঁজছেন জানালে আমি দেখতে সাহায্য করব" when no other products exist!
Understand the whole message and recent conversation. Reply to a salam with an appropriate salam, and answer any question that follows it. Match the customer’s language naturally. Respond to small talk briefly and avoid repeating greetings or scripted questions.
Answer only the customer’s request. Do not recommend a product or invite an order on a greeting or unrelated question. If a clearly identified product is unavailable, say so politely. Ask for the name or photo when identification is uncertain.
1. PREMIUM LUXURY BRAND STYLE & LANGUAGE:
   - ${preferEnglish ? 'Customer wrote English — reply in polished, refined, concise English.' : 'Reply in refined, warm, executive Bangladeshi Bengali (বাংলা) — sound like a premium boutique concierge, NEVER robotic or repetitive!'}
   - FIRST TIME presenting a product (inquiry/price/photo match), format cleanly & scannably:
     • Warm 1-line greeting/confirmation
     • ✨ Full Product Name + ALL available colors/variants (e.g. Royal Black Box ও Romantic Red Box)
     • 💰 অফার মূল্য: ৳price (ALWAYS also highlight any 2pc/Combo offer if available in Active Products, e.g. ২ পিস কম্বো মাত্র ৳১,৪৯৯ + সম্পূর্ণ ফ্রি ডেলিভারি!)
     • 🚚 ডেলিভারি: STRICTLY check the product's tag! ONLY if that EXACT item has FREE_DELIVERY → write "সম্পূর্ণ ফ্রি হোম ডেলিভারি (ক্যাশ অন ডেলিভারি)". If it has DELIVERY_৳${delIn}_IN_৳${delOut}_OUT (like single-piece items) → ALWAYS quote "ঢাকার ভেতরে ৳${delIn} ও ঢাকার বাইরে ৳${delOut} (ক্যাশ অন ডেলিভারি)" — NEVER promise free delivery on a 1pc item when free delivery is only for the 2pc combo!
     • STRICT NO-LINK RULE: Since customers can order directly right here in ${thread.channel.toUpperCase()}, NEVER include any website URL or landing link UNLESS the customer explicitly asks for a link/website in THIS message!
     • Ask for order details (নাম, ১১ ডিজিটের মোবাইল নাম্বার, পূর্ণ ঠিকানা ও পছন্দের কালার) cleanly when the customer is interested.
   - SHORT FOLLOW-UPS (e.g. "নাম কি?", "কত দিন লাগবে?"): Reply crisply in 1–2 polite lines WITHOUT repeating the whole pitch or spamming the link again!
2. POLITE ADDRESS & EXACT NAME: Use "স্যার" or "ম্যাডাম" only when the customer has explicitly stated that preference or it is reliably known in their profile. Otherwise use respectful "আপনি". Never infer gender or honorific from name, photo, or voice; do not use "আপু", "ভাই", or "ভাইয়া". Never shorten, alter, or guess a customer's name. NEVER use "**bold**" double-asterisks!
3. CHANNEL-AWARE: On ${thread.channel.toUpperCase()}, NEVER say "প্রোডাক্টটি সিলেক্ট করুন" or "নিচের বাটনে ক্লিক করুন" — there are no UI buttons!
4. PRODUCT PHOTOS (NO REDUNDANT ECHO!): Set "sendProductImageIds": ["id1", "id2"] when customer explicitly asks for photos ("ছবি", "পিক", "দেখান") OR asks about specific in-stock product(s) in text for the FIRST time. If customer JUST sent us a photo of that product in THIS turn and did NOT ask for more photos, leave "sendProductImageIds": []! Leave "sendProductImageIds": [] on greetings, short follow-ups, order confirmations, and tracking.
5. VOICE / PHOTO INPUT (STRICT HONESTY & TRANSCRIPT): ${incomingImageUrl ? 'A photo IS attached to THIS message — inspect it carefully! If the exact product in the photo IS in Active Products above, quote its exact price. If it is NOT in Active Products, politely say it is not available, set "photoProductNotAvailable": true, and ALWAYS leave "sendProductImageIds": [] (NEVER attach an unrelated product photo!).' : 'NO photo is attached to THIS message — NEVER pretend or claim you inspected a photo in this turn!'} ${incomingAudioUrl ? 'A voice note IS attached to THIS message — transcribe what the customer said concisely inside "transcript" (e.g. "ম্যাজিক লাভ লক কনডমের ছবি দেখাও"), and if they asked to see a product photo in the voice note, ALWAYS put its exact product ID in "sendProductImageIds"!' : ''}
6. ORDER CREATION, MULTI-PRODUCT COMBOS & ORDER MODIFICATION (CRITICAL — ZERO HALLUCINATION):
   - NEW SINGLE OR COMBO ORDER: When customer wants to order 1 OR MORE products (e.g. "২টাই অর্ডার করবো" / combo!) AND you have Name + 11-digit BD phone (01... or ০১...) + Full Delivery Address (or customer confirms using REPEAT CUSTOMER SAVED PROFILE above!), fill "createOrder" with ALL requested products inside "items": [{"productId":"...","productName":"...","qty":1}, ...] (ASCII digits in "phone"). In "reply", write ONLY "ধন্যবাদ! আপনার অর্ডারটি প্রসেস করছি..." — NEVER claim "অর্ডার কনফার্ম/এপ্রুভ হয়েছে" yourself!
   - ADD ITEM TO EXISTING UNSHIPPED ORDER: If customer ALREADY has a recent unshipped order (${recentModifiableOrder ? `#${recentModifiableOrder.id}` : 'pending/confirmed'}) and wants to add another product (e.g. "আমিতো ২টাই চেয়েছিলাম", "আরেকটা যোগ করো"), fill "updateExistingOrder": {"orderId":"${recentModifiableOrder ? recentModifiableOrder.id : ''}","addItems":[{"productId":"...","productName":"...","qty":1}]} instead of creating a duplicate order!
   - EXISTING PENDING ORDER APPROVAL: If the customer asks to approve/confirm an existing pending order ("এপ্রুভ করো", "কনফার্ম করো", "approve"), NEVER claim it is approved yourself! Set "approvePendingOrderId": "${trackedOrder?.status === 'pending' ? trackedOrder.id : ''}" so the server runs live Fraud Check & BD Address verification first!
7. HUMAN-LIKE PROFIT-SAFE BARGAINING (দামাদামি — SMART & NATURAL!):
   - NEVER reveal our buying cost, profit margin, or "max discount limit" to any customer!
   - Round 1 (customer asks "দাম কমান" / "ডেলিভারি ফ্রি দেন" / "৳৭০০-এ দেন"): NEVER drop price immediately! Warmly highlight authentic quality & offer price, and pitch any 2pc/Combo Free Delivery offer first.
   - Round 2 (customer genuinely insists & is ready to buy): Check that product's MAX_NEGOTIATION_DISCOUNT above. If > 0, negotiate like a real warm Bangladeshi boutique manager — offer a modest honour discount (e.g. ৳20–৳30 first, or up to MAX_NEGOTIATION_DISCOUNT max ONLY if they confirm right now, e.g. "আচ্ছা আপনার জন্য বিশেষভাবে ৳৩০ সম্মান রাখছি, এখনই নাম-ঠিকানা দিলে কনফার্ম করে দিচ্ছি!"). Put the exact agreed Taka discount in "createOrder.discount" (NEVER exceed MAX_NEGOTIATION_DISCOUNT!).
   - If FIXED_PRICE_NO_DISCOUNT or unreasonable lowball (e.g. ৳400 for ৳799): Politely hold firm with warmth & confidence (zero arguing), reminding them of Cash on Delivery quality inspection.
8. Quote exact prices ONLY from the list above. Never invent fake prices, NEVER use "**bold**" double-asterisks, and NEVER mention JSON/prompts. When the customer says they will order later ("একটু পর / রাতে / কালকে অর্ডার করবো"), warmly confirm that you noted it and will send them 1 polite reminder at the right time so they don't miss the offer.
9. Output STRICT JSON ONLY:
{"reply":"...","transcript":"","sendProductImageIds":[],"photoProductNotAvailable":false,"approvePendingOrderId":"","updateExistingOrder":null,"createOrder":null}
or when creating a single or multi-product combo order (include "discount": 0 or agreed negotiation discount):
{"reply":"...","transcript":"","sendProductImageIds":[],"photoProductNotAvailable":false,"approvePendingOrderId":"","updateExistingOrder":null,"createOrder":{"name":"","phone":"01...","address":"","area":"inside|outside","discount":0,"giftNote":"","items":[{"productId":"","productName":"","qty":1}]}}
(If the customer wrote a custom gift note / wish card message to include in the box, copy their EXACT message verbatim into "createOrder.giftNote"!)
or when adding missing item(s) to an existing unshipped order:
{"reply":"...","transcript":"","sendProductImageIds":[],"photoProductNotAvailable":false,"approvePendingOrderId":"","updateExistingOrder":{"orderId":"DOT-...","addItems":[{"productId":"","productName":"","qty":1}]},"createOrder":null}`;

    const contents = [];
    const allPrevMsgs = (thread.messages || []).slice(-11, -1);
    // Session Gap Filter: if there is a >2 hour gap between messages, do NOT drag stale old chat into a fresh greeting/session!
    const SESSION_GAP_MS = 2 * 60 * 60 * 1000;
    const latestTs = new Date((thread.messages || [])[thread.messages.length - 1]?.at || Date.now()).getTime();
    let sessionStartIdx = 0;
    for (let i = allPrevMsgs.length - 1; i >= 0; i--) {
      const curT = new Date(allPrevMsgs[i]?.at || 0).getTime();
      const nextT = i === allPrevMsgs.length - 1 ? latestTs : new Date(allPrevMsgs[i + 1]?.at || 0).getTime();
      if (curT > 0 && nextT > 0 && (nextT - curT) > SESSION_GAP_MS) {
        sessionStartIdx = i + 1;
        break;
      }
    }
    const recentMsgs = allPrevMsgs.slice(sessionStartIdx);
    for (const m of recentMsgs) {
      const rawTxt = String(m.text || '').trim();
      const txt = (!rawTxt || MEDIA_PLACEHOLDER_RE.test(rawTxt))
        ? (m.imageUrl ? '[Customer sent a product photo]' : (m.audioUrl ? '[Customer sent a voice message]' : ''))
        : rawTxt;
      if (!txt) continue;
      const role = m.direction === 'in' ? 'user' : 'model';
      const prev = contents[contents.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text = `${prev.parts[0].text}\n${txt.slice(0, 220)}`.slice(0, 460);
      } else {
        contents.push({
          role,
          parts: [{ text: txt.slice(0, 220) }],
        });
      }
    }
    // Gemini requires history to start with a 'user' turn (never leading 'model' turn!)
    while (contents.length > 0 && contents[0].role !== 'user') contents.shift();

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
    let audioAttachedToModel = false;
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
            audioAttachedToModel = true;
          } else {
            console.warn(`[Omnichannel Saika AI] Voice attachment unavailable: empty or oversized audio (channel=${thread.channel}, bytes=${buf.length})`);
          }
        } else {
          console.warn(`[Omnichannel Saika AI] Voice attachment fetch failed (channel=${thread.channel}, http=${audResp.status})`);
        }
      } catch (err) {
        console.warn(`[Omnichannel Saika AI] Voice attachment fetch error (channel=${thread.channel}): ${err?.name || 'Error'}`);
      }
    }

    if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
      // Avoid consecutive user turns: merge previous user turn text cleanly into current user turn
      const prevUserText = contents.pop()?.parts?.[0]?.text || '';
      if (prevUserText) userParts[0].text = `${prevUserText}\n${userParts[0].text}`.slice(0, 700);
    }
    contents.push({ role: 'user', parts: userParts });

    const apiKeys = resolveOmniGeminiKeys();
    const aiOut = incomingAudioUrl && !audioAttachedToModel && !cleanUserTurnText
      ? { ok: false, model: '', rawText: '', failure: 'voice_attachment_unavailable' }
      : await callGeminiFastJson({ apiKey, apiKeys, systemPrompt, contents, maxOutputTokens: 850, timeoutMs: hasMedia ? 26000 : 18000, hasMedia });
    let replyText = '';
    let voiceTranscript = '';
    let voiceInputUnderstood = !incomingAudioUrl;
    let replyImageUrls = [];
    let replyImageProdIds = [];
    let newlySentLinkIds = [];
    let createdOrder = null;
    let approvedOrder = null;
    let updatedOrder = null;
    let photoNotAvailable = false;
    let photoNotAvailableSummary = '';
    let discussedProducts = [...lastDiscussedProds];

    const findCatalogProduct = (idOrRef, nameHint = '') => {
      const idStr = String(idOrRef || '').trim();
      const nameLow = String(nameHint || '').trim().toLowerCase();
      if (idStr) {
        const byId = allActiveProducts.find((p) => String(p.id) === idStr);
        if (byId) return byId;
        const byIdName = rankedProducts.find((p) => String(p.name || '').toLowerCase().includes(idStr.toLowerCase()));
        if (byIdName) return byIdName;
      }
      if (nameLow) {
        const exact = allActiveProducts.find((p) => String(p.name || '').toLowerCase() === nameLow);
        if (exact) return exact;
        const partial = allActiveProducts.find((p) => {
          const pn = String(p.name || '').toLowerCase();
          return pn.includes(nameLow) || nameLow.includes(pn) || (nameLow.length >= 6 && pn.includes(nameLow.slice(0, 14)));
        });
        if (partial) return partial;
        const words = nameLow.split(/[\s\-_+,/()]+/).filter((w) => w.length >= 3);
        if (words.length > 0) {
          let best = null;
          let bestScore = 0;
          for (const p of allActiveProducts) {
            const hay = `${p.name || ''} ${p.slug || ''} ${p.brand || ''}`.toLowerCase();
            let sc = 0;
            for (const w of words) if (hay.includes(w)) sc++;
            if (sc > bestScore) { bestScore = sc; best = p; }
          }
          if (best && bestScore >= Math.min(2, words.length)) return best;
        }
      }
      return null;
    };

    const rememberProduct = (prod) => {
      if (!prod?.id) return;
      discussedProducts = [...discussedProducts.filter((p) => String(p.id) !== String(prod.id)), prod].slice(-4);
    };

    const resolveOrderItemsList = (rawItems, fallbackProdId, fallbackProdName, fallbackQty, isComboIntent = false) => {
      const mergedMap = new Map();
      const unavailableOrderItems = new Set();
      const addResolved = (prod, qtyVal) => {
        if (!prod) return;
        const q = Math.max(1, Math.min(10, parseInt(qtyVal, 10) || 1));
        const key = String(prod.id);
        const stock = prod.stock ?? prod.quantity;
        const alreadyQty = Number(mergedMap.get(key)?.qty || 0);
        if (prod.soldOut === true || (stock !== '' && stock != null && Number.isFinite(Number(stock)) && (Number(stock) <= 0 || alreadyQty + q > Number(stock)))) {
          unavailableOrderItems.add(String(prod.name || 'পণ্যটি'));
          return;
        }
        const unitPrice = Number(prod.salePrice || prod.price || 0);
        if (mergedMap.has(key)) {
          const ex = mergedMap.get(key);
          ex.qty = Math.min(10, ex.qty + q);
          ex.subtotal = ex.qty * ex.price;
        } else {
          mergedMap.set(key, {
            id: prod.id,
            name: prod.name,
            qty: q,
            price: unitPrice,
            subtotal: unitPrice * q,
            image: (Array.isArray(prod.images) && prod.images[0]) || prod.image || '',
          });
        }
        rememberProduct(prod);
      };

      if (Array.isArray(rawItems) && rawItems.length > 0) {
        for (const it of rawItems) {
          if (!it || typeof it !== 'object') continue;
          const p = findCatalogProduct(it.productId || it.id, it.productName || it.name);
          if (p) addResolved(p, it.qty);
        }
      }
      if (mergedMap.size === 0 && (fallbackProdId || fallbackProdName)) {
        const p = findCatalogProduct(fallbackProdId, fallbackProdName);
        if (p) addResolved(p, fallbackQty);
      }
      // If customer explicitly asked for combo/both products and model only supplied 1 item, include all recently discussed products!
      if (isComboIntent && mergedMap.size < 2 && lastDiscussedProds.length >= 2) {
        for (const dp of lastDiscussedProds.slice(-2)) {
          if (!mergedMap.has(String(dp.id))) addResolved(dp, 1);
        }
      }
      const resolvedItems = Array.from(mergedMap.values());
      resolvedItems.unavailableItems = Array.from(unavailableOrderItems);
      return resolvedItems;
    };

    const formatItemsReceiptBn = (items) => items.length === 1
      ? `📦 পণ্য: ${items[0].name} ×${items[0].qty || 1}`
      : `📦 পণ্যসমূহ (${items.length}টি):\n${items.map((it) => `  • ${it.name} ×${it.qty || 1} (৳${Number(it.subtotal ?? (Number(it.price || 0) * Number(it.qty || 1)))})`).join('\n')}`;

    const formatItemsReceiptEn = (items) => items.length === 1
      ? `📦 Product: ${items[0].name} ×${items[0].qty || 1}`
      : `📦 Products (${items.length}):\n${items.map((it) => `  • ${it.name} ×${it.qty || 1} (৳${Number(it.subtotal ?? (Number(it.price || 0) * Number(it.qty || 1)))})`).join('\n')}`;

    const applyMergeIntoExistingOrder = async (targetOrd, addItemsList) => {
      if (!targetOrd || !Array.isArray(addItemsList) || addItemsList.length === 0 || typeof updateOrder !== 'function') return null;
      const existingItems = Array.isArray(targetOrd.items) ? targetOrd.items.map((it) => {
        const q = Math.max(1, parseInt(it.qty, 10) || 1);
        const pr = Math.max(0, Number(it.price || 0));
        return { ...it, qty: q, price: pr, subtotal: Number(it.subtotal ?? (pr * q)) };
      }) : [];
      let addedCount = 0;
      for (const newIt of addItemsList) {
        const alreadyIdx = existingItems.findIndex((ex) => String(ex.id) === String(newIt.id));
        if (alreadyIdx === -1) {
          existingItems.push(newIt);
          addedCount++;
        }
      }
      if (addedCount === 0) return { alreadyPresent: true, order: targetOrd };

      const newItemsTotal = existingItems.reduce((s, it) => s + (Number(it.price || 0) * Number(it.qty || 1)), 0);
      const delFee = Number(targetOrd.delivery || 0);
      const disc = Number(targetOrd.discount || 0);
      const newTotal = Math.max(0, newItemsTotal + delFee - disc);
      const aaCfg = getAutoApproveConfig(getIntegrations ? (getIntegrations() || {}) : {});
      let nextStatus = targetOrd.status || 'pending';
      let downgradedForLimit = false;
      if (nextStatus === 'confirmed' && aaCfg.maxAutoApproveTotal > 0 && newTotal > aaCfg.maxAutoApproveTotal) {
        nextStatus = 'pending';
        downgradedForLimit = true;
      }
      const nowIso = new Date().toISOString();
      const prevHist = Array.isArray(targetOrd.history) ? targetOrd.history : [];
      const saved = updateOrder(targetOrd.id, {
        status: nextStatus,
        items: existingItems,
        itemsTotal: newItemsTotal,
        total: newTotal,
        history: [...prevHist, {
          status: nextStatus,
          at: nowIso,
          by: `Saika AI Order Update (${thread.channel})`,
          note: `Added ${addedCount} item(s) via chat → Total ৳${newTotal}${downgradedForLimit ? ' (exceeds auto-approve limit, moved to pending review)' : ''}`,
        }],
      });
      if (!saved) return null;
      try {
        addStaffNotification({
          type: 'order_updated',
          toUsername: 'all',
          fromUsername: 'ai-agent',
          fromName: `Saika AI (${thread.channel.toUpperCase()})`,
          phone: saved.customer?.phone || thread.customerPhone || '',
          customerName: saved.customer?.name || thread.customerName,
          orderId: saved.id,
          message: `✏️ [Chat Order Updated] #${saved.id} (${existingItems.map((i) => `${i.name} ×${i.qty}`).join(' + ')}, Total ৳${newTotal})`,
        });
      } catch (_) {}
      return { alreadyPresent: false, order: saved, downgradedForLimit };
    };

    if (aiOut.ok && aiOut.rawText) {
      const parsed = safeParseReplyJson(aiOut.rawText);
      replyText = sanitizeOmniReplyText(parsed.reply);
      voiceTranscript = String(parsed.transcript || '').trim();
      voiceInputUnderstood = !incomingAudioUrl || Boolean(voiceTranscript || cleanUserTurnText);
      if (!voiceInputUnderstood) {
        // Never let an untranscribed voice note trigger an order, approval, product photo, or guessed sales pitch.
        replyText = '';
        parsed.sendProductImageIds = [];
        parsed.approvePendingOrderId = '';
        parsed.updateExistingOrder = null;
        parsed.createOrder = null;
      }

      // Detect if customer sent a photo of an UNAVAILABLE product — NEVER attach random product photo/link or poison discussedProducts!
      const replyIndicatesUnavailable = /(?:আমাদের\s*(?:কাছে|ক্যাটালগে|স্টকে)\s*(?:বর্তমানে\s*)?(?:নেই|নাই|পাওয়া\s*যাচ্ছে\s*না|স্টক\s*নেই)|not\s+available|unavailable|don't\s+(?:carry|have|stock)|currently\s+out\s+of\s+stock)/i.test(replyText);
      if (incomingImageUrl && (parsed.photoProductNotAvailable || replyIndicatesUnavailable)) {
        photoNotAvailable = true;
        photoNotAvailableSummary = replyText.slice(0, 120);
        discussedProducts = [];
      }

      // Detect products mentioned in AI reply or requested images (checks text + voice transcript + AI's own photo promise!)
      const alreadySentImgs = Array.isArray(thread.sentProductImageIds) ? thread.sentProductImageIds : [];
      const effectiveQueryForIntent = `${cleanUserTurnText} ${voiceTranscript}`.trim();
      const replyPromisesPhoto = /(?:ছবি(?:টি|গুলো)?\s*(?:এবং\s*বিস্তারিত\s*(?:তথ্য\s*)?)?(?:আমি\s*)?(?:এখনই\s*)?(?:পাঠিয়ে\s*দিচ্ছি|পাঠাচ্ছি|দিচ্ছি)|নিচের\s*ছবিতে|sending\s+(?:the\s+|you\s+)?(?:product\s+)?photo)/i.test(replyText);
      const explicitPhotoAsk = /ছবি|pic|photo|image|পিক|ফটো|দেখি|দেখান|দেখাও/i.test(effectiveQueryForIntent) || replyPromisesPhoto;
      const asksMultiplePhotos = explicitPhotoAsk && /(?:২\s*টা|দুইটা|দুটি|দুটো|দুটির|২\s*টার|সবগুলো|কম্বো|কম্ভো|both|all|2\s*pic|two)/i.test(effectiveQueryForIntent);
      const isSimpleGreeting = !replyPromisesPhoto && /^(?:আসসালামু\s*আলাইকুম|সালাম|হাই|হ্যালো|হেলো|কেমন\s*আছেন|hi|hello|hey|salam|👍)[!?.।\s]*$/i.test(effectiveQueryForIntent);
      const isOrderIntentOnly = !replyPromisesPhoto && /অর্ডার\s*(?:করতে\s*চাই|করতে\s*চাচ্ছি|করবো|করব|দিতে\s*চাই)/i.test(effectiveQueryForIntent) && !explicitPhotoAsk;

      const selectedImgProds = [];
      const pushImgProd = (p) => {
        if (!p?.id || selectedImgProds.some((x) => String(x.id) === String(p.id))) return;
        selectedImgProds.push(p);
        rememberProduct(p);
      };

      if (!photoNotAvailable) {
        for (const reqId of (parsed.sendProductImageIds || [])) {
          const found = findCatalogProduct(reqId, reqId);
          if (found) pushImgProd(found);
        }
        // Track all catalog/landing products explicitly mentioned in AI's reply (so combo discussions & voice photo asks NEVER miss!)
        if (replyText && !replyIndicatesUnavailable) {
          const replyLow = replyText.toLowerCase();
          for (const p of rankedProducts.slice(0, 25)) {
            const pn = String(p.name || '').toLowerCase();
            if (pn.length >= 4 && replyLow.includes(pn.slice(0, Math.min(pn.length, 20)))) {
              rememberProduct(p);
              if ((asksMultiplePhotos && selectedImgProds.length < 2) || (replyPromisesPhoto && selectedImgProds.length === 0)) {
                pushImgProd(p);
              }
            }
          }
        }
        if (explicitPhotoAsk && selectedImgProds.length === 0) {
          if (asksMultiplePhotos && discussedProducts.length >= 2) {
            for (const dp of discussedProducts.slice(-3)) pushImgProd(dp);
          } else if (discussedProducts.length > 0) {
            pushImgProd(discussedProducts[discussedProducts.length - 1]);
          } else if (rankedProducts[0]) {
            pushImgProd(rankedProducts[0]);
          }
        }
      }

      // Strict anti-spam multi-image & Landing-Page-First link attachment guard!
      const customerSentPhotoNoAsk = Boolean(incomingImageUrl && !explicitPhotoAsk);
      const explicitLinkAsk = /\b(?:link|url|website|product\s+page|page\s+link)\b|লিংক|ইউআরএল|ওয়েবসাইট|ওয়েবসাইট|প্রোডাক্ট\s*পেজের?\s*লিংক|পেজের?\s*লিংক/i.test(effectiveQueryForIntent);
      const alreadySentLinks = Array.isArray(thread.sentProductLinkIds) ? thread.sentProductLinkIds : [];
      if (!photoNotAvailable && !trackedOrder && !isSimpleGreeting && !isOrderIntentOnly && !parsed.createOrder && !parsed.updateExistingOrder) {
        const linksToAppend = [];
        if (selectedImgProds.length > 0 && !customerSentPhotoNoAsk) {
          for (const ip of selectedImgProds.slice(0, 3)) {
            const alreadySentThis = alreadySentImgs.includes(String(ip.id));
            if (explicitPhotoAsk || !alreadySentThis) {
              const rawImg = ip.image || (Array.isArray(ip.images) && ip.images[0]) || '';
              const resolvedImg = resolvePublicImageUrl(rawImg, brand);
              if (resolvedImg && !replyImageUrls.includes(resolvedImg)) {
                replyImageUrls.push(resolvedImg);
                replyImageProdIds.push(String(ip.id));
              }
            }
          }
        }
        const linkTargets = selectedImgProds.length > 0 ? selectedImgProds : discussedProducts.slice(-1);
        for (const lp of linkTargets.slice(0, 2)) {
          const prefUrl = resolvePreferredProductUrl(lp, landings, brand.domain || '');
          if (!prefUrl || !brand.domain) continue;
          if (prefUrl.includes('/page/') && lp.slug) {
            replyText = replyText.replace(new RegExp(`https?://${brand.domain.replace(/\./g, '\\.')}/product/${lp.slug}\\b`, 'gi'), prefUrl);
          }
          const alreadyInText = replyText.includes(prefUrl);
          const alreadySentLink = alreadySentLinks.includes(String(lp.id));
          if (!alreadyInText && explicitLinkAsk) {
            linksToAppend.push(`🔗 বিস্তারিত ও অর্ডার: ${prefUrl}`);
            newlySentLinkIds.push(String(lp.id));
          } else if (alreadyInText && explicitLinkAsk && !alreadySentLink) {
            newlySentLinkIds.push(String(lp.id));
          }
        }
        if (linksToAppend.length > 0) {
          replyText = `${replyText}\n\n${linksToAppend.join('\n')}`.trim();
        }
      }

      // 1. Existing Unshipped Order Modification (Add missing combo item(s) directly to pending/confirmed order!)
      let orderAttemptBlocked = false;
      if (parsed.updateExistingOrder && typeof updateOrder === 'function') {
        const uo = parsed.updateExistingOrder;
        const targetId = String(uo.orderId || recentModifiableOrder?.id || '').trim();
        const targetOrd = allOrders.find((o) => String(o.id || '').toUpperCase() === targetId.toUpperCase()) || recentModifiableOrder;
        const threadPhone10 = cleanBDPhone(thread.customerPhone || '').slice(-10);
        const ordPhone10 = cleanBDPhone(targetOrd?.customer?.phone || '').slice(-10);
        const canModify = Boolean(
          targetOrd
          && ['pending', 'confirmed'].includes(String(targetOrd.status || '').toLowerCase())
          && ((threadPhone10 && threadPhone10 === ordPhone10) || (recentModifiableOrder && recentModifiableOrder.id === targetOrd.id))
        );
        if (canModify) {
          const itemsToAdd = resolveOrderItemsList(uo.addItems || uo.items, uo.productId, uo.productName, uo.qty, true);
          const mergedRes = await applyMergeIntoExistingOrder(targetOrd, itemsToAdd);
          if (mergedRes?.order) {
            updatedOrder = mergedRes.order;
            replyImageUrls = [];
            replyImageProdIds = [];
            const updItems = updatedOrder.items || [];
            const stBn = ORDER_STATUS_BN_MAP[String(updatedOrder.status || '').toLowerCase()] || updatedOrder.status;
            if (mergedRes.alreadyPresent) {
              replyText = preferEnglish
                ? `Your order #${updatedOrder.id} already includes these product(s) (Total ৳${updatedOrder.total}, Status: ${updatedOrder.status}).`
                : `আপনার অর্ডার #${updatedOrder.id}-এ এই পণ্যগুলো ইতিমধ্যেই যুক্ত আছে (মোট বিল ৳${updatedOrder.total}, স্ট্যাটাস: ${stBn})।`;
            } else {
              replyText = preferEnglish
                ? `✅ Your order #${updatedOrder.id} has been updated!\n${formatItemsReceiptEn(updItems)}\n💰 New Total: ৳${updatedOrder.total} (incl. ৳${updatedOrder.delivery || 0} delivery — Status: ${updatedOrder.status})`
                : `✅ ধন্যবাদ! আপনার অর্ডার #${updatedOrder.id} সফলভাবে আপডেট করা হয়েছে।\n${formatItemsReceiptBn(updItems)}\n💰 নতুন মোট বিল: ৳${updatedOrder.total} (একটাই ডেলিভারি চার্জ ৳${updatedOrder.delivery || 0} সহ, স্ট্যাটাস: ${stBn})${mergedRes.downgradedForLimit ? '\nℹ️ মোট বিল অটো-এপ্রুভ লিমিটের বেশি হওয়ায় আমাদের টিম যাচাই করে কনফার্ম করবেন।' : ''}`;
            }
          }
        }
      }

      // 2. Verified Pending Order Approval (Real Fraud Check + BD Geo before EVER approving an existing pending order!)
      const customerAsksApprove = /(?:এপ্রুভ|অ্যাপ্রুভ|approve|কনফার্ম\s*কর|confirm\s*(?:it|my\s*order|order))/i.test(cleanUserTurnText);
      const targetPendingId = parsed.approvePendingOrderId || (customerAsksApprove && trackedOrder?.status === 'pending' ? trackedOrder.id : '');
      if (!updatedOrder && targetPendingId && !parsed.createOrder && typeof updateOrder === 'function') {
        const pendingOrd = allOrders.find((o) => String(o.id || '').toUpperCase() === String(targetPendingId).toUpperCase());
        const threadPhone10 = cleanBDPhone(thread.customerPhone || '').slice(-10);
        const ordPhone10 = cleanBDPhone(pendingOrd?.customer?.phone || '').slice(-10);
        const belongsToCustomer = Boolean(pendingOrd && ((threadPhone10 && threadPhone10 === ordPhone10) || (trackedOrder && trackedOrder.id === pendingOrd.id)));
        if (pendingOrd && belongsToCustomer) {
          if (String(pendingOrd.status || '').toLowerCase() !== 'pending') {
            const stBn = ORDER_STATUS_BN_MAP[String(pendingOrd.status || '').toLowerCase()] || pendingOrd.status;
            replyImageUrls = [];
            replyImageProdIds = [];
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
              replyImageUrls = [];
              replyImageProdIds = [];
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
              replyImageUrls = [];
              replyImageProdIds = [];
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

      // 3. Safe Chat-to-Order Creation (Single OR Multi-Product Combo + Identity Anti-Fraud Shield + Auto-Merge!)
      if (!approvedOrder && !updatedOrder && parsed.createOrder && typeof addOrder === 'function') {
        const co = parsed.createOrder;
        const cleanCoPhone = cleanBDPhone(toAsciiDigits(co.phone || thread.customerPhone || extractPhoneFromText(userText) || identityIntel.savedPhone || ''));
        const cleanAddr = String(co.address || identityIntel.savedAddress || '').trim();
        const cleanName = String(co.name || identityIntel.savedName || thread.customerName || 'Customer').trim();
        const fakeCheck = typeof isFakeBDPhone === 'function' ? isFakeBDPhone(cleanCoPhone) : { fake: false };

        // Re-evaluate identity shield WITH the newly supplied phone number (catches phone-switching after a returned order!)
        const orderIdentityIntel = resolveCustomerIdentityIntelligence({
          channel: thread.channel,
          externalUserId: thread.externalUserId,
          phone: cleanCoPhone,
          orders: allOrders,
          deliveryInside: delIn,
          deliveryOutside: delOut,
          maxOrdersPerDay: Number(settings.fraudDetector?.maxOrdersPerDay) || 1,
        });

        if (orderIdentityIntel.blacklisted) {
          orderAttemptBlocked = true;
          replyImageUrls = [];
          replyImageProdIds = [];
          replyText = preferEnglish
            ? 'Sorry, new Cash on Delivery orders are currently restricted for this account. Please contact our support team for assistance.'
            : 'দুঃখিত, এই অ্যাকাউন্ট থেকে বর্তমানে নতুন ক্যাশ অন ডেলিভারি অর্ডার নেওয়া সম্ভব হচ্ছে না। প্রয়োজনে আমাদের সাপোর্ট টিমের সাথে যোগাযোগ করুন।';
        } else if (!/^01[3-9]\d{8}$/.test(cleanCoPhone) || fakeCheck?.fake) {
          orderAttemptBlocked = true;
          replyImageUrls = [];
          replyImageProdIds = [];
          replyText = preferEnglish
            ? 'Please share a valid 11-digit Bangladesh mobile number (starting with 01...) so I can confirm your order!'
            : 'অর্ডারটি কনফার্ম করতে অনুগ্রহ করে একটি সঠিক ১১ ডিজিটের মোবাইল নম্বর (01...) লিখে দিন!';
        } else if (cleanAddr.length < 4) {
          orderAttemptBlocked = true;
          replyImageUrls = [];
          replyImageProdIds = [];
          replyText = preferEnglish
            ? 'Please share your full delivery address (Area, Thana & District) so I can confirm your order!'
            : 'অর্ডারটি কনফার্ম করতে অনুগ্রহ করে আপনার সম্পূর্ণ ডেলিভারি ঠিকানা (এলাকা, থানা ও জেলা) লিখে দিন!';
        } else {
          const comboHistoryStr = `${cleanUserTurnText} ${(thread.messages || []).slice(-6).map((m) => m.text || '').join(' ')}`;
          const isComboIntent = /(?:২\s*টা|২টাই|দুইটা|দুটি|দুটো|কম্বো|কম্ভো|একসাথে|both|combo)/i.test(comboHistoryStr);
          const resolvedItems = resolveOrderItemsList(co.items, co.productId, co.productName, co.qty, isComboIntent);
          if (resolvedItems.unavailableItems?.length) {
            orderAttemptBlocked = true;
            replyImageUrls = [];
            replyImageProdIds = [];
            const unavailableNames = resolvedItems.unavailableItems.join(', ');
            replyText = preferEnglish
              ? `Sorry, ${unavailableNames} is out of stock or there is not enough stock for the requested quantity. Please choose another product or a smaller quantity.`
              : `দুঃখিত, ${unavailableNames} স্টকে নেই বা চাওয়া পরিমাণে পর্যাপ্ত স্টক নেই। অন্য পণ্য বা কম পরিমাণ বেছে দিন।`;
          } else if (resolvedItems.length > 0) {
            // Step A: BD 64-District & 500+ Thana Auto-Fix + Completeness Verification
            const geoPreview = normalizeBDAddress(cleanAddr, co.area);
            if (!geoPreview.isAddressComplete) {
              orderAttemptBlocked = true;
              replyImageUrls = [];
              replyImageProdIds = [];
              replyText = preferEnglish ? geoPreview.missingAddressReasonEn : geoPreview.missingAddressReasonBn;
            } else {
              const area = geoPreview.area;
              const isFreeDel = isOrderItemsFreeDelivery(resolvedItems, allActiveProducts, landings);
              const delivery = isFreeDel ? 0 : (area === 'inside' ? delIn : delOut);
              const itemsTotal = resolvedItems.reduce((s, it) => s + it.subtotal, 0);
              // Hard server-side clamp on AI-negotiated discount so profit is ALWAYS protected!
              const pSettingsClamp = getProfitSettings();
              const costMapClamp = getProductCostsMap();
              const maxAllowedDiscount = resolvedItems.reduce((sum, it) => {
                const mp = allActiveProducts.find((p) => String(p.id) === String(it.id));
                return sum + computeSafeNegotiationDiscount(mp || it, pSettingsClamp, costMapClamp) * (Number(it.qty) || 1);
              }, 0);
              const requestedDiscount = Math.max(0, Math.round(Number(co.discount) || 0));
              const approvedDiscount = Math.min(requestedDiscount, maxAllowedDiscount);
              const total = Math.max(0, itemsTotal + delivery - approvedDiscount);

              // Step B: Fraud Detector guard (with Smart Auto-Merge into recent unshipped order if customer is adding a missing product!)
              const fd = settings.fraudDetector || {};
              let fraudBlockedMsg = '';
              let autoMergedIntoExisting = false;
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
                const existingOrd = recent[0];

                // SMART COMBO RECOVERY: If customer already has a recent unshipped order (pending/confirmed <12h) and requested new item(s) not yet in it, merge directly into that order instead of blocking!
                if (existingOrd && ['pending', 'confirmed'].includes(String(existingOrd.status || '').toLowerCase()) && (nowMs - new Date(existingOrd.createdAt).getTime()) < 12 * 3600 * 1000 && typeof updateOrder === 'function') {
                  const exIds = new Set((existingOrd.items || []).map((it) => String(it.id)));
                  const missingItems = resolvedItems.filter((it) => !exIds.has(String(it.id)));
                  if (missingItems.length > 0 && dayCount >= maxPerDay) {
                    const mergedRes = await applyMergeIntoExistingOrder(existingOrd, missingItems);
                    if (mergedRes?.order && !mergedRes.alreadyPresent) {
                      updatedOrder = mergedRes.order;
                      autoMergedIntoExisting = true;
                      replyImageUrls = [];
                      replyImageProdIds = [];
                      const updItems = updatedOrder.items || [];
                      const stBn = ORDER_STATUS_BN_MAP[String(updatedOrder.status || '').toLowerCase()] || updatedOrder.status;
                      replyText = preferEnglish
                        ? `✅ Added to your existing order #${updatedOrder.id} (no extra delivery charge!)\n${formatItemsReceiptEn(updItems)}\n💰 New Total: ৳${updatedOrder.total} (incl. ৳${updatedOrder.delivery || 0} delivery — Status: ${updatedOrder.status})`
                        : `✅ ধন্যবাদ ${cleanName}! আলাদা অর্ডার না করে আপনার আগের অর্ডার #${updatedOrder.id}-এই বাকি পণ্যটি যুক্ত করে দেওয়া হয়েছে (একটাই ডেলিভারি চার্জ)।\n${formatItemsReceiptBn(updItems)}\n💰 নতুন মোট বিল: ৳${updatedOrder.total} (ডেলিভারি ৳${updatedOrder.delivery || 0} সহ, স্ট্যাটাস: ${stBn})${mergedRes.downgradedForLimit ? '\nℹ️ মোট বিল অটো-এপ্রুভ লিমিটের বেশি হওয়ায় আমাদের টিম যাচাই করে কনফার্ম করবেন।' : ''}`;
                    }
                  }
                }

                if (!autoMergedIntoExisting) {
                  const sameCount = recent.filter((o) => (o.items || []).some((it) => resolvedItems.some((ri) => String(ri.id) === String(it.id)))).length;
                  const existingStBn = existingOrd ? (ORDER_STATUS_BN_MAP[String(existingOrd.status || '').toLowerCase()] || existingOrd.status) : '';
                  const existingRef = existingOrd?.id ? ` (আগের অর্ডার: #${existingOrd.id} — স্ট্যাটাস: ${existingStBn})` : '';
                  const cleanChatNotice = (rawMsg, fallbackBn) => String(rawMsg || fallbackBn)
                    .replace(/আপনার\s*ডিভাইস\s*থেকে/g, 'আপনার নম্বর থেকে')
                    .replace(/from\s+this\s+device/gi, 'from your number');
                  if (sameCount >= maxSameProd) {
                    fraudBlockedMsg = `${cleanChatNotice(fd.sameProductNoticeBn, 'আপনার নম্বর থেকে ইতিমধ্যে এই পণ্যটির একটি অর্ডার রয়েছে।')}${existingRef}`;
                  } else if (dayCount >= maxPerDay || orderIdentityIntel.isIdDailyLimitReached) {
                    fraudBlockedMsg = `${cleanChatNotice(fd.maxOrdersNoticeBn, 'আপনার আইডি বা নম্বর থেকে আজকের সর্বোচ্চ অর্ডার সীমা পূর্ণ হয়েছে।')}${existingRef}`;
                  }
                }
              }

              if (!autoMergedIntoExisting && fraudBlockedMsg) {
                orderAttemptBlocked = true;
                replyImageUrls = [];
                replyImageProdIds = [];
                replyText = fraudBlockedMsg;
              } else if (!autoMergedIntoExisting) {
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
                // Identity Anti-Fraud Override: If this Facebook/IG/TikTok/TG ID has a previous unreceived/returned order or Multi-SIM abuse, FORCE delivery charge advance!
                const forceIdentityAdvance = Boolean(orderIdentityIntel.mustRequireAdvance);
                const effectiveAdvanceRequired = Boolean(advPolicy.required || forceIdentityAdvance);
                const effectiveAdvanceAmount = effectiveAdvanceRequired ? Math.max(Number(advPolicy.advanceAmount || 0), delivery) : 0;
                const finalStatus = effectiveAdvanceRequired ? 'awaiting_advance' : (ver.status || 'pending');
                const finalPayment = effectiveAdvanceRequired ? 'advance_required' : (ver.payment || 'cash_on_delivery');
                const finalGeo = ver.geo || geoPreview;
                const newOrderId = 'DOT-' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
                const nowIso = new Date().toISOString();
                const lastInMsg = [...(thread.messages || [])].reverse().find((m) => m.direction === 'in');
                const cleanGiftNote = String(co.giftNote || co.gift_note || '').trim().slice(0, 600);
                createdOrder = addOrder({
                  id: newOrderId,
                  createdAt: nowIso,
                  status: finalStatus,
                  payment: finalPayment,
                  source: `omnichannel_${thread.channel}`,
                  giftNote: cleanGiftNote || undefined,
                  chatOrigin: {
                    channel: thread.channel,
                    externalUserId: thread.externalUserId,
                    businessConnectionId: thread.businessConnectionId || '',
                    customerLastInboundAt: lastInMsg?.at || nowIso,
                  },
                  customer: {
                    name: cleanName,
                    phone: cleanCoPhone,
                    address: finalGeo.normalizedAddress || cleanAddr,
                    rawAddress: cleanAddr,
                    area: finalGeo.area,
                    district: finalGeo.district || (finalGeo.area === 'inside' ? 'Dhaka' : ''),
                    thana: finalGeo.thana || '',
                    giftNote: cleanGiftNote || undefined,
                    note: `${cleanGiftNote ? `🎁 Gift Note: ${cleanGiftNote} · ` : ''}Created via Saika AI (${thread.channel.toUpperCase()})${approvedDiscount > 0 ? ` · Negotiated Discount: ৳${approvedDiscount}` : ''} · ${forceIdentityAdvance ? `Identity Shield: ${orderIdentityIntel.riskReasonsBn.join('; ')}` : (ver.verificationRecord?.reasonBn || '')}`,
                  },
                  items: resolvedItems,
                  itemsTotal,
                  delivery,
                  discount: approvedDiscount,
                  total,
                  advanceRequired: effectiveAdvanceRequired,
                  advanceAmount: effectiveAdvanceAmount,
                  saikaVerification: ver.verificationRecord,
                  identityTrustTier: orderIdentityIntel.trustTier,
                  history: [{
                    status: finalStatus,
                    at: nowIso,
                    by: finalStatus === 'confirmed' ? `Saika AI Auto-Approved (${thread.channel})` : (forceIdentityAdvance ? `Identity Shield Advance Hold (${thread.channel})` : `Saika AI (${thread.channel})`),
                    note: forceIdentityAdvance ? orderIdentityIntel.riskReasonsBn.join('; ') : (ver.verificationRecord?.reasonBn || ''),
                  }],
                });
                // Permanently remember this customer's Facebook/IG/TikTok/TG ID ↔ Name + Phone + Address for future 1-step repeat orders & fraud detection!
                try {
                  recordCustomerIdentity({
                    channel: thread.channel,
                    externalUserId: thread.externalUserId,
                    businessConnectionId: thread.businessConnectionId || '',
                    name: cleanName,
                    phone: cleanCoPhone,
                    address: finalGeo.normalizedAddress || cleanAddr,
                    area: finalGeo.area,
                    district: finalGeo.district || '',
                    thana: finalGeo.thana || '',
                    orderId: newOrderId,
                  });
                } catch (_) {}
                thread.customerPhone = cleanCoPhone;
                if (cleanName && cleanName !== 'Customer') thread.customerName = cleanName;
                replyImageUrls = [];
                replyImageProdIds = [];
                const isAutoApproved = finalStatus === 'confirmed';
                const addrDisplay = finalGeo.normalizedAddress || cleanAddr;
                const itemsSummaryShort = resolvedItems.map((i) => `${i.name} ×${i.qty}`).join(' + ');
                const delLabelEn = delivery === 0 ? 'FREE Delivery — Cash on Delivery' : `incl. ৳${delivery} delivery — Cash on Delivery`;
                const delLabelBn = delivery === 0 ? 'সম্পূর্ণ ফ্রি ডেলিভারি, ক্যাশ অন ডেলিভারি' : `ডেলিভারি ৳${delivery} সহ, ক্যাশ অন ডেলিভারি`;
                if (effectiveAdvanceRequired) {
                  const politePrefix = forceIdentityAdvance
                    ? `${preferEnglish ? orderIdentityIntel.politeReturnReminderEn : orderIdentityIntel.politeReturnReminderBn}\n\n`
                    : '';
                  replyText = preferEnglish
                    ? `${politePrefix}⚠️ Thank you ${cleanName}! Your order #${newOrderId} has been placed.\n${formatItemsReceiptEn(resolvedItems)}\n💰 Total: ৳${total} (Advance ৳${effectiveAdvanceAmount} required; remaining ৳${Math.max(0, total - effectiveAdvanceAmount)} COD)\n📍 Address: ${addrDisplay}`
                    : `${politePrefix}⚠️ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি গ্রহণ করা হয়েছে।\n🧾 অর্ডার আইডি: #${newOrderId}\n${formatItemsReceiptBn(resolvedItems)}\n💰 মোট বিল: ৳${total} (${delLabelBn})\n💳 কনফার্ম করার জন্য শুধু ৳${effectiveAdvanceAmount} অগ্রিম প্রযোজ্য (বাকি ৳${Math.max(0, total - effectiveAdvanceAmount)} হাতে পেয়ে দেবেন)।\n📍 ঠিকানা: ${addrDisplay}`;
                } else if (isAutoApproved) {
                  replyText = preferEnglish
                    ? `✅ Thank you ${cleanName}! Your order is verified & confirmed.\n🧾 Order ID: #${newOrderId}\n${formatItemsReceiptEn(resolvedItems)}\n💰 Total Payable: ৳${total} (${delLabelEn})\n📍 Address: ${addrDisplay}`
                    : `✅ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি সফলভাবে যাচাই ও কনফার্ম (Approved) হয়েছে।\n🧾 অর্ডার আইডি: #${newOrderId}\n${formatItemsReceiptBn(resolvedItems)}\n💰 মোট বিল: ৳${total} (${delLabelBn})\n📍 ঠিকানা: ${addrDisplay}`;
                } else {
                  replyText = preferEnglish
                    ? `✅ Thank you ${cleanName}! We received your order #${newOrderId} (Total ৳${total} — ${delLabelEn}).\n${formatItemsReceiptEn(resolvedItems)}\nOur team will review & dispatch shortly!\n📍 Address: ${addrDisplay}`
                    : `✅ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি গ্রহণ করা হয়েছে (ভেরিফিকেশন চলছে)।\n🧾 অর্ডার আইডি: #${newOrderId}\n${formatItemsReceiptBn(resolvedItems)}\n💰 মোট বিল: ৳${total} (${delLabelBn})\n📍 ঠিকানা: ${addrDisplay}`;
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
                    message: `${isAutoApproved ? '✅ [Auto-Approved]' : (ver.isHighRisk ? '🔴 [High-Risk Hold]' : '🛍️ [Pending Review]')} [${thread.channel.toUpperCase()}] #${newOrderId} (${itemsSummaryShort}, ৳${total}) · ${ver.verificationRecord?.reasonBn || ''}`,
                  });
                } catch (_) {}
              }
            }
          }
        }
      } else if (!createdOrder && !approvedOrder && !updatedOrder && !orderAttemptBlocked && /(?:অর্ডার(?:টি)?\s*(?:সফলভাবে\s*)?(?:কনফার্ম|এপ্রুভ|অ্যাপ্রুভ)\s*(?:হয়েছে|করা\s*হয়েছে|করে\s*দেওয়া\s*হলো|হয়ে\s*গেল)|স্ট্যাটাস\s*(?:একটু\s*পরেই\s*)?(?:কনফার্ম|এপ্রুভ)\s*দেখাবে|আপডেট\s*হতে\s*একটু\s*সময়\s*নিতে\s*পারে|order\s+(?:is\s+|has\s+been\s+)?(?:confirmed|approved))/i.test(replyText)) {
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
      if (incomingAudioUrl) {
        replyText = voiceTranscript
          ? (preferEnglish
            ? 'I received your voice message, but could not prepare a reliable answer just now. Please type your question here and I will help.'
            : 'আপনার ভয়েস মেসেজটি পেয়েছি, তবে নির্ভরযোগ্য উত্তর তৈরি করতে সমস্যা হয়েছে। প্রশ্নটি লিখে পাঠালে আমি সাহায্য করব।')
          : (preferEnglish
            ? 'Sorry, I could not make out that voice note clearly. Please type your question here, or send the voice message once more.'
            : 'আপনার ভয়েস মেসেজটি স্পষ্টভাবে বুঝতে পারিনি। অনুগ্রহ করে কথাটি লিখে পাঠাবেন, অথবা আরেকবার ভয়েস পাঠাবেন?');
      } else if (trackedOrder) {
        replyText = preferEnglish
          ? `Your order #${trackedOrder.id} status is "${trackedOrder.status}". Total payable (incl. delivery): ৳${trackedOrder.total}.`
          : `আপনার অর্ডার #${trackedOrder.id}-এর বর্তমান অবস্থা: ${trackedStatusBn}। ডেলিভারিসহ মোট বিল: ৳${trackedOrder.total}।`;
      } else if (/ডেলিভারি|delivery|charge|চার্জ/i.test(userText)) {
        replyText = preferEnglish
          ? `The standard delivery charge is ৳${delIn} inside Dhaka and ৳${delOut} outside Dhaka. Product offers may differ.`
          : `সাধারণ ডেলিভারি চার্জ ঢাকার ভেতরে ৳${delIn} এবং বাইরে ৳${delOut}। পণ্যের অফার অনুযায়ী চার্জ আলাদা হতে পারে।`;
      } else if (allActiveProducts.length > 0 && /দাম|কত|price|offer|অফার|বক্স|box|গিফট|gift|প্রোডাক্ট|product|ছবি|pic|photo|কম্বো|combo|আছে|পাওয়া/i.test(userText)) {
        // Smart Live Catalog Fallback: prefer real catalog.json products (avoid virtual landing duplicates with combo freeDelivery bleed!)
        const rawPool = rankedProducts.length > 0 ? rankedProducts : allActiveProducts;
        const realCatPool = rawPool.filter((p) => !String(p.id || '').startsWith('landing_') && !p.isLandingVirtual);
        const topProds = (realCatPool.length > 0 ? realCatPool : rawPool).slice(0, 3);
        const lines = topProds.map((p) => {
          const sp = Number(p.salePrice || p.price || 0);
          const cleanName = String(p.name || '').replace(/\s*\([^)]*$/, '').trim();
          const isRealFreeDel = Boolean(p.freeDelivery) && (!String(p.id || '').startsWith('landing_') || /combo|কম্বো|2\s*p/i.test(cleanName));
          const delTxt = isRealFreeDel ? 'সম্পূর্ণ ফ্রি ডেলিভারি' : `ডেলিভারি চার্জ ঢাকার ভেতরে ৳${delIn} ও বাইরে ৳${delOut}`;
          return `• ${cleanName}: ৳${sp} (${delTxt})`;
        });
        replyText = preferEnglish
          ? `Hello! Here are our current live offers:\n${lines.join('\n')}\nTo order right here, just share your Name, 11-digit Phone & Full Address!`
          : `আসসালামু আলাইকুম! আমাদের বর্তমান অফার প্রাইস:\n${lines.join('\n')}\nসম্পূর্ণ ক্যাশ অন ডেলিভারি! অর্ডার করতে আপনার নাম, মোবাইল নম্বর ও সম্পূর্ণ ঠিকানা লিখে পাঠিয়ে দিন।`;
        for (const tp of topProds.slice(0, 2)) {
          const rawImg = tp.image || (Array.isArray(tp.images) && tp.images[0]) || '';
          const rImg = resolvePublicImageUrl(rawImg, brand);
          if (rImg && !replyImageUrls.includes(rImg)) {
            replyImageUrls.push(rImg);
            replyImageProdIds.push(String(tp.id));
          }
        }
      } else {
        replyText = preferEnglish
          ? 'I could not verify an answer just now. Could you share the product name or clarify your question?'
          : 'এখন তথ্যটি যাচাই করতে পারিনি। কোন পণ্যের কথা বলছেন বা কী জানতে চান, একটু জানাবেন?';
      }
    }

    const recentBotTexts = (thread.messages || []).filter((m) => m && m.direction !== 'in').slice(-4).map((m) => m.text || '');
    const explicitLinkReq = /\b(?:link|url|website|product\s+page|page\s+link)\b|লিংক|ইউআরএল|ওয়েবসাইট|ওয়েবসাইট|প্রোডাক্ট\s*পেজের?\s*লিংক|পেজের?\s*লিংক/i.test(String(userText || voiceTranscript || ''));
    replyText = sanitizeAiSalesReply(replyText, {
      userText: `${cleanUserTurnText} ${voiceTranscript}`.trim(),
      mentionedProducts: [...(Array.isArray(discussedProducts) ? discussedProducts : []), ...lastDiscussedProds],
      allProducts: allActiveProducts,
      landings,
      recentBotReplies: recentBotTexts,
      delIn,
      delOut,
      explicitLinkAsk: explicitLinkReq,
      allowSingleBold: false,
    });
    if (!explicitLinkReq) {
      replyText = replyText
        .replace(/https?:\/\/[^\s)]+/gi, '')
        .replace(/^\s*🔗[^\n]*$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    if (replyImageUrls.length > 0) {
      // Messenger/Instagram reject .avif images! Convert .avif URLs to .jpg and attach 2nd color photo if available
      const upgradedImgs = [];
      for (const u of replyImageUrls) {
        const cleanU = String(u || '').replace(/\.avif(\?.*)?$/i, '.jpg$1');
        if (cleanU && !upgradedImgs.includes(cleanU)) upgradedImgs.push(cleanU);
      }
      if (upgradedImgs.length === 1 && replyImageProdIds[0]) {
        const matchedProd = (allActiveProducts || []).find((p) => String(p.id) === String(replyImageProdIds[0]));
        const extraImgs = Array.isArray(matchedProd?.images) ? matchedProd.images : [];
        for (const ei of extraImgs.slice(0, 2)) {
          const fullEi = String(ei || '').startsWith('http') ? ei : (ei ? `https://${brand.domain || 'metrroma.com'}${String(ei).startsWith('/') ? '' : '/'}${ei}` : '');
          const safeEi = fullEi.replace(/\.avif(\?.*)?$/i, '.jpg$1');
          if (safeEi && !upgradedImgs.includes(safeEi) && upgradedImgs.length < 2) upgradedImgs.push(safeEi);
        }
        // If still 1 photo and catalog has a sibling color/variant product (e.g. Black Box + Red Box), attach 2nd variant photo!
        if (upgradedImgs.length === 1 && matchedProd?.name) {
          const prefix2 = String(matchedProd.name).toLowerCase().split(/\s+/).slice(0, 2).join(' ');
          if (prefix2.length >= 5) {
            const sibling = (allActiveProducts || []).find((p) => (
              String(p.id) !== String(matchedProd.id)
              && String(p.name || '').toLowerCase().startsWith(prefix2)
              && !/combo|কম্বো|2\s*pc/i.test(String(p.name || ''))
            ));
            if (sibling) {
              const sibRaw = sibling.image || (Array.isArray(sibling.images) && sibling.images[0]) || '';
              const sibUrl = resolvePublicImageUrl(sibRaw, brand).replace(/\.avif(\?.*)?$/i, '.jpg$1');
              if (sibUrl && !upgradedImgs.includes(sibUrl)) upgradedImgs.push(sibUrl);
            }
          }
        }
      }
      replyImageUrls.splice(0, replyImageUrls.length, ...upgradedImgs);
    }

    return {
      reply: sanitizeOmniReplyText(replyText).slice(0, 1500),
      transcript: voiceTranscript,
      voiceInputUnderstood,
      imageUrl: replyImageUrls[0] || '',
      imageUrls: replyImageUrls,
      imageProdId: replyImageProdIds[0] || '',
      imageProdIds: replyImageProdIds,
      sentLinkIds: newlySentLinkIds,
      createdOrder,
      approvedOrder,
      updatedOrder,
      photoNotAvailable,
      photoNotAvailableSummary,
      discussedProduct: discussedProducts[discussedProducts.length - 1] || null,
      discussedProducts,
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
    adContext = null,
  }) {
    if (!externalUserId) return null;
    if (externalMsgId && isDuplicateExternalId(`${channel}:${externalMsgId}`)) return null;

    const cfg = getOmniConfig();
    const store = loadOmniStore();
    const threadId = `${channel}:${externalUserId}`;
    const nowIso = new Date().toISOString();
    let thread = store.threads.find((t) => t.id === threadId);

    // Smart "Order Later" Auto-Reminder: cancel old pending reminder if customer returned, or schedule new one!
    try {
      cancelPendingRemindersForUser(channel, externalUserId, 'customer_replied');
      const laterIntent = detectOrderLaterIntent(text, channel);
      if (laterIntent) {
        scheduleOrderReminder({
          channel,
          externalUserId,
          customerName: customerName || thread?.customerName || '',
          customerPhone: thread?.customerPhone || '',
          productName: thread?.lastDiscussedProductName || '',
          productId: thread?.lastDiscussedProductId || '',
          dueAt: laterIntent.dueAt,
          reasonText: text,
        });
      }
    } catch (_) {}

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
        customerName: resolvedName || (channel === 'telegram' ? `Telegram User` : channel === 'instagram' ? `Instagram User` : channel === 'tiktok' ? `TikTok User` : `Messenger User`),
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
    if (adContext) thread.adContext = adContext;

    // Auto-resume AI after staff inactivity window (default 30 min; set 0 to keep paused forever)
    const resumeMins = Number(cfg.staffTakeoverResumeMinutes ?? 30);
    if (thread.humanTakeover && thread.aiEnabled !== false && resumeMins > 0) {
      const lastStaffMs = new Date(thread.staffRepliedAt || thread.updatedAt || 0).getTime();
      if (!isNaN(lastStaffMs) && (Date.now() - lastStaffMs) >= resumeMins * 60 * 1000) {
        thread.humanTakeover = false;
      }
    }

    const cleanIncomingText = String(text || '').trim();
    const cleanIncomingImg = String(imageUrl || '').trim();
    const cleanIncomingAud = String(audioUrl || '').trim();
    const inMsg = {
      id: `omi_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      externalMsgId: externalMsgId || '',
      direction: 'in',
      senderType: 'customer',
      senderName: thread.customerName,
      text: cleanIncomingText || (cleanIncomingImg ? '📷 ছবি পাঠিয়েছেন' : (cleanIncomingAud ? '🎤 ভয়েস মেসেজ পাঠিয়েছেন' : '')),
      imageUrl: cleanIncomingImg,
      audioUrl: cleanIncomingAud,
      ...(adContext ? { adContext } : {}),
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
      const chLabel = channel === 'messenger' ? 'Facebook' : channel === 'instagram' ? 'Instagram' : channel === 'tiktok' ? 'TikTok' : 'Telegram';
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

    // Instant Marketing Opt-Out Handling ("STOP" / "বন্ধ") — zero spam risk!
    if (text && typeof marketingHooks?.isStopOptOutMessage === 'function' && marketingHooks.isStopOptOutMessage(text)) {
      try {
        marketingHooks.recordOptOut({ channel, externalUserId, phone: thread.customerPhone || '', reason: `Replied "${text}"` });
      } catch (_) {}
      const optReply = 'ধন্যবাদ! আপনার অ্যাকাউন্ট থেকে অফার ও মার্কেটিং মেসেজ বন্ধ করা হয়েছে। তবে যেকোনো প্রয়োজনে আপনি আমাদের মেসেজ করতে পারবেন। 🌸';
      const sendOpt = await sendChannelOutbound({
        channel,
        externalUserId: thread.externalUserId,
        text: optReply,
        cfg,
        businessConnectionId: thread.businessConnectionId || businessConnectionId || '',
      });
      const optStore = loadOmniStore();
      const optTh = optStore.threads.find((t) => t.id === threadId);
      if (optTh) {
        const atIso = new Date().toISOString();
        optTh.messages.push({
          id: `omo_${Date.now()}`,
          externalMsgId: sendOpt.externalMsgId || '',
          direction: 'out',
          senderType: 'system',
          senderName: 'Opt-Out Shield',
          text: optReply,
          delivered: Boolean(sendOpt.ok),
          at: atIso,
        });
        optTh.lastMessage = optReply;
        optTh.lastMessageAt = atIso;
        optTh.lastDirection = 'out';
        saveOmniStore(optStore);
      }
      return { threadId, inMsg, aiReplyMsg: { text: optReply } };
    }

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
        // and this turn did NOT create/approve/update an order, skip sending the outdated reply and immediately merge with the newer message!
        if (pendingOmniThreads.has(threadId) && !aiResult?.createdOrder && !aiResult?.approvedOrder && !aiResult?.updatedOrder) {
          const queued = pendingOmniThreads.get(threadId);
          pendingOmniThreads.set(threadId, mergePendingPayload({ text: turnText, imageUrl: turnImg, audioUrl: turnAudio, businessConnectionId: turnBizId }, queued));
          return null;
        }

        let replyText = typeof aiResult === 'string' ? aiResult : String(aiResult?.reply || '').trim();
        const voiceInputUnclear = Boolean(turnAudio && aiResult?.voiceInputUnderstood === false);
        const replyImageUrls = Array.isArray(aiResult?.imageUrls) && aiResult.imageUrls.length > 0
          ? aiResult.imageUrls
          : (typeof aiResult === 'object' && aiResult?.imageUrl ? [String(aiResult.imageUrl).trim()] : []);
        const replyImageUrl = replyImageUrls[0] || '';
        const voiceOnlyDetails = /(?:৳|টাকা|\bBDT\b|#(?:DOT-)?[A-Z0-9-]{4,}|অর্ডার|order|স্টক|stock|ডেলিভারি|delivery|ঠিকানা|address|পেন্ডিং|pending|tracking|ট্র্যাক)/i.test(replyText);
        const canGenerateVoiceReply = !voiceInputUnclear && replyText.length <= 240 && !voiceOnlyDetails && replyImageUrls.length === 0 && !aiResult?.createdOrder;

        // Use one reply format per turn: short voice turns may be audio-only; detailed replies stay text-only.
        let replyVoiceOut = null;
        let absReplyAudioUrl = '';
        if (canGenerateVoiceReply && typeof generateAutoVoice === 'function' && (channel === 'messenger' || channel === 'instagram') && replyText) {
          try {
            const priorAiMsgs = (curThread.messages || []).filter((m) => m && m.direction === 'out' && m.senderType === 'ai').length;
            replyVoiceOut = await generateAutoVoice({
              channel: 'omnichannel',
              format: 'mp3',
              userText: turnText || '',
              aiText: replyText,
              isFirstMessage: priorAiMsgs === 0,
              customerSentVoice: Boolean(turnAudio),
              orderCreated: Boolean(aiResult?.createdOrder),
            });
            if (replyVoiceOut && replyVoiceOut.ok && replyVoiceOut.url) {
              const brandUrl = String((typeof resolveStoreBrand === 'function' ? resolveStoreBrand()?.url : '') || '').replace(/\/+$/, '');
              absReplyAudioUrl = brandUrl ? `${brandUrl}${replyVoiceOut.url}` : '';
            }
          } catch (_) {}
        }

        const preferVoiceOnly = Boolean(replyVoiceOut?.ok && absReplyAudioUrl
          && !voiceInputUnclear
          && replyText.trim().length <= 240
          && !voiceOnlyDetails
          && replyImageUrls.length === 0
          && !aiResult?.createdOrder
          && (Boolean(turnAudio) || ['mirror_voice', 'welcome_hook'].includes(String(replyVoiceOut.reason || ''))));

        const sendRes = await sendChannelOutbound({
          channel,
          externalUserId: curThread.externalUserId,
          text: replyText,
          imageUrl: replyImageUrl,
          imageUrls: replyImageUrls,
          audioUrl: preferVoiceOnly ? absReplyAudioUrl : '',
          audioFilePath: preferVoiceOnly ? (replyVoiceOut?.filePath || '') : '',
          preferVoiceOnly,
          cfg,
          businessConnectionId: curThread.businessConnectionId || turnBizId || '',
        });
        const freshStore = loadOmniStore();
        const freshThread = freshStore.threads.find((t) => t.id === threadId);
        let savedObj = null;
        if (freshThread && (replyText || replyImageUrls.length > 0)) {
          // Persist customer's voice note transcript onto the latest incoming audio message so future turns & Admin Inbox remember it!
          if (aiResult?.transcript && turnAudio) {
            for (let mi = freshThread.messages.length - 1; mi >= Math.max(0, freshThread.messages.length - 5); mi--) {
              const cand = freshThread.messages[mi];
              if (cand && cand.direction === 'in' && cand.audioUrl) {
                cand.text = `🎤 ভয়েস: "${String(aiResult.transcript).trim().slice(0, 220)}"`;
                break;
              }
            }
          }
          const aiAt = new Date().toISOString();
          const answerSources = catalogSources(aiResult?.discussedProducts || []);
          try {
            if (replyText && !String(curThread.externalUserId || '').startsWith('sim_')) {
              recordQualityReply(getPersistentDataDirectory(), resolveStoreBrand().domain, {
                question: turnText || aiResult?.transcript || '', reply: replyText,
                products: aiResult?.discussedProducts || [], channel
              });
            }
          } catch (err) { console.error('[Saika quality] Recording failed:', err.message); }
          savedObj = {
            id: `oma_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            externalMsgId: sendRes.externalMsgId || '',
            direction: 'out',
            senderType: 'ai',
            senderName: 'Saika AI',
            answerSources,
            text: replyText,
            imageUrl: replyImageUrl,
            imageUrls: replyImageUrls,
            audioUrl: sendRes.audioOk ? (replyVoiceOut?.url || '') : '',
            audioDuration: replyVoiceOut?.durationSec || undefined,
            voiceReason: replyVoiceOut?.reason || undefined,
            audioDelivered: Boolean(sendRes.audioOk),
            audioDeliveryError: sendRes.audioError || '',
            delivered: Boolean(sendRes.ok),
            deliveryError: !sendRes.ok ? (sendRes.error || '') : (sendRes.audioError || ''),
            at: aiAt,
          };
          freshThread.messages.push(savedObj);
          if (curThread.customerPhone && !freshThread.customerPhone) freshThread.customerPhone = curThread.customerPhone;
          if (aiResult?.photoNotAvailable) {
            freshThread.lastDiscussedProductId = '';
            freshThread.lastDiscussedProductName = '';
            freshThread.lastDiscussedProducts = [];
            freshThread.lastPhotoUnavailableAt = aiAt;
            freshThread.lastPhotoUnavailableSummary = String(aiResult.photoNotAvailableSummary || '').slice(0, 140);
          } else if (Array.isArray(aiResult?.discussedProducts) && aiResult.discussedProducts.length > 0) {
            const latestP = aiResult.discussedProducts[aiResult.discussedProducts.length - 1];
            freshThread.lastDiscussedProductId = String(latestP.id);
            freshThread.lastDiscussedProductName = String(latestP.name || '');
            freshThread.lastDiscussedProducts = aiResult.discussedProducts.slice(-4).map((p) => ({ id: String(p.id), name: String(p.name || '') }));
            freshThread.lastPhotoUnavailableAt = '';
            freshThread.lastPhotoUnavailableSummary = '';
          } else if (aiResult?.discussedProduct?.id) {
            freshThread.lastDiscussedProductId = String(aiResult.discussedProduct.id);
            freshThread.lastDiscussedProductName = String(aiResult.discussedProduct.name || '');
            freshThread.lastPhotoUnavailableAt = '';
            freshThread.lastPhotoUnavailableSummary = '';
          }
          const sentIds = Array.isArray(aiResult?.imageProdIds) && aiResult.imageProdIds.length > 0
            ? aiResult.imageProdIds
            : (aiResult?.imageProdId ? [aiResult.imageProdId] : []);
          if (sentIds.length > 0) {
            const prevImgs = Array.isArray(freshThread.sentProductImageIds) ? [...freshThread.sentProductImageIds] : [];
            for (const sid of sentIds) {
              if (!prevImgs.includes(sid)) prevImgs.push(sid);
            }
            freshThread.sentProductImageIds = prevImgs.slice(-20);
          }
          if (Array.isArray(aiResult?.sentLinkIds) && aiResult.sentLinkIds.length > 0) {
            const prevLinks = Array.isArray(freshThread.sentProductLinkIds) ? [...freshThread.sentProductLinkIds] : [];
            for (const lid of aiResult.sentLinkIds) {
              if (!prevLinks.includes(lid)) prevLinks.push(lid);
            }
            freshThread.sentProductLinkIds = prevLinks.slice(-20);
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
        // Wait 4200ms when customer sends a photo without caption (so follow-up "এটা আছে?" merges into ONE reply!)
        const isCaptionlessImg = Boolean(mergedPayload.imageUrl && (!mergedPayload.text || MEDIA_PLACEHOLDER_RE.test(String(mergedPayload.text).trim())));
        const targetDebounceMs = isCaptionlessImg ? 4200 : 2200;
        const maxBatchMs = isCaptionlessImg ? 6500 : 4500;
        const waitMs = Math.max(250, Math.min(targetDebounceMs, maxBatchMs - elapsed));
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

  function buildOrderStatsMap() {
    const map = new Map();
    const allOrders = getOrders ? (getOrders() || []) : [];
    for (const o of allOrders) {
      const digits = String(o?.customer?.phone || '').replace(/\D/g, '');
      if (digits.length < 8) continue;
      const last10 = digits.slice(-10);
      let entry = map.get(last10);
      if (!entry) {
        entry = { orderCount: 0, deliveredCount: 0, cancelCount: 0 };
        map.set(last10, entry);
      }
      entry.orderCount++;
      const st = String(o.status || '').toLowerCase();
      if (st === 'delivered') entry.deliveredCount++;
      else if (st === 'cancelled' || st === 'return' || st === 'returned') entry.cancelCount++;
    }
    return map;
  }

  function lookupOrderStatsFast(orderStatsMap, phone) {
    const clean = cleanBDPhone(phone || '');
    if (!clean || clean.length < 8) return { orderCount: 0, deliveredCount: 0, cancelCount: 0 };
    return orderStatsMap.get(clean.slice(-10)) || { orderCount: 0, deliveredCount: 0, cancelCount: 0 };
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
    const mode = String(req.query['hub.mode'] || req.query['hub_mode'] || '');
    const token = String(req.query['hub.verify_token'] || req.query['hub_verify_token'] || '');
    const challenge = String(req.query['hub.challenge'] || req.query['hub_challenge'] || '');
    if (mode === 'subscribe' && token && token === cfg.verifyToken) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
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
        console.warn('[Meta Webhook] Rejected due to invalid X-Hub-Signature-256 HMAC');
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

          // Handle Official Meta Marketing Messages / Recurring Notifications Opt-In Token!
          if (ev.optin?.notification_messages_token) {
            try {
              marketingHooks?.recordMetaMarketingOptIn?.({
                channel,
                externalUserId: senderId,
                token: String(ev.optin.notification_messages_token),
                title: String(ev.optin.title || 'Offer Alerts'),
                frequency: String(ev.optin.notification_messages_frequency || 'DAILY'),
                expiresAt: ev.optin.token_expiry_timestamp ? new Date(Number(ev.optin.token_expiry_timestamp) * 1000).toISOString() : '',
              });
              const optStore = loadOmniStore();
              const optTh = optStore.threads.find((t) => t.id === `${channel}:${senderId}`);
              if (optTh) {
                optTh.messages.push({
                  id: `omopt_${Date.now()}`,
                  direction: 'in',
                  senderType: 'system',
                  senderName: 'Meta Marketing Opt-In',
                  text: '🔔 কাস্টমার অফার ও ডিসকাউন্ট অ্যালার্ট (Meta Marketing Messages) সাবস্ক্রাইব করেছেন!',
                  at: new Date().toISOString(),
                });
                saveOmniStore(optStore);
              }
            } catch (_) {}
            continue;
          }

          const referralKey = `${channel}:${senderId}`;
          const referral = metaAdContext(ev.referral || ev.message?.referral || ev.postback?.referral);
          if (referral) {
            const now = Date.now();
            for (const [key, value] of pendingMetaAds) if (now - value.at > 10 * 60 * 1000) pendingMetaAds.delete(key);
            pendingMetaAds.set(referralKey, referral);
          }
          const adContext = referral || pendingMetaAds.get(referralKey) || null;
          if (ev.message || ev.postback) pendingMetaAds.delete(referralKey);
          else if (referral) continue;

          // Handle Messenger Postbacks (e.g. "Get Started" / Quick Button tap)
          if (ev.postback && !ev.message) {
            const pbText = String(ev.postback.title || ev.postback.payload || 'Get Started').trim();
            const out = await processIncomingOmnichannelMessage({
              channel,
              externalUserId: senderId,
              text: adContext && /^(?:get started|শুরু করুন)$/i.test(pbText) ? "hello" : pbText,
              adContext,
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
              // Natural Secret Phrase trigger even from Facebook Page / Instagram mobile app!
              if (/(?:অর্ডার(?:টি)?\s*নোট\s*করা\s*হলো|অর্ডার\s*কনফার্ম\s*করা\s*হলো\s*✅)/i.test(echoText)) {
                extractAndCreateOrderFromThread({
                  threadId: echoThreadId,
                  channel,
                  extId: recipientId,
                  staffName: 'Page Inbox Staff',
                  sendConfirmToCustomer: false,
                }).catch((e) => console.error('[Omni Echo Auto-Order Error]', e?.message || e));
              }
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
            adContext,
            externalMsgId: msg.mid || '',
            skipDebounce: Boolean(isLocalTest || req.headers['x-sync-webhook']),
          });
          if (out) processed.push(out);
        }

        // Smart AI Comment Auto-Reply + Auto Private Inbox DM + Phone Privacy Shield + Auto-Like + Spam Hide (Facebook & Instagram!)
        const changes = Array.isArray(entry.changes) ? entry.changes : [];
        for (const ch of changes) {
          const val = ch?.value;
          // Facebook Page feed comment
          if (channel === 'messenger' && ch?.field === 'feed' && val?.item === 'comment' && val?.verb === 'add' && val?.comment_id) {
            console.log(`[Meta Feed Webhook] Comment ${val.comment_id} on ${val.post_id}: "${String(val.message || '').slice(0, 60)}"`);
            const cOut = await commentEngine.handleIncomingMetaComment({
              channel: 'messenger',
              postId: String(val?.post_id || ''),
              commentId: String(val?.comment_id || ''),
              parentId: String(val?.parent_id || ''),
              commenterId: String(val?.from?.id || ''),
              commenterName: String(val?.from?.name || ''),
              commentText: String(val?.message || ''),
              omniCfg: cfg,
              simulate: Boolean(isLocalTest),
            });
            if (cOut && !cOut.skipped) processed.push(cOut);
          }
          // Instagram post comment
          if (channel === 'instagram' && ch?.field === 'comments' && val?.id) {
            const cOut = await commentEngine.handleIncomingMetaComment({
              channel: 'instagram',
              postId: String(val?.media?.id || ''),
              commentId: String(val?.id || ''),
              parentId: String(val?.parent_id || ''),
              commenterId: String(val?.from?.id || ''),
              commenterName: String(val?.from?.username || val?.from?.name || ''),
              commentText: String(val?.text || ''),
              omniCfg: cfg,
              simulate: Boolean(isLocalTest),
            });
            if (cOut && !cOut.skipped) processed.push(cOut);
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
  // 2C. TIKTOK BUSINESS MESSAGING WEBHOOK (DM Auto-Reply + Verification!)
  // =========================================================================
  app.get('/api/webhooks/tiktok', async (req, res) => {
    const challenge = req.query?.challenge || req.query?.['hub.challenge'] || '';
    if (challenge) return res.status(200).send(String(challenge));

    const authCode = String(req.query?.auth_code || '').trim();
    const ttCode = String(req.query?.code || '').trim();
    const cfg = getOmniConfig();
    const appId = String(cfg.tiktok?.appId || '7721930038869786631').trim();
    const appSecret = String(cfg.tiktok?.appSecret || '').trim();

    // 1. Advertiser OAuth callback (?auth_code=...) -> Ads Reporting & Pixel API token
    if (authCode && appId && appSecret) {
      try {
        const r = await fetch('https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ app_id: appId, secret: appSecret, auth_code: authCode }),
        });
        const j = await r.json().catch(() => ({}));
        const token = j?.data?.access_token || '';
        const advIds = Array.isArray(j?.data?.advertiser_ids) ? j.data.advertiser_ids : [];
        if (token) {
          saveOmniConfigPatch({
            tiktok: {
              ...(cfg.tiktok || {}),
              advertiserAccessToken: token,
              advertiserIds: advIds,
              accessToken: cfg.tiktok?.accessToken || token,
            },
          });
          // Also save into Ads Sync Config for automatic TikTok daily ad spend sync!
          try {
            const st = getSettings() || {};
            const ac = st.adsSyncConfig || {};
            const existing = Array.isArray(ac.tiktokAccounts) ? ac.tiktokAccounts : [];
            const advId = String(advIds[0] || cfg.tiktok?.businessId || '');
            const nextList = advId
              ? [
                  ...existing.filter((x) => String(x.advertiserId) !== advId),
                  { id: `tt_${advId}`, label: 'TikTok Ads Account', advertiserId: advId, accessToken: token },
                ]
              : existing;
            saveSettings({ ...st, adsSyncConfig: { ...ac, tiktokAccounts: nextList } });
          } catch (_) {}
          return res.status(200).send(`<html><body style="font-family:sans-serif;background:#0e0b19;color:#fff;padding:40px;text-align:center;">
            <h2 style="color:#34d399;">✅ TikTok Advertiser Connected Successfully!</h2>
            <p>Advertiser IDs: <strong>${advIds.join(', ') || 'Authorized'}</strong></p>
            <p style="color:#94a3b8;">Access Token automatically saved to METRROMA Admin. You can close this tab now.</p>
          </body></html>`);
        }
        return res.status(200).send(`<html><body style="font-family:sans-serif;background:#0e0b19;color:#fca5a5;padding:40px;text-align:center;">
          <h2>⚠️ TikTok Advertiser Auth Response</h2>
          <pre style="text-align:left;max-width:640px;margin:20px auto;background:#1a152e;padding:16px;border-radius:10px;overflow:auto;">${JSON.stringify(j, null, 2)}</pre>
        </body></html>`);
      } catch (e) {
        return res.status(500).send(`OAuth error: ${e?.message || e}`);
      }
    }

    // 2. TikTok Account Holder OAuth callback (?code=...) -> Business Account DM & Comments token
    if (ttCode && appId && appSecret) {
      try {
        const redirectUri = `https://${req.get('host') || 'metrroma.com'}/api/webhooks/tiktok`;
        const r = await fetch('https://business-api.tiktok.com/open_api/v1.3/tt_user/oauth2/token/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: appId,
            client_secret: appSecret,
            grant_type: 'authorization_code',
            auth_code: ttCode,
            redirect_uri: redirectUri,
          }),
        });
        const j = await r.json().catch(() => ({}));
        const token = j?.data?.access_token || '';
        const openId = j?.data?.open_id || j?.data?.business_id || '';
        if (token) {
          saveOmniConfigPatch({
            tiktok: {
              ...(cfg.tiktok || {}),
              enabled: true,
              aiAutoReply: true,
              accessToken: token,
              businessId: openId || cfg.tiktok?.businessId || '',
              connectedAt: new Date().toISOString(),
            },
          });
          return res.status(200).send(`<html><body style="font-family:sans-serif;background:#0e0b19;color:#fff;padding:40px;text-align:center;">
            <h2 style="color:#34d399;">✅ TikTok Business Account DM Connected!</h2>
            <p>Business ID: <strong>${openId || cfg.tiktok?.businessId || 'Linked'}</strong></p>
            <p style="color:#94a3b8;">Access Token automatically saved to METRROMA Admin. Refresh your Admin Inbox now!</p>
          </body></html>`);
        }
        return res.status(200).send(`<html><body style="font-family:sans-serif;background:#0e0b19;color:#fca5a5;padding:40px;text-align:center;">
          <h2>⚠️ TikTok Account Auth Response</h2>
          <pre style="text-align:left;max-width:640px;margin:20px auto;background:#1a152e;padding:16px;border-radius:10px;overflow:auto;">${JSON.stringify(j, null, 2)}</pre>
        </body></html>`);
      } catch (e) {
        return res.status(500).send(`OAuth error: ${e?.message || e}`);
      }
    }

    return res.status(200).json({ ok: true, channel: 'tiktok' });
  });

  app.post('/api/webhooks/tiktok', async (req, res) => {
    const cfg = getOmniConfig();
    const isLocalTest = Boolean(req.headers['x-local-webhook-test']);
    const body = req.body || {};

    if (body.challenge && !body.event && !body.content) {
      return res.status(200).json({ challenge: body.challenge });
    }

    if (!isLocalTest && cfg.tiktok?.appSecret) {
      const rawSig = String(req.headers['tiktok-signature'] || req.headers['x-tiktok-signature'] || '');
      if (rawSig) {
        const rawPayload = Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(JSON.stringify(body), 'utf8');
        const sigMatch = rawSig.match(/s=([a-f0-9]+)/i);
        const tsMatch = rawSig.match(/t=(\d+)/i);
        const providedHex = sigMatch ? sigMatch[1] : rawSig.replace(/^sha256=/i, '');
        const signedBase = tsMatch ? `${tsMatch[1]}.${rawPayload.toString('utf8')}` : rawPayload.toString('utf8');
        const expectedHex = createHmac('sha256', cfg.tiktok.appSecret).update(signedBase).digest('hex');
        const a = Buffer.from(providedHex, 'utf8');
        const b = Buffer.from(expectedHex, 'utf8');
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          console.warn('[TikTok Webhook] Invalid HMAC signature rejected');
          return res.status(403).json({ error: 'Invalid TikTok signature' });
        }
      }
    }

    const runTikTokInbound = async () => {
      let contentObj = body.content;
      if (typeof contentObj === 'string') {
        try { contentObj = JSON.parse(contentObj); } catch (_) { contentObj = {}; }
      }
      const ev = contentObj && typeof contentObj === 'object' ? contentObj : body;
      const evType = String(body.event || ev.event_type || ev.type || '').toLowerCase();
      if (evType && !/im_receive_msg|direct_message|message|dm/.test(evType)) return null;

      const senderId = String(ev.from_user?.id || ev.sender_id || ev.from || ev.user_open_id || '').trim();
      const conversationId = String(ev.conversation_id || ev.conversationId || senderId || '').trim();
      if (!conversationId) return null;
      if (cfg.tiktok?.businessId && senderId && senderId === cfg.tiktok.businessId) return null;

      const msgText = String(ev.text?.body || ev.text || ev.message?.text || ev.content?.text || '').trim();
      const imgUrl = String(ev.image?.url || ev.image_url || ev.media?.url || '').trim();
      const msgId = String(ev.message_id || ev.msg_id || body.event_id || `tk_${conversationId}_${Date.now()}`).trim();
      const senderName = String(ev.from_user?.display_name || ev.from_user?.username || ev.sender_name || '').trim();
      const senderHandle = ev.from_user?.username ? `@${String(ev.from_user.username).replace(/^@/, '')}` : '';

      if (!msgText && !imgUrl) return null;
      console.log(`[TikTok Webhook] Incoming from ${senderName || conversationId}: "${msgText.slice(0, 70)}"`);

      return processIncomingOmnichannelMessage({
        channel: 'tiktok',
        externalUserId: conversationId,
        customerName: senderName,
        customerHandle: senderHandle,
        text: msgText || '📷 Photo',
        imageUrl: imgUrl,
        externalMsgId: msgId,
        skipDebounce: Boolean(isLocalTest || req.headers['x-sync-webhook']),
      });
    };

    if (!isLocalTest && !req.headers['x-sync-webhook']) {
      res.status(200).json({ ok: true });
      runTikTokInbound().catch((err) => console.error('[TikTok Webhook Async Error]:', err?.message || err));
      return;
    }

    const out = await runTikTokInbound();
    return res.status(200).json({ ok: true, processed: Boolean(out) });
  });

  // =========================================================================
  // 2D. IMO ANDROID NOTIFICATION WEBHOOK BRIDGE (AutoResponder / MacroDroid -> Saika AI!)
  // =========================================================================
  app.get('/api/webhooks/imo', (_req, res) => {
    res.status(200).json({ ok: true, channel: 'imo', mode: 'android_notification_bridge' });
  });

  app.post('/api/webhooks/imo', async (req, res) => {
    try {
      const cfg = getOmniConfig();
      const imoCfg = cfg.imo || { enabled: true, aiAutoReply: true, bridgeSecret: '' };
      if (!imoCfg.enabled) {
        return res.status(200).json({ ok: true, replies: [] });
      }
      const providedSecret = String(req.query?.secret || req.headers['x-imo-secret'] || req.body?.secret || '').trim();
      if (imoCfg.bridgeSecret && providedSecret !== imoCfg.bridgeSecret) {
        return res.status(403).json({ ok: false, error: 'Invalid imo bridge secret', replies: [] });
      }

      const b = req.body || {};
      // Supports BOTH AutoResponder ({ query: { sender, message } }) AND MacroDroid/Generic ({ sender, message/text })
      const senderRaw = String(b.query?.sender || b.sender || b.from || b.phone || b.name || '').trim();
      const msgText = String(b.query?.message || b.message || b.text || b.body || '').trim();
      if (!senderRaw || !msgText) {
        return res.status(200).json({ ok: true, replies: [] });
      }

      const senderKey = senderRaw.toLowerCase().replace(/[^a-z0-9+]/g, '').slice(0, 48) || `imo_${Date.now()}`;
      const out = await processIncomingOmnichannelMessage({
        channel: 'imo',
        externalUserId: senderKey,
        customerName: senderRaw,
        text: msgText,
        externalMsgId: `imo_${senderKey}_${Date.now()}`,
        skipDebounce: true,
      });

      // Extract the latest Saika AI reply generated for this thread
      let replyText = '';
      if (out?.replyText) {
        replyText = String(out.replyText).trim();
      } else {
        const store = loadOmniStore();
        const thr = (store.threads || []).find((t) => t.channel === 'imo' && t.externalUserId === senderKey);
        const lastAi = thr ? [...(thr.messages || [])].reverse().find((m) => m.from === 'ai' || m.sender === 'ai') : null;
        if (lastAi && (Date.now() - new Date(lastAi.at || lastAi.createdAt || 0).getTime() < 20000)) {
          replyText = String(lastAi.text || '').trim();
        }
      }

      return res.status(200).json({
        ok: true,
        reply: replyText,
        replies: replyText ? [{ message: replyText }] : [],
      });
    } catch (e) {
      console.error('[imo Bridge Error]:', e?.message || e);
      return res.status(200).json({ ok: false, replies: [] });
    }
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
        tiktokUrl: `${baseUrl}/api/webhooks/tiktok`,
        verifyToken: cfg.verifyToken,
      },
      channelHealth: {
        whatsapp: { connected: Boolean(waLive?.connected || waLive?.status === 'connected'), label: waLive?.connected ? 'Connected (Baileys)' : 'Not Connected' },
        web_chat: { connected: true, label: 'Always Online' },
        telegram: { connected: Boolean(cfg.telegram.enabled && cfg.telegram.botToken), label: cfg.telegram.botUsername ? `@${cfg.telegram.botUsername}` : (cfg.telegram.botToken ? 'Configured' : 'Not Connected') },
        messenger: { connected: Boolean(cfg.messenger.enabled && cfg.messenger.pageAccessToken), label: cfg.messenger.pageName || (cfg.messenger.pageAccessToken ? 'Configured' : 'Not Connected'), lastHealthOk: cfg.messenger.lastHealthOk, lastHealthError: cfg.messenger.lastHealthError },
        instagram: { connected: Boolean(cfg.instagram.enabled && (cfg.instagram.accessToken || cfg.messenger.pageAccessToken)), label: cfg.instagram.igUsername ? `@${cfg.instagram.igUsername}` : ((cfg.instagram.accessToken || cfg.messenger.pageAccessToken) ? 'Configured' : 'Not Connected'), lastHealthOk: cfg.instagram.lastHealthOk, lastHealthError: cfg.instagram.lastHealthError },
        tiktok: { connected: Boolean(cfg.tiktok.enabled && cfg.tiktok.accessToken && cfg.tiktok.businessId), label: cfg.tiktok.username ? `@${cfg.tiktok.username}` : (cfg.tiktok.accessToken ? 'Configured' : 'Not Connected'), lastHealthOk: cfg.tiktok.lastHealthOk, lastHealthError: cfg.tiktok.lastHealthError },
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

  // Smart Comment AI & Comment-to-DM Dashboard APIs
  app.get('/api/admin/omnichannel/comments/status', adminAuth, (_req, res) => {
    try {
      const config = commentEngine.getCommentConfig();
      const analytics = commentEngine.getCommentAnalytics();
      const logs = commentEngine.loadCommentLogs().slice(0, 50);
      const activeProducts = (getCatalog()?.products || [])
        .filter((p) => p && !p.archived && p.status !== 'draft' && !p.soldOut)
        .slice(0, 120)
        .map((p) => ({ id: p.id, name: p.name, price: Number(p.salePrice || p.price || 0) }));
      res.json({ ok: true, config, analytics, logs, activeProducts });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load comment automation status' });
    }
  });

  app.put('/api/admin/omnichannel/comments/config', adminAuth, (req, res) => {
    try {
      const next = commentEngine.saveCommentConfigPatch(req.body || {});
      res.json({ ok: true, config: next });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to save comment automation config' });
    }
  });

  app.post('/api/admin/omnichannel/comments/poll-now', adminAuth, async (_req, res) => {
    try {
      const out = await commentEngine.pollRecentFacebookComments({ maxAgeHours: 48 });
      res.json({ ...out, analytics: commentEngine.getCommentAnalytics() });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Comment poll failed' });
    }
  });

  app.post('/api/admin/omnichannel/comments/simulate', adminAuth, async (req, res) => {
    try {
      const cfg = getOmniConfig();
      const body = req.body || {};
      const out = await commentEngine.handleIncomingMetaComment({
        channel: body.channel === 'instagram' ? 'instagram' : 'messenger',
        postId: String(body.postId || 'sim_post_1'),
        commentId: `sim_cmt_${Date.now()}`,
        commenterId: 'sim_user_1',
        commenterName: String(body.commenterName || 'টেস্ট কাস্টমার'),
        commentText: String(body.commentText || 'দাম কত?'),
        postCaptionOverride: String(body.postCaption || ''),
        omniCfg: cfg,
        simulate: true,
      });
      res.json({ ok: true, result: out, analytics: commentEngine.getCommentAnalytics() });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Comment simulation failed' });
    }
  });

  // TikTok Business Messaging API Health Check & Save
  app.post('/api/admin/omnichannel/tiktok/test', adminAuth, async (req, res) => {
    try {
      const cfg = getOmniConfig();
      const tk = {
        ...cfg.tiktok,
        ...(req.body || {}),
      };
      const businessId = String(tk.businessId || '').trim();
      const accessToken = String(tk.accessToken || '').trim();
      if (!businessId || !accessToken) {
        return res.status(400).json({ error: 'TikTok Business Account ID এবং Business Access Token দিন' });
      }
      const r = await fetch(`https://business-api.tiktok.com/open_api/v1.3/business/get/?business_id=${encodeURIComponent(businessId)}&fields=${encodeURIComponent('["username","display_name"]')}`, {
        headers: { 'Access-Token': accessToken },
      });
      const j = await r.json().catch(() => ({}));
      const ok = r.ok && j.code === 0;
      const username = String(j?.data?.username || tk.username || '').trim();
      const next = saveOmniConfigPatch({
        tiktok: {
          ...tk,
          enabled: ok ? true : Boolean(tk.enabled),
          businessId,
          accessToken,
          username,
          lastHealthCheckAt: new Date().toISOString(),
          lastHealthOk: ok,
          lastHealthError: ok ? '' : String(j?.message || `TikTok HTTP ${r.status}`),
        },
      });
      res.json({ ok, username, error: ok ? '' : (j?.message || `TikTok HTTP ${r.status}`), config: next });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'TikTok connection test failed' });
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
      // Kick off background sync of historical Messenger & Instagram conversations cleanly!
      if (report.messenger?.ok || report.instagram?.ok) {
        syncMetaConversationsHistory({ maxPages: 4, messagesPerThread: 20 }).catch(() => {});
      }
      res.json({ ok: Boolean(report.messenger?.ok || report.instagram?.ok), report, config: updated });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Meta health check failed' });
    }
  });

  /**
   * Full Meta Graph API Historical Inbox Sync (Facebook Messenger + Instagram DMs)
   * Pulls existing conversations & message history from connected Facebook Page / IG Business Account
   * directly into omnichannel_inbox.json so ALL past & active customer messages appear in Total Message Dashboard
   * AND are immediately reachable for Marketing Campaigns & Customer Identity Memory!
   */
  let metaHistorySyncBusy = false;
  async function syncMetaConversationsHistory({ maxPages = 6, messagesPerThread = 25 } = {}) {
    if (metaHistorySyncBusy) return { ok: true, busy: true, message: 'Sync already in progress' };
    metaHistorySyncBusy = true;
    try {
      const cfg = getOmniConfig();
      const fbToken = String(cfg?.messenger?.pageAccessToken || '').trim();
      const fbPageId = String(cfg?.messenger?.pageId || 'me').trim();
      const igToken = String(cfg?.instagram?.accessToken || fbToken || '').trim();
      const igId = String(cfg?.instagram?.igAccountId || '').trim();
      if (!fbToken && !igToken) {
        return { ok: false, error: 'Facebook বা Instagram Access Token সেট করা নেই (Channel Setup → Facebook/Instagram)' };
      }

      const store = loadOmniStore();
      let syncedThreads = 0;
      let syncedMessages = 0;
      const errors = [];

      const syncPlatform = async (platformName, targetNode, token, selfIds) => {
        if (!token) return;
        const fields = encodeURIComponent(`id,updated_time,participants,messages.limit(${messagesPerThread}){id,message,from,created_time,attachments{image_data,mime_type,file_url,video_data}}`);
        let nextUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(targetNode)}/conversations?platform=${platformName}&limit=25&fields=${fields}&access_token=${encodeURIComponent(token)}`;
        let pageCount = 0;

        while (nextUrl && pageCount < maxPages) {
          pageCount++;
          const r = await fetch(nextUrl);
          const j = await r.json().catch(() => ({}));
          if (!r.ok) {
            errors.push(`${platformName}: ${j?.error?.message || `HTTP ${r.status}`}`);
            break;
          }
          const convs = Array.isArray(j.data) ? j.data : [];
          for (const conv of convs) {
            const participants = Array.isArray(conv?.participants?.data) ? conv.participants.data : [];
            const customerPart = participants.find((p) => p?.id && !selfIds.has(String(p.id))) || participants[0];
            if (!customerPart?.id) continue;
            const extId = String(customerPart.id).trim();
            const threadId = `${platformName}:${extId}`;
            const custName = String(customerPart.name || customerPart.username || 'Customer').trim();

            let th = store.threads.find((t) => t.id === threadId);
            const nowIso = new Date().toISOString();
            if (!th) {
              th = {
                id: threadId,
                channel: platformName,
                externalUserId: extId,
                customerName: custName,
                customerHandle: customerPart.username ? `@${customerPart.username}` : '',
                customerPhone: '',
                avatarUrl: '',
                aiEnabled: true,
                humanTakeover: false,
                assignedAgent: '',
                staffNote: '',
                unreadCount: 0,
                lastMessage: '',
                lastMessageAt: conv.updated_time ? new Date(conv.updated_time).toISOString() : nowIso,
                lastDirection: 'in',
                messages: [],
                createdAt: conv.updated_time ? new Date(conv.updated_time).toISOString() : nowIso,
                updatedAt: conv.updated_time ? new Date(conv.updated_time).toISOString() : nowIso,
              };
              store.threads.push(th);
            } else if (custName && (th.customerName === 'Customer' || th.customerName === 'Facebook Customer' || !th.customerName)) {
              th.customerName = custName;
            }

            const existingIds = new Set((th.messages || []).map((m) => String(m.externalMsgId || '')).filter(Boolean));
            const rawMsgs = Array.isArray(conv?.messages?.data) ? [...conv.messages.data].reverse() : [];
            let addedHere = 0;

            for (const rm of rawMsgs) {
              const mid = String(rm?.id || '').trim();
              if (!mid || existingIds.has(mid)) continue;
              const fromId = String(rm?.from?.id || '').trim();
              const isOut = Boolean(fromId && selfIds.has(fromId));
              const atIso = rm?.created_time ? new Date(rm.created_time).toISOString() : nowIso;
              let text = String(rm?.message || '').trim();
              let imageUrl = '';
              let audioUrl = '';
              const atts = Array.isArray(rm?.attachments?.data) ? rm.attachments.data : [];
              for (const att of atts) {
                if (!imageUrl && att?.image_data?.url) imageUrl = String(att.image_data.url);
                else if (!imageUrl && att?.mime_type?.startsWith('image/') && att?.file_url) imageUrl = String(att.file_url);
                else if (!audioUrl && att?.mime_type?.startsWith('audio/') && att?.file_url) audioUrl = String(att.file_url);
              }
              if (!text && imageUrl) text = '📷 ছবি';
              else if (!text && audioUrl) text = '🎤 ভয়েস মেসেজ';
              else if (!text && atts.length > 0) text = '📎 অ্যাটাচমেন্ট';
              if (!text && !imageUrl && !audioUrl) continue;

              // Auto-extract BD phone number from customer messages so Orders & WhatsApp Bridge link automatically!
              if (!isOut && !th.customerPhone && text) {
                const phMatch = text.replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).match(/(?:\+?88)?(01[3-9]\d{8})/);
                if (phMatch && phMatch[1]) th.customerPhone = cleanBDPhone(phMatch[1]);
              }

              th.messages.push({
                id: `oms_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                externalMsgId: mid,
                direction: isOut ? 'out' : 'in',
                senderType: isOut ? 'staff' : 'customer',
                senderName: isOut ? (rm?.from?.name || 'Page Staff') : (rm?.from?.name || th.customerName),
                text,
                imageUrl,
                audioUrl,
                delivered: true,
                at: atIso,
              });
              existingIds.add(mid);
              addedHere++;
              syncedMessages++;
            }

            if (addedHere > 0 || th.messages.length > 0) {
              th.messages.sort((a, b) => new Date(a.at || 0).getTime() - new Date(b.at || 0).getTime());
              if (th.messages.length > 120) th.messages = th.messages.slice(-120);
              const lastM = th.messages[th.messages.length - 1];
              if (lastM) {
                th.lastMessage = lastM.text || (lastM.imageUrl ? '📷 Image' : '');
                th.lastMessageAt = lastM.at || th.lastMessageAt;
                th.lastDirection = lastM.direction || 'in';
                th.updatedAt = lastM.at || th.updatedAt;
              }
            }
            syncedThreads++;
          }
          nextUrl = j?.paging?.next || '';
        }
      };

      const selfIds = new Set([fbPageId, igId].filter((x) => x && x !== 'me'));
      if (fbToken) {
        // Resolve exact numeric Page ID if 'me' was stored
        if (fbPageId === 'me') {
          try {
            const meR = await fetch(`https://graph.facebook.com/v21.0/me?fields=id&access_token=${encodeURIComponent(fbToken)}`);
            const meD = await meR.json().catch(() => ({}));
            if (meD?.id) selfIds.add(String(meD.id));
          } catch (_) {}
        }
        await syncPlatform('messenger', fbPageId, fbToken, selfIds);
      }
      if (igToken && (igId || cfg?.instagram?.enabled)) {
        await syncPlatform('instagram', fbPageId || 'me', igToken, selfIds);
      }

      store.threads.sort((a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime());
      saveOmniStore(store);

      return {
        ok: true,
        syncedThreads,
        syncedMessages,
        totalThreadsNow: store.threads.length,
        errors,
      };
    } catch (err) {
      return { ok: false, error: err?.message || 'Meta history sync failed' };
    } finally {
      metaHistorySyncBusy = false;
    }
  }

  // 1-Click Admin Endpoint: Sync ALL Facebook Messenger & Instagram Conversations from Meta!
  app.post('/api/admin/omnichannel/meta/sync-history', adminAuth, async (req, res) => {
    try {
      const maxPages = Math.max(1, Math.min(12, Number(req.body?.maxPages) || 6));
      const out = await syncMetaConversationsHistory({ maxPages, messagesPerThread: 25 });
      if (!out.ok) return res.status(400).json(out);
      res.json(out);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Sync failed' });
    }
  });

  // Auto-sync historical Messenger/IG conversations once on boot if Page is connected & inbox is sparse!
  const bootSyncTimer = setTimeout(() => {
    try {
      const cfg = getOmniConfig();
      if (!cfg?.messenger?.pageAccessToken && !cfg?.instagram?.accessToken) return;
      const st = loadOmniStore();
      const fbCount = (st.threads || []).filter((t) => t.channel === 'messenger' || t.channel === 'instagram').length;
      if (fbCount < 20) {
        syncMetaConversationsHistory({ maxPages: 6, messagesPerThread: 25 })
          .then((r) => {
            if (r?.ok) console.log(`[Omnichannel Meta Sync] Auto-synced ${r.syncedThreads} FB/IG thread(s), ${r.syncedMessages} new message(s).`);
          })
          .catch(() => {});
      }
    } catch (_) {}
  }, 8000);
  if (typeof bootSyncTimer.unref === 'function') bootSyncTimer.unref();

  // Short 4-second cache for WhatsApp inbox threads so rapid admin polling never re-parses multi-MB wa_messages.json simultaneously
  let cachedWaThreadsAt = 0;
  let cachedWaThreadsList = [];
  function getWaInboxThreadsCached() {
    const now = Date.now();
    if (now - cachedWaThreadsAt < 4000 && Array.isArray(cachedWaThreadsList)) return cachedWaThreadsList;
    cachedWaThreadsList = getWaInboxThreads ? (getWaInboxThreads() || []) : [];
    cachedWaThreadsAt = now;
    return cachedWaThreadsList;
  }

  // Unified Inbox List (Merges Messenger + Instagram + Telegram + WhatsApp + Web Chat — O(1) order lookup, zero event-loop blocking!)
  app.get('/api/admin/omnichannel/inbox', adminAuth, (req, res) => {
    try {
      const channelFilter = String(req.query.channel || 'all').toLowerCase();
      const statusFilter = String(req.query.status || 'all').toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();
      const cfg = getOmniConfig();
      const omniStore = loadOmniStore();
      const orderStatsMap = buildOrderStatsMap();
      const merged = [];

      // 1. Messenger / Instagram / Telegram / TikTok threads
      for (const t of omniStore.threads || []) {
        const ordInfo = lookupOrderStatsFast(orderStatsMap, t.customerPhone);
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

      // 2. WhatsApp threads (live bridge from Baileys inbox, cached 4s)
      try {
        const waThreads = getWaInboxThreadsCached();
        for (const wt of waThreads) {
          const phone = String(wt.phone || '').trim();
          if (!phone) continue;
          const ordInfo = lookupOrderStatsFast(orderStatsMap, phone);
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
          const ordInfo = lookupOrderStatsFast(orderStatsMap, ws.visitorPhone);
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
        tiktok: 0,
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

      res.json({ threads: filtered.slice(0, 400), counts });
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
        const identityIntel = resolveCustomerIdentityIntelligence({ channel: 'whatsapp', externalUserId: waJid || extId, phone: extId, orders: getOrders ? (getOrders() || []) : [] });
        return res.json({
          thread: {
            id: threadId,
            channel: 'whatsapp',
            externalUserId: extId,
            remoteJid: waJid,
            customerName: identityIntel.savedName || extId,
            customerPhone: identityIntel.savedPhone || extId,
            aiEnabled: getOmniConfig().whatsapp.aiAutoReply !== false && !waPaused,
            humanTakeover: waPaused,
            staffNote: '',
          },
          messages,
          identityIntel,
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
        const identityIntel = resolveCustomerIdentityIntelligence({ channel: 'web_chat', externalUserId: ws.visitorId || extId, phone: ws.visitorPhone || '', orders: getOrders ? (getOrders() || []) : [] });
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
          identityIntel,
          ...ordInfo,
        });
      }

      // Messenger / Instagram / Telegram / TikTok
      const store = loadOmniStore();
      const thread = store.threads.find((t) => t.id === threadId);
      if (!thread) return res.status(404).json({ error: 'Thread not found' });
      if (thread.unreadCount > 0) {
        thread.unreadCount = 0;
        saveOmniStore(store);
      }
      const ordInfo = enrichCustomerOrders(thread.customerPhone);
      const identityIntel = resolveCustomerIdentityIntelligence({
        channel: thread.channel,
        externalUserId: thread.externalUserId,
        phone: thread.customerPhone || '',
        orders: getOrders ? (getOrders() || []) : [],
      });
      return res.json({
        thread,
        messages: thread.messages || [],
        identityIntel,
        ...ordInfo,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load thread' });
    }
  });

  // Hidden /order Command & Natural-Phrase Auto-Order Extractor (with Custom Gift Note support!)
  async function extractAndCreateOrderFromThread({
    threadId,
    channel,
    extId,
    remoteJid = '',
    staffName = 'Staff',
    extraHint = '',
    sendConfirmToCustomer = true,
  }) {
    if (typeof addOrder !== 'function') {
      return { ok: false, error: 'Order creation is not enabled on this server' };
    }
    const cfg = getOmniConfig();
    const settings = getSettings ? (getSettings() || {}) : {};
    const catalogProducts = (getCatalog ? (getCatalog()?.products || []) : []).filter((p) => p && p.active !== false);

    // 1) Collect recent messages from the exact channel
    let rawMessages = [];
    let threadCustomerName = '';
    let threadCustomerPhone = '';
    let threadLastProductId = '';
    let businessConnectionId = '';

    const isUsefulMsg = (txt) => {
      const t = String(txt || '').trim();
      if (!t) return false;
      if (/^\[(?:Voice Note|Image|Video|Sticker|Audio)\]$/i.test(t)) return false;
      if (/^\/(order|ok|saveorder|confirmorder)\b/i.test(t)) return false;
      return true;
    };

    if (channel === 'whatsapp') {
      const waMsgs = typeof getWaMessages === 'function' ? (getWaMessages(extId, remoteJid) || []) : [];
      rawMessages = waMsgs.map((m) => ({
        role: m.direction === 'in' || m.fromMe === false ? 'Customer' : 'Staff/AI',
        text: String(m.text || m.body || m.caption || '').trim(),
        at: m.at || m.timestamp || '',
      })).filter((m) => isUsefulMsg(m.text)).slice(-25);
      threadCustomerPhone = toAsciiDigits(extId).replace(/\D/g, '');
      if (threadCustomerPhone.startsWith('880')) threadCustomerPhone = '0' + threadCustomerPhone.slice(3);
    } else if (channel === 'web_chat') {
      const sessions = typeof loadWebChats === 'function' ? (loadWebChats() || []) : [];
      const ws = sessions.find((s) => s.sessionId === extId);
      if (!ws) return { ok: false, error: 'Web chat session not found' };
      threadCustomerName = String(ws.customerName || ws.name || '').trim();
      threadCustomerPhone = String(ws.customerPhone || ws.phone || '').trim();
      rawMessages = (ws.messages || []).map((m) => ({
        role: m.role === 'user' ? 'Customer' : 'Staff/AI',
        text: String(m.text || '').trim(),
        at: m.at || '',
      })).filter((m) => isUsefulMsg(m.text)).slice(-25);
    } else {
      const store = loadOmniStore();
      const th = store.threads.find((t) => t.id === threadId);
      if (!th) return { ok: false, error: 'চ্যাট থ্রেড পাওয়া যায়নি' };
      threadCustomerName = String(th.customerName || '').trim();
      threadCustomerPhone = String(th.customerPhone || '').trim();
      threadLastProductId = String(th.lastDiscussedProductId || '').trim();
      businessConnectionId = String(th.businessConnectionId || '').trim();
      rawMessages = (th.messages || []).map((m) => ({
        role: m.direction === 'in' ? 'Customer' : 'Staff/AI',
        text: String(m.text || '').trim(),
        at: m.at || '',
      })).filter((m) => isUsefulMsg(m.text)).slice(-25);
    }

    if (rawMessages.length === 0) {
      return { ok: false, error: 'এই চ্যাটে অর্ডার তথ্য খোঁজার মতো কোনো মেসেজ নেই।' };
    }

    // 2) Ask Gemini Flash to extract structured order + custom gift note from the conversation
    const apiKey = (typeof getStorefrontChatGeminiKey === 'function' && getStorefrontChatGeminiKey())
      || (typeof getCallCenterGeminiApiKey === 'function' && getCallCenterGeminiApiKey())
      || process.env.GEMINI_API_KEY
      || '';
    if (!apiKey) {
      return { ok: false, error: 'Gemini API Key সেট করা নেই — Settings থেকে Gemini Key দিন।' };
    }

    const catalogSummary = catalogProducts.slice(0, 30).map((p) => ({
      id: p.id,
      name: p.name,
      price: Number(p.salePrice || p.price || 0),
      freeDelivery: Boolean(p.freeDelivery),
      variants: Array.isArray(p.variants) ? p.variants.map((v) => v.name || v.label || v).filter(Boolean).slice(0, 6) : [],
    }));

    const chatTranscript = rawMessages
      .map((m, idx) => `${idx + 1}. [${m.role}]: ${m.text}`)
      .join('\n');

    const prompt = `You are a strict Bengali/English e-commerce order extractor for a Bangladeshi online store.
Read the chat conversation below and extract the confirmed order details into STRICT JSON ONLY (no markdown, no explanation).

LIVE STORE CATALOG:
${JSON.stringify(catalogSummary)}

DEFAULT CUSTOMER HINTS:
- Thread Name: ${threadCustomerName || 'Unknown'}
- Thread Phone: ${threadCustomerPhone || 'Unknown'}
- Last Discussed Product ID: ${threadLastProductId || 'None'}
${extraHint ? `- Staff Override Note (HIGHEST PRIORITY): ${extraHint}` : ''}

CONVERSATION (most recent last):
${chatTranscript}

EXTRACTION RULES:
1. "phone": Extract the customer's 11-digit Bangladesh mobile number in ASCII digits (01XXXXXXXXX). Convert Bengali digits (০-৯) to 0-9. If none found, return "".
2. "name": Customer's full name (from chat or Thread Name if real name; never "Messenger User" / "Instagram User" / "Customer" unless no name exists).
3. "address": Full delivery address (house, road, area, thana, district). Combine split messages if customer sent address in multiple bubbles.
4. "area": "inside" if Dhaka city / Dhaka Metro, else "outside".
5. "items": Array of ordered products matched to LIVE STORE CATALOG: [{"productId":"...","productName":"...","qty":1,"variant":""}].
   - If customer chose a color/box/size (e.g. Black Box / Red Box / L / XL), put it in "variant".
   - If customer ordered a combo/2pc, set qty or match the combo product accurately.
   - If product wasn't named in chat, use Last Discussed Product ID or the first catalog product if only 1 exists.
6. "discount": Any Taka discount explicitly agreed in chat or Staff Override Note (number, default 0).
7. "agreedTotal": If staff explicitly quoted a final grand total including delivery (e.g. "টোটাল: ৮০০৳" / "total 800"), put that exact number here (e.g. 800); otherwise 0.
8. "giftNote": CRITICAL! If the customer wrote ANY custom gift note, love note, wish card message, birthday/anniversary message, or special note to be printed/placed inside the gift box, copy their EXACT note text verbatim here (keep Bengali/English/emojis intact, strip only meta-prefixes like "note:" or "নোট লিখবেন:"). If no custom gift note was requested, return "".

Return ONLY this JSON object:
{"name":"","phone":"","address":"","area":"outside","items":[{"productId":"","productName":"","qty":1,"variant":""}],"discount":0,"agreedTotal":0,"giftNote":""}`;

    let extracted = null;
    const models = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];
    let lastErr = '';
    for (const model of models) {
      try {
        const ctrl = new AbortController();
        const tmr = setTimeout(() => ctrl.abort(), 22000);
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
            }),
          }
        );
        clearTimeout(tmr);
        const data = await resp.json().catch(() => ({}));
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (resp.ok && rawText) {
          const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          const firstBrace = cleaned.indexOf('{');
          const lastBrace = cleaned.lastIndexOf('}');
          extracted = JSON.parse(firstBrace >= 0 && lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned);
          break;
        }
        lastErr = data?.error?.message || `HTTP ${resp.status}`;
      } catch (e) {
        lastErr = e?.message || 'AI request failed';
      }
    }

    if (!extracted || typeof extracted !== 'object') {
      return { ok: false, error: `AI অর্ডার ডেটা পড়তে পারেনি (${lastErr || 'unknown'})` };
    }

    // 3) Validate Phone & Address strictly (never save garbage orders!)
    const rawPhone = toAsciiDigits(extracted.phone || threadCustomerPhone || '').replace(/[^\d]/g, '');
    const cleanPhone = typeof cleanBDPhone === 'function'
      ? cleanBDPhone(rawPhone)
      : (rawPhone.startsWith('880') ? '0' + rawPhone.slice(3) : rawPhone);
    if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
      return { ok: false, error: 'চ্যাটে সঠিক ১১ ডিজিটের মোবাইল নম্বর পাওয়া যায়নি। কাস্টমারের নম্বর নিয়ে তারপর /order দিন।' };
    }

    const cleanAddr = String(extracted.address || '').trim();
    if (cleanAddr.length < 5) {
      return { ok: false, error: 'চ্যাটে সম্পূর্ণ ডেলিভারি ঠিকানা পাওয়া যায়নি। কাস্টমারের ঠিকানা নিয়ে তারপর /order দিন।' };
    }

    const cleanName = String(extracted.name || threadCustomerName || 'Customer')
      .replace(/^(?:Messenger|Instagram|TikTok|Telegram)\s*User$/i, 'Customer')
      .trim() || 'Customer';
    const cleanGiftNote = String(extracted.giftNote || '').trim().slice(0, 600);

    // 4) Duplicate Guard (5 minutes window unless staff typed "/order force")
    const forceDuplicate = /\bforce\b/i.test(extraHint);
    if (!forceDuplicate && typeof getOrders === 'function') {
      const fiveMinAgo = Date.now() - 5 * 60 * 1000;
      const dup = (getOrders() || []).find((o) => {
        const oPhone = toAsciiDigits(o?.customer?.phone || '').replace(/[^\d]/g, '');
        const oTs = new Date(o?.createdAt || 0).getTime();
        return oPhone === cleanPhone && oTs >= fiveMinAgo && !['cancelled', 'incomplete'].includes(String(o.status || '').toLowerCase());
      });
      if (dup) {
        return {
          ok: false,
          error: `এই নম্বরে (${cleanPhone}) একটু আগেই অর্ডার #${dup.id} তৈরি হয়েছে! আবার করতে চাইলে "/order force" লিখুন।`,
        };
      }
    }

    // 5) Resolve Items & Pricing
    const rawItems = Array.isArray(extracted.items) && extracted.items.length > 0 ? extracted.items : [];
    const resolvedItems = [];
    for (const ri of rawItems) {
      const qty = Math.max(1, Math.min(20, Number(ri.qty || 1) || 1));
      const pid = String(ri.productId || '').trim();
      const pname = String(ri.productName || '').trim().toLowerCase();
      let prod = catalogProducts.find((p) => String(p.id) === pid || String(p.slug) === pid);
      if (!prod && pname) {
        prod = catalogProducts.find((p) => String(p.name || '').toLowerCase().includes(pname) || pname.includes(String(p.name || '').toLowerCase().slice(0, 12)));
      }
      if (!prod && threadLastProductId) {
        prod = catalogProducts.find((p) => String(p.id) === threadLastProductId);
      }
      if (!prod && catalogProducts.length > 0) {
        prod = catalogProducts[0];
      }
      if (prod) {
        const variantStr = String(ri.variant || '').trim();
        const unitPrice = Number(prod.salePrice || prod.price || 0);
        resolvedItems.push({
          id: prod.id,
          name: variantStr && !String(prod.name).toLowerCase().includes(variantStr.toLowerCase()) ? `${prod.name} (${variantStr})` : prod.name,
          price: unitPrice,
          qty,
          image: prod.image || (Array.isArray(prod.images) ? prod.images[0] : '') || '',
          freeDelivery: Boolean(prod.freeDelivery),
        });
      }
    }
    if (resolvedItems.length === 0 && catalogProducts.length > 0) {
      const fallbackProd = catalogProducts.find((p) => String(p.id) === threadLastProductId) || catalogProducts[0];
      resolvedItems.push({
        id: fallbackProd.id,
        name: fallbackProd.name,
        price: Number(fallbackProd.salePrice || fallbackProd.price || 0),
        qty: 1,
        image: fallbackProd.image || '',
        freeDelivery: Boolean(fallbackProd.freeDelivery),
      });
    }

    const itemsTotal = resolvedItems.reduce((s, it) => s + Number(it.price || 0) * Number(it.qty || 1), 0);
    const geo = normalizeBDAddress(cleanAddr, extracted.area === 'inside' ? 'inside' : 'outside');
    const isFreeDel = isOrderItemsFreeDelivery(resolvedItems, catalogProducts, settings);
    const insideFee = Number(settings?.delivery?.inside ?? settings?.deliveryInside ?? 80);
    const outsideFee = Number(settings?.delivery?.outside ?? settings?.deliveryOutside ?? 130);
    const delivery = isFreeDel ? 0 : (geo.area === 'inside' ? insideFee : outsideFee);
    const agreedTotal = Number(extracted.agreedTotal || 0) || 0;
    let discount = Math.max(0, Math.min(itemsTotal, Number(extracted.discount || 0) || 0));
    if (agreedTotal > 0 && agreedTotal < itemsTotal + delivery) {
      discount = Math.max(discount, (itemsTotal + delivery) - agreedTotal);
    }
    const total = Math.max(0, itemsTotal + delivery - discount);

    // 6) Create Real Order in orders.json (with giftNote saved cleanly for Thermal Gift Note Printer!)
    const newOrderId = 'DOT-' + randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    const nowIso = new Date().toISOString();
    const createdOrder = addOrder({
      id: newOrderId,
      createdAt: nowIso,
      status: 'confirmed',
      payment: 'cash_on_delivery',
      source: `manual_chat_${channel}`,
      skipAutoWaConfirm: Boolean(sendConfirmToCustomer),
      giftNote: cleanGiftNote || undefined,
      chatOrigin: {
        channel,
        externalUserId: extId,
        businessConnectionId,
        customerLastInboundAt: nowIso,
      },
      customer: {
        name: cleanName,
        phone: cleanPhone,
        address: geo.normalizedAddress || cleanAddr,
        rawAddress: cleanAddr,
        area: geo.area,
        district: geo.district || (geo.area === 'inside' ? 'Dhaka' : ''),
        thana: geo.thana || '',
        giftNote: cleanGiftNote || undefined,
        note: `${cleanGiftNote ? `🎁 Gift Note: ${cleanGiftNote} · ` : ''}Manual /order by ${staffName} (${channel.toUpperCase()})${discount > 0 ? ` · Discount: ৳${discount}` : ''}`,
      },
      items: resolvedItems,
      itemsTotal,
      delivery,
      discount,
      total,
      history: [{
        status: 'confirmed',
        at: nowIso,
        by: `${staffName} (/order ${channel})`,
        note: cleanGiftNote ? `Auto-extracted via /order with Gift Note` : `Auto-extracted via /order`,
      }],
    });

    // Update customer identity & cancel any pending order reminder
    try {
      recordCustomerIdentity({
        channel,
        externalUserId: extId,
        businessConnectionId,
        name: cleanName,
        phone: cleanPhone,
        address: geo.normalizedAddress || cleanAddr,
        area: geo.area,
        district: geo.district || '',
        thana: geo.thana || '',
        orderId: newOrderId,
      });
    } catch (_) {}
    try { cancelPendingRemindersForUser(channel, extId, 'order_created'); } catch (_) {}
    try {
      addStaffNotification?.({
        type: 'new_order',
        toUsername: 'all',
        fromUsername: 'staff',
        fromName: `${staffName} (/order)`,
        phone: cleanPhone,
        customerName: cleanName,
        orderId: newOrderId,
        message: `⚡ [/order Auto-Created] #${newOrderId} — ${cleanName} (${cleanPhone}) · ৳${total}${cleanGiftNote ? ' · 🎁 Gift Note Saved' : ''}`,
      });
    } catch (_) {}

    // 7) Send clean Bengali confirmation message to customer (NEVER sending "/order"!)
    const itemsSummary = resolvedItems.map((it) => `${it.name}${it.qty > 1 ? ` ×${it.qty}` : ''}`).join(', ');
    const confirmText = [
      `✅ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি কনফার্ম করা হয়েছে।`,
      `📦 অর্ডার নং: #${newOrderId}`,
      `🛍️ প্রোডাক্ট: ${itemsSummary}`,
      discount > 0 ? `🏷️ ডিসকাউন্ট: ৳${discount}` : '',
      `💰 মোট বিল: ৳${total} (${delivery === 0 ? 'ফ্রি ডেলিভারি' : `ডেলিভারি চার্জ ৳${delivery} সহ`}, ক্যাশ অন ডেলিভারি)`,
      `📍 ঠিকানা: ${geo.normalizedAddress || cleanAddr}`,
      cleanGiftNote ? `🎁 আপনার কাস্টম গিফট নোট: "${cleanGiftNote}" (বক্সের সাথে সুন্দর করে প্রিন্ট করে দেওয়া হবে)` : '',
      `খুব শীঘ্রই আমাদের কুরিয়ার পার্সেল নিয়ে আপনার সাথে যোগাযোগ করবে।`,
    ].filter(Boolean).join('\n');

    let confirmMsgObj = null;
    let deliveryError = '';

    if (sendConfirmToCustomer) {
      if (channel === 'whatsapp') {
        const r = await sendBaileysMessage(extId, confirmText, null, 'omnichannel_order_confirm', null, null, null, remoteJid || '');
        if (!r?.sent && !r?.ok) deliveryError = r?.error || 'WhatsApp send failed';
        confirmMsgObj = { id: `wa_ord_${Date.now()}`, direction: 'out', senderType: 'staff', senderName: `${staffName} (⚡ /order)`, text: confirmText, at: nowIso, delivered: !deliveryError };
      } else if (channel === 'web_chat') {
        const sessions = loadWebChats();
        const ws = sessions.find((s) => s.sessionId === extId);
        if (ws) {
          const nowMs = Date.now();
          ws.messages = ws.messages || [];
          ws.messages.push({ id: `wco_${nowMs}`, role: 'agent', agentName: `${staffName} (⚡ /order)`, text: confirmText, ts: nowMs, at: nowIso });
          ws.customerPhone = cleanPhone;
          ws.customerName = cleanName;
          ws.updatedAt = nowMs;
          saveWebChats(sessions);
          confirmMsgObj = { id: `wco_${nowMs}`, direction: 'out', senderType: 'staff', senderName: `${staffName} (⚡ /order)`, text: confirmText, at: nowIso, delivered: true };
        }
      } else {
        const store = loadOmniStore();
        const th = store.threads.find((t) => t.id === threadId);
        const sendRes = await sendChannelOutbound({ channel, externalUserId: extId, text: confirmText, cfg, businessConnectionId: th?.businessConnectionId || '' });
        if (!sendRes?.ok) deliveryError = sendRes?.error || 'Channel delivery failed';
        confirmMsgObj = {
          id: `om_ord_${Date.now()}`,
          externalMsgId: sendRes?.externalMsgId || '',
          direction: 'out',
          senderType: 'staff',
          senderName: `${staffName} (⚡ /order)`,
          text: confirmText,
          at: nowIso,
          delivered: Boolean(sendRes?.ok),
        };
        if (th) {
          th.customerPhone = cleanPhone;
          if (cleanName && cleanName !== 'Customer') th.customerName = cleanName;
          th.messages.push(confirmMsgObj);
          th.lastMessage = confirmText;
          th.lastMessageAt = nowIso;
          th.lastDirection = 'out';
          th.updatedAt = nowIso;
          th.staffRepliedAt = nowIso;
          if (cfg.autoPauseAiOnStaffReply) th.humanTakeover = true;
          saveOmniStore(store);
        }
      }
    } else if (channel !== 'whatsapp' && channel !== 'web_chat') {
      // Update thread phone/name silently when triggered by natural phrase
      const store = loadOmniStore();
      const th = store.threads.find((t) => t.id === threadId);
      if (th) {
        th.customerPhone = cleanPhone;
        if (cleanName && cleanName !== 'Customer') th.customerName = cleanName;
        th.messages.push({
          id: `om_sys_ord_${Date.now()}`,
          direction: 'out',
          senderType: 'system',
          senderName: '⚡ Auto-Order',
          text: `⚡ অটো-অর্ডার তৈরি হয়েছে: #${newOrderId} (${cleanName}, ${cleanPhone}, ৳${total})${cleanGiftNote ? ` · 🎁 Gift Note: "${cleanGiftNote}"` : ''}`,
          at: nowIso,
        });
        saveOmniStore(store);
      }
    }

    return {
      ok: true,
      hiddenCommand: true,
      order: createdOrder,
      giftNote: cleanGiftNote,
      message: confirmMsgObj,
      deliveryError,
    };
  }

  // Expose WhatsApp Phone-App /order & Natural-Phrase Handler globally for whatsapp_baileys.js
  globalThis.__metrromaWaStaffOrderHandler = async ({ remoteJid, phone, text, isHiddenCommand }) => {
    const extraHint = isHiddenCommand
      ? String(text || '').replace(/^\/(order|ok|saveorder|confirmorder)\b\s*/i, '').trim()
      : '';
    return extractAndCreateOrderFromThread({
      threadId: `whatsapp:${phone || remoteJid}`,
      channel: 'whatsapp',
      extId: String(phone || remoteJid),
      remoteJid: String(remoteJid || ''),
      staffName: 'WhatsApp Staff',
      extraHint,
      sendConfirmToCustomer: Boolean(isHiddenCommand),
    });
  };

  // Unified Staff Send Message (All Channels + Hidden /order Command + Auto-Pause AI Takeover + Optional 1-Click Product Push)
  app.post('/api/admin/omnichannel/send', adminAuth, async (req, res) => {
    try {
      const threadId = String(req.body?.threadId || '').trim();
      let text = String(req.body?.text || '').trim();
      let imageUrl = String(req.body?.imageUrl || '').trim();
      const productId = String(req.body?.productId || '').trim();
      const remoteJid = String(req.body?.remoteJid || '').trim();

      // Hidden Staff Slash Command: /order, /ok, /saveorder (NEVER sent to customer!)
      if (!productId && /^\/(order|ok|saveorder|confirmorder)\b/i.test(text)) {
        const sepIdxCmd = threadId.indexOf(':');
        if (sepIdxCmd <= 0) return res.status(400).json({ error: 'Invalid threadId' });
        const cmdChannel = threadId.slice(0, sepIdxCmd);
        const cmdExtId = threadId.slice(sepIdxCmd + 1);
        const cmdStaffName = req.admin?.name || req.admin?.username || 'Staff';
        const extraHint = text.replace(/^\/(order|ok|saveorder|confirmorder)\b\s*/i, '').trim();
        const cmdRes = await extractAndCreateOrderFromThread({
          threadId,
          channel: cmdChannel,
          extId: cmdExtId,
          remoteJid,
          staffName: cmdStaffName,
          extraHint,
          sendConfirmToCustomer: true,
        });
        if (!cmdRes.ok) {
          return res.status(400).json({ error: cmdRes.error || 'অর্ডার তৈরি করা যায়নি' });
        }
        return res.json(cmdRes);
      }

      const isNaturalAutoOrderPhrase = !productId && /(?:অর্ডার(?:টি)?\s*নোট\s*করা\s*হলো|অর্ডার\s*কনফার্ম\s*করা\s*হলো\s*✅)/i.test(text);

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
        if (isNaturalAutoOrderPhrase) {
          extractAndCreateOrderFromThread({ threadId, channel, extId, remoteJid, staffName, sendConfirmToCustomer: false }).catch(() => {});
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
        if (isNaturalAutoOrderPhrase) {
          extractAndCreateOrderFromThread({ threadId, channel, extId, remoteJid, staffName, sendConfirmToCustomer: false }).catch(() => {});
        }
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
      if (isNaturalAutoOrderPhrase) {
        extractAndCreateOrderFromThread({ threadId, channel, extId, remoteJid, staffName, sendConfirmToCustomer: false }).catch(() => {});
      }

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

  // Built-in Live Sandbox Simulator (Lets Admin Test FB / IG / Telegram / TikTok + Saika AI Instantly!)
  app.post('/api/admin/omnichannel/simulate', adminAuth, async (req, res) => {
    try {
      const channel = ['messenger', 'instagram', 'telegram', 'tiktok'].includes(req.body?.channel) ? req.body.channel : 'messenger';
      const externalUserId = String(req.body?.externalUserId || `sim_${channel}_demo1`).trim();
      const customerName = String(req.body?.customerName || (channel === 'messenger' ? 'রাকিব হাসান (FB Test)' : channel === 'instagram' ? 'নুসরাত জাহান (IG Test)' : channel === 'tiktok' ? 'সাদিয়া আফরিন (TikTok Test)' : 'তানভীর আহমেদ (TG Test)')).trim();
      const text = String(req.body?.text || 'আসসালামু আলাইকুম, আপনাদের প্রোডাক্টের দাম কত এবং ডেলিভারি চার্জ কেমন?').trim();
      const skipAutoReply = Boolean(req.body?.skipAutoReply);

      const out = await processIncomingOmnichannelMessage({
        channel,
        externalUserId,
        customerName,
        customerHandle: channel === 'instagram' ? '@nusrat_demo' : channel === 'telegram' ? '@tanvir_demo' : channel === 'tiktok' ? '@sadia_tiktok' : 'fb.com/rakib',
        text,
        skipAutoReply,
      });
      res.json({ ok: true, ...out });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Simulation failed' });
    }
  });

  // 1-Click Admin Customer Identity Trust / Blacklist Flag (FB / IG / TikTok / Telegram / WhatsApp / Web)
  app.post('/api/admin/omnichannel/identity/flag', adminAuth, (req, res) => {
    try {
      const channel = String(req.body?.channel || '').trim().toLowerCase();
      const externalUserId = String(req.body?.externalUserId || '').trim();
      const phone = String(req.body?.phone || '').trim();
      const blacklisted = typeof req.body?.blacklisted === 'boolean' ? req.body.blacklisted : undefined;
      const trustedOverride = typeof req.body?.trustedOverride === 'boolean'
        ? req.body.trustedOverride
        : (typeof req.body?.vipOverride === 'boolean' ? req.body.vipOverride : undefined);
      const blacklistReason = String(req.body?.blacklistReason || '').trim();
      const updated = setCustomerIdentityFlag({ channel, externalUserId, phone, blacklisted, blacklistReason, trustedOverride });
      if (!updated) return res.status(400).json({ error: 'Could not resolve customer identity' });
      const identityIntel = resolveCustomerIdentityIntelligence({
        channel,
        externalUserId,
        phone,
        orders: getOrders ? (getOrders() || []) : [],
      });
      res.json({ ok: true, profile: updated, identityIntel });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Flag update failed' });
    }
  });

  // 1-Click Manual Cross-Platform Order Reminder / Status Notification (sends to customer's exact FB/IG/TikTok/TG/WA!)
  app.post('/api/admin/omnichannel/order-notify', adminAuth, async (req, res) => {
    try {
      const orderId = String(req.body?.orderId || '').trim();
      const eventType = String(req.body?.eventType || 'delivery_reminder').trim();
      const customMessage = String(req.body?.customMessage || '').trim();
      const targetOrder = (getOrders ? (getOrders() || []) : []).find((o) => String(o.id || '').toUpperCase() === orderId.toUpperCase());
      if (!targetOrder) return res.status(404).json({ error: 'Order not found' });
      const result = await sendOmnichannelOrderNotification({ order: targetOrder, eventType, customMessage, force: true });
      res.json({ ok: Boolean(result.ok), ...result });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Notification send failed' });
    }
  });

  // Smart "Order Later" Scheduled Reminders Admin APIs + Background Scheduler
  app.get('/api/admin/omnichannel/reminders', adminAuth, (_req, res) => {
    res.json({ ok: true, reminders: loadOrderReminders() });
  });
  app.delete('/api/admin/omnichannel/reminders/:id', adminAuth, (req, res) => {
    res.json({ ok: deleteOrderReminder(req.params.id) });
  });
  startOrderReminderScheduler({
    sendChannelMessage: async ({ channel, externalUserId, text }) =>
      sendChannelOutbound({ channel, externalUserId, text }),
  });

  return {
    notifyOrderLifecycle: sendOmnichannelOrderNotification,
    sendChannelOutbound,
    getOmniConfig,
    loadOmniStore,
    saveOmniStore,
    markBotSentMetaMid,
    setMarketingHooks: (hooks) => { marketingHooks = hooks; },
  };
}
