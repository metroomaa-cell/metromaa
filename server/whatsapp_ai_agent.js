import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { downloadMediaMessage } from '@whiskeysockets/baileys';
import { recordQualityReply } from './saika_quality.js';
import { whatsappAdContext, recentAdContext, conversationReply, adProductMatch } from './conversation_context.js';
import {
  addOrder,
  addStaffNotification,
  autoAssignOnlineStaff,
  getCourierProfile,
  getIntegrations,
  getLandings,
  getOrders,
  getPersistentDataDirectory,
  getSettings,
  getTelephonySettings,
  resolveStoreBrand,
  saveIntegrations,
  updateOrder,
} from './store.js';
import { getWhatsAppSettings } from './whatsapp_engine.js';
import { getActiveVisionCatalog } from './whatsapp_vision_bot.js';
import { normalizeBDAddress, verifyChatOrderWithFraudAndGeo, getAutoApproveConfig } from './saika_order_verifier.js';
import { recordCustomerIdentity, resolveCustomerIdentityIntelligence } from './customer_identity_shield.js';
import { extractLiveLandingProducts, resolvePreferredProductUrl, isOrderItemsFreeDelivery, sanitizeAiSalesReply } from './landing_product_extractor.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dir, 'data');
const PERSISTENT_DIR = process.env.PERSISTENT_DATA_DIR || join(DATA_DIR, 'persistent');
const AI_FAQ_FILE = join(PERSISTENT_DIR, 'wa_ai_faq.json');
const AI_PAUSED_FILE = join(PERSISTENT_DIR, 'wa_ai_paused_chats.json');

// Live Fraud Check & Advance Policy hooks injected from server/index.js
let injectedFraudCheck = null;
let injectedEvaluateAdvancePolicy = null;
export function setWhatsAppVerifierDeps({ fraudCheck = null, evaluateAdvancePolicy = null } = {}) {
  if (typeof fraudCheck === 'function') injectedFraudCheck = fraudCheck;
  if (typeof evaluateAdvancePolicy === 'function') injectedEvaluateAdvancePolicy = evaluateAdvancePolicy;
}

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

const BN_DIGIT_MAP = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
function toAsciiDigits(str) {
  return String(str || '').replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] || d);
}

// Per-chat conversation memory: key -> { turns: [{ role, text, at }], lastAiReplies: [string], discussedProducts: [{ id, name }], sentImageIds: [string], updatedAt }
const chatMemory = new Map();
// AI pause state per chat (manual staff reply or escalation): key -> { pausedAt, pauseMs, reason }
const aiPausedChats = new Map();
// Prevent concurrent AI calls + non-overwriting merge queue + 2.2s smart message batching buffer!
const inFlightChats = new Set();
const pendingWaQueue = new Map();
const debounceWaBuffers = new Map();

const DEFAULT_AI_CONFIG = {
  enabled: true,
  voiceNoteEnabled: true,
  chatToOrderEnabled: true,
  orderTrackEnabled: true,
  antiRepeatEnabled: true,
  escalationEnabled: true,
  pauseMinutes: 45,
  tone: 'friendly_bengali',
  storeInfo: '',
};

function ensurePersistentDir() {
  if (!existsSync(PERSISTENT_DIR)) {
    mkdirSync(PERSISTENT_DIR, { recursive: true });
  }
}

function persistPausedChats() {
  try {
    ensurePersistentDir();
    const now = Date.now();
    for (const [key, value] of aiPausedChats) {
      if (!value || now - Number(value.pausedAt || 0) >= Number(value.pauseMs || 0)) aiPausedChats.delete(key);
    }
    writeFileSync(AI_PAUSED_FILE, JSON.stringify(Object.fromEntries(aiPausedChats)), 'utf8');
  } catch (err) {
    console.error('[Smart WA AI] Failed to persist human handoff state:', err?.message || err);
  }
}

function restorePausedChats() {
  try {
    if (!existsSync(AI_PAUSED_FILE)) return;
    const saved = JSON.parse(readFileSync(AI_PAUSED_FILE, 'utf8'));
    const now = Date.now();
    for (const [key, value] of Object.entries(saved || {})) {
      const pausedAt = Number(value?.pausedAt);
      const pauseMs = Number(value?.pauseMs);
      if (key && Number.isFinite(pausedAt) && Number.isFinite(pauseMs) && pauseMs > 0 && now - pausedAt < pauseMs) {
        aiPausedChats.set(key, { pausedAt, pauseMs, reason: String(value?.reason || 'human_takeover') });
      }
    }
    persistPausedChats();
  } catch (err) {
    console.error('[Smart WA AI] Could not restore human handoff state:', err?.message || err);
  }
}

restorePausedChats();

export function getWaAiConfig() {
  const ig = getIntegrations();
  const saved = ig?.whatsapp?.aiConfig || {};
  return {
    ...DEFAULT_AI_CONFIG,
    ...saved,
    pauseMinutes: Math.max(5, Math.min(240, Number(saved.pauseMinutes ?? DEFAULT_AI_CONFIG.pauseMinutes) || 45)),
  };
}

export function saveWaAiConfig(patch = {}) {
  const ig = getIntegrations();
  if (!ig.whatsapp) ig.whatsapp = {};
  const current = getWaAiConfig();
  ig.whatsapp.aiConfig = {
    ...current,
    ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
    ...(typeof patch.voiceNoteEnabled === 'boolean' ? { voiceNoteEnabled: patch.voiceNoteEnabled } : {}),
    ...(typeof patch.chatToOrderEnabled === 'boolean' ? { chatToOrderEnabled: patch.chatToOrderEnabled } : {}),
    ...(typeof patch.orderTrackEnabled === 'boolean' ? { orderTrackEnabled: patch.orderTrackEnabled } : {}),
    ...(typeof patch.antiRepeatEnabled === 'boolean' ? { antiRepeatEnabled: patch.antiRepeatEnabled } : {}),
    ...(typeof patch.escalationEnabled === 'boolean' ? { escalationEnabled: patch.escalationEnabled } : {}),
    ...(patch.pauseMinutes !== undefined ? { pauseMinutes: Math.max(5, Math.min(240, Number(patch.pauseMinutes) || 45)) } : {}),
    ...(typeof patch.tone === 'string' && patch.tone.trim() ? { tone: patch.tone.trim() } : {}),
    ...(typeof patch.storeInfo === 'string' ? { storeInfo: patch.storeInfo } : {}),
  };
  saveIntegrations(ig);
  return ig.whatsapp.aiConfig;
}

export function getWaAiFaqs() {
  try {
    if (existsSync(AI_FAQ_FILE)) {
      const parsed = JSON.parse(readFileSync(AI_FAQ_FILE, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (_) {}
  return [];
}

export function saveWaAiFaqs(faqs = []) {
  ensurePersistentDir();
  const clean = (Array.isArray(faqs) ? faqs : [])
    .filter((f) => f && String(f.question || '').trim() && String(f.answer || '').trim())
    .slice(0, 200)
    .map((f) => ({
      id: f.id || 'faq_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
      question: String(f.question).trim(),
      answer: String(f.answer).trim(),
      createdAt: f.createdAt || new Date().toISOString(),
      createdBy: f.createdBy || 'admin',
    }));
  writeFileSync(AI_FAQ_FILE, JSON.stringify(clean, null, 2));
  return clean;
}

export function addWaAiFaq({ question, answer, createdBy = 'admin' }) {
  const q = String(question || '').trim();
  const a = String(answer || '').trim();
  if (!q || !a) return null;
  const list = getWaAiFaqs();
  const existingIdx = list.findIndex((f) => f.question.toLowerCase() === q.toLowerCase());
  const entry = {
    id: existingIdx >= 0 ? list[existingIdx].id : 'faq_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
    question: q,
    answer: a,
    createdAt: new Date().toISOString(),
    createdBy,
  };
  if (existingIdx >= 0) {
    list[existingIdx] = entry;
  } else {
    list.unshift(entry);
  }
  saveWaAiFaqs(list);
  return entry;
}

export function deleteWaAiFaq(id) {
  const list = getWaAiFaqs().filter((f) => f.id !== id);
  saveWaAiFaqs(list);
  return list;
}

function getChatKeys(remoteJid, phone) {
  const keys = [];
  if (remoteJid) keys.push(String(remoteJid));
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 10) keys.push(digits.slice(-10));
  return keys;
}

export function pauseAiForChat(remoteJid, phone, reason = 'manual_reply', minutes = null) {
  const cfg = getWaAiConfig();
  const pauseMs = Math.max(1, Number(minutes ?? cfg.pauseMinutes ?? 45)) * 60 * 1000;
  const payload = { pausedAt: Date.now(), pauseMs, reason };
  for (const k of getChatKeys(remoteJid, phone)) {
    aiPausedChats.set(k, payload);
  }
  persistPausedChats();
}

export function resumeAiForChat(remoteJid, phone) {
  let changed = false;
  for (const k of getChatKeys(remoteJid, phone)) {
    changed = aiPausedChats.delete(k) || changed;
  }
  if (changed) persistPausedChats();
}

export function isAiPausedForChat(remoteJid, phone) {
  const now = Date.now();
  let expired = false;
  for (const k of getChatKeys(remoteJid, phone)) {
    const info = aiPausedChats.get(k);
    if (!info) continue;
    if (now - info.pausedAt < info.pauseMs) {
      return info;
    }
    expired = aiPausedChats.delete(k) || expired;
  }
  if (expired) persistPausedChats();
  return null;
}

export function isWhatsAppAudioMessage(m) {
  if (!m?.message) return false;
  const msg = m.message.ephemeralMessage?.message || m.message.viewOnceMessage?.message || m.message.viewOnceMessageV2?.message || m.message;
  return Boolean(msg?.audioMessage);
}

function getAudioMeta(m) {
  const msg = m?.message?.ephemeralMessage?.message || m?.message?.viewOnceMessage?.message || m?.message?.viewOnceMessageV2?.message || m?.message;
  return msg?.audioMessage || null;
}

function recordTurn(chatKey, role, text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  const now = Date.now();
  const entry = chatMemory.get(chatKey) || { turns: [], lastAiReplies: [], updatedAt: now };
  if (now - entry.updatedAt > 12 * 60 * 60 * 1000) {
    entry.turns = [];
    entry.lastAiReplies = [];
  }
  entry.turns.push({ role, text: clean.slice(0, 400), at: now });
  if (entry.turns.length > 10) entry.turns = entry.turns.slice(-10);
  if (role === 'assistant') {
    entry.lastAiReplies.push(clean.slice(0, 280));
    if (entry.lastAiReplies.length > 4) entry.lastAiReplies = entry.lastAiReplies.slice(-4);
  }
  entry.updatedAt = now;
  chatMemory.set(chatKey, entry);

  // Periodic cleanup
  if (chatMemory.size > 500) {
    for (const [k, v] of chatMemory.entries()) {
      if (now - v.updatedAt > 12 * 60 * 60 * 1000) chatMemory.delete(k);
    }
  }
}

function findCustomerOrdersContext(phone, text) {
  const orders = getOrders();
  const matched = [];
  const seenIds = new Set();

  // Check explicit Order ID in message (e.g. DOT-1A2B3C)
  const idMatches = String(text || '').match(/(?:#?DOT-)[A-Za-z0-9]+/gi) || [];
  for (const rawId of idMatches) {
    const norm = rawId.replace(/^#/, '').toUpperCase();
    const found = orders.find((o) => String(o.id || '').toUpperCase() === norm);
    if (found && !seenIds.has(found.id)) {
      seenIds.add(found.id);
      matched.push(found);
    }
  }

  // Check by phone number (last 10 digits)
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    const last10 = digits.slice(-10);
    const byPhone = orders
      .filter((o) => String(o.customer?.phone || '').replace(/\D/g, '').endsWith(last10))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    for (const o of byPhone.slice(0, 3)) {
      if (!seenIds.has(o.id)) {
        seenIds.add(o.id);
        matched.push(o);
      }
    }
  }

  // Also check any phone number written inside message (English OR Bengali digits!)
  const asciiText = toAsciiDigits(text);
  const msgPhones = asciiText.match(/01\d{9}/g) || [];
  for (const mp of msgPhones) {
    const last10 = mp.slice(-10);
    const byMsgPhone = orders
      .filter((o) => String(o.customer?.phone || '').replace(/\D/g, '').endsWith(last10))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    for (const o of byMsgPhone.slice(0, 2)) {
      if (!seenIds.has(o.id)) {
        seenIds.add(o.id);
        matched.push(o);
      }
    }
  }

  return matched.slice(0, 3).map((o) => ({
    id: o.id,
    status: o.status,
    total: o.total,
    items: (o.items || []).map((i) => `${i.name} x${i.qty || 1}`).join(', '),
    customerName: o.customer?.name || '',
    customerPhone: o.customer?.phone || '',
    customerAddress: o.customer?.address || '',
    customerArea: o.customer?.area || '',
    courier: o.courier?.provider || '',
    consignmentCode: o.courier?.consignmentCode || o.courier?.trackingCode || '',
    trackingUrl: o.courier?.trackingUrl || '',
    createdAt: o.createdAt,
  }));
}

function extractSafeJsonReplyString(cleaned, keys = ['replyText', 'reply']) {
  for (const key of keys) {
    const closedRe = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`);
    const mClosed = cleaned.match(closedRe);
    if (mClosed && mClosed[1]) {
      try { return JSON.parse(`"${mClosed[1]}"`).trim(); }
      catch { return mClosed[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim(); }
    }
    // Handle truncated Gemini JSON output (missing closing quote!) — NEVER leak raw JSON!
    const truncRe = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)$`);
    const mTrunc = cleaned.match(truncRe);
    if (mTrunc && mTrunc[1] && mTrunc[1].length >= 8) {
      return mTrunc[1].replace(/\\$/, '').replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
    }
  }
  return '';
}

function sanitizeWaPushName(rawName) {
  const s = String(rawName || '').trim();
  if (!s || s.length < 2 || s.length > 32) return '';
  // Skip non-human nicknames, shop names, emojis, or symbols like "ডাক বাক্স", "Admin", "Store", etc.
  if (/(?:ডাক\s*বাক্স|বাক্স|স্টোর|শপ|অ্যাডমিন|এডমিন|admin|support|shop|store|official|user|customer|unknown|business|online|mart|bazar|fashion|care|bd\b|[\u{1F300}-\u{1FAFF}])/iu.test(s)) return '';
  if (/^[\d\W_]+$/.test(s)) return '';
  return s;
}

function extractWaQuotedContext(m) {
  try {
    const body = m?.message?.ephemeralMessage?.message || m?.message?.viewOnceMessage?.message || m?.message?.viewOnceMessageV2?.message || m?.message || {};
    const ctxInfo = body?.extendedTextMessage?.contextInfo || body?.imageMessage?.contextInfo || body?.audioMessage?.contextInfo || null;
    const qm = ctxInfo?.quotedMessage;
    if (!qm) return '';
    const qBody = qm.ephemeralMessage?.message || qm.viewOnceMessage?.message || qm.viewOnceMessageV2?.message || qm;
    const qTxt = (qBody.conversation || qBody.extendedTextMessage?.text || qBody.imageMessage?.caption || qBody.videoMessage?.caption || '').trim();
    if (qTxt) return qTxt.slice(0, 220);
    if (qBody.imageMessage) return '[Earlier product photo]';
    if (qBody.audioMessage) return '[Earlier voice message]';
    return '';
  } catch (_) {
    return '';
  }
}

function sanitizeWaReplyText(text) {
  return String(text || '')
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/(?:আরোহী\s+)?ভাই\s*\/\s*বোন[,]?\s*/g, '')
    .trim();
}

const ADULT_INTIMATE_PRODUCT_RE = /(?:কনডম|কন্ডোম|condom|love\s*lock|লাভ\s*লক|পেনিস|penis|sex|intimate|delay\s*spray|timing\s*spray|timing\s*gel|ম্যাজিক\s*কনডম|লিঙ্গ|সিলিকন\s*কনডম|ড্রাগন\s*কনডম)/i;
const EXPLICIT_ADULT_QUERY_RE = /(?:কনডম|কন্ডোম|condom|love\s*lock|লাভ\s*লক|পেনিস|penis|লিঙ্গ|ইঞ্চি|inch|সাইজ|size|delay|timing|টাইমিং|সিলিকন|ড্রাগন|ম্যাজিক|sex|intimate|যৌন|সহবাস)/i;

function resolveWaGeminiKeys(waSettings, telForKey, igForKey) {
  const keys = [];
  const push = (k) => {
    const s = String(k || '').trim();
    if (s && s.length > 10 && !keys.includes(s)) keys.push(s);
  };
  push(waSettings?.geminiApiKey);
  push(telForKey?.aiCalling?.geminiApiKey);
  push(telForKey?.geminiApiKey);
  push(igForKey?.saikaConfig?.geminiApiKey);
  if (Array.isArray(igForKey?.saikaConfig?.geminiApiKeys)) {
    for (const k of igForKey.saikaConfig.geminiApiKeys) push(k);
  }
  push(process.env.GEMINI_API_KEY);
  return keys;
}

async function callGeminiSmartAgent({ apiKey, apiKeys = [], systemPrompt, parts, hasMedia = false }) {
  const keyPool = (Array.isArray(apiKeys) && apiKeys.length > 0 ? apiKeys : [apiKey]).filter(Boolean);
  const models = ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
  const timeoutMs = hasMedia ? 30000 : 25000;
  let lastError = null;

  for (const model of models) {
    for (const activeKey of keyPool.slice(0, 3)) {
      let rateLimitedOrAuthErr = false;
      for (const useMinimalThinking of [true, false]) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(activeKey)}`;
          const generationConfig = {
            temperature: 0.45,
            maxOutputTokens: 1100,
            responseMimeType: 'application/json',
          };
          if (useMinimalThinking) {
            generationConfig.thinkingConfig = { thinkingLevel: 'minimal' };
          }
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts }],
              generationConfig,
            }),
          });
          clearTimeout(timer);

          if (!res.ok) {
            const errText = await res.text();
            lastError = `${model} (${res.status}): ${errText.slice(0, 180)}`;
            if (res.status === 400 && useMinimalThinking) continue;
            if (res.status === 429 || res.status === 401 || res.status === 403 || res.status === 503) {
              rateLimitedOrAuthErr = true;
            }
            break;
          }

          const data = await res.json();
          const rawOut = (data?.candidates?.[0]?.content?.parts || [])
            .filter((pt) => !pt.thought)
            .map((pt) => pt.text || '')
            .join('')
            .trim();
          if (!rawOut) {
            lastError = `${model}: empty response`;
            break;
          }

          const cleaned = rawOut.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          try {
            const parsed = JSON.parse(cleaned);
            const allowedIntents = ['faq', 'product_info', 'order_track', 'collect_order_info', 'create_order', 'update_order', 'approve_order', 'escalate'];
            const confidence = parsed?.confidence === 'high' ? 'high' : 'unknown';
            const intent = allowedIntents.includes(parsed?.intent) ? parsed.intent : 'escalate';
            const replyText = String(parsed?.replyText || '').trim().slice(0, 1400);
            if (!replyText || confidence !== 'high' || intent === 'escalate') {
              return {
                confidence: 'unknown', intent: 'escalate', transcript: String(parsed?.transcript || '').slice(0, 1000),
                replyText: replyText || 'দুঃখিত, সঠিক তথ্য নিশ্চিত করতে পারছি না। বিষয়টি আমাদের টিমকে দেখে নিতে বলছি।',
                sendProductImageIds: [], approvePendingOrderId: '', updateExistingOrder: null,
                escalateReason: String(parsed?.escalateReason || 'AI response was uncertain or incomplete').slice(0, 300), orderDraft: null,
              };
            }
            return {
              ...parsed,
              confidence,
              intent,
              transcript: String(parsed?.transcript || '').slice(0, 1000),
              replyText,
              sendProductImageIds: Array.isArray(parsed?.sendProductImageIds) ? parsed.sendProductImageIds.map(String).slice(0, 3) : [],
              approvePendingOrderId: String(parsed?.approvePendingOrderId || '').slice(0, 80),
              escalateReason: String(parsed?.escalateReason || '').slice(0, 300),
            };
          } catch (parseErr) {
            const safeReply = extractSafeJsonReplyString(cleaned, ['replyText', 'reply']);
            if (safeReply) {
              return { confidence: 'unknown', intent: 'escalate', transcript: '', replyText: safeReply.slice(0, 1400), sendProductImageIds: [], approvePendingOrderId: '', updateExistingOrder: null, escalateReason: 'AI returned malformed structured output', orderDraft: null };
            }
            lastError = `${model}: ${parseErr?.message || parseErr}`;
            break;
          }
        } catch (e) {
          clearTimeout(timer);
          lastError = `${model}: ${e?.message || e}`;
          break;
        }
      }
      if (!rateLimitedOrAuthErr) break;
    }
  }

  throw new Error(lastError || 'All Gemini models failed');
}

function normalizePhoneBD(raw) {
  const d = toAsciiDigits(raw).replace(/\D/g, '');
  if (d.startsWith('8801') && d.length === 13) return '0' + d.slice(2);
  if (d.startsWith('01') && d.length === 11) return d;
  if (d.length === 10 && d.startsWith('1')) return '0' + d;
  return '';
}

function resolveWaProductImageSource(rawUrl, brand) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  if (s.startsWith('/uploads/')) {
    const fileName = s.replace(/^\/uploads\//, '');
    const candidates = [
      join(getPersistentDataDirectory(), 'uploads', fileName),
      join(__dir, '..', 'web', 'dist', 'uploads', fileName),
      join(__dir, 'data', 'uploads', fileName),
    ];
    for (const p of candidates) {
      if (existsSync(p)) {
        try { return readFileSync(p); } catch (_) {}
      }
    }
    const domain = String(brand?.domain || '').trim();
    return domain ? { url: `https://${domain}${s}` } : null;
  }
  if (/^https?:\/\//i.test(s)) return { url: s };
  const domain = String(brand?.domain || '').trim();
  if (s.startsWith('/') && domain) return { url: `https://${domain}${s}` };
  return null;
}

async function sendWaProductPhotos(sock, remoteJid, imageSources = [], safeSendMessage = null) {
  if (!remoteJid || (!safeSendMessage && (!sock || typeof sock.sendMessage !== 'function'))) return 0;
  let sent = 0;
  for (const src of imageSources.slice(0, 3)) {
    if (!src) continue;
    try {
      // CRITICAL: Always use safeSendMessage so sent photo IDs register in botSentMessageIds and NEVER trigger 45-min human-takeover pause!
      if (typeof safeSendMessage === 'function') {
        await safeSendMessage(remoteJid, { image: src });
      } else {
        await sock.sendMessage(remoteJid, { image: src });
      }
      sent++;
    } catch (err) {
      console.warn('[Smart WA AI] Product photo send failed:', err?.message || err);
    }
  }
  return sent;
}

function getImageMeta(m) {
  const msg = m?.message?.ephemeralMessage?.message || m?.message?.viewOnceMessage?.message || m?.message?.viewOnceMessageV2?.message || m?.message;
  return msg?.imageMessage || msg?.documentWithCaptionMessage?.message?.documentMessage || null;
}

function mergeWaPayloads(prev, next) {
  if (!prev) {
    return {
      ...next,
      imageMessages: next.isImage && next.m ? [next.m] : [],
    };
  }
  const mergedText = [String(prev.rawText || '').trim(), String(next.rawText || '').trim()].filter(Boolean).join('\n');
  const prevImgs = Array.isArray(prev.imageMessages) ? prev.imageMessages : (prev.isImage && prev.m ? [prev.m] : []);
  const nextImgs = next.isImage && next.m ? [...prevImgs, next.m].slice(-2) : prevImgs;
  return {
    ...next,
    adContext: next.adContext || prev.adContext || null,
    rawText: mergedText,
    isAudio: Boolean(next.isAudio || prev.isAudio),
    isImage: Boolean(next.isImage || prev.isImage || nextImgs.length > 0),
    imageMessages: nextImgs,
    m: next.isAudio ? next.m : (prev.isAudio ? prev.m : next.m),
  };
}

export async function handleSmartWhatsAppAI({
  sock,
  m,
  rawText,
  remoteJid,
  senderPhone,
  pushName = '',
  isAudio = false,
  isImage = false,
  simulateHumanTypingAndSend,
  safeSendMessage = null,
  skipDebounce = false,
}) {
  const waSettings = getWhatsAppSettings();
  const aiConfig = getWaAiConfig();
  if (!waSettings.enabled || !aiConfig.enabled) return false;

  const igForKey = getIntegrations() || {};
  const telForKey = (() => { try { return getTelephonySettings() || {}; } catch { return {}; } })();
  const apiKeys = resolveWaGeminiKeys(waSettings, telForKey, igForKey);
  const apiKey = apiKeys[0] || '';
  if (!apiKey) {
    console.warn('[Smart WA AI] No Gemini API key configured anywhere (WhatsApp/Telephony/Saika). Skipping.');
    return false;
  }

  if (isAudio && !aiConfig.voiceNoteEnabled) return false;

  // Check if AI is paused for this customer (staff took over or already escalated)
  const paused = isAiPausedForChat(remoteJid, senderPhone);
  if (paused) {
    console.log(`[Smart WA AI] Paused for ${remoteJid} (${paused.reason}). Skipping.`);
    return false;
  }

  const chatKey = remoteJid || senderPhone;
  if (!chatKey) return false;

  const trimmedText = String(rawText || '').trim();
  if (!trimmedText && !isAudio && !isImage) return false;

  // Ignore simple single-digit confirmation codes (1/2) handled by order confirmation bot
  if (/^[12]$/.test(trimmedText) && !isImage && !isAudio) return false;

  const incomingPayload = {
    sock,
    m,
    rawText: trimmedText,
    adContext: whatsappAdContext(m),
    remoteJid,
    senderPhone,
    pushName,
    isAudio,
    isImage,
    imageMessages: isImage && m ? [m] : [],
    simulateHumanTypingAndSend,
    safeSendMessage,
    apiKeys,
  };

  // NON-DROPPING MERGE QUEUE: If AI is already thinking for this chat, merge follow-up message instead of dropping it!
  if (inFlightChats.has(chatKey)) {
    pendingWaQueue.set(chatKey, mergeWaPayloads(pendingWaQueue.get(chatKey), incomingPayload));
    return true;
  }

  // SMART 2.2s MESSAGE-BATCHING DEBOUNCE: Combine rapid split bubbles ("Name" + "Address" + "Phone" or "Photo" + "Question") into ONE reply!
  if (!skipDebounce) {
    const existingBuf = debounceWaBuffers.get(chatKey);
    const mergedPayload = mergeWaPayloads(existingBuf?.payload, incomingPayload);
    const firstQueuedAt = existingBuf?.firstQueuedAt || Date.now();
    if (existingBuf?.timer) clearTimeout(existingBuf.timer);
    const elapsed = Date.now() - firstQueuedAt;
    // Wait 4.2s when customer sends a photo without caption (customers usually type "এটা আছে?" / "দাম কত?" 3-4s right after sending a photo!)
    const isCaptionlessPhoto = Boolean(mergedPayload.isImage && !String(mergedPayload.rawText || '').trim());
    const targetDebounceMs = isCaptionlessPhoto ? 4200 : 2200;
    const maxBatchMs = isCaptionlessPhoto ? 6500 : 4500;
    const waitMs = Math.max(250, Math.min(targetDebounceMs, maxBatchMs - elapsed));
    const timer = setTimeout(() => {
      const ready = debounceWaBuffers.get(chatKey);
      debounceWaBuffers.delete(chatKey);
      if (!ready?.payload) return;
      if (inFlightChats.has(chatKey)) {
        pendingWaQueue.set(chatKey, mergeWaPayloads(pendingWaQueue.get(chatKey), ready.payload));
        return;
      }
      executeWhatsAppAiLoop(chatKey, ready.payload, apiKey, aiConfig).catch((err) => {
        console.error('[Smart WA AI Debounce Error]:', err?.message || err);
      });
    }, waitMs);
    debounceWaBuffers.set(chatKey, { payload: mergedPayload, firstQueuedAt, timer });
    return true;
  }

  return executeWhatsAppAiLoop(chatKey, incomingPayload, apiKey, aiConfig);
}

async function executeWhatsAppAiLoop(chatKey, initialPayload, apiKey, aiConfig) {
  inFlightChats.add(chatKey);
  let handled = false;
  try {
    handled = await runSingleWhatsAppAiTurn(chatKey, initialPayload, apiKey, aiConfig);
    let guardLoops = 0;
    while (pendingWaQueue.has(chatKey) && guardLoops < 5) {
      guardLoops++;
      const nextPayload = pendingWaQueue.get(chatKey);
      pendingWaQueue.delete(chatKey);
      if (isAiPausedForChat(nextPayload.remoteJid, nextPayload.senderPhone)) break;
      handled = await runSingleWhatsAppAiTurn(chatKey, nextPayload, apiKey, aiConfig);
    }
  } catch (err) {
    console.error('[Smart WA AI Error]:', err?.message || err);
  } finally {
    inFlightChats.delete(chatKey);
  }
  return handled;
}

async function runSingleWhatsAppAiTurn(chatKey, payload, apiKey, aiConfig) {
  const { sock, m, rawText: trimmedText, remoteJid, senderPhone, pushName = '', isAudio = false, isImage = false, imageMessages = [], simulateHumanTypingAndSend, safeSendMessage = null, apiKeys = [] } = payload;
  try {
    let audioPart = null;
    const imageParts = [];
    let effectiveUserText = trimmedText;

    if (isAudio) {
      const audioMeta = getAudioMeta(m);
      try {
        const buffer = await downloadMediaMessage(m, 'buffer', {}, { logger: undefined, reuploadRequest: sock?.updateMediaMessage });
        if (buffer && buffer.length > 0 && buffer.length < 10 * 1024 * 1024) {
          audioPart = {
            inlineData: {
              mimeType: (audioMeta?.mimetype || 'audio/ogg').split(';')[0].trim(),
              data: buffer.toString('base64'),
            },
          };
          if (!effectiveUserText) effectiveUserText = 'কাস্টমার একটি ভয়েস মেসেজ পাঠিয়েছেন। মনোযোগ দিয়ে শুনে সরাসরি বাংলায় উত্তর দিন।';
        }
      } catch (dlErr) {
        console.warn('[Smart WA AI] Voice note download failed:', dlErr?.message || dlErr);
      }
    }

    const imgMsgsToLoad = Array.isArray(imageMessages) && imageMessages.length > 0 ? imageMessages : (isImage && m ? [m] : []);
    for (const imgM of imgMsgsToLoad.slice(0, 2)) {
      try {
        const imgMeta = getImageMeta(imgM);
        const buf = await downloadMediaMessage(imgM, 'buffer', {}, { logger: undefined, reuploadRequest: sock?.updateMediaMessage });
        if (buf && buf.length > 0 && buf.length < 6 * 1024 * 1024) {
          const rawMime = String(imgMeta?.mimetype || 'image/jpeg').split(';')[0].trim();
          imageParts.push({
            inlineData: {
              mimeType: rawMime.startsWith('image/') ? (rawMime === 'image/jpg' ? 'image/jpeg' : rawMime) : 'image/jpeg',
              data: buf.toString('base64'),
            },
          });
        }
      } catch (imgDlErr) {
        console.warn('[Smart WA AI] Image download failed:', imgDlErr?.message || imgDlErr);
      }
    }
    if (imageParts.length > 0 && !effectiveUserText) {
      effectiveUserText = 'কাস্টমার একটি ছবি পাঠিয়েছেন। ছবিটি ভালো করে দেখে আমাদের ক্যাটালগে এই নির্দিষ্ট প্রোডাক্টটি আছে কি না এবং থাকলে দাম বাংলায় জানান। না থাকলে বিনয়ের সাথে বাংলায় বলুন এটি আমাদের কাছে নেই।';
    }
    if (!audioPart && imageParts.length === 0 && !trimmedText) return false;

    const settings = getSettings();
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name || 'Store';
    const deliveryInside = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? settings.shippingDhaka ?? 80);
    const deliveryOutside = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? settings.shippingOutside ?? 130);

    const ig = getIntegrations() || {};
    const productKbMap = ig.productAiKnowledge && typeof ig.productAiKnowledge === 'object' ? ig.productAiKnowledge : {};
    const sfTrain = ig.saikaStorefrontTraining || {};
    const sfFaqs = Array.isArray(sfTrain.faqEntries)
      ? sfTrain.faqEntries.slice(0, 30).map((f) => ({ q: f.question, a: f.answer }))
      : [];

    const memory = chatMemory.get(chatKey) || { turns: [], lastAiReplies: [], discussedProducts: [], sentImageIds: [], sentLinkIds: [] };
    if (!Array.isArray(memory.discussedProducts)) memory.discussedProducts = [];
    if (!Array.isArray(memory.sentImageIds)) memory.sentImageIds = [];
    if (!Array.isArray(memory.sentLinkIds)) memory.sentLinkIds = [];

    const catalogActive = getActiveVisionCatalog().filter((p) => p && !p.archived && p.status !== 'draft');
    const liveWaLandings = (typeof getLandings === 'function' ? (getLandings() || []) : []).filter((l) => l && l.status === 'live').slice(0, 25);
    const waLandingProducts = extractLiveLandingProducts(liveWaLandings, catalogActive);
    const allActiveCatalog = [...catalogActive, ...waLandingProducts];
    if (payload.adContext) memory.adContext = payload.adContext;
    chatMemory.set(chatKey, memory);
    if (!isAudio && !isImage) {
      const reply = conversationReply(trimmedText, {
        ad: recentAdContext(memory.adContext), freshAd: Boolean(payload.adContext),
        products: getActiveVisionCatalog(),
        pins: ig?.omnichannel?.commentAutomation?.postProductPins || [],
      });
      if (reply) {
        recordTurn(chatKey, 'customer', trimmedText);
        await simulateHumanTypingAndSend(remoteJid, reply);
        recordTurn(chatKey, 'assistant', reply);
        return true;
      }
    }
    const adFocus = adProductMatch(recentAdContext(memory.adContext), allActiveCatalog,
      ig?.omnichannel?.commentAutomation?.postProductPins || []).product;

    const rememberedProds = memory.discussedProducts
      .map((rp) => allActiveCatalog.find((p) => String(p.id) === String(rp.id || rp)))
      .filter(Boolean)
      .slice(-4);
    const rememberedIdSet = new Set(rememberedProds.map((p) => String(p.id)));

    const quotedContextText = extractWaQuotedContext(m);
    const hasMedia = Boolean(audioPart || imageParts.length > 0);
    const qWords = `${trimmedText} ${quotedContextText} ${rememberedProds.map((p) => p.name).join(' ')}`.toLowerCase().split(/[\s,।?!.:;()\-_/]+/).filter((w) => w.length >= 2);
    // CRITICAL: NEVER demote ANY product when a photo or audio is attached (otherwise Vision misses in-stock products like Love Lock Condom!)
    const wantsAdultItems = hasMedia || EXPLICIT_ADULT_QUERY_RE.test(`${trimmedText} ${quotedContextText}`);
    const rankedRaw = [...allActiveCatalog].sort((a, b) => {
      const ha = `${a.name || ''} ${a.category || ''} ${a.slug || ''} ${a.searchText || ''}`.toLowerCase();
      const hb = `${b.name || ''} ${b.category || ''} ${b.slug || ''} ${b.searchText || ''}`.toLowerCase();
      let sa = 0; let sb = 0;
      for (const w of qWords) {
        if (ha.includes(w)) sa += w.length >= 4 ? 3 : 1;
        if (hb.includes(w)) sb += w.length >= 4 ? 3 : 1;
      }
      if (!wantsAdultItems) {
        if (ADULT_INTIMATE_PRODUCT_RE.test(ha)) sa -= 20;
        if (ADULT_INTIMATE_PRODUCT_RE.test(hb)) sb -= 20;
      }
      return sb - sa;
    });
    const rankedCatalog = [...rememberedProds, ...rankedRaw.filter((p) => !rememberedIdSet.has(String(p.id)))];

    // Send ALL active products (compact pipe format up to 240 items!) when photo/voice attached so Vision NEVER falsely says "ক্যাটালগে নেই"!
    const fullCompactCatalogLines = rankedCatalog.slice(0, hasMedia ? 240 : 120).map((p) => {
      const pr = Number(p.salePrice || p.price || 0);
      const vars = Array.isArray(p.variations) && p.variations.length > 0
        ? ` [${p.variations.slice(0, 4).map((v) => `${v.name || v.label || v.title || v.size || ''}:৳${Number(v.salePrice ?? v.price ?? pr)}`).join(',')}]`
        : '';
      const delTag = p.freeDelivery ? '|FREE_DELIVERY' : '';
      return `${p.id}|${String(p.name || '').slice(0, 68)}|৳${pr}${delTag}${p.soldOut ? '|SOLD_OUT' : ''}${vars}`;
    }).join('\n');

    const catalog = rankedCatalog
      .slice(0, 20)
      .map((p) => {
        const kb = productKbMap[String(p.id || '')] || productKbMap[String(p.slug || '')] || null;
        const preferredUrl = resolvePreferredProductUrl(p, liveWaLandings, brand.domain || '');
        return {
          id: p.id,
          name: p.name,
          slug: p.slug || '',
          url: preferredUrl,
          isLanding: Boolean(p.isLanding || preferredUrl.includes('/page/')),
          image: p.image || (Array.isArray(p.images) && p.images[0]) || '',
          price: Number(p.salePrice || p.price || 0),
          stock: p.stock ?? null,
          soldOut: p.soldOut === true,
          variations: Array.isArray(p.variations) ? p.variations.map((v) => ({ name: v.name || v.label || v.title || v.size || '', price: Number(v.salePrice ?? v.price ?? p.salePrice ?? p.price ?? 0), stock: v.stock ?? p.stock ?? null, soldOut: p.soldOut === true || v.soldOut === true })) : [],
          deliveryInside: Number(p.customDeliveryInside ?? deliveryInside),
          deliveryOutside: Number(p.customDeliveryOutside ?? deliveryOutside),
          freeDelivery: Boolean(p.freeDelivery),
          category: p.category || '',
          ...(p.htmlKnowledge ? { fullPageDetails: String(p.htmlKnowledge).slice(0, 1200) } : {}),
          ...(kb ? {
            benefits: kb.benefits || kb.summaryBn || '',
            howToUse: kb.howToUse || '',
            ingredients: kb.ingredients || '',
            suitableFor: kb.suitableFor || '',
            timeline: kb.resultsTimeline || '',
            layering: kb.layeringGuide || '',
            safety: kb.safetyNotes || '',
            origin: kb.brandOrigin || '',
            bestPair: kb.bestStorePair || ''
          } : {})
        };
      });

    const faqs = [...getWaAiFaqs().map((f) => ({ q: f.question, a: f.answer })), ...sfFaqs];
    const ordersCtx = aiConfig.orderTrackEnabled ? findCustomerOrdersContext(senderPhone, trimmedText) : [];
    const allOrdersNow = getOrders() || [];
    const senderClean = normalizePhoneBD(senderPhone) || normalizePhoneBD((toAsciiDigits(trimmedText).match(/01[3-9]\d{8}/) || [])[0] || '');
    const senderLast10 = senderClean ? senderClean.slice(-10) : '';
    const recentModifiableOrder = (() => {
      const explicitId = (trimmedText.match(/\b(DOT-[A-Z0-9]{4,12})\b/i) || [])[1];
      if (explicitId) {
        const byId = allOrdersNow.find((o) => String(o.id || '').toUpperCase() === explicitId.toUpperCase());
        if (byId && ['pending', 'confirmed'].includes(String(byId.status || '').toLowerCase())) return byId;
      }
      if (senderLast10.length !== 10) return null;
      return allOrdersNow
        .filter((o) => {
          const st = String(o.status || '').toLowerCase();
          const ageMs = Date.now() - new Date(o.createdAt || 0).getTime();
          return (st === 'pending' || st === 'confirmed') && !isNaN(ageMs) && ageMs < 24 * 3600 * 1000 && normalizePhoneBD(o.customer?.phone).endsWith(senderLast10);
        })
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())[0] || null;
    })();
    const recentPendingOrder = recentModifiableOrder?.status === 'pending' ? recentModifiableOrder : null;
    const waIdentityIntel = resolveCustomerIdentityIntelligence({
      channel: 'whatsapp',
      externalUserId: remoteJid,
      phone: senderClean || senderPhone,
      orders: allOrdersNow,
      deliveryInside,
      deliveryOutside,
      maxOrdersPerDay: Number(settings?.fraudDetector?.maxOrdersPerDay || 1),
    });

    const toneGuide =
      aiConfig.tone === 'professional'
        ? 'Polite, respectful, formal Bengali (আপনি/আপনার).'
        : aiConfig.tone === 'casual_banglish'
        ? 'Warm, natural Banglish or easy Bengali matching the customer language.'
        : 'Warm, natural, helpful Bengali (আপনি/আপনার). Sound conversational and concise; use emoji only when it fits, not by default.';

    const systemPrompt = `You are Saika (সাইকা), the Smart WhatsApp Sales & Support AI Assistant for "${storeName}" (an online store in Bangladesh).
Tone: ${toneGuide}

LIVE STORE INFO:
- Store Name: ${storeName}
${adFocus ? `Ad product context: ${adFocus.name} (id=${adFocus.id}). Use only when the customer refers to this ad. Never push an order or substitute another product.` : ""}
- Delivery Charge: Inside Dhaka ৳${deliveryInside}, Outside Dhaka ৳${deliveryOutside} (Cash on Delivery available)
- Extra Store Policy / Info: ${aiConfig.storeInfo || 'No additional store policy supplied. Do not assume delivery times, packaging, or payment terms.'}
${sfTrain.salesRules ? `- Store Sales, Upsell & Combo Training:\n${sfTrain.salesRules}` : ''}
${rememberedProds.length > 0 ? `\nRECENTLY DISCUSSED PRODUCTS IN THIS CHAT:\n${rememberedProds.map((p, i) => `${i + 1}) id="${p.id}", name="${p.name}", price=৳${Number(p.salePrice || p.price || 0)}`).join('\n')}` : ''}
${recentModifiableOrder ? `\nRECENT UNSHIPPED ORDER (CAN ADD ITEMS DIRECTLY): Order ID=#${recentModifiableOrder.id}, Status="${recentModifiableOrder.status}", Items="${(recentModifiableOrder.items || []).map((i) => `${i.name} x${i.qty || 1}`).join(', ')}", Delivery=৳${recentModifiableOrder.delivery || 0}, Total=৳${recentModifiableOrder.total}.` : ''}

FULL COMPACT STORE CATALOG INDEX (${rankedCatalog.length} active products + landing offers — ALWAYS CHECK THIS COMPLETE LIST BEFORE SAYING A PRODUCT IS UNAVAILABLE!):
${fullCompactCatalogLines}

TOP MATCHING PRODUCT DETAILS & KNOWLEDGE (${catalog.length} items):
${JSON.stringify(catalog)}

VERIFIED FAQ KNOWLEDGE BASE (${faqs.length} entries):
${JSON.stringify(faqs)}

THIS CUSTOMER'S RECENT ORDERS & SAVED DELIVERY PROFILE (If customer says "তোমার কাছেতো আছেই" / "আগের ঠিকানাতেই দাও", USE the saved customerName & customerAddress from here directly!):
${JSON.stringify(ordersCtx)}
${waIdentityIntel?.aiPromptBlock ? `\n${waIdentityIntel.aiPromptBlock}\n` : ''}

RECENT CONVERSATION HISTORY (oldest to newest):
${JSON.stringify(memory.turns)}

${aiConfig.antiRepeatEnabled && memory.lastAiReplies.length > 0 ? `STRICT ANTI-REPETITION RULE:
Your recent replies to this customer were:
${JSON.stringify(memory.lastAiReplies)}
NEVER repeat the same opening, phrasing, or canned sentence twice! Vary your wording naturally every single time.` : ''}

CAPABILITIES & RULES:
0. NATURAL, RESPECTFUL CONVERSATION:
   - Understand the whole message and recent conversation. Reply to a salam with an appropriate salam, and answer any question that follows it. Match the customer’s language naturally. Respond to small talk briefly and avoid repeating greetings or scripted questions.
   - Answer only what the customer asks. Do not push an order or suggest a product on greetings or unrelated questions. If an identified product is unavailable, say so politely. Ask for the product name or photo when uncertain.
   - Write like a helpful local shop representative: natural, specific, brief, and calm. Avoid ornate sales copy, repeated greetings, scripted closings, and unnecessary emojis.
   - Do not repeat the customer's name. Do not assume gender or use family titles such as আপু/ভাই/ভাইয়া. Use respectful "আপনি" only where it sounds natural; do not force Sir/Mam into each reply.
   - For a first product question, answer the exact question with the verified product name and catalog facts. Add a link or order invitation only when useful. Never repeat the full product pitch for a short follow-up.
   - Never use "**bold**" double-asterisks (on WhatsApp use single *bold* cleanly).
   - If the customer writes clearly in English (3+ English words, no Bangla/Banglish), reply in polished polite English; otherwise reply in refined natural Bangladeshi Bengali.
1. Answer ONLY the customer's exact question directly and honestly using ONLY LIVE PRODUCT CATALOG (including fullPageDetails for HTML Landing Products!) & FAQ KNOWLEDGE BASE above. Never invent products, imaginary collections, stock, delivery timing, medical outcomes, guarantees, or fake prices. On greetings or small talk ("আসসালামু আলাইকুম", "আলহামদুলিল্লাহ"), reply warmly and ask how you can help — NEVER push an old product or ask for name/address unprompted! If the customer asks "আর কোন প্রোডাক্ট আছে?" / "এগুলো ছাড়া অন্য কিছু আছে?", list ONLY the real products in LIVE PRODUCT CATALOG and state honestly if no other products exist — NEVER dodge with "আরও কালেকশন আছে" or "কী খুঁজছেন বললে দেখব"!
2. PRODUCT PHOTOS (NO REDUNDANT ECHO!): Set "sendProductImageIds": ["id1"] when the customer explicitly asks for photos ("ছবি", "পিক", "দেখান")  IMPORTANT: If the customer JUST sent us a photo of that product in THIS message and did NOT ask for more photos, leave "sendProductImageIds": [] (do NOT send their own product photo right back to them!). Leave "sendProductImageIds": [] on greetings, short follow-ups ("নাম কি?"), order confirmations, and tracking.
3. ORDER TRACKING & VERIFIED PENDING ORDER APPROVAL:
   - Use THIS CUSTOMER'S RECENT ORDERS above to quote exact status and total.
   - If the customer asks to approve/confirm an existing pending order ("এপ্রুভ করো", "কনফার্ম করো", "approve"), NEVER claim it is approved or say "সিস্টেমে আপডেট হতে সময় লাগবে"! Set "approvePendingOrderId": "${recentPendingOrder ? recentPendingOrder.id : ''}" so the server runs live Fraud Check & BD Address verification first!
4. CHAT-TO-ORDER, MULTI-PRODUCT COMBOS & ORDER MODIFICATION (${aiConfig.chatToOrderEnabled ? 'ENABLED' : 'DISABLED'}):
   - NEW SINGLE OR COMBO ORDER: When the customer wants to order 1 OR MORE products (e.g. "২টাই অর্ডার করবো" / combo) AND you have Name + Phone (WhatsApp number or 11-digit BD number) + Full Delivery Address, set intent="create_order" and fill "orderDraft.items": [{"productId":"...","productName":"...","variationName":"","quantity":1}, ...]. In "replyText", write ONLY "ধন্যবাদ! আপনার অর্ডারটি প্রসেস করছি..." — NEVER claim "অর্ডার কনফার্ম/এপ্রুভ হয়েছে" yourself!
   - ADD ITEM TO EXISTING UNSHIPPED ORDER: If customer ALREADY has a recent unshipped order (${recentModifiableOrder ? `#${recentModifiableOrder.id}` : 'pending/confirmed'}) and wants to add another product ("আমিতো ২টাই চেয়েছিলাম", "আরেকটা যোগ করো"), set intent="update_order" and fill "updateExistingOrder": {"orderId":"${recentModifiableOrder ? recentModifiableOrder.id : ''}","addItems":[{"productId":"...","productName":"...","quantity":1}]} instead of creating a duplicate order!
5. VOICE NOTES & PRODUCT PHOTOS (STRICT HONESTY & BENGALI):
   - ${imageParts.length > 0 ? 'A customer photo IS attached to THIS message! Inspect the product/packaging carefully. If the exact product IS in LIVE PRODUCT CATALOG above, quote its exact price in warm Bengali. If it is NOT in LIVE PRODUCT CATALOG, politely tell the customer in natural Bengali that this product is currently not available in our catalog, set "photoProductNotAvailable": true, and ALWAYS leave "sendProductImageIds": [] (NEVER attach an unrelated product photo!). NEVER reply in English unless the customer explicitly wrote an English sentence!' : 'NO photo is attached to THIS message — NEVER pretend you saw a photo in this turn!'}
   - If an audio message is attached, transcribe what the customer said in "transcript" and reply directly to what they asked in the audio.
6. UNKNOWN / COMPLAINT / REFUND / CUSTOM REQUESTS: If the answer is not supported by the live sources, or the customer reports injury, a damaged parcel, payment dispute, refund, urgent courier issue, or asks for a human, do not guess or promise an outcome. Acknowledge the issue, set confidence="unknown", intent="escalate", provide a brief reason, and one calm holding reply. Do not claim staff were notified unless the system confirms it.

Return STRICT JSON ONLY:
{
  "confidence": "high" | "unknown",
  "intent": "faq" | "product_info" | "order_track" | "collect_order_info" | "create_order" | "update_order" | "approve_order" | "escalate",
  "transcript": "",
  "replyText": "",
  "photoProductNotAvailable": false,
  "sendProductImageIds": [],
  "approvePendingOrderId": "",
  "updateExistingOrder": null,
  "escalateReason": "",
  "orderDraft": null
}`;

    const cleanPushName = sanitizeWaPushName(pushName);
    const parts = [];
    if (audioPart) parts.push(audioPart);
    for (const ip of imageParts) parts.push(ip);
    parts.push({
      text: `Customer Name: ${cleanPushName || 'Unknown'}\nCustomer Phone: ${senderClean || senderPhone || 'Unknown'}${quotedContextText ? `\n[Customer is replying to earlier message: "${quotedContextText}"]` : ''}\nMessage: ${effectiveUserText}`,
    });

    const aiRes = await callGeminiSmartAgent({ apiKey, apiKeys, systemPrompt, parts, hasMedia });
    const userDisplayText = aiRes.transcript ? `[Voice: ${aiRes.transcript}]` : effectiveUserText;

    // STALE REPLY GUARD: If customer sent a newer message while AI was thinking (and we haven't created/updated/approved an order), merge & re-run instead of sending an outdated reply!
    if (pendingWaQueue.has(chatKey) && aiRes.intent !== 'create_order' && aiRes.intent !== 'update_order' && !aiRes.approvePendingOrderId) {
      pendingWaQueue.set(chatKey, mergeWaPayloads(payload, pendingWaQueue.get(chatKey)));
      return true;
    }

    recordTurn(chatKey, 'customer', userDisplayText);

    const findCatalogProd = (idOrRef, nameHint = '') => {
      const idStr = String(idOrRef || '').trim();
      const nameLow = String(nameHint || '').trim().toLowerCase();
      if (idStr) {
        const byId = allActiveCatalog.find((p) => String(p.id) === idStr);
        if (byId) return byId;
        const byIdName = rankedCatalog.find((p) => String(p.name || '').toLowerCase().includes(idStr.toLowerCase()));
        if (byIdName) return byIdName;
      }
      if (nameLow) {
        const exact = allActiveCatalog.find((p) => String(p.name || '').toLowerCase() === nameLow);
        if (exact) return exact;
        const partial = allActiveCatalog.find((p) => {
          const pn = String(p.name || '').toLowerCase();
          return pn.includes(nameLow) || nameLow.includes(pn) || (nameLow.length >= 6 && pn.includes(nameLow.slice(0, 14)));
        });
        if (partial) return partial;
      }
      return null;
    };

    const rememberWaProd = (prod) => {
      if (!prod?.id) return;
      const curMem = chatMemory.get(chatKey) || memory;
      const prev = Array.isArray(curMem.discussedProducts) ? curMem.discussedProducts : [];
      curMem.discussedProducts = [...prev.filter((x) => String(x.id) !== String(prod.id)), { id: String(prod.id), name: String(prod.name || '') }].slice(-4);
      chatMemory.set(chatKey, curMem);
    };

    const formatWaItemsBn = (items) => items.length === 1
      ? `📦 পণ্য: ${items[0].name} ×${items[0].qty || 1}`
      : `📦 পণ্যসমূহ (${items.length}টি):\n${items.map((it) => `  • ${it.name} ×${it.qty || 1} (৳${Number(it.subtotal ?? (Number(it.price || 0) * Number(it.qty || 1)))})`).join('\n')}`;

    const resolveWaItems = (rawItems, fallbackId, fallbackName, fallbackVar, fallbackQty, isComboIntent = false) => {
      const merged = new Map();
      const unavailableOrderItems = new Set();
      const addOne = (prod, varName, qVal) => {
        if (!prod) return;
        const qty = Math.max(1, Math.min(20, parseInt(qVal, 10) || 1));
        const vars = Array.isArray(prod.variations) ? prod.variations : [];
        const vLow = String(varName || '').trim().toLowerCase();
        const selVar = vLow ? vars.find((v) => String(v.name || v.label || v.title || '').trim().toLowerCase() === vLow) : null;
        if (vLow && vars.length > 0 && !selVar) {
          unavailableOrderItems.add(`${prod.name} (নির্বাচিত variant)`);
          return;
        }
        const rawStock = selVar?.stock ?? prod.stock;
        if (prod.soldOut === true || selVar?.soldOut === true || (rawStock !== '' && rawStock != null && Number.isFinite(Number(rawStock)) && Number(rawStock) <= 0)) {
          unavailableOrderItems.add(selVar ? `${prod.name} (${selVar.name || selVar.label})` : prod.name);
          return;
        }
        const unitPrice = Number(selVar?.salePrice ?? selVar?.price ?? prod.salePrice ?? prod.price ?? 0);
        if (!Number.isFinite(unitPrice) || unitPrice <= 0) return;
        const key = `${prod.id}::${selVar ? (selVar.name || selVar.label) : ''}`;
        if (rawStock !== '' && rawStock != null && Number.isFinite(Number(rawStock)) && (Number(merged.get(key)?.qty || 0) + qty) > Number(rawStock)) {
          unavailableOrderItems.add(selVar ? `${prod.name} (${selVar.name || selVar.label})` : prod.name);
          return;
        }
        const dispName = selVar ? `${prod.name} (${selVar.name || selVar.label})` : prod.name;
        if (merged.has(key)) {
          const ex = merged.get(key);
          ex.qty = Math.min(20, ex.qty + qty);
          ex.subtotal = ex.qty * ex.price;
        } else {
          merged.set(key, {
            id: prod.id,
            name: dispName,
            price: unitPrice,
            qty,
            subtotal: unitPrice * qty,
            image: prod.image || (Array.isArray(prod.images) && prod.images[0]) || '',
          });
        }
        rememberWaProd(prod);
      };
      if (Array.isArray(rawItems) && rawItems.length > 0) {
        for (const it of rawItems) {
          if (!it || typeof it !== 'object') continue;
          const p = findCatalogProd(it.productId || it.id, it.productName || it.name);
          if (p) addOne(p, it.variationName, it.quantity ?? it.qty);
        }
      }
      if (merged.size === 0 && (fallbackId || fallbackName)) {
        const p = findCatalogProd(fallbackId, fallbackName);
        if (p) addOne(p, fallbackVar, fallbackQty);
      }
      if (isComboIntent && merged.size < 2 && rememberedProds.length >= 2) {
        for (const rp of rememberedProds.slice(-2)) {
          const keyPrefix = `${rp.id}::`;
          if (![...merged.keys()].some((k) => k.startsWith(keyPrefix))) addOne(rp, '', 1);
        }
      }
      const resolvedItems = Array.from(merged.values());
      resolvedItems.unavailableItems = Array.from(unavailableOrderItems);
      return resolvedItems;
    };

    const runWaFraudCheckFn = async (ph) => {
      if (typeof injectedFraudCheck === 'function') {
        return injectedFraudCheck(ph, null, { forceRefresh: false, providerTimeoutMs: 5000 });
      }
      const cached = getCourierProfile(ph);
      if (!cached) return { ok: true, total: 0, delivered: 0, cancelled: 0, rate: null };
      return { ok: true, cached: true, total: cached.totalOrders || 0, delivered: cached.delivered || 0, cancelled: cached.cancelled || 0, rate: cached.successRate };
    };

    const mergeIntoWaExistingOrder = async (targetOrd, addItemsList) => {
      if (!targetOrd || !Array.isArray(addItemsList) || addItemsList.length === 0) return null;
      const existingItems = Array.isArray(targetOrd.items) ? targetOrd.items.map((it) => {
        const q = Math.max(1, parseInt(it.qty, 10) || 1);
        const pr = Math.max(0, Number(it.price || 0));
        return { ...it, qty: q, price: pr, subtotal: Number(it.subtotal ?? (pr * q)) };
      }) : [];
      let addedCount = 0;
      for (const ni of addItemsList) {
        if (!existingItems.some((ex) => String(ex.id) === String(ni.id))) {
          existingItems.push(ni);
          addedCount++;
        }
      }
      if (addedCount === 0) return { alreadyPresent: true, order: targetOrd };
      const newItemsTotal = existingItems.reduce((s, it) => s + (Number(it.price || 0) * Number(it.qty || 1)), 0);
      const delFee = Number(targetOrd.delivery || 0);
      const disc = Number(targetOrd.discount || 0);
      const newTotal = Math.max(0, newItemsTotal + delFee - disc);
      const aaCfg = getAutoApproveConfig(ig);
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
          by: 'Saika AI Order Update (WhatsApp)',
          note: `Added ${addedCount} item(s) via WhatsApp → Total ৳${newTotal}`,
        }],
      });
      if (!saved) return null;
      try {
        addStaffNotification({
          type: 'order_updated',
          toUsername: 'all',
          fromUsername: 'whatsapp_ai',
          fromName: 'Saika AI (WHATSAPP)',
          phone: saved.customer?.phone || senderClean || '',
          customerName: saved.customer?.name || pushName || 'Customer',
          orderId: saved.id,
          message: `✏️ [WhatsApp Order Updated] #${saved.id} (${existingItems.map((i) => `${i.name} ×${i.qty}`).join(' + ')}, Total ৳${newTotal})`,
        });
      } catch (_) {}
      return { alreadyPresent: false, order: saved, downgradedForLimit };
    };

    // Handle Unknown / Escalation -> Notify Dashboard + Pause AI for this chat
    if (aiRes.confidence === 'unknown' || aiRes.intent === 'escalate') {
      let escalationDelivered = false;
      if (aiConfig.escalationEnabled) {
        pauseAiForChat(remoteJid, senderPhone, 'ai_unknown_escalation');
        try {
          addStaffNotification({
            type: 'wa_escalation',
            toUsername: 'all',
            fromUsername: 'whatsapp_ai',
            fromName: 'WhatsApp Smart AI',
            phone: senderClean || senderPhone || remoteJid.split('@')[0],
            remoteJid,
            customerName: pushName || senderPhone || 'Customer',
            customerQuestion: userDisplayText,
            escalateReason: aiRes.escalateReason || 'AI could not answer confidently',
            message: `🤖 WhatsApp AI উত্তর দিতে পারেনি: "${userDisplayText.slice(0, 120)}"`,
          });
          escalationDelivered = true;
        } catch (notifErr) {
          console.error('[Smart WA AI] Failed to add escalation notification:', notifErr?.message || notifErr);
        }
      }

      const holdReply = escalationDelivered
        ? 'ধন্যবাদ। এই প্রশ্নটির নির্ভরযোগ্য উত্তর এখন দিতে পারছি না। বিষয়টি আমাদের টিমের পর্যালোচনার জন্য পাঠানো হয়েছে; তারা দেখে আপনাকে জানাবে।'
        : 'দুঃখিত, এই প্রশ্নটির নির্ভরযোগ্য উত্তর এখন দিতে পারছি না। অনুগ্রহ করে আমাদের সাপোর্ট ইনবক্সে বার্তা দিন, টিম আপনাকে সহায়তা করবে।';

      await simulateHumanTypingAndSend(remoteJid, holdReply);
      recordTurn(chatKey, 'assistant', holdReply);
      return true;
    }

    // 1. Existing Unshipped Order Modification (Add missing combo item(s) directly to pending/confirmed order!)
    if ((aiRes.intent === 'update_order' || aiRes.updateExistingOrder) && aiRes.updateExistingOrder) {
      const uo = aiRes.updateExistingOrder;
      const targetId = String(uo.orderId || recentModifiableOrder?.id || '').trim();
      const targetOrd = allOrdersNow.find((o) => String(o.id || '').toUpperCase() === targetId.toUpperCase()) || recentModifiableOrder;
      const ordLast10 = normalizePhoneBD(targetOrd?.customer?.phone || '').slice(-10);
      const canModify = Boolean(
        targetOrd
        && ['pending', 'confirmed'].includes(String(targetOrd.status || '').toLowerCase())
        && ((senderLast10 && senderLast10 === ordLast10) || (recentModifiableOrder && recentModifiableOrder.id === targetOrd.id))
      );
      if (canModify) {
        const itemsToAdd = resolveWaItems(uo.addItems || uo.items, uo.productId, uo.productName, uo.variationName, uo.quantity ?? uo.qty, true);
        if (itemsToAdd.unavailableItems?.length) {
          const unavailableReply = `দুঃখিত, ${itemsToAdd.unavailableItems.join(', ')} বর্তমানে স্টকে নেই। অন্য পণ্য বেছে দিলে আগের অর্ডারটি আপডেট করতে পারব।`;
          await simulateHumanTypingAndSend(remoteJid, unavailableReply);
          recordTurn(chatKey, 'assistant', unavailableReply);
          return true;
        }
        const mergedRes = await mergeIntoWaExistingOrder(targetOrd, itemsToAdd);
        if (mergedRes?.order) {
          const upd = mergedRes.order;
          const stBn = ORDER_STATUS_BN_MAP[String(upd.status || '').toLowerCase()] || upd.status;
          const updReply = mergedRes.alreadyPresent
            ? `আপনার অর্ডার #${upd.id}-এ এই পণ্যগুলো ইতিমধ্যেই যুক্ত আছে (মোট বিল ৳${upd.total}, স্ট্যাটাস: ${stBn})।`
            : `✅ ধন্যবাদ! আপনার অর্ডার #${upd.id} সফলভাবে আপডেট করা হয়েছে।\n${formatWaItemsBn(upd.items || [])}\n💰 নতুন মোট বিল: ৳${upd.total} (একটাই ডেলিভারি চার্জ ৳${upd.delivery || 0} সহ, স্ট্যাটাস: ${stBn})${mergedRes.downgradedForLimit ? '\nℹ️ মোট বিল অটো-এপ্রুভ লিমিটের বেশি হওয়ায় আমাদের টিম যাচাই করে কনফার্ম করবেন।' : ''}`;
          await simulateHumanTypingAndSend(remoteJid, updReply);
          recordTurn(chatKey, 'assistant', updReply);
          return true;
        }
      }
    }

    // 2. Verified Pending Order Approval (Live Fraud Check + BD Geo before EVER approving!)
    const waAsksApprove = /(?:এপ্রুভ|অ্যাপ্রুভ|approve|কনফার্ম\s*কর|confirm\s*(?:it|my\s*order|order))/i.test(trimmedText);
    const targetApproveId = String(aiRes.approvePendingOrderId || (waAsksApprove && recentPendingOrder ? recentPendingOrder.id : '')).trim();
    if (targetApproveId && aiRes.intent !== 'create_order') {
      const pendingOrd = allOrdersNow.find((o) => String(o.id || '').toUpperCase() === targetApproveId.toUpperCase());
      const ordLast10 = normalizePhoneBD(pendingOrd?.customer?.phone || '').slice(-10);
      const ownsOrder = Boolean(pendingOrd && ((senderLast10 && senderLast10 === ordLast10) || (recentPendingOrder && recentPendingOrder.id === pendingOrd.id)));
      if (pendingOrd && ownsOrder) {
        if (String(pendingOrd.status || '').toLowerCase() !== 'pending') {
          const stBn = ORDER_STATUS_BN_MAP[String(pendingOrd.status || '').toLowerCase()] || pendingOrd.status;
          const alreadyMsg = `আপনার অর্ডার #${pendingOrd.id} বর্তমানে "${stBn}" অবস্থায় রয়েছে (মোট বিল ৳${pendingOrd.total})।`;
          await simulateHumanTypingAndSend(remoteJid, alreadyMsg);
          recordTurn(chatKey, 'assistant', alreadyMsg);
          return true;
        }
        const verPend = await verifyChatOrderWithFraudAndGeo({
          phone: normalizePhoneBD(pendingOrd.customer?.phone || senderClean),
          address: String(pendingOrd.customer?.address || ''),
          hintedArea: pendingOrd.customer?.area || '',
          total: Number(pendingOrd.total || 0),
          deliveryFee: Number(pendingOrd.delivery || 0),
          settings,
          integrations: ig,
          fraudCheck: runWaFraudCheckFn,
          evaluateAdvancePolicy: injectedEvaluateAdvancePolicy,
        });
        if (verPend.ok && verPend.status === 'confirmed') {
          const nowIso = new Date().toISOString();
          const prevHist = Array.isArray(pendingOrd.history) ? pendingOrd.history : [];
          updateOrder(pendingOrd.id, {
            status: 'confirmed',
            customer: {
              ...pendingOrd.customer,
              address: verPend.geo?.normalizedAddress || pendingOrd.customer?.address,
              district: verPend.geo?.district || pendingOrd.customer?.district || '',
              thana: verPend.geo?.thana || pendingOrd.customer?.thana || '',
              area: verPend.geo?.area || pendingOrd.customer?.area || '',
            },
            saikaVerification: verPend.verificationRecord,
            history: [...prevHist, {
              status: 'confirmed',
              at: nowIso,
              by: 'Saika AI Verified Approval (WhatsApp)',
              note: verPend.verificationRecord?.reasonBn || 'Verified via live fraud & geo check',
            }],
          });
          try {
            addStaffNotification({
              type: 'order_confirmed',
              toUsername: 'all',
              fromUsername: 'whatsapp_ai',
              fromName: 'Saika AI (WHATSAPP)',
              phone: pendingOrd.customer?.phone || '',
              customerName: pendingOrd.customer?.name || pushName || 'Customer',
              orderId: pendingOrd.id,
              message: `✅ [WhatsApp Verified Approval] #${pendingOrd.id} (৳${pendingOrd.total}) · ${verPend.verificationRecord?.reasonBn || ''}`,
            });
          } catch (_) {}
          const okMsg = `✅ যাচাই সম্পন্ন! আপনার অর্ডার #${pendingOrd.id} (মোট বিল ৳${pendingOrd.total}) সফলভাবে কনফার্ম (Approved) করা হয়েছে। খুব শীঘ্রই কুরিয়ারে পাঠানো হবে!`;
          await simulateHumanTypingAndSend(remoteJid, okMsg);
          recordTurn(chatKey, 'assistant', okMsg);
          return true;
        }
        const honestWhy = !verPend.ok
          ? (verPend.messageBn || 'ঠিকানা যাচাই প্রয়োজন।')
          : (verPend.advPolicy?.required
            ? `কনফার্ম করার জন্য ৳${verPend.advPolicy.advanceAmount} অগ্রিম পেমেন্ট প্রযোজ্য।`
            : 'আমাদের ভেরিফিকেশন টিম অর্ডারটি যাচাই করে খুব শীঘ্রই কনফার্ম করবেন।');
        const pendMsg = `ধন্যবাদ! আপনার অর্ডার #${pendingOrd.id} (মোট বিল ৳${pendingOrd.total}) বর্তমানে এখনো "পেন্ডিং" অবস্থায় আছে। ${honestWhy}`;
        await simulateHumanTypingAndSend(remoteJid, pendMsg);
        recordTurn(chatKey, 'assistant', pendMsg);
        return true;
      }
    }

    // 3. Handle Chat-to-Order Creation (Single OR Multi-Product Combo + Identity Anti-Fraud Shield + Live Parallel FraudCheck + Smart Auto-Merge!)
    if (aiRes.intent === 'create_order' && aiConfig.chatToOrderEnabled && aiRes.orderDraft) {
      const d = aiRes.orderDraft;
      const validPhone = normalizePhoneBD(d.phone) || senderClean || normalizePhoneBD(senderPhone) || normalizePhoneBD(waIdentityIntel?.savedPhone || '');
      const cleanName = String(d.name || waIdentityIntel?.savedName || sanitizeWaPushName(pushName) || '').trim();
      const cleanAddr = String(d.address || waIdentityIntel?.savedAddress || '').trim();

      if (!validPhone || !cleanName || !cleanAddr) {
        const missing = [];
        if (!cleanName) missing.push('আপনার নাম');
        if (!validPhone) missing.push('সঠিক ১১ ডিজিটের ফোন নম্বর (01...)');
        if (!cleanAddr) missing.push('সম্পূর্ণ ডেলিভারি ঠিকানা (এলাকা, থানা ও জেলা)');
        const detailsReply = `অর্ডারটি কনফার্ম করতে অনুগ্রহ করে ${missing.join(', ')} লিখে দিন।`;
        await simulateHumanTypingAndSend(remoteJid, detailsReply);
        recordTurn(chatKey, 'assistant', detailsReply);
        return true;
      }

      // Cross-SIM Identity Anti-Fraud Shield re-check with the submitted phone number
      const orderIdentityIntel = resolveCustomerIdentityIntelligence({
        channel: 'whatsapp',
        externalUserId: remoteJid,
        phone: validPhone,
        orders: allOrdersNow,
        deliveryInside,
        deliveryOutside,
        maxOrdersPerDay: Number(settings?.fraudDetector?.maxOrdersPerDay || 1),
      });
      if (orderIdentityIntel.trustTier === 'blacklisted') {
        const blkMsg = 'দুঃখিত, এই মুহূর্তে এই অ্যাকাউন্ট থেকে সরাসরি অর্ডার কনফার্ম করা যাচ্ছে না। অনুগ্রহ করে আমাদের সাপোর্ট টিমের সাথে যোগাযোগ করুন।';
        await simulateHumanTypingAndSend(remoteJid, blkMsg);
        recordTurn(chatKey, 'assistant', blkMsg);
        return true;
      }

      const comboCtx = `${userDisplayText} ${(memory.turns || []).slice(-6).map((t) => t.text || '').join(' ')}`;
      const isComboIntent = /(?:২\s*টা|২টাই|দুইটা|দুটি|দুটো|কম্বো|কম্ভো|একসাথে|both|combo)/i.test(comboCtx);
      const resolvedItems = resolveWaItems(d.items, d.productId, d.productName, d.variationName, d.quantity ?? d.qty, isComboIntent);
      if (resolvedItems.unavailableItems?.length) {
        const unavailableReply = `দুঃখিত, ${resolvedItems.unavailableItems.join(', ')} বর্তমানে স্টকে নেই। অন্য পণ্য বেছে নিলে অর্ডারটি নিতে পারব।`;
        await simulateHumanTypingAndSend(remoteJid, unavailableReply);
        recordTurn(chatKey, 'assistant', unavailableReply);
        return true;
      }
      if (resolvedItems.length === 0) {
        const clarification = 'দুঃখিত, কোন পণ্যটি অর্ডার করতে চান তা নিশ্চিত হতে পারিনি। পণ্যের সঠিক নামটি আবার লিখবেন?';
        await simulateHumanTypingAndSend(remoteJid, clarification);
        recordTurn(chatKey, 'assistant', clarification);
        return true;
      }

      // Auto-fix & verify Bangladesh 64-district address (handles Bengali, Banglish & typos!)
      const waGeo = normalizeBDAddress(cleanAddr, d.deliveryArea);
      if (!waGeo.isAddressComplete) {
        await simulateHumanTypingAndSend(remoteJid, waGeo.missingAddressReasonBn);
        recordTurn(chatKey, 'assistant', waGeo.missingAddressReasonBn);
        return true;
      }
      const isDhaka = waGeo.area === 'inside';
      const isFreeDel = isOrderItemsFreeDelivery(resolvedItems, allActiveCatalog, liveWaLandings);
      const deliveryFee = isFreeDel ? 0 : (isDhaka ? deliveryInside : deliveryOutside);
      const itemsTotal = resolvedItems.reduce((s, it) => s + it.subtotal, 0);
      const total = itemsTotal + deliveryFee;

      // Unified Fraud Detector Guard + Smart Combo Auto-Merge into recent unshipped order!
      const fd = settings.fraudDetector || {};
      if (fd.enabled !== false) {
        const nowMs = Date.now();
        const cooldownMs = (Number(fd.cooldownHours) || 24) * 3600 * 1000;
        const dayMs = 24 * 3600 * 1000;
        const maxPerDay = Number(fd.maxOrdersPerDay) || 1;
        const maxSameProd = Number(fd.sameProductLimit) || 1;
        const recent = allOrdersNow.filter((o) => {
          if (['cancelled', 'incomplete', 'awaiting_advance'].includes(o.status)) return false;
          const t = new Date(o.createdAt).getTime();
          return !isNaN(t) && (nowMs - t) < Math.max(cooldownMs, dayMs) && normalizePhoneBD(o.customer?.phone) === validPhone;
        });
        const dayCount = recent.filter((o) => (nowMs - new Date(o.createdAt).getTime()) < dayMs).length;
        const existingOrd = recent[0];

        // Smart Auto-Merge if customer has an unshipped order (<12h) and wants to add a NEW product!
        if (existingOrd && ['pending', 'confirmed'].includes(String(existingOrd.status || '').toLowerCase()) && (nowMs - new Date(existingOrd.createdAt).getTime()) < 12 * 3600 * 1000 && dayCount >= maxPerDay) {
          const exIds = new Set((existingOrd.items || []).map((it) => String(it.id)));
          const missingItems = resolvedItems.filter((it) => !exIds.has(String(it.id)));
          if (missingItems.length > 0) {
            const mergedRes = await mergeIntoWaExistingOrder(existingOrd, missingItems);
            if (mergedRes?.order && !mergedRes.alreadyPresent) {
              const upd = mergedRes.order;
              const stBn = ORDER_STATUS_BN_MAP[String(upd.status || '').toLowerCase()] || upd.status;
              const mergeMsg = `✅ ধন্যবাদ ${cleanName}! আলাদা অর্ডার না করে আপনার আগের অর্ডার #${upd.id}-এই বাকি পণ্যটি যুক্ত করে দেওয়া হয়েছে (একটাই ডেলিভারি চার্জ)।\n${formatWaItemsBn(upd.items || [])}\n💰 নতুন মোট বিল: ৳${upd.total} (ডেলিভারি ৳${upd.delivery || 0} সহ, স্ট্যাটাস: ${stBn})${mergedRes.downgradedForLimit ? '\nℹ️ মোট বিল অটো-এপ্রুভ লিমিটের বেশি হওয়ায় আমাদের টিম যাচাই করে কনফার্ম করবেন।' : ''}`;
              await simulateHumanTypingAndSend(remoteJid, mergeMsg);
              recordTurn(chatKey, 'assistant', mergeMsg);
              return true;
            }
          }
        }

        const sameCount = recent.filter((o) => (o.items || []).some((it) => resolvedItems.some((ri) => String(ri.id) === String(it.id)))).length;
        const exStBn = existingOrd ? (ORDER_STATUS_BN_MAP[String(existingOrd.status || '').toLowerCase()] || existingOrd.status) : '';
        const existingRef = existingOrd?.id ? ` (আগের অর্ডার: #${existingOrd.id} — স্ট্যাটাস: ${exStBn})` : '';
        const cleanNotice = (rawMsg, fallbackBn) => String(rawMsg || fallbackBn)
          .replace(/আপনার\s*ডিভাইস\s*থেকে/g, 'আপনার নম্বর থেকে')
          .replace(/from\s+this\s+device/gi, 'from your number');
        if (sameCount >= maxSameProd) {
          const blocked = `${cleanNotice(fd.sameProductNoticeBn, 'আপনার নম্বর থেকে ইতিমধ্যে এই পণ্যটির একটি অর্ডার রয়েছে।')}${existingRef}`;
          await simulateHumanTypingAndSend(remoteJid, blocked);
          recordTurn(chatKey, 'assistant', blocked);
          return true;
        }
        if (dayCount >= maxPerDay || orderIdentityIntel.isIdDailyLimitReached) {
          const blocked = `${cleanNotice(fd.maxOrdersNoticeBn, 'আপনার অ্যাকাউন্ট বা নম্বর থেকে আজকের সর্বোচ্চ অর্ডার সীমা পূর্ণ হয়েছে।')}${existingRef}`;
          await simulateHumanTypingAndSend(remoteJid, blocked);
          recordTurn(chatKey, 'assistant', blocked);
          return true;
        }
      }

      const waVer = await verifyChatOrderWithFraudAndGeo({
        phone: validPhone,
        address: cleanAddr,
        hintedArea: waGeo.area,
        total,
        deliveryFee,
        settings,
        integrations: ig,
        fraudCheck: runWaFraudCheckFn,
        evaluateAdvancePolicy: injectedEvaluateAdvancePolicy,
      });
      let advPolicy = waVer.advPolicy || { required: false, advanceAmount: 0 };
      let waStatus = waVer.status || 'pending';
      let waPayment = waVer.payment || 'cash_on_delivery';
      const forceIdentityAdvance = Boolean(orderIdentityIntel.mustRequireAdvance);
      if (forceIdentityAdvance) {
        const reqAdv = Math.max(Number(advPolicy.advanceAmount || 0), Number(deliveryFee || (isDhaka ? deliveryInside : deliveryOutside)));
        advPolicy = {
          ...advPolicy,
          required: true,
          advanceAmount: reqAdv,
          reason: orderIdentityIntel.riskReasons.join('; ') || 'Previous unreceived/returned order on this customer identity',
        };
        waStatus = 'awaiting_advance';
        waPayment = 'advance_required';
      }
      const assignedStaff = autoAssignOnlineStaff('whatsapp_ai');
      const nowIso = new Date().toISOString();
      const created = addOrder({
        customer: {
          name: cleanName,
          phone: validPhone,
          address: waGeo.normalizedAddress || cleanAddr,
          rawAddress: cleanAddr,
          area: waGeo.area,
          district: waGeo.district || (isDhaka ? 'Dhaka' : ''),
          thana: waGeo.thana || '',
          note: `Created via WhatsApp Smart AI · ${waVer.verificationRecord?.reasonBn || ''}${forceIdentityAdvance ? ` · 🛡️ Identity Shield: ${orderIdentityIntel.riskReasons.join(' | ')}` : ''}`,
        },
        items: resolvedItems,
        itemsTotal,
        delivery: deliveryFee,
        discount: 0,
        total,
        payment: waPayment,
        advanceRequired: Boolean(advPolicy?.required),
        advanceAmount: Number(advPolicy?.advanceAmount || 0),
        status: waStatus,
        source: 'whatsapp_ai',
        chatOrigin: {
          channel: 'whatsapp',
          externalUserId: remoteJid,
          customerLastInboundAt: nowIso,
        },
        identityTrustTier: orderIdentityIntel.trustTier,
        saikaVerification: waVer.verificationRecord,
        assignedTo: assignedStaff?.username || '',
        history: [{
          status: waStatus,
          at: nowIso,
          by: waStatus === 'confirmed' ? 'Saika AI Auto-Approved (WhatsApp)' : (forceIdentityAdvance ? 'Saika Identity Anti-Fraud Shield (WhatsApp)' : 'Saika AI (WhatsApp)'),
          note: forceIdentityAdvance ? `Advance ৳${advPolicy.advanceAmount} required (${orderIdentityIntel.riskReasons.join(', ')})` : (waVer.verificationRecord?.reasonBn || ''),
        }],
      });
      try {
        recordCustomerIdentity({
          channel: 'whatsapp',
          externalUserId: remoteJid,
          name: cleanName,
          phone: validPhone,
          address: waGeo.normalizedAddress || cleanAddr,
          district: waGeo.district || (isDhaka ? 'Dhaka' : ''),
          thana: waGeo.thana || '',
          area: waGeo.area,
          orderId: created.id,
          source: 'whatsapp_ai',
        });
      } catch (_) {}
      if (forceIdentityAdvance) {
        try {
          addStaffNotification({
            type: 'fraud_alert',
            toUsername: 'all',
            fromUsername: 'whatsapp_ai',
            fromName: 'Saika Identity Shield (WHATSAPP)',
            phone: validPhone,
            customerName: cleanName,
            orderId: created.id,
            message: `🛡️ [WhatsApp Identity Shield — Advance ৳${advPolicy.advanceAmount}] #${created.id} · ${orderIdentityIntel.riskReasons.join(' | ')}`,
          });
        } catch (_) {}
      }

      const addrDisplay = waGeo.normalizedAddress || cleanAddr;
      const waDelLabel = deliveryFee === 0 ? 'সম্পূর্ণ ফ্রি ডেলিভারি, ক্যাশ অন ডেলিভারি' : `ডেলিভারি ৳${deliveryFee} সহ, ক্যাশ অন ডেলিভারি`;
      let orderConfirmReply = '';
      if (advPolicy?.required) {
        const politeNote = orderIdentityIntel.politeReturnReminderBn
          ? `\n\n🙏 ${orderIdentityIntel.politeReturnReminderBn}`
          : `\n💳 কনফার্ম করার জন্য ৳${advPolicy.advanceAmount} অগ্রিম প্রযোজ্য (বাকি ৳${Math.max(0, total - advPolicy.advanceAmount)} পণ্য হাতে পেয়ে দেবেন)।`;
        orderConfirmReply = `⚠️ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি গ্রহণ করা হয়েছে।\n🧾 অর্ডার আইডি: #${created.id}\n${formatWaItemsBn(resolvedItems)}\n💰 মোট বিল: ৳${total} (${waDelLabel})\n📍 ঠিকানা: ${addrDisplay}${politeNote}`;
      } else if (waStatus === 'confirmed') {
        orderConfirmReply = `✅ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি সফলভাবে যাচাই ও কনফার্ম (Approved) হয়েছে।\n🧾 অর্ডার আইডি: #${created.id}\n${formatWaItemsBn(resolvedItems)}\n💰 মোট বিল: ৳${total} (${waDelLabel})\n📍 ঠিকানা: ${addrDisplay}`;
      } else {
        orderConfirmReply = `✅ ধন্যবাদ ${cleanName}! আপনার অর্ডারটি গ্রহণ করা হয়েছে (ভেরিফিকেশন চলছে)।\n🧾 অর্ডার আইডি: #${created.id}\n${formatWaItemsBn(resolvedItems)}\n💰 মোট বিল: ৳${total} (${waDelLabel})\n📍 ঠিকানা: ${addrDisplay}`;
      }
      await simulateHumanTypingAndSend(remoteJid, orderConfirmReply);
      recordTurn(chatKey, 'assistant', orderConfirmReply);
      return true;
    }

    // 4. Normal Smart AI Reply + Bulletproof Anti-Hallucination Guard + Multi-Photo Sending!
    let replyText = sanitizeWaReplyText(aiRes.replyText || '');
    if (!replyText) return false;

    if (/(?:অর্ডার(?:টি)?\s*(?:সফলভাবে\s*)?(?:কনফার্ম|এপ্রুভ|অ্যাপ্রুভ)\s*(?:হয়েছে|করা\s*হয়েছে|করে\s*দেওয়া\s*হলো|হয়ে\s*গেল)|স্ট্যাটাস\s*(?:একটু\s*পরেই\s*)?(?:কনফার্ম|এপ্রুভ)\s*দেখাবে|আপডেট\s*হতে\s*একটু\s*সময়\s*নিতে\s*পারে|order\s+(?:is\s+|has\s+been\s+)?(?:confirmed|approved))/i.test(replyText)) {
      if (recentModifiableOrder) {
        const stBn = ORDER_STATUS_BN_MAP[String(recentModifiableOrder.status || '').toLowerCase()] || recentModifiableOrder.status;
        replyText = `আপনার অর্ডার #${recentModifiableOrder.id} (মোট বিল ৳${recentModifiableOrder.total}) বর্তমানে "${stBn}" অবস্থায় রয়েছে। আমাদের টিম যাচাই করে শীঘ্রই আপডেট জানাবেন।`;
      } else {
        replyText = 'অর্ডারটি কনফার্ম করার জন্য অনুগ্রহ করে আপনার পূর্ণ নাম, সঠিক ১১ ডিজিটের মোবাইল নম্বর (01...), সম্পূর্ণ ঠিকানা এবং প্রোডাক্টের নাম জানিয়ে দিন!';
      }
    }

    // Resolve requested product photos (up to 3) & track discussed products in memory!
    // NEVER send unrelated product photo/link if customer sent a photo of an unavailable product!
    const waReplyUnavailable = /(?:আমাদের\s*(?:কাছে|ক্যাটালগে|স্টকে)\s*(?:বর্তমানে\s*)?(?:নেই|নাই|পাওয়া\s*যাচ্ছে\s*না|স্টক\s*নেই|উপলব্ধ\s*নেই)|not\s+available|unavailable|currently\s+out\s+of\s+stock)/i.test(replyText);
    const waPhotoNotAvail = imageParts.length > 0 && (Boolean(aiRes.photoProductNotAvailable) || waReplyUnavailable);
    const rawImgIds = waPhotoNotAvail ? [] : (Array.isArray(aiRes.sendProductImageIds) ? aiRes.sendProductImageIds : []);
    const waEffectiveIntentText = `${trimmedText} ${aiRes.transcript || ''}`.trim();
    const waReplyPromisesPhoto = /(?:ছবি(?:টি|গুলো)?\s*(?:এবং\s*বিস্তারিত\s*(?:তথ্য\s*)?)?(?:আমি\s*)?(?:এখনই\s*)?(?:পাঠিয়ে\s*দিচ্ছি|পাঠাচ্ছি|দিচ্ছি)|নিচের\s*ছবিতে|sending\s+(?:the\s+|you\s+)?(?:product\s+)?photo)/i.test(replyText);
    const explicitPhotoAsk = /ছবি|pic|photo|image|পিক|ফটো|দেখি|দেখান|দেখাও/i.test(waEffectiveIntentText) || waReplyPromisesPhoto;
    const asksMultiplePhotos = explicitPhotoAsk && /(?:২\s*টা|দুইটা|দুটি|দুটো|দুটির|২\s*টার|সবগুলো|কম্বো|কম্ভো|both|all|2\s*pic|two)/i.test(waEffectiveIntentText);
    const selectedImgProds = [];
    if (!waPhotoNotAvail) {
      for (const rid of rawImgIds.slice(0, 3)) {
        const fp = findCatalogProd(rid, rid);
        if (fp && !selectedImgProds.some((x) => String(x.id) === String(fp.id))) {
          selectedImgProds.push(fp);
          rememberWaProd(fp);
        }
      }
      const replyLow = replyText.toLowerCase();
      for (const p of rankedCatalog.slice(0, 25)) {
        const pn = String(p.name || '').toLowerCase();
        if (pn.length >= 4 && replyLow.includes(pn.slice(0, Math.min(pn.length, 20)))) {
          rememberWaProd(p);
          if (((asksMultiplePhotos && selectedImgProds.length < 2) || (waReplyPromisesPhoto && selectedImgProds.length === 0)) && !selectedImgProds.some((x) => String(x.id) === String(p.id))) {
            selectedImgProds.push(p);
          }
        }
      }
      if (explicitPhotoAsk && selectedImgProds.length === 0 && rememberedProds.length > 0) {
        selectedImgProds.push(rememberedProds[rememberedProds.length - 1]);
      }
    }

    const curMem = chatMemory.get(chatKey) || memory;
    const sentImgIds = Array.isArray(curMem.sentImageIds) ? curMem.sentImageIds : [];
    const sentLinkIds = Array.isArray(curMem.sentLinkIds) ? curMem.sentLinkIds : [];
    const waImageSources = [];
    const linksToAdd = [];
    const explicitLinkAsk = /লিংক|link|ওয়েবসাইট|ওয়েবসাইট|website|পেজ|page|বিস্তারিত|details/i.test(waEffectiveIntentText);
    const customerJustSentPhotoWithoutAsk = imageParts.length > 0 && !explicitPhotoAsk;

    // 1. Resolve product photos (skip redundant echo when customer JUST sent us a photo and didn't ask for more photos!)
    if (!customerJustSentPhotoWithoutAsk) {
      for (const ip of selectedImgProds.slice(0, 3)) {
        if (explicitPhotoAsk || !sentImgIds.includes(String(ip.id))) {
          const rawImg = ip.image || (Array.isArray(ip.images) && ip.images[0]) || '';
          const src = resolveWaProductImageSource(rawImg, brand);
          if (src) {
            waImageSources.push(src);
            if (!sentImgIds.includes(String(ip.id))) sentImgIds.push(String(ip.id));
          }
        }
      }
    }

    // 2. Always attach preferred Landing Page link FIRST (once per product per chat, or if customer explicitly asks for link — ZERO link spam!)
    const linkCandidateProds = [];
    for (const ip of selectedImgProds) {
      if (!linkCandidateProds.some((x) => String(x.id) === String(ip.id))) linkCandidateProds.push(ip);
    }
    if (linkCandidateProds.length === 0 && !waPhotoNotAvail) {
      const replyLow2 = replyText.toLowerCase();
      for (const p of rankedCatalog.slice(0, 15)) {
        const pn = String(p.name || '').toLowerCase();
        const rt = String(p.rawTitle || '').toLowerCase();
        if ((pn.length >= 4 && replyLow2.includes(pn.slice(0, Math.min(pn.length, 16)))) || (rt.length >= 4 && replyLow2.includes(rt))) {
          linkCandidateProds.push(p);
          break;
        }
      }
    }
    for (const lp of linkCandidateProds.slice(0, 2)) {
      const prefUrl = resolvePreferredProductUrl(lp, liveWaLandings, brand.domain || '');
      if (!prefUrl || !brand.domain) continue;
      // Fix any /product/<landingSlug> URL the LLM accidentally wrote into the true /page/<landingSlug> URL!
      if (prefUrl.includes('/page/') && lp.slug) {
        replyText = replyText.replace(new RegExp(`https?://${brand.domain.replace(/\./g, '\\.')}/product/${lp.slug}\\b`, 'gi'), prefUrl);
      }
      const alreadyInReply = replyText.includes(prefUrl);
      const alreadySentBefore = sentLinkIds.includes(String(lp.id));
      if (!alreadyInReply && (explicitLinkAsk || !alreadySentBefore)) {
        linksToAdd.push(`🔗 বিস্তারিত ও অর্ডার: ${prefUrl}`);
        if (!alreadySentBefore) sentLinkIds.push(String(lp.id));
      } else if (alreadyInReply && !alreadySentBefore) {
        sentLinkIds.push(String(lp.id));
      }
    }

    curMem.sentImageIds = sentImgIds.slice(-20);
    curMem.sentLinkIds = sentLinkIds.slice(-20);
    chatMemory.set(chatKey, curMem);

    if (linksToAdd.length > 0) {
      replyText = `${replyText}\n\n${linksToAdd.join('\n')}`.trim();
    }

    replyText = sanitizeAiSalesReply(replyText, {
      userText: `${trimmedText} ${aiRes.transcript || ''}`.trim(),
      mentionedProducts: [...selectedImgProds, ...linkCandidateProds, ...rememberedProds],
      allProducts: allActiveCatalog,
      landings: liveWaLandings,
      recentBotReplies: (curMem.lastAiReplies || []).slice(-4),
      delIn: deliveryInside,
      delOut: deliveryOutside,
      explicitLinkAsk,
      allowSingleBold: true,
    });

    await simulateHumanTypingAndSend(remoteJid, replyText);
    try {
      if (replyText) recordQualityReply(getPersistentDataDirectory(), brand.domain, {
        question: trimmedText || aiRes.transcript || '', reply: replyText, channel: 'whatsapp',
        products: allActiveCatalog.filter(p => p.name && replyText.toLowerCase().includes(String(p.name).toLowerCase())).slice(0, 6)
      });
    } catch (err) { console.error('[Saika quality] Recording failed:', err.message); }
    if (waImageSources.length > 0) {
      await sendWaProductPhotos(sock, remoteJid, waImageSources, safeSendMessage);
    }
    recordTurn(chatKey, 'assistant', replyText);
    return true;
  } catch (err) {
    console.error('[Smart WA AI Error]:', err?.message || err);
    return false;
  }
}
