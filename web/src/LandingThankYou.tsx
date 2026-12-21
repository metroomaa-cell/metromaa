import { useEffect, useState, useMemo, useRef } from 'react';
import { getSettings } from './api';
import { go } from './cart';
import { ecPurchase, initFB, initTikTok, initGTM, initGA4, setAllowedLandingPixels } from './analytics';

type OrderItem = {
  id?: string;
  name?: string;
  title?: string;
  price?: number;
  qty?: number;
  color?: string;
  size?: string;
  variantTitle?: string;
  image?: string;
};

type OrderData = {
  id: string;
  total: number;
  subtotal?: number;
  shippingCost?: number;
  discount?: number;
  codDue?: number;
  payment?: string;
  status?: string;
  createdAt?: string;
  name?: string;
  phone?: string;
  address?: string;
  district?: string;
  thana?: string;
  area?: string;
  note?: string;
  color?: string;
  items?: OrderItem[];
  landingSlug?: string;
  headline?: string;
  storePhone?: string;
  storeWa?: string;
};

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];

function toBn(val: string | number): string {
  return String(val).replace(/\d/g, (d) => BN_DIGITS[Number(d)] || d);
}

function fmtTakaBn(amount: number): string {
  const n = Math.max(0, Math.round(Number(amount) || 0));
  return '৳' + toBn(n.toLocaleString('en-IN'));
}

function extractCleanGiftNote(rawNote?: string): string {
  if (!rawNote) return '';
  return String(rawNote)
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/^গিফট নোট:\s*/i, '')
    .trim();
}

function getBrandMeta() {
  const h = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  if (h.includes('secrate')) return { name: 'SECRATE', logo: '/uploads/logo_secrate_rich.webp' };
  if (h.includes('metrroma') || h.includes('metromaa')) return { name: 'METRROMA', logo: '/logo_metrroma.png' };
  if (h.includes('timingboost')) return { name: 'TimeBoost', logo: '/uploads/logo_timeboost.svg' };
  return { name: 'Store', logo: '' };
}

export function LandingThankYou({ slug }: { slug: string }) {
  const initialBrand = useMemo(() => getBrandMeta(), []);
  const [order, setOrder] = useState<OrderData | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [copied, setCopied] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [storeWa, setStoreWa] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [storeBrand, setStoreBrand] = useState(initialBrand.name);
  const [storeLogo, setStoreLogo] = useState(initialBrand.logo);
  const [landingTitle, setLandingTitle] = useState('');
  const [landingImage, setLandingImage] = useState('');
  const [landingPrice, setLandingPrice] = useState(890);

  const cleanSlug = useMemo(() => {
    return String(slug || '')
      .replace(/\/thankyou\/?$/i, '')
      .replace(/^\/+|\/+$/g, '')
      .trim();
  }, [slug]);

  const queryParams = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const orderIdFromUrl = queryParams.get('id') || queryParams.get('orderId') || '';

  useEffect(() => {
    try { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); } catch (_) { window.scrollTo(0, 0); }
  }, []);

  // 1. Load order immediately from sessionStorage, enrich from public API if direct refresh
  useEffect(() => {
    let foundOrder: OrderData | null = null;
    try {
      const raw = sessionStorage.getItem('last_landing_order');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!orderIdFromUrl || parsed.id === orderIdFromUrl || String(parsed.id || '').includes(orderIdFromUrl)) {
          foundOrder = parsed;
        }
      }
    } catch (_) {}

    if (foundOrder) {
      setOrder(foundOrder);
      if (foundOrder.storeWa) setStoreWa(String(foundOrder.storeWa).replace(/[^0-9]/g, ''));
      if (foundOrder.storePhone) setStorePhone(foundOrder.storePhone);
    }

    if (orderIdFromUrl && (!foundOrder || !foundOrder.address || !foundOrder.items?.[0]?.image)) {
      if (!foundOrder) setLoadingOrder(true);
      fetch(`/api/orders/public/${encodeURIComponent(orderIdFromUrl)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && data.id) {
            setOrder((prev) => ({ ...(prev || {}), ...data }));
          }
        })
        .catch(() => {})
        .finally(() => setLoadingOrder(false));
    }
  }, [orderIdFromUrl]);

  const purchaseTrackedRef = useRef(false);

  // 2. Slim landing metadata + store settings
  useEffect(() => {
    if (cleanSlug) {
      fetch(`/api/landings/${encodeURIComponent(cleanSlug)}?slim=1`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) {
            if (data.whatsapp) setStoreWa(String(data.whatsapp).replace(/[^0-9]/g, ''));
            if (data.phone) setStorePhone(data.phone);
            setLandingTitle(data.title || data.productTitle || data.headline || '');
            setLandingImage(data.heroImage || data.mainImage || (data.packages && data.packages[0]?.image) || '');
            if (data.offerPrice || data.price) setLandingPrice(Number(data.offerPrice || data.price) || 890);

            if (data.fbPixelId) {
              const pid = String(data.fbPixelId).trim();
              if (data.pixelMode !== 'both') setAllowedLandingPixels([pid]);
              initFB(pid);
            }
            if (data.ttkPixelId) initTikTok(String(data.ttkPixelId).trim());
            if (data.gtmId) initGTM(String(data.gtmId).trim());
            if (data.gaId) initGA4(String(data.gaId).trim());
          }
        })
        .catch(() => {});
    }

    getSettings()
      .then((s) => {
        if (s.whatsapp) setStoreWa((prev) => prev || String(s.whatsapp).replace(/[^0-9]/g, ''));
        if (s.phone) setStorePhone((prev) => prev || s.phone);
        if (s.logo && !storeLogo) setStoreLogo(s.logo);
        if (s.fbPixelId && !(window as any).__LANDING_TRACKING__?.hasCustomTracking) {
          initFB(String(s.fbPixelId).trim());
        }
        const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
        if (host.includes('secrate')) setStoreBrand('SECRATE');
        else if (host.includes('metrroma') || hIncludesMetrroma(host)) setStoreBrand('METRROMA');
        else if (host.includes('timingboost')) setStoreBrand('TimeBoost');
        else if (s.storeName && s.storeName !== 'dot.' && s.storeName !== 'Dot Store') setStoreBrand(s.storeName);
      })
      .catch(() => {});
  }, [cleanSlug]);

  function hIncludesMetrroma(h: string) {
    return h.includes('metrroma') || h.includes('metromaa');
  }

  const currentOrderId = order?.id || orderIdFromUrl || 'DOT-PENDING';

  const handleCopy = () => {
    const textToCopy = currentOrderId;
    const done = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy).then(done).catch(() => fallbackCopy(textToCopy, done));
    } else {
      fallbackCopy(textToCopy, done);
    }
  };

  const fallbackCopy = (text: string, cb: () => void) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      cb();
    } catch (_) {}
    document.body.removeChild(ta);
  };

  const isInsideDhaka = useMemo(() => {
    if (order?.area === 'inside') return true;
    if (order?.area === 'outside') return false;
    const d = String(order?.district || order?.address || '').toLowerCase();
    return d.includes('ঢাকা') || d.includes('dhaka');
  }, [order?.area, order?.district, order?.address]);

  const deliveryEtaBn = useMemo(() => {
    const now = new Date();
    const fmt = (days: number) => {
      const dt = new Date(now.getTime() + days * 86400000);
      return `${toBn(dt.getDate())} ${BN_MONTHS[dt.getMonth()]}`;
    };
    return isInsideDhaka
      ? `আগামীকাল, ${fmt(1)} (২৪ ঘণ্টা)`
      : `${fmt(2)} – ${fmt(3)} (৪৮–৭২ ঘণ্টা)`;
  }, [isInsideDhaka]);

  const formattedOrderDate = useMemo(() => {
    const dt = order?.createdAt ? new Date(order.createdAt) : new Date();
    if (isNaN(dt.getTime())) return 'আজ';
    const day = toBn(dt.getDate());
    const month = BN_MONTHS[dt.getMonth()];
    const year = toBn(dt.getFullYear());
    const timeStr = dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `${day} ${month} ${year}, ${timeStr}`;
  }, [order?.createdAt]);

  const itemsList: OrderItem[] = useMemo(() => {
    if (order && Array.isArray(order.items) && order.items.length > 0) {
      return order.items;
    }
    return [
      {
        id: cleanSlug || 'item-1',
        name: landingTitle || 'প্রোডাক্ট অর্ডার',
        title: landingTitle || 'প্রোডাক্ট অর্ডার',
        price: landingPrice,
        qty: 1,
        color: order?.color || '',
        image: landingImage,
      },
    ];
  }, [order, cleanSlug, landingTitle, landingPrice, landingImage]);

  const subtotal = order?.subtotal != null
    ? Number(order.subtotal)
    : itemsList.reduce((acc, it) => acc + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
  const discount = Number(order?.discount || 0);
  const shippingCharge = order?.shippingCost != null
    ? Number(order.shippingCost)
    : (order?.total != null ? Math.max(0, Number(order.total) - subtotal + discount) : (isInsideDhaka ? 80 : 130));
  const totalAmount = order?.total != null ? Number(order.total) : Math.max(0, subtotal + shippingCharge - discount);
  const codDue = order?.codDue != null ? Number(order.codDue) : totalAmount;
  const advancePaid = Math.max(0, totalAmount - codDue);
  const giftNote = useMemo(() => extractCleanGiftNote(order?.note), [order?.note]);

  // 3. Deduplicated Purchase Pixel
  useEffect(() => {
    const activeOrderId = order?.id || orderIdFromUrl;
    if (!activeOrderId || purchaseTrackedRef.current) return;

    const storageKey = `ty_purchase_fired_${activeOrderId}`;
    try {
      if (sessionStorage.getItem(storageKey) === '1') {
        purchaseTrackedRef.current = true;
        return;
      }
      sessionStorage.setItem(storageKey, '1');
    } catch (_) {}

    purchaseTrackedRef.current = true;
    const mappedItems = itemsList.map((it, i) => ({
      id: String(it.id || cleanSlug || `item_${i + 1}`),
      name: String(it.name || it.title || landingTitle || 'Product'),
      price: Number(it.price) || landingPrice,
      qty: Number(it.qty) || 1,
    }));

    ecPurchase(
      activeOrderId,
      totalAmount,
      mappedItems,
      `landing_${cleanSlug}`,
      {
        name: order?.name,
        phone: order?.phone,
        address: order?.address,
        city: order?.district || (isInsideDhaka ? 'Dhaka' : 'Outside Dhaka'),
      }
    );
  }, [order, orderIdFromUrl, totalAmount, itemsList, cleanSlug, landingTitle, landingPrice, isInsideDhaka]);

  const rawWa = storeWa.replace(/[^0-9]/g, '');
  const cleanWaNumber = rawWa ? (rawWa.startsWith('88') ? rawWa : `88${rawWa}`) : '8801633617136';
  const displayPhone = storePhone || '01633617136';
  const telPhone = (storePhone || '01633617136').replace(/[^0-9+]/g, '');
  const whatsappUrl = `https://wa.me/${cleanWaNumber}?text=${encodeURIComponent(
    `আসসালামু আলাইকুম, আমার অর্ডার নম্বর #${currentOrderId} (${fmtTakaBn(totalAmount)})।`
  )}`;

  const firstName = useMemo(() => {
    const n = String(order?.name || '').trim();
    return n || '';
  }, [order?.name]);

  return (
    <div key="lty-page" translate="no" className="lty-page notranslate">
      <style>{`
        .lty-page {
          min-height: 100vh;
          background: #f6f6f7;
          color: #111827;
          font-family: 'Noto Sans Bengali', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          -webkit-font-smoothing: antialiased;
          line-height: 1.55;
          box-sizing: border-box;
        }
        .lty-page *, .lty-page *::before, .lty-page *::after {
          box-sizing: border-box;
        }

        /* Clean Authentic Checkout Header */
        .lty-header {
          background: #ffffff;
          border-bottom: 1px solid #e5e7eb;
        }
        .lty-header-inner {
          max-width: 1080px;
          margin: 0 auto;
          padding: 15px 24px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }
        .lty-brand-link {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          text-decoration: none;
          color: #111827;
        }
        .lty-brand-logo {
          height: 38px;
          width: auto;
          max-width: 180px;
          object-fit: contain;
          display: block;
        }
        .lty-brand-text {
          font-size: 18px;
          font-weight: 700;
          letter-spacing: 2.2px;
          color: #111827;
        }
        .lty-header-right {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .lty-print-btn {
          background: #ffffff;
          border: 1px solid #d1d5db;
          color: #374151;
          border-radius: 8px;
          padding: 7px 13px;
          font-family: inherit;
          font-size: 13px;
          font-weight: 500;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: background 0.15s, border-color 0.15s;
        }
        .lty-print-btn:hover {
          background: #f9fafb;
          border-color: #9ca3af;
        }

        /* Main 2-Column Shopify-Style Split */
        .lty-main {
          max-width: 1080px;
          margin: 0 auto;
          padding: 32px 24px 64px;
          display: grid;
          grid-template-columns: 1.22fr 0.78fr;
          gap: 32px;
          align-items: start;
        }

        /* Left Column: Confirmation + Order Details */
        .lty-confirm-head {
          display: flex;
          align-items: flex-start;
          gap: 15px;
          margin-bottom: 24px;
        }
        .lty-check-icon {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          border: 2px solid #16a34a;
          color: #16a34a;
          background: #ffffff;
          display: grid;
          place-items: center;
          flex-shrink: 0;
          margin-top: 2px;
        }
        .lty-order-ref {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          font-size: 13.5px;
          color: #6b7280;
          margin-bottom: 2px;
        }
        .lty-order-ref strong {
          color: #374151;
          font-weight: 600;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        .lty-copy-inline {
          background: transparent;
          border: 1px solid #d1d5db;
          color: #4b5563;
          border-radius: 5px;
          padding: 1px 7px;
          font-family: inherit;
          font-size: 11.5px;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.15s;
        }
        .lty-copy-inline:hover {
          border-color: #6b7280;
          color: #111827;
          background: #ffffff;
        }
        .lty-title {
          font-size: 22px;
          font-weight: 700;
          color: #111827;
          margin: 0;
          line-height: 1.3;
        }

        /* Clean Surface Box */
        .lty-box {
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 10px;
          margin-bottom: 18px;
          overflow: hidden;
        }
        .lty-box-pad {
          padding: 20px 22px;
        }
        .lty-box-divider {
          border-top: 1px solid #e5e7eb;
        }
        .lty-box-title {
          font-size: 15px;
          font-weight: 600;
          color: #111827;
          margin: 0 0 6px;
        }
        .lty-box-desc {
          font-size: 13.8px;
          color: #4b5563;
          margin: 0;
        }

        /* Connected Clean Progress Track */
        .lty-track {
          margin-top: 20px;
          padding-top: 18px;
          border-top: 1px solid #f3f4f6;
        }
        .lty-track-bar {
          position: relative;
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 6px;
        }
        .lty-track-line {
          position: absolute;
          top: 10px;
          left: 12.5%;
          right: 12.5%;
          height: 2px;
          background: #e5e7eb;
          z-index: 0;
        }
        .lty-track-line-fill {
          width: 22%;
          height: 100%;
          background: #16a34a;
        }
        .lty-tstep {
          position: relative;
          z-index: 1;
          text-align: center;
        }
        .lty-tdot {
          width: 22px;
          height: 22px;
          margin: 0 auto 7px;
          border-radius: 50%;
          background: #ffffff;
          border: 2px solid #d1d5db;
          display: grid;
          place-items: center;
        }
        .lty-tstep.done .lty-tdot {
          background: #16a34a;
          border-color: #16a34a;
          color: #ffffff;
        }
        .lty-tstep.current .lty-tdot {
          border-color: #16a34a;
          background: #ffffff;
        }
        .lty-tstep.current .lty-tdot::after {
          content: "";
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #16a34a;
        }
        .lty-tlabel {
          font-size: 12.5px;
          font-weight: 600;
          color: #374151;
          line-height: 1.3;
        }
        .lty-tstep.pending .lty-tlabel {
          color: #9ca3af;
          font-weight: 500;
        }
        .lty-tsub {
          font-size: 11px;
          color: #6b7280;
          margin-top: 1px;
        }
        .lty-tstep.pending .lty-tsub { color: #9ca3af; }

        /* 2-Column Customer & Delivery Details Grid (Exact Shopify Structure) */
        .lty-details-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 20px 24px;
        }
        .lty-detail-block h3 {
          font-size: 12.5px;
          font-weight: 600;
          color: #6b7280;
          margin: 0 0 5px;
        }
        .lty-detail-block p {
          font-size: 14px;
          color: #111827;
          margin: 0;
          line-height: 1.5;
          word-break: break-word;
        }
        .lty-detail-muted {
          color: #4b5563 !important;
          font-size: 13.5px !important;
        }

        .lty-note-block {
          margin-top: 18px;
          padding: 13px 15px;
          background: #fafafa;
          border: 1px solid #e5e7eb;
          border-left: 3px solid #111827;
          border-radius: 6px;
        }
        .lty-note-block span {
          display: block;
          font-size: 12px;
          font-weight: 600;
          color: #6b7280;
          margin-bottom: 3px;
        }
        .lty-note-block p {
          margin: 0;
          font-size: 13.8px;
          color: #111827;
        }

        /* Bottom Actions & Support */
        .lty-bottom-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 16px;
          margin-top: 22px;
        }
        .lty-help-inline {
          font-size: 13.5px;
          color: #4b5563;
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
        }
        .lty-help-link {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          color: #111827;
          font-weight: 600;
          text-decoration: none;
          padding: 6px 11px;
          border-radius: 7px;
          background: #ffffff;
          border: 1px solid #d1d5db;
          font-size: 13px;
          transition: border-color 0.15s, background 0.15s;
        }
        .lty-help-link:hover {
          border-color: #9ca3af;
          background: #f9fafb;
        }
        .lty-help-link.wa {
          color: #15803d;
          border-color: rgba(21, 128, 61, 0.32);
          background: #f0fdf4;
        }
        .lty-help-link.wa:hover {
          background: #dcfce7;
        }
        .lty-continue-btn {
          background: #111827;
          color: #ffffff;
          border: none;
          border-radius: 8px;
          padding: 12px 22px;
          font-family: inherit;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          transition: background 0.15s;
        }
        .lty-continue-btn:hover {
          background: #1f2937;
        }

        /* Right Column: Authentic Order Summary Sidebar */
        .lty-summary-card {
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 10px;
          padding: 22px;
          position: sticky;
          top: 24px;
        }
        .lty-summary-head {
          font-size: 15px;
          font-weight: 600;
          color: #111827;
          margin: 0 0 16px;
          padding-bottom: 13px;
          border-bottom: 1px solid #e5e7eb;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .lty-summary-date {
          font-size: 12px;
          font-weight: 400;
          color: #6b7280;
        }

        .lty-prod-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 10px 0;
        }
        .lty-prod-thumb-wrap {
          position: relative;
          width: 64px;
          height: 64px;
          flex-shrink: 0;
        }
        .lty-prod-thumb {
          width: 64px;
          height: 64px;
          border-radius: 8px;
          border: 1px solid #e5e7eb;
          background: #f9fafb;
          overflow: hidden;
          display: grid;
          place-items: center;
        }
        .lty-prod-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .lty-prod-fallback {
          font-size: 20px;
          font-weight: 700;
          color: #6b7280;
        }
        .lty-prod-qty-badge {
          position: absolute;
          top: -7px;
          right: -7px;
          min-width: 21px;
          height: 21px;
          padding: 0 6px;
          border-radius: 999px;
          background: #4b5563;
          color: #ffffff;
          font-size: 11.5px;
          font-weight: 600;
          display: grid;
          place-items: center;
          line-height: 1;
        }
        .lty-prod-info {
          flex: 1;
          min-width: 0;
        }
        .lty-prod-name {
          font-size: 14px;
          font-weight: 600;
          color: #111827;
          margin: 0;
          line-height: 1.38;
        }
        .lty-prod-variant {
          font-size: 12.5px;
          color: #6b7280;
          margin: 3px 0 0;
        }
        .lty-prod-price {
          font-size: 14.5px;
          font-weight: 600;
          color: #111827;
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }

        .lty-calc {
          margin-top: 14px;
          padding-top: 14px;
          border-top: 1px solid #e5e7eb;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .lty-calc-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 13.8px;
          color: #4b5563;
          font-variant-numeric: tabular-nums;
        }
        .lty-calc-row span:last-child {
          color: #111827;
          font-weight: 500;
        }
        .lty-calc-row.green span:last-child {
          color: #15803d;
          font-weight: 600;
        }
        .lty-calc-total {
          margin-top: 12px;
          padding-top: 14px;
          border-top: 1px solid #e5e7eb;
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          font-variant-numeric: tabular-nums;
        }
        .lty-calc-total-lbl {
          font-size: 15.5px;
          font-weight: 700;
          color: #111827;
        }
        .lty-calc-total-val {
          display: flex;
          align-items: baseline;
          gap: 6px;
        }
        .lty-calc-currency {
          font-size: 12px;
          color: #6b7280;
          font-weight: 500;
        }
        .lty-calc-amount {
          font-size: 21px;
          font-weight: 700;
          color: #111827;
        }

        .lty-cod-foot {
          margin-top: 14px;
          padding: 11px 13px;
          border-radius: 8px;
          background: #f9fafb;
          border: 1px solid #e5e7eb;
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 13px;
          color: #374151;
        }
        .lty-cod-foot strong {
          color: #111827;
          font-weight: 600;
        }

        @media (max-width: 860px) {
          .lty-main {
            grid-template-columns: 1fr;
            gap: 20px;
            padding: 22px 16px 48px;
          }
          .lty-summary-card {
            position: static;
          }
        }
        @media (max-width: 560px) {
          .lty-header-inner { padding: 13px 16px; }
          .lty-box-pad { padding: 16px; }
          .lty-summary-card { padding: 16px; }
          .lty-details-grid { grid-template-columns: 1fr; gap: 14px; }
          .lty-title { font-size: 19px; }
          .lty-tlabel { font-size: 11.5px; }
          .lty-tsub { display: none; }
          .lty-bottom-bar { flex-direction: column; align-items: stretch; }
          .lty-continue-btn { justify-content: center; width: 100%; }
        }
        @media print {
          .lty-print-btn, .lty-bottom-bar, .lty-copy-inline { display: none !important; }
          .lty-page { background: #ffffff !important; }
          .lty-main { grid-template-columns: 1fr 0.85fr !important; padding: 16px 0 !important; }
        }
      `}</style>

      {/* Store Header */}
      <header className="lty-header">
        <div className="lty-header-inner">
          <a
            href={cleanSlug ? `/page/${cleanSlug}` : '/'}
            onClick={(e) => {
              e.preventDefault();
              if (cleanSlug) go(`page/${cleanSlug}`);
              else go('');
            }}
            className="lty-brand-link"
          >
            {storeLogo && !logoFailed ? (
              <img
                src={storeLogo}
                alt={storeBrand}
                className="lty-brand-logo"
                onError={() => setLogoFailed(true)}
              />
            ) : (
              <span className="lty-brand-text">{storeBrand}</span>
            )}
          </a>

          <div className="lty-header-right">
            <button type="button" className="lty-print-btn" onClick={() => window.print()}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 6 2 18 2 18 9" />
                <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                <rect x="6" y="14" width="12" height="8" />
              </svg>
              <span>ইনভয়েস প্রিন্ট</span>
            </button>
          </div>
        </div>
      </header>

      <main className="lty-main">
        {/* LEFT COLUMN */}
        <div>
          {/* Authentic Left-Aligned Check + Order Number */}
          <div className="lty-confirm-head">
            <div className="lty-check-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div>
              <div className="lty-order-ref">
                <span>অর্ডার নম্বর <strong>#{currentOrderId}</strong></span>
                <button type="button" className="lty-copy-inline" onClick={handleCopy}>
                  {copied ? 'কপি হয়েছে' : 'কপি'}
                </button>
              </div>
              <h1 className="lty-title">
                ধন্যবাদ{firstName ? `, ${firstName}` : ''}!
              </h1>
            </div>
          </div>

          {/* Box 1: Order Status & Connected Delivery Progress */}
          <div className="lty-box">
            <div className="lty-box-pad">
              <h2 className="lty-box-title">আপনার অর্ডারটি নিশ্চিত করা হয়েছে</h2>
              <p className="lty-box-desc">
                আমরা আপনার অর্ডারটি পেয়েছি এবং প্যাকিংয়ের জন্য প্রস্তুত করছি। সম্ভাব্য ডেলিভারি: <strong style={{ color: '#111827' }}>{deliveryEtaBn}</strong>।
              </p>

              <div className="lty-track">
                <div className="lty-track-bar">
                  <div className="lty-track-line">
                    <div className="lty-track-line-fill" />
                  </div>
                  <div className="lty-tstep done">
                    <div className="lty-tdot">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                    <div className="lty-tlabel">অর্ডার গৃহীত</div>
                    <div className="lty-tsub">সম্পন্ন</div>
                  </div>
                  <div className="lty-tstep current">
                    <div className="lty-tdot" />
                    <div className="lty-tlabel">প্রস্তুত হচ্ছে</div>
                    <div className="lty-tsub">চলমান</div>
                  </div>
                  <div className="lty-tstep pending">
                    <div className="lty-tdot" />
                    <div className="lty-tlabel">কুরিয়ারে প্রেরণ</div>
                    <div className="lty-tsub">অপেক্ষমাণ</div>
                  </div>
                  <div className="lty-tstep pending">
                    <div className="lty-tdot" />
                    <div className="lty-tlabel">ডেলিভারি</div>
                    <div className="lty-tsub">{isInsideDhaka ? '২৪ ঘণ্টা' : '২–৩ দিন'}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Box 2: Customer & Shipping Information */}
          <div className="lty-box">
            <div className="lty-box-pad">
              <h2 className="lty-box-title" style={{ marginBottom: 16 }}>অর্ডারের বিবরণ</h2>

              <div className="lty-details-grid">
                <div className="lty-detail-block">
                  <h3>গ্রাহকের তথ্য</h3>
                  <p>{order?.name || 'গ্রাহক'}</p>
                  {order?.phone && (
                    <p className="lty-detail-muted" style={{ fontFamily: 'ui-monospace, monospace', marginTop: 2 }}>
                      {order.phone}
                    </p>
                  )}
                </div>

                <div className="lty-detail-block">
                  <h3>পেমেন্ট পদ্ধতি</h3>
                  <p>
                    {advancePaid > 0 ? 'আংশিক অগ্রিম + ক্যাশ অন ডেলিভারি' : 'ক্যাশ অন ডেলিভারি (COD)'} — <strong>{fmtTakaBn(codDue)}</strong>
                  </p>
                  <p className="lty-detail-muted">পণ্য হাতে পেয়ে পরিশোধযোগ্য</p>
                </div>

                <div className="lty-detail-block">
                  <h3>ডেলিভারি ঠিকানা</h3>
                  <p>{order?.address || 'ঠিকানা গৃহীত হয়েছে'}</p>
                  <p className="lty-detail-muted">
                    {order?.district
                      ? `${order.district} (${isInsideDhaka ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে'})`
                      : (isInsideDhaka ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে')}
                  </p>
                </div>

                <div className="lty-detail-block">
                  <h3>ডেলিভারি মাধ্যম</h3>
                  <p>হোম ডেলিভারি ({shippingCharge === 0 ? 'ফ্রি ডেলিভারি' : fmtTakaBn(shippingCharge)})</p>
                  <p className="lty-detail-muted">{deliveryEtaBn}</p>
                </div>
              </div>

              {giftNote && (
                <div className="lty-note-block">
                  <span>গিফট উইশ কার্ড নোট</span>
                  <p>{giftNote}</p>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Support & Return Row */}
          <div className="lty-bottom-bar">
            <div className="lty-help-inline">
              <span>সহায়তা প্রয়োজন?</span>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="lty-help-link wa">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M20.52 3.48A11.82 11.82 0 0 0 12.04 0C5.5 0 .18 5.32.18 11.86c0 2.09.55 4.13 1.59 5.93L0 24l6.38-1.67a11.84 11.84 0 0 0 5.66 1.44h.01c6.54 0 11.86-5.32 11.86-11.86 0-3.17-1.23-6.15-3.39-8.43ZM12.05 21.77h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.79.99 1.01-3.69-.24-.38a9.85 9.85 0 0 1-1.51-5.24c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.91-9.88 9.91Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
                </svg>
                <span>WhatsApp</span>
              </a>
              <a href={`tel:${telPhone}`} data-direct-tel="1" className="lty-help-link">
                <svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
                <span>{displayPhone}</span>
              </a>
            </div>

            <button
              type="button"
              className="lty-continue-btn"
              onClick={() => {
                if (cleanSlug) go(`page/${cleanSlug}`);
                else go('');
              }}
            >
              <span>কেনাকাটা চালিয়ে যান</span>
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Sticky Order Summary Invoice */}
        <aside className="lty-summary-card" aria-label="অর্ডার সামারি">
          <div className="lty-summary-head">
            <span>অর্ডার সামারি</span>
            <span className="lty-summary-date">{formattedOrderDate}</span>
          </div>

          {loadingOrder ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: '#6b7280', fontSize: 13.5 }}>
              লোড হচ্ছে...
            </div>
          ) : (
            <>
              {itemsList.map((item, idx) => {
                const title = item.name || item.title || landingTitle || 'প্রোডাক্ট';
                const imgSrc = item.image || landingImage || '';
                const price = Number(item.price) || landingPrice;
                const qty = Math.max(1, Number(item.qty) || 1);
                const variantLine = [item.color, item.size].filter(Boolean).join(' / ');
                return (
                  <div className="lty-prod-row" key={item.id || idx}>
                    <div className="lty-prod-thumb-wrap">
                      <div className="lty-prod-thumb">
                        {imgSrc ? (
                          <img src={imgSrc} alt={title} />
                        ) : (
                          <span className="lty-prod-fallback">{title.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <span className="lty-prod-qty-badge">{qty}</span>
                    </div>
                    <div className="lty-prod-info">
                      <p className="lty-prod-name">{title}</p>
                      {variantLine && <p className="lty-prod-variant">{variantLine}</p>}
                    </div>
                    <div className="lty-prod-price">{fmtTakaBn(price * qty)}</div>
                  </div>
                );
              })}

              <div className="lty-calc">
                <div className="lty-calc-row">
                  <span>সাবটোটাল</span>
                  <span>{fmtTakaBn(subtotal)}</span>
                </div>
                {discount > 0 && (
                  <div className="lty-calc-row green">
                    <span>ডিসকাউন্ট</span>
                    <span>-{fmtTakaBn(discount)}</span>
                  </div>
                )}
                <div className={`lty-calc-row ${shippingCharge === 0 ? 'green' : ''}`}>
                  <span>ডেলিভারি চার্জ</span>
                  <span>{shippingCharge === 0 ? 'ফ্রি' : fmtTakaBn(shippingCharge)}</span>
                </div>
                {advancePaid > 0 && (
                  <div className="lty-calc-row green">
                    <span>অগ্রিম পরিশোধ</span>
                    <span>-{fmtTakaBn(advancePaid)}</span>
                  </div>
                )}
              </div>

              <div className="lty-calc-total">
                <span className="lty-calc-total-lbl">সর্বমোট</span>
                <div className="lty-calc-total-val">
                  <span className="lty-calc-currency">BDT</span>
                  <span className="lty-calc-amount">{fmtTakaBn(totalAmount)}</span>
                </div>
              </div>

              <div className="lty-cod-foot">
                <span>ডেলিভারির সময় প্রদেয়</span>
                <strong>{fmtTakaBn(codDue)}</strong>
              </div>
            </>
          )}
        </aside>
      </main>
    </div>
  );
}
