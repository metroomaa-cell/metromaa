import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'fs';
import { dirname, join } from 'path';
import { randomUUID } from 'crypto';
import { GoogleGenAI } from '@google/genai';

const MARKETING_ANGLES = [
  {
    id: 'studio_luxury',
    label: 'Studio Luxury Showcase',
    visualDirective: 'Place the EXACT product bottle/package from the reference image on a clean luxury marble podium with soft sunlit bokeh, fresh water droplets, botanical accents, and warm golden rim lighting. Commercial beauty/e-commerce editorial photography, ultra-sharp product label preservation, 100% faithful to the original product.',
    captionDirective: 'Write a luxury trust-building Bengali Facebook/Instagram post highlighting authenticity, premium quality, and why customers love it.',
  },
  {
    id: 'problem_solution',
    label: 'Problem → Solution Hook',
    visualDirective: 'Create a bright, high-converting modern skincare/e-commerce ad poster featuring the EXACT product from the reference image in the foreground on a clean soft pastel aesthetic surface with glowing morning light, dewy freshness, and crisp studio shadows. Keep product shape and label 100% identical to reference.',
    captionDirective: 'Start with a relatable daily problem hook in Bengali, then present this product as the fast, effective solution with 3 bullet benefits.',
  },
  {
    id: 'benefit_spotlight',
    label: 'Ingredient & Benefit Spotlight',
    visualDirective: 'Create a market-friendly commercial studio shot of the EXACT product from the reference image surrounded by subtle visual cues of its core ingredients/texture (soft serum drops, clean botanical leaves, luminous studio backdrop). Keep product packaging 100% authentic and unaltered.',
    captionDirective: 'Focus on the top 3 real ingredients/benefits, how easy it is to use daily, and quick visible results in warm Bangladeshi Bengali.',
  },
  {
    id: 'offer_urgency',
    label: 'Offer & COD Urgency',
    visualDirective: 'Create an eye-catching, clean, modern e-commerce promotional hero photo featuring the EXACT product from the reference image with vibrant warm studio lighting, clean pedestal composition, and generous clean breathing space around the product. Keep the product 100% faithful to the reference image.',
    captionDirective: 'Emphasize limited stock, great value price, 100% Cash on Delivery across Bangladesh, and urge readers to comment "PP" or inbox now.',
  },
  {
    id: 'minimal_editorial',
    label: 'Minimalist Aesthetic',
    visualDirective: 'Create a sleek Korean-style minimalist editorial product shot of the EXACT product from the reference image on natural travertine stone with soft window shadow stripes and clean daylight. Keep the product 100% identical to the reference image.',
    captionDirective: 'Write a crisp, modern, friendly Bengali caption focusing on effortless daily routine and fast 24–48h delivery.',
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

function getDhakaNowParts() {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = {};
  for (const p of fmt.formatToParts(new Date())) {
    parts[p.type] = p.value;
  }
  const hh = parts.hour === '24' ? '00' : parts.hour;
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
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
  const firedSlotsToday = new Set(); // `${dateKey}|${hhmm}`

  function getQueuePath() {
    return join(getPersistentDataDirectory(), 'content_studio_queue.json');
  }

  function loadStudioStore() {
    try {
      const p = getQueuePath();
      if (existsSync(p)) {
        const parsed = JSON.parse(readFileSync(p, 'utf8'));
        if (parsed && Array.isArray(parsed.items)) return parsed;
      }
    } catch (_) {}
    return { items: [], dailyUsage: {} };
  }

  function saveStudioStore(store) {
    try {
      const p = getQueuePath();
      const dir = dirname(p);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const trimmed = {
        items: (Array.isArray(store.items) ? store.items : []).slice(0, 250),
        dailyUsage: store.dailyUsage && typeof store.dailyUsage === 'object' ? store.dailyUsage : {},
      };
      writeFileSync(p, JSON.stringify(trimmed, null, 2));
    } catch (e) {
      console.error('[ContentStudio] Save error:', e?.message);
    }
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
      separateGeminiApiKey: String(raw.separateGeminiApiKey || '').trim(),
      dailyQuotaCap: Math.max(1, Math.min(20, Number(raw.dailyQuotaCap ?? 8) || 8)),
      excludedProductIds: Array.isArray(raw.excludedProductIds) ? [...new Set(raw.excludedProductIds.map((x) => String(x).trim()).filter(Boolean))] : [],
      priorityVideoProductIds: Array.isArray(raw.priorityVideoProductIds) ? [...new Set(raw.priorityVideoProductIds.map((x) => String(x).trim()).filter(Boolean))] : [],
      publishFacebook: raw.publishFacebook !== false,
      publishInstagram: Boolean(raw.publishInstagram),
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
      ...(typeof patch.separateGeminiApiKey === 'string' ? { separateGeminiApiKey: patch.separateGeminiApiKey.trim() } : {}),
      ...(patch.dailyQuotaCap !== undefined ? { dailyQuotaCap: Math.max(1, Math.min(20, Number(patch.dailyQuotaCap) || 8)) } : {}),
      ...(Array.isArray(patch.excludedProductIds)
        ? { excludedProductIds: [...new Set(patch.excludedProductIds.map((x) => String(x).trim()).filter(Boolean))] }
        : {}),
      ...(Array.isArray(patch.priorityVideoProductIds)
        ? { priorityVideoProductIds: [...new Set(patch.priorityVideoProductIds.map((x) => String(x).trim()).filter(Boolean))] }
        : {}),
      ...(typeof patch.publishFacebook === 'boolean' ? { publishFacebook: patch.publishFacebook } : {}),
      ...(typeof patch.publishInstagram === 'boolean' ? { publishInstagram: patch.publishInstagram } : {}),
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
    // Keep last 30 days only
    const keys = Object.keys(store.dailyUsage).sort().slice(-30);
    const trimmed = {};
    for (const k of keys) trimmed[k] = store.dailyUsage[k];
    store.dailyUsage = trimmed;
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

    // Count recent omnichannel inquiries per product (from omnichannel_inbox.json if present)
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
      const pid = String(it.productId || '');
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

  async function loadReferenceImageBase64(rawUrl, brand) {
    const s = String(rawUrl || '').trim();
    if (!s) return null;
    // Try local uploads file first (instant 0ms!)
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
    // Remote URL fetch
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

  async function generateBengaliCaption({ apiKey, storeName, domain, delIn, delOut, type, product, angle, reviewObj, screenshotRef }) {
    const price = Number(product?.salePrice || product?.price || 0);
    const kb = product && typeof getCachedProductKnowledge === 'function' ? getCachedProductKnowledge(product) : null;
    const kbSummary = kb ? [kb.benefits || kb.summaryBn, kb.howToUse, kb.suitableFor].filter(Boolean).join(' | ').slice(0, 320) : '';
    const prodLink = product ? `https://${domain}/product/${product.slug || product.id}` : `https://${domain}`;

    let prompt = '';
    if (type === 'review_card' || type === 'review_screenshot') {
      prompt = `You are a top Bangladeshi Facebook & Instagram e-commerce copywriter for "${storeName}".
Write a high-converting, warm, authentic Bangladeshi Bengali Social Proof Review post caption!
${product ? `Product: ${product.name} | Price: ৳${price} | Link: ${prodLink}` : ''}
${reviewObj ? `Verified 5-Star Customer Review by "${reviewObj.name || 'কাস্টমার'}": "${reviewObj.comment || reviewObj.text || ''}"` : 'Inspect the attached real customer review screenshot and highlight the customer happiness!'}
${kbSummary ? `Real Product Info: ${kbSummary}` : ''}
Delivery: Inside Dhaka ৳${delIn}, Outside Dhaka ৳${delOut} (100% Cash on Delivery).

FORMAT STRICTLY:
- Line 1: Attention-grabbing emotional Bengali hook with 1 emoji
- Short authentic praise quoting why customers love & trust ${storeName}
- 2-3 quick bullet benefits (using ✅)
- Clear Order CTA: "অর্ডার করতে কমেন্টে 'PP' লিখুন অথবা ইনবক্স করুন! 📩" + Cash on Delivery trust line
- 4-6 relevant Bengali/English hashtags
Keep it concise (max 110 words), natural, zero robotic clichés, gender-neutral (never say ভাই/আপু). Return ONLY the caption text.`;
    } else if (type === 'video') {
      prompt = `You are a top Bangladeshi social media Reel/Video copywriter for "${storeName}".
Write a viral, punchy Bangladeshi Bengali Facebook/Instagram Reel caption for this high-demand product!
Product: ${product?.name} | Price: ৳${price} | Link: ${prodLink}
Video Angle: ${angle?.label || 'Cinematic Studio Reveal'}
${kbSummary ? `Verified Benefits: ${kbSummary}` : ''}
Delivery: Inside Dhaka ৳${delIn}, Outside Dhaka ৳${delOut} (100% Cash on Delivery).

FORMAT STRICTLY:
- Line 1: Scroll-stopping curiosity hook (1 short line)
- 3 punchy bullet benefits (✨)
- Offer/Delivery trust line (৳${price}, 100% COD)
- Strong CTA: "নিতে চাইলে কমেন্টে 'PP' লিখুন অথবা সরাসরি ইনবক্স করুন! 🛍️"
- 5 relevant hashtags (#skincare #bangladesh #${storeName.toLowerCase().replace(/[^a-z0-9]/g, '')} etc.)
Max 95 words, natural Bengali, gender-neutral. Return ONLY the caption text.`;
    } else {
      prompt = `You are a top Bangladeshi e-commerce copywriter for "${storeName}".
Write a market-friendly, 100% professional, high-converting Bangladeshi Bengali Facebook & Instagram post caption!
Product: ${product?.name} | Price: ৳${price} | Link: ${prodLink}
Marketing Angle: ${angle?.label} — ${angle?.captionDirective || ''}
${kbSummary ? `Verified Product Benefits: ${kbSummary}` : ''}
Delivery: Inside Dhaka ৳${delIn}, Outside Dhaka ৳${delOut} (100% Cash on Delivery across Bangladesh).

FORMAT STRICTLY:
- Line 1: Strong scroll-stopping Bengali hook
- 3 crisp bullet points of real benefits (✨ or ✅)
- Price & 100% Cash on Delivery trust line
- Strong CTA: "অর্ডার করতে কমেন্টে 'PP' লিখুন অথবা ইনবক্স করুন! 💌"
- 5 relevant hashtags
Max 110 words, warm natural Bengali, gender-neutral (never assume ভাই/আপু). Return ONLY the caption text.`;
    }

    if (apiKey) {
      try {
        const ai = new GoogleGenAI({ apiKey });
        const input = screenshotRef
          ? [{ type: 'image', data: screenshotRef.base64, mime_type: screenshotRef.mimeType }, { type: 'text', text: prompt }]
          : prompt;
        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input,
        });
        const txt = String(interaction?.output_text || '').trim();
        if (txt) return txt;
      } catch (err) {
        console.warn('[ContentStudio Caption Fallback]:', err?.message || err);
      }
    }

    // Clean Bengali fallback caption if text API hiccups
    const prodLabel = product ? `${product.name} (৳${price})` : storeName;
    return `✨ ${prodLabel} — ১০০% অরিজিনাল কোয়ালিটি এখন ${storeName}-এ!\n\n✅ প্রিমিয়াম অথেনটিক প্রোডাক্ট\n✅ সারাদেশে ১০০% ক্যাশ অন ডেলিভারি\n✅ ঢাকার ভেতরে ৳${delIn} ও ঢাকার বাইরে ৳${delOut}\n\n📩 অর্ডার করতে কমেন্টে 'PP' লিখুন অথবা সরাসরি ইনবক্স করুন!\n🔗 ${prodLink}`;
  }

  async function generateStudioItem({ type = 'poster', productId = '', reviewId = '', angleIndex = null, scheduledFor = '', forceNow = false }) {
    const cfg = getStudioConfig();
    const apiKey = resolveStudioApiKey(cfg);
    if (!apiKey) throw new Error('Gemini API Key কনফিগার করা নেই! Settings অথবা Content Studio-তে API Key দিন।');

    const store = loadStudioStore();
    const todayU = getTodayUsage(store);
    if (!forceNow && todayU.totalGenerated >= cfg.dailyQuotaCap) {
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
    let chosenReview = null;

    if (type === 'review_card') {
      const allRevs = flattenStoreReviews().filter((r) => Number(r.rating || 5) >= 4 && String(r.comment || r.text || '').trim().length >= 8);
      const alreadyRevIds = new Set(store.items.filter((i) => i.reviewId).map((i) => String(i.reviewId)));
      chosenReview = reviewId
        ? allRevs.find((r) => String(r.id) === String(reviewId))
        : (allRevs.find((r) => !alreadyRevIds.has(String(r.id))) || allRevs[0] || null);
      if (!chosenRanked && chosenReview?.productId) {
        chosenRanked = eligible.find((p) => String(p.id) === String(chosenReview.productId)) || eligible[0];
      }
      if (!chosenRanked) chosenRanked = eligible[0];
    } else if (type === 'video') {
      // Pick HIGHEST-DEMAND product not given a video recently (supports smart re-video with fresh angle!)
      if (!chosenRanked) {
        chosenRanked = eligible.find((p) => p.videosLast7d === 0) || eligible[0];
      }
    } else {
      // Poster: Pick least-recently-posted eligible product (if small catalog, allows up to repeatSmallCatalogCount× with fresh angle!)
      if (!chosenRanked) {
        const sortedByFreshness = [...eligible].sort((a, b) => {
          if (a.postsLast7d !== b.postsLast7d) return a.postsLast7d - b.postsLast7d;
          return b.demandScore - a.demandScore;
        });
        chosenRanked = sortedByFreshness[0];
      }
    }

    const fullProduct = pickProductObj(chosenRanked.id) || chosenRanked;
    const refImg = await loadReferenceImageBase64(chosenRanked.image, brand);

    const priorCount = chosenRanked.totalPosts || 0;
    const angle = type === 'video'
      ? VIDEO_ANGLES[(angleIndex !== null ? angleIndex : priorCount) % VIDEO_ANGLES.length]
      : MARKETING_ANGLES[(angleIndex !== null ? angleIndex : priorCount) % MARKETING_ANGLES.length];

    const ai = new GoogleGenAI({ apiKey });
    let mediaUrl = '';
    let mediaType = 'image';
    let modelUsed = '';

    try {
      if (type === 'video') {
        modelUsed = cfg.videoModel || 'gemini-omni-1.2-flash';
        const vPrompt = `${angle.prompt} Feature product "${fullProduct.name}" cleanly in a vertical 9:16 or square social commercial frame.`;
        const vInput = refImg
          ? [{ type: 'image', data: refImg.base64, mime_type: refImg.mimeType }, { type: 'text', text: vPrompt }]
          : vPrompt;
        const interaction = await ai.interactions.create({
          model: modelUsed,
          input: vInput,
        });
        const videoB64 = interaction?.output_video?.data;
        if (!videoB64) throw new Error('Video model returned empty output_video');
        const saved = saveGeneratedMediaBuffer(Buffer.from(videoB64, 'base64'), 'mp4');
        mediaUrl = saved.relativeUrl;
        mediaType = 'video';
      } else if (type === 'review_card') {
        modelUsed = cfg.imageModel || 'gemini-3.1-flash-lite-image';
        const revSnippet = String(chosenReview?.comment || chosenReview?.text || '100% Original & Amazing Quality!').slice(0, 120);
        const rPrompt = `Design a clean, ultra-professional, luxury e-commerce Customer Testimonial & Social Proof poster for "${storeName}". Place the EXACT product from the reference image prominently on the right/center on a sleek warm cream & gold studio background. Add 5 glowing golden stars (★★★★★) and a clean minimalist luxury aesthetic card layout. Do NOT distort the product packaging or bottle label; keep it 100% authentic and sharp. Avoid garbled tiny text; focus on clean high-trust commercial visual appeal representing a 5-star customer review ("${revSnippet}").`;
        const iInput = refImg
          ? [{ type: 'image', data: refImg.base64, mime_type: refImg.mimeType }, { type: 'text', text: rPrompt }]
          : rPrompt;
        const interaction = await ai.interactions.create({
          model: modelUsed,
          input: iInput,
          response_format: { type: 'image', aspect_ratio: cfg.aspectRatio || '4:5', image_size: '1K' },
        });
        const imgB64 = interaction?.output_image?.data;
        if (!imgB64) throw new Error('Image model returned empty output_image');
        const mime = String(interaction?.output_image?.mime_type || 'image/png');
        const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
        const saved = saveGeneratedMediaBuffer(Buffer.from(imgB64, 'base64'), ext);
        mediaUrl = saved.relativeUrl;
        mediaType = 'image';
      } else {
        modelUsed = cfg.imageModel || 'gemini-3.1-flash-lite-image';
        const pPrompt = `${angle.visualDirective} Product name: "${fullProduct.name}" for brand "${storeName}". Make it 100% market-friendly, crisp, clean commercial e-commerce photography ready for Facebook & Instagram ads. Do NOT add garbled random text; let the real product packaging shine cleanly!`;
        const iInput = refImg
          ? [{ type: 'image', data: refImg.base64, mime_type: refImg.mimeType }, { type: 'text', text: pPrompt }]
          : pPrompt;
        const interaction = await ai.interactions.create({
          model: modelUsed,
          input: iInput,
          response_format: { type: 'image', aspect_ratio: cfg.aspectRatio || '4:5', image_size: '1K' },
        });
        const imgB64 = interaction?.output_image?.data;
        if (!imgB64) throw new Error('Image model returned empty output_image');
        const mime = String(interaction?.output_image?.mime_type || 'image/png');
        const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
        const saved = saveGeneratedMediaBuffer(Buffer.from(imgB64, 'base64'), ext);
        mediaUrl = saved.relativeUrl;
        mediaType = 'image';
      }
    } catch (genErr) {
      const msg = String(genErr?.message || genErr);
      if (/429|quota|RESOURCE_EXHAUSTED|rate.?limit/i.test(msg)) {
        saveStudioConfigPatch({ enabled: false });
        const igNow = getIntegrations() || {};
        saveIntegrations({
          ...igNow,
          contentStudio: { ...(igNow.contentStudio || {}), enabled: false, lastQuotaError: msg.slice(0, 220), lastQuotaErrorAt: new Date().toISOString() },
        });
        try {
          addStaffNotification({
            type: 'system_alert',
            toUsername: 'all',
            fromUsername: 'content-studio',
            fromName: 'AI Content Studio',
            message: `⚠️ Gemini API কোটা লিমিটের কারণে Content Studio অটো-পজ হয়েছে (Auto-Reply নিরাপদ আছে)। Error: ${msg.slice(0, 120)}`,
          });
        } catch (_) {}
      }
      throw genErr;
    }

    const caption = await generateBengaliCaption({
      apiKey,
      storeName,
      domain,
      delIn,
      delOut,
      type,
      product: fullProduct,
      angle,
      reviewObj: chosenReview,
    });

    const newItem = {
      id: `cs_${Date.now()}_${randomUUID().slice(0, 5)}`,
      type, // 'poster' | 'video' | 'review_card' | 'review_screenshot'
      status: 'draft', // 'draft' | 'published' | 'failed'
      productId: String(fullProduct.id),
      productName: fullProduct.name,
      productPrice: Number(fullProduct.salePrice || fullProduct.price || 0),
      reviewId: chosenReview?.id ? String(chosenReview.id) : '',
      angleId: angle.id,
      angleLabel: angle.label,
      modelUsed,
      mediaType,
      mediaUrl,
      caption,
      scheduledFor: scheduledFor || '',
      fbPostId: '',
      igMediaId: '',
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

  function autoPinPostToCommentAi(postId, product) {
    if (!postId || !product?.id) return;
    try {
      const ig = getIntegrations() || {};
      const curOmni = ig.omnichannel || {};
      const curCmt = curOmni.commentAutomation || {};
      const existingPins = Array.isArray(curCmt.postProductPins) ? curCmt.postProductPins : [];
      const filtered = existingPins.filter((p) => String(p.postId) !== String(postId));
      const nextPins = [
        {
          postId: String(postId),
          label: String(product.name || '').slice(0, 60),
          productIds: [String(product.id)],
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

  async function publishQueueItemToMeta(itemId) {
    const cfg = getStudioConfig();
    const ig = getIntegrations() || {};
    const fbCfg = ig?.omnichannel?.messenger || {};
    const igCfg = ig?.omnichannel?.instagram || {};
    const pageToken = String(fbCfg.pageAccessToken || '').trim();
    const pageId = String(fbCfg.pageId || '').trim();
    const igToken = String(igCfg.accessToken || pageToken).trim();
    const igAccountId = String(igCfg.igAccountId || '').trim();

    const store = loadStudioStore();
    const item = store.items.find((x) => x.id === itemId);
    if (!item) throw new Error('Queue item পাওয়া যায়নি');

    const brand = resolveStoreBrand();
    const domain = brand.domain || 'metrroma.com';
    const publicMediaUrl = /^https?:\/\//i.test(item.mediaUrl)
      ? item.mediaUrl
      : `https://${domain}${item.mediaUrl}`;

    let fbPostId = '';
    let igMediaId = '';
    const errors = [];

    // 1. Publish to Facebook Page
    if (cfg.publishFacebook) {
      if (!pageToken || !pageId) {
        errors.push('Facebook Page ID বা Access Token সেট করা নেই (Omnichannel Settings থেকে কানেক্ট করুন)');
      } else {
        try {
          if (item.mediaType === 'video') {
            const r = await fetch(`https://graph-video.facebook.com/v21.0/${encodeURIComponent(pageId)}/videos?access_token=${encodeURIComponent(pageToken)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                file_url: publicMediaUrl,
                description: item.caption || '',
                published: true,
              }),
            });
            const j = await r.json().catch(() => ({}));
            if (r.ok && j.id) {
              fbPostId = `${pageId}_${j.id}`;
            } else {
              errors.push(`FB Video: ${j?.error?.message || `HTTP ${r.status}`}`);
            }
          } else {
            const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/photos?access_token=${encodeURIComponent(pageToken)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                url: publicMediaUrl,
                caption: item.caption || '',
                published: true,
              }),
            });
            const j = await r.json().catch(() => ({}));
            if (r.ok && (j.post_id || j.id)) {
              fbPostId = String(j.post_id || `${pageId}_${j.id}`);
            } else {
              errors.push(`FB Photo: ${j?.error?.message || `HTTP ${r.status}`}`);
            }
          }
        } catch (fbErr) {
          errors.push(`FB Network: ${fbErr?.message || fbErr}`);
        }
      }
    }

    // 2. Optional Publish to Instagram Business Account
    if (cfg.publishInstagram && igAccountId && igToken) {
      try {
        const createBody = item.mediaType === 'video'
          ? { media_type: 'REELS', video_url: publicMediaUrl, caption: item.caption || '' }
          : { image_url: publicMediaUrl, caption: item.caption || '' };
        const r1 = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(igAccountId)}/media?access_token=${encodeURIComponent(igToken)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(createBody),
        });
        const j1 = await r1.json().catch(() => ({}));
        if (r1.ok && j1.id) {
          if (item.mediaType === 'video') {
            await new Promise((r) => setTimeout(r, 8000));
          }
          const r2 = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(igAccountId)}/media_publish?access_token=${encodeURIComponent(igToken)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ creation_id: j1.id }),
          });
          const j2 = await r2.json().catch(() => ({}));
          if (r2.ok && j2.id) igMediaId = String(j2.id);
          else errors.push(`IG Publish: ${j2?.error?.message || `HTTP ${r2.status}`}`);
        } else {
          errors.push(`IG Container: ${j1?.error?.message || `HTTP ${r1.status}`}`);
        }
      } catch (igErr) {
        errors.push(`IG Network: ${igErr?.message || igErr}`);
      }
    }

    const ok = Boolean(fbPostId || igMediaId);
    item.fbPostId = fbPostId || item.fbPostId;
    item.igMediaId = igMediaId || item.igMediaId;
    item.status = ok ? 'published' : 'failed';
    item.publishError = ok ? '' : errors.join(' | ');
    if (ok) {
      item.publishedAt = new Date().toISOString();
      bumpTodayUsage(store, 'published');
      // Auto-Pin newly published Post ID -> Product ID in Comment AI so every "PP" comment converts instantly!
      if (cfg.autoPinCommentProduct && item.productId) {
        if (fbPostId) autoPinPostToCommentAi(fbPostId, { id: item.productId, name: item.productName });
        if (igMediaId) autoPinPostToCommentAi(igMediaId, { id: item.productId, name: item.productName });
      }
      try {
        addStaffNotification({
          type: 'content_published',
          toUsername: 'all',
          fromUsername: 'content-studio',
          fromName: 'AI Content Studio',
          message: `🚀 [${item.type.toUpperCase()}] "${item.productName}" সফলভাবে পেজে পাবলিশ হয়েছে!`,
        });
      } catch (_) {}
    }
    saveStudioStore(store);
    return { ok, item, errors };
  }

  // Background Dhaka-Time Smart Auto-Scheduler (runs every 60 seconds!)
  async function runAutoSchedulerTick() {
    if (schedulerBusy) return;
    const cfg = getStudioConfig();
    if (!cfg.enabled) return;

    const { dateKey, hhmm } = getDhakaNowParts();
    const activeSlots = (cfg.scheduleTimesDhaka || DEFAULT_SCHEDULE_TIMES).slice(0, cfg.dailyPostsTarget);
    const slotIndex = activeSlots.indexOf(hhmm);
    if (slotIndex === -1) return;

    const slotKey = `${dateKey}|${hhmm}`;
    if (firedSlotsToday.has(slotKey)) return;
    firedSlotsToday.add(slotKey);
    if (firedSlotsToday.size > 40) firedSlotsToday.clear();

    schedulerBusy = true;
    try {
      const store = loadStudioStore();
      const todayU = getTodayUsage(store);
      if (todayU.totalGenerated >= cfg.dailyQuotaCap) return;

      // Decide content mix for this slot:
      // 1. Check if there is a queued admin review_screenshot draft waiting to publish!
      const waitingScreenshot = store.items.find((x) => x.status === 'draft' && x.type === 'review_screenshot');
      if (waitingScreenshot && cfg.publishMode === 'autopilot') {
        await publishQueueItemToMeta(waitingScreenshot.id);
        return;
      }

      // 2. Decide whether this slot should be Video, Review Card, or Product Poster!
      let slotType = 'poster';
      if (todayU.videos < cfg.dailyVideoTarget && slotIndex === Math.min(1, activeSlots.length - 1)) {
        slotType = 'video';
      } else if (todayU.reviews < cfg.dailyReviewTarget && slotIndex === Math.min(2, activeSlots.length - 1)) {
        slotType = 'review_card';
      }

      const item = await generateStudioItem({ type: slotType, scheduledFor: `${dateKey} ${hhmm}` });
      if (cfg.publishMode === 'autopilot' && item?.id) {
        await publishQueueItemToMeta(item.id);
      }
    } catch (err) {
      console.error('[ContentStudio Scheduler Error]:', err?.message || err);
    } finally {
      schedulerBusy = false;
    }
  }

  const schedulerTimer = setInterval(() => {
    runAutoSchedulerTick().catch(() => {});
  }, 60 * 1000);
  if (typeof schedulerTimer.unref === 'function') schedulerTimer.unref();

  // =========================================================================
  // ADMIN REST APIs FOR AI CONTENT STUDIO
  // =========================================================================
  app.get('/api/admin/content-studio/overview', adminAuth, (_req, res) => {
    try {
      const config = getStudioConfig();
      const store = loadStudioStore();
      const todayUsage = getTodayUsage(store);
      const products = computeProductDemandRanking();
      const ig = getIntegrations() || {};
      const fbConnected = Boolean(ig?.omnichannel?.messenger?.pageAccessToken && ig?.omnichannel?.messenger?.pageId);
      const igConnected = Boolean(ig?.omnichannel?.instagram?.igAccountId && (ig?.omnichannel?.instagram?.accessToken || ig?.omnichannel?.messenger?.pageAccessToken));
      const reviewsCount = flattenStoreReviews().filter((r) => Number(r.rating || 5) >= 4).length;
      const { dateKey, hhmm } = getDhakaNowParts();
      res.json({
        ok: true,
        config: { ...config, separateGeminiApiKey: config.separateGeminiApiKey ? '••••••' : '', hasSeparateKey: Boolean(config.separateGeminiApiKey) },
        todayUsage,
        dhakaNow: `${dateKey} ${hhmm}`,
        fbConnected,
        igConnected,
        reviewsCount,
        products,
        queue: store.items.slice(0, 60),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load Content Studio overview' });
    }
  });

  app.put('/api/admin/content-studio/config', adminAuth, (req, res) => {
    try {
      const body = { ...(req.body || {}) };
      if (body.separateGeminiApiKey === '••••••') delete body.separateGeminiApiKey;
      const next = saveStudioConfigPatch(body);
      res.json({ ok: true, config: { ...next, separateGeminiApiKey: next.separateGeminiApiKey ? '••••••' : '', hasSeparateKey: Boolean(next.separateGeminiApiKey) } });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to save Content Studio config' });
    }
  });

  app.post('/api/admin/content-studio/generate', adminAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const type = ['poster', 'video', 'review_card'].includes(body.type) ? body.type : 'poster';
      const item = await generateStudioItem({
        type,
        productId: String(body.productId || '').trim(),
        reviewId: String(body.reviewId || '').trim(),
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

  // Upload Real WhatsApp / Messenger Customer Review Screenshot -> AI writes Bengali caption & queues it!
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
        publishError: '',
        createdAt: new Date().toISOString(),
        publishedAt: null,
      };
      const store = loadStudioStore();
      store.items.unshift(newItem);
      saveStudioStore(store);

      let publishResult = null;
      if (body.publishNow) {
        publishResult = await publishQueueItemToMeta(newItem.id);
      }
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
      // Clean up local generated media file if not published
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
