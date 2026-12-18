const clean = (v, n = 160) => String(v || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);
const norm = (v) => clean(v, 500).toLowerCase().replace(/\s+/g, ' ');
const productSlug = (url) => clean(url, 500).match(/\/(?:product|page)\/([a-z0-9_-]+)(?:[/?#]|$)/i)?.[1]?.toLowerCase() || '';

export function metaAdContext(referral) {
  if (!referral || typeof referral !== 'object') return null;
  const data = referral.ads_context_data || {};
  if (!referral.ad_id && !referral.post_id && !referral.ads_context_data && String(referral.source || '').toUpperCase() !== 'ADS') return null;
  const ctx = {
    adId: clean(referral.ad_id),
    postId: clean(data.post_id || referral.post_id),
    title: clean(data.title || referral.title),
    slug: productSlug(data.url || referral.url),
    ref: clean(referral.ref),
    source: clean(referral.source),
    at: Date.now(),
  };
  return ctx.adId || ctx.postId || ctx.title || ctx.ref || ctx.source === 'ADS' ? ctx : null;
}

export function whatsappAdContext(message) {
  const body = message?.message?.ephemeralMessage?.message || message?.message?.viewOnceMessage?.message || message?.message?.viewOnceMessageV2?.message || message?.message || {};
  const info = body.extendedTextMessage?.contextInfo || body.imageMessage?.contextInfo || body.videoMessage?.contextInfo || body.audioMessage?.contextInfo || {};
  const ad = info.externalAdReply;
  if (!ad) return null;
  return { adId: clean(ad.sourceId), postId: '', title: clean(ad.title), slug: productSlug(ad.sourceUrl), ref: '', source: 'ADS', at: Date.now() };
}

export function recentAdContext(ctx) {
  return ctx && Number.isFinite(ctx.at) && Date.now() - ctx.at >= 0 && Date.now() - ctx.at < 24 * 60 * 60 * 1000 ? ctx : null;
}

export function adProductMatch(ad, products = [], pins = []) {
  if (!ad) return { product: null, missing: false };
  const pin = (Array.isArray(pins) ? pins : []).find((p) => [ad.postId, ad.adId].filter(Boolean).some((id) => (String(p.postId) === String(id) || (/^\d+$/.test(String(p.postId)) && String(id).endsWith(`_${p.postId}`)) || (/^\d+$/.test(String(id)) && String(p.postId).endsWith(`_${id}`)))));
  if (pin?.productIds?.length === 1) {
    const product = products.find((p) => String(p.id) === String(pin.productIds[0])) || null;
    return { product, missing: !product };
  }
  if (pin?.productIds?.length) return { product: null, missing: false };
  if (ad.slug) {
    const bySlug = products.filter((p) => norm(p.slug) === norm(ad.slug));
    if (bySlug.length === 1) return { product: bySlug[0], missing: false };
  }
  const label = norm(`${ad.title || ''} ${ad.ref || ''}`);
  const matches = products.filter((p) => norm(p.name).length >= 4 && label.includes(norm(p.name)));
  return { product: matches.length === 1 ? matches[0] : null, missing: false };
}

export function conversationReply(text, { ad = null, freshAd = false, products = [], pins = [] } = {}) {
  const q = norm(text).replace(/^(?:hi|hello|hey|হ্যালো|হাই)[,!.।\s]+(?=[\p{L}\p{N}])/iu, '').replace(/[!?.।,]+$/g, '').trim();
  const salam = /^(?:সালাম|সালামালাইকুম|আসসালামু\s*আলাই(?:কুম|কুমা)|আসসালামুয়ালাইকুম|আসসালামুয়ালাইকুম|আসসালামালাইকুম|(?:as[\s-]*)?sala?m(?:u)?(?:[\s-]*al(?:ai|ay|ey|i)k(?:um|um))?|ass?alamu[\s-]*al(?:ai|ay|ey)kum)(?:\s*(?:ওয়া|ওয়া|ওয়াবারাকাতুহু|ওয়া রাহমাতুল্লাহ|ওয়া রাহমাতুল্লাহ|wa rahmatullahi(?: wa barakatuh)?))?$/iu.test(q);
  const greeting = salam || /^(?:hi|hello|hey|hello there|হাই|হ্যালো|হেলো|হ্যালো আপু|হ্যালো ভাই|good morning|good evening|শুভ সকাল|শুভ সন্ধ্যা)$/i.test(q);
  const greetingLead = salam ? 'ওয়ালাইকুমুস সালাম' : q === 'good morning' ? 'Good morning' : q === 'good evening' ? 'Good evening' : q === 'শুভ সকাল' ? 'শুভ সকাল' : q === 'শুভ সন্ধ্যা' ? 'শুভ সন্ধ্যা' : '';
  const generic = /^(?:এটা আছে|এটি আছে|এটা কি আছে|এটি কি আছে|এটা কি স্টকে আছে|স্টকে আছে|দাম কত|এটার দাম কত|এর দাম কত|is this available|available|price|how much|is it available)$/i.test(q);
  const named = products.filter((p) => norm(p.name).length >= 4 && q.includes(norm(p.name)));
  const asksAvailability = /(?:আছে|স্টক|পাওয়া যায়|available|in stock|availability)/i.test(q);
  const isUnavailable = (p) => p && (p.archived || p.status === 'draft' || p.soldOut === true || ((p.stock ?? p.quantity) != null && (p.stock ?? p.quantity) !== '' && Number(p.stock ?? p.quantity) <= 0));
  const en = !/[\u0980-\u09FF]/.test(q) && /[a-z]/i.test(q);
  if (asksAvailability && named.length === 1 && isUnavailable(named[0])) return en
    ? `Sorry, ${named[0].name} is currently unavailable.` : `দুঃখিত, ${named[0].name} এখন পাওয়া যাচ্ছে না।`;
  if (!greeting && !(ad && generic)) return null;
  const { product, missing } = adProductMatch(ad, products, pins);
  const unavailable = isUnavailable(product);
  if (greeting && (!freshAd || !ad)) {
    if (salam) return 'ওয়ালাইকুমুস সালাম! কেমন আছেন?';
    if (greetingLead) return en ? `${greetingLead}! How can I help?` : `${greetingLead}! কীভাবে সাহায্য করতে পারি?`;
    return en ? 'Hello! How can I help?' : 'হ্যালো! কী জানতে চান?';
  }
  if (missing || unavailable) return en ? 'Sorry, this product is currently unavailable.' : 'দুঃখিত, এই পণ্যটি এখন পাওয়া যাচ্ছে না।';
  if (greeting) {
    const lead = salam ? 'ওয়ালাইকুমুস সালাম' : greetingLead || (en ? 'Hello' : 'হ্যালো');
    return product
      ? (en && !salam ? `${lead}! Are you asking about ${product.name}? What would you like to know?` : `${lead}! ${product.name} সম্পর্কে কী জানতে চান?`)
      : (en && !salam ? `${lead}! Could you share the product name you saw in the ad?` : `${lead}! বিজ্ঞাপনে কোন পণ্যটি দেখেছেন, নামটি জানাবেন?`);
  }
  if (!product) return en ? 'Could you share the product name from the ad so I can check?' : 'বিজ্ঞাপনের পণ্যটির নাম জানাবেন? তাহলে তথ্য দেখে বলতে পারব।';
  if (/দাম|price|how much/i.test(q)) {
    const price = Number(product.salePrice || product.price);
    if (Number.isFinite(price) && price > 0 && !(product.variations?.length)) return en ? `${product.name} costs ৳${price}.` : `${product.name}-এর দাম ৳${price}।`;
    return en ? 'Which option would you like the price for?' : 'কোন অপশনটির দাম জানতে চান?';
  }
  return en ? `${product.name} is listed in our catalog.` : `${product.name} আমাদের ক্যাটালগে আছে।`;
}
