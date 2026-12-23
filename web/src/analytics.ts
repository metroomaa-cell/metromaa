// Google Tag Manager + Meta Pixel + TikTok Pixel + GA4 + dataLayer tracking
let gtmLoaded = false;
let fbLoaded = false;
const initializedFbPixels = new Set<string>();
const initializedTtkPixels = new Set<string>();
const initializedGtm = new Set<string>();
const initializedGa = new Set<string>();
let lastEcViewKey = '';
let lastEcViewTime = 0;

export function isAdminContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if ((window as any).__IS_ADMIN__) return true;
    const p = (window.location.pathname || '').toLowerCase();
    const h = (window.location.hash || '').toLowerCase();
    const hasAdminPath = p.includes('/admin') || p.includes('/wp-admin') || p.includes('/staff');
    const adminHashes = ['admin', 'staff', 'orders', 'catalog', 'inventory', 'finance', 'settings', 'integrations', 'campaigns', 'marketing', 'customers', 'telephony', 'scanner', 'push_popups'];
    const hasAdminHash = adminHashes.some((k) => h.includes(k));
    const isAdm = hasAdminPath || hasAdminHash;
    if (isAdm) {
      const w = window as any;
      if (w.fbq) {
        w.fbq = function () {};
      }
      if (w.ttq) {
        w.ttq = { track: function () {}, page: function () {}, identify: function () {} };
      }
    }
    return isAdm;
  } catch {
    return false;
  }
}

export function dl(data: Record<string, any>) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    const w = window as any;
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push(data);
  } catch {}
}

export function fbTrack(name: string, data?: Record<string, any>, isCustom = true, eventId?: string) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    const w = window as any;
    if (typeof w.fbq === 'function') {
      const options: Record<string, any> = {};
      if (eventId) options.eventID = String(eventId);
      const lt = w.__LANDING_TRACKING__;
      const testCode = lt?.fbTestCode || w.__FB_TEST_CODE__;
      if (testCode) options.test_event_code = String(testCode).trim();
      const hasOpts = Object.keys(options).length > 0;
      const customPid = lt?.fbPixelId ? String(lt.fbPixelId).trim() : null;
      const isCustomOnly = Boolean(lt && customPid && lt.pixelMode !== 'both');

      if (isCustom) {
        if (isCustomOnly && customPid) {
          if (hasOpts) w.fbq('trackSingleCustom', customPid, name, data, options);
          else w.fbq('trackSingleCustom', customPid, name, data);
        } else {
          if (hasOpts) w.fbq('trackCustom', name, data, options);
          else w.fbq('trackCustom', name, data);
        }
      } else {
        if (isCustomOnly && customPid) {
          if (hasOpts) w.fbq('trackSingle', customPid, name, data, options);
          else w.fbq('trackSingle', customPid, name, data);
        } else {
          if (hasOpts) w.fbq('track', name, data, options);
          else w.fbq('track', name, data);
        }
      }
    }
  } catch {}
}

export function ttkTrack(event: string, params?: Record<string, any>, eventId?: string) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    const w = window as any;
    if (params && typeof params === 'object') {
      w.__LAST_TTK_PAYLOAD__ = {
        ...w.__LAST_TTK_PAYLOAD__,
        ...params,
        event_id: eventId ? String(eventId) : w.__LAST_TTK_PAYLOAD__?.event_id,
      };
    }
    if (w.ttq && typeof w.__patchTtqInstance === 'function') {
      w.__patchTtqInstance(w.ttq);
    }
    const opts = eventId ? { event_id: String(eventId) } : undefined;
    if (w.ttq && typeof w.ttq.track === 'function') {
      w.ttq.track(event, params || {}, opts);
    } else if (Array.isArray(w.ttq)) {
      w.ttq.push(['track', event, params || {}, opts]);
    }
  } catch {}
}

export function setAllowedLandingPixels(pixels: string[]) {
  if (typeof window !== 'undefined') {
    (window as any).__ALLOWED_PIXELS__ = pixels && pixels.length > 0 ? pixels.map(p => String(p).trim()) : null;
  }
}

export function initFB(id: string) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    if (!id || !/^\d+$/.test(id.trim())) return;
    const pid = id.trim();
    const w = window as any;

    // Strict Landing Page Shield: NEVER load store default pixel if landing has custom tracking
    const lt = w.__LANDING_TRACKING__;
    const curPath = (typeof window !== 'undefined' ? window.location.pathname : '').toLowerCase();
    const isLand = (lt && lt.isLanding) || curPath.includes('/page/') || curPath.includes('/page') || curPath.includes('/l/');
    if (isLand && lt && lt.fbPixelId) {
      const customPid = String(lt.fbPixelId).trim();
      if (lt.pixelMode !== 'both' && pid !== customPid) {
        console.warn(`[analytics] initFB prevented store default pixel ${pid} on custom landing page`);
        return;
      }
    }

    if (typeof w.__isPixelAllowed === 'function' && !w.__isPixelAllowed(pid)) {
      console.warn(`[analytics] initFB prevented for disallowed pixel ${pid}`);
      return;
    }
    if (initializedFbPixels.has(pid)) return;
    fbLoaded = true;
    initializedFbPixels.add(pid);

    if (!document.querySelector('script[src*="fbevents.js"]')) {
      const t = document.createElement('script');
      t.async = true;
      t.src = 'https://connect.facebook.net/en_US/fbevents.js';
      const s = document.getElementsByTagName('script')[0];
      if (s && s.parentNode) s.parentNode.insertBefore(t, s);
      else document.head.appendChild(t);
    }
    if (typeof w.fbq === 'function') {
      w.fbq('init', pid);
      if (lt && lt.fbPixelId && lt.pixelMode !== 'both') {
        w.fbq('trackSingle', pid, 'PageView');
      } else {
        w.fbq('track', 'PageView');
      }
    }
  } catch {}
}

export function initTikTok(id: string) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    if (!id || !id.trim()) return;
    const tid = id.trim();
    const w = window as any;

    // Auto Code Brain: Block unauthorized TikTok pixel on custom-isolated landing page
    const lt = w.__LANDING_TRACKING__;
    const curPath = (typeof window !== 'undefined' ? window.location.pathname : '').toLowerCase();
    const isLand = (lt && lt.isLanding) || curPath.includes('/page/') || curPath.includes('/page') || curPath.includes('/l/');
    if (isLand && lt && lt.hasCustomTracking && lt.pixelMode !== 'both') {
      const customTtk = lt.ttkPixelId ? String(lt.ttkPixelId).trim() : '';
      if (tid !== customTtk) {
        console.warn(`[analytics] initTikTok prevented store pixel ${tid} on custom landing page`);
        return;
      }
    }

    if (initializedTtkPixels.has(tid) || (w.ttq && w.ttq._i && w.ttq._i[tid])) {
      initializedTtkPixels.add(tid);
      return;
    }
    initializedTtkPixels.add(tid);

    if (!w.ttq) {
      w.TiktokAnalyticsObject = 'ttq';
      const ttq: any = [];
      ttq.methods = ['page', 'track', 'identify', 'instances', 'load', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
      ttq.setAndDefer = function (t: any, e: any) {
        t[e] = function () {
          t.push([e].concat(Array.prototype.slice.call(arguments, 0)));
        };
      };
      for (let i = 0; i < ttq.methods.length; i++) {
        ttq.setAndDefer(ttq, ttq.methods[i]);
      }
      ttq.instance = function (t: any) {
        const e = ttq._i[t] || [];
        for (let n = 0; n < ttq.methods.length; n++) {
          ttq.setAndDefer(e, ttq.methods[n]);
        }
        return e;
      };
      ttq.load = function (e: any, n: any) {
        const i = 'https://analytics.tiktok.com/i18n/pixel/events.js';
        ttq._i = ttq._i || {};
        ttq._i[e] = [];
        ttq._i[e]._u = i;
        ttq._t = ttq._t || {};
        ttq._t[e] = +new Date();
        ttq._o = ttq._o || {};
        ttq._o[e] = n || {};
        const o = document.createElement('script');
        o.type = 'text/javascript';
        o.async = true;
        o.src = i + '?sdkid=' + e + '&lib=ttq';
        const a = document.getElementsByTagName('script')[0];
        if (a && a.parentNode) a.parentNode.insertBefore(o, a);
        else document.head.appendChild(o);
      };
      w.ttq = ttq;
    }
    w.ttq.load(tid);
    w.ttq.page();
  } catch {}
}

export function initGA4(id: string) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    if (!id || !/^G-[A-Z0-9]+$/i.test(id.trim())) return;
    const gaId = id.trim().toUpperCase();
    if (initializedGa.has(gaId)) return;
    initializedGa.add(gaId);

    const w = window as any;
    w.dataLayer = w.dataLayer || [];
    function gtag() { (w.dataLayer as any).push(arguments); }
    w.gtag = w.gtag || gtag;
    (w.gtag as any)('js', new Date());
    (w.gtag as any)('config', gaId);
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + gaId;
    document.head.appendChild(s);
  } catch {}
}

export function initGoogleAds(awId: string) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    const raw = String(awId || '').trim();
    if (!raw) return;
    const fullId = /^AW-/i.test(raw) ? raw.toUpperCase() : `AW-${raw.toUpperCase()}`;
    if (!/^AW-[A-Z0-9-]+$/i.test(fullId)) return;
    if (initializedGa.has(fullId)) return;
    initializedGa.add(fullId);

    const w = window as any;
    w.dataLayer = w.dataLayer || [];
    if (!w.gtag) {
      function gtag() { (w.dataLayer as any).push(arguments); }
      w.gtag = w.gtag || gtag;
      (w.gtag as any)('js', new Date());
    }
    (w.gtag as any)('config', fullId);
    if (!document.querySelector(`script[src*="googletagmanager.com/gtag/js?id=${encodeURIComponent(fullId)}"]`)) {
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(fullId);
      document.head.appendChild(s);
    }
  } catch {}
}

export function trackGoogleAdsPurchase(opts: {
  awId?: string;
  label?: string;
  value: number;
  currency?: string;
  transactionId: string;
}) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    const rawId = String(opts?.awId || '').trim();
    const label = String(opts?.label || '').trim();
    if (!rawId) return;
    const fullId = /^AW-/i.test(rawId) ? rawId.toUpperCase() : `AW-${rawId.toUpperCase()}`;
    initGoogleAds(fullId);
    const w = window as any;
    if (typeof w.gtag === 'function') {
      const sendTo = label ? `${fullId}/${label}` : fullId;
      w.gtag('event', 'conversion', {
        send_to: sendTo,
        value: Math.round((Number(opts.value) || 0) * 100) / 100,
        currency: opts.currency || 'BDT',
        transaction_id: String(opts.transactionId || ''),
      });
    }
  } catch {}
}

export function initGTM(id: string) {
  try {
    if (import.meta.env.DEV || isAdminContext()) return;
    if (!id || !/^GTM-[A-Z0-9]+$/i.test(id.trim())) return;
    const gid = id.trim().toUpperCase();
    const w = window as any;

    // Strict Landing Page Shield: NEVER load store GTM if landing page has custom tracking
    const lt = w.__LANDING_TRACKING__;
    const curPath = (typeof window !== 'undefined' ? window.location.pathname : '').toLowerCase();
    const isLand = (lt && lt.isLanding) || curPath.includes('/page/') || curPath.includes('/page') || curPath.includes('/l/');
    if (isLand) {
      if (lt && lt.hasCustomTracking && lt.gtmId !== gid && !w.__ALLOWED_GTM__) {
        console.warn(`[analytics] initGTM prevented store GTM ${gid} on custom landing page`);
        return;
      }
    }

    if (initializedGtm.has(gid)) return;
    initializedGtm.add(gid);
    gtmLoaded = true;

    // If GTM is already present in HTML, do not reinject
    if (document.querySelector(`script[src*="${gid}"]`) || (w.google_tag_manager && w.google_tag_manager[gid])) {
      return;
    }
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtm.js?id=' + gid;
    document.head.appendChild(s);
  } catch {}
}

const CUR = 'BDT';

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// View content / View item (Deduplicated & TikTok Pixel 2.0 100% Compliant)
export function ecView(p: { id: string; name: string; price: number }) {
  try {
    const cleanId = String(p.id || 'product').trim();
    const cleanName = String(p.name || 'Product').trim();
    const numPrice = Math.round((Number(p.price) || 0) * 100) / 100;
    const curPath = typeof window !== 'undefined' ? window.location.pathname : '';
    const viewKey = `${curPath}:${cleanId}:${numPrice}`;
    const now = Date.now();
    if (lastEcViewKey === viewKey && now - lastEcViewTime < 2500) {
      return;
    }
    lastEcViewKey = viewKey;
    lastEcViewTime = now;

    const eventId = uid(`vc_${cleanId}`);
    const ttContents = [
      {
        content_id: cleanId,
        content_type: 'product',
        content_name: cleanName,
        quantity: 1,
        price: numPrice,
      },
    ];
    if (typeof window !== 'undefined') {
      (window as any).__LAST_TTK_PAYLOAD__ = {
        content_id: cleanId,
        content_ids: [cleanId],
        content_type: 'product',
        content_name: cleanName,
        contents: ttContents,
        value: numPrice,
        price: numPrice,
        quantity: 1,
        currency: CUR,
        event_id: eventId,
      };
    }
    dl({ ecommerce: null });
    dl({ event: 'view_item', event_id: eventId, eventID: eventId, content_id: cleanId, content_ids: [cleanId], content_name: cleanName, content_type: 'product', contents: ttContents, ecommerce: { currency: CUR, value: numPrice, items: [{ item_id: cleanId, item_name: cleanName, price: numPrice, quantity: 1 }] } });
    dl({ event: 'ViewContent', event_id: eventId, eventID: eventId, content_id: cleanId, content_name: cleanName, content_ids: [cleanId], content_type: 'product', contents: ttContents, value: numPrice, price: numPrice, quantity: 1, currency: CUR });
    fbTrack('ViewContent', { content_name: cleanName, content_ids: [cleanId], content_type: 'product', contents: [{ id: cleanId, quantity: 1, item_price: numPrice }], value: numPrice, currency: CUR }, false, eventId);
    ttkTrack(
      'ViewContent',
      {
        content_id: cleanId,
        content_type: 'product',
        content_name: cleanName,
        contents: ttContents,
        value: numPrice,
        price: numPrice,
        quantity: 1,
        currency: CUR,
      },
      eventId
    );
  } catch {}
}

// Add to cart (TikTok Pixel 2.0 + Meta Pixel + dataLayer)
export function ecAdd(p: { id: string; name: string; price: number }, qty = 1) {
  try {
    const cleanId = String(p.id || 'product').trim();
    const cleanName = String(p.name || 'Product').trim();
    const numPrice = Math.round((Number(p.price) || 0) * 100) / 100;
    const numQty = Math.max(1, Number(qty) || 1);
    const totalVal = Math.round(numPrice * numQty * 100) / 100;
    const eventId = uid(`atc_${cleanId}`);
    const ttContents = [
      {
        content_id: cleanId,
        content_type: 'product',
        content_name: cleanName,
        quantity: numQty,
        price: numPrice,
      },
    ];
    if (typeof window !== 'undefined') {
      (window as any).__LAST_TTK_PAYLOAD__ = {
        content_id: cleanId,
        content_ids: [cleanId],
        content_type: 'product',
        content_name: cleanName,
        contents: ttContents,
        value: totalVal,
        price: numPrice,
        quantity: numQty,
        currency: CUR,
        event_id: eventId,
      };
    }
    dl({ ecommerce: null });
    dl({ event: 'add_to_cart', event_id: eventId, eventID: eventId, content_id: cleanId, content_ids: [cleanId], content_name: cleanName, content_type: 'product', contents: ttContents, ecommerce: { currency: CUR, value: totalVal, items: [{ item_id: cleanId, item_name: cleanName, price: numPrice, quantity: numQty }] } });
    dl({ event: 'AddToCart', event_id: eventId, eventID: eventId, content_id: cleanId, content_name: cleanName, content_ids: [cleanId], content_type: 'product', contents: ttContents, value: totalVal, currency: CUR });
    fbTrack('AddToCart', { content_name: cleanName, content_ids: [cleanId], content_type: 'product', contents: [{ id: cleanId, quantity: numQty, item_price: numPrice }], value: totalVal, currency: CUR }, false, eventId);
    ttkTrack(
      'AddToCart',
      {
        content_id: cleanId,
        content_type: 'product',
        content_name: cleanName,
        contents: ttContents,
        value: totalVal,
        price: numPrice,
        quantity: numQty,
        currency: CUR,
      },
      eventId
    );
  } catch {}
}

export function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined' || !document.cookie) return undefined;
  try {
    const parts = document.cookie.split(';');
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i].trim();
      if (p.startsWith(name + '=')) {
        return decodeURIComponent(p.substring(name.length + 1));
      }
    }
  } catch {}
  return undefined;
}

export function formatE164Phone(rawPhone?: string): string {
  if (!rawPhone) return '';
  const digits = String(rawPhone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return '+' + digits;
  if (digits.startsWith('01')) return '+880' + digits.slice(1);
  if (digits.length === 10 && digits.startsWith('1')) return '+880' + digits;
  return '+' + digits;
}

export type CustomerTrackingData = {
  name?: string;
  phone?: string;
  city?: string;
  address?: string;
  email?: string;
};

export function buildUserData(c?: CustomerTrackingData) {
  const fbp = getCookie('_fbp');
  const fbc = getCookie('_fbc');
  const e164 = formatE164Phone(c?.phone);
  const nameParts = (c?.name || '').trim().split(/\s+/);
  const firstName = nameParts[0] || '';
  const lastName = nameParts.slice(1).join(' ') || '';

  const uData: Record<string, any> = {
    phone_number: e164 || undefined,
    phone: e164 || undefined,
    first_name: firstName || undefined,
    last_name: lastName || undefined,
    email: c?.email ? c.email.trim().toLowerCase() : undefined,
    address: {
      first_name: firstName || undefined,
      last_name: lastName || undefined,
      city: c?.city || undefined,
      street: c?.address || undefined,
      country: 'BD',
    },
    fbp: fbp || undefined,
    fbc: fbc || undefined,
  };
  Object.keys(uData).forEach((k) => uData[k] === undefined && delete uData[k]);
  return uData;
}

export function ttkIdentify(c?: CustomerTrackingData) {
  try {
    if (import.meta.env.DEV || isAdminContext() || !c) return;
    const w = window as any;
    if (!w.ttq || typeof w.ttq.identify !== 'function') return;
    const e164 = formatE164Phone(c.phone);
    const payload: Record<string, string> = {};
    if (e164) payload.phone_number = e164;
    if (c.email && c.email.trim()) payload.email = c.email.trim().toLowerCase();
    if (Object.keys(payload).length > 0) {
      w.ttq.identify(payload);
    }
  } catch {}
}

export function pushUserData(c: CustomerTrackingData) {
  try {
    if (isAdminContext()) return;
    const uData = buildUserData(c);
    ttkIdentify(c);
    dl({
      event: 'user_data_update',
      user_data: uData,
      customer: uData,
    });
  } catch {}
}

// Begin checkout / InitiateCheckout with rich customer user_data for sGTM
export function ecBeginCheckout(
  value: number,
  items: { id: string; name: string; price: number; qty: number }[],
  customer?: CustomerTrackingData
) {
  try {
    const eventId = uid('ic');
    const uData = buildUserData(customer);
    ttkIdentify(customer);
    const numValue = Math.round((Number(value) || 0) * 100) / 100;
    const firstId = items[0]?.id ? String(items[0].id) : 'product';
    const firstName = items[0]?.name ? String(items[0].name) : 'Product';
    const allIds = items.map((l) => String(l.id));
    const totalQty = items.reduce((s, l) => s + (Number(l.qty) || 1), 0);
    const ttContents = items.map((l) => ({
      content_id: String(l.id || 'product'),
      content_name: String(l.name || 'Product'),
      content_type: 'product',
      quantity: Number(l.qty) || 1,
      price: Number(l.price) || 0,
    }));
    if (typeof window !== 'undefined') {
      (window as any).__LAST_TTK_PAYLOAD__ = {
        content_id: firstId,
        content_ids: allIds,
        content_type: 'product',
        content_name: firstName,
        contents: ttContents,
        value: numValue,
        quantity: totalQty,
        currency: CUR,
        event_id: eventId,
      };
    }
    dl({ ecommerce: null });
    dl({
      event: 'begin_checkout',
      event_id: eventId,
      eventID: eventId,
      content_id: firstId,
      content_ids: allIds,
      content_type: 'product',
      contents: ttContents,
      user_data: uData,
      customer: uData,
      ecommerce: {
        currency: CUR,
        value: numValue,
        items: items.map((l) => ({ item_id: l.id, item_name: l.name, price: l.price, quantity: l.qty })),
      },
    });
    dl({
      event: 'InitiateCheckout',
      event_id: eventId,
      eventID: eventId,
      content_id: firstId,
      content_ids: allIds,
      content_type: 'product',
      contents: ttContents,
      value: numValue,
      currency: CUR,
      num_items: items.length,
      user_data: uData,
      customer: uData,
    });
    fbTrack(
      'InitiateCheckout',
      {
        content_name: firstName,
        content_ids: allIds,
        content_type: 'product',
        contents: items.map((l) => ({ id: String(l.id || 'product'), quantity: Number(l.qty) || 1, item_price: Number(l.price) || 0 })),
        value: numValue,
        currency: CUR,
        num_items: totalQty,
      },
      false,
      eventId
    );
    ttkTrack(
      'InitiateCheckout',
      {
        content_id: firstId,
        content_type: 'product',
        content_name: firstName,
        contents: ttContents,
        value: numValue,
        quantity: totalQty,
        currency: CUR,
      },
      eventId
    );
  } catch {}
}

// Purchase with rich customer user_data & _fbp/_fbc for sGTM + Meta CAPI
export function ecPurchase(
  id: string,
  value: number,
  items: { id: string; name: string; price: number; qty: number }[],
  source?: string,
  customer?: CustomerTrackingData
) {
  try {
    const numValue = Math.round((Number(value) || 0) * 100) / 100;
    const contents = (items || []).map((l) => ({
      id: String(l.id),
      item_price: Number(l.price) || 0,
      quantity: Number(l.qty) || 1,
    }));
    const contentIds = (items || []).map((i) => String(i.id));
    const numItems = (items || []).reduce((sum, i) => sum + (Number(i.qty) || 1), 0);
    const uData = buildUserData(customer);
    ttkIdentify(customer);

    const ttContents = (items || []).map((l) => ({
      content_id: String(l.id || 'product'),
      content_name: String(l.name || 'Product'),
      content_type: 'product',
      quantity: Number(l.qty) || 1,
      price: Number(l.price) || 0,
    }));
    const firstId = ttContents[0]?.content_id || 'product';
    const firstName = ttContents[0]?.content_name || 'Product';
    if (typeof window !== 'undefined') {
      (window as any).__LAST_TTK_PAYLOAD__ = {
        content_id: firstId,
        content_ids: contentIds,
        content_type: 'product',
        content_name: firstName,
        contents: ttContents,
        value: numValue,
        quantity: numItems,
        currency: CUR,
        event_id: String(id),
      };
    }

    dl({ ecommerce: null });
    dl({
      event: 'purchase',
      event_id: String(id),
      eventID: String(id),
      content_id: firstId,
      content_ids: contentIds,
      content_type: 'product',
      contents: ttContents,
      value: numValue,
      currency: CUR,
      order_id: String(id),
      order_source: source || 'direct',
      user_data: uData,
      customer: uData,
      ecommerce: {
        transaction_id: String(id),
        currency: CUR,
        value: numValue,
        items: (items || []).map((l) => ({
          item_id: String(l.id),
          item_name: l.name,
          price: Number(l.price) || 0,
          quantity: Number(l.qty) || 1,
        })),
      },
    });

    fbTrack(
      'Purchase',
      {
        content_name: firstName,
        value: numValue,
        currency: CUR,
        content_type: 'product',
        content_ids: contentIds,
        contents,
        num_items: numItems,
      },
      false,
      String(id)
    );
    ttkTrack(
      'CompletePayment',
      {
        content_id: firstId,
        content_type: 'product',
        content_name: firstName,
        contents: ttContents,
        value: numValue,
        quantity: numItems,
        currency: CUR,
      },
      String(id)
    );
  } catch {}
}

// Scroll-depth + time-on-page engagement tracking (per page view).
export function trackEngagement(path: string) {
  try {
    if (isAdminContext()) return () => {};
    const start = Date.now();
    const marks: Record<number, boolean> = {};
    const thresholds = [25, 50, 75, 90];
    const onScroll = () => {
      try {
        const el = document.documentElement;
        const max = el.scrollHeight - el.clientHeight;
        const pct = max > 0 ? (el.scrollTop / max) * 100 : 100;
        thresholds.forEach((t) => {
          if (pct >= t && !marks[t]) {
            marks[t] = true;
            const eventId = uid(`ps_${t}`);
            dl({ event: 'PageScroll', percent_scrolled: t, page_path: path, event_id: eventId, eventID: eventId });
            dl({ event: 'scroll_depth', percent_scrolled: t, page_path: path, event_id: eventId, eventID: eventId });
            fbTrack('PageScroll', { percent_scrolled: t, page_path: path }, true, eventId);
          }
        });
      } catch {}
    };
    addEventListener('scroll', onScroll, { passive: true });
    const timers = [10, 30, 60, 120, 180].map((s) => window.setTimeout(() => {
      try {
        const eventId = uid(`top_${s}`);
        dl({ event: 'TimeOnPage', seconds: s, time_spent_seconds: s, page_path: path, event_id: eventId, eventID: eventId });
        dl({ event: 'time_spent', seconds: s, time_spent_seconds: s, page_path: path, event_id: eventId, eventID: eventId });
        dl({ event: 'time_on_page', seconds: s, time_spent_seconds: s, page_path: path, event_id: eventId, eventID: eventId });
        fbTrack('TimeOnPage', { seconds: s, page_path: path }, true, eventId);
      } catch {}
    }, s * 1000));

    let sent = false;
    const sendEng = () => {
      try {
        if (sent) return;
        sent = true;
        dl({ event: 'page_engagement', engagement_seconds: Math.round((Date.now() - start) / 1000), page_path: path });
      } catch {}
    };
    const onVis = () => { if (document.visibilityState === 'hidden') sendEng(); };
    document.addEventListener('visibilitychange', onVis);
    addEventListener('pagehide', sendEng);
    return () => {
      removeEventListener('scroll', onScroll);
      timers.forEach((t) => clearTimeout(t));
      document.removeEventListener('visibilitychange', onVis);
      removeEventListener('pagehide', sendEng);
      sendEng();
    };
  } catch {
    return () => {};
  }
}

// Global click & video tracking (called once on app mount)
let listenersInit = false;
export function initInteractionTracking() {
  if (listenersInit || typeof window === 'undefined' || isAdminContext()) return;
  listenersInit = true;

  try {
    // Click tracking: TelClick, OutboundClick
    document.addEventListener('click', (e) => {
      try {
        const el = e.target as HTMLElement;
        if (!el || typeof el.closest !== 'function') return;
        const target = el.closest('a, button');
        if (!target) return;
        const rawHref = target.getAttribute('href') || (target as any).href || '';
        const href = typeof rawHref === 'string' ? rawHref : '';
        const text = (target.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60);

        // Tel / WhatsApp
        if (href.startsWith('tel:') || href.includes('wa.me') || href.includes('whatsapp') || href.includes('api.whatsapp.com')) {
          const eventId = uid('tel');
          dl({ event: 'TelClick', click_text: text, click_url: href, event_id: eventId, eventID: eventId });
          fbTrack('TelClick', { click_text: text, click_url: href }, true, eventId);
          return;
        }

        // Outbound link
        if (href && /^https?:\/\//i.test(href) && !href.includes(window.location.hostname)) {
          const eventId = uid('out');
          dl({ event: 'OutboundClick', click_text: text, click_url: href, event_id: eventId, eventID: eventId });
          fbTrack('OutboundClick', { click_text: text, click_url: href }, true, eventId);
          return;
        }
      } catch {}
    }, { capture: true, passive: true });

    // Video tracking (HTML5 videos)
    document.addEventListener('play', (e) => {
      try {
        const el = e.target;
        if (el instanceof HTMLMediaElement) {
          const src = el.currentSrc || el.src || 'video';
          const eventId = uid('vid');
          dl({ event: 'WatchVideo', video_url: src, event_id: eventId, eventID: eventId });
          fbTrack('WatchVideo', { video_url: src }, true, eventId);
        }
      } catch {}
    }, { capture: true, passive: true });
  } catch {}
}
