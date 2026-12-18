// Shared HTML & Builder Landing Page Product Knowledge Extractor
// Lets Saika AI (Messenger, Instagram, TikTok, Telegram, WhatsApp, Website Live Chat & Comment AI)
// deeply understand 100% of custom HTML landing pages (`mode: 'html'`, `customHtml`) AND builder landings:
// real Bengali/English titles, offers, combo discounts, benefits, usage, ingredients, variants, prices & images!

const extractCache = new Map(); // cacheKey -> extracted product object

const BN_DIGITS = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
function bnToAsciiDigits(str) {
  return String(str || '').replace(/[০-৯]/g, (d) => BN_DIGITS[d] || d);
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&mdash;|&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = parseInt(n, 10);
      return Number.isFinite(code) && code > 31 && code < 65535 ? String.fromCharCode(code) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const code = parseInt(h, 16);
      return Number.isFinite(code) && code > 31 && code < 65535 ? String.fromCharCode(code) : ' ';
    });
}

function stripCustomHtmlToReadableText(html = '') {
  const raw = String(html || '');
  if (!raw) return '';
  return decodeHtmlEntities(
    raw
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, ' ')
      .replace(/<(?:option|select|textarea|button|input)[^>]*>[\s\S]*?<\/(?:option|select|textarea|button)>/gi, ' ')
      .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, ' · ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/(?:\s*·\s*){2,}/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractHtmlHeadline(html = '') {
  const raw = String(html || '');
  if (!raw) return '';
  const h1Match = raw.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pick = (m) => (m ? stripCustomHtmlToReadableText(m[1]).replace(/\s*·\s*/g, ' ').trim() : '');
  const h1 = pick(h1Match);
  const t = pick(titleMatch).replace(/\s*[|—–-]\s*[^|—–-]+$/, '').trim();
  const best = (h1 && h1.length >= 3 && h1.length <= 90) ? h1 : (t && t.length >= 3 && t.length <= 90 ? t : '');
  return best;
}

function extractHtmlImages(html = '') {
  const raw = String(html || '');
  if (!raw) return [];
  const out = [];
  const imgRe = /<img\b[^>]+(?:src|data-src)=["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = imgRe.exec(raw)) !== null) {
    const url = String(m[1] || '').trim();
    if (!url || url.startsWith('data:') || url.startsWith('blob:')) continue;
    if (!/^https?:\/\//i.test(url) && !url.startsWith('/')) continue;
    if (/(?:pixel|facebook\.com\/tr|analytics|favicon|logo-small|spacer|1x1|\.svg(?:\?|$))/i.test(url)) continue;
    out.push(url);
    if (out.length >= 16) break;
  }
  return out;
}

function extractPriceFromText(text = '') {
  const ascii = bnToAsciiDigits(text);
  // Look for explicit offer price first ("অফার মূল্য ৳990", "মাত্র ৳690", "৳ 990")
  const offerM = ascii.match(/(?:অফার\s*মূল্য|মাত্র|offer\s*price|price)[^\d৳]{0,16}৳?\s*([1-9]\d{2,4})/i);
  if (offerM) {
    const v = parseInt(offerM[1], 10);
    if (v >= 50 && v <= 50000) return v;
  }
  const takaM = ascii.match(/৳\s*([1-9]\d{2,4})/);
  if (takaM) {
    const v = parseInt(takaM[1], 10);
    if (v >= 50 && v <= 50000) return v;
  }
  return 0;
}

/**
 * Convert a single landing page (Custom HTML OR Builder) into a unified, AI-rich Product Object.
 */
export function extractLandingAsProduct(landing) {
  if (!landing || typeof landing !== 'object') return null;
  const slug = String(landing.slug || landing.id || '').trim();
  if (!slug) return null;

  const customHtml = String(landing.customHtml || '');
  const cacheKey = `${slug}|${landing.mode || ''}|${customHtml.length}|${landing.updatedAt || ''}|${landing.title || ''}|${landing.offerPrice ?? landing.price ?? ''}|${(landing.packages || []).length}|${(landing.variants || []).length}`;
  if (extractCache.has(cacheKey)) {
    return extractCache.get(cacheKey);
  }

  const isHtmlLanding = Boolean(landing.mode === 'html' || customHtml.length > 80);
  const htmlReadable = customHtml ? stripCustomHtmlToReadableText(customHtml) : '';
  const htmlHeadline = customHtml ? extractHtmlHeadline(customHtml) : '';
  const htmlImgs = customHtml ? extractHtmlImages(customHtml) : [];

  const pkgs = Array.isArray(landing.packages) ? landing.packages.filter(Boolean) : [];
  const variants = Array.isArray(landing.variants) ? landing.variants.filter(Boolean) : [];

  // Resolve variations from packages[] OR variants[]
  const variations = [];
  for (const pk of pkgs) {
    const vPrice = Number(pk.salePrice ?? pk.price ?? 0);
    const vName = String(pk.title || pk.name || pk.sku || '').trim();
    if (vName || vPrice > 0) {
      variations.push({
        name: vName || 'Standard Package',
        price: vPrice,
        salePrice: vPrice,
        image: String(pk.image || '').trim(),
      });
    }
  }
  if (variations.length === 0 && variants.length > 0) {
    for (const vr of variants) {
      const vPrice = Number(vr.salePrice ?? vr.price ?? landing.offerPrice ?? landing.price ?? 0);
      const vName = String(vr.name || vr.title || vr.color || vr.label || '').trim();
      if (vName || vPrice > 0) {
        variations.push({
          name: vName || 'Standard',
          price: vPrice,
          salePrice: vPrice,
          image: String(vr.image || '').trim(),
        });
      }
    }
  }

  // Resolve primary price (packages -> variants -> offerPrice/price -> HTML extracted price)
  const firstVarPrice = variations.find((v) => Number(v.salePrice || v.price || 0) > 0);
  const directPrice = Number(landing.offerPrice ?? landing.price ?? 0);
  const htmlExtractedPrice = (!firstVarPrice && !directPrice && htmlReadable) ? extractPriceFromText(htmlReadable) : 0;
  const resolvedPrice = Number(firstVarPrice?.salePrice ?? firstVarPrice?.price ?? (directPrice > 0 ? directPrice : htmlExtractedPrice));

  // Collect & prioritize images (for mode='html' use HTML <img> + variant/package images ONLY so stale cloned builder heroImage never leaks!)
  const rawImgs = (isHtmlLanding && htmlImgs.length > 0
    ? [...htmlImgs, ...variants.map((vr) => vr?.image), ...pkgs.map((pk) => pk?.image)]
    : [landing.heroImage, ...pkgs.map((pk) => pk?.image), ...variants.map((vr) => vr?.image), landing.usageImage, ...htmlImgs]
  )
    .map((x) => String(x || '').trim())
    .filter(Boolean);
  const uniqueImgs = [...new Set(rawImgs)]
    .sort((a, b) => (/\.webp(?:\?|$)/i.test(a) ? 1 : 0) - (/\.webp(?:\?|$)/i.test(b) ? 1 : 0))
    .slice(0, 10);

  // Build concise, clean Display Name (avoid long ad slogans; prefer clean product title!)
  const rawTitle = String(landing.title || landing.productTitle || slug).trim();
  let cleanHeadline = htmlHeadline;
  if (cleanHeadline) {
    // Trim long Bangla marketing slogans after first clean phrase (e.g. "Saffron Love Forever দাম্পত্য..." -> "Saffron Love Forever")
    const engBrandMatch = cleanHeadline.match(/^([A-Za-z0-9][A-Za-z0-9\s&+'-]{3,40}?)(?=\s+[\u0980-\u09FF])/);
    if (engBrandMatch && engBrandMatch[1].trim().length >= 5) {
      cleanHeadline = engBrandMatch[1].trim();
    } else if (cleanHeadline.length > 48) {
      cleanHeadline = cleanHeadline.split(/[|।–—\-]/)[0].trim().slice(0, 48);
    }
  }
  let displayName = rawTitle;
  if (cleanHeadline && cleanHeadline.length >= 4 && !rawTitle.toLowerCase().includes(cleanHeadline.toLowerCase().slice(0, 8))) {
    // If rawTitle looks like a short typo of cleanHeadline (e.g. "Saffran" vs "Saffron Love Forever"), prefer cleanHeadline!
    if (rawTitle.length <= 16 && /^[A-Za-z0-9\s-]+$/.test(rawTitle) && /^[A-Za-z0-9\s-]+$/.test(cleanHeadline)) {
      displayName = cleanHeadline;
    } else {
      displayName = `${rawTitle} (${cleanHeadline})`.slice(0, 72);
    }
  }

  // Build rich human-readable knowledge digest!
  // CRITICAL: For `mode === 'html'` pages, use ONLY `customHtml` text (IGNORE stale cloned builder fields like subtitle/benefits/offerPriceText!)
  const knowledgeParts = [];
  if (isHtmlLanding && htmlReadable.length > 50) {
    knowledgeParts.push(htmlReadable.slice(0, 1950));
  } else {
    if (landing.headline) knowledgeParts.push(String(landing.headline).trim());
    if (landing.subtitle) knowledgeParts.push(String(landing.subtitle).trim());
    if (landing.productTagline) knowledgeParts.push(String(landing.productTagline).trim());
    if (landing.offerPriceText) knowledgeParts.push(`অফার: ${String(landing.offerPriceText).trim()}`);
    if (landing.freeDelivery || /ফ্রি\s*(?:হোম\s*)?ডেলিভারি|free\s*delivery/i.test(`${landing.freeDeliveryText || ''} ${landing.deliveryBannerText || ''}`)) {
      knowledgeParts.push('ডেলিভারি: ফ্রি হোম ডেলিভারি সুবিধা');
    }
    if (Array.isArray(landing.benefits) && landing.benefits.length > 0) {
      const bList = landing.benefits.map((b) => (typeof b === 'string' ? b : (b?.title || b?.text || ''))).filter(Boolean).slice(0, 8);
      if (bList.length) knowledgeParts.push(`উপকারিতা: ${bList.join('; ')}`);
    }
    if (Array.isArray(landing.usageSteps) && landing.usageSteps.length > 0) {
      const uList = landing.usageSteps.map((u) => (typeof u === 'string' ? u : (u?.title || u?.text || ''))).filter(Boolean).slice(0, 6);
      if (uList.length) knowledgeParts.push(`ব্যবহারবিধি: ${uList.join('; ')}`);
    }
    if (landing.guaranteeText) knowledgeParts.push(`গ্যারান্টি: ${String(landing.guaranteeText).trim()}`);
    if (htmlReadable) knowledgeParts.push(htmlReadable.slice(0, 1600));
  }
  const htmlKnowledge = knowledgeParts.filter(Boolean).join(' | ').slice(0, 2000);

  // Build search keywords string (handles Bengali/English aliases like saffron/saffran/জাফরান/স্কার্ফ/টুপি!)
  const aliasesStr = Array.isArray(landing.aliases) ? landing.aliases.join(' ') : String(landing.aliases || '');
  const extraSynonyms = /saffr[ao]n/i.test(`${rawTitle} ${htmlHeadline} ${htmlReadable.slice(0, 400)}`)
    ? 'saffron saffran জাফরান স্যাফরন সাফরন saffron love forever'
    : '';
  const searchText = [
    displayName,
    rawTitle,
    landing.productTitle || '',
    slug,
    aliasesStr,
    htmlHeadline,
    extraSynonyms,
    variations.map((v) => v.name).join(' '),
    htmlReadable.slice(0, 1400),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const zeroDelCharges = landing.deliveryInside !== undefined && landing.deliveryInside !== '' && Number(landing.deliveryInside) === 0
    && landing.deliveryOutside !== undefined && landing.deliveryOutside !== '' && Number(landing.deliveryOutside) === 0;
  const freeDeliveryFlag = isHtmlLanding
    ? Boolean(landing.freeDelivery || zeroDelCharges || /ফ্রি\s*(?:হোম\s*)?ডেলিভারি/i.test(htmlReadable.slice(0, 1400)))
    : Boolean(landing.freeDelivery || zeroDelCharges || /ফ্রি\s*(?:হোম\s*)?ডেলিভারি/i.test(`${landing.freeDeliveryText || ''} ${landing.deliveryBannerText || ''}`));

  const productObj = {
    id: `lp_${slug}`,
    name: displayName,
    rawTitle,
    slug,
    isLanding: true,
    isHtmlLanding,
    price: resolvedPrice,
    salePrice: resolvedPrice,
    image: uniqueImgs[0] || '',
    images: uniqueImgs,
    category: isHtmlLanding ? 'HTML Landing Product' : 'Landing Offer',
    variations,
    freeDelivery: freeDeliveryFlag,
    customDeliveryInside: landing.customDeliveryInside ?? landing.deliveryInside ?? (freeDeliveryFlag ? 0 : undefined),
    customDeliveryOutside: landing.customDeliveryOutside ?? landing.deliveryOutside ?? (freeDeliveryFlag ? 0 : undefined),
    shortDescription: htmlKnowledge.slice(0, 450),
    htmlKnowledge,
    searchText,
  };

  if (extractCache.size > 120) extractCache.clear();
  extractCache.set(cacheKey, productObj);
  return productObj;
}

/**
 * Extract ALL live landing pages (HTML + Builder) as unified AI-ready products,
 * deduplicated against existing catalog products by slug.
 */
export function extractLiveLandingProducts(landings = [], existingCatalogProducts = []) {
  const existingSlugs = new Set(
    (Array.isArray(existingCatalogProducts) ? existingCatalogProducts : [])
      .map((p) => String(p?.slug || '').toLowerCase())
      .filter(Boolean)
  );
  return (Array.isArray(landings) ? landings : [])
    .filter((l) => l && l.status === 'live')
    .slice(0, 25)
    .map((l) => extractLandingAsProduct(l))
    .filter((lp) => lp && lp.name && !existingSlugs.has(lp.slug.toLowerCase()));
}

/**
 * Resolve the BEST public URL for any product — ALWAYS prioritizing a live Landing Page (`/page/<slug>`)
 * whenever one exists for that product, falling back to `/product/<slug>` only if no landing page matches!
 */
export function resolvePreferredProductUrl(product, landings = [], domain = '') {
  const cleanDomain = String(domain || '').replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();
  const base = cleanDomain ? `https://${cleanDomain}` : '';
  if (!product) return base;

  const pSlug = String(product.slug || '').trim().toLowerCase();
  const pId = String(product.id || '').trim().toLowerCase();
  const pName = String(product.name || product.rawTitle || '').trim().toLowerCase();

  // 1. If product itself IS a landing page, ALWAYS return /page/<slug>
  if (product.isLanding || pId.startsWith('lp_')) {
    const slugOut = String(product.slug || pId.replace(/^lp_/, '')).trim();
    return slugOut ? `${base}/page/${slugOut}` : base;
  }

  // 2. Check if ANY live landing page corresponds to this catalog product (by slug, aliases, productId, or strong title overlap)
  const live = (Array.isArray(landings) ? landings : []).filter((l) => l && l.status === 'live' && l.slug);
  for (const l of live) {
    const lSlug = String(l.slug || '').trim().toLowerCase();
    const lAliases = (Array.isArray(l.aliases) ? l.aliases : String(l.aliases || '').split(','))
      .map((a) => String(a || '').trim().toLowerCase())
      .filter(Boolean);
    if (pSlug && (lSlug === pSlug || lAliases.includes(pSlug))) {
      return `${base}/page/${String(l.slug).trim()}`;
    }
    const lTitle = String(l.title || l.productTitle || '').trim().toLowerCase();
    if (pName && pName.length >= 6 && lTitle && lTitle.length >= 6 && (lTitle === pName || lTitle.includes(pName) || pName.includes(lTitle))) {
      return `${base}/page/${String(l.slug).trim()}`;
    }
    if (Array.isArray(l.packages) && l.packages.some((pk) => pk && String(pk.id || '').toLowerCase() === pId)) {
      return `${base}/page/${String(l.slug).trim()}`;
    }
  }

  // 3. Fallback to standard product page URL
  const prodSlug = String(product.slug || product.id || '').trim();
  return prodSlug ? `${base}/product/${prodSlug}` : base;
}

/**
 * Determine whether a list of order items qualifies for Free Delivery
 * by checking each item against active products AND live landing pages.
 */
export function isOrderItemsFreeDelivery(items = [], allProducts = [], landings = []) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return false;
  const prods = Array.isArray(allProducts) ? allProducts : [];
  const liveLps = (Array.isArray(landings) ? landings : []).filter((l) => l && l.status === 'live');

  for (const it of list) {
    if (!it) continue;
    if (it.freeDelivery === true) return true;
    const idLow = String(it.id || it.productId || '').trim().toLowerCase();
    const nameLow = String(it.name || it.productName || '').trim().toLowerCase();

    const prod = prods.find((p) => {
      if (!p) return false;
      const pid = String(p.id || '').toLowerCase();
      const pslug = String(p.slug || '').toLowerCase();
      const pname = String(p.name || '').toLowerCase();
      return (idLow && (pid === idLow || `lp_${pslug}` === idLow))
        || (nameLow && nameLow.length >= 4 && (pname === nameLow || pname.includes(nameLow) || nameLow.includes(pname)));
    });
    if (prod && (prod.freeDelivery === true || (Number(prod.customDeliveryInside) === 0 && Number(prod.customDeliveryOutside) === 0))) {
      return true;
    }

    for (const lp of liveLps) {
      const lpSlug = String(lp.slug || '').toLowerCase();
      const lpTitle = String(lp.title || lp.productTitle || '').toLowerCase();
      const pkgHit = Array.isArray(lp.packages) && lp.packages.some((pk) => pk && String(pk.id || '').toLowerCase() === idLow);
      const slugHit = idLow && (`lp_${lpSlug}` === idLow || lpSlug === idLow);
      const nameHit = nameLow && nameLow.length >= 4 && lpTitle && (lpTitle === nameLow || lpTitle.includes(nameLow) || nameLow.includes(lpTitle));
      const saffronHit = /saffr[ao]n|জাফরান/.test(nameLow) && /saffr[ao]n|naturemix/.test(`${lpSlug} ${lpTitle}`);
      if (pkgHit || slugHit || nameHit || saffronHit) {
        const extracted = extractLandingAsProduct(lp);
        if (extracted?.freeDelivery || lp.freeDelivery === true || (Number(lp.deliveryInside) === 0 && Number(lp.deliveryOutside) === 0)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Post-process AI reply across Messenger, WhatsApp, and Web Chat:
 * 1) Hard Free-Delivery guard: if reply discusses Free-Delivery product(s) only, NEVER allow ৳80/৳130 or ৳70/৳120!
 * 2) Anti-repeat card/link guard: if the exact product URL was already sent in the last 3 bot replies (and customer didn't ask for link/price), strip repeated 4-line pitch card!
 * 3) Store delivery rate consistency + clean markdown (no raw **bold**).
 */
// Answer simple, explicitly named price questions from catalog data without model arithmetic.
// Leave complex questions and ambiguous names to the normal conversation flow.
function verifiedNamedPriceReply(userText, products) {
  const normalize = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const query = normalize(userText);
  if (!/(?:দাম|মূল্য|price|cost)/i.test(query)) return '';
  const matches = (Array.isArray(products) ? products : []).filter((p) => {
    const name = normalize(p?.name);
    return name.length >= 4 && query.includes(name);
  });
  if (matches.length !== 1) return '';
  const p = matches[0];
  const rest = query.replace(normalize(p.name), '')
    .replace(/(?:দাম|মূল্য|কত|জানাবেন|বলবেন|বলুন|হবে|আছে|এর|টার|টির|price|cost|how much|what is|what's|is|the|please|of)/gi, '')
    .replace(/[\s?!.,:;।'’"-]/g, '');
  if (rest) return '';
  const price = Number(p.salePrice || p.price);
  if (!Number.isFinite(price) || price <= 0) return '';
  const english = !/[\u0980-\u09FF]/.test(query);
  const variants = (Array.isArray(p.variations) ? p.variations : []).map((v) => ({
    name: String(v?.name || v?.label || v?.title || v?.size || '').trim(),
    price: Number(v?.salePrice || v?.price),
  })).filter((v) => v.name && Number.isFinite(v.price) && v.price > 0);
  if (variants.length) return `${p.name}: ${variants.map((v) => `${v.name} ৳${v.price}`).join(', ')}।`;
  return english ? `${p.name} costs ৳${price}.` : `${p.name}-এর দাম ৳${price}।`;
}

export function sanitizeAiSalesReply(replyText, opts = {}) {
  let out = String(replyText || '').trim();
  if (!out) return '';
  const verifiedPrice = verifiedNamedPriceReply(opts.userText, opts.allProducts);
  if (verifiedPrice) return verifiedPrice;
  // A price for an unrecognized named item cannot be verified from the catalog.
  const query = String(opts.userText || '').trim();
  const priceAsk = /(?:দাম|মূল্য|\bprice\b|\bcost\b)/i.test(query);
  const otherTotal = /(?:ডেলিভারি|চার্জ|মোট|shipping|delivery|total|fee)/i.test(query);
  const catalog = Array.isArray(opts.allProducts) ? opts.allProducts : [];
  const named = catalog.some(p => String(p?.name || '').trim().length >= 4 && query.toLowerCase().includes(String(p.name).trim().toLowerCase()));
  const generic = /^(?:দাম কত|এর দাম কত|এটার দাম কত|price|how much|what is the price)[\s?।!.]*$/i.test(query);
  const contextual = generic && Array.isArray(opts.mentionedProducts) && opts.mentionedProducts.length === 1;
  if (priceAsk && !otherTotal && !named && !contextual && /(?:[৳$]|\bBDT\b|টাকা)\s*[0-9০-৯]|[0-9০-৯]\s*টাকা/i.test(out)) {
    return /[\u0980-\u09FF]/.test(query)
      ? 'পণ্যটির দাম এখন যাচাই করতে পারছি না। পণ্যের নাম জানাবেন?'
      : 'I can’t verify that price yet. Could you share the product name?';
  }

  const {
    mentionedProducts = [],
    allProducts = [],
    landings = [],
    recentBotReplies = [],
    delIn = 80,
    delOut = 130,
    explicitLinkAsk = false,
    allowSingleBold = false,
  } = opts;

  // Strip stray double asterisks (Messenger/Web/WhatsApp never want **text**)
  out = out.replace(/\*\*([^*]+)\*\*/g, allowSingleBold ? '*$1*' : '$1');

  // Identify products referenced in this reply
  const low = out.toLowerCase();
  const matchedInText = [];
  const pool = [...(Array.isArray(mentionedProducts) ? mentionedProducts : []), ...(Array.isArray(allProducts) ? allProducts : [])];
  const seenIds = new Set();
  for (const p of pool) {
    if (!p?.id || seenIds.has(String(p.id))) continue;
    const pName = String(p.name || '').toLowerCase();
    const pRaw = String(p.rawTitle || '').toLowerCase();
    const pSlug = String(p.slug || '').toLowerCase();
    const hit = (pSlug && pSlug.length >= 4 && low.includes(pSlug))
      || (pName && pName.length >= 5 && low.includes(pName.slice(0, Math.min(pName.length, 16))))
      || (pRaw && pRaw.length >= 5 && low.includes(pRaw))
      || (/saffr[ao]n|জাফরান/.test(low) && /saffr[ao]n|naturemix/.test(`${pName} ${pRaw} ${pSlug}`));
    if (hit) {
      seenIds.add(String(p.id));
      matchedInText.push(p);
    }
  }

  // 1. Free-Delivery Hard Guard (only when reply talks about Free Delivery item(s) and no paid-delivery item!)
  const hasFreeItem = matchedInText.some((p) => p.freeDelivery === true);
  const hasPaidItem = matchedInText.some((p) => !p.freeDelivery);
  if (hasFreeItem && !hasPaidItem) {
    const freeTxt = allowSingleBold ? '*সম্পূর্ণ ফ্রি হোম ডেলিভারি* (ক্যাশ অন ডেলিভারি)' : 'সম্পূর্ণ ফ্রি হোম ডেলিভারি (ক্যাশ অন ডেলিভারি)';
    out = out
      .replace(/ডেলিভারি\s*চার্জ\s*ঢাকার\s*(?:ভেতরে|মধ্যে|সিটির\s*(?:ভেতরে|মধ্যে))\s*[৳0-9০-৯,\s]+(?:টাকা)?\s*(?:এবং|ও|,)\s*(?:ঢাকার\s*)?বাইরে\s*[৳0-9০-৯,\s]+(?:টাকা)?[।.]?/gi, `ডেলিভারি: ${freeTxt}।`)
      .replace(/🚚\s*ডেলিভারি\s*:?\s*ঢাকার\s*(?:ভেতরে|মধ্যে)[^\n]*/gi, `🚚 ডেলিভারি: ${freeTxt}`);
  }

  // 2. Fix stale hardcoded ৳৭০/৳১২০ when store delivery settings are different (e.g. 80/130)
  if (Number(delIn) !== 70 || Number(delOut) !== 120) {
    out = out
      .replace(/ঢাকা(?:র| সিটির)?\s*(?:ভেতরে|মধ্যে)\s*(?:ডেলিভারি\s*চার্জ\s*)?৳?\s*(?:৭০|70)\s*(?:টাকা)?\s*(?:এবং|ও|,)\s*(?:ঢাকার\s*)?বাইরে\s*(?:\([^)]*\)\s*)?৳?\s*(?:১২০|120)\s*(?:টাকা)?/gi,
        `ঢাকার ভেতরে ৳${delIn} এবং ঢাকার বাইরে ৳${delOut}`);
  }

  // 3. Anti-Repeat Product Card / URL Guard (prevents repeating the same 4-line card 4x in a row!)
  const recentStr = (Array.isArray(recentBotReplies) ? recentBotReplies : []).slice(-3).join('\n').toLowerCase();
  if (!explicitLinkAsk && recentStr) {
    const urlsInReply = out.match(/https?:\/\/[^\s)]+\/(?:page|product)\/[^\s)]+/gi) || [];
    for (const u of urlsInReply) {
      if (recentStr.includes(u.toLowerCase())) {
        // Strip repeated multi-line product card block containing this exact URL if there is other prose before it
        const cardRegex = new RegExp(`(?:\\n\\s*)?(?:আপনার সুবিধার্থে[^\\n]*\\n\\s*)?✨[^\\n]*\\n(?:\\s*[💰💵][^\\n]*\\n)?(?:\\s*🚚[^\\n]*\\n)?\\s*🔗[^\\n]*${u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^\\n]*`, 'gi');
        const stripped = out.replace(cardRegex, '').replace(/\n{3,}/g, '\n\n').trim();
        if (stripped.length >= 25) {
          out = stripped;
        }
      }
    }
  }

  return out.replace(/\n{3,}/g, '\n\n').trim();
}
