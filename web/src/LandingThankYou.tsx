import { useEffect, useState, useMemo, useRef } from 'react';
import { getSettings } from './api';
import { go } from './cart';
import { ecPurchase, initFB, initTikTok, initGTM, initGA4, initGoogleAds, trackGoogleAdsPurchase, setAllowedLandingPixels } from './analytics';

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
  return { name: 'METRROMA', logo: '/logo_metrroma.png' };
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
    // Ensure premium Bengali & Serif fonts are loaded
    if (typeof document !== 'undefined' && !document.getElementById('lty-premium-fonts')) {
      const link = document.createElement('link');
      link.id = 'lty-premium-fonts';
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=Hind+Siliguri:wght@400;500;600;700&family=Montserrat:wght@500;600;700&display=swap';
      document.head.appendChild(link);
    }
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
  const gadsPurchaseFiredRef = useRef(false);
  const [landingGads, setLandingGads] = useState<{ awId: string; label: string }>(() => {
    const lt = typeof window !== 'undefined' ? (window as any).__LANDING_TRACKING__ : null;
    return {
      awId: String(lt?.googleAdsId || '').trim(),
      label: String(lt?.googleAdsPurchaseLabel || '').trim(),
    };
  });
  const [upsellOffers, setUpsellOffers] = useState<any[]>([]);
  const [addingUpsellId, setAddingUpsellId] = useState('');
  const [upsellNotice, setUpsellNotice] = useState('');
  const [imoCopied, setImoCopied] = useState(false);

  useEffect(() => {
    const oid = orderIdFromUrl || order?.id || '';
    if (!oid) return;
    fetch(`/api/orders/public/${encodeURIComponent(oid)}/upsell-offers`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && d.eligible && Array.isArray(d.offers)) setUpsellOffers(d.offers);
      })
      .catch(() => {});
  }, [orderIdFromUrl, order?.id]);

  const handleAddUpsell = async (offer: any) => {
    const oid = orderIdFromUrl || order?.id || '';
    if (!oid || addingUpsellId) return;
    setAddingUpsellId(offer.offerId);
    try {
      const res = await fetch(`/api/orders/public/${encodeURIComponent(oid)}/upsell`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offerId: offer.offerId, productId: offer.productId }),
      });
      const d = await res.json();
      if (d?.ok && d.order) {
        setOrder((prev) => ({ ...(prev || {}), ...d.order }));
        setUpsellOffers((prev) => prev.filter((x) => x.offerId !== offer.offerId));
        setUpsellNotice(`✓ "${offer.title}" আপনার একই পার্সেলে যোগ হয়েছে (৳০ এক্সট্রা ডেলিভারি)!`);
      }
    } finally {
      setAddingUpsellId('');
    }
  };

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
            if (data.googleAdsId) {
              const awId = String(data.googleAdsId).trim();
              const label = String(data.googleAdsPurchaseLabel || '').trim();
              initGoogleAds(awId);
              setLandingGads({ awId, label });
            }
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
        else if (host.includes('metrroma') || host.includes('metromaa')) setStoreBrand('METRROMA');
        else if (host.includes('timingboost')) setStoreBrand('TimeBoost');
        else if (s.storeName && s.storeName !== 'dot.' && s.storeName !== 'Dot Store') setStoreBrand(s.storeName);
      })
      .catch(() => {});
  }, [cleanSlug]);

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
      ? `আগামীকাল, ${fmt(1)} (২৪ ঘণ্টার মধ্যে)`
      : `${fmt(2)} – ${fmt(3)} (৪৮–৭২ ঘণ্টায়)`;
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

  // 3b. Per-Landing Google Ads Purchase Conversion (isolated per landing page!)
  useEffect(() => {
    const activeOrderId = order?.id || orderIdFromUrl;
    if (!activeOrderId || !landingGads.awId || gadsPurchaseFiredRef.current) return;
    const gKey = `ty_gads_fired_${activeOrderId}_${landingGads.awId}`;
    try {
      if (sessionStorage.getItem(gKey) === '1') {
        gadsPurchaseFiredRef.current = true;
        return;
      }
      sessionStorage.setItem(gKey, '1');
    } catch (_) {}
    gadsPurchaseFiredRef.current = true;
    trackGoogleAdsPurchase({
      awId: landingGads.awId,
      label: landingGads.label,
      value: totalAmount,
      currency: 'BDT',
      transactionId: activeOrderId,
    });
  }, [order, orderIdFromUrl, landingGads, totalAmount]);

  const rawWa = storeWa.replace(/[^0-9]/g, '');
  const cleanWaNumber = rawWa ? (rawWa.startsWith('88') ? rawWa : `88${rawWa}`) : '8801633617136';
  const displayPhone = storePhone || '01633617136';
  const telPhone = (storePhone || '01633617136').replace(/[^0-9+]/g, '');
  const whatsappUrl = `https://wa.me/${cleanWaNumber}?text=${encodeURIComponent(
    `আসসালামু আলাইকুম, আমার অর্ডার নম্বর #${currentOrderId} (${fmtTakaBn(totalAmount)})।`
  )}`;

  const firstName = String(order?.name || '').trim();

  return (
    <div key="lty-page" translate="no" className="lty-page notranslate">
      <style>{`
        .lty-page {
          --lty-bg: #faf6f0;
          --lty-card: #ffffff;
          --lty-ink: #1e1316;
          --lty-muted: #5d4b50;
          --lty-faint: #8c787d;
          --lty-border: rgba(180, 134, 62, 0.22);
          --lty-border-strong: rgba(180, 134, 62, 0.42);
          --lty-velvet: #1b0d12;
          --lty-wine: #7a1632;
          --lty-wine-deep: #4e0c1f;
          --lty-gold: #b8883b;
          --lty-gold-light: #edd294;
          --lty-gold-soft: #fcf6ea;
          --lty-green: #146c43;
          --lty-green-bg: #eaf6ef;
          min-height: 100vh;
          background:
            radial-gradient(circle at 8% 0%, rgba(184, 136, 59, 0.08), transparent 40%),
            radial-gradient(circle at 94% 6%, rgba(122, 22, 50, 0.06), transparent 36%),
            var(--lty-bg);
          color: var(--lty-ink);
          font-family: 'Montserrat', 'Hind Siliguri', system-ui, -apple-system, sans-serif;
          -webkit-font-smoothing: antialiased;
          line-height: 1.6;
          box-sizing: border-box;
        }
        .lty-page *, .lty-page *::before, .lty-page *::after {
          box-sizing: border-box;
        }

        /* Velvet Obsidian & Champagne Gold Header */
        .lty-header {
          background: linear-gradient(135deg, #14090d 0%, #261017 55%, #14090d 100%);
          border-bottom: 1.5px solid rgba(212, 175, 55, 0.35);
          box-shadow: 0 8px 28px rgba(20, 9, 13, 0.16);
        }
        .lty-header-inner {
          max-width: 1100px;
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
          color: #ffffff;
        }
        .lty-brand-logo {
          height: 38px;
          width: auto;
          max-width: 185px;
          object-fit: contain;
          display: block;
          filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.3));
        }
        .lty-brand-text {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 23px;
          font-weight: 700;
          letter-spacing: 3.2px;
          color: var(--lty-gold-light);
        }
        .lty-header-right {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .lty-verified-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 12px;
          border-radius: 999px;
          background: rgba(237, 210, 148, 0.1);
          border: 1px solid rgba(237, 210, 148, 0.28);
          color: var(--lty-gold-light);
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.3px;
        }
        .lty-print-btn {
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.12), rgba(255, 255, 255, 0.05));
          border: 1px solid rgba(237, 210, 148, 0.4);
          color: #fdf6e9;
          border-radius: 10px;
          padding: 8px 15px;
          font-family: inherit;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          transition: all 0.2s ease;
        }
        .lty-print-btn:hover {
          background: rgba(237, 210, 148, 0.18);
          border-color: var(--lty-gold-light);
          transform: translateY(-1px);
        }

        /* Main 2-Column Editorial Grid */
        .lty-main {
          max-width: 1100px;
          margin: 0 auto;
          padding: 30px 24px 64px;
          display: grid;
          grid-template-columns: 1.22fr 0.78fr;
          gap: 26px;
          align-items: start;
        }

        /* Luxury Card Elevation */
        .lty-hero-card, .lty-card {
          background: var(--lty-card);
          border: 1px solid var(--lty-border);
          border-radius: 20px;
          box-shadow:
            0 18px 44px rgba(42, 18, 24, 0.055),
            0 2px 8px rgba(42, 18, 24, 0.025),
            inset 0 1px 0 rgba(255, 255, 255, 0.9);
          margin-bottom: 20px;
          position: relative;
          overflow: hidden;
        }
        .lty-hero-card {
          padding: 28px 28px 24px;
          background: linear-gradient(180deg, #ffffff 0%, #fffcf8 100%);
        }
        .lty-hero-card::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          right: 0;
          height: 3.5px;
          background: linear-gradient(90deg, var(--lty-wine) 0%, var(--lty-gold) 55%, var(--lty-green) 100%);
        }
        .lty-confirm-top {
          display: flex;
          align-items: flex-start;
          gap: 18px;
        }
        .lty-seal-outer {
          width: 56px;
          height: 56px;
          border-radius: 50%;
          padding: 4px;
          background: linear-gradient(135deg, rgba(20, 108, 67, 0.16), rgba(184, 136, 59, 0.22));
          border: 1px solid rgba(184, 136, 59, 0.35);
          flex-shrink: 0;
          display: grid;
          place-items: center;
          box-shadow: 0 8px 20px rgba(20, 108, 67, 0.14);
        }
        .lty-seal-inner {
          width: 100%;
          height: 100%;
          border-radius: 50%;
          background: linear-gradient(135deg, #167a4b, #0f5634);
          color: #ffffff;
          display: grid;
          place-items: center;
        }
        .lty-kicker {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 13.5px;
          font-weight: 700;
          letter-spacing: 2.8px;
          text-transform: uppercase;
          color: #9c6f24;
          display: block;
          margin-bottom: 4px;
        }
        .lty-order-line {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          font-size: 13px;
          color: var(--lty-muted);
          margin-bottom: 6px;
        }
        .lty-order-code {
          font-family: 'Montserrat', ui-monospace, monospace;
          font-weight: 700;
          color: var(--lty-wine-deep);
          background: var(--lty-gold-soft);
          border: 1px solid rgba(184, 136, 59, 0.35);
          padding: 2px 10px;
          border-radius: 7px;
          font-size: 12.5px;
          letter-spacing: 0.7px;
        }
        .lty-copy-btn {
          background: #ffffff;
          border: 1px solid var(--lty-border-strong);
          color: var(--lty-ink);
          border-radius: 7px;
          padding: 3px 10px;
          font-family: inherit;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          transition: all 0.15s;
        }
        .lty-copy-btn:hover {
          border-color: var(--lty-wine);
          color: var(--lty-wine);
          background: #fff9f2;
        }
        .lty-title {
          font-size: clamp(22px, 2.9vw, 28px);
          font-weight: 700;
          color: var(--lty-ink);
          margin: 0 0 6px;
          line-height: 1.28;
          letter-spacing: -0.015em;
        }
        .lty-lead {
          font-size: 14.5px;
          color: var(--lty-muted);
          margin: 0;
        }

        /* Luxury Connected Stepper with Fine Icons */
        .lty-track {
          margin-top: 24px;
          padding-top: 22px;
          border-top: 1px solid var(--lty-border);
        }
        .lty-track-bar {
          position: relative;
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }
        .lty-track-line {
          position: absolute;
          top: 16px;
          left: 12.5%;
          right: 12.5%;
          height: 2px;
          background: #ebe3d6;
          z-index: 0;
        }
        .lty-track-fill {
          width: 34%;
          height: 100%;
          background: linear-gradient(90deg, var(--lty-green), var(--lty-gold));
        }
        .lty-tstep {
          position: relative;
          z-index: 1;
          text-align: center;
        }
        .lty-tdot {
          width: 34px;
          height: 34px;
          margin: 0 auto 8px;
          border-radius: 50%;
          background: #ffffff;
          border: 1.5px solid #ddd2c0;
          display: grid;
          place-items: center;
          color: var(--lty-faint);
          box-shadow: 0 4px 10px rgba(0, 0, 0, 0.04);
        }
        .lty-tstep.done .lty-tdot {
          background: linear-gradient(135deg, #167a4b, #0f5634);
          border-color: #0f5634;
          color: #ffffff;
          box-shadow: 0 6px 14px rgba(20, 108, 67, 0.22);
        }
        .lty-tstep.current .lty-tdot {
          border-color: var(--lty-gold);
          background: linear-gradient(135deg, #fffdf8, #f9ebd2);
          color: var(--lty-wine);
          box-shadow: 0 0 0 5px rgba(184, 136, 59, 0.16);
        }
        .lty-tlabel {
          font-size: 13px;
          font-weight: 700;
          color: var(--lty-ink);
          line-height: 1.25;
        }
        .lty-tstep.pending .lty-tlabel {
          color: var(--lty-faint);
          font-weight: 500;
        }
        .lty-tsub {
          font-size: 11.5px;
          color: var(--lty-muted);
          margin-top: 2px;
        }
        .lty-tstep.pending .lty-tsub { color: var(--lty-faint); }

        /* Details Card */
        .lty-card {
          padding: 24px 28px;
        }
        .lty-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding-bottom: 14px;
          margin-bottom: 20px;
          border-bottom: 1px solid var(--lty-border);
        }
        .lty-card-title {
          font-size: 16px;
          font-weight: 700;
          color: var(--lty-wine-deep);
          margin: 0;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .lty-status-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 600;
          color: var(--lty-green);
          background: var(--lty-green-bg);
          border: 1px solid rgba(20, 108, 67, 0.2);
          padding: 4px 11px;
          border-radius: 999px;
        }
        .lty-status-badge i {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: var(--lty-green);
          display: block;
        }
        .lty-details-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 20px 26px;
        }
        .lty-detail-item {
          display: flex;
          gap: 13px;
          align-items: flex-start;
        }
        .lty-detail-ico {
          width: 38px;
          height: 38px;
          border-radius: 11px;
          background: linear-gradient(135deg, #fffdf9, #f9efe0);
          border: 1px solid rgba(184, 136, 59, 0.32);
          color: var(--lty-wine);
          display: grid;
          place-items: center;
          flex-shrink: 0;
          margin-top: 1px;
          box-shadow: 0 4px 10px rgba(184, 136, 59, 0.08);
        }
        .lty-detail-item h3 {
          font-size: 12px;
          font-weight: 600;
          color: var(--lty-faint);
          margin: 0 0 3px;
        }
        .lty-detail-item p {
          font-size: 14.5px;
          font-weight: 600;
          color: var(--lty-ink);
          margin: 0;
          line-height: 1.45;
          word-break: break-word;
        }
        .lty-detail-sub {
          font-size: 13px !important;
          font-weight: 500 !important;
          color: var(--lty-muted) !important;
          margin-top: 2px !important;
        }

        /* Luxury Gift Card Note */
        .lty-wish-box {
          margin-top: 20px;
          padding: 16px 20px;
          border-radius: 14px;
          background: linear-gradient(135deg, #1b0d12 0%, #3a1220 100%);
          border: 1px solid rgba(237, 210, 148, 0.45);
          color: #f8f2e8;
          box-shadow: 0 10px 26px rgba(27, 13, 18, 0.16);
        }
        .lty-wish-kicker {
          font-family: 'Cormorant Garamond', Georgia, serif;
          font-size: 11.5px;
          letter-spacing: 2.2px;
          text-transform: uppercase;
          color: var(--lty-gold-light);
          display: block;
          margin-bottom: 4px;
        }
        .lty-wish-text {
          font-size: 14.5px;
          font-style: italic;
          margin: 0;
          color: #ffffff;
        }

        /* 3-Point Luxury Assurance Strip */
        .lty-assurance {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 12px;
          margin-bottom: 22px;
        }
        .lty-assure-item {
          background: linear-gradient(180deg, #ffffff 0%, #fffcf7 100%);
          border: 1px solid var(--lty-border);
          border-radius: 14px;
          padding: 13px 14px;
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 13px;
          font-weight: 600;
          color: var(--lty-ink);
          box-shadow: 0 6px 18px rgba(42, 18, 24, 0.03);
        }
        .lty-assure-ico {
          width: 30px;
          height: 30px;
          border-radius: 9px;
          background: var(--lty-gold-soft);
          border: 1px solid rgba(184, 136, 59, 0.28);
          color: var(--lty-gold);
          display: grid;
          place-items: center;
          flex-shrink: 0;
        }

        /* Bottom Support & Return Bar */
        .lty-bottom-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
        }
        .lty-help-group {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 7px;
          font-size: 12.5px;
          color: var(--lty-muted);
          font-weight: 500;
        }
        .lty-help-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 11px;
          border-radius: 9px;
          font-size: 12.5px;
          font-weight: 600;
          text-decoration: none;
          background: #ffffff;
          border: 1px solid var(--lty-border-strong);
          color: var(--lty-ink);
          transition: all 0.18s ease;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.03);
        }
        .lty-help-btn:hover {
          border-color: var(--lty-wine);
          color: var(--lty-wine);
          transform: translateY(-1px);
        }
        .lty-help-btn.wa {
          background: linear-gradient(135deg, #167a4b, #115e39);
          border-color: #115e39;
          color: #ffffff;
          box-shadow: 0 6px 16px rgba(20, 108, 67, 0.22);
        }
        .lty-help-btn.wa:hover {
          color: #ffffff;
          filter: brightness(1.06);
        }
        .lty-continue-btn {
          background: linear-gradient(135deg, #1b0d12 0%, #3a1220 100%);
          color: var(--lty-gold-light);
          border: 1px solid rgba(212, 175, 55, 0.45);
          border-radius: 10px;
          padding: 9px 17px;
          font-family: inherit;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          box-shadow: 0 8px 22px rgba(27, 13, 18, 0.18);
          transition: all 0.2s ease;
        }
        .lty-continue-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 12px 26px rgba(122, 22, 50, 0.26);
        }

        /* Right Column: Boutique Invoice Card */
        .lty-invoice {
          background: var(--lty-card);
          border: 1px solid var(--lty-border-strong);
          border-radius: 20px;
          overflow: hidden;
          box-shadow:
            0 20px 48px rgba(42, 18, 24, 0.075),
            0 3px 10px rgba(42, 18, 24, 0.03);
          position: sticky;
          top: 24px;
        }
        .lty-invoice-top {
          padding: 18px 24px;
          background: linear-gradient(180deg, #fffdf9 0%, #faf2e6 100%);
          border-bottom: 1px solid var(--lty-border);
          display: flex;
          justify-content: space-between;
          align-items: baseline;
        }
        .lty-invoice-top h2 {
          font-size: 16.5px;
          font-weight: 700;
          margin: 0;
          color: var(--lty-wine-deep);
        }
        .lty-invoice-date {
          font-size: 12px;
          font-weight: 500;
          color: var(--lty-muted);
        }
        .lty-invoice-body {
          padding: 20px 24px 24px;
        }

        .lty-prod-row {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 4px 0 16px;
        }
        .lty-thumb-wrap {
          position: relative;
          width: 72px;
          height: 72px;
          flex-shrink: 0;
        }
        .lty-thumb {
          width: 72px;
          height: 72px;
          border-radius: 13px;
          border: 1.5px solid rgba(184, 136, 59, 0.35);
          background: var(--lty-bg);
          overflow: hidden;
          display: grid;
          place-items: center;
          box-shadow: 0 6px 14px rgba(0, 0, 0, 0.06);
        }
        .lty-thumb img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .lty-qty-pill {
          position: absolute;
          top: -7px;
          right: -7px;
          min-width: 23px;
          height: 23px;
          padding: 0 6px;
          border-radius: 999px;
          background: linear-gradient(135deg, var(--lty-wine), var(--lty-wine-deep));
          border: 1.5px solid #ffffff;
          color: var(--lty-gold-light);
          font-size: 11.5px;
          font-weight: 700;
          display: grid;
          place-items: center;
          box-shadow: 0 3px 8px rgba(122, 22, 50, 0.25);
        }
        .lty-prod-info { flex: 1; min-width: 0; }
        .lty-prod-name {
          font-size: 14.5px;
          font-weight: 600;
          color: var(--lty-ink);
          margin: 0 0 5px;
          line-height: 1.38;
        }
        .lty-variant-tag {
          display: inline-block;
          font-family: 'Montserrat', 'Hind Siliguri', sans-serif;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.45px;
          color: var(--lty-wine);
          background: rgba(122, 22, 50, 0.07);
          border: 1px solid rgba(122, 22, 50, 0.14);
          padding: 2px 10px;
          border-radius: 999px;
        }
        .lty-prod-price {
          font-size: 15.5px;
          font-weight: 700;
          color: var(--lty-ink);
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }

        .lty-calc {
          padding: 15px 0;
          border-top: 1px dashed var(--lty-border-strong);
          border-bottom: 1px solid var(--lty-border);
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .lty-calc-row {
          display: flex;
          justify-content: space-between;
          font-size: 14px;
          color: var(--lty-muted);
          font-variant-numeric: tabular-nums;
        }
        .lty-calc-row span:last-child {
          color: var(--lty-ink);
          font-weight: 600;
        }
        .lty-calc-row.green span:last-child {
          color: var(--lty-green);
        }

        .lty-total-row {
          padding-top: 15px;
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          font-variant-numeric: tabular-nums;
        }
        .lty-total-label {
          font-size: 15.5px;
          font-weight: 700;
          color: var(--lty-ink);
        }
        .lty-total-amount {
          font-size: 25px;
          font-weight: 700;
          color: var(--lty-wine);
        }

        .lty-cod-callout {
          margin-top: 16px;
          padding: 13px 16px;
          border-radius: 12px;
          background: linear-gradient(135deg, #1b0d12 0%, #34111d 100%);
          border: 1px solid rgba(237, 210, 148, 0.4);
          color: #f6efe2;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          font-size: 13px;
        }
        .lty-cod-callout span {
          display: inline-flex;
          align-items: center;
          gap: 7px;
        }
        .lty-cod-callout strong {
          color: var(--lty-gold-light);
          font-size: 17px;
          font-weight: 700;
        }

        @media (max-width: 860px) {
          .lty-main {
            grid-template-columns: 1fr;
            gap: 20px;
            padding: 20px 16px 48px;
          }
          .lty-invoice { position: static; }
        }
        @media (max-width: 600px) {
          .lty-header-inner { padding: 12px 16px; }
          .lty-verified-pill { display: none; }
          .lty-hero-card, .lty-card { padding: 20px 16px; border-radius: 16px; }
          .lty-invoice-top, .lty-invoice-body { padding-left: 16px; padding-right: 16px; }
          .lty-details-grid, .lty-assurance { grid-template-columns: 1fr; gap: 12px; }
          .lty-tlabel { font-size: 11.5px; }
          .lty-tsub { display: none; }
          .lty-bottom-bar { flex-direction: column; align-items: stretch; }
          .lty-continue-btn { justify-content: center; width: 100%; }
        }
        @media print {
          .lty-print-btn, .lty-bottom-bar, .lty-copy-btn { display: none !important; }
          .lty-page { background: #ffffff !important; }
          .lty-header { background: #ffffff !important; border-bottom: 1px solid #ddd !important; }
          .lty-main { grid-template-columns: 1fr 0.85fr !important; padding: 16px 0 !important; }
        }
      `}</style>

      {/* Velvet Obsidian Header */}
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
            <span className="lty-verified-pill">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
              <span>অফিশিয়াল অর্ডার রিসিট</span>
            </span>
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
          {/* Confirmation Hero + Luxury Stepper */}
          <div className="lty-hero-card">
            <div className="lty-confirm-top">
              <div className="lty-seal-outer" aria-hidden="true">
                <div className="lty-seal-inner">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <span className="lty-kicker">Order Confirmation</span>
                <div className="lty-order-line">
                  <span>অর্ডার আইডি:</span>
                  <span className="lty-order-code">#{currentOrderId}</span>
                  <button type="button" className="lty-copy-btn" onClick={handleCopy}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                    <span>{copied ? 'কপি হয়েছে' : 'কপি'}</span>
                  </button>
                </div>
                <h1 className="lty-title">
                  ধন্যবাদ{firstName ? `, ${firstName}` : ''}! আপনার অর্ডারটি কনফার্ম হয়েছে
                </h1>
                <p className="lty-lead">
                  আমরা আপনার পার্সেলটি যত্নসহকারে প্যাকিংয়ের জন্য প্রস্তুত করছি। সম্ভাব্য ডেলিভারি: <strong style={{ color: 'var(--lty-wine-deep)' }}>{deliveryEtaBn}</strong>।
                </p>
              </div>
            </div>

            <div className="lty-track">
              <div className="lty-track-bar">
                <div className="lty-track-line">
                  <div className="lty-track-fill" />
                </div>
                <div className="lty-tstep done">
                  <div className="lty-tdot">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
                  </div>
                  <div className="lty-tlabel">অর্ডার গৃহীত</div>
                  <div className="lty-tsub">সম্পন্ন হয়েছে</div>
                </div>
                <div className="lty-tstep current">
                  <div className="lty-tdot">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" /></svg>
                  </div>
                  <div className="lty-tlabel">প্যাকিং ও চেকিং</div>
                  <div className="lty-tsub">প্রস্তুত হচ্ছে</div>
                </div>
                <div className="lty-tstep pending">
                  <div className="lty-tdot">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="3" width="15" height="13" /><polygon points="16 8 20 8 23 11 23 16 16 16 16 8" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></svg>
                  </div>
                  <div className="lty-tlabel">কুরিয়ারে প্রেরণ</div>
                  <div className="lty-tsub">অপেক্ষমাণ</div>
                </div>
                <div className="lty-tstep pending">
                  <div className="lty-tdot">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
                  </div>
                  <div className="lty-tlabel">হোম ডেলিভারি</div>
                  <div className="lty-tsub">{isInsideDhaka ? '২৪ ঘণ্টায়' : '২–৩ দিনে'}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Customer & Delivery Details Card */}
          <div className="lty-card">
            <div className="lty-card-head">
              <h2 className="lty-card-title">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--lty-gold)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>
                <span>গ্রাহক ও ডেলিভারির বিবরণ</span>
              </h2>
              <span className="lty-status-badge"><i /> ভেরিফায়েড অর্ডার</span>
            </div>

            <div className="lty-details-grid">
              <div className="lty-detail-item">
                <div className="lty-detail-ico" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </div>
                <div>
                  <h3>গ্রাহকের নাম ও নম্বর</h3>
                  <p>{order?.name || 'গ্রাহক'}</p>
                  {order?.phone && (
                    <p className="lty-detail-sub" style={{ fontFamily: "'Montserrat', ui-monospace, monospace", letterSpacing: '0.4px' }}>{order.phone}</p>
                  )}
                </div>
              </div>

              <div className="lty-detail-item">
                <div className="lty-detail-ico" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="6" width="20" height="12" rx="2" />
                    <circle cx="12" cy="12" r="2.2" />
                    <path d="M6 12h.01M18 12h.01" />
                  </svg>
                </div>
                <div>
                  <h3>পেমেন্ট পদ্ধতি</h3>
                  <p>{advancePaid > 0 ? 'আংশিক অগ্রিম + COD' : 'ক্যাশ অন ডেলিভারি (COD)'}</p>
                  <p className="lty-detail-sub">হাতে পেয়ে {fmtTakaBn(codDue)} পরিশোধযোগ্য</p>
                </div>
              </div>

              <div className="lty-detail-item">
                <div className="lty-detail-ico" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                </div>
                <div>
                  <h3>ডেলিভারি ঠিকানা</h3>
                  <p>{order?.address || 'ঠিকানা গৃহীত হয়েছে'}</p>
                  <p className="lty-detail-sub">
                    {order?.district
                      ? `${order.district} (${isInsideDhaka ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে'})`
                      : (isInsideDhaka ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে')}
                  </p>
                </div>
              </div>

              <div className="lty-detail-item">
                <div className="lty-detail-ico" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="1" y="3" width="15" height="13" />
                    <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                    <circle cx="5.5" cy="18.5" r="2.5" />
                    <circle cx="18.5" cy="18.5" r="2.5" />
                  </svg>
                </div>
                <div>
                  <h3>ডেলিভারি ও সময়</h3>
                  <p>{deliveryEtaBn}</p>
                  <p className="lty-detail-sub">
                    হোম ডেলিভারি ({shippingCharge === 0 ? 'সম্পূর্ণ ফ্রি' : fmtTakaBn(shippingCharge)})
                  </p>
                </div>
              </div>
            </div>

            {giftNote && (
              <div className="lty-wish-box">
                <span className="lty-wish-kicker">{storeBrand} · Complimentary Gift Wish Card</span>
                <p className="lty-wish-text">“{giftNote}”</p>
              </div>
            )}
          </div>

          {/* 1-Click Same-Parcel Post-Purchase Upsell */}
          {(upsellOffers.length > 0 || upsellNotice) && (
            <div style={{ marginTop: 18, background: 'linear-gradient(135deg, #fffdf9, #fdf5e7)', border: '1.5px solid rgba(184,136,59,0.45)', borderRadius: 16, padding: '18px 20px', boxShadow: '0 10px 28px rgba(107,18,48,0.06)' }}>
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#8b5e1a' }}>
                  EXCLUSIVE SAME-PARCEL OFFER
                </span>
                <h3 style={{ margin: '3px 0 0', fontSize: 16.5, fontWeight: 700, color: '#2b121b' }}>
                  একই পার্সেলে যোগ করুন — কোনো এক্সট্রা ডেলিভারি চার্জ নেই!
                </h3>
              </div>
              {upsellNotice && (
                <div style={{ padding: '10px 14px', borderRadius: 10, background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', fontSize: 13.5, fontWeight: 700, marginBottom: upsellOffers.length > 0 ? 12 : 0 }}>
                  {upsellNotice}
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {upsellOffers.map((of) => (
                  <div key={of.offerId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, background: '#ffffff', border: '1px solid #eadcc6', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                      {of.image && <img src={of.image} alt={of.title} style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }} />}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#0f766e' }}>{of.badge}</div>
                        <div style={{ fontSize: 14.5, fontWeight: 700, color: '#1f161b' }}>{of.title}</div>
                        <div style={{ fontSize: 13.5, marginTop: 2 }}>
                          <strong style={{ color: '#6b1230' }}>{fmtTakaBn(of.specialPrice)}</strong>{' '}
                          <span style={{ textDecoration: 'line-through', color: '#9ca3af', fontSize: 12 }}>{fmtTakaBn(of.originalPrice)}</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={addingUpsellId === of.offerId}
                      onClick={() => handleAddUpsell(of)}
                      style={{ padding: '9px 16px', borderRadius: 10, background: 'linear-gradient(135deg, #6b1230, #4a0a20)', color: '#fff', border: 'none', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}
                    >
                      {addingUpsellId === of.offerId ? 'যোগ হচ্ছে...' : '+ ১ ক্লিকে যোগ করুন'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3-Point Luxury Assurance */}
          <div className="lty-assurance">
            <div className="lty-assure-item">
              <div className="lty-assure-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
              </div>
              <span>১০০% অরিজিনাল পণ্য</span>
            </div>
            <div className="lty-assure-item">
              <div className="lty-assure-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="20 12 20 22 4 22 4 12" /><rect x="2" y="7" width="20" height="5" /><line x1="12" y1="22" x2="12" y2="7" /><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" /><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" /></svg>
              </div>
              <span>সুরক্ষিত গিফট প্যাকিং</span>
            </div>
            <div className="lty-assure-item">
              <div className="lty-assure-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 18V6" /></svg>
              </div>
              <span>হাতে পেয়ে মূল্য পরিশোধ</span>
            </div>
          </div>

          {/* Support & Return */}
          <div className="lty-bottom-bar">
            <div className="lty-help-group">
              <span>পরিবর্তন বা সহায়তায়:</span>
              <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="lty-help-btn wa">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M20.52 3.48A11.82 11.82 0 0 0 12.04 0C5.5 0 .18 5.32.18 11.86c0 2.09.55 4.13 1.59 5.93L0 24l6.38-1.67a11.84 11.84 0 0 0 5.66 1.44h.01c6.54 0 11.86-5.32 11.86-11.86 0-3.17-1.23-6.15-3.39-8.43ZM12.05 21.77h-.01a9.86 9.86 0 0 1-5.03-1.38l-.36-.21-3.79.99 1.01-3.69-.24-.38a9.85 9.85 0 0 1-1.51-5.24c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.91-9.88 9.91Zm5.43-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.39-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" /></svg>
                <span>WhatsApp</span>
              </a>
              <button
                type="button"
                className="lty-help-btn"
                style={{ background: '#e0f2fe', borderColor: '#7dd3fc', color: '#0369a1' }}
                onClick={() => {
                  const imoNum = displayPhone;
                  try { navigator.clipboard?.writeText(imoNum); } catch {}
                  setImoCopied(true);
                  setTimeout(() => setImoCopied(false), 3000);
                }}
                title="imo নাম্বার কপি করুন"
              >
                <span style={{ display: 'inline-grid', placeItems: 'center', width: 16, height: 16, borderRadius: '50%', background: '#0284c7', color: '#fff', fontSize: 8.5, fontWeight: 800 }}>imo</span>
                <span>{imoCopied ? `কপি হয়েছে: ${displayPhone}` : 'imo'}</span>
              </button>
              <a href={`tel:${telPhone}`} data-direct-tel="1" className="lty-help-btn">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" /></svg>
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
              <span>← প্রোডাক্ট পেজে ফিরুন</span>
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: Sticky Boutique Invoice */}
        <aside className="lty-invoice" aria-label="অর্ডার সামারি">
          <div className="lty-invoice-top">
            <h2>অর্ডার সামারি</h2>
            <span className="lty-invoice-date">{formattedOrderDate}</span>
          </div>

          <div className="lty-invoice-body">
            {loadingOrder ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--lty-muted)', fontSize: 13.5 }}>
                লোড হচ্ছে...
              </div>
            ) : (
              <>
                {itemsList.map((item, idx) => {
                  const title = item.name || item.title || landingTitle || 'প্রোডাক্ট';
                  const imgSrc = item.image || landingImage || '';
                  const price = Number(item.price) || landingPrice;
                  const qty = Math.max(1, Number(item.qty) || 1);
                  const variantLine = [item.color, item.size].filter(Boolean).join(' · ');
                  return (
                    <div className="lty-prod-row" key={item.id || idx}>
                      <div className="lty-thumb-wrap">
                        <div className="lty-thumb">
                          {imgSrc ? (
                            <img src={imgSrc} alt={title} />
                          ) : (
                            <span style={{ fontWeight: 700, color: 'var(--lty-wine)' }}>{title.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <span className="lty-qty-pill">{qty}</span>
                      </div>
                      <div className="lty-prod-info">
                        <p className="lty-prod-name">{title}</p>
                        {variantLine && <span className="lty-variant-tag">{variantLine}</span>}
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
                    <span>{shippingCharge === 0 ? 'সম্পূর্ণ ফ্রি' : fmtTakaBn(shippingCharge)}</span>
                  </div>
                  {advancePaid > 0 && (
                    <div className="lty-calc-row green">
                      <span>অগ্রিম পরিশোধ</span>
                      <span>-{fmtTakaBn(advancePaid)}</span>
                    </div>
                  )}
                </div>

                <div className="lty-total-row">
                  <span className="lty-total-label">সর্বমোট বিল</span>
                  <span className="lty-total-amount">{fmtTakaBn(totalAmount)}</span>
                </div>

                <div className="lty-cod-callout">
                  <span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--lty-gold-light)" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
                    <span>হাতে পেয়ে প্রদেয় (COD)</span>
                  </span>
                  <strong>{fmtTakaBn(codDue)}</strong>
                </div>
              </>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
