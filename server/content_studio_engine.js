import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, renameSync } from 'fs';
import { validateSchedule, planContentSlots, parseDhakaSchedule, platformResults, completedPlatform, publishSummary } from './content_studio_workflow.js';
import { dirname, join } from 'path';
import { randomUUID } from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  renderLuxuryPoster,
  renderComboPoster,
  renderReviewCard,
  renderCinematicReelMp4,
} from './local_media_studio.js';

const STYLE_PRESETS = [
  {
    id: 'luxury_marble',
    label: 'Luxury Gold & Marble',
    emoji: '✨',
    visualDirective: 'Place the EXACT product from the reference image on a sleek cream-white Carrara marble pedestal with soft golden sunlit bokeh, subtle glistening water droplets, warm golden rim lighting, and refined botanical accents. High-fashion luxury skincare/e-commerce commercial photography, ultra-sharp original label preservation.',
    captionDirective: 'Use a clear, warm Bengali tone and only verified product facts.',
  },
  {
    id: 'korean_glow',
    label: 'Korean Glass-Skin Glow',
    emoji: '🌸',
    visualDirective: 'Create a luminous, bright Korean-beauty style commercial ad poster featuring the EXACT product from the reference image on a glossy pastel pearl surface with crystal-clear water ripples, dewy soft pink-gold morning sunlight, and ethereal clean studio depth. Keep packaging 100% faithful to reference.',
    captionDirective: 'Use a clear, warm Bengali tone and only verified product facts.',
  },
  {
    id: 'flash_offer',
    label: 'High-Converting Offer Ad',
    emoji: '🔥',
    visualDirective: 'Create an eye-catching, high-converting modern e-commerce hero ad shot featuring the EXACT product from the reference image dramatically lit on a rich velvet-slate & warm gold accent studio stage with crisp reflections and clean visual hierarchy. Keep product bottle/label 100% authentic.',
    captionDirective: 'Use a clear, warm Bengali tone and only verified product facts.',
  },
  {
    id: 'minimal_editorial',
    label: 'Minimalist Editorial',
    emoji: '🤍',
    visualDirective: 'Create a magazine-cover minimalist editorial studio photograph of the EXACT product from the reference image resting on natural travertine stone with soft architectural window shadow lines and crisp daylight. Keep product packaging 100% identical to reference.',
    captionDirective: 'Use a clear, warm Bengali tone and only verified product facts.',
  },
  {
    id: 'festive_glam',
    label: 'Festive Royal Glam',
    emoji: '👑',
    visualDirective: 'Create a celebratory, ultra-premium festive gift-worthy studio shot of the EXACT product from the reference image surrounded by warm champagne-gold silk ribbons, soft twinkling fairy-light bokeh, and royal dark-emerald & gold studio contrast. Keep original packaging 100% faithful.',
    captionDirective: 'Use a clear, warm Bengali tone and only verified product facts.',
  },
];

const VIDEO_ANGLES = [
  {
    id: 'cinematic_reveal',
    label: 'Cinematic Studio Reveal',
    prompt: 'A smooth, high-end commercial product video showcasing the exact product from the reference image on a sunlit luxury marble pedestal. Gentle slow dolly-in camera movement with shimmering golden light rays, subtle glistening dew particles in the air, crisp studio reflections on the packaging, and calm modern spa commercial ambient music. Keep the product packaging completely faithful and sharp.',
  },
  {
    id: 'dynamic_turntable',
    label: '360° Luxury Spotlight (Re-Video)',
    prompt: 'A sleek modern e-commerce product reel featuring the exact product from the reference image illuminated by soft sweeping studio rim light on a glossy pastel surface. Smooth slow orbital camera glide highlighting the clean packaging texture, subtle floating light sparkles, ultra-clean commercial aesthetic, with uplifting light luxury background chime.',
  },
  {
    id: 'morning_glow_reel',
    label: 'Fresh Morning Glow Reel (Re-Video)',
    prompt: 'An inviting morning skincare/product commercial video featuring the exact product from the reference image beside soft rippling water reflections and warm sunlight streaming through sheer curtains. Gentle handheld macro push-in motion, fresh dewy atmosphere, crisp focus on the product, with soothing acoustic ambient audio.',
  },
];

const DEFAULT_SCHEDULE_TIMES = ['10:30', '13:30', '16:30', '19:30', '21:30', '22:30', '11:30'];

function getDhakaNowParts(offsetDays = 0) {
  const dt = new Date(Date.now() + offsetDays * 24 * 3600 * 1000);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = {};
  for (const p of fmt.formatToParts(dt)) {
    parts[p.type] = p.value;
  }
  const hh = parts.hour === '24' ? '00' : parts.hour;
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday || '',
    hhmm: `${hh}:${parts.minute}`,
    hour: Number(hh),
    minute: Number(parts.minute),
  };
}

export function registerContentStudioRoutes(app, deps) {
  const {
    adminAuth,
    getPersistentDataDirectory,
    uploadsDir,
    getIntegrations,
    saveIntegrations,
    getSettings,
    getCatalog,
    getOrders,
    getReviews,
    resolveStoreBrand,
    getStorefrontChatGeminiKey,
    getCallCenterGeminiApiKey,
    getCachedProductKnowledge,
    addStaffNotification,
  } = deps;

  let schedulerBusy = false;
  const publishingIds = new Set();
  const firedSlotsToday = new Set(); // `${dateKey}|${hhmm}`
  const tiktokOauthStates = new Map(); // state -> { createdAt }
  let batchJob = {
    running: false,
    done: 0,
    total: 0,
    currentLabel: '',
    startedAt: null,
    finishedAt: null,
    lastError: '',
  };

  function getQueuePath() {
    return join(getPersistentDataDirectory(), 'content_studio_queue.json');
  }

  function loadStudioStore() {
    const p = getQueuePath();
    if (existsSync(p)) {
      const parsed = JSON.parse(readFileSync(p, 'utf8'));
      if (!parsed || !Array.isArray(parsed.items)) throw new Error('Content queue format is invalid');
      return parsed;
    }
    return { items: [], dailyUsage: {} };
  }

  function saveStudioStore(store) {
    try {
      const p = getQueuePath();
      const dir = dirname(p);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const trimmed = {
        ...store,
        items: Array.isArray(store.items) ? store.items : [],
        dailyUsage: store.dailyUsage && typeof store.dailyUsage === 'object' ? store.dailyUsage : {},
      };
      const tmp = p + '.' + randomUUID() + '.tmp';
      writeFileSync(tmp, JSON.stringify(trimmed, null, 2));
      renameSync(tmp, p);
    } catch (e) {
      throw new Error('Content queue save failed: ' + e.message);
    }
  }

  function flattenStoreReviews() {
    const raw = typeof getReviews === 'function' ? getReviews() : [];
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === 'object') {
      const out = [];
      for (const [pid, list] of Object.entries(raw)) {
        if (!Array.isArray(list)) continue;
        for (const r of list) {
          if (r && typeof r === 'object') {
            out.push({ ...r, productId: r.productId || (pid !== 'unassigned' ? pid : '') });
          }
        }
      }
      return out;
    }
    return [];
  }

  function loadCommentLeadStatsByPost() {
    const map = new Map();
    try {
      const p = join(getPersistentDataDirectory(), 'comment_automation_log.json');
      if (!existsSync(p)) return map;
      const logs = JSON.parse(readFileSync(p, 'utf8'));
      if (!Array.isArray(logs)) return map;
      for (const l of logs) {
        const pid = String(l.postId || '').trim();
        if (!pid) continue;
        const cur = map.get(pid) || { comments: 0, privateDms: 0, phoneLeads: 0 };
        cur.comments++;
        if (l.privateDmSent) cur.privateDms++;
        if (l.hideReason === 'phone_privacy') cur.phoneLeads++;
        map.set(pid, cur);
      }
    } catch (_) {}
    return map;
  }

  function getStudioConfig() {
    const ig = getIntegrations() || {};
    const raw = ig.contentStudio || {};
    const times = Array.isArray(raw.scheduleTimesDhaka) && raw.scheduleTimesDhaka.length > 0
      ? raw.scheduleTimesDhaka.map((t) => String(t || '').trim()).filter((t) => /^\d{2}:\d{2}$/.test(t)).slice(0, 10)
      : DEFAULT_SCHEDULE_TIMES;
    return {
      enabled: Boolean(raw.enabled),
      publishMode: raw.publishMode === 'autopilot' ? 'autopilot' : 'review_queue',
      dailyPostsTarget: Math.max(1, Math.min(10, Number(raw.dailyPostsTarget ?? 5) || 5)),
      dailyVideoTarget: Math.max(0, Math.min(3, Number(raw.dailyVideoTarget ?? 1) || 0)),
      dailyReviewTarget: Math.max(0, Math.min(3, Number(raw.dailyReviewTarget ?? 1) || 0)),
      repeatSmallCatalogCount: Math.max(1, Math.min(3, Number(raw.repeatSmallCatalogCount ?? 2) || 2)),
      scheduleTimesDhaka: times.length > 0 ? times : DEFAULT_SCHEDULE_TIMES,
      imageModel: ['gemini-3.1-flash-lite-image', 'gemini-3-pro-image', 'gemini-nano-banana-2.1'].includes(raw.imageModel)
        ? raw.imageModel
        : 'gemini-3.1-flash-lite-image',
      videoModel: 'gemini-omni-1.2-flash',
      aspectRatio: ['4:5', '1:1', '9:16'].includes(raw.aspectRatio) ? raw.aspectRatio : '4:5',
      visualEngine: raw.visualEngine === 'gemini_ai' ? 'gemini_ai' : 'free_studio',
      brandVoice: String(raw.brandVoice || '').slice(0, 500),
      defaultStylePreset: STYLE_PRESETS.some((s) => s.id === raw.defaultStylePreset) ? raw.defaultStylePreset : 'luxury_marble',
      brandWatermarkEnabled: raw.brandWatermarkEnabled !== false,
      showPriceBadge: raw.showPriceBadge !== false,
      separateGeminiApiKey: String(raw.separateGeminiApiKey || '').trim(),
      dailyQuotaCap: Math.max(1, Math.min(30, Number(raw.dailyQuotaCap ?? 12) || 12)),
      excludedProductIds: Array.isArray(raw.excludedProductIds) ? [...new Set(raw.excludedProductIds.map((x) => String(x).trim()).filter(Boolean))] : [],
      priorityVideoProductIds: Array.isArray(raw.priorityVideoProductIds) ? [...new Set(raw.priorityVideoProductIds.map((x) => String(x).trim()).filter(Boolean))] : [],
      publishFacebook: raw.publishFacebook !== false,
      publishInstagram: Boolean(raw.publishInstagram),
      publishTikTok: Boolean(raw.publishTikTok),
      tiktokPostMode: raw.tiktokPostMode === 'direct_public' ? 'direct_public' : 'inbox_draft',
      tiktokClientKey: String(raw.tiktokClientKey || '').trim(),
      tiktokClientSecret: String(raw.tiktokClientSecret || '').trim(),
      tiktokAccessToken: String(raw.tiktokAccessToken || '').trim(),
      tiktokRefreshToken: String(raw.tiktokRefreshToken || '').trim(),
      tiktokExpiresAt: raw.tiktokExpiresAt || null,
      tiktokOpenId: String(raw.tiktokOpenId || '').trim(),
      tiktokUsername: String(raw.tiktokUsername || '').trim(),
      tiktokDisplayName: String(raw.tiktokDisplayName || '').trim(),
      autoPinCommentProduct: raw.autoPinCommentProduct !== false,
      lastQuotaError: String(raw.lastQuotaError || ''),
      lastQuotaErrorAt: raw.lastQuotaErrorAt || null,
    };
  }

  function saveStudioConfigPatch(patch = {}) {
    const ig = getIntegrations() || {};
    const cur = getStudioConfig();
    const next = {
      ...cur,
      ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
      ...(patch.publishMode === 'autopilot' || patch.publishMode === 'review_queue' ? { publishMode: patch.publishMode } : {}),
      ...(patch.dailyPostsTarget !== undefined ? { dailyPostsTarget: Math.max(1, Math.min(10, Number(patch.dailyPostsTarget) || 5)) } : {}),
      ...(patch.dailyVideoTarget !== undefined ? { dailyVideoTarget: Math.max(0, Math.min(3, Number(patch.dailyVideoTarget) || 0)) } : {}),
      ...(patch.dailyReviewTarget !== undefined ? { dailyReviewTarget: Math.max(0, Math.min(3, Number(patch.dailyReviewTarget) || 0)) } : {}),
      ...(patch.repeatSmallCatalogCount !== undefined ? { repeatSmallCatalogCount: Math.max(1, Math.min(3, Number(patch.repeatSmallCatalogCount) || 2)) } : {}),
      ...(Array.isArray(patch.scheduleTimesDhaka)
        ? { scheduleTimesDhaka: patch.scheduleTimesDhaka.map((t) => String(t || '').trim()).filter((t) => /^\d{2}:\d{2}$/.test(t)).slice(0, 10) }
        : {}),
      ...(typeof patch.imageModel === 'string' && ['gemini-3.1-flash-lite-image', 'gemini-3-pro-image', 'gemini-nano-banana-2.1'].includes(patch.imageModel)
        ? { imageModel: patch.imageModel }
        : {}),
      ...(typeof patch.aspectRatio === 'string' && ['4:5', '1:1', '9:16'].includes(patch.aspectRatio)
        ? { aspectRatio: patch.aspectRatio }
        : {}),
      ...(patch.visualEngine === 'free_studio' || patch.visualEngine === 'gemini_ai'
        ? { visualEngine: patch.visualEngine }
        : {}),
      ...(typeof patch.brandVoice === 'string' ? { brandVoice: patch.brandVoice.slice(0, 500) } : {}),
      ...(typeof patch.defaultStylePreset === 'string' && STYLE_PRESETS.some((s) => s.id === patch.defaultStylePreset)
        ? { defaultStylePreset: patch.defaultStylePreset }
        : {}),
      ...(typeof patch.brandWatermarkEnabled === 'boolean' ? { brandWatermarkEnabled: patch.brandWatermarkEnabled } : {}),
      ...(typeof patch.showPriceBadge === 'boolean' ? { showPriceBadge: patch.showPriceBadge } : {}),
      ...(typeof patch.separateGeminiApiKey === 'string' ? { separateGeminiApiKey: patch.separateGeminiApiKey.trim() } : {}),
      ...(patch.dailyQuotaCap !== undefined ? { dailyQuotaCap: Math.max(1, Math.min(30, Number(patch.dailyQuotaCap) || 12)) } : {}),
      ...(Array.isArray(patch.excludedProductIds)
        ? { excludedProductIds: [...new Set(patch.excludedProductIds.map((x) => String(x).trim()).filter(Boolean))] }
        : {}),
      ...(Array.isArray(patch.priorityVideoProductIds)
        ? { priorityVideoProductIds: [...new Set(patch.priorityVideoProductIds.map((x) => String(x).trim()).filter(Boolean))] }
        : {}),
      ...(typeof patch.publishFacebook === 'boolean' ? { publishFacebook: patch.publishFacebook } : {}),
      ...(typeof patch.publishInstagram === 'boolean' ? { publishInstagram: patch.publishInstagram } : {}),
      ...(typeof patch.publishTikTok === 'boolean' ? { publishTikTok: patch.publishTikTok } : {}),
      ...(patch.tiktokPostMode === 'direct_public' || patch.tiktokPostMode === 'inbox_draft' ? { tiktokPostMode: patch.tiktokPostMode } : {}),
      ...(typeof patch.tiktokClientKey === 'string' ? { tiktokClientKey: patch.tiktokClientKey.trim() } : {}),
      ...(typeof patch.tiktokClientSecret === 'string' ? { tiktokClientSecret: patch.tiktokClientSecret.trim() } : {}),
      ...(typeof patch.tiktokAccessToken === 'string' ? { tiktokAccessToken: patch.tiktokAccessToken.trim() } : {}),
      ...(typeof patch.tiktokRefreshToken === 'string' ? { tiktokRefreshToken: patch.tiktokRefreshToken.trim() } : {}),
      ...(patch.tiktokExpiresAt !== undefined ? { tiktokExpiresAt: patch.tiktokExpiresAt } : {}),
      ...(typeof patch.tiktokOpenId === 'string' ? { tiktokOpenId: patch.tiktokOpenId.trim() } : {}),
      ...(typeof patch.tiktokUsername === 'string' ? { tiktokUsername: patch.tiktokUsername.trim() } : {}),
      ...(typeof patch.tiktokDisplayName === 'string' ? { tiktokDisplayName: patch.tiktokDisplayName.trim() } : {}),
      ...(typeof patch.autoPinCommentProduct === 'boolean' ? { autoPinCommentProduct: patch.autoPinCommentProduct } : {}),
      ...(patch.clearQuotaError ? { lastQuotaError: '', lastQuotaErrorAt: null } : {}),
    };
    saveIntegrations({
      ...ig,
      contentStudio: next,
    });
    return next;
  }

  function resolveStudioApiKey(cfg) {
    if (cfg?.separateGeminiApiKey) return cfg.separateGeminiApiKey;
    const k1 = typeof getStorefrontChatGeminiKey === 'function' ? String(getStorefrontChatGeminiKey() || '').trim() : '';
    if (k1) return k1;
    const k2 = typeof getCallCenterGeminiApiKey === 'function' ? String(getCallCenterGeminiApiKey() || '').trim() : '';
    if (k2) return k2;
    const ig = getIntegrations() || {};
    return String(
      ig?.saikaConfig?.geminiApiKey
      || (Array.isArray(ig?.saikaConfig?.geminiApiKeys) ? ig.saikaConfig.geminiApiKeys[0] : '')
      || process.env.GEMINI_API_KEY
      || ''
    ).trim();
  }

  function getTodayUsage(store) {
    const { dateKey } = getDhakaNowParts();
    const u = store.dailyUsage?.[dateKey] || { images: 0, videos: 0, reviews: 0, published: 0 };
    return { dateKey, ...u, totalGenerated: (u.images || 0) + (u.videos || 0) + (u.reviews || 0) };
  }

  function bumpTodayUsage(store, field) {
    const { dateKey } = getDhakaNowParts();
    if (!store.dailyUsage || typeof store.dailyUsage !== 'object') store.dailyUsage = {};
    if (!store.dailyUsage[dateKey]) store.dailyUsage[dateKey] = { images: 0, videos: 0, reviews: 0, published: 0 };
    store.dailyUsage[dateKey][field] = (Number(store.dailyUsage[dateKey][field]) || 0) + 1;
    const keys = Object.keys(store.dailyUsage).sort().slice(-30);
    const trimmed = {};
    for (const k of keys) trimmed[k] = store.dailyUsage[k];
    store.dailyUsage = trimmed;
  }

  function computeProductDemandRanking() {
    const cfg = getStudioConfig();
    const excludedSet = new Set(cfg.excludedProductIds || []);
    const prioritySet = new Set(cfg.priorityVideoProductIds || []);
    const activeProducts = (getCatalog()?.products || []).filter((p) => p && !p.archived && p.status !== 'draft' && !p.soldOut);
    const allOrders = getOrders ? (getOrders() || []) : [];
    const allReviews = flattenStoreReviews();
    const studioStore = loadStudioStore();

    const nowMs = Date.now();
    const day30 = 30 * 24 * 3600 * 1000;
    const day7 = 7 * 24 * 3600 * 1000;
    const orderCounts = new Map();
    for (const o of allOrders) {
      if (['cancelled', 'returned'].includes(String(o.status || '').toLowerCase())) continue;
      const t = new Date(o.createdAt || 0).getTime();
      if (isNaN(t) || (nowMs - t) > day30) continue;
      for (const it of (o.items || [])) {
        const pid = String(it.id || '');
        if (!pid) continue;
        orderCounts.set(pid, (orderCounts.get(pid) || 0) + Math.max(1, Number(it.qty || 1)));
      }
    }

    const inquiryCounts = new Map();
    try {
      const omniPath = join(getPersistentDataDirectory(), 'omnichannel_inbox.json');
      if (existsSync(omniPath)) {
        const omni = JSON.parse(readFileSync(omniPath, 'utf8'));
        const day14 = 14 * 24 * 3600 * 1000;
        for (const th of (omni?.threads || [])) {
          const t = new Date(th.lastMessageAt || th.updatedAt || 0).getTime();
          if (isNaN(t) || (nowMs - t) > day14) continue;
          const ids = [];
          if (th.lastDiscussedProductId) ids.push(String(th.lastDiscussedProductId));
          if (Array.isArray(th.lastDiscussedProducts)) {
            for (const dp of th.lastDiscussedProducts) if (dp?.id) ids.push(String(dp.id));
          }
          for (const id of new Set(ids)) {
            inquiryCounts.set(id, (inquiryCounts.get(id) || 0) + 1);
          }
        }
      }
    } catch (_) {}

    const reviewCounts = new Map();
    for (const r of allReviews) {
      if (Number(r.rating || 5) < 4) continue;
      const pid = String(r.productId || '');
      if (pid) reviewCounts.set(pid, (reviewCounts.get(pid) || 0) + 1);
    }

    const postStats = new Map();
    for (const it of (studioStore.items || [])) {
      const pids = Array.isArray(it.productIds) && it.productIds.length > 0 ? it.productIds : (it.productId ? [it.productId] : []);
      for (const rawPid of pids) {
        const pid = String(rawPid || '');
        if (!pid) continue;
        const cur = postStats.get(pid) || { total: 0, last7d: 0, videos7d: 0, lastPostedAt: '' };
        cur.total++;
        const t = new Date(it.createdAt || 0).getTime();
        if (!isNaN(t) && (nowMs - t) < day7) {
          cur.last7d++;
          if (it.type === 'video') cur.videos7d++;
        }
        if (!cur.lastPostedAt || String(it.createdAt || '') > cur.lastPostedAt) {
          cur.lastPostedAt = it.createdAt || '';
        }
        postStats.set(pid, cur);
      }
    }

    return activeProducts.map((p) => {
      const id = String(p.id);
      const orders30d = orderCounts.get(id) || 0;
      const inquiries14d = inquiryCounts.get(id) || 0;
      const reviews5Star = reviewCounts.get(id) || 0;
      const isPriority = prioritySet.has(id);
      const isExcluded = excludedSet.has(id);
      const ps = postStats.get(id) || { total: 0, last7d: 0, videos7d: 0, lastPostedAt: '' };
      const demandScore = (orders30d * 10) + (inquiries14d * 4) + (reviews5Star * 5) + (isPriority ? 50 : 0) + (p.featured || p.bestseller ? 8 : 0);
      return {
        id,
        name: p.name,
        slug: p.slug || '',
        price: Number(p.salePrice || p.price || 0),
        image: (Array.isArray(p.images) && p.images[0]) || p.image || '',
        category: p.category || '',
        demandScore,
        orders30d,
        inquiries14d,
        reviews5Star,
        excluded: isExcluded,
        priorityVideo: isPriority,
        totalPosts: ps.total,
        postsLast7d: ps.last7d,
        videosLast7d: ps.videos7d,
        lastPostedAt: ps.lastPostedAt,
      };
    }).sort((a, b) => b.demandScore - a.demandScore);
  }

  function build7DayCalendar(cfg, rankedProducts, queueItems) {
    const eligible = rankedProducts.filter((p) => !p.excluded);
    const plan = planContentSlots(cfg);
    const activeTimes = plan.map(s => s.time);
    const days = [];
    let posterCursor = 0;
    let videoCursor = 0;

    for (let d = 0; d < 7; d++) {
      const { dateKey, weekday } = getDhakaNowParts(d);
      const dayItems = (queueItems || []).filter((it) =>
        String(it.scheduledFor || '').startsWith(dateKey) || String(it.createdAt || '').startsWith(dateKey)
      );
      const slots = activeTimes.map((timeStr, sIdx) => {
        const slotType = plan[sIdx].type;

        const matchedItem = dayItems.find((it) => String(it.scheduledFor || '').includes(timeStr))
          || (d === 0 ? dayItems[sIdx] : null);

        let plannedProd = null;
        if (eligible.length > 0) {
          if (slotType === 'video') {
            plannedProd = eligible[videoCursor % Math.min(eligible.length, 6)];
            videoCursor++;
          } else {
            plannedProd = eligible[posterCursor % eligible.length];
            posterCursor++;
          }
        }
        const stylePreset = STYLE_PRESETS[(d + sIdx) % STYLE_PRESETS.length];
        return {
          time: timeStr,
          slotType,
          stylePresetId: stylePreset.id,
          styleEmoji: stylePreset.emoji,
          styleLabel: stylePreset.label,
          plannedProductId: plannedProd?.id || '',
          plannedProductName: plannedProd?.name || 'Auto-Selected Product',
          plannedProductImage: plannedProd?.image || '',
          existingItemId: matchedItem?.id || '',
          status: matchedItem ? matchedItem.status : 'planned',
        };
      });
      days.push({ dateKey, weekday, isToday: d === 0, slots });
    }
    return days;
  }

  async function loadReferenceImageBase64(rawUrl, brand) {
    const s = String(rawUrl || '').trim();
    if (!s) return null;
    if (s.startsWith('/uploads/')) {
      const fileName = s.replace(/^\/uploads\//, '');
      const candidates = [
        join(uploadsDir, fileName),
        join(getPersistentDataDirectory(), 'uploads', fileName),
      ];
      for (const fp of candidates) {
        if (existsSync(fp)) {
          try {
            const buf = readFileSync(fp);
            const ext = fileName.toLowerCase();
            const mimeType = ext.endsWith('.png') ? 'image/png' : ext.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
            return { base64: buf.toString('base64'), mimeType };
          } catch (_) {}
        }
      }
    }
    const targetUrl = /^https?:\/\//i.test(s) ? s : (s.startsWith('/') && brand?.domain ? `https://${brand.domain}${s}` : '');
    if (!targetUrl) return null;
    try {
      const ctrl = new AbortController();
      const tmr = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(targetUrl, { signal: ctrl.signal });
      clearTimeout(tmr);
      if (!r.ok) return null;
      let ct = String(r.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!ct.startsWith('image/')) ct = 'image/jpeg';
      if (ct === 'image/jpg') ct = 'image/jpeg';
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 0 && buf.length < 8_000_000) {
        return { base64: buf.toString('base64'), mimeType: ct };
      }
    } catch (_) {}
    return null;
  }

  function saveGeneratedMediaBuffer(buf, ext = 'png') {
    if (!existsSync(uploadsDir)) mkdirSync(uploadsDir, { recursive: true });
    const fileName = `studio_${Date.now()}_${randomUUID().slice(0, 6)}.${ext}`;
    const fullPath = join(uploadsDir, fileName);
    writeFileSync(fullPath, buf);
    return { fileName, relativeUrl: `/uploads/${fileName}`, fullPath };
  }

  function extractInteractionText(interaction) {
    if (interaction?.output_text) return String(interaction.output_text).trim();
    const parts = [];
    for (const step of (interaction?.steps || [])) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const c of step.content) {
          if (c?.type === 'text' && c?.text) parts.push(String(c.text));
        }
      }
    }
    for (const o of (interaction?.outputs || [])) {
      if (o?.type === 'text' && o?.text) parts.push(String(o.text));
    }
    return parts.join('\n').trim();
  }

  async function extractInteractionMedia(interaction, mediaKind /* 'image' | 'video' */) {
    const direct = mediaKind === 'video' ? interaction?.output_video : interaction?.output_image;
    if (direct?.data) {
      return { base64: direct.data, mimeType: direct.mime_type || (mediaKind === 'video' ? 'video/mp4' : 'image/png') };
    }
    const candidates = [];
    for (const step of (interaction?.steps || [])) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const c of step.content) {
          if (c?.type === mediaKind) candidates.push(c);
        }
      }
    }
    for (const o of (interaction?.outputs || [])) {
      if (o?.type === mediaKind) candidates.push(o);
    }
    for (const item of candidates) {
      if (item?.data) {
        return { base64: item.data, mimeType: item.mime_type || (mediaKind === 'video' ? 'video/mp4' : 'image/png') };
      }
      if (item?.uri && /^https?:\/\//i.test(item.uri)) {
        const r = await fetch(item.uri);
        if (r.ok) {
          const buf = Buffer.from(await r.arrayBuffer());
          return { base64: buf.toString('base64'), mimeType: item.mime_type || r.headers.get('content-type') || (mediaKind === 'video' ? 'video/mp4' : 'image/png') };
        }
      }
    }
    return null;
  }

  async function generateBengaliCaption({ apiKey, storeName, domain, delIn, delOut, type, product, comboProducts = [], comboOfferNote = '', angle, reviewObj, screenshotRef, toneStyle = '' }) {
    const price = Number(product?.salePrice || product?.price || 0);
    const kb = product && typeof getCachedProductKnowledge === 'function' ? getCachedProductKnowledge(product) : null;
    const kbSummary = kb ? [kb.benefits || kb.summaryBn, kb.howToUse, kb.suitableFor].filter(Boolean).join(' | ').slice(0, 320) : '';
    const prodLink = product ? `https://${domain}/product/${product.slug || product.id}` : `https://${domain}`;

    const facts = {
      store: storeName, product: product?.name, price: price > 0 ? price : null,
      link: prodLink, productInfo: kbSummary || null,
      deliveryInside: delIn, deliveryOutside: delOut,
      combo: comboProducts.map(p => ({ name: p.name, price: Number(p.salePrice || p.price || 0) })),
      offerNote: comboOfferNote || null,
      review: reviewObj ? String(reviewObj.comment || reviewObj.text || '') : null
    };
    const prompt = `Write a concise, natural Bengali social media caption for the requested format: ${type}.
Use only the supplied facts. Do not invent benefits, availability, guarantees, discounts, delivery terms or customer quotations. If information is absent, omit it. Avoid gender assumptions and repetitive sales pressure. Include a simple invitation to ask or order, and relevant hashtags when appropriate.
Style: ${toneStyle || angle?.label || 'Warm and clear'}. ${angle?.captionDirective || ''}
Facts: ${JSON.stringify(facts)}`;
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const input = screenshotRef
          ? [{ type: 'user_input', content: [{ type: 'image', data: screenshotRef.base64, mime_type: screenshotRef.mimeType }, { type: 'text', text: prompt }] }]
          : prompt;
        const interaction = await ai.interactions.create({ model: 'gemini-3.5-flash-lite', input });
        const txt = extractInteractionText(interaction);
        if (txt) return txt;
      } catch (err) {
        console.warn('[ContentStudio Caption Fallback]:', err?.message || err);
      }
    }
    const lines = [];
    if (type === 'combo_poster' && comboProducts.length >= 2) {
      for (const p of comboProducts) {
        const amount = Number(p.salePrice || p.price || 0);
        lines.push(`${p.name}${amount > 0 ? ' — ৳' + amount : ''}`);
      }
      if (comboOfferNote) lines.push(comboOfferNote);
    } else {
      if (product) lines.push(`${product.name}${price > 0 ? ' — ৳' + price : ''}`);
      if (reviewObj && (reviewObj.comment || reviewObj.text)) lines.push(`কাস্টমারের মতামত: “${reviewObj.comment || reviewObj.text}”`);
    }
    lines.push('বিস্তারিত জানতে বা অর্ডার করতে ইনবক্স করুন।');
    if (product) lines.push(prodLink);
    return lines.join('\n\n');
  }

  async function generateVisualAsset({ apiKey, cfg, storeName, storeDomain = '', type, fullProduct, comboProducts = [], comboOfferNote = '', angle, chosenReview, refImgs = [], stylePresetId = '' }) {
    // 100% FREE UNLIMITED LOCAL LUXURY STUDIO ENGINE (sharp + ffmpeg — ৳0 cost, zero API limits!)
    if (cfg.visualEngine !== 'gemini_ai') {
      const refBuffers = refImgs.map((r) => (r?.base64 ? Buffer.from(r.base64, 'base64') : null));
      const themeId = stylePresetId && STYLE_PRESETS.some((s) => s.id === stylePresetId)
        ? stylePresetId
        : (STYLE_PRESETS.some((s) => s.id === angle?.id) ? angle.id : (cfg.defaultStylePreset || 'luxury_marble'));

      if (type === 'video') {
        const mp4Buf = await renderCinematicReelMp4({
          themeId,
          angleId: angle?.id || 'cinematic_reveal',
          storeName,
          storeDomain,
          productName: fullProduct?.name || 'Signature Product',
          price: Number(fullProduct?.salePrice || fullProduct?.price || 0),
          originalPrice: Number(fullProduct?.originalPrice || fullProduct?.regularPrice || fullProduct?.price || 0),
          refImageBuffers: refBuffers.filter(Boolean),
        });
        const saved = saveGeneratedMediaBuffer(mp4Buf, 'mp4');
        return { mediaUrl: saved.relativeUrl, mediaType: 'video', modelUsed: 'free-studio-reel-ffmpeg' };
      }

      if (type === 'combo_poster' && comboProducts.length >= 2) {
        const jpgBuf = await renderComboPoster({
          themeId,
          aspectRatio: cfg.aspectRatio || '4:5',
          storeName,
          storeDomain,
          productA: comboProducts[0],
          productB: comboProducts[1],
          refBufferA: refBuffers[0] || null,
          refBufferB: refBuffers[1] || null,
          comboOfferNote,
          brandWatermarkEnabled: cfg.brandWatermarkEnabled !== false,
        });
        const saved = saveGeneratedMediaBuffer(jpgBuf, 'jpg');
        return { mediaUrl: saved.relativeUrl, mediaType: 'image', modelUsed: 'free-luxury-studio' };
      }

      if (type === 'review_card') {
        const jpgBuf = await renderReviewCard({
          themeId,
          aspectRatio: cfg.aspectRatio || '4:5',
          storeName,
          storeDomain,
          productName: fullProduct?.name || 'Signature Product',
          price: Number(fullProduct?.salePrice || fullProduct?.price || 0),
          refImageBuffer: refBuffers[0] || null,
          reviewerName: chosenReview?.name || chosenReview?.author || 'Verified Customer',
          reviewText: chosenReview?.comment || chosenReview?.text || '100% Original & Amazing Quality! Loved the fast delivery.',
          rating: Number(chosenReview?.rating || 5),
          brandWatermarkEnabled: cfg.brandWatermarkEnabled !== false,
        });
        const saved = saveGeneratedMediaBuffer(jpgBuf, 'jpg');
        return { mediaUrl: saved.relativeUrl, mediaType: 'image', modelUsed: 'free-luxury-studio' };
      }

      const jpgBuf = await renderLuxuryPoster({
        themeId,
        aspectRatio: cfg.aspectRatio || '4:5',
        storeName,
        storeDomain,
        productName: fullProduct?.name || 'Signature Product',
        price: Number(fullProduct?.salePrice || fullProduct?.price || 0),
        originalPrice: Number(fullProduct?.originalPrice || fullProduct?.regularPrice || fullProduct?.price || 0),
        category: fullProduct?.category || '',
        refImageBuffer: refBuffers[0] || null,
        brandWatermarkEnabled: cfg.brandWatermarkEnabled !== false,
        showPriceBadge: cfg.showPriceBadge !== false,
      });
      const saved = saveGeneratedMediaBuffer(jpgBuf, 'jpg');
      return { mediaUrl: saved.relativeUrl, mediaType: 'image', modelUsed: 'free-luxury-studio' };
    }

    // PAID GEMINI AI ENGINE (Requires Paid Tier Billing on Google AI Studio)
    if (!apiKey) throw new Error('Paid Gemini AI মোডের জন্য Gemini API Key কনফিগার করুন, অথবা ৳০ ফ্রি মোডে সুইচ করুন।');
    const ai = new GoogleGenAI({ apiKey });
    const brandHint = cfg.brandWatermarkEnabled
      ? ` Subtle minimalist luxury "${storeName}" watermark badge tucked cleanly in a corner.`
      : '';
    const priceHint = cfg.showPriceBadge && fullProduct
      ? ` Include a sleek minimal gold price pill showing "৳${Number(fullProduct.salePrice || fullProduct.price || 0)}".`
      : '';

    if (type === 'video') {
      const modelUsed = cfg.videoModel || 'gemini-omni-1.2-flash';
      const aiBeta = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
      const vPrompt = `${angle.prompt} Feature product "${fullProduct.name}" cleanly in a vertical 9:16 or 4:5 social commercial frame.`;
      const vInput = refImgs[0]
        ? [{ type: 'image', data: refImgs[0].base64, mime_type: refImgs[0].mimeType }, { type: 'text', text: vPrompt }]
        : vPrompt;
      const interaction = await aiBeta.interactions.create({ model: modelUsed, input: vInput });
      const media = await extractInteractionMedia(interaction, 'video');
      if (!media?.base64) throw new Error('Video model returned empty output_video');
      const saved = saveGeneratedMediaBuffer(Buffer.from(media.base64, 'base64'), 'mp4');
      return { mediaUrl: saved.relativeUrl, mediaType: 'video', modelUsed };
    }

    const modelUsed = cfg.imageModel || 'gemini-3.1-flash-lite-image';
    let imgPrompt = '';
    if (type === 'combo_poster' && comboProducts.length >= 2) {
      imgPrompt = `${angle.visualDirective} Display BOTH exact products from the 2 reference images side-by-side harmoniously as a luxury Duo Combo Set ("${comboProducts[0].name}" and "${comboProducts[1].name}") for brand "${storeName}". Keep BOTH product bottles/packaging 100% faithful and authentic to their reference photos with balanced scale and studio reflections.${brandHint}${comboOfferNote ? ` Theme: ${comboOfferNote}.` : ''} Do NOT add garbled random text.`;
    } else if (type === 'review_card') {
      const revSnippet = String(chosenReview?.comment || chosenReview?.text || '100% Original & Amazing Quality!').slice(0, 120);
      imgPrompt = `Design a clean, ultra-professional, luxury e-commerce Customer Testimonial & Social Proof poster for "${storeName}". Place the EXACT product from the reference image prominently on a sleek warm cream & gold studio backdrop with 5 glowing golden stars (★★★★★) and refined high-trust editorial styling representing a verified 5-star review ("${revSnippet}"). Keep product packaging 100% authentic and sharp.${brandHint} Avoid garbled tiny text.`;
    } else {
      imgPrompt = `${angle.visualDirective} Product: "${fullProduct.name}" for brand "${storeName}". 100% market-friendly, crisp, commercial e-commerce poster ready for Facebook & Instagram.${brandHint}${priceHint} Do NOT add garbled random text; let the authentic product shine cleanly!`;
    }

    const contentParts = [
      ...refImgs.map((r) => ({ type: 'image', data: r.base64, mime_type: r.mimeType })),
      { type: 'text', text: imgPrompt },
    ];
    const interaction = await ai.interactions.create({
      model: modelUsed,
      input: [{ type: 'user_input', content: contentParts }],
      response_format: { type: 'image', aspect_ratio: cfg.aspectRatio || '4:5', image_size: '1K', delivery: 'inline' },
    });
    const media = await extractInteractionMedia(interaction, 'image');
    if (!media?.base64) throw new Error('Image model returned empty output_image');
    const mime = String(media.mimeType || 'image/png');
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
    const saved = saveGeneratedMediaBuffer(Buffer.from(media.base64, 'base64'), ext);
    return { mediaUrl: saved.relativeUrl, mediaType: 'image', modelUsed };
  }

  async function generateStudioItem({ type = 'poster', productId = '', productIds = [], comboOfferNote = '', stylePresetId = '', reviewId = '', angleIndex = null, scheduledFor = '', forceNow = false }) {
    const cfg = getStudioConfig();
    const apiKey = resolveStudioApiKey(cfg);
    if (cfg.visualEngine === 'gemini_ai' && !apiKey) {
      throw new Error('Gemini API Key কনফিগার করা নেই! Settings থেকে API Key দিন অথবা ৳০ Free Luxury Studio চালু করুন।');
    }

    const store = loadStudioStore();
    const todayU = getTodayUsage(store);
    if (todayU.totalGenerated >= cfg.dailyQuotaCap) {
      throw new Error(`দৈনিক API কোটা লিমিট (${cfg.dailyQuotaCap}টি) পূর্ণ হয়েছে। নিরাপত্তার জন্য আজ আর জেনারেট করা হবে না।`);
    }

    const settings = getSettings() || {};
    const brand = resolveStoreBrand();
    const storeName = settings.storeName || brand.name || 'Store';
    const domain = brand.domain || 'metrroma.com';
    const delIn = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? 80);
    const delOut = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? 130);

    const ranked = computeProductDemandRanking();
    const eligible = ranked.filter((p) => !p.excluded);
    if (eligible.length === 0) throw new Error('কোনো অ্যাক্টিভ (Non-Excluded) প্রোডাক্ট পাওয়া যায়নি!');

    const fullCatalog = getCatalog()?.products || [];
    const pickProductObj = (pid) => fullCatalog.find((p) => String(p.id) === String(pid)) || null;

    let chosenRanked = productId ? ranked.find((p) => String(p.id) === String(productId)) : null;
    let comboProductObjs = [];
    let chosenReview = null;

    if (type === 'combo_poster') {
      const cleanIds = Array.isArray(productIds) ? productIds.map((x) => String(x).trim()).filter(Boolean) : [];
      const firstId = cleanIds[0] || eligible[0]?.id;
      const secondId = cleanIds[1] || eligible.find((p) => p.id !== firstId)?.id || eligible[0]?.id;
      const pA = pickProductObj(firstId) || ranked.find((p) => p.id === firstId);
      const pB = pickProductObj(secondId) || ranked.find((p) => p.id === secondId);
      if (!pA || !pB) throw new Error('কম্বো পোস্টারের জন্য কমপক্ষে ২টি প্রোডাক্ট সিলেক্ট করুন');
      comboProductObjs = [pA, pB];
      chosenRanked = ranked.find((p) => p.id === String(pA.id)) || eligible[0];
    } else if (type === 'review_card') {
      const allRevs = flattenStoreReviews().filter((r) => Number(r.rating) === 5 && r.id && r.productId && String(r.comment || r.text || '').trim().length >= 8);
      const alreadyRevIds = new Set(store.items.filter((i) => i.reviewId).map((i) => String(i.reviewId)));
      chosenReview = reviewId
        ? allRevs.find((r) => String(r.id) === String(reviewId))
        : (allRevs.find((r) => !alreadyRevIds.has(String(r.id))) || allRevs[0] || null);
      if (!chosenReview) throw new Error('পণ্যসহ আসল ৫-তারকা রিভিউ পাওয়া যায়নি।');
      chosenRanked = eligible.find((p) => String(p.id) === String(chosenReview.productId));
      if (!chosenRanked) throw new Error('রিভিউয়ের পণ্যটি সক্রিয় নেই।');
    } else if (type === 'video') {
      if (!chosenRanked) {
        chosenRanked = eligible.find((p) => p.videosLast7d === 0) || eligible[0];
      }
    } else {
      if (!chosenRanked) {
        const sortedByFreshness = [...eligible].sort((a, b) => {
          if (a.postsLast7d !== b.postsLast7d) return a.postsLast7d - b.postsLast7d;
          return b.demandScore - a.demandScore;
        });
        chosenRanked = sortedByFreshness[0];
      }
    }

    const fullProduct = pickProductObj(chosenRanked.id) || chosenRanked;
    const refImgs = [];
    if (type === 'combo_poster') {
      for (const cp of comboProductObjs) {
        const rawImg = (Array.isArray(cp.images) && cp.images[0]) || cp.image || '';
        const loaded = await loadReferenceImageBase64(rawImg, brand);
        if (loaded) refImgs.push(loaded);
      }
    } else if (type === 'video' && cfg.visualEngine !== 'gemini_ai') {
      // Load up to 3 gallery photos of this product so every slide of the Reel shows a fresh real angle!
      const rawGallery = [
        ...(Array.isArray(fullProduct.images) ? fullProduct.images : []),
        fullProduct.image,
        chosenRanked.image,
      ].filter(Boolean);
      const uniqueImgs = [...new Set(rawGallery)].slice(0, 3);
      for (const u of uniqueImgs) {
        const loaded = await loadReferenceImageBase64(u, brand);
        if (loaded) refImgs.push(loaded);
      }
    } else {
      const loaded = await loadReferenceImageBase64(chosenRanked.image, brand);
      if (loaded) refImgs.push(loaded);
    }

    const priorCount = chosenRanked.totalPosts || 0;
    const presetOverride = stylePresetId ? STYLE_PRESETS.find((s) => s.id === stylePresetId) : null;
    const angle = type === 'video'
      ? VIDEO_ANGLES[(angleIndex !== null ? angleIndex : priorCount) % VIDEO_ANGLES.length]
      : (presetOverride || STYLE_PRESETS[(angleIndex !== null ? angleIndex : priorCount) % STYLE_PRESETS.length]);

    let asset;
    try {
      asset = await generateVisualAsset({
        apiKey,
        cfg,
        storeName,
        storeDomain: domain,
        type,
        fullProduct,
        comboProducts: comboProductObjs,
        comboOfferNote,
        angle,
        chosenReview,
        refImgs,
        stylePresetId: presetOverride?.id || '',
      });
    } catch (genErr) {
      const rawMsg = String(genErr?.message || genErr);
      const isFreeTierZero = /limit:\s*0.*Free Tier/i.test(rawMsg);
      const friendlyMsg = isFreeTierZero
        ? `⚠️ আপনার Gemini API Key-টি Free Tier-এ আছে (Google Free Tier-এ AI Image/Video লিমিট 0)। Google AI Studio (aistudio.google.com) থেকে Billing/Paid Tier চালু করা একটি API Key Content Studio-র Settings-এ দিলে প্রো পোস্টার ও AI ভিডিও চালু হবে।`
        : rawMsg;
      if (/429|quota|RESOURCE_EXHAUSTED|rate.?limit/i.test(rawMsg)) {
        const igNow = getIntegrations() || {};
        saveIntegrations({
          ...igNow,
          contentStudio: { ...(igNow.contentStudio || {}), enabled: false, lastQuotaError: friendlyMsg.slice(0, 260), lastQuotaErrorAt: new Date().toISOString() },
        });
        try {
          addStaffNotification({
            type: 'system_alert',
            toUsername: 'all',
            fromUsername: 'content-studio',
            fromName: 'AI Content Studio',
            message: isFreeTierZero
              ? `⚠️ Content Studio-র Gemini API Key-টি Free Tier (Image/Video লিমিট 0)। Paid Tier Key দিন।`
              : `⚠️ Gemini API কোটা লিমিটের কারণে Content Studio অটো-পজ হয়েছে (Auto-Reply নিরাপদ আছে)।`,
          });
        } catch (_) {}
      }
      throw new Error(friendlyMsg);
    }

    const caption = await generateBengaliCaption({
      apiKey,
      storeName,
      domain,
      delIn,
      delOut,
      type,
      product: fullProduct,
      comboProducts: comboProductObjs,
      comboOfferNote,
      angle,
      reviewObj: chosenReview,
      toneStyle: cfg.brandVoice,
    });

    const allItemProdIds = type === 'combo_poster'
      ? comboProductObjs.map((p) => String(p.id))
      : [String(fullProduct.id)];
    const displayName = type === 'combo_poster'
      ? `${comboProductObjs[0].name} + ${comboProductObjs[1].name}`
      : fullProduct.name;
    const displayPrice = type === 'combo_poster'
      ? Number(comboProductObjs[0].salePrice || comboProductObjs[0].price || 0) + Number(comboProductObjs[1].salePrice || comboProductObjs[1].price || 0)
      : Number(fullProduct.salePrice || fullProduct.price || 0);

    const newItem = {
      id: `cs_${Date.now()}_${randomUUID().slice(0, 5)}`,
      type, // 'poster' | 'combo_poster' | 'video' | 'review_card' | 'review_screenshot'
      status: 'draft', // 'draft' | 'published' | 'failed'
      productId: String(fullProduct.id),
      productIds: allItemProdIds,
      productName: displayName,
      productPrice: displayPrice,
      comboOfferNote: comboOfferNote || '',
      reviewId: chosenReview?.id ? String(chosenReview.id) : '',
      angleId: angle.id,
      angleLabel: angle.label,
      modelUsed: asset.modelUsed,
      mediaType: asset.mediaType,
      mediaUrl: asset.mediaUrl,
      caption,
      scheduledFor: scheduledFor || '',
      fbPostId: '',
      igMediaId: '',
      metrics: null,
      publishError: '',
      createdAt: new Date().toISOString(),
      publishedAt: null,
    };

    const freshStore = loadStudioStore();
    freshStore.items.unshift(newItem);
    bumpTodayUsage(freshStore, type === 'video' ? 'videos' : (type === 'review_card' ? 'reviews' : 'images'));
    saveStudioStore(freshStore);
    return newItem;
  }

  function autoPinPostToCommentAi(postId, productIds, label) {
    if (!postId || !Array.isArray(productIds) || productIds.length === 0) return;
    try {
      const ig = getIntegrations() || {};
      const curOmni = ig.omnichannel || {};
      const curCmt = curOmni.commentAutomation || {};
      const existingPins = Array.isArray(curCmt.postProductPins) ? curCmt.postProductPins : [];
      const filtered = existingPins.filter((p) => String(p.postId) !== String(postId));
      const nextPins = [
        {
          postId: String(postId),
          label: String(label || '').slice(0, 60),
          productIds: productIds.map((id) => String(id)).slice(0, 4),
          customOfferNote: '',
        },
        ...filtered,
      ].slice(0, 60);
      saveIntegrations({
        ...ig,
        omnichannel: {
          ...curOmni,
          commentAutomation: {
            ...curCmt,
            postProductPins: nextPins,
          },
        },
      });
    } catch (_) {}
  }

  async function ensureFreshTikTokAccessToken(cfg) {
    let accessToken = String(cfg.tiktokAccessToken || '').trim();
    const refreshToken = String(cfg.tiktokRefreshToken || '').trim();
    const expMs = cfg.tiktokExpiresAt ? new Date(cfg.tiktokExpiresAt).getTime() : 0;
    const needsRefresh = (!accessToken || (expMs > 0 && Date.now() >= expMs - 5 * 60 * 1000)) && refreshToken && cfg.tiktokClientKey && cfg.tiktokClientSecret;
    if (needsRefresh) {
      const form = new URLSearchParams({
        client_key: cfg.tiktokClientKey,
        client_secret: cfg.tiktokClientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });
      const r = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.access_token) {
        accessToken = String(j.access_token);
        const expiresAt = j.expires_in ? new Date(Date.now() + Number(j.expires_in) * 1000).toISOString() : null;
        saveStudioConfigPatch({
          tiktokAccessToken: accessToken,
          tiktokRefreshToken: String(j.refresh_token || refreshToken),
          tiktokExpiresAt: expiresAt,
          tiktokOpenId: String(j.open_id || cfg.tiktokOpenId || ''),
        });
      }
    }
    return accessToken;
  }

  async function publishItemToTikTok(item, cfg, publicMediaUrl) {
    const accessToken = await ensureFreshTikTokAccessToken(cfg);
    if (!accessToken) {
      return { ok: false, error: 'TikTok কানেক্ট করা নেই (Settings থেকে Connect TikTok করুন)' };
    }
    const isDirect = cfg.tiktokPostMode === 'direct_public';
    const titleSafe = String(item.productName || 'New Arrival').replace(/\s+/g, ' ').trim().slice(0, 90);
    const captionSafe = String(item.caption || titleSafe).trim().slice(0, 2000);

    try {
      if (item.mediaType === 'video') {
        // Upload local MP4 bytes directly via FILE_UPLOAD so it works EVEN without TikTok URL domain verification!
        let videoBuf = null;
        if (String(item.mediaUrl || '').startsWith('/uploads/')) {
          const fp = join(uploadsDir, item.mediaUrl.replace(/^\/uploads\//, ''));
          if (existsSync(fp)) videoBuf = readFileSync(fp);
        }
        const endpoint = isDirect
          ? 'https://open.tiktokapis.com/v2/post/publish/video/init/'
          : 'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/';

        const initPayload = videoBuf
          ? {
              ...(isDirect ? {
                post_info: {
                  title: captionSafe.slice(0, 150),
                  privacy_level: 'PUBLIC_TO_EVERYONE',
                  disable_duet: false,
                  disable_comment: false,
                  disable_stitch: false,
                },
              } : {}),
              source_info: {
                source: 'FILE_UPLOAD',
                video_size: videoBuf.length,
                chunk_size: videoBuf.length,
                total_chunk_count: 1,
              },
            }
          : {
              ...(isDirect ? {
                post_info: {
                  title: captionSafe.slice(0, 150),
                  privacy_level: 'PUBLIC_TO_EVERYONE',
                  disable_duet: false,
                  disable_comment: false,
                  disable_stitch: false,
                },
              } : {}),
              source_info: {
                source: 'PULL_FROM_URL',
                video_url: publicMediaUrl,
              },
            };

        const rInit = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json; charset=UTF-8',
          },
          body: JSON.stringify(initPayload),
        });
        const jInit = await rInit.json().catch(() => ({}));
        if (!rInit.ok || (jInit?.error?.code && jInit.error.code !== 'ok')) {
          return { ok: false, error: `TikTok Video Init: ${jInit?.error?.message || `HTTP ${rInit.status}`}` };
        }
        const publishId = String(jInit?.data?.publish_id || '');
        const uploadUrl = String(jInit?.data?.upload_url || '');
        if (videoBuf && uploadUrl) {
          const rUp = await fetch(uploadUrl, {
            method: 'PUT',
            headers: {
              'Content-Type': 'video/mp4',
              'Content-Range': `bytes 0-${videoBuf.length - 1}/${videoBuf.length}`,
              'Content-Length': String(videoBuf.length),
            },
            body: videoBuf,
          });
          if (!rUp.ok) {
            return { ok: false, error: `TikTok Video Upload HTTP ${rUp.status}` };
          }
        }
        return { ok: Boolean(publishId), publishId, mode: isDirect ? 'direct_public' : 'inbox_draft' };
      }

      // Photo Poster / Combo / Review Card -> TikTok Content Posting API PHOTO mode
      const rPhoto = await fetch('https://open.tiktokapis.com/v2/post/publish/content/init/', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: JSON.stringify({
          media_type: 'PHOTO',
          post_mode: isDirect ? 'DIRECT_POST' : 'MEDIA_UPLOAD',
          post_info: {
            title: titleSafe,
            description: captionSafe,
            ...(isDirect ? { privacy_level: 'PUBLIC_TO_EVERYONE', disable_comment: false } : {}),
          },
          source_info: {
            source: 'PULL_FROM_URL',
            photo_cover_index: 0,
            photo_images: [publicMediaUrl],
          },
        }),
      });
      const jPhoto = await rPhoto.json().catch(() => ({}));
      if (!rPhoto.ok || (jPhoto?.error?.code && jPhoto.error.code !== 'ok')) {
        return { ok: false, error: `TikTok Photo: ${jPhoto?.error?.message || `HTTP ${rPhoto.status}`}` };
      }
      return { ok: Boolean(jPhoto?.data?.publish_id), publishId: String(jPhoto?.data?.publish_id || ''), mode: isDirect ? 'direct_public' : 'inbox_draft' };
    } catch (err) {
      return { ok: false, error: `TikTok Network: ${err?.message || err}` };
    }
  }

  function validatePublishItem(item) {
    const ids = item.productIds?.length ? item.productIds : item.productId ? [item.productId] : [];
    if (ids.length) {
      const catalog = getCatalog()?.products || [];
      const products = ids.map(id => catalog.find(p => String(p.id) === String(id)));
      if (products.some(p => !p || p.archived || p.status === 'draft' || p.soldOut)) {
        throw new Error('পণ্যটি আর সক্রিয় নেই। নতুন কনটেন্ট তৈরি করুন।');
      }
      const currentPrice = products.reduce((sum, p) => sum + Number(p.salePrice || p.price || 0), 0);
      if (Number(item.productPrice) > 0 && currentPrice !== Number(item.productPrice)) {
        throw new Error('পণ্যের দাম বদলেছে। নতুন ছবি ও ক্যাপশন তৈরি করে আবার অনুমোদন দিন।');
      }
    }
    if (item.type === 'review_card') {
      const review = flattenStoreReviews().find(r => String(r.id) === String(item.reviewId));
      if (!review || Number(review.rating) !== 5 || String(review.productId) !== String(item.productId)) {
        throw new Error('মূল ৫-তারকা রিভিউ ও পণ্যের তথ্য মিলছে না। নতুন রিভিউ কার্ড তৈরি করুন।');
      }
    }
  }

  async function publishQueueItemToMeta(itemId) {
    if (publishingIds.has(itemId)) throw new Error('পোস্টটি ইতিমধ্যে প্রকাশ করা হচ্ছে।');
    publishingIds.add(itemId);
    try {
      const cfg = getStudioConfig(), ig = getIntegrations() || {};
      const fb = ig.omnichannel?.messenger || {}, insta = ig.omnichannel?.instagram || {};
      const store = loadStudioStore(), item = store.items.find(x => x.id === itemId);
      if (!item) throw new Error('Queue item পাওয়া যায়নি।');
      if (item.archived) throw new Error('আর্কাইভ থেকে আগে পোস্টটি ফিরিয়ে আনুন।');
      const enabled = [cfg.publishFacebook && 'facebook', cfg.publishInstagram && 'instagram', cfg.publishTikTok && 'tiktok'].filter(Boolean);
      const targets = [...new Set([...(item.publishTargets || []), ...enabled])];
      const results = platformResults(item, targets);
      if (targets.length && targets.every(p => completedPlatform(results[p]))) {
        return { ok: true, item, alreadyPublished: true, errors: [] };
      }
      validatePublishItem(item);
      const domain = resolveStoreBrand().domain;
      const mediaUrl = /^https?:\/\//i.test(item.mediaUrl) ? item.mediaUrl : 'https://' + domain + item.mediaUrl;
      item.publishTargets = targets;
      item.platformResults = results;
      const errors = [];
      for (const target of targets) {
        if (completedPlatform(results[target])) continue;
        if (!enabled.includes(target)) {
          results[target] = { state: 'failed', error: 'প্ল্যাটফর্মটি বর্তমানে বন্ধ আছে।' };
          continue;
        }
        try {
          let id = '', state = 'published';
          if (target === 'facebook') {
            if (!fb.pageAccessToken) throw new Error('Facebook সংযুক্ত নেই।');
            const video = item.mediaType === 'video';
            const host = video ? 'https://graph-video.facebook.com' : 'https://graph.facebook.com';
            const endpoint = host + '/v21.0/' + encodeURIComponent(fb.pageId || 'me') + (video ? '/videos' : '/photos') + '?access_token=' + encodeURIComponent(fb.pageAccessToken);
            const body = video ? { file_url: mediaUrl, description: item.caption || '', published: true }
              : { url: mediaUrl, caption: item.caption || '', published: true };
            const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const j = await r.json().catch(() => ({}));
            if (!r.ok || !(j.post_id || j.id)) throw new Error(j.error?.message || 'Facebook HTTP ' + r.status);
            id = String(j.post_id || (fb.pageId || 'me') + '_' + j.id);
            item.fbPostId = id;
          } else if (target === 'instagram') {
            const token = insta.accessToken || fb.pageAccessToken;
            if (!insta.igAccountId || !token) throw new Error('Instagram সংযুক্ত নেই।');
            const base = 'https://graph.facebook.com/v21.0/' + encodeURIComponent(insta.igAccountId);
            const suffix = '?access_token=' + encodeURIComponent(token);
            const body = item.mediaType === 'video' ? { media_type: 'REELS', video_url: mediaUrl, caption: item.caption || '' }
              : { image_url: mediaUrl, caption: item.caption || '' };
            const r = await fetch(base + '/media' + suffix, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            const j = await r.json().catch(() => ({}));
            if (!r.ok || !j.id) throw new Error(j.error?.message || 'Instagram container HTTP ' + r.status);
            if (item.mediaType === 'video') await new Promise(r => setTimeout(r, 8000));
            const p = await fetch(base + '/media_publish' + suffix, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ creation_id: j.id }) });
            const out = await p.json().catch(() => ({}));
            if (!p.ok || !out.id) throw new Error(out.error?.message || 'Instagram publish HTTP ' + p.status);
            id = String(out.id); item.igMediaId = id;
          } else {
            const out = await publishItemToTikTok(item, cfg, mediaUrl);
            if (!out.ok || !out.publishId) throw new Error(out.error || 'TikTok প্রকাশ ব্যর্থ।');
            id = out.publishId; item.tiktokPublishId = id; item.tiktokPostMode = out.mode;
            if (out.mode === 'inbox_draft') state = 'submitted';
          }
          results[target] = { state, id, at: new Date().toISOString() };
          if (cfg.autoPinCommentProduct && item.productIds?.length && (target === 'facebook' || target === 'instagram')) {
            try { autoPinPostToCommentAi(id, item.productIds, item.productName); } catch (e) { console.error('[Content pin]', e.message); }
          }
        } catch (e) {
          results[target] = { state: 'failed', error: String(e.message || e).slice(0, 300), at: new Date().toISOString() };
        }
        item.status = publishSummary(results).status;
        saveStudioStore(store);
      }
      const summary = publishSummary(results);
      item.status = summary.status;
      for (const [name, r] of Object.entries(results)) if (r.state === 'failed') errors.push(name + ': ' + r.error);
      if (!targets.length) errors.push('কোনো প্রকাশনা প্ল্যাটফর্ম নির্বাচন করা নেই।');
      item.publishError = errors.join(' | ');
      if (summary.ok && !item.publishedAt) {
        item.publishedAt = new Date().toISOString();
        bumpTodayUsage(store, 'published');
      }
      saveStudioStore(store);
      return { ...summary, item, errors };
    } finally { publishingIds.delete(itemId); }
  }


  // Background Dhaka-Time Smart Auto-Scheduler (every 60s)
  async function runAutoSchedulerTick() {
    if (schedulerBusy || batchJob.running) return;
    schedulerBusy = true;
    try {
      const now = Date.now(), store = loadStudioStore();
      for (const item of store.items.filter(x => x.status === 'scheduled' && !x.archived)) {
        const due = parseDhakaSchedule(item.scheduledFor);
        if (!Number.isFinite(due) || due > now) continue;
        try { await publishQueueItemToMeta(item.id); }
        catch (e) {
          const fresh = loadStudioStore(), target = fresh.items.find(x => x.id === item.id);
          if (target) { target.status = 'failed'; target.publishError = e.message; saveStudioStore(fresh); }
        }
      }
      const cfg = getStudioConfig();
      if (!cfg.enabled) return;
      validateSchedule(cfg);
      const { dateKey } = getDhakaNowParts();
      for (const slot of planContentSlots(cfg)) {
        const stamp = dateKey + ' ' + slot.time, due = parseDhakaSchedule(stamp);
        if (now < due || now - due > 2 * 3600000) continue;
        const fresh = loadStudioStore();
        fresh.scheduleRuns ||= {};
        if (fresh.scheduleRuns[stamp] || fresh.items.some(x => x.scheduledFor === stamp)) continue;
        if (getTodayUsage(fresh).totalGenerated >= cfg.dailyQuotaCap) break;
        fresh.scheduleRuns[stamp] = { state: 'started', at: new Date().toISOString() };
        saveStudioStore(fresh);
        try {
          const item = await generateStudioItem({ type: slot.type, scheduledFor: stamp });
          if (cfg.publishMode === 'autopilot') await publishQueueItemToMeta(item.id);
          const done = loadStudioStore();
          done.scheduleRuns[stamp] = { state: 'done', itemId: item.id };
          saveStudioStore(done);
        } catch (e) {
          const failed = loadStudioStore();
          failed.scheduleRuns[stamp] = { state: 'failed', error: String(e.message).slice(0,300) };
          saveStudioStore(failed);
        }
        break;
      }
    } catch (e) { console.error('[Content Studio scheduler]', e.message); }
    finally { schedulerBusy = false; }
  }

  const schedulerTimer = setInterval(() => {
    runAutoSchedulerTick().catch(() => {});
  }, 60 * 1000);
  if (typeof schedulerTimer.unref === 'function') schedulerTimer.unref();

  // =========================================================================
  // ADMIN REST APIs
  // =========================================================================
  app.get('/api/admin/content-studio/overview', adminAuth, (_req, res) => {
    try {
      const config = getStudioConfig();
      const store = loadStudioStore();
      const todayUsage = getTodayUsage(store);
      const products = computeProductDemandRanking();
      const commentLeadMap = loadCommentLeadStatsByPost();
      const ig = getIntegrations() || {};
      const settings = getSettings() || {};
      const brand = resolveStoreBrand();
      const fbConnected = Boolean(ig?.omnichannel?.messenger?.pageAccessToken);
      const fbPageName = String(ig?.omnichannel?.messenger?.pageName || settings.storeName || brand.name || 'Facebook Page');
      const igConnected = Boolean(ig?.omnichannel?.instagram?.igAccountId && (ig?.omnichannel?.instagram?.accessToken || ig?.omnichannel?.messenger?.pageAccessToken));
      const igUsername = String(ig?.omnichannel?.instagram?.igUsername || '');
      const tiktokConnected = Boolean(config.tiktokAccessToken || config.tiktokRefreshToken);
      const tiktokUsername = String(config.tiktokUsername || config.tiktokDisplayName || '');
      const tiktokRedirectUri = `https://${brand.domain || 'metrroma.com'}/api/webhooks/tiktok/callback`;
      const geminiConnected = Boolean(resolveStudioApiKey(config));
      const reviewsCount = flattenStoreReviews().filter((r) => Number(r.rating || 5) >= 4).length;
      const { dateKey, hhmm } = getDhakaNowParts();

      const visibleItems = store.items.filter(it => !it.archived);
      const enrichedQueue = visibleItems.slice(0, 60).map((it) => {
        const cStats = (it.fbPostId && commentLeadMap.get(it.fbPostId)) || (it.igMediaId && commentLeadMap.get(it.igMediaId)) || null;
        return { ...it, commentLeads: cStats || { comments: 0, privateDms: 0, phoneLeads: 0 } };
      });
      const calendar7d = build7DayCalendar(config, products, enrichedQueue);

      const safeConfig = {
        ...config,
        separateGeminiApiKey: config.separateGeminiApiKey ? '••••••' : '',
        hasSeparateKey: Boolean(config.separateGeminiApiKey),
        tiktokClientSecret: config.tiktokClientSecret ? '••••••' : '',
        hasTiktokSecret: Boolean(config.tiktokClientSecret),
        tiktokAccessToken: '',
        tiktokRefreshToken: '',
      };

      res.json({
        ok: true,
        storeName: settings.storeName || brand.name || 'Store',
        storeDomain: brand.domain || '',
        fbPageName,
        igUsername,
        tiktokConnected,
        tiktokUsername,
        tiktokRedirectUri,
        geminiConnected,
        config: safeConfig,
        stylePresets: STYLE_PRESETS.map((s) => ({ id: s.id, label: s.label, emoji: s.emoji })),
        todayUsage,
        dhakaNow: `${dateKey} ${hhmm}`,
        fbConnected,
        igConnected,
        reviewsCount,
        batchJob,
        calendar7d,
        products,
        queue: enrichedQueue,
        queueTotal: visibleItems.length,
        archivedCount: store.items.filter(it => it.archived).length,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load Content Studio overview' });
    }
  });

  app.put('/api/admin/content-studio/config', adminAuth, (req, res) => {
    try {
      const body = { ...(req.body || {}) };
      if (body.separateGeminiApiKey === '••••••') delete body.separateGeminiApiKey;
      if (body.tiktokClientSecret === '••••••') delete body.tiktokClientSecret;
      delete body.tiktokAccessToken;
      delete body.tiktokRefreshToken;
      if (['scheduleTimesDhaka', 'dailyPostsTarget', 'dailyVideoTarget', 'dailyReviewTarget'].some(k => k in body) || body.enabled === true) {
        try { validateSchedule({ ...getStudioConfig(), ...body }); } catch (err) { return res.status(400).json({ error: err?.message || 'Invalid schedule settings' }); }
      }
      const next = saveStudioConfigPatch(body);
      res.json({
        ok: true,
        config: {
          ...next,
          separateGeminiApiKey: next.separateGeminiApiKey ? '••••••' : '',
          hasSeparateKey: Boolean(next.separateGeminiApiKey),
          tiktokClientSecret: next.tiktokClientSecret ? '••••••' : '',
          hasTiktokSecret: Boolean(next.tiktokClientSecret),
          tiktokAccessToken: '',
          tiktokRefreshToken: '',
        },
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to save Content Studio config' });
    }
  });

  // TikTok Content Posting API v2 OAuth 2.0 Connect, Callback & Disconnect
  app.get('/api/admin/content-studio/tiktok/auth-url', adminAuth, (req, res) => {
    try {
      const cfg = getStudioConfig();
      if (!cfg.tiktokClientKey || !cfg.tiktokClientSecret) {
        return res.status(400).json({ error: 'আগে TikTok Client Key এবং Client Secret সেভ করুন!' });
      }
      const brand = resolveStoreBrand();
      const host = req.headers.host || brand.domain || 'metrroma.com';
      const redirectUri = `https://${host}/api/webhooks/tiktok/callback`;
      const state = `tk_${Date.now()}_${randomUUID().slice(0, 10)}`;
      tiktokOauthStates.set(state, { createdAt: Date.now(), redirectUri });
      for (const [k, v] of tiktokOauthStates) {
        if (Date.now() - v.createdAt > 15 * 60 * 1000) tiktokOauthStates.delete(k);
      }
      const scopes = cfg.tiktokPostMode === 'direct_public'
        ? 'user.info.basic,video.upload,video.publish'
        : 'user.info.basic,video.upload';
      const url = `https://www.tiktok.com/v2/auth/authorize/?client_key=${encodeURIComponent(cfg.tiktokClientKey)}&scope=${encodeURIComponent(scopes)}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
      res.json({ ok: true, url, redirectUri });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to build TikTok auth URL' });
    }
  });

  app.get('/api/webhooks/tiktok/callback', async (req, res) => {
    try {
      const code = String(req.query?.code || '').trim();
      const state = String(req.query?.state || '').trim();
      const errMsg = String(req.query?.error_description || req.query?.error || '').trim();
      if (errMsg) return res.status(400).send(`<h3>TikTok Authorization Cancelled</h3><p>${errMsg}</p>`);
      if (!code || !state || !tiktokOauthStates.has(state)) {
        return res.status(400).send('<h3>Invalid or expired TikTok OAuth state. Please try connecting again from Admin.</h3>');
      }
      const stateObj = tiktokOauthStates.get(state);
      tiktokOauthStates.delete(state);
      const cfg = getStudioConfig();
      const form = new URLSearchParams({
        client_key: cfg.tiktokClientKey,
        client_secret: cfg.tiktokClientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: stateObj.redirectUri,
      });
      const rTok = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const jTok = await rTok.json().catch(() => ({}));
      if (!rTok.ok || !jTok.access_token) {
        return res.status(400).send(`<h3>TikTok Token Error</h3><pre>${JSON.stringify(jTok)}</pre>`);
      }

      let username = '';
      let displayName = '';
      try {
        const rUser = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username', {
          headers: { Authorization: `Bearer ${jTok.access_token}` },
        });
        const jUser = await rUser.json().catch(() => ({}));
        username = String(jUser?.data?.user?.username || '').trim();
        displayName = String(jUser?.data?.user?.display_name || '').trim();
      } catch (_) {}

      const expiresAt = jTok.expires_in ? new Date(Date.now() + Number(jTok.expires_in) * 1000).toISOString() : null;
      saveStudioConfigPatch({
        tiktokAccessToken: String(jTok.access_token),
        tiktokRefreshToken: String(jTok.refresh_token || ''),
        tiktokExpiresAt: expiresAt,
        tiktokOpenId: String(jTok.open_id || ''),
        tiktokUsername: username,
        tiktokDisplayName: displayName,
        publishTikTok: true,
      });

      res.send(`<!doctype html><html><body style="background:#0a0c16;color:#f8fafc;font-family:sans-serif;display:grid;place-items:center;height:100vh;text-align:center"><div><h2 style="color:#34d399">✅ TikTok Connected Successfully!</h2><p>Account: <strong>${username ? '@' + username : (displayName || 'TikTok Account')}</strong></p><p>Redirecting back to AI Content Studio…</p><script>setTimeout(()=>window.location.href='/wp-admin#content_studio',1500);</script></div></body></html>`);
    } catch (err) {
      res.status(500).send(`<h3>TikTok Callback Error</h3><p>${err?.message || err}</p>`);
    }
  });

  app.post('/api/admin/content-studio/tiktok/disconnect', adminAuth, (_req, res) => {
    try {
      saveStudioConfigPatch({
        publishTikTok: false,
        tiktokAccessToken: '',
        tiktokRefreshToken: '',
        tiktokExpiresAt: null,
        tiktokOpenId: '',
        tiktokUsername: '',
        tiktokDisplayName: '',
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Disconnect failed' });
    }
  });

  app.post('/api/admin/content-studio/generate', adminAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const type = ['poster', 'combo_poster', 'video', 'review_card'].includes(body.type) ? body.type : 'poster';
      const item = await generateStudioItem({
        type,
        productId: String(body.productId || '').trim(),
        productIds: Array.isArray(body.productIds) ? body.productIds : [],
        comboOfferNote: String(body.comboOfferNote || '').trim(),
        stylePresetId: String(body.stylePresetId || '').trim(),
        reviewId: String(body.reviewId || '').trim(),
        scheduledFor: String(body.scheduledFor || '').trim(),
        forceNow: true,
      });
      let publishResult = null;
      if (body.publishNow && item?.id) {
        publishResult = await publishQueueItemToMeta(item.id);
      }
      res.json({ ok: true, item: publishResult?.item || item, publishResult });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Generation failed' });
    }
  });

  // 1-Click Full Today's Batch Generator (4–7 mixed items asynchronously with live progress!)
  app.post('/api/admin/content-studio/generate-batch', adminAuth, (req, res) => {
    if (batchJob.running) {
      return res.json({ ok: true, alreadyRunning: true, batchJob });
    }
    const cfg = getStudioConfig();
    const { dateKey } = getDhakaNowParts();
    const count = Math.max(1, Math.min(7, Number(req.body?.count || cfg.dailyPostsTarget) || 5));
    const includeVideo = req.body?.includeVideo !== false && cfg.dailyVideoTarget > 0;
    const includeReview = req.body?.includeReview !== false && cfg.dailyReviewTarget > 0;
    const batchConfig = { ...cfg, dailyPostsTarget: count,
      dailyVideoTarget: includeVideo ? cfg.dailyVideoTarget : 0,
      dailyReviewTarget: includeReview ? cfg.dailyReviewTarget : 0 };
    try { validateSchedule(batchConfig); }
    catch (err) { return res.status(400).json({ error: err.message }); }
    const plan = planContentSlots(batchConfig).map((slot, i) => ({
      type: slot.type, scheduledFor: `${dateKey} ${slot.time}`,
      stylePresetId: STYLE_PRESETS[i % STYLE_PRESETS.length].id
    }));

    batchJob = { running: true, done: 0, total: plan.length, currentLabel: 'ব্যাচ শুরু হচ্ছে…', startedAt: new Date().toISOString(), finishedAt: null, lastError: '' };
    res.json({ ok: true, started: true, batchJob });

    (async () => {
      try {
        for (let i = 0; i < plan.length; i++) {
          const step = plan[i];
          batchJob.currentLabel = `${i + 1}/${plan.length}: ${step.type === 'video' ? 'AI ভিডিও রিল' : step.type === 'review_card' ? '৫★ রিভিউ কার্ড' : 'প্রো পোস্টার'} তৈরি হচ্ছে…`;
          await generateStudioItem({
            type: step.type,
            stylePresetId: step.stylePresetId,
            scheduledFor: step.scheduledFor,
            forceNow: true,
          });
          batchJob.done = i + 1;
        }
        batchJob.currentLabel = '✅ সম্পূর্ণ ব্যাচ তৈরি হয়েছে!';
      } catch (err) {
        batchJob.lastError = String(err?.message || err).slice(0, 220);
        batchJob.currentLabel = '⚠️ ব্যাচ আংশিক সম্পন্ন হয়েছে';
      } finally {
        batchJob.running = false;
        batchJob.finishedAt = new Date().toISOString();
      }
    })();
  });

  // 1-Click Regenerate Visual Image for existing queue item (fresh style/angle!)
  app.post('/api/admin/content-studio/queue/:id/regenerate-image', adminAuth, async (req, res) => {
    try {
      const cfg = getStudioConfig();
      const apiKey = resolveStudioApiKey(cfg);
      if (cfg.visualEngine === 'gemini_ai' && !apiKey) {
        return res.status(400).json({ error: 'Gemini API Key কনফিগার করা নেই' });
      }
      const store = loadStudioStore();
      const item = store.items.find((x) => x.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Item not found' });

      const settings = getSettings() || {};
      const brand = resolveStoreBrand();
      const storeName = settings.storeName || brand.name || 'Store';
      const domain = brand.domain || '';
      const allProds = getCatalog()?.products || [];
      const prodIds = Array.isArray(item.productIds) && item.productIds.length > 0 ? item.productIds : (item.productId ? [item.productId] : []);
      const matchedProds = prodIds.map((id) => allProds.find((p) => String(p.id) === String(id))).filter(Boolean);
      const primaryProd = matchedProds[0] || { id: item.productId, name: item.productName, price: item.productPrice };

      const refImgs = [];
      if (item.type === 'video' && cfg.visualEngine !== 'gemini_ai') {
        const rawGallery = [...(Array.isArray(primaryProd.images) ? primaryProd.images : []), primaryProd.image].filter(Boolean);
        for (const u of [...new Set(rawGallery)].slice(0, 3)) {
          const loaded = await loadReferenceImageBase64(u, brand);
          if (loaded) refImgs.push(loaded);
        }
      } else {
        for (const mp of matchedProds.slice(0, 2)) {
          const rawImg = (Array.isArray(mp.images) && mp.images[0]) || mp.image || '';
          const loaded = await loadReferenceImageBase64(rawImg, brand);
          if (loaded) refImgs.push(loaded);
        }
      }

      const curIdx = STYLE_PRESETS.findIndex((s) => s.id === item.angleId);
      const requestedStyle = req.body?.stylePresetId ? STYLE_PRESETS.find((s) => s.id === req.body.stylePresetId) : null;
      const nextAngle = item.type === 'video'
        ? VIDEO_ANGLES[(VIDEO_ANGLES.findIndex((v) => v.id === item.angleId) + 1) % VIDEO_ANGLES.length]
        : (requestedStyle || STYLE_PRESETS[(curIdx + 1) % STYLE_PRESETS.length]);

      const asset = await generateVisualAsset({
        apiKey,
        cfg,
        storeName,
        storeDomain: domain,
        type: item.type === 'review_screenshot' ? 'poster' : item.type,
        fullProduct: primaryProd,
        comboProducts: matchedProds,
        comboOfferNote: item.comboOfferNote || '',
        angle: nextAngle,
        refImgs,
        stylePresetId: item.type === 'video' ? STYLE_PRESETS[(Math.max(0, curIdx) + 1) % STYLE_PRESETS.length].id : nextAngle.id,
      });

      item.mediaUrl = asset.mediaUrl;
      item.mediaType = asset.mediaType;
      item.modelUsed = asset.modelUsed;
      item.angleId = nextAngle.id;
      item.angleLabel = nextAngle.label;
      bumpTodayUsage(store, item.type === 'video' ? 'videos' : 'images');
      saveStudioStore(store);
      res.json({ ok: true, item });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Regenerate failed' });
    }
  });

  // 1-Click Rewrite Bengali Caption for existing queue item (~1.5s!)
  app.post('/api/admin/content-studio/queue/:id/rewrite-caption', adminAuth, async (req, res) => {
    try {
      const cfg = getStudioConfig();
      const apiKey = resolveStudioApiKey(cfg);
      const store = loadStudioStore();
      const item = store.items.find((x) => x.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Item not found' });

      const settings = getSettings() || {};
      const brand = resolveStoreBrand();
      const storeName = settings.storeName || brand.name || 'Store';
      const domain = brand.domain || 'metrroma.com';
      const delIn = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? 80);
      const delOut = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? 130);
      const allProds = getCatalog()?.products || [];
      const prodIds = Array.isArray(item.productIds) && item.productIds.length > 0 ? item.productIds : (item.productId ? [item.productId] : []);
      const matchedProds = prodIds.map((id) => allProds.find((p) => String(p.id) === String(id))).filter(Boolean);
      const primaryProd = matchedProds[0] || { id: item.productId, name: item.productName, price: item.productPrice };
      const randomAngle = STYLE_PRESETS[Math.floor(Math.random() * STYLE_PRESETS.length)];

      item.caption = await generateBengaliCaption({
        apiKey,
        storeName,
        domain,
        delIn,
        delOut,
        type: item.type,
        product: primaryProd,
        comboProducts: matchedProds,
        comboOfferNote: item.comboOfferNote || '',
        angle: randomAngle,
        toneStyle: String(req.body?.toneStyle || randomAngle.label),
      });
      saveStudioStore(store);
      res.json({ ok: true, item });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Caption rewrite failed' });
    }
  });

  // Live Post Engagement Sync from Meta Graph API (Likes, Comments, Shares)
  app.post('/api/admin/content-studio/queue/:id/sync-metrics', adminAuth, async (req, res) => {
    try {
      const store = loadStudioStore();
      const item = store.items.find((x) => x.id === req.params.id);
      if (!item || !item.fbPostId) return res.status(400).json({ error: 'Published Facebook Post ID পাওয়া যায়নি' });
      const ig = getIntegrations() || {};
      const token = String(ig?.omnichannel?.messenger?.pageAccessToken || '').trim();
      if (!token) return res.status(400).json({ error: 'Facebook Page Token সেট করা নেই' });

      const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(item.fbPostId)}?fields=reactions.summary(true),comments.summary(true),shares&access_token=${encodeURIComponent(token)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) return res.status(400).json({ error: j?.error?.message || `Meta HTTP ${r.status}` });

      item.metrics = {
        likes: Number(j?.reactions?.summary?.total_count || 0),
        comments: Number(j?.comments?.summary?.total_count || 0),
        shares: Number(j?.shares?.count || 0),
        syncedAt: new Date().toISOString(),
      };
      saveStudioStore(store);
      res.json({ ok: true, item });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Sync metrics failed' });
    }
  });

  // Upload Real WhatsApp / Messenger Review Screenshot -> AI writes Bengali caption & queues it!
  app.post('/api/admin/content-studio/upload-review-screenshot', adminAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const dataUrl = String(body.imageDataUrl || '').trim();
      const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
      if (!match) return res.status(400).json({ error: 'সঠিক ইমেজ ফাইল (PNG/JPG/WEBP) আপলোড করুন' });

      const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
      const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
      const buf = Buffer.from(match[2], 'base64');
      if (buf.length > 8_000_000) return res.status(400).json({ error: 'ইমেজ ফাইল সর্বোচ্চ 8MB হতে পারবে' });

      const saved = saveGeneratedMediaBuffer(buf, ext);
      const cfg = getStudioConfig();
      const apiKey = resolveStudioApiKey(cfg);
      const settings = getSettings() || {};
      const brand = resolveStoreBrand();
      const storeName = settings.storeName || brand.name || 'Store';
      const domain = brand.domain || 'metrroma.com';
      const delIn = Number(settings.deliveryInside ?? settings.deliveryInsideDhaka ?? 80);
      const delOut = Number(settings.deliveryOutside ?? settings.deliveryOutsideDhaka ?? 130);
      const prod = body.productId
        ? (getCatalog()?.products || []).find((p) => String(p.id) === String(body.productId)) || null
        : null;

      const caption = body.customCaption
        ? String(body.customCaption).trim()
        : await generateBengaliCaption({
            apiKey,
            storeName,
            domain,
            delIn,
            delOut,
            type: 'review_screenshot',
            product: prod,
            screenshotRef: { base64: match[2], mimeType },
          });

      const newItem = {
        id: `cs_${Date.now()}_${randomUUID().slice(0, 5)}`,
        type: 'review_screenshot',
        status: 'draft',
        productId: prod ? String(prod.id) : '',
        productIds: prod ? [String(prod.id)] : [],
        productName: prod ? prod.name : 'Customer Review Screenshot',
        productPrice: prod ? Number(prod.salePrice || prod.price || 0) : 0,
        reviewId: '',
        angleId: 'review_screenshot',
        angleLabel: 'Verified Review Screenshot',
        modelUsed: 'gemini-3.5-flash-lite',
        mediaType: 'image',
        mediaUrl: saved.relativeUrl,
        caption,
        scheduledFor: '',
        fbPostId: '',
        igMediaId: '',
        metrics: null,
        publishError: '',
        createdAt: new Date().toISOString(),
        publishedAt: null,
      };
      const store = loadStudioStore();
      store.items.unshift(newItem);
      saveStudioStore(store);

      let publishResult = null;
      if (body.publishNow) publishResult = await publishQueueItemToMeta(newItem.id);
      res.json({ ok: true, item: publishResult?.item || newItem, publishResult });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Screenshot upload failed' });
    }
  });

  app.post('/api/admin/content-studio/queue/:id/publish', adminAuth, async (req, res) => {
    try {
      const out = await publishQueueItemToMeta(String(req.params.id || ''));
      res.json({ ok: out.ok, item: out.item, errors: out.errors });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Publish failed' });
    }
  });

  app.get('/api/admin/content-studio/queue', adminAuth, (req, res) => {
    try {
      const all = loadStudioStore().items.filter(x => Boolean(x.archived) === (req.query.archived === '1'));
      const offset = Math.max(0, Math.floor(Number(req.query.offset) || 0));
      res.json({ ok: true, items: all.slice(offset, offset + 60), total: all.length });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });
  app.post('/api/admin/content-studio/queue/:id/archive', adminAuth, (req, res) => {
    try {
      const store = loadStudioStore(), item = store.items.find(x => x.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Item not found' });
      if (item.status === 'scheduled') throw new Error('আগে নির্ধারিত প্রকাশ বাতিল করুন।');
      item.archived = req.body?.archived !== false; saveStudioStore(store);
      res.json({ ok: true, item });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/admin/content-studio/queue/:id/schedule', adminAuth, (req, res) => {
    try {
      const store = loadStudioStore(), item = store.items.find(x => x.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Item not found' });
      if (item.archived || item.status === 'published' || item.status === 'partial') throw new Error('এই পোস্ট এখন schedule করা যাবে না।');
      const stamp = String(req.body?.scheduledFor || '').replace('T', ' ');
      if (!Number.isFinite(parseDhakaSchedule(stamp)) || parseDhakaSchedule(stamp) <= Date.now()) throw new Error('ঢাকার সময় অনুযায়ী ভবিষ্যতের সময় দিন।');
      validatePublishItem(item);
      item.scheduledFor = stamp; item.status = 'scheduled'; saveStudioStore(store);
      res.json({ ok: true, item });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.post('/api/admin/content-studio/queue/:id/unschedule', adminAuth, (req, res) => {
    try {
      const store = loadStudioStore(), item = store.items.find(x => x.id === req.params.id);
      if (!item || item.status !== 'scheduled') throw new Error('নির্ধারিত পোস্ট পাওয়া যায়নি।');
      item.status = 'draft'; saveStudioStore(store); res.json({ ok: true, item });
    } catch (e) { res.status(400).json({ error: e.message }); }
  });
  app.put('/api/admin/content-studio/queue/:id', adminAuth, (req, res) => {
    try {
      const store = loadStudioStore();
      const item = store.items.find((x) => x.id === req.params.id);
      if (!item) return res.status(404).json({ error: 'Item not found' });
      if (typeof req.body?.caption === 'string') item.caption = req.body.caption.slice(0, 2200);
      if (typeof req.body?.scheduledFor === 'string') item.scheduledFor = req.body.scheduledFor.slice(0, 40);
      saveStudioStore(store);
      res.json({ ok: true, item });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Update failed' });
    }
  });

  app.delete('/api/admin/content-studio/queue/:id', adminAuth, (req, res) => {
    try {
      const store = loadStudioStore();
      const idx = store.items.findIndex((x) => x.id === req.params.id);
      if (idx === -1) return res.status(404).json({ error: 'Item not found' });
      const [removed] = store.items.splice(idx, 1);
      saveStudioStore(store);
      if (removed?.status !== 'published' && String(removed?.mediaUrl || '').startsWith('/uploads/studio_')) {
        try {
          const fp = join(uploadsDir, removed.mediaUrl.replace(/^\/uploads\//, ''));
          if (existsSync(fp)) unlinkSync(fp);
        } catch (_) {}
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Delete failed' });
    }
  });

  return {
    getStudioConfig,
    computeProductDemandRanking,
    generateStudioItem,
    publishQueueItemToMeta,
  };
}
