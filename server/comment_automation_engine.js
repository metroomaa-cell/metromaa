import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { extractLiveLandingProducts, resolvePreferredProductUrl } from './landing_product_extractor.js';

const DEFAULT_BLACKLIST_WORDS = [
  'ফেইক', 'ভুয়া', 'বাটপার', 'প্রতারক', 'চোর', 'ধান্দাবাজ', 'নকল মাল', 'scam', 'fraud', 'fake page', 'cheat',
];

const BN_DIGIT_MAP = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
function toAsciiDigits(str) {
  return String(str || '').replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] || d);
}

function extractBDPhone(text) {
  const ascii = toAsciiDigits(text).replace(/[\s\-()]/g, '');
  const m = ascii.match(/(?:\+?88)?(01[3-9]\d{8})/);
  return m ? m[1] : '';
}

function isPureNoiseOrTagOnly(text) {
  const t = String(text || '').trim();
  if (!t) return true;
  // Pure punctuation, dots, or emojis without letters/digits
  const stripped = t.replace(/[\s.,!?।…~*_\-+/\\()[\]{}"'❤️💖😍👍🔥✨🌸🎉👏🙏😊🥰💯👌]+/gu, '');
  if (!stripped) return true;
  if (stripped.length <= 1 && !/^(?:p|দ)$/i.test(stripped)) return true;
  return false;
}

export function createCommentAutomationEngine(deps) {
  const {
    getPersistentDataDirectory,
    getIntegrations,
    saveIntegrations,
    getSettings,
    getCatalog,
    getLandings,
    resolveStoreBrand,
    resolveOmniGeminiKey,
    getOmniConfig,
    addStaffNotification,
    cleanBDPhone,
  } = deps;

  const seenCommentIds = new Map(); // commentId -> ts (dedupe webhook retries & poller)
  const dmSentPerPostUser = new Map(); // `${postId}:${userId}` -> ts (prevent repeat DM spam on same post)
  const postContextCache = new Map(); // postId -> { caption, permalink, imageUrl, fetchedAt }
  let pollBusy = false;

  // Hydrate persistent dedupe set from comment_automation_log.json on startup so PM2 restarts NEVER double-reply!
  function isKnownProcessedOrOwnId(commentId) {
    if (!commentId) return false;
    const cid = String(commentId).trim();
    if (seenCommentIds.has(cid)) return true;
    try {
      const logs = loadCommentLogs();
      for (const l of logs) {
        if (String(l.commentId || '') === cid || String(l.publicReplyId || '') === cid) {
          seenCommentIds.set(cid, Date.now());
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  function getLogPath() {
    return join(getPersistentDataDirectory(), 'comment_automation_log.json');
  }

  function loadCommentLogs() {
    try {
      const p = getLogPath();
      if (existsSync(p)) {
        const parsed = JSON.parse(readFileSync(p, 'utf8'));
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return [];
  }

  function saveCommentLogs(logs) {
    try {
      const p = getLogPath();
      const dir = dirname(p);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      writeFileSync(p, JSON.stringify((Array.isArray(logs) ? logs : []).slice(0, 300), null, 2));
    } catch (e) {
      console.error('[CommentAI] Save log error:', e?.message);
    }
  }

  function appendCommentLog(entry) {
    const logs = loadCommentLogs();
    logs.unshift({
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      at: new Date().toISOString(),
      ...entry,
    });
    saveCommentLogs(logs);
  }

  function getCommentConfig() {
    const ig = getIntegrations() || {};
    const raw = ig?.omnichannel?.commentAutomation || {};
    const legacyFb = ig?.omnichannel?.messenger || {};
    const blacklist = Array.isArray(raw.blacklistWords)
      ? raw.blacklistWords.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 100)
      : DEFAULT_BLACKLIST_WORDS;
    const pins = Array.isArray(raw.postProductPins)
      ? raw.postProductPins
          .filter((x) => x && String(x.postId || '').trim())
          .map((x) => ({
            postId: String(x.postId).trim(),
            label: String(x.label || '').trim().slice(0, 80),
            productIds: Array.isArray(x.productIds) ? x.productIds.map((id) => String(id).trim()).filter(Boolean).slice(0, 4) : [],
            customOfferNote: String(x.customOfferNote || '').trim().slice(0, 240),
          }))
          .slice(0, 60)
      : [];

    return {
      enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : Boolean(legacyFb.commentAutoDm !== false),
      instagramEnabled: raw.instagramEnabled !== false,
      privateDmEnabled: raw.privateDmEnabled !== false,
      priceMode: raw.priceMode === 'public_and_inbox' ? 'public_and_inbox' : 'inbox_first',
      autoLikeEnabled: raw.autoLikeEnabled !== false,
      autoHidePhoneComments: raw.autoHidePhoneComments !== false,
      autoHideSpamAbuse: raw.autoHideSpamAbuse !== false,
      humanDelayMinSec: Math.max(0, Math.min(15, Number(raw.humanDelayMinSec ?? 3) || 3)),
      humanDelayMaxSec: Math.max(1, Math.min(20, Number(raw.humanDelayMaxSec ?? 6) || 6)),
      blacklistWords: blacklist,
      postProductPins: pins,
    };
  }

  function saveCommentConfigPatch(patch = {}) {
    const ig = getIntegrations() || {};
    const curOmni = ig.omnichannel || {};
    const curCfg = getCommentConfig();
    const nextCfg = {
      ...curCfg,
      ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
      ...(typeof patch.instagramEnabled === 'boolean' ? { instagramEnabled: patch.instagramEnabled } : {}),
      ...(typeof patch.privateDmEnabled === 'boolean' ? { privateDmEnabled: patch.privateDmEnabled } : {}),
      ...(patch.priceMode === 'inbox_first' || patch.priceMode === 'public_and_inbox' ? { priceMode: patch.priceMode } : {}),
      ...(typeof patch.autoLikeEnabled === 'boolean' ? { autoLikeEnabled: patch.autoLikeEnabled } : {}),
      ...(typeof patch.autoHidePhoneComments === 'boolean' ? { autoHidePhoneComments: patch.autoHidePhoneComments } : {}),
      ...(typeof patch.autoHideSpamAbuse === 'boolean' ? { autoHideSpamAbuse: patch.autoHideSpamAbuse } : {}),
      ...(patch.humanDelayMinSec !== undefined ? { humanDelayMinSec: Math.max(0, Math.min(15, Number(patch.humanDelayMinSec) || 0)) } : {}),
      ...(patch.humanDelayMaxSec !== undefined ? { humanDelayMaxSec: Math.max(1, Math.min(20, Number(patch.humanDelayMaxSec) || 5)) } : {}),
      ...(Array.isArray(patch.blacklistWords)
        ? { blacklistWords: patch.blacklistWords.map((w) => String(w || '').trim()).filter(Boolean).slice(0, 100) }
        : {}),
      ...(Array.isArray(patch.postProductPins)
        ? {
            postProductPins: patch.postProductPins
              .filter((x) => x && String(x.postId || '').trim())
              .map((x) => ({
                postId: String(x.postId).trim(),
                label: String(x.label || '').trim().slice(0, 80),
                productIds: Array.isArray(x.productIds) ? x.productIds.map((id) => String(id).trim()).filter(Boolean).slice(0, 4) : [],
                customOfferNote: String(x.customOfferNote || '').trim().slice(0, 240),
              }))
              .slice(0, 60),
          }
        : {}),
    };
    saveIntegrations({
      ...ig,
      omnichannel: {
        ...curOmni,
        messenger: {
          ...(curOmni.messenger || {}),
          commentAutoDm: nextCfg.enabled,
        },
        commentAutomation: nextCfg,
      },
    });
    return nextCfg;
  }

  function getCommentAnalytics() {
    const logs = loadCommentLogs();
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayLogs = logs.filter((l) => String(l.at || '').startsWith(todayStr));
    return {
      todayTotal: todayLogs.length,
      todayReplied: todayLogs.filter((l) => l.publicReplySent).length,
      todayPrivateDms: todayLogs.filter((l) => l.privateDmSent).length,
      todayLiked: todayLogs.filter((l) => l.liked).length,
      todayHiddenPhones: todayLogs.filter((l) => l.hidden && l.hideReason === 'phone_privacy').length,
      todayHiddenSpam: todayLogs.filter((l) => l.hidden && l.hideReason !== 'phone_privacy').length,
      totalLogged: logs.length,
    };
  }

  function isDuplicateComment(commentId) {
    if (!commentId) return false;
    const cid = String(commentId).trim();
    const now = Date.now();
    for (const [k, ts] of seenCommentIds) {
      if (now - ts > 24 * 3600 * 1000) seenCommentIds.delete(k);
    }
    if (isKnownProcessedOrOwnId(cid)) return true;
    seenCommentIds.set(cid, now);
    return false;
  }

  async function fetchMetaPostContext(postId, channel, token) {
    if (!postId || !token) return { caption: '', permalink: '', imageUrl: '' };
    const cached = postContextCache.get(`${channel}:${postId}`);
    if (cached && (Date.now() - cached.fetchedAt) < 6 * 3600 * 1000) {
      return cached;
    }
    try {
      const ctrl = new AbortController();
      const tmr = setTimeout(() => ctrl.abort(), 4500);
      const fields = channel === 'instagram' ? 'caption,permalink,media_url' : 'message,story,permalink_url,full_picture';
      const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(postId)}?fields=${fields}&access_token=${encodeURIComponent(token)}`, { signal: ctrl.signal });
      clearTimeout(tmr);
      if (resp.ok) {
        const j = await resp.json().catch(() => ({}));
        const out = {
          caption: String(j.message || j.caption || j.story || '').trim().slice(0, 800),
          permalink: String(j.permalink_url || j.permalink || '').trim(),
          imageUrl: String(j.full_picture || j.media_url || '').trim(),
          fetchedAt: Date.now(),
        };
        postContextCache.set(`${channel}:${postId}`, out);
        return out;
      }
    } catch (_) {}
    return { caption: '', permalink: '', imageUrl: '' };
  }

  function matchProductsForPostAndComment(allActiveProducts, postId, postCaption, commentText, cfg) {
    // 1. Check explicit Admin Post-to-Product Pin FIRST (100% deterministic for boosted ads/videos!)
    const pin = (cfg.postProductPins || []).find((p) => {
      const pid = String(p.postId || '').trim();
      return pid && (pid === String(postId) || String(postId).endsWith(`_${pid}`) || pid.endsWith(`_${postId}`));
    });
    if (pin && pin.productIds.length > 0) {
      const pinnedProds = pin.productIds
        .map((id) => allActiveProducts.find((p) => String(p.id) === String(id)))
        .filter(Boolean);
      if (pinnedProds.length > 0) {
        return { products: pinnedProds, pinned: true, customOfferNote: pin.customOfferNote || '' };
      }
    }

    // 2. Score products against Post Caption + Comment Text
    const query = `${postCaption || ''} ${commentText || ''}`.toLowerCase();
    const tokens = query.split(/[\s,।?!.:;()\-_/|@#]+/).filter((w) => w.length >= 3);
    if (!tokens.length) return { products: allActiveProducts.slice(0, 6), pinned: false, customOfferNote: '' };
    const scored = allActiveProducts.map((p, idx) => {
      const hay = `${p.name || ''} ${p.slug || ''} ${p.brand || ''} ${p.category || ''} ${p.searchText || ''}`.toLowerCase();
      let sc = 0;
      for (const tk of tokens) {
        if (hay.includes(tk)) sc += tk.length >= 5 ? 4 : 2;
      }
      return { p, sc, idx };
    });
    scored.sort((a, b) => (b.sc - a.sc) || (a.idx - b.idx));
    const topMatched = scored.filter((x) => x.sc >= 4).slice(0, 3).map((x) => x.p);
    return {
      products: topMatched.length > 0 ? topMatched : scored.slice(0, 6).map((x) => x.p),
      pinned: false,
      customOfferNote: pin?.customOfferNote || '',
    };
  }

  function detectBlacklistOrCompetitorSpam(commentText, blacklistWords = [], ownDomain = '') {
    const low = String(commentText || '').toLowerCase();
    // 1. Check competitor URLs (any http/www/.com/.shop link NOT matching our own domain!)
    const urlMatches = low.match(/(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+\.(?:com|shop|xyz|net|org|bd)\b/gi) || [];
    for (const u of urlMatches) {
      if (ownDomain && u.includes(ownDomain.toLowerCase())) continue;
      if (u.includes('facebook.com') || u.includes('fb.com')) {
        return { isSpam: true, reason: 'competitor_link' };
      }
      return { isSpam: true, reason: 'external_link_spam' };
    }
    // 2. Check custom admin blacklist words
    for (const rawW of (blacklistWords || [])) {
      const w = String(rawW || '').trim().toLowerCase();
      if (w && low.includes(w)) {
        return { isSpam: true, reason: `blacklist:${w}` };
      }
    }
    return { isSpam: false, reason: '' };
  }

  async function callGeminiCommentDecision({ apiKey, storeName, domain, delIn, delOut, priceMode, postCaption, customOfferNote, candidateProducts, liveLandings = [], commenterName, commentText }) {
    if (!apiKey) return null;
    const prodLines = candidateProducts.slice(0, 10).map((p) => {
      const prefUrl = resolvePreferredProductUrl(p, liveLandings, domain);
      const delTag = p.freeDelivery ? ' | FREE_DELIVERY' : '';
      const extra = p.shortDescription ? ` | ${String(p.shortDescription).slice(0, 180)}` : '';
      return `${p.id}|${String(p.name || '').slice(0, 70)}|৳${Number(p.salePrice || p.price || 0)}${delTag}|${prefUrl}${extra}`;
    }).join('\n');

    const systemPrompt = `You are Saika (সাইকা), the refined, premium social media & sales concierge for "${storeName}" in Bangladesh.
A customer commented on our Facebook/Instagram post. Generate a polished, warm, varied Bangladeshi Bengali public comment reply AND (when relevant) a premium, high-converting Private Inbox DM!

STORE INFO:
- Delivery: Inside Dhaka ৳${delIn} (24-48h), Outside Dhaka ৳${delOut} (2-3 days). If a product is marked FREE_DELIVERY, quote "সম্পূর্ণ ফ্রি হোম ডেলিভারি". 100% Cash on Delivery.
- PRICE MODE: ${priceMode === 'public_and_inbox' ? 'PUBLIC_AND_INBOX (mention exact price in BOTH public reply AND private DM!)' : 'INBOX_FIRST (in public reply, politely invite them to check Inbox without writing price; send exact price + details + Landing Page/Product link + order prompt in private DM!)'}
${postCaption ? `- POST CAPTION: "${postCaption.slice(0, 400)}"` : ''}
${customOfferNote ? `- PINNED OFFER NOTE FOR THIS POST: "${customOfferNote}"` : ''}
- RELEVANT CATALOG & LANDING PRODUCTS (id|name|price|preferred_url — ALWAYS share the preferred_url /page/... link in privateDm!):
${prodLines}

STRICT RULES:
1. GENDER-NEUTRAL & EXACT NAME: NEVER call anyone "আপু", "ভাই", or "ভাইয়া". Use respectful "আপনি". Never shorten/alter commenter's name. NEVER use "**bold**" double asterisks!
2. PREMIUM BOUTIQUE STYLE: Keep publicReply graceful & varied (1-2 warm lines). Format privateDm cleanly with product name, exact offer price, delivery info, the exact preferred_url (Landing Page /page/... first!), and a polite invitation to share Name, Mobile Number & Full Address to order.
3. CLASSIFY ACTION:
   - "reply_and_dm": customer asks price/pp/details/order/availability/delivery (e.g. "pp", "দাম কত", "অর্ডার করবো", "লাগবে", "কীভাবে পাবো", "available?"). Set shouldLike=true!
   - "reply_only": customer praises ("nice", "সুন্দর") or asks a general non-buying question. Set shouldLike=true for positive comments!
   - "hide_abuse": genuine abusive/vulgar/defamatory/scam-accusation comment. Leave publicReply="" and privateDm="".
   - "ignore": irrelevant chatter or just tagging a friend without asking anything.
4. NEVER invent fake prices! Quote ONLY from RELEVANT CATALOG PRODUCTS above.
5. Output STRICT JSON ONLY:
{"action":"reply_and_dm|reply_only|hide_abuse|ignore","publicReply":"","privateDm":"","shouldLike":true,"matchedProductIds":[]}`;

    const attempts = ['gemini-3.5-flash-lite', 'gemini-3.5-flash'];
    for (const model of attempts) {
      for (const useMin of [true, false]) {
        const ctrl = new AbortController();
        const tmr = setTimeout(() => ctrl.abort(), 12000);
        try {
          const genCfg = { temperature: 0.6, maxOutputTokens: 450, responseMimeType: 'application/json' };
          if (useMin) genCfg.thinkingConfig = { thinkingLevel: 'minimal' };
          const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: `Commenter: ${commenterName || 'Customer'}\nComment: ${commentText}` }] }],
              generationConfig: genCfg,
            }),
          });
          clearTimeout(tmr);
          if (!resp.ok) {
            if (resp.status === 400 && useMin) continue;
            break;
          }
          const j = await resp.json();
          const raw = (j?.candidates?.[0]?.content?.parts || []).filter((pt) => !pt.thought).map((pt) => pt.text || '').join('').trim();
          const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          const parsed = JSON.parse(cleaned);
          if (parsed && typeof parsed === 'object') return parsed;
        } catch (_) {
          clearTimeout(tmr);
          break;
        }
      }
    }
    return null;
  }

  async function hideMetaComment(commentId, channel, token, simulate = false) {
    if (simulate) return { ok: true, simulated: true };
    if (!commentId || !token) return { ok: false, error: 'Missing commentId or token' };
    try {
      const body = channel === 'instagram' ? { hide: true } : { is_hidden: true };
      const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}?access_token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await resp.json().catch(() => ({}));
      return { ok: resp.ok && !j.error, error: j?.error?.message || '' };
    } catch (e) {
      return { ok: false, error: e?.message || 'Hide error' };
    }
  }

  async function likeMetaComment(commentId, channel, token, simulate = false) {
    if (simulate) return { ok: true, simulated: true };
    if (channel === 'instagram' || !commentId || !token) return { ok: false };
    try {
      const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/likes?access_token=${encodeURIComponent(token)}`, {
        method: 'POST',
      });
      return { ok: resp.ok };
    } catch (_) {
      return { ok: false };
    }
  }

  async function postMetaCommentReply(commentId, text, channel, token, simulate = false) {
    if (simulate) return { ok: true, simulated: true, id: `sim_reply_${Date.now()}` };
    if (!commentId || !text || !token) return { ok: false, error: 'Missing params' };
    try {
      const edge = channel === 'instagram' ? 'replies' : 'comments';
      const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/${edge}?access_token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: String(text).slice(0, 1000) }),
      });
      const j = await resp.json().catch(() => ({}));
      return { ok: resp.ok && !j.error, id: j.id || '', error: j?.error?.message || '' };
    } catch (e) {
      return { ok: false, error: e?.message || 'Reply error' };
    }
  }

  async function sendMetaPrivateReplyDm(commentId, text, pageId, channel, token, simulate = false) {
    if (simulate) return { ok: true, simulated: true, messageId: `sim_dm_${Date.now()}` };
    if (!commentId || !text || !token) return { ok: false, error: 'Missing params' };
    try {
      const targetNode = channel === 'instagram' ? 'me' : (pageId || 'me');
      const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(targetNode)}/messages?access_token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient: { comment_id: commentId },
          message: { text: String(text).slice(0, 1900) },
        }),
      });
      const j = await resp.json().catch(() => ({}));
      return { ok: resp.ok && !j.error, messageId: j.message_id || '', error: j?.error?.message || '' };
    } catch (e) {
      return { ok: false, error: e?.message || 'Private DM error' };
    }
  }

  async function handleIncomingMetaComment({
    channel = 'messenger', // 'messenger' (FB Page feed) | 'instagram'
    postId = '',
    commentId = '',
    parentId = '',
    commenterId = '',
    commenterName = '',
    commentText = '',
    postCaptionOverride = '',
    omniCfg = {},
    simulate = false,
  }) {
    const cfg = getCommentConfig();
    if (!cfg.enabled) return { skipped: true, reason: 'disabled' };
    if (channel === 'instagram' && !cfg.instagramEnabled) return { skipped: true, reason: 'ig_disabled' };

    const pageId = String(omniCfg?.messenger?.pageId || '').trim();
    const igId = String(omniCfg?.instagram?.igAccountId || '').trim();
    const token = channel === 'instagram'
      ? (omniCfg?.instagram?.accessToken || omniCfg?.messenger?.pageAccessToken || '')
      : (omniCfg?.messenger?.pageAccessToken || '');

    if (!token && !simulate) return { skipped: true, reason: 'no_token' };
    if (!commentId) return { skipped: true, reason: 'no_comment_id' };
    // Never reply to our own Page/IG account's comments (infinite loop protection!)
    if (commenterId && (commenterId === pageId || commenterId === igId)) {
      return { skipped: true, reason: 'self_comment' };
    }
    if (!simulate && isDuplicateComment(commentId)) {
      return { skipped: true, reason: 'duplicate_comment' };
    }

    const cleanText = String(commentText || '').trim();
    if (isPureNoiseOrTagOnly(cleanText)) {
      return { skipped: true, reason: 'noise_or_emoji_only' };
    }

    const settings = getSettings() || {};
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name || 'Store';
    const domain = brand.domain || 'metrroma.com';
    const delIn = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? 80);
    const delOut = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? 130);
    const catalogOnly = (getCatalog()?.products || []).filter((p) => p && !p.archived && p.status !== 'draft' && !p.soldOut);
    const liveLandings = typeof getLandings === 'function' ? (getLandings() || []) : [];
    const landingProds = extractLiveLandingProducts(liveLandings, catalogOnly);
    const allActiveProducts = [...catalogOnly, ...landingProds];

    const postCtx = postCaptionOverride
      ? { caption: postCaptionOverride, permalink: '', imageUrl: '' }
      : (simulate ? { caption: '', permalink: '', imageUrl: '' } : await fetchMetaPostContext(postId, channel, token));
    const matched = matchProductsForPostAndComment(allActiveProducts, postId, postCtx.caption, cleanText, cfg);
    const topProd = matched.products[0] || null;

    // 1. COMPETITOR LINK / CUSTOM BLACKLIST AUTO-HIDE
    const spamCheck = detectBlacklistOrCompetitorSpam(cleanText, cfg.blacklistWords, domain);
    if (spamCheck.isSpam && cfg.autoHideSpamAbuse) {
      const hideRes = await hideMetaComment(commentId, channel, token, simulate);
      try {
        addStaffNotification({
          type: 'comment_moderation',
          toUsername: 'all',
          fromUsername: 'ai-agent',
          fromName: 'Saika Comment Shield',
          customerName: commenterName || 'Commenter',
          message: `🛡️ [Auto-Hidden ${spamCheck.reason}] ${commenterName || 'User'}: "${cleanText.slice(0, 80)}"`,
        });
      } catch (_) {}
      const result = {
        channel,
        postId,
        commentId,
        commenterId,
        commenterName,
        commentText: cleanText,
        classification: 'spam_blacklist',
        hidden: Boolean(hideRes.ok),
        hideReason: spamCheck.reason,
        liked: false,
        publicReply: '',
        publicReplySent: false,
        privateDm: '',
        privateDmSent: false,
        matchedProducts: [],
        error: hideRes.error || '',
      };
      appendCommentLog(result);
      return result;
    }

    // 2. PUBLIC PHONE NUMBER PRIVACY SHIELD (Auto-Hide comment so competitors cannot steal lead + DM privately!)
    const leakedPhone = extractBDPhone(cleanText);
    if (leakedPhone && cfg.autoHidePhoneComments) {
      const hideRes = await hideMetaComment(commentId, channel, token, simulate);
      const safePublicReply = `ধন্যবাদ ${commenterName || ''}! নিরাপত্তার জন্য আপনার মোবাইল নম্বরযুক্ত কমেন্টটি গোপন রাখা হয়েছে এবং আপনার ইনবক্সে অর্ডারের বিস্তারিত পাঠিয়ে দিয়েছি ❤️`.replace(/\s+!/g, '!');
      const prodLine = topProd
        ? `${topProd.name} (৳${Number(topProd.salePrice || topProd.price || 0)})`
        : `${storeName}-এর প্রোডাক্ট`;
      const safePrivateDm = `আসসালামু আলাইকুম ${commenterName || ''}! আপনার নিরাপত্তার জন্য পোস্টের কমেন্ট থেকে আপনার নম্বরটি (${leakedPhone}) গোপন রাখা হয়েছে।\n\n🛍️ পণ্য: ${prodLine}\n🚚 ডেলিভারি: ঢাকার ভেতরে ৳${delIn}, বাইরে ৳${delOut} (ক্যাশ অন ডেলিভারি)\n\nঅর্ডারটি কনফার্ম করতে আপনার সম্পূর্ণ ঠিকানা (এলাকা, থানা ও জেলা) এখানে লিখে পাঠিয়ে দিন!`.replace(/\s+!/g, '!');

      const pubRes = await postMetaCommentReply(commentId, safePublicReply, channel, token, simulate);
      if (pubRes?.id) seenCommentIds.set(String(pubRes.id), Date.now());
      const dmRes = cfg.privateDmEnabled
        ? await sendMetaPrivateReplyDm(commentId, safePrivateDm, pageId, channel, token, simulate)
        : { ok: false };
      try {
        addStaffNotification({
          type: 'comment_lead',
          toUsername: 'all',
          fromUsername: 'ai-agent',
          fromName: 'Saika Comment Shield',
          phone: leakedPhone,
          customerName: commenterName || 'Commenter',
          message: `🔒 [Phone Protected & Hidden] ${commenterName || 'Customer'} (${leakedPhone}) কমেন্টে নম্বর দিয়েছিল — হাইড করে ইনবক্সে DM পাঠানো হয়েছে!`,
        });
      } catch (_) {}
      const result = {
        channel,
        postId,
        commentId,
        commenterId,
        commenterName,
        commentText: cleanText,
        classification: 'phone_lead_protected',
        leakedPhone,
        hidden: Boolean(hideRes.ok),
        hideReason: 'phone_privacy',
        liked: false,
        publicReply: safePublicReply,
        publicReplyId: pubRes.id || '',
        publicReplySent: Boolean(pubRes.ok),
        privateDm: cfg.privateDmEnabled ? safePrivateDm : '',
        privateDmSent: Boolean(dmRes.ok),
        matchedProducts: topProd ? [{ id: topProd.id, name: topProd.name }] : [],
        error: [hideRes.error, pubRes.error, dmRes.error].filter(Boolean).join(' | '),
      };
      appendCommentLog(result);
      return result;
    }

    // 3. SMART AI CLASSIFICATION + REPLY + COMMENT-TO-DM
    const apiKey = typeof resolveOmniGeminiKey === 'function' ? resolveOmniGeminiKey() : '';
    let decision = await callGeminiCommentDecision({
      apiKey,
      storeName,
      domain,
      delIn,
      delOut,
      priceMode: cfg.priceMode,
      postCaption: postCtx.caption,
      customOfferNote: matched.customOfferNote,
      liveLandings,
      candidateProducts: matched.products,
      commenterName,
      commentText: cleanText,
    });

    // Deterministic smart fallback if Gemini unavailable
    if (!decision) {
      const isBuying = /দাম|price|কত|pp|details|order|অর্ডার|ইনবক্স|inbox|লাগবে|নিতে|নিন|available|আছে|কীভাবে|কিভাবে/i.test(cleanText);
      if (!isBuying) return { skipped: true, reason: 'ai_unavailable_non_buying' };
      const prodTxt = topProd ? `${topProd.name} (৳${Number(topProd.salePrice || topProd.price || 0)})` : storeName;
      const delLine = topProd?.freeDelivery
        ? '🚚 ডেলিভারি: সম্পূর্ণ ফ্রি হোম ডেলিভারি (ক্যাশ অন ডেলিভারি)।'
        : `🚚 ডেলিভারি চার্জ: ঢাকার ভেতরে ৳${delIn} এবং বাইরে ৳${delOut} (ক্যাশ অন ডেলিভারি)।`;
      decision = {
        action: 'reply_and_dm',
        publicReply: cfg.priceMode === 'public_and_inbox' && topProd
          ? `ধন্যবাদ! ${topProd.name}-এর দাম ৳${Number(topProd.salePrice || topProd.price || 0)}। অর্ডারের বিস্তারিত আপনার ইনবক্সে পাঠিয়ে দিয়েছি ❤️`
          : 'ধন্যবাদ! বিস্তারিত ও অফার প্রাইস আপনার ইনবক্সে পাঠিয়ে দিয়েছি, অনুগ্রহ করে ইনবক্স চেক করুন ❤️',
        privateDm: `আসসালামু আলাইকুম! ${prodTxt}-এর বিস্তারিত জানতে কমেন্ট করার জন্য ধন্যবাদ।\n${delLine}\nঅর্ডার করতে আপনার নাম, ১১ ডিজিটের মোবাইল নম্বর ও সম্পূর্ণ ঠিকানা লিখে পাঠিয়ে দিন!`,
        shouldLike: true,
        matchedProductIds: topProd ? [topProd.id] : [],
      };
    }

    if (decision.action === 'ignore') {
      return { skipped: true, reason: 'ai_ignored', classification: 'ignore' };
    }

    // AI-detected abusive/vulgar comment -> Auto-Hide!
    if (decision.action === 'hide_abuse' && cfg.autoHideSpamAbuse) {
      const hideRes = await hideMetaComment(commentId, channel, token, simulate);
      try {
        addStaffNotification({
          type: 'comment_moderation',
          toUsername: 'all',
          fromUsername: 'ai-agent',
          fromName: 'Saika Comment Shield',
          customerName: commenterName || 'Commenter',
          message: `🛡️ [AI Hidden Abuse] ${commenterName || 'User'}: "${cleanText.slice(0, 80)}"`,
        });
      } catch (_) {}
      const result = {
        channel,
        postId,
        commentId,
        commenterId,
        commenterName,
        commentText: cleanText,
        classification: 'ai_abuse_hidden',
        hidden: Boolean(hideRes.ok),
        hideReason: 'ai_abuse',
        liked: false,
        publicReply: '',
        publicReplySent: false,
        privateDm: '',
        privateDmSent: false,
        matchedProducts: [],
        error: hideRes.error || '',
      };
      appendCommentLog(result);
      return result;
    }

    // Natural anti-spam human delay (3–6s on live Meta events, 0ms in simulate/test!)
    if (!simulate && cfg.humanDelayMaxSec > 0) {
      const minMs = cfg.humanDelayMinSec * 1000;
      const maxMs = Math.max(minMs, cfg.humanDelayMaxSec * 1000);
      const waitMs = minMs + Math.floor(Math.random() * (maxMs - minMs + 1));
      if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
    }

    // Execute Auto-Like + Public Reply + Private Inbox DM (with per-user-per-post DM anti-spam throttle!)
    let liked = false;
    if (cfg.autoLikeEnabled && decision.shouldLike !== false) {
      const lk = await likeMetaComment(commentId, channel, token, simulate);
      liked = Boolean(lk.ok);
    }

    const pubText = String(decision.publicReply || '').trim();
    const pubRes = pubText ? await postMetaCommentReply(commentId, pubText, channel, token, simulate) : { ok: false };
    if (pubRes?.id) seenCommentIds.set(String(pubRes.id), Date.now());

    let dmSent = false;
    let dmErr = '';
    const dmText = String(decision.privateDm || '').trim();
    const dmKey = `${postId || 'post'}:${commenterId || commentId}`;
    const alreadyDmRecent = !simulate && dmSentPerPostUser.has(dmKey) && (Date.now() - dmSentPerPostUser.get(dmKey)) < 6 * 3600 * 1000;
    if (cfg.privateDmEnabled && decision.action === 'reply_and_dm' && dmText && !alreadyDmRecent) {
      const dmRes = await sendMetaPrivateReplyDm(commentId, dmText, pageId, channel, token, simulate);
      dmSent = Boolean(dmRes.ok);
      dmErr = dmRes.error || '';
      if (dmSent && !simulate) dmSentPerPostUser.set(dmKey, Date.now());
    }

    const matchedIds = Array.isArray(decision.matchedProductIds) ? decision.matchedProductIds : [];
    const matchedProdsOut = matchedIds
      .map((id) => allActiveProducts.find((p) => String(p.id) === String(id)))
      .filter(Boolean)
      .map((p) => ({ id: p.id, name: p.name }));

    const result = {
      channel,
      postId,
      commentId,
      commenterId,
      commenterName,
      commentText: cleanText,
      classification: decision.action || 'reply_only',
      hidden: false,
      hideReason: '',
      liked,
      publicReply: pubText,
      publicReplyId: pubRes.id || '',
      publicReplySent: Boolean(pubRes.ok),
      privateDm: dmSent ? dmText : '',
      privateDmSent: dmSent,
      matchedProducts: matchedProdsOut.length > 0 ? matchedProdsOut : (topProd ? [{ id: topProd.id, name: topProd.name }] : []),
      error: [pubRes.error, dmErr].filter(Boolean).join(' | '),
    };
    appendCommentLog(result);
    return result;
  }

  // Bulletproof 25-Second Background Facebook Comment Sync Poller
  // Guarantees ZERO missed comments even if Meta delays/skips Page feed webhooks!
  async function pollRecentFacebookComments({ maxAgeHours = 24 } = {}) {
    if (pollBusy) return { ok: true, skipped: true, reason: 'busy', processed: 0 };
    if (typeof getOmniConfig !== 'function') return { ok: true, skipped: true, reason: 'no_config_getter', processed: 0 };
    const cfg = getCommentConfig();
    if (!cfg.enabled) return { ok: true, skipped: true, reason: 'disabled', processed: 0 };
    const omniCfg = getOmniConfig();
    const token = String(omniCfg?.messenger?.pageAccessToken || '').trim();
    const pageId = String(omniCfg?.messenger?.pageId || '').trim();
    if (!token || !pageId) return { ok: true, skipped: true, reason: 'no_fb_token', processed: 0 };

    pollBusy = true;
    let processedCount = 0;
    const results = [];
    try {
      const fields = 'id,message,created_time,comments.order(reverse_chronological).limit(20){id,message,from,created_time,is_hidden,comment_count,comments.limit(5){id,from}}';
      const ctrl = new AbortController();
      const tmr = setTimeout(() => ctrl.abort(), 9000);
      const resp = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/posts?fields=${encodeURIComponent(fields)}&limit=8&access_token=${encodeURIComponent(token)}`, { signal: ctrl.signal });
      clearTimeout(tmr);
      if (!resp.ok) return { ok: false, processed: 0, error: `Meta HTTP ${resp.status}` };
      const j = await resp.json().catch(() => ({}));
      const posts = Array.isArray(j.data) ? j.data : [];
      const cutoffMs = Date.now() - maxAgeHours * 3600 * 1000;

      for (const post of posts) {
        const postId = String(post.id || '');
        const postCaption = String(post.message || '');
        const comments = Array.isArray(post?.comments?.data) ? post.comments.data : [];
        for (const c of comments) {
          if (processedCount >= 5) break;
          const cid = String(c.id || '').trim();
          if (!cid || c.is_hidden) continue;
          const createdMs = new Date(c.created_time || 0).getTime();
          if (!isNaN(createdMs) && createdMs < cutoffMs) continue;
          const fromId = String(c.from?.id || '').trim();
          if (fromId && fromId === pageId) continue;
          if (isKnownProcessedOrOwnId(cid)) continue;

          // Skip if our Page ALREADY replied directly on Facebook (e.g. human staff or previous bot reply!)
          const nestedReplies = Array.isArray(c.comments?.data) ? c.comments.data : [];
          const pageAlreadyReplied = nestedReplies.some((r) => String(r.from?.id || '') === pageId || isKnownProcessedOrOwnId(r.id));
          if (pageAlreadyReplied) {
            seenCommentIds.set(cid, Date.now());
            continue;
          }

          const out = await handleIncomingMetaComment({
            channel: 'messenger',
            postId,
            commentId: cid,
            commenterId: fromId,
            commenterName: String(c.from?.name || '').trim(),
            commentText: String(c.message || ''),
            postCaptionOverride: postCaption,
            omniCfg,
            simulate: false,
          });
          if (out && !out.skipped) {
            processedCount++;
            results.push({ commentId: cid, classification: out.classification, publicReplySent: out.publicReplySent, privateDmSent: out.privateDmSent });
            console.log(`[CommentAI Poller] Replied to ${cid} (public=${out.publicReplySent}, dm=${out.privateDmSent}, like=${out.liked})`);
          }
        }
        if (processedCount >= 5) break;
      }
      return { ok: true, processed: processedCount, results };
    } catch (err) {
      return { ok: false, processed: processedCount, error: err?.message || 'Poll failed' };
    } finally {
      pollBusy = false;
    }
  }

  // Start automatic 25s safety-net poller when live config getter is attached
  if (typeof getOmniConfig === 'function') {
    const bootTmr = setTimeout(() => {
      pollRecentFacebookComments().catch(() => {});
    }, 8000);
    if (typeof bootTmr.unref === 'function') bootTmr.unref();
    const pollInterval = setInterval(() => {
      pollRecentFacebookComments().catch(() => {});
    }, 25 * 1000);
    if (typeof pollInterval.unref === 'function') pollInterval.unref();
  }

  return {
    getCommentConfig,
    saveCommentConfigPatch,
    loadCommentLogs,
    getCommentAnalytics,
    handleIncomingMetaComment,
    pollRecentFacebookComments,
  };
}
