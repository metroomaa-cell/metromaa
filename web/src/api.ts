import { getTrafficAttribution, type TrafficAttribution } from './attribution';
import { openAdvancePaymentDialog } from './advanceDialog';
export { getTrafficAttribution, type TrafficAttribution };

export type Category = {
  slug: string;
  name: string;
  parentSlug?: string;
  adult: boolean;
  blurb: string;
  image: string;
  noIndex?: boolean;
  seoExclude?: boolean;
  seoTitle?: string;
  seoDesc?: string;
  seoKeywords?: string;
};

export function isWellnessOrExcludedCategory(slugOrName?: string | null): boolean {
  const s = String(slugOrName || '').toLowerCase().trim();
  return (
    s === 'wellness-corner' ||
    s === 'warless-corner' ||
    s === 'warlase-corner' ||
    s.includes('wellness-corner') ||
    s === 'for-man' ||
    s === 'for-women' ||
    s === 'finger-condom' ||
    s === 'condom' ||
    s === 'muster-b-toy' ||
    s === 'adult' ||
    s === 'intimate'
  );
}

export function isWellnessOrExcludedProduct(p?: Partial<Product> | null): boolean {
  if (!p) return false;
  if (p.noIndex || p.seoExclude || p.adult) return true;
  if (isWellnessOrExcludedCategory(p.category) || isWellnessOrExcludedCategory(p.subCategory)) return true;
  return false;
}

export function autoDetectCategoryAndSub(name: string, currentMainCat = ''): { category: string; subCategory: string } {
  const n = String(name || '').toLowerCase();
  let cat = currentMainCat;
  if (!cat) {
    if (n.includes('baby') || n.includes('aveeno baby')) cat = 'baby-care';
    else if (n.includes('shampoo') || n.includes('conditioner') || n.includes('hair ') || n.includes('scalp') || n.includes('fino')) cat = 'hair-care';
    else if (n.includes('foundation') || n.includes('primer') || n.includes('concealer') || n.includes('lip tint') || n.includes('lipstick') || n.includes('mascara') || n.includes('eyeliner') || n.includes('blush') || n.includes('sheglam')) cat = 'makeup';
    else if (n.includes('deodorant') || n.includes('intimate') || n.includes('feminine') || n.includes('facial shaving') || n.includes('razor')) cat = 'femenine-care';
    else if (n.includes('beard') || n.includes('for men') || n.includes("men's")) cat = 'mens-care';
    else if (n.includes('supplement') || n.includes('tablet') || n.includes('omega') || n.includes('multivitamin')) cat = 'health-care';
    else if (n.includes('serum') || n.includes('sunscreen') || n.includes('spf') || n.includes('cleanser') || n.includes('face wash') || n.includes('toner') || n.includes('cream') || n.includes('ampoule') || n.includes('lotion') || n.includes('gel')) cat = 'beauty-care';
  }
  let sub = '';
  if (cat === 'beauty-care') {
    if (n.includes('body lotion') || n.includes('body milk')) sub = 'body-lotion-care';
    else if (n.includes('sunscreen') || n.includes('sun ') || n.includes('spf') || n.includes('uv ')) sub = 'sunscreen-sun-care';
    else if (n.includes('cleanser') || n.includes('cleansing') || n.includes('face wash') || n.includes('facewash') || n.includes('foam')) sub = 'cleanser-facewash';
    else if (n.includes('toner')) sub = 'toner-essence';
    else if (n.includes('eye cream')) sub = 'eye-care';
    else if (n.includes('mask') && !n.includes('hair')) sub = 'face-mask-pack';
    else if (n.includes('serum') || n.includes('ampoule') || n.includes('booster shot') || n.includes('essence')) sub = 'serum-ampoule';
    else if (n.includes('cream') || n.includes('gel') || n.includes('moistur')) sub = 'moisturizer-cream';
  } else if (cat === 'makeup') {
    if (n.includes('lip') || n.includes('tint') || n.includes('vaseline') || n.includes('balm')) sub = 'lip-makeup';
    else if (n.includes('mascara') || n.includes('liner') || n.includes('brow') || n.includes('eyeshadow')) sub = 'eye-makeup';
    else if (n.includes('foundation') || n.includes('primer') || n.includes('concealer') || n.includes('powder') || n.includes('blush')) sub = 'face-makeup';
  } else if (cat === 'hair-care') {
    if (n.includes('conditioner') || n.includes('shampoo')) sub = 'shampoo-conditioner';
    else if (n.includes('oil') || n.includes('tonic') || n.includes('serum')) sub = 'hair-oil-serum';
    else if (n.includes('mask') || n.includes('treatment')) sub = 'hair-mask-treatment';
  } else if (cat === 'baby-care') {
    if (n.includes('spf') || n.includes('sun') || n.includes('wash') || n.includes('shampoo')) sub = 'baby-sun-wash';
    else if (n.includes('lotion') || n.includes('cream')) sub = 'baby-lotion-cream';
  } else if (cat === 'femenine-care') {
    if (n.includes('razor') || n.includes('shav')) sub = 'womens-grooming-razor';
    else if (n.includes('deodorant') || n.includes('wash') || n.includes('hygiene')) sub = 'intimate-deodorant-hygiene';
  } else if (cat === 'mens-care') {
    if (n.includes('beard') || n.includes('shav')) sub = 'mens-grooming-beard';
    else sub = 'mens-facewash-skincare';
  } else if (cat === 'health-care') {
    if (n.includes('collagen') || n.includes('glutathione')) sub = 'collagen-beauty-supplements';
    else sub = 'daily-vitamins-wellness';
  }
  return { category: cat, subCategory: sub };
}

export type ProductColor = {
  name: string;
  hex?: string;
  image?: string;
};

export type ProductVariation = {
  id: string;
  title: string;
  size?: string;
  color?: string;
  colorHex?: string;
  price: number;
  compareAt?: number;
  stock?: number | null;
  sku?: string;
  image?: string;
};

export type Product = {
  id: string; slug: string; name: string; price: number; category: string; subCategory?: string;
  categories?: string[];
  adult: boolean; tag: string; desc: string; size: string; image: string;
  images?: string[]; stock?: number | null; compareAt?: number; soldOut?: boolean;
  sku?: string; skus?: string[]; shortDesc?: string; longDesc?: string; weight?: string;
  customDeliveryInside?: number | null; customDeliveryOutside?: number | null;
  seoTitle?: string; seoDesc?: string; seoKeywords?: string;
  noIndex?: boolean; seoExclude?: boolean;
  colors?: (string | ProductColor)[];
  sizes?: string[];
  variations?: ProductVariation[];
  isDigital?: boolean;
  digitalFileUrl?: string;
  digitalInstructions?: string;
};

export type FraudDetectorSettings = {
  enabled: boolean;
  cooldownHours: number;
  sameProductLimit?: number;
  maxOrdersPerDay: number;
  maxOrdersPerIp?: number;
  minSecondsBetweenOrders: number;
  blockByPhone: boolean;
  blockByIp?: boolean;
  protectIncompleteOrders?: boolean;
  applyOnLandingPages?: boolean;
  sameProductNotice: string;
  sameProductNoticeBn?: string;
  maxOrdersNotice: string;
  maxOrdersNoticeBn?: string;
  ipLimitNotice?: string;
  ipLimitNoticeBn?: string;
  rapidOrderNotice: string;
  rapidOrderNoticeBn?: string;
};

export type AdvanceGuardSettings = {
  enabled: boolean;
  safeRate: number;
  highRiskRate: number;
  minParcels: number;
  defaultAdvanceInside: number;
  defaultAdvanceOutside: number;
  highRiskMode: 'percent' | 'fixed' | 'full' | 'block';
  highRiskPercent: number;
  highRiskFixed: number;
  autoTrustLocalDelivered: boolean;
  flagLocalCancelled: boolean;
  highValueThreshold: number;
  bkashNumber: string;
  bkashType: 'Personal' | 'Merchant' | 'Agent';
  nagadNumber: string;
  nagadType: 'Personal' | 'Merchant' | 'Agent';
  rocketNumber: string;
  rocketType: 'Personal' | 'Merchant' | 'Agent';
  paymentNoteBn: string;
  paymentNoteEn: string;
  whatsappFollowupEnabled: boolean;
  whatsappFollowupMinutes: number;
  webhookSecret?: string;
};

export type SliderItem = {
  id: string;
  image: string;
  mobileImage?: string;
  title?: string;
  subtitle?: string;
  buttonText?: string;
  buttonLink?: string;
  badge?: string;
  active?: boolean;
};

export type Settings = {
  storeName?: string;
  logo?: string;
  favicon?: string;
  sliders?: SliderItem[];
  announce: string;
  deliveryInside: number;
  deliveryOutside: number;
  freeShipThreshold: number;
  whatsapp: string;
  phone: string;
  gtmId?: string;
  fbPixelId?: string;
  appearance?: { font?: string; accent?: string; desktopColumns?: number; mobileColumns?: number; imageFit?: 'contain' | 'cover' };
  homeContent?: Record<'en' | 'bn', Record<string, any>>;
  siteContent?: { sections?: Record<string, boolean>; textOverrides?: Record<string, { en?: string; bn?: string }>; infoPages?: Record<string, Record<'en' | 'bn', { title?: string; body?: string[] }>> };
  fraudDetector?: FraudDetectorSettings;
  advanceGuard?: AdvanceGuardSettings;
  checkoutCustomizer?: any;
};
const j = (r: Response) => {
  if (!r.ok) throw new Error('request failed');
  return r.json();
};

// Share simultaneous storefront requests (header, home sections, and title effects often need the same data).
const pendingJsonRequests = new Map<string, Promise<any>>();
function getJsonOnce<T>(url: string): Promise<T> {
  const pending = pendingJsonRequests.get(url);
  if (pending) return pending as Promise<T>;
  const request = fetch(url).then(j).finally(() => {
    if (pendingJsonRequests.get(url) === request) pendingJsonRequests.delete(url);
  });
  pendingJsonRequests.set(url, request);
  return request;
}

const SETTINGS_CACHE_KEY = 'metromaa_cached_settings';
const CATS_CACHE_KEY = 'metromaa_cached_categories';
const PRODUCTS_CACHE_KEY = 'metromaa_cached_products';

export function getCachedSettings(): Settings | null {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function getCachedCategories(): Category[] {
  try {
    const raw = localStorage.getItem(CATS_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export function getCachedProducts(): Product[] {
  try {
    const raw = localStorage.getItem(PRODUCTS_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export function getCachedProduct(slug: string): Product | null {
  try {
    const products = getCachedProducts();
    return products.find((p: any) => p.slug === slug || p.id === slug) || null;
  } catch { return null; }
}

export const getSettings = (): Promise<Settings> =>
  getJsonOnce<Settings>('/api/settings').then((data) => {
    try {
      const p = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '';
      if (!p.startsWith('/page') && !p.startsWith('/l/')) {
        localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(data));
      }
    } catch {}
    return data;
  });

export const getCategories = (): Promise<Category[]> =>
  getJsonOnce<Category[]>('/api/categories').then((data) => {
    try { localStorage.setItem(CATS_CACHE_KEY, JSON.stringify(data)); } catch {}
    return data;
  });

export const getProducts = (category?: string): Promise<Product[]> =>
  getJsonOnce<Product[]>('/api/products?slim=1' + (category ? `&category=${encodeURIComponent(category)}` : '')).then((data) => {
    if (!category && Array.isArray(data) && data.length > 0) {
      try { localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(data)); } catch {}
    }
    return data;
  });

export const getProduct = (slug: string): Promise<Product> =>
  getJsonOnce<Product>('/api/products/' + encodeURIComponent(slug)).then((data) => {
    try {
      const existing = getCachedProducts();
      const idx = existing.findIndex((p: any) => p.id === data.id || p.slug === data.slug);
      if (idx >= 0) existing[idx] = data;
      else existing.push(data);
      localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify(existing));
    } catch {}
    return data;
  });

export type OrderPayload = {
  items: {
    id: string;
    qty: number;
    name?: string;
    price?: number;
    image?: string;
    variantId?: string;
    variantTitle?: string;
    size?: string;
    color?: string;
  }[];
  customer: { name: string; phone: string; address: string; area?: string; note?: string; coupon?: string; source?: string; landing?: string; district?: string; thana?: string; freeDelivery?: boolean; shippingCost?: number };
  attribution?: TrafficAttribution;
  shipping?: { cost: number; method: string };
};

function orderRiskOtpDialog(challengeId: string, maskedPhone: string, channel = 'message'): Promise<void> {
  return new Promise((resolve, reject) => {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(8,7,14,.78);backdrop-filter:blur(6px);display:grid;place-items:center;padding:18px;font-family:Inter,system-ui,sans-serif';
    const card = document.createElement('form');
    card.style.cssText = 'width:min(440px,100%);box-sizing:border-box;padding:24px;border:1px solid rgba(168,85,247,.45);border-radius:18px;background:#171321;color:#f8fafc;box-shadow:0 24px 90px rgba(0,0,0,.55)';
    const title = document.createElement('h2'); title.textContent = 'Verify your phone'; title.style.cssText = 'margin:0 0 8px;font-size:20px';
    const detail = document.createElement('p'); detail.textContent = `We sent a one-time code via ${channel} to ${maskedPhone}. Enter it to confirm this order.`; detail.style.cssText = 'margin:0 0 18px;color:#b8b2c8;font-size:13px;line-height:1.55';
    const input = document.createElement('input'); input.type = 'text'; input.inputMode = 'numeric'; input.autocomplete = 'one-time-code'; input.maxLength = 6; input.required = true; input.placeholder = '6-digit code'; input.setAttribute('aria-label', '6-digit verification code'); input.style.cssText = 'box-sizing:border-box;width:100%;padding:13px 14px;border:1px solid #55436f;border-radius:10px;background:#0e0c14;color:#fff;font-size:20px;letter-spacing:8px;text-align:center;outline:none';
    const status = document.createElement('div'); status.setAttribute('role', 'alert'); status.style.cssText = 'min-height:18px;margin:9px 0;color:#fca5a5;font-size:12px';
    const actions = document.createElement('div'); actions.style.cssText = 'display:flex;justify-content:flex-end;gap:9px;margin-top:8px';
    const resend = document.createElement('button'); resend.type = 'button'; resend.textContent = 'Resend code'; resend.style.cssText = 'margin-right:auto;padding:10px 12px;border:1px solid #443a50;border-radius:9px;color:#c4b5fd;background:transparent;cursor:pointer';
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel'; cancel.style.cssText = 'padding:10px 14px;border:1px solid #443a50;border-radius:9px;color:#ddd6e8;background:#211c2a;cursor:pointer';
    const submit = document.createElement('button'); submit.type = 'submit'; submit.textContent = 'Verify & place order'; submit.style.cssText = 'padding:10px 15px;border:0;border-radius:9px;color:#fff;background:linear-gradient(100deg,#7c3aed,#a855f7);font-weight:700;cursor:pointer';
    actions.append(resend, cancel, submit); card.append(title, detail, input, status, actions); overlay.append(card); document.body.append(overlay);
    const finish = (error?: Error) => { overlay.remove(); error ? reject(error) : resolve(); };
    cancel.onclick = () => finish(new Error('Phone verification was cancelled. Your order was not placed.'));
    resend.onclick = async () => {
      status.style.color = '#c4b5fd'; status.textContent = 'Requesting a new code…'; resend.disabled = true;
      try {
        const response = await fetch('/api/orders/resend-risk-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId }) });
        const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not resend the code.');
        status.style.color = '#4ade80'; status.textContent = data.message || 'A new code was sent.'; input.value = ''; input.focus();
      } catch (error: any) { status.style.color = '#fca5a5'; status.textContent = error?.message || 'Could not resend the code.'; }
      finally { resend.disabled = false; }
    };
    card.onsubmit = async event => {
      event.preventDefault(); status.textContent = ''; submit.disabled = true; submit.textContent = 'Checking…';
      try {
        const response = await fetch('/api/orders/verify-risk-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId, code: input.value }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not verify this code.');
        finish();
      } catch (error: any) { status.textContent = error?.message || 'Could not verify this code.'; submit.disabled = false; submit.textContent = 'Verify & place order'; input.focus(); }
    };
    input.oninput = () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); };
    overlay.onclick = event => { if (event.target === overlay) finish(new Error('Phone verification was cancelled. Your order was not placed.')); };
    input.focus();
  });
}


export function getSource(): string {
  try {
    const attr = getTrafficAttribution();
    return attr.channel || 'direct';
  } catch { return 'direct'; }
}

export function getDeviceId(): string {
  try {
    let id = localStorage.getItem('dot_did');
    if (!id) {
      const match = document.cookie.match(/(?:^|; )dot_did=([^;]*)/);
      if (match && match[1]) id = decodeURIComponent(match[1]);
    }
    if (!id || id.length < 8) {
      id = 'did_' + Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
    }
    localStorage.setItem('dot_did', id);
    document.cookie = `dot_did=${encodeURIComponent(id)};path=/;max-age=31536000;SameSite=Lax`;
    return id;
  } catch {
    return 'unknown_device';
  }
}

export async function placeOrder(p: OrderPayload) {
  const did = getDeviceId();
  const attr = p.attribution || getTrafficAttribution();
  // Preserve true marketing channel over generic landing strings
  const custSource = p.customer?.source && !p.customer.source.startsWith('landing_') && !p.customer.source.startsWith('l/')
    ? p.customer.source
    : (attr.channel || 'direct');

  const finalPayload = {
    ...p,
    deviceId: did,
    attribution: attr,
    customer: {
      ...p.customer,
      source: custSource,
      landing: p.customer?.landing || (attr.landingPath && attr.landingPath.startsWith('/l/') ? attr.landingPath.replace('/l/', '') : undefined),
    }
  };

  const submitOrder = async (challengeId = ''): Promise<{ id: string; total: number; status: string; codDue?: number; advanceAmount?: number; advanceVerified?: boolean }> => {
    const r = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-device-id': did },
      body: JSON.stringify({
        ...finalPayload,
        holdForAdvance: true,
        ...(challengeId ? { riskVerification: { challengeId } } : {}),
      }),
    });
    const data = await r.json();
    if (r.status === 202 && data.verificationRequired && data.challengeId) {
      await orderRiskOtpDialog(String(data.challengeId), String(data.phone || p.customer.phone), String(data.channel || 'message'));
      return submitOrder(String(data.challengeId));
    }
    if (!r.ok) throw new Error(data.error || 'could not place order');
    if (data.advanceRequired && data.status === 'awaiting_advance' && data.id) {
      const advRes = await openAdvancePaymentDialog({
        orderId: String(data.id),
        total: Number(data.total || 0),
        advanceAmount: Number(data.advanceAmount || 0),
        codDue: Number(data.codDue ?? Math.max(0, Number(data.total || 0) - Number(data.advanceAmount || 0))),
        tier: String(data.tier || 'medium'),
        customerPhone: String(p.customer.phone || ''),
        paymentMethods: Array.isArray(data.paymentMethods) ? data.paymentMethods : [],
        noteBn: data.noteBn,
        noteEn: data.noteEn,
      });
      return {
        id: advRes.id,
        total: advRes.total,
        status: advRes.status,
        codDue: advRes.codDue,
        advanceAmount: advRes.advanceAmount,
        advanceVerified: advRes.verified,
      };
    }
    return data as { id: string; total: number; status: string };
  };
  return submitOrder();
}

export const taka = (n: number) => 'Tk ' + (Number(n) || 0).toLocaleString('en-US');

export async function validateCoupon(code: string, subtotal: number, phone?: string) {
  const r = await fetch('/api/coupon/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, subtotal, phone })
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'invalid code');
  return d as { code: string; discount: number };
}

export type Review = { id: string; name: string; rating: number; text: string; at: string; adminReply?: string };
export const fetchReviews = (pid: string): Promise<{ count: number; avg: number; reviews: Review[] }> => fetch('/api/reviews/' + pid).then(j);
export async function postReview(b: { productId: string; name: string; rating: number; text: string }) {
  const r = await fetch('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'could not submit');
  return d;
}

export function isSkincareSite(): boolean {
  if (typeof window === 'undefined') return false;
  const h = (window.location.hostname || '').toLowerCase();
  if (h.includes('secrate')) return true;
  if (h.includes('metrroma')) return false;
  return true;
}

export type MasterColor = {
  id: string;
  name: string;
  hex: string;
};

export async function fetchMasterColors(): Promise<MasterColor[]> {
  try {
    const res = await fetch('/api/colors');
    const data = await res.json();
    return data.colors || [];
  } catch {
    return [];
  }
}

export async function createMasterColor(name: string, hex: string): Promise<{ success: boolean; color?: MasterColor; colors: MasterColor[] }> {
  try {
    const res = await fetch('/api/colors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, hex }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, colors: [] };
  }
}

export async function deleteMasterColor(id: string): Promise<{ success: boolean; colors: MasterColor[] }> {
  try {
    const res = await fetch('/api/colors/' + encodeURIComponent(id), { method: 'DELETE' });
    return await res.json();
  } catch {
    return { success: false, colors: [] };
  }
}

// ---- CUSTOMER VIP ACCOUNT SYSTEM ----
export type CustomerOrder = {
  id: string;
  createdAt: string;
  status: string;
  total: number;
  subtotal: number;
  shippingCost: number;
  discount: number;
  coupon?: string;
  items: any[];
  courier?: any;
  address?: string;
  district?: string;
  thana?: string;
};

export type Customer = {
  id: string;
  phone: string;
  name: string;
  email?: string;
  picture?: string;
  ordersCount: number;
  totalSpent: number;
  tier: string;
  savedAddress?: {
    address: string;
    district: string;
    thana: string;
    area: 'inside' | 'outside';
  };
  wishlist: string[];
  firstOrderDiscountAvailable: boolean;
  welcomeCoupon: string;
  createdAt: string;
  orders?: CustomerOrder[];
};

export function getCustomerToken(): string {
  try { return localStorage.getItem('metrroma_customer_token') || ''; }
  catch { return ''; }
}

export function setCustomerToken(token: string) {
  try { localStorage.setItem('metrroma_customer_token', token); }
  catch {}
}

export function clearCustomerToken() {
  try { localStorage.removeItem('metrroma_customer_token'); }
  catch {}
}

export async function sendCustomerOtp(
  payload: { mode?: 'login' | 'signup'; identifier?: string; email?: string; phone?: string; name?: string }
): Promise<{ ok: boolean; message: string; nextWaitSeconds?: number; demoCode?: string }> {
  const did = getDeviceId();
  const r = await fetch('/api/customer/send-otp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': did
    },
    body: JSON.stringify({ ...payload, deviceId: did })
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Could not send verification code');
  return d;
}

export async function verifyCustomerOtp(
  payload: { identifier?: string; email?: string; phone?: string; code: string; name?: string }
): Promise<{ ok: boolean; token: string; isNew?: boolean; customer: Customer }> {
  const did = getDeviceId();
  const r = await fetch('/api/customer/verify-otp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': did
    },
    body: JSON.stringify({ ...payload, deviceId: did })
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Invalid verification code');
  if (d.token) setCustomerToken(d.token);
  return d;
}

export async function authCustomerWithGoogle(
  credential: string
): Promise<{ ok: boolean; token: string; isNew?: boolean; customer: Customer }> {
  const did = getDeviceId();
  const r = await fetch('/api/customer/google', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': did
    },
    body: JSON.stringify({ credential, deviceId: did })
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Google sign-in failed');
  if (d.token) setCustomerToken(d.token);
  return d;
}

export async function getCustomerMe(): Promise<Customer | null> {
  const token = getCustomerToken();
  if (!token) return null;
  const r = await fetch('/api/customer/me', {
    headers: { 'x-customer-token': token }
  });
  if (!r.ok) {
    if (r.status === 401) clearCustomerToken();
    return null;
  }
  const d = await r.json();
  return d.customer;
}

export async function updateCustomerProfile(data: { name?: string; email?: string; phone?: string; savedAddress?: any }): Promise<Customer> {
  const token = getCustomerToken();
  const r = await fetch('/api/customer/profile', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-customer-token': token
    },
    body: JSON.stringify(data)
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Could not update profile');
  return d.customer;
}

export async function toggleCustomerWishlist(productId: string): Promise<string[]> {
  const token = getCustomerToken();
  if (!token) throw new Error('Sign in required');
  const r = await fetch('/api/customer/wishlist', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-customer-token': token
    },
    body: JSON.stringify({ productId })
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Could not update wishlist');
  return d.wishlist;
}

export async function logoutCustomer(): Promise<void> {
  const token = getCustomerToken();
  clearCustomerToken();
  if (token) {
    fetch('/api/customer/logout', {
      method: 'POST',
      headers: { 'x-customer-token': token }
    }).catch(() => {});
  }
}

export async function getAdminCustomers(): Promise<any[]> {
  const token = localStorage.getItem('dot_admin_token') || 'dot_master_admin_token_2026';
  const r = await fetch('/api/admin/customers', {
    headers: { 'x-admin-token': token }
  });
  const d = await r.json();
  return d.customers || [];
}



