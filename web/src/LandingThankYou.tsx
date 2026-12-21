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
  const cleaned = String(rawNote)
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/^গিফট নোট:\s*/i, '')
    .trim();
  return cleaned;
}

export function LandingThankYou({ slug }: { slug: string }) {
  const [order, setOrder] = useState<OrderData | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [toastShow, setToastShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [storeWa, setStoreWa] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [storeBrand, setStoreBrand] = useState(() => {
    const h = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    if (h.includes('secrate')) return 'SECRATE';
    if (h.includes('metrroma') || h.includes('metromaa')) return 'METRROMA';
    if (h.includes('timingboost')) return 'TimeBoost';
    return 'Store';
  });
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

  // Scroll to top immediately when Thank-You page opens
  useEffect(() => {
    try { window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }); } catch (_) { window.scrollTo(0, 0); }
  }, []);

  // 1. Load order info from sessionStorage immediately (0ms), AND enrich from public API if direct link or missing fields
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

  // 2. Fetch slim landing metadata (1 KB instead of 121 KB!) + store settings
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
        if (s.fbPixelId && !(window as any).__LANDING_TRACKING__?.hasCustomTracking) {
          initFB(String(s.fbPixelId).trim());
        }
        const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
        if (host.includes('secrate')) setStoreBrand('SECRATE');
        else if (host.includes('metrroma') || host.includes('metromaa')) setStoreBrand('METRROMA');
        else if (host.includes('timingboost')) setStoreBrand('TimeBoost');
        else if (s.storeName && s.storeName !== 'dot.' && s.storeName !== 'Dot Store') setStoreBrand(s.storeName);
      })
      .catch(() => {});
  }, [cleanSlug]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setToastShow(true);
    setTimeout(() => setToastShow(false), 2400);
  };

  const currentOrderId = order?.id || orderIdFromUrl || 'DOT-PENDING';

  const handleCopy = () => {
    const textToCopy = currentOrderId.startsWith('#') ? currentOrderId : `#${currentOrderId}`;
    const done = () => {
      setCopied(true);
      showToast('অর্ডার আইডি কপি হয়েছে: ' + textToCopy);
      setTimeout(() => setCopied(false), 2000);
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
    if (isInsideDhaka) {
      return `আগামীকাল (${fmt(1)}) · ২৪ ঘণ্টার মধ্যে`;
    }
    return `${fmt(2)} – ${fmt(3)} (২–৩ দিনের মধ্যে)`;
  }, [isInsideDhaka]);

  const formattedOrderDate = useMemo(() => {
    const dt = order?.createdAt ? new Date(order.createdAt) : new Date();
    if (isNaN(dt.getTime())) return 'আজ';
    const day = toBn(dt.getDate());
    const month = BN_MONTHS[dt.getMonth()];
    const year = toBn(dt.getFullYear());
    const timeStr = dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    return `${day} ${month} ${year}, ${timeStr}`;
  }, [order?.createdAt]);

  const itemsList: OrderItem[] = useMemo(() => {
    if (order && Array.isArray(order.items) && order.items.length > 0) {
      return order.items;
    }
    return [
      {
        id: cleanSlug || 'item-1',
        name: landingTitle || 'প্রিমিয়াম গিফট অর্ডার',
        title: landingTitle || 'প্রিমিয়াম গিফট অর্ডার',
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

  // 3. Guaranteed Deduplicated Purchase Event on Thank-You Page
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
    `আসসালামু আলাইকুম, আমার অর্ডার আইডি #${currentOrderId} (${fmtTakaBn(totalAmount)}) — অর্ডারটি সম্পর্কে কথা বলতে চাচ্ছি।`
  )}`;

  return (
    <div key="lty-page" translate="no" className="lty-page notranslate">
      <style>{`
        .lty-page {
          --lty-bg: #fdf8f6;
          --lty-surface: #ffffff;
          --lty-soft: #faf0f2;
          --lty-ink: #241319;
          --lty-muted: #644d55;
          --lty-faint: #937b83;
          --lty-line: rgba(136, 19, 55, 0.13);
          --lty-line-strong: rgba(136, 19, 55, 0.25);
          --lty-wine: #881337;
          --lty-wine-bright: #be123c;
          --lty-wine-deep: #590c24;
          --lty-gold: #b48232;
          --lty-gold-soft: #fbf4e6;
          --lty-green: #15803d;
          --lty-green-bg: #eaf6ee;
          min-height: 100vh;
          background:
            radial-gradient(circle at 12% 4%, rgba(190, 18, 60, 0.06), transparent 36%),
            radial-gradient(circle at 88% 8%, rgba(180, 130, 50, 0.09), transparent 36%),
            var(--lty-bg);
          color: var(--lty-ink);
          font-family: 'Noto Sans Bengali', 'Hind Siliguri', system-ui, -apple-system, sans-serif;
          -webkit-font-smoothing: antialiased;
          line-height: 1.6;
          padding-bottom: 54px;
          box-sizing: border-box;
        }
        .lty-page *, .lty-page *::before, .lty-page *::after {
          box-sizing: border-box;
        }
        .lty-topbar {
          background: rgba(255, 255, 255, 0.92);
          backdrop-filter: blur(12px);
          border-bottom: 1px solid var(--lty-line);
          padding: 13px 20px;
        }
        .lty-topbar-inner {
          max-width: 980px;
          margin: 0 auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .lty-brand {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 22px;
          font-weight: 700;
          letter-spacing: 2.8px;
          color: var(--lty-wine-deep);
          text-decoration: none;
        }
        .lty-top-actions {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .lty-mini-btn {
          background: var(--lty-surface);
          border: 1px solid var(--lty-line-strong);
          color: var(--lty-ink);
          border-radius: 999px;
          padding: 6px 13px;
          font-family: inherit;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: all 0.15s ease;
        }
        .lty-mini-btn:hover {
          border-color: var(--lty-wine);
          color: var(--lty-wine);
        }

        .lty-container {
          max-width: 980px;
          margin: 0 auto;
          padding: 26px 18px 0;
        }

        /* Top Celebration Banner Card */
        .lty-banner {
          background: linear-gradient(145deg, #ffffff 0%, #fff8f9 100%);
          border: 1px solid var(--lty-line);
          border-radius: 22px;
          padding: 28px 26px 24px;
          box-shadow: 0 18px 46px rgba(136, 19, 55, 0.08);
          text-align: center;
          position: relative;
          overflow: hidden;
        }
        .lty-banner::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 4px;
          background: linear-gradient(90deg, var(--lty-wine), var(--lty-gold), var(--lty-green));
        }
        .lty-check-ring {
          width: 66px;
          height: 66px;
          margin: 0 auto 14px;
          border-radius: 50%;
          background: var(--lty-green-bg);
          border: 2px solid rgba(21, 128, 61, 0.25);
          display: grid;
          place-items: center;
          box-shadow: 0 0 0 7px rgba(21, 128, 61, 0.07);
        }
        .lty-check-svg { width: 34px; height: 34px; }
        .lty-check-circle {
          stroke: var(--lty-green);
          stroke-width: 2.5;
          fill: none;
          stroke-dasharray: 166;
          stroke-dashoffset: 166;
          animation: ltyStroke 0.6s cubic-bezier(.65,0,.35,1) forwards;
        }
        .lty-check-mark {
          stroke: var(--lty-green);
          stroke-width: 3.4;
          fill: none;
          stroke-linecap: round;
          stroke-linejoin: round;
          stroke-dasharray: 48;
          stroke-dashoffset: 48;
          animation: ltyStroke 0.4s 0.4s cubic-bezier(.65,0,.35,1) forwards;
        }
        @keyframes ltyStroke { to { stroke-dashoffset: 0; } }

        .lty-status-tag {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: var(--lty-green-bg);
          color: var(--lty-green);
          font-size: 12.5px;
          font-weight: 700;
          padding: 4px 13px;
          border-radius: 999px;
          margin-bottom: 10px;
        }
        .lty-status-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: var(--lty-green);
        }
        .lty-heading {
          font-size: clamp(23px, 3.6vw, 31px);
          font-weight: 700;
          color: var(--lty-ink);
          line-height: 1.32;
          margin: 0 0 8px;
        }
        .lty-subtext {
          font-size: 14.5px;
          color: var(--lty-muted);
          max-width: 580px;
          margin: 0 auto 18px;
        }

        .lty-meta-bar {
          display: inline-flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 10px;
          background: var(--lty-bg);
          border: 1px solid var(--lty-line);
          border-radius: 14px;
          padding: 10px 14px;
        }
        .lty-meta-chip {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 13.5px;
          color: var(--lty-muted);
        }
        .lty-meta-chip strong {
          color: var(--lty-wine-deep);
          font-weight: 700;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 14.5px;
        }
        .lty-copy-btn {
          background: var(--lty-surface);
          border: 1px solid var(--lty-line-strong);
          color: var(--lty-ink);
          border-radius: 8px;
          padding: 4px 10px;
          font-family: inherit;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }
        .lty-copy-btn:hover { background: var(--lty-soft); border-color: var(--lty-wine); }
        .lty-meta-sep { color: var(--lty-line-strong); }

        /* 4-Step Delivery Progress Strip inside Banner */
        .lty-stepper {
          margin-top: 22px;
          padding-top: 20px;
          border-top: 1px dashed var(--lty-line-strong);
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
          position: relative;
        }
        .lty-step {
          text-align: center;
          position: relative;
        }
        .lty-step-dot {
          width: 32px;
          height: 32px;
          margin: 0 auto 7px;
          border-radius: 50%;
          border: 2px solid var(--lty-line-strong);
          background: var(--lty-surface);
          color: var(--lty-faint);
          font-size: 13px;
          font-weight: 700;
          display: grid;
          place-items: center;
        }
        .lty-step.is-done .lty-step-dot {
          background: var(--lty-green);
          border-color: var(--lty-green);
          color: #fff;
        }
        .lty-step.is-active .lty-step-dot {
          background: var(--lty-gold-soft);
          border-color: var(--lty-gold);
          color: var(--lty-wine-deep);
          box-shadow: 0 0 0 4px rgba(180, 130, 50, 0.15);
        }
        .lty-step-title {
          font-size: 13px;
          font-weight: 700;
          color: var(--lty-ink);
          line-height: 1.25;
        }
        .lty-step-sub {
          font-size: 11.5px;
          color: var(--lty-faint);
          margin-top: 2px;
        }

        /* 2-Column Main Receipt Grid */
        .lty-grid {
          margin-top: 20px;
          display: grid;
          grid-template-columns: 1.12fr 0.88fr;
          gap: 20px;
          align-items: start;
        }
        .lty-card {
          background: var(--lty-surface);
          border: 1px solid var(--lty-line);
          border-radius: 20px;
          padding: 22px 22px;
          box-shadow: 0 12px 32px rgba(136, 19, 55, 0.05);
        }
        .lty-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding-bottom: 13px;
          margin-bottom: 14px;
          border-bottom: 1px solid var(--lty-line);
        }
        .lty-card-title {
          font-size: 16.5px;
          font-weight: 700;
          color: var(--lty-wine-deep);
          margin: 0;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .lty-card-pill {
          font-size: 11.5px;
          font-weight: 700;
          padding: 3px 10px;
          border-radius: 999px;
          background: var(--lty-soft);
          color: var(--lty-wine);
        }

        /* Ordered Product Row */
        .lty-item {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 12px 0;
          border-bottom: 1px dashed var(--lty-line);
        }
        .lty-item:first-of-type { padding-top: 2px; }
        .lty-item-img {
          width: 74px;
          height: 74px;
          border-radius: 13px;
          overflow: hidden;
          background: var(--lty-bg);
          border: 1px solid var(--lty-line);
          flex-shrink: 0;
          display: grid;
          place-items: center;
        }
        .lty-item-img img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .lty-item-fallback {
          font-family: 'Cormorant Garamond', serif;
          font-size: 28px;
          font-weight: 700;
          color: var(--lty-wine);
        }
        .lty-item-body { flex: 1; min-width: 0; }
        .lty-item-name {
          font-size: 15px;
          font-weight: 700;
          color: var(--lty-ink);
          line-height: 1.35;
          margin: 0 0 5px;
        }
        .lty-item-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .lty-tag {
          font-size: 12px;
          font-weight: 600;
          color: var(--lty-muted);
          background: var(--lty-bg);
          border: 1px solid var(--lty-line);
          padding: 2px 9px;
          border-radius: 999px;
        }
        .lty-item-price {
          text-align: right;
          flex-shrink: 0;
        }
        .lty-item-price strong {
          display: block;
          font-size: 16.5px;
          font-weight: 700;
          color: var(--lty-wine);
        }
        .lty-item-price small {
          font-size: 12px;
          color: var(--lty-faint);
        }

        /* Bill Summary */
        .lty-totals { padding-top: 14px; }
        .lty-sum-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 5px 0;
          font-size: 14px;
          color: var(--lty-muted);
        }
        .lty-sum-row b { color: var(--lty-ink); font-weight: 600; }
        .lty-sum-row.is-free b { color: var(--lty-green); font-weight: 700; }
        .lty-sum-row.is-disc b { color: var(--lty-green); font-weight: 700; }
        .lty-sum-total {
          margin-top: 10px;
          padding-top: 12px;
          border-top: 1.5px solid var(--lty-line-strong);
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }
        .lty-sum-total-label {
          font-size: 15.5px;
          font-weight: 700;
          color: var(--lty-ink);
        }
        .lty-sum-total-label small {
          display: block;
          font-size: 11.5px;
          font-weight: 500;
          color: var(--lty-faint);
        }
        .lty-sum-total-val {
          font-size: 24px;
          font-weight: 800;
          color: var(--lty-wine);
        }

        .lty-cod-box {
          margin-top: 15px;
          padding: 12px 14px;
          border-radius: 13px;
          background: var(--lty-gold-soft);
          border: 1px solid rgba(180, 130, 50, 0.35);
          font-size: 13.5px;
          color: var(--lty-ink);
          display: flex;
          align-items: flex-start;
          gap: 10px;
          line-height: 1.5;
        }

        /* Customer & Delivery Details Table */
        .lty-info-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .lty-info-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 14px;
          padding-bottom: 10px;
          border-bottom: 1px dashed var(--lty-line);
          font-size: 13.8px;
        }
        .lty-info-row:last-child {
          border-bottom: none;
          padding-bottom: 0;
        }
        .lty-info-key {
          color: var(--lty-faint);
          font-weight: 500;
          flex-shrink: 0;
        }
        .lty-info-val {
          color: var(--lty-ink);
          font-weight: 600;
          text-align: right;
          word-break: break-word;
        }

        /* Gift Wish Card Preview inside Receipt */
        .lty-wish-card {
          margin-top: 15px;
          padding: 14px 16px;
          border-radius: 14px;
          background: linear-gradient(135deg, #241218, #421323);
          border: 1px solid rgba(243, 213, 155, 0.45);
          color: #fdf5e6;
        }
        .lty-wish-kicker {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 11px;
          letter-spacing: 2px;
          text-transform: uppercase;
          color: #f3d59b;
          display: block;
          margin-bottom: 4px;
        }
        .lty-wish-msg {
          font-size: 14px;
          font-style: italic;
          color: #ffffff;
          line-height: 1.5;
        }

        /* Support & Actions Card */
        .lty-support-card {
          margin-top: 16px;
          background: var(--lty-surface);
          border: 1px solid var(--lty-line);
          border-radius: 20px;
          padding: 18px 20px;
        }
        .lty-support-title {
          font-size: 14px;
          font-weight: 700;
          color: var(--lty-ink);
          margin: 0 0 4px;
        }
        .lty-support-sub {
          font-size: 12.8px;
          color: var(--lty-muted);
          margin: 0 0 13px;
        }
        .lty-btn-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .lty-btn {
          min-height: 44px;
          padding: 10px 14px;
          border-radius: 12px;
          font-family: inherit;
          font-size: 13.5px;
          font-weight: 700;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          cursor: pointer;
          transition: transform 0.15s ease, box-shadow 0.15s ease;
          border: 1px solid transparent;
        }
        .lty-btn:hover { transform: translateY(-1px); }
        .lty-btn-wa {
          background: #15803d;
          color: #ffffff;
          box-shadow: 0 8px 18px rgba(21, 128, 61, 0.2);
        }
        .lty-btn-call {
          background: var(--lty-bg);
          border-color: var(--lty-line-strong);
          color: var(--lty-wine-deep);
        }
        .lty-btn-back {
          margin-top: 10px;
          width: 100%;
          background: linear-gradient(135deg, var(--lty-wine), var(--lty-wine-bright));
          color: #ffffff;
          box-shadow: 0 8px 20px rgba(136, 19, 55, 0.2);
        }

        .lty-footer {
          text-align: center;
          margin-top: 26px;
          font-size: 12.5px;
          color: var(--lty-faint);
        }

        .lty-toast {
          position: fixed;
          left: 50%;
          bottom: 22px;
          transform: translate(-50%, 16px);
          background: #241319;
          color: #fff;
          padding: 10px 18px;
          border-radius: 999px;
          font-size: 13px;
          font-weight: 600;
          opacity: 0;
          pointer-events: none;
          transition: 0.25s ease;
          z-index: 999;
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
        }
        .lty-toast.is-open { opacity: 1; transform: translate(-50%, 0); }

        @media (max-width: 820px) {
          .lty-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 560px) {
          .lty-container { padding: 16px 13px 0; }
          .lty-banner { padding: 22px 16px 18px; border-radius: 18px; }
          .lty-card { padding: 18px 16px; border-radius: 17px; }
          .lty-stepper { grid-template-columns: repeat(2, 1fr); gap: 14px 8px; }
          .lty-meta-sep { display: none; }
          .lty-btn-grid { grid-template-columns: 1fr; }
          .lty-info-row { flex-direction: column; gap: 2px; }
          .lty-info-val { text-align: left; }
        }
        @media print {
          .lty-top-actions, .lty-support-card, .lty-copy-btn { display: none !important; }
          .lty-page { background: #fff !important; padding-bottom: 0 !important; }
          .lty-banner, .lty-card { box-shadow: none !important; border: 1px solid #ddd !important; }
        }
      `}</style>

      {/* Top Brand & Print Receipt Header */}
      <div className="lty-topbar">
        <div className="lty-topbar-inner">
          <a
            href={cleanSlug ? `/page/${cleanSlug}` : '/'}
            onClick={(e) => {
              e.preventDefault();
              if (cleanSlug) go(`page/${cleanSlug}`);
              else go('');
            }}
            className="lty-brand"
          >
            {storeBrand}
          </a>
          <div className="lty-top-actions">
            <button type="button" className="lty-mini-btn" onClick={() => window.print()}>
              🖨️ রিসিট প্রিন্ট / সেভ
            </button>
            <button
              type="button"
              className="lty-mini-btn"
              onClick={() => {
                if (cleanSlug) go(`page/${cleanSlug}`);
                else go('');
              }}
            >
              ← পেজে ফিরুন
            </button>
          </div>
        </div>
      </div>

      <main className="lty-container">
        {/* Hero Confirmation Banner */}
        <div className="lty-banner">
          <div className="lty-check-ring" aria-hidden="true">
            <svg className="lty-check-svg" viewBox="0 0 52 52">
              <circle className="lty-check-circle" cx="26" cy="26" r="24" />
              <path className="lty-check-mark" d="M14 27l8 8 16-16" />
            </svg>
          </div>

          <div className="lty-status-tag">
            <span className="lty-status-dot" />
            <span>অর্ডার সফলভাবে সম্পন্ন হয়েছে</span>
          </div>

          <h1 className="lty-heading">
            ধন্যবাদ{order?.name ? `, ${order.name}` : ''}! আপনার অর্ডারটি কনফার্ম হয়েছে
          </h1>
          <p className="lty-subtext">
            আমরা আপনার অর্ডারটি যত্নসহকারে প্রস্তুত করছি। খুব শীঘ্রই আমাদের প্রতিনিধি আপনার নম্বরে কল বা মেসেজ করে ডেলিভারি নিশ্চিত করবেন।
          </p>

          <div className="lty-meta-bar">
            <div className="lty-meta-chip">
              <span>অর্ডার আইডি:</span>
              <strong>#{currentOrderId}</strong>
              <button type="button" className="lty-copy-btn" onClick={handleCopy}>
                {copied ? '✓ কপি হয়েছে' : '📋 কপি'}
              </button>
            </div>
            <span className="lty-meta-sep">|</span>
            <div className="lty-meta-chip">
              <span>সময়:</span>
              <b style={{ color: 'var(--lty-ink)' }}>{formattedOrderDate}</b>
            </div>
          </div>

          {/* 4-Step Delivery Progress */}
          <div className="lty-stepper">
            <div className="lty-step is-done">
              <div className="lty-step-dot">✓</div>
              <div className="lty-step-title">অর্ডার গৃহীত</div>
              <div className="lty-step-sub">সম্পন্ন হয়েছে</div>
            </div>
            <div className="lty-step is-active">
              <div className="lty-step-dot">২</div>
              <div className="lty-step-title">প্যাকিং ও চেকিং</div>
              <div className="lty-step-sub">প্রস্তুত হচ্ছে</div>
            </div>
            <div className="lty-step">
              <div className="lty-step-dot">৩</div>
              <div className="lty-step-title">কুরিয়ারে প্রেরণ</div>
              <div className="lty-step-sub">শীঘ্রই পাঠানো হবে</div>
            </div>
            <div className="lty-step">
              <div className="lty-step-dot">৪</div>
              <div className="lty-step-title">হোম ডেলিভারি</div>
              <div className="lty-step-sub">{isInsideDhaka ? '২৪ ঘণ্টার মধ্যে' : '২–৩ দিনের মধ্যে'}</div>
            </div>
          </div>
        </div>

        {/* 2-Column Detailed Receipt */}
        <div className="lty-grid">
          {/* LEFT: Ordered Product(s) & Invoice Breakdown */}
          <div className="lty-card">
            <div className="lty-card-head">
              <h2 className="lty-card-title">🛍️ অর্ডারকৃত পণ্যের বিবরণ</h2>
              <span className="lty-card-pill">{toBn(itemsList.length)} টি আইটেম</span>
            </div>

            {loadingOrder ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--lty-muted)', fontSize: 14 }}>
                অর্ডারের তথ্য লোড হচ্ছে...
              </div>
            ) : (
              <>
                {itemsList.map((item, idx) => {
                  const title = item.name || item.title || landingTitle || 'প্রিমিয়াম অর্ডার';
                  const imgSrc = item.image || landingImage || '';
                  const price = Number(item.price) || landingPrice;
                  const qty = Math.max(1, Number(item.qty) || 1);
                  const firstChar = title.charAt(0).toUpperCase() || 'M';
                  return (
                    <div className="lty-item" key={item.id || idx}>
                      <div className="lty-item-img">
                        {imgSrc ? (
                          <img src={imgSrc} alt={title} />
                        ) : (
                          <span className="lty-item-fallback">{firstChar}</span>
                        )}
                      </div>
                      <div className="lty-item-body">
                        <h3 className="lty-item-name">{title}</h3>
                        <div className="lty-item-tags">
                          {item.color && <span className="lty-tag">কালার: {item.color}</span>}
                          {item.size && <span className="lty-tag">সাইজ: {item.size}</span>}
                          <span className="lty-tag">পরিমাণ: {toBn(qty)}</span>
                        </div>
                      </div>
                      <div className="lty-item-price">
                        <strong>{fmtTakaBn(price * qty)}</strong>
                        {qty > 1 && <small>{fmtTakaBn(price)} × {toBn(qty)}</small>}
                      </div>
                    </div>
                  );
                })}

                <div className="lty-totals">
                  <div className="lty-sum-row">
                    <span>পণ্যের মূল্য (Subtotal)</span>
                    <b>{fmtTakaBn(subtotal)}</b>
                  </div>
                  {discount > 0 && (
                    <div className="lty-sum-row is-disc">
                      <span>স্পেশাল ডিসকাউন্ট</span>
                      <b>-{fmtTakaBn(discount)}</b>
                    </div>
                  )}
                  <div className={`lty-sum-row ${shippingCharge === 0 ? 'is-free' : ''}`}>
                    <span>ডেলিভারি চার্জ ({isInsideDhaka ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে'})</span>
                    <b>{shippingCharge === 0 ? 'সম্পূর্ণ ফ্রি' : fmtTakaBn(shippingCharge)}</b>
                  </div>
                  {advancePaid > 0 && (
                    <div className="lty-sum-row is-disc">
                      <span>অগ্রিম পরিশোধিত</span>
                      <b>-{fmtTakaBn(advancePaid)}</b>
                    </div>
                  )}

                  <div className="lty-sum-total">
                    <div className="lty-sum-total-label">
                      ডেলিভারির সময় প্রদেয় বিল
                      <small>পণ্য হাতে পেয়ে পরিশোধ করবেন</small>
                    </div>
                    <div className="lty-sum-total-val">{fmtTakaBn(codDue)}</div>
                  </div>
                </div>

                <div className="lty-cod-box">
                  <span style={{ fontSize: 18, lineHeight: 1 }}>🛡️</span>
                  <div>
                    <strong>ক্যাশ অন ডেলিভারি (COD):</strong> পার্সেল হাতে পেয়ে ডেলিভারি ম্যানের সামনে দেখে <strong>{fmtTakaBn(codDue)}</strong> নগদ পরিশোধ করবেন।
                  </div>
                </div>
              </>
            )}
          </div>

          {/* RIGHT: Customer & Delivery Details + Gift Note + Support */}
          <div>
            <div className="lty-card">
              <div className="lty-card-head">
                <h2 className="lty-card-title">📍 ডেলিভারি ও গ্রাহকের তথ্য</h2>
                <span className="lty-card-pill" style={{ background: 'var(--lty-green-bg)', color: 'var(--lty-green)' }}>
                  ভেরিফায়েড
                </span>
              </div>

              <div className="lty-info-list">
                <div className="lty-info-row">
                  <span className="lty-info-key">গ্রাহকের নাম</span>
                  <span className="lty-info-val">{order?.name || 'গ্রাহক'}</span>
                </div>
                <div className="lty-info-row">
                  <span className="lty-info-key">মোবাইল নম্বর</span>
                  <span className="lty-info-val" style={{ fontFamily: 'ui-monospace, monospace' }}>
                    {order?.phone || ' দেওয়া হয়েছে'}
                  </span>
                </div>
                <div className="lty-info-row">
                  <span className="lty-info-key">ডেলিভারি জেলা / জোন</span>
                  <span className="lty-info-val">
                    {order?.district
                      ? `${order.district} (${isInsideDhaka ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে'})`
                      : (isInsideDhaka ? 'ঢাকা (Inside Dhaka)' : 'ঢাকার বাইরে')}
                  </span>
                </div>
                <div className="lty-info-row">
                  <span className="lty-info-key">সম্পূর্ণ ঠিকানা</span>
                  <span className="lty-info-val">{order?.address || 'ঠিকানা গৃহীত হয়েছে'}</span>
                </div>
                <div className="lty-info-row">
                  <span className="lty-info-key">সম্ভাব্য ডেলিভারি</span>
                  <span className="lty-info-val" style={{ color: 'var(--lty-green)' }}>{deliveryEtaBn}</span>
                </div>
                <div className="lty-info-row">
                  <span className="lty-info-key">পেমেন্ট পদ্ধতি</span>
                  <span className="lty-info-val">
                    {advancePaid > 0 ? 'আংশিক অগ্রিম + ক্যাশ অন ডেলিভারি' : 'ক্যাশ অন ডেলিভারি (অগ্রিম ৳০)'}
                  </span>
                </div>
              </div>

              {giftNote && (
                <div className="lty-wish-card">
                  <span className="lty-wish-kicker">{storeBrand} · Complimentary Gift Wish Card</span>
                  <div className="lty-wish-msg">“{giftNote}”</div>
                </div>
              )}
            </div>

            {/* Instant Help & Navigation */}
            <div className="lty-support-card">
              <h3 className="lty-support-title">ঠিকানা বা কালার পরিবর্তন করতে চান?</h3>
              <p className="lty-support-sub">
                পার্সেল কুরিয়ারে দেওয়ার আগে যেকোনো পরিবর্তনের জন্য আমাদের WhatsApp বা হেল্পলাইনে যোগাযোগ করুন:
              </p>
              <div className="lty-btn-grid">
                <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="lty-btn lty-btn-wa">
                  💬 WhatsApp মেসেজ
                </a>
                <a href={`tel:${telPhone}`} data-direct-tel="1" className="lty-btn lty-btn-call">
                  📞 {displayPhone}
                </a>
              </div>
              <button
                type="button"
                className="lty-btn lty-btn-back"
                onClick={() => {
                  if (cleanSlug) go(`page/${cleanSlug}`);
                  else go('');
                }}
              >
                ← প্রোডাক্ট পেজে ফিরে যান
              </button>
            </div>
          </div>
        </div>

        <footer className="lty-footer">
          © {new Date().getFullYear()} <strong style={{ color: 'var(--lty-ink)', letterSpacing: '1.2px' }}>{storeBrand}</strong> · আমাদের সাথে কেনাকাটার জন্য আন্তরিক ধন্যবাদ।
        </footer>
      </main>

      <div className={`lty-toast ${toastShow ? 'is-open' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
