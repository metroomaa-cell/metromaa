import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { placeOrder, getSettings, taka, getDeviceId, isSkincareSite, getTrafficAttribution } from './api';
import { dl, ecView, ecAdd, ecBeginCheckout, ecPurchase, pushUserData, initFB, initTikTok, initGTM, initGA4, setAllowedLandingPixels } from './analytics';
import { go } from './cart';
import { WhatsAppIcon } from './icons';
import { BD_GEO } from './bd-geo';

// Icons
function CheckCircleIcon({ color = 'currentColor', size = 18 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill={color} style={{ flexShrink: 0 }}>
      <path d="M256 8C119.033 8 8 119.033 8 256s111.033 248 248 248 248-111.033 248-248S392.967 8 256 8zm0 48c110.532 0 200 89.451 200 200 0 110.532-89.451 200-200 200-110.532 0-200-89.451-200-200 0-110.532 89.451-200 200-200m140.204 130.267l-22.536-22.718c-4.667-4.705-12.265-4.736-16.97-.068L215.346 303.697l-59.792-60.277c-4.667-4.705-12.265-4.736-16.97-.069l-22.719 22.536c-4.705 4.667-4.736 12.265-.068 16.971l90.781 91.516c4.667 4.705 12.265 4.736 16.97.068l172.589-171.204c4.704-4.668 4.734-12.266.067-16.971z" />
    </svg>
  );
}

function SolidCheckIcon({ color = 'var(--ll-primary, #CB202D)', size = 20 }: { color?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill={color} style={{ flexShrink: 0 }}>
      <path d="M504 256c0 136.967-111.033 248-248 248S8 392.967 8 256 119.033 8 256 8s248 111.033 248 248zM227.314 387.314l184-184c6.248-6.248 6.248-16.379 0-22.627l-22.627-22.627c-6.248-6.249-16.379-6.249-22.628 0L216 308.118l-70.059-70.059c-6.248-6.248-16.379-6.248-22.628 0l-22.627 22.627c-6.248 6.248-6.248 16.379 0 22.627l104 104c6.249 6.249 16.379 6.249 22.628.001z" />
    </svg>
  );
}

function CartIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 576 512" fill="currentColor" style={{ flexShrink: 0 }}>
      <path d="M504.717 320H211.572l6.545 32h268.418c15.401 0 26.816 14.301 23.403 29.319l-5.517 24.276C523.112 414.668 536 433.828 536 456c0 31.202-25.519 56.444-56.824 55.994-29.823-.429-54.35-24.631-55.155-54.447-.44-16.287 6.085-31.049 16.803-41.548H231.176C241.553 426.165 248 440.326 248 456c0 31.813-26.528 57.431-58.67 55.938-28.54-1.325-51.751-24.385-53.251-52.917-1.158-22.034 10.436-41.455 28.051-51.586L93.883 64H24C10.745 64 0 53.255 0 40V24C0 10.745 10.745 0 24 0h102.529c11.401 0 21.228 8.021 23.513 19.19L159.208 64H551.99c15.401 0 26.816 14.301 23.403 29.319l-47.273 208C525.637 312.246 515.923 320 504.717 320zM403.029 192H360v-60c0-6.627-5.373-12-12-12h-24c-6.627 0-12 5.373-12 12v60h-43.029c-10.691 0-16.045 12.926-8.485 20.485l67.029 67.029c4.686 4.686 12.284 4.686 16.971 0l67.029-67.029c7.559-7.559 2.205-20.485-8.486-20.485z" />
    </svg>
  );
}

function PhoneIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" fill="currentColor" style={{ flexShrink: 0 }}>
      <path d="M497.39 361.8l-112-48a24 24 0 0 0-28 6.9l-49.6 60.6A370.66 370.66 0 0 1 130.6 204.11l60.6-49.6a23.94 23.94 0 0 0 6.9-28l-48-112A24.16 24.16 0 0 0 122.6.61l-104 24A24 24 0 0 0 0 48c0 256.5 207.9 464 464 464a24 24 0 0 0 23.4-18.6l24-104a24.29 24.29 0 0 0-14.01-27.6z" />
    </svg>
  );
}

// Color manipulation helpers for dynamic theme variables
function hexToRgbTuple(hex: string, fallback = '203, 32, 45'): [number, number, number, string] {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b, `${r}, ${g}, ${b}`];
  }
  return [203, 32, 45, fallback];
}

function darkenHex(hex: string, factor = 0.78): string {
  const [r, g, b] = hexToRgbTuple(hex);
  const dr = Math.max(0, Math.min(255, Math.round(r * factor)));
  const dg = Math.max(0, Math.min(255, Math.round(g * factor)));
  const db = Math.max(0, Math.min(255, Math.round(b * factor)));
  return `#${dr.toString(16).padStart(2, '0')}${dg.toString(16).padStart(2, '0')}${db.toString(16).padStart(2, '0')}`;
}

// Universal Video URL Parser (YouTube, YouTube Shorts, Facebook Video, or Direct MP4/WebM)
function parseLandingVideo(rawUrl: string): {
  type: 'youtube' | 'youtube-shorts' | 'facebook' | 'mp4';
  embedUrl: string;
} {
  const url = String(rawUrl || '').trim();
  if (!url) return { type: 'mp4', embedUrl: '' };

  // 1. YouTube Shorts: youtube.com/shorts/VIDEO_ID
  const shortsMatch = url.match(/(?:youtube\.com|youtu\.be)\/shorts\/([a-zA-Z0-9_-]{11})/i);
  if (shortsMatch && shortsMatch[1]) {
    return {
      type: 'youtube-shorts',
      embedUrl: `https://www.youtube.com/embed/${shortsMatch[1]}?rel=0&modestbranding=1&playsinline=1`,
    };
  }

  // 2. Standard YouTube: youtube.com/watch?v=VIDEO_ID, youtu.be/VIDEO_ID, youtube.com/embed/VIDEO_ID
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?.*v=|embed\/|v\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    return {
      type: 'youtube',
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?rel=0&modestbranding=1&playsinline=1`,
    };
  }

  // 3. Facebook Video / Reel
  if (/facebook\.com\/.*(?:videos|reel|watch)|fb\.watch\//i.test(url)) {
    return {
      type: 'facebook',
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false&width=680`,
    };
  }

  // 4. Direct MP4 / WebM video file
  return {
    type: 'mp4',
    embedUrl: url.includes('#') ? url : `${url}#t=0.001`,
  };
}

export function cleanAndValidateBDPhone(raw: string): { clean: string; isValid: boolean; error?: string } {
  const banglaDigits: Record<string, string> = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  let s = String(raw || '').replace(/[০-৯]/g, (d) => banglaDigits[d] || d);
  s = s.replace(/\D/g, '');
  if (s.startsWith('880')) s = s.slice(2);
  else if (s.startsWith('88')) s = s.slice(2);
  if (s.length === 10 && s.startsWith('1')) s = '0' + s;

  if (!s) return { clean: '', isValid: false, error: 'অনুগ্রহ করে আপনার মোবাইল নম্বর দিন' };
  if (s.length < 11) return { clean: s, isValid: false, error: `১১ ডিজিট প্রয়োজন (বাকি ${11 - s.length}টি)` };
  if (s.length > 11) return { clean: s.slice(0, 11), isValid: false, error: 'মোবাইল নম্বর সর্বোচ্চ ১১ ডিজিট হতে হবে' };

  const validPrefixes = ['013', '014', '015', '016', '017', '018', '019'];
  const prefix = s.slice(0, 3);
  if (!validPrefixes.includes(prefix)) {
    return { clean: s, isValid: false, error: 'সঠিক অপারেটর কোড দিন (যেমন: 017, 018, 019, 016, 015, 013, 014)' };
  }

  return { clean: s, isValid: true };
}

export function LoveLockLanding({ slug = '' }: { slug?: string }) {
  const [cfg, setCfg] = useState<any>(null);
  const [pageLoading, setPageLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<any>(null);

  const [selectedProduct, setSelectedProduct] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [shippingZone, setShippingZone] = useState<'inside' | 'outside'>('inside');

  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reviewIdx, setReviewIdx] = useState(0);

  // Store-level defaults
  const [storeSettings, setStoreSettings] = useState<any>(null);
  const [altPhone, setAltPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [extraValues, setExtraValues] = useState<Record<string, string>>({});
  const [phoneNum, setPhoneNum] = useState('');
  const [waNum, setWaNum] = useState('');
  const [storeDelInside, setStoreDelInside] = useState(80);
  const [storeDelOutside, setStoreDelOutside] = useState(130);

  // Load landing config strictly by slug from server
  useEffect(() => {
    const fetchSlug = String(slug || '').trim();
    if (!fetchSlug) {
      setNotFound(true);
      setPageLoading(false);
      return;
    }
    setPageLoading(true);
    setNotFound(false);

    fetch(`/api/landings/${encodeURIComponent(fetchSlug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || data.status === 'draft') {
          setNotFound(true);
          setPageLoading(false);
          return;
        }
        setCfg(data);
        if (data.phone) setPhoneNum(data.phone);
        if (data.whatsapp) setWaNum(String(data.whatsapp).replace(/[^0-9]/g, ''));
        if (Array.isArray(data.packages) && data.packages.length > 0) {
          setSelectedProduct(data.packages[0].id);
        }
        if (Array.isArray(data.colors) && data.colors.length > 0) {
          const firstColor = typeof data.colors[0] === 'string' ? data.colors[0] : data.colors[0]?.name || '';
          setSelectedColor(firstColor);
        } else {
          setSelectedColor('');
        }
        setPageLoading(false);
      })
      .catch(() => {
        setNotFound(true);
        setPageLoading(false);
      });
  }, [slug]);

  // General settings fallback
  useEffect(() => {
    getSettings()
      .then((s) => {
        setStoreSettings(s);
        if (s.deliveryInside != null) setStoreDelInside(Number(s.deliveryInside) || 80);
        if (s.deliveryOutside != null) setStoreDelOutside(Number(s.deliveryOutside) || 130);
        if (s.phone) setPhoneNum((prev) => prev || s.phone);
        if (s.whatsapp) setWaNum((prev) => prev || String(s.whatsapp).replace(/[^0-9]/g, ''));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!cfg) return;

    // Tracking Strategy: Custom Landing Tracking vs Global Fallback
    getSettings().then((storeSettings: any) => {
      const hasCustomTracking = !!(cfg.fbPixelId || cfg.ttkPixelId || cfg.gtmId || cfg.gaId);

      // 1. Meta Facebook Pixel
      if (cfg.fbPixelId) {
        const allowedPixelsList = cfg.pixelMode === 'both' && storeSettings.fbPixelId
          ? [String(cfg.fbPixelId).trim(), String(storeSettings.fbPixelId).trim()]
          : [String(cfg.fbPixelId).trim()];
        setAllowedLandingPixels(allowedPixelsList);
        initFB(cfg.fbPixelId);
        if (cfg.pixelMode === 'both' && storeSettings.fbPixelId && storeSettings.fbPixelId !== cfg.fbPixelId) {
          initFB(storeSettings.fbPixelId);
        }
      } else if (!hasCustomTracking && storeSettings.fbPixelId) {
        initFB(storeSettings.fbPixelId);
      }

      // 2. TikTok Pixel
      if (cfg.ttkPixelId) {
        initTikTok(cfg.ttkPixelId);
        if (cfg.pixelMode === 'both' && storeSettings.ttkPixelId && storeSettings.ttkPixelId !== cfg.ttkPixelId) {
          initTikTok(storeSettings.ttkPixelId);
        }
      } else if (!hasCustomTracking && storeSettings.ttkPixelId) {
        initTikTok(storeSettings.ttkPixelId);
      }

      // 3. Google Tag Manager (Only load store GTM if landing page does not have custom tracking)
      if (cfg.gtmId) {
        initGTM(cfg.gtmId);
      } else if (!hasCustomTracking && storeSettings.gtmId) {
        initGTM(storeSettings.gtmId);
      }

      // 4. Google Analytics 4
      if (cfg.gaId) {
        initGA4(cfg.gaId);
      } else if (!hasCustomTracking && storeSettings.gaId) {
        initGA4(storeSettings.gaId);
      }
    }).catch(() => {
      if (cfg.fbPixelId) initFB(cfg.fbPixelId);
      if (cfg.ttkPixelId) initTikTok(cfg.ttkPixelId);
      if (cfg.gtmId) initGTM(cfg.gtmId);
      if (cfg.gaId) initGA4(cfg.gaId);
    });

    const h = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
    const brand = h.includes('secrate') ? 'Secrate' : (h.includes('metrroma') || h.includes('metromaa') ? 'METRROMA' : 'TimeBoost');
    const rawTitle = cfg.mode === 'html' ? (cfg.title || cfg.headline) : (cfg.headline || cfg.title);
    const lTitle = `${rawTitle} — ${brand}`;
    document.title = lTitle;
    const q = new URLSearchParams(location.search);
    dl({
      event: 'page_view',
      page_location: location.href,
      page_path: location.pathname + location.search,
      page_title: lTitle,
      campaign_source: q.get('utm_source') || (q.get('fbclid') ? 'facebook' : undefined),
      campaign_medium: q.get('utm_medium') || (q.get('fbclid') ? 'paid' : undefined),
      campaign_name: q.get('utm_campaign') || undefined,
    });
  }, [cfg]);

  // Auto scroll reviews carousel
  const reviewsList = Array.isArray(cfg?.reviews) ? cfg.reviews.filter(Boolean) : [];
  useEffect(() => {
    if (reviewsList.length <= 1) return;
    const timer = setInterval(() => {
      setReviewIdx((prev) => (prev + 1) % reviewsList.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [reviewsList.length]);

  const packagesList = useMemo(() => {
    const hasVariants = Array.isArray(cfg?.variants) && cfg.variants.length > 0;
    const isDefaultCondomPkg =
      Array.isArray(cfg?.packages) &&
      cfg.packages.length === 1 &&
      cfg.slug !== 'lovelock' &&
      (cfg.packages[0]?.id === 'pkg_1' || String(cfg.packages[0]?.image || '').includes('/landing/package-'));

    if (hasVariants && (cfg?.mode === 'html' || isDefaultCondomPkg || !Array.isArray(cfg?.packages) || cfg.packages.length === 0)) {
      return cfg.variants.map((v: any, idx: number) => ({
        id: v.id || `var_${idx + 1}`,
        title: v.title || v.name || cfg?.title || 'Product Package',
        price: Number(v.price) || Number(cfg?.offerPrice) || 690,
        originalPrice: Number(v.originalPrice) || 1090,
        image: v.image || cfg?.heroImage || '',
        popular: idx === 0,
      }));
    }
    if (Array.isArray(cfg?.packages) && cfg.packages.length > 0 && !isDefaultCondomPkg) {
      return cfg.packages;
    }
    return [
      {
        id: cfg?.slug || cfg?.id || 'pkg_default',
        title: cfg?.productTitle || cfg?.title || cfg?.headline || 'Product Package',
        price: Number(cfg?.offerPrice) || 690,
        originalPrice: 1090,
        image: cfg?.heroImage || '',
        popular: true,
      },
    ];
  }, [cfg]);

  const currentItem = useMemo(
    () => packagesList.find((p: any) => p.id === selectedProduct) || packagesList[0],
    [packagesList, selectedProduct]
  );
  const currentQty = qty[currentItem.id] || 1;
  const subtotal = Number(currentItem.price || 0) * currentQty;

  // Dynamic Delivery Charge Calculation
  const isFreeDelivery = Boolean(cfg?.freeDelivery === true);
  const delInside = Number(cfg?.deliveryInside ?? cfg?.customDeliveryInside ?? storeDelInside ?? 80);
  const delOutside = Number(cfg?.deliveryOutside ?? cfg?.customDeliveryOutside ?? storeDelOutside ?? 130);
  const shippingCost = isFreeDelivery ? 0 : shippingZone === 'inside' ? delInside : delOutside;
  const total = subtotal + shippingCost;

  // Ref to ensure InitiateCheckout and ViewContent fire cleanly without duplicates
  const checkoutTrackedRef = useRef(false);
  const lastViewedItemIdRef = useRef<string>('');

  // 1. Pixel: Track ViewContent once on load and when selected package ID actually changes
  useEffect(() => {
    if (!cfg || !currentItem || !currentItem.price) return;
    const viewKey = `${cfg.slug || cfg.id}:${currentItem.id}`;
    if (lastViewedItemIdRef.current === viewKey) return;
    lastViewedItemIdRef.current = viewKey;
    const cleanMainTitle = cfg.mode === 'html' ? (cfg.title || cfg.headline) : (cfg.headline || cfg.title);
    ecView({
      id: String(currentItem.id),
      name: cleanMainTitle && cleanMainTitle !== currentItem.title ? `${cleanMainTitle} - ${currentItem.title}` : String(currentItem.title || cleanMainTitle || 'Product'),
      price: Number(currentItem.price) || 690,
    });
  }, [cfg?.id, cfg?.slug, currentItem?.id, currentItem?.price]);

  // 2. Pixel: Track InitiateCheckout when user scrolls or focuses on checkout
  const triggerInitiateCheckout = () => {
    if (checkoutTrackedRef.current || !currentItem) return;
    checkoutTrackedRef.current = true;
    ecBeginCheckout(total, [
      { id: currentItem.id, name: currentItem.title, price: currentItem.price, qty: currentQty },
    ]);
  };

  const scrollToOrder = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    triggerInitiateCheckout();
    const el = document.getElementById('order');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectPackage = (prod: any) => {
    setSelectedProduct(prod.id);
    ecAdd({ id: prod.id, name: prod.title, price: prod.price }, qty[prod.id] || 1);
  };

  const handleQtyChange = (pid: string, delta: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const newQty = Math.max(1, (qty[pid] || 1) + delta);
    setQty((prev) => ({
      ...prev,
      [pid]: newQty,
    }));
    const targetProd = packagesList.find((p: any) => p.id === pid);
    if (targetProd) {
      ecAdd({ id: targetProd.id, name: targetProd.title, price: targetProd.price }, newQty);
    }
  };

  const phoneValidation = useMemo(() => {
    if (!phone) return { state: 'empty', message: '' };
    const res = cleanAndValidateBDPhone(phone);
    if (res.isValid) return { state: 'valid', message: '✓ সঠিক বাংলাদেশি মোবাইল নম্বর' };
    if (phone.length < 11) return { state: 'incomplete', message: res.error || '' };
    return { state: 'invalid', message: res.error || 'সঠিক মোবাইল নম্বর দিন' };
  }, [phone]);

  const handlePhoneChange = (val: string) => {
    const banglaDigits: Record<string, string> = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
    let s = String(val || '').replace(/[০-৯]/g, (d) => banglaDigits[d] || d);
    s = s.replace(/\D/g, '');
    if (s.startsWith('880')) s = s.slice(2);
    else if (s.startsWith('88')) s = s.slice(2);
    if (s.length > 11) s = s.slice(0, 11);
    setPhone(s);
    if (error) setError('');
  };

  // 3. Draft Abandonment recovery: Ping incomplete checkout when valid BD phone entered
  useEffect(() => {
    if (!cfg || !currentItem) return;
    const phoneCheck = cleanAndValidateBDPhone(phone);
    const cleanPhone = phoneCheck.isValid ? phoneCheck.clean : phone.replace(/\D/g, '');

    // Live push customer user_data to dataLayer for sGTM / Meta Advanced Matching
    if (cleanPhone.length >= 7 || name.trim().length >= 2) {
      pushUserData({
        name: name.trim(),
        phone: cleanPhone,
        address: address.trim(),
        city: shippingZone === 'inside' ? 'Dhaka' : 'Outside Dhaka',
      });
    }

    if (!phoneCheck.isValid) return;

    // Fire rich InitiateCheckout with customer user_data once phone is valid
    if (!checkoutTrackedRef.current) {
      checkoutTrackedRef.current = true;
      ecBeginCheckout(
        total,
        [{ id: currentItem.id, name: currentItem.title, price: currentItem.price, qty: currentQty }],
        {
          name: name.trim(),
          phone: cleanPhone,
          address: address.trim(),
          city: shippingZone === 'inside' ? 'Dhaka' : 'Outside Dhaka',
        }
      );
    }

    const t = setTimeout(() => {
      fetch('/api/checkout/ping', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-id': getDeviceId(),
        },
        body: JSON.stringify({
          items: [
            {
              id: currentItem.id,
              qty: currentQty,
              name: currentItem.title,
              sku: currentItem.sku || cfg?.sku || '',
              price: currentItem.price,
              image: currentItem.image || cfg.heroImage,
              color: selectedColor || '',
              variantTitle: selectedColor ? `রং: ${selectedColor}` : currentItem.title,
            },
          ],
          customer: {
            name: name.trim() || 'Customer',
            phone: cleanPhone,
            address: [address.trim(), thana, district].filter(Boolean).join(', '),
            district: district || '',
            thana: thana || '',
            area: shippingZone,
            landing: cfg.slug || slug,
            source: getTrafficAttribution().channel || 'direct',
            freeDelivery: isFreeDelivery,
            shippingCost,
          },
          shipping: {
            cost: shippingCost,
            method: isFreeDelivery ? 'free' : shippingZone,
          },
        }),
      }).catch(() => {});
    }, 1000);
    return () => clearTimeout(t);
  }, [name, phone, address, district, thana, currentItem, currentQty, slug, selectedColor, cfg, shippingZone, isFreeDelivery, shippingCost]);

  const bdDistricts = useMemo(() => Object.keys(BD_GEO).sort(), []);
  const landingCcConfig = (cfg as any)?.checkoutCustomizer?.landing || storeSettings?.checkoutCustomizer?.landing || storeSettings?.checkoutCustomizer?.store || {};
  const landingFieldsConfig: any[] = Array.isArray(landingCcConfig.fields) && landingCcConfig.fields.length > 0 ? landingCcConfig.fields : [];
  const legacyDistThanaFldCfg = landingFieldsConfig.find((f: any) => f.id === 'district_thana');
  const districtFldCfg = landingFieldsConfig.find((f: any) => f.id === 'district');
  const thanaFldCfg = landingFieldsConfig.find((f: any) => f.id === 'thana');
  const addrFldCfg = landingFieldsConfig.find((f: any) => f.id === 'address');
  const showLandingDistrict = districtFldCfg ? districtFldCfg.enabled !== false : (legacyDistThanaFldCfg ? legacyDistThanaFldCfg.enabled !== false : false);
  const reqLandingDistrict = showLandingDistrict && (districtFldCfg ? districtFldCfg.required !== false : (legacyDistThanaFldCfg ? legacyDistThanaFldCfg.required !== false : true));
  const showLandingThana = thanaFldCfg ? thanaFldCfg.enabled !== false : (legacyDistThanaFldCfg ? legacyDistThanaFldCfg.enabled !== false : false);
  const reqLandingThana = showLandingThana && (thanaFldCfg ? thanaFldCfg.required !== false : (legacyDistThanaFldCfg ? legacyDistThanaFldCfg.required !== false : true));
  const showLandingAddress = addrFldCfg ? addrFldCfg.enabled !== false : true;
  const reqLandingAddress = showLandingAddress && (addrFldCfg ? addrFldCfg.required !== false : true);
  const combinedLandingAddress = [address.trim(), thana, district].filter(Boolean).join(', ');

  const handleOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('অনুগ্রহ করে আপনার নাম লিখুন');
      return;
    }
    if (reqLandingDistrict && !district) {
      setError('অনুগ্রহ করে আপনার জেলা (District) নির্বাচন করুন');
      return;
    }
    if (reqLandingThana && !thana) {
      setError('অনুগ্রহ করে আপনার থানা / উপজেলা নির্বাচন করুন');
      return;
    }
    if (reqLandingAddress && !address.trim()) {
      setError('অনুগ্রহ করে আপনার সম্পূর্ণ ঠিকানা লিখুন');
      return;
    }
    if (!combinedLandingAddress) {
      setError('অনুগ্রহ করে আপনার ঠিকানা, জেলা বা থানা প্রদান করুন');
      return;
    }
    const phoneCheck = cleanAndValidateBDPhone(phone);
    if (!phoneCheck.isValid) {
      setError(phoneCheck.error || 'অনুগ্রহ করে সঠিক ১১ ডিজিটের বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)');
      const el = document.getElementById('ll-phone-input');
      if (el) el.focus();
      return;
    }
    const cleanPhone = phoneCheck.clean;

    setLoading(true);
    try {
      const res = await placeOrder({
        items: [
          {
            id: currentItem.id,
            name: currentItem.title,
            sku: currentItem.sku || cfg?.sku || '',
            price: currentItem.price,
            qty: currentQty,
            image: currentItem.image || cfg?.heroImage,
            color: selectedColor || '',
            variantTitle: selectedColor ? `রং: ${selectedColor}` : currentItem.title,
          },
        ],
        customer: {
          name: name.trim(),
          phone: cleanPhone,
          secondaryPhone: altPhone.trim() || undefined,
          note: [
            orderNote.trim(),
            altPhone.trim() ? `বিকল্প ফোন: ${altPhone.trim()}` : '',
            ...Object.entries(extraValues).map(([k, v]) => `${k}: ${v}`)
          ].filter(Boolean).join(' | '),
          address: combinedLandingAddress,
          district: district || '',
          thana: thana || '',
          area: shippingZone,
          landing: cfg?.slug || slug,
          source: getTrafficAttribution().channel || 'direct',
          freeDelivery: isFreeDelivery,
          shippingCost,
        },
        attribution: getTrafficAttribution(),
        shipping: {
          cost: shippingCost,
          method: isFreeDelivery ? 'free' : shippingZone,
        },
      });

      // 4. Pixel + CAPI Dual Deduplicated Purchase Tracking with rich customer user_data
      ecPurchase(
        res.id,
        res.total ?? total,
        [{ id: currentItem.id, name: currentItem.title, price: currentItem.price, qty: currentQty }],
        `landing_${cfg?.slug || slug}`,
        {
          name: name.trim(),
          phone: cleanPhone,
          address: combinedLandingAddress,
          city: district || (shippingZone === 'inside' ? 'Dhaka' : 'Outside Dhaka'),
        }
      );

      // Save order receipt into sessionStorage for /page/:slug/thankyou
      const targetSlug = cfg?.slug || slug;
      const orderReceipt = {
        id: res.id,
        total: res.total ?? total,
        subtotal: subtotal,
        shippingCost: shippingCost,
        name: name.trim(),
        phone: cleanPhone,
        address: address.trim(),
        color: selectedColor || '',
        landingSlug: targetSlug,
        items: [{
          id: currentItem.id,
          name: currentItem.title,
          title: currentItem.title,
          price: currentItem.price,
          qty: currentQty,
          color: selectedColor || '',
          image: currentItem.image || cfg?.heroImage
        }]
      };
      try {
        sessionStorage.setItem('last_landing_order', JSON.stringify(orderReceipt));
        sessionStorage.setItem(`ty_purchase_fired_${res.id}`, '1');
      } catch (_) {}

      setLoading(false);
      // Navigate to dedicated /page/<landing-slug>/thankyou
      go(`page/${targetSlug}/thankyou?id=${res.id}`);
    } catch (err: any) {
      setError(err.message || 'অর্ডার সম্পন্ন হতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!cfg || cfg.mode !== 'html' || !cfg.customHtml) return;
    const container = document.querySelector('.custom-html-landing') as HTMLElement | null;
    if (!container) return;

    const submitCustomOrder = async (payload: any) => {
      const cName = String(payload?.name || payload?.customerName || '').trim();
      const cAddr = String(payload?.address || '').trim();
      const phoneCheck = cleanAndValidateBDPhone(String(payload?.phone || payload?.customerPhone || ''));
      if (!cName) throw new Error('অনুগ্রহ করে আপনার নাম লিখুন');
      if (!phoneCheck.isValid) throw new Error(phoneCheck.error || 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন');
      if (!cAddr) throw new Error('অনুগ্রহ করে আপনার সম্পূর্ণ ঠিকানা লিখুন');
      const zone: 'inside' | 'outside' = payload?.area === 'inside' || /inside|ঢাকা/i.test(String(payload?.area || '')) ? 'inside' : 'outside';
      const qty = Math.max(1, parseInt(payload?.qty || payload?.quantity || '1', 10) || 1);
      const unitPrice = Number(payload?.price || currentItem?.price || cfg?.price || 0);
      const shipCost = payload?.shippingCost !== undefined ? Number(payload.shippingCost) : (isFreeDelivery ? 0 : (zone === 'inside' ? Number(cfg?.insideDhakaShipping ?? 60) : Number(cfg?.outsideDhakaShipping ?? 120)));
      const itemTitle = String(payload?.productName || currentItem?.title || cfg?.title || 'Product').trim();
      const itemImage = String(payload?.image || currentItem?.image || cfg?.heroImage || '').trim();
      const itemColor = String(payload?.color || '').trim();
      const itemSize = String(payload?.size || '').trim();
      const res = await placeOrder({
        items: Array.isArray(payload?.items) && payload.items.length > 0 ? payload.items : [{
          id: currentItem?.id || cfg?.slug || 'custom-item',
          name: itemTitle,
          sku: currentItem?.sku || cfg?.sku || '',
          price: unitPrice,
          qty,
          image: itemImage,
          color: itemColor,
          size: itemSize,
          variantTitle: payload?.variantTitle || [itemColor ? `Color: ${itemColor}` : '', itemSize ? `Size: ${itemSize}` : ''].filter(Boolean).join(' · ') || itemTitle
        }],
        customer: {
          name: cName,
          phone: phoneCheck.clean,
          address: cAddr,
          area: zone,
          landing: cfg?.slug || slug,
          source: getTrafficAttribution().channel || 'direct',
          freeDelivery: shipCost === 0,
          shippingCost: shipCost
        },
        attribution: getTrafficAttribution(),
        shipping: { cost: shipCost, method: shipCost === 0 ? 'free' : zone }
      });
      const finalItems = Array.isArray(res?.items) && res.items.length > 0
        ? res.items.map((it: any) => ({ id: String(it.id || currentItem?.id || cfg?.slug || 'custom-item'), name: String(it.name || itemTitle), price: Number(it.price) || unitPrice, qty: Number(it.qty) || 1 }))
        : [{ id: currentItem?.id || cfg?.slug || 'custom-item', name: itemTitle, price: unitPrice, qty }];
      ecPurchase(
        res.id,
        res.total ?? (unitPrice * qty + shipCost),
        finalItems,
        `landing_${cfg?.slug || slug}`,
        { name: cName, phone: phoneCheck.clean, address: cAddr, city: zone === 'inside' ? 'Dhaka' : 'Outside Dhaka' }
      );
      const targetSlug = cfg?.slug || slug;
      const orderReceipt = {
        id: res.id,
        total: res.total ?? (unitPrice * qty + shipCost),
        subtotal: unitPrice * qty,
        shippingCost: shipCost,
        name: cName,
        phone: phoneCheck.clean,
        address: cAddr,
        landingSlug: targetSlug,
        items: finalItems
      };
      try {
        sessionStorage.setItem('last_landing_order', JSON.stringify(orderReceipt));
        sessionStorage.setItem(`ty_purchase_fired_${res.id}`, '1');
      } catch (_) {}

      // Navigate to dedicated /page/<landing-slug>/thankyou
      go(`page/${targetSlug}/thankyou?id=${res.id}`);
      return res;
    };

    (window as any).secrateSubmitOrder = submitCustomOrder;

    const onFormSubmit = async (e: Event) => {
      const form = e.target as HTMLFormElement | null;
      if (!form || form.tagName !== 'FORM' || form.hasAttribute('data-no-intercept')) return;
      e.preventDefault();
      const fd = new FormData(form);
      const pick = (...keys: string[]) => {
        for (const k of keys) {
          const v = fd.get(k);
          if (v !== null && String(v).trim()) return String(v).trim();
        }
        for (const el of Array.from(form.querySelectorAll('input, textarea, select')) as any[]) {
          const hint = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''}`.toLowerCase();
          if (keys.some((k) => hint.includes(k)) && String(el.value || '').trim()) return String(el.value).trim();
        }
        return '';
      };
      const btn = form.querySelector('button[type="submit"], input[type="submit"]') as HTMLButtonElement | null;
      const oldTxt = btn ? (btn.tagName === 'INPUT' ? (btn as any).value : btn.textContent) : '';
      if (btn) {
        btn.disabled = true;
        if (btn.tagName === 'INPUT') (btn as any).value = 'অর্ডার প্রসেস হচ্ছে...';
        else btn.textContent = 'অর্ডার প্রসেস হচ্ছে...';
      }
      try {
        const activeColorEl = (
          form.querySelector('[data-color].active, [data-color].selected, [data-color][aria-pressed="true"], input[type="radio"][name*="color" i]:checked, input[type="radio"][name*="colour" i]:checked')
          || container.querySelector('[data-color].active, [data-color].selected, [data-color][aria-pressed="true"], input[type="radio"][name*="color" i]:checked, input[type="radio"][name*="colour" i]:checked')
        ) as HTMLElement | null;
        const pickedColor = pick('color', 'colour', 'রং', 'কালার', 'variant')
          || activeColorEl?.getAttribute('data-color')
          || (activeColorEl as HTMLInputElement | null)?.value
          || activeColorEl?.textContent?.trim()
          || '';
        const pickedImage = pick('image', 'img', 'photo')
          || activeColorEl?.getAttribute('data-image')
          || activeColorEl?.getAttribute('data-img')
          || activeColorEl?.querySelector('img')?.getAttribute('src')
          || container.querySelector('[data-product-image], .product-main-img, .main-image img')?.getAttribute('src')
          || '';
        await submitCustomOrder({
          name: pick('name', 'customername', 'fullname', 'নাম'),
          phone: pick('phone', 'mobile', 'tel', 'number', 'ফোন', 'মোবাইল'),
          address: pick('address', 'location', 'thikana', 'ঠিকানা'),
          area: pick('area', 'zone', 'delivery', 'shipping'),
          qty: pick('qty', 'quantity', 'পরিমাণ') || '1',
          price: pick('price', 'amount', 'total') || undefined,
          productName: pick('product', 'package', 'item') || undefined,
          color: pickedColor,
          size: pick('size', 'সাইজ'),
          image: pickedImage || undefined
        });
      } catch (err: any) {
        alert(err?.message || 'অর্ডার সম্পন্ন হতে সমস্যা হয়েছে');
        if (btn) {
          btn.disabled = false;
          if (btn.tagName === 'INPUT') (btn as any).value = oldTxt;
          else btn.textContent = oldTxt;
        }
      }
    };

    container.addEventListener('submit', onFormSubmit);

    const onCustomCallClick = (e: Event) => {
      const target = e.target as HTMLElement | null;
      const callEl = target?.closest('a[href^="tel:"], [data-saika-call]') as HTMLElement | null;
      if (callEl && !callEl.hasAttribute('data-direct-tel')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('open-saika-ai-call'));
      }
    };
    container.addEventListener('click', onCustomCallClick);

    const rawCode = String(cfg.customHtml || '');
    const isReactCode = /^\s*import\s+React|export\s+default\s+function|\buseState\s*\(/m.test(rawCode);
    let reactRoot: any = null;
    let cancelled = false;

    const loadScript = (src: string, check?: () => boolean) =>
      new Promise<void>((resolve, reject) => {
        if (check && check()) { resolve(); return; }
        const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
        if (existing) {
          if (existing.dataset.loaded === '1') { resolve(); return; }
          existing.addEventListener('load', () => { existing.dataset.loaded = '1'; resolve(); }, { once: true });
          existing.addEventListener('error', () => reject(new Error('Script load failed')), { once: true });
          return;
        }
        const s = document.createElement('script');
        s.src = src;
        s.onload = () => { s.dataset.loaded = '1'; resolve(); };
        s.onerror = () => reject(new Error('Script load failed: ' + src));
        document.head.appendChild(s);
      });

    const isFullHtmlDoc = /<!doctype\s+html|<html[\s>]/i.test(rawCode);
    if (isFullHtmlDoc) {
      return () => {
        cancelled = true;
        container.removeEventListener('submit', onFormSubmit);
        container.removeEventListener('click', onCustomCallClick);
      };
    }

    if (isReactCode) {
      const mountEl = container.querySelector('#custom-react-root') as HTMLElement | null;
      if (mountEl) {
        (async () => {
          try {
            await Promise.all([
              loadScript('https://cdn.tailwindcss.com', () => !!(window as any).tailwind),
              loadScript('https://unpkg.com/@babel/standalone@7/babel.min.js', () => !!(window as any).Babel)
            ]);
            if (cancelled) return;
            const Babel = (window as any).Babel;
            // Collect lucide-react / icon imports so missing icon components never throw ReferenceError
            const iconNames: string[] = [];
            for (const m of rawCode.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"][^'"]*lucide[^'"]*['"]/g)) {
              m[1].split(',').forEach((part) => {
                const nm = part.trim().split(/\s+as\s+/).pop()?.trim();
                if (nm && /^[A-Z][A-Za-z0-9_]*$/.test(nm)) iconNames.push(nm);
              });
            }
            const iconShims = iconNames.map((nm) => `const ${nm} = (p) => React.createElement('span', { ...p, style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', ...(p?.style || {}) } }, '✦');`).join('\n');
            let cleaned = rawCode
              .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
              .replace(/export\s+default\s+function\s+([A-Za-z0-9_]+)?/, 'function __CustomLanding')
              .replace(/export\s+default\s+/, 'const __CustomLanding = ');
            const compiled = Babel.transform(`${iconShims}\n${cleaned}`, { presets: ['react'] }).code;
            const fn = new Function(
              'React', 'useState', 'useEffect', 'useRef', 'useMemo', 'useCallback',
              `${compiled}\nreturn typeof __CustomLanding !== 'undefined' ? __CustomLanding : null;`
            );
            const Comp = fn(React, useState, useEffect, useRef, useMemo, useCallback);
            if (!cancelled && Comp) {
              reactRoot = createRoot(mountEl);
              reactRoot.render(React.createElement(Comp));
            }
          } catch (err: any) {
            if (!cancelled) {
              mountEl.innerHTML = `<div style="padding:24px;color:#ef4444;font-family:sans-serif">React/JSX রেন্ডার এরর: ${String(err?.message || err)}</div>`;
            }
          }
        })();
      }
    } else {
      (async () => {
        try {
          await loadScript('https://cdn.tailwindcss.com', () => !!(window as any).tailwind);
        } catch (_) {}
        if (cancelled) return;
        const scripts = Array.from(container.querySelectorAll('script'));
        for (const oldScript of scripts) {
          if (cancelled || oldScript.dataset.executed) continue;
          oldScript.dataset.executed = '1';
          if (oldScript.src) {
            await loadScript(oldScript.src).catch(() => {});
          } else {
            const s = document.createElement('script');
            s.textContent = oldScript.textContent || '';
            oldScript.parentNode?.replaceChild(s, oldScript);
          }
        }
        if (!cancelled) {
          try { document.dispatchEvent(new Event('DOMContentLoaded')); } catch (_) {}
          try { window.dispatchEvent(new Event('load')); } catch (_) {}
          try { window.dispatchEvent(new Event('scroll')); } catch (_) {}
          try { if ((window as any).AOS?.refreshHard) (window as any).AOS.refreshHard(); } catch (_) {}
        }
      })();
    }

    return () => {
      cancelled = true;
      container.removeEventListener('submit', onFormSubmit);
      container.removeEventListener('click', onCustomCallClick);
      if (reactRoot) {
        try { reactRoot.unmount(); } catch (_) {}
      }
    };
  }, [cfg?.mode, cfg?.customHtml, cfg?.slug, slug]);

  if (pageLoading) {
    return (
      <div key="ll-loading" translate="no" className="notranslate" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAF7F8', fontFamily: "'Hind Siliguri', sans-serif" }}>
        <div style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ width: 42, height: 42, border: '3px solid #e5e7eb', borderTopColor: '#CB202D', borderRadius: '50%', margin: '0 auto 14px', animation: 'spin 0.8s linear infinite' }} />
          <div style={{ fontSize: 16, fontWeight: 600, color: '#374151' }}>পেজ লোড হচ্ছে...</div>
        </div>
      </div>
    );
  }

  if (notFound || !cfg) {
    return (
      <div key="ll-notfound" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#FAF7F8', fontFamily: "'Hind Siliguri', sans-serif", padding: 20 }}>
        <div style={{ maxWidth: 440, width: '100%', background: '#fff', borderRadius: 20, padding: '36px 28px', textAlign: 'center', boxShadow: '0 16px 40px rgba(0,0,0,0.06)', border: '1px solid #f1f5f9' }}>
          <div style={{ fontSize: 44, marginBottom: 12 }}>🔍</div>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: '#111827', margin: '0 0 8px' }}>এই ল্যান্ডিং পেইজটি পাওয়া যায়নি</h1>
          <p style={{ fontSize: 15, color: '#6b7280', margin: '0 0 24px', lineHeight: 1.6 }}>
            আপনি যে লিংকটি ওপেন করেছেন তা পরিবর্তন হয়েছে অথবা বর্তমানে বন্ধ রয়েছে।
          </p>
          <button
            onClick={() => go('home')}
            style={{ background: '#111827', color: '#fff', border: 'none', padding: '12px 28px', borderRadius: 999, fontSize: 15, fontWeight: 700, cursor: 'pointer' }}
          >
            মেইন স্টোরে ফিরে যান →
          </button>
        </div>
      </div>
    );
  }

  // Handle Paused / Temporarily Inactive Landing Page
  if (cfg.status === 'paused') {
    if (cfg.pausedAction === 'redirect_home') {
      go('home');
      return null;
    }
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0e0c18', fontFamily: "'Hind Siliguri', sans-serif", padding: 20 }}>
        <div style={{ maxWidth: 480, width: '100%', background: '#161326', borderRadius: 20, padding: '44px 32px', textAlign: 'center', boxShadow: '0 25px 60px rgba(0,0,0,0.6)', border: '1px solid rgba(139, 92, 246, 0.35)' }}>
          <div style={{ fontSize: 52, marginBottom: 16 }}>⏳</div>
          <h1 style={{ fontSize: 23, fontWeight: 800, color: '#f8fafc', margin: '0 0 12px' }}>
            {cfg.pausedTitle || 'সাময়িকভাবে অর্ডার নেওয়া বন্ধ আছে'}
          </h1>
          <p style={{ fontSize: 14.5, color: '#94a3b8', margin: '0 0 28px', lineHeight: 1.65 }}>
            {cfg.pausedMessage || 'পণ্যটির স্টক সাময়িকভাবে শেষ হওয়ায় এই মুহূর্তে অর্ডার গ্রহণ স্থগিত রাখা হয়েছে। খুব শীঘ্রই স্টক পুনরায় চালু হবে।'}
          </p>
          <button
            onClick={() => go('home')}
            style={{ background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)', color: '#fff', border: 'none', padding: '13px 32px', borderRadius: 999, fontSize: 15, fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 18px rgba(139, 92, 246, 0.4)' }}
          >
            আমাদের মূল স্টোর ভিজিট করুন 🛍️
          </button>
        </div>
      </div>
    );
  }

  const benefitsList = Array.isArray(cfg.benefits) ? cfg.benefits.filter(Boolean) : [];
  const usageStepsList = Array.isArray(cfg.usageSteps) ? cfg.usageSteps.filter(Boolean) : [];
  const colorOptions: string[] = Array.isArray(cfg.colors)
    ? cfg.colors.map((c: any) => (typeof c === 'string' ? c.trim() : String(c?.name || '').trim())).filter(Boolean)
    : [];

  // Dynamic Theme Colors
  const primaryHex = cfg.themeColor && /^#[0-9a-fA-F]{6}$/.test(cfg.themeColor.trim()) ? cfg.themeColor.trim() : '#CB202D';
  const primaryDarkHex = darkenHex(primaryHex, 0.78);
  const [, , , primaryRgb] = hexToRgbTuple(primaryHex);

  const btnHex = cfg.buttonColor && /^#[0-9a-fA-F]{6}$/.test(cfg.buttonColor.trim()) ? cfg.buttonColor.trim() : primaryHex;
  const btnDarkHex = darkenHex(btnHex, 0.8);
  const [, , , btnRgb] = hexToRgbTuple(btnHex);

  const pageBgHex = cfg.pageBgColor && /^#[0-9a-fA-F]{6}$/.test(cfg.pageBgColor.trim()) ? cfg.pageBgColor.trim() : '#FAF7F8';

  const themeVars = {
    '--ll-primary': primaryHex,
    '--ll-primary-dark': primaryDarkHex,
    '--ll-primary-rgb': primaryRgb,
    '--ll-btn': btnHex,
    '--ll-btn-dark': btnDarkHex,
    '--ll-btn-rgb': btnRgb,
    '--ll-page-bg': pageBgHex,
  } as React.CSSProperties;

  const parsedVideo = parseLandingVideo(cfg.videoUrl || '');
  const waMessage =
    cfg.whatsappText ||
    `আসসালামু আলাইকুম, আমি "${cfg.productTitle || cfg.headline || cfg.title}" অর্ডার করতে চাই।`;
  const deliveryBannerLabel =
    cfg.deliveryBannerText ||
    (isFreeDelivery
      ? '🚚 আজকের অর্ডারে সারা বাংলাদেশে ডেলিভারি সম্পূর্ণ ফ্রি!'
      : `🚚 সারা বাংলাদেশে দ্রুত ক্যাশ অন হোম ডেলিভারি! (ঢাকায় ৳${delInside}, ঢাকার বাইরে ৳${delOutside})`);

  const renderOrderSuccessModal = () => {
    if (!orderSuccess) return null;
    const supportPhone = cfg?.phone || '09638752122';
    const rawWa = String(cfg?.whatsapp || '8801351107157').replace(/[^0-9]/g, '');
    const waUrl = `https://wa.me/${rawWa}?text=${encodeURIComponent(`আসসালামু আলাইকুম, আমি অর্ডার #${orderSuccess.id} করেছি।`)}`;
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999999,
          background: 'rgba(15, 12, 24, 0.88)',
          backdropFilter: 'blur(10px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
          fontFamily: "'Hind Siliguri', sans-serif"
        }}
      >
        <div
          style={{
            maxWidth: 520,
            width: '100%',
            background: '#ffffff',
            borderRadius: 24,
            padding: '36px 28px',
            textAlign: 'center',
            boxShadow: '0 25px 60px rgba(0,0,0,0.35)',
            border: '1px solid #e5e7eb',
            color: '#1f2937',
            maxHeight: '92vh',
            overflowY: 'auto'
          }}
        >
          {/* Success Check Icon */}
          <div
            style={{
              width: 76,
              height: 76,
              borderRadius: '50%',
              background: '#ecfdf5',
              border: '2px solid #10b981',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 18px',
              color: '#059669',
              fontSize: 38
            }}
          >
            ✓
          </div>

          <h2 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 8px', color: '#065f46' }}>
            আলহামদুলিল্লাহ, আপনার অর্ডার সফল হয়েছে!
          </h2>
          <p style={{ fontSize: 15, color: '#4b5563', margin: '0 0 20px', lineHeight: 1.6 }}>
            আমাদের কাস্টমার কেয়ার প্রতিনিধি খুব শীঘ্রই আপনার নম্বরে কল করে অর্ডারটি কনফার্ম করবেন।
          </p>

          {/* Order Info Badge */}
          <div style={{ background: '#f8fafc', borderRadius: 14, padding: '16px 18px', border: '1px solid #e2e8f0', marginBottom: 20, textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>অর্ডার নম্বর:</span>
              <span style={{ fontSize: 14, fontWeight: 800, color: '#1e293b', background: '#e2e8f0', padding: '3px 8px', borderRadius: 6, letterSpacing: 0.5 }}>
                #{orderSuccess.id}
              </span>
            </div>
            {orderSuccess.name && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#475569', marginBottom: 6 }}>
                <span>নাম:</span>
                <span style={{ fontWeight: 600, color: '#0f172a' }}>{orderSuccess.name}</span>
              </div>
            )}
            {orderSuccess.phone && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#475569', marginBottom: 6 }}>
                <span>মোবাইল:</span>
                <span style={{ fontWeight: 600, color: '#0f172a' }}>{orderSuccess.phone}</span>
              </div>
            )}
            {orderSuccess.address && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#475569', marginBottom: 6 }}>
                <span>ঠিকানা:</span>
                <span style={{ fontWeight: 600, color: '#0f172a', textAlign: 'right', maxWidth: '65%' }}>{orderSuccess.address}</span>
              </div>
            )}
            <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: 10, marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: '#334155' }}>মোট প্রদেয় (ক্যাশ অন ডেলিভারি):</span>
              <span style={{ fontSize: 18, fontWeight: 900, color: '#b91c1c' }}>
                {taka(orderSuccess.total)}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {rawWa && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  background: '#25D366',
                  color: '#ffffff',
                  textDecoration: 'none',
                  padding: '13px 20px',
                  borderRadius: 12,
                  fontSize: 15,
                  fontWeight: 700,
                  boxShadow: '0 4px 12px rgba(37, 211, 102, 0.3)'
                }}
              >
                <WhatsAppIcon size={18} />
                হোয়াটসঅ্যাপে যোগাযোগ করুন
              </a>
            )}
            {supportPhone && (
              <a
                href={`tel:${supportPhone}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  background: '#f1f5f9',
                  color: '#1e293b',
                  textDecoration: 'none',
                  padding: '12px 20px',
                  borderRadius: 12,
                  fontSize: 14,
                  fontWeight: 700,
                  border: '1px solid #cbd5e1'
                }}
              >
                📞 প্রয়োজনে কল করুন: {supportPhone}
              </a>
            )}
            <button
              onClick={() => setOrderSuccess(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#64748b',
                padding: '10px 16px',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                marginTop: 4
              }}
            >
              উইন্ডো বন্ধ করুন ✕
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderCheckoutForm = () => {
    const landingCc = (cfg as any)?.checkoutCustomizer?.landing || storeSettings?.checkoutCustomizer?.landing || storeSettings?.checkoutCustomizer?.store || {};
    const landingFields: any[] = Array.isArray(landingCc.fields) && landingCc.fields.length > 0 ? landingCc.fields : [];
    const nameFld = landingFields.find((f: any) => f.id === 'name');
    const phoneFld = landingFields.find((f: any) => f.id === 'phone');
    const altPhoneFld = landingFields.find((f: any) => f.id === 'alt_phone');
    const districtFld = landingFields.find((f: any) => f.id === 'district');
    const thanaFld = landingFields.find((f: any) => f.id === 'thana');
    const addrFld = landingFields.find((f: any) => f.id === 'address');
    const noteFld = landingFields.find((f: any) => f.id === 'note');
    const customExtraFields = landingFields.filter((f: any) => f.enabled && !['name', 'phone', 'alt_phone', 'address', 'district_thana', 'district', 'thana', 'note'].includes(f.id));

    return (
      <section className="ll-sec ll-sec-light ll-sec-order" id="order">
        <div className="ll-inner">
          {landingCc.showOfferTimer && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 14px', marginBottom: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: '#dc2626', fontSize: 13, fontWeight: 700 }}>
              <span>{landingCc.timerHeadline || '🔥 বিশেষ অফার শেষ হতে বাকি:'}</span>
              <span style={{ background: '#dc2626', color: '#fff', padding: '2px 8px', borderRadius: 4, fontVariantNumeric: 'tabular-nums' }}>
                {landingCc.timerMinutes || 15}:00
              </span>
            </div>
          )}
          {landingCc.showScarcity && (
            <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', borderRadius: 8, padding: '8px 12px', marginBottom: 16, textAlign: 'center', fontSize: 12.5, fontWeight: 700, color: '#b45309' }}>
              {landingCc.scarcityText || '⚡ আর মাত্র ৭টি পণ্য স্টকে আছে! দ্রুত অর্ডার করুন'}
            </div>
          )}
          <h2 className="ll-order-form-title">{landingCc.headerTitle || 'অর্ডার করতে নিচের ফর্মটি পূরন করুন'}</h2>

          <div className="ll-checkout-container">
            <form onSubmit={handleOrder} className="ll-form">
              {/* Product Selection */}
              <div className="ll-card ll-product-options-wrap">
                <h3 className="ll-checkout-heading">{landingCc.sectionTitleProducts || 'Your Products'}</h3>

              <div className="ll-qty-options">
                {packagesList.map((prod: any) => {
                  const isSelected = selectedProduct === prod.id;
                  const q = qty[prod.id] || 1;
                  return (
                    <div
                      key={prod.id}
                      className={`ll-product-card ${isSelected ? 'selected' : ''} ${prod.popular ? 'highlight' : ''}`}
                      onClick={() => handleSelectPackage(prod)}
                    >
                      {prod.popular && <span className="ll-highlight-badge">সর্বাধিক জনপ্রিয়</span>}

                      <div className="ll-product-card-body">
                        <div className="ll-radio-wrap">
                          <input
                            type="radio"
                            name="ll-product"
                            checked={isSelected}
                            onChange={() => handleSelectPackage(prod)}
                            id={`prod-${prod.id}`}
                          />
                          <label htmlFor={`prod-${prod.id}`}></label>
                        </div>

                        {prod.image && (
                          <div className="ll-card-thumb">
                            <img src={prod.image} alt={prod.title} />
                          </div>
                        )}

                        <div className="ll-card-content">
                          <div className="ll-card-title">
                              {prod.title}
                              {prod.sku && (
                                <span style={{ display: 'inline-block', marginLeft: 8, fontSize: 11, background: 'rgba(239, 68, 68, 0.08)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.25)', padding: '1px 6px', borderRadius: 4, fontWeight: 700 }}>
                                  SKU: {prod.sku}
                                </span>
                              )}
                            </div>

                          <div className="ll-card-footer">
                            <div className="ll-stepper">
                              <button
                                type="button"
                                onClick={(e) => handleQtyChange(prod.id, -1, e)}
                                className="ll-stepper-btn"
                              >
                                −
                              </button>
                              <span className="ll-stepper-val">{q}</span>
                              <button
                                type="button"
                                onClick={(e) => handleQtyChange(prod.id, 1, e)}
                                className="ll-stepper-btn"
                              >
                                +
                              </button>
                            </div>

                            <div className="ll-card-price">
                              {prod.originalPrice && Number(prod.originalPrice) > Number(prod.price) && (
                                <span style={{ textDecoration: 'line-through', color: '#9ca3af', fontSize: 13, marginRight: 8, fontWeight: 500 }}>
                                  {taka(Number(prod.originalPrice) * q)}
                                </span>
                              )}
                              <span className="ll-price-num">{taka(prod.price * q)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Optional Color / Variant Selector */}
              {colorOptions.length > 0 && (
                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(229,231,235,0.7)' }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#1F2937', marginBottom: 10 }}>
                    পছন্দের কালার / ভ্যারিয়েন্ট নির্বাচন করুন:
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {colorOptions.map((cName) => {
                      const active = selectedColor === cName;
                      return (
                        <button
                          key={cName}
                          type="button"
                          onClick={() => setSelectedColor(cName)}
                          style={{
                            padding: '8px 18px',
                            borderRadius: 999,
                            fontSize: 14,
                            fontWeight: 700,
                            cursor: 'pointer',
                            border: active ? `2px solid ${primaryHex}` : '1.5px solid #d1d5db',
                            background: active ? primaryHex : '#ffffff',
                            color: active ? '#ffffff' : '#374151',
                            boxShadow: active ? `0 4px 12px rgba(${primaryRgb}, 0.25)` : 'none',
                            transition: 'all 0.2s ease',
                          }}
                        >
                          {active ? `✓ ${cName}` : cName}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Billing Details */}
            <div className="ll-card ll-billing-details-wrap">
              <h3 className="ll-checkout-heading">{landingCc.sectionTitleBilling || 'Billing details'}</h3>

              <div className="ll-field-group">
                <label className="ll-label">
                  {nameFld?.label || 'আপনার নাম'} <span className="ll-req">*</span>
                </label>
                <input
                  type="text"
                  required
                  className="ll-input"
                  placeholder={nameFld ? (nameFld.placeholder !== undefined ? nameFld.placeholder : 'আপনার সম্পূর্ণ নাম লিখুন') : 'আপনার সম্পূর্ণ নাম লিখুন'}
                  value={name}
                  onFocus={triggerInitiateCheckout}
                  onChange={(e) => setName(e.target.value)}
                />
                {nameFld?.helper && <small style={{ display: 'block', fontSize: 11, color: '#6b7280', marginTop: 4 }}>{nameFld.helper}</small>}
              </div>

              {(showLandingDistrict || showLandingThana) && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: (showLandingDistrict && showLandingThana && districtFld?.width !== 'full' && thanaFld?.width !== 'full') ? 'repeat(auto-fit, minmax(150px, 1fr))' : '1fr',
                    gap: 12,
                    marginBottom: 14,
                  }}
                >
                  {showLandingDistrict && (
                    <div className="ll-field-group" style={{ marginBottom: 0 }}>
                      <label className="ll-label">
                        {districtFld?.label || 'জেলা (District)'} {reqLandingDistrict && <span className="ll-req">*</span>}
                      </label>
                      <select
                        className="ll-input"
                        required={reqLandingDistrict}
                        value={district}
                        onFocus={triggerInitiateCheckout}
                        onChange={(e) => {
                          const d = e.target.value;
                          setDistrict(d);
                          setThana('');
                          if (d) setShippingZone(d === 'Dhaka' ? 'inside' : 'outside');
                        }}
                      >
                        <option value="">{districtFld?.placeholder || 'জেলা নির্বাচন করুন'}</option>
                        {bdDistricts.map((d) => (
                          <option key={d} value={d}>{d}</option>
                        ))}
                      </select>
                      {districtFld?.helper && <small style={{ display: 'block', fontSize: 11, color: '#6b7280', marginTop: 4 }}>{districtFld.helper}</small>}
                    </div>
                  )}

                  {showLandingThana && (
                    <div className="ll-field-group" style={{ marginBottom: 0 }}>
                      <label className="ll-label">
                        {thanaFld?.label || 'থানা / উপজেলা (Thana)'} {reqLandingThana && <span className="ll-req">*</span>}
                      </label>
                      {showLandingDistrict ? (
                        <select
                          className="ll-input"
                          required={reqLandingThana}
                          disabled={!district}
                          value={thana}
                          onFocus={triggerInitiateCheckout}
                          onChange={(e) => setThana(e.target.value)}
                        >
                          <option value="">
                            {district ? (thanaFld?.placeholder || 'থানা / উপজেলা নির্বাচন করুন') : 'আগে জেলা নির্বাচন করুন'}
                          </option>
                          {(district ? (BD_GEO[district] || []) : []).map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      ) : (
                        <select
                          className="ll-input"
                          required={reqLandingThana}
                          value={thana && district ? `${district}|||${thana}` : ''}
                          onFocus={triggerInitiateCheckout}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (!raw) { setThana(''); setDistrict(''); return; }
                            const [d, t] = raw.split('|||');
                            setDistrict(d || '');
                            setThana(t || '');
                            if (d) setShippingZone(d === 'Dhaka' ? 'inside' : 'outside');
                          }}
                        >
                          <option value="">{thanaFld?.placeholder || 'থানা / উপজেলা নির্বাচন করুন'}</option>
                          {bdDistricts.map((d) => (
                            <optgroup key={d} label={d}>
                              {(BD_GEO[d] || []).map((t) => (
                                <option key={`${d}-${t}`} value={`${d}|||${t}`}>{t} ({d})</option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      )}
                      {thanaFld?.helper && <small style={{ display: 'block', fontSize: 11, color: '#6b7280', marginTop: 4 }}>{thanaFld.helper}</small>}
                    </div>
                  )}
                </div>
              )}

              {showLandingAddress && (
                <div className="ll-field-group">
                  <label className="ll-label">
                    {addrFld?.label || 'আপনার সম্পূর্ণ ঠিকানা'} {reqLandingAddress && <span className="ll-req">*</span>}
                  </label>
                  <input
                    type="text"
                    required={reqLandingAddress}
                    className="ll-input"
                    placeholder={addrFld ? (addrFld.placeholder !== undefined ? addrFld.placeholder : 'জেলা, থানা, এলাকা ও বাসার ঠিকানা লিখুন') : 'জেলা, থানা, এলাকা ও বাসার ঠিকানা লিখুন'}
                    value={address}
                    onFocus={triggerInitiateCheckout}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                  {addrFld?.helper && <small style={{ display: 'block', fontSize: 11, color: '#6b7280', marginTop: 4 }}>{addrFld.helper}</small>}
                </div>
              )}

              <div className="ll-field-group">
                <label className="ll-label" htmlFor="ll-phone-input">
                  {phoneFld?.label || 'আপনার ফোন নাম্বার'} <span className="ll-req">*</span>
                </label>
                <div className="ll-phone-input-wrap">
                  <div className="ll-phone-flag" aria-hidden="true">
                    <span className="ll-flag-icon">🇧🇩</span>
                    <span className="ll-country-code">+88</span>
                  </div>
                  <input
                    id="ll-phone-input"
                    type="tel"
                    required
                    inputMode="numeric"
                    autoComplete="tel"
                    maxLength={11}
                    className={`ll-input ll-phone-input ${phoneValidation.state === 'valid' ? 'll-input-valid' : phoneValidation.state === 'invalid' ? 'll-input-invalid' : ''}`}
                    placeholder={phoneFld ? (phoneFld.placeholder !== undefined ? phoneFld.placeholder : '01XXXXXXXXX') : '01XXXXXXXXX'}
                    value={phone}
                    onFocus={triggerInitiateCheckout}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                  />
                </div>
                {phoneValidation.state !== 'empty' && (
                  <div className={`ll-phone-helper ${phoneValidation.state === 'valid' ? 'valid' : phoneValidation.state === 'invalid' ? 'error' : 'info'}`}>
                    <span>{phoneValidation.message}</span>
                  </div>
                )}
              </div>

              {altPhoneFld?.enabled && (
                <div className="ll-field-group" style={{ marginTop: 12 }}>
                  <label className="ll-label">
                    {altPhoneFld.label || 'বিকল্প মোবাইল নম্বর (ঐচ্ছিক)'}
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    className="ll-input"
                    placeholder={altPhoneFld.placeholder !== undefined ? altPhoneFld.placeholder : ''}
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                  />
                  {altPhoneFld?.helper && <small style={{ display: 'block', fontSize: 11, color: '#6b7280', marginTop: 4 }}>{altPhoneFld.helper}</small>}
                </div>
              )}

              {noteFld?.enabled && (
                <div className="ll-field-group" style={{ marginTop: 12 }}>
                  <label className="ll-label">
                    {noteFld.label || 'অর্ডার নোট (ঐচ্ছিক)'} {noteFld.required && <span className="ll-req">*</span>}
                  </label>
                  <input
                    type="text"
                    required={!!noteFld.required}
                    className="ll-input"
                    placeholder={noteFld.placeholder !== undefined ? noteFld.placeholder : ''}
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                  />
                  {noteFld?.helper && <small style={{ display: 'block', fontSize: 11, color: '#6b7280', marginTop: 4 }}>{noteFld.helper}</small>}
                </div>
              )}

              {/* Dynamic Custom Fields */}
              {customExtraFields.map((cf: any) => (
                <div key={cf.id} className="ll-field-group" style={{ marginTop: 12 }}>
                  <label className="ll-label">
                    {cf.label} {cf.required && <span className="ll-req">*</span>}
                  </label>
                  {cf.type === 'select' && cf.options && cf.options.length > 0 ? (
                    <select
                      className="ll-input"
                      value={extraValues[cf.id] || ''}
                      onChange={(e) => setExtraValues({ ...extraValues, [cf.id]: e.target.value })}
                    >
                      <option value="">{cf.placeholder || `Select ${cf.label}`}</option>
                      {cf.options.map((opt: string, i: number) => (
                        <option key={i} value={opt}>{opt}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={cf.type === 'number' ? 'number' : cf.type === 'tel' ? 'tel' : 'text'}
                      className="ll-input"
                      placeholder={cf.placeholder !== undefined ? cf.placeholder : ''}
                      value={extraValues[cf.id] || ''}
                      onChange={(e) => setExtraValues({ ...extraValues, [cf.id]: e.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>

            {/* Shipping */}
            <div className="ll-card ll-shipping-wrap">
              <h3 className="ll-checkout-heading">{landingCc.sectionTitleShipping || 'Shipping (ডেলিভারি এলাকা)'}</h3>
              {isFreeDelivery ? (
                <div className="ll-shipping-option">
                  <input type="radio" checked readOnly id="free-ship" />
                  <label htmlFor="free-ship" style={{ fontWeight: 700, color: '#047857' }}>
                    সম্পূর্ণ ফ্রি ডেলিভারি (Free Shipping — ৳0)
                  </label>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label
                    htmlFor="ship-inside"
                    onClick={() => setShippingZone('inside')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: 12,
                      border: shippingZone === 'inside' ? `2px solid ${primaryHex}` : '1.5px solid #e5e7eb',
                      background: shippingZone === 'inside' ? `rgba(${primaryRgb}, 0.06)` : '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, color: '#111827', fontSize: 15 }}>
                      <input
                        type="radio"
                        id="ship-inside"
                        name="ll-shipping-zone"
                        checked={shippingZone === 'inside'}
                        onChange={() => setShippingZone('inside')}
                        style={{ accentColor: primaryHex, width: 18, height: 18 }}
                      />
                      <span>ঢাকার ভেতরে (Inside Dhaka)</span>
                    </span>
                    <strong style={{ fontSize: 16, color: primaryHex }}>{taka(delInside)}</strong>
                  </label>

                  <label
                    htmlFor="ship-outside"
                    onClick={() => setShippingZone('outside')}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 16px',
                      borderRadius: 12,
                      border: shippingZone === 'outside' ? `2px solid ${primaryHex}` : '1.5px solid #e5e7eb',
                      background: shippingZone === 'outside' ? `rgba(${primaryRgb}, 0.06)` : '#ffffff',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, color: '#111827', fontSize: 15 }}>
                      <input
                        type="radio"
                        id="ship-outside"
                        name="ll-shipping-zone"
                        checked={shippingZone === 'outside'}
                        onChange={() => setShippingZone('outside')}
                        style={{ accentColor: primaryHex, width: 18, height: 18 }}
                      />
                      <span>ঢাকার বাইরে (Outside Dhaka)</span>
                    </span>
                    <strong style={{ fontSize: 16, color: primaryHex }}>{taka(delOutside)}</strong>
                  </label>
                </div>
              )}
            </div>

            {/* Order Review Table */}
            <div className="ll-card ll-order-review-wrap">
              <h3 className="ll-checkout-heading">Your order</h3>

              <table className="ll-order-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th style={{ textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      {currentItem.title}
                      {selectedColor ? ` (${selectedColor})` : ''} <strong>&times; {currentQty}</strong>
                    </td>
                    <td style={{ textAlign: 'right' }}>{taka(subtotal)}</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <th>Subtotal</th>
                    <td style={{ textAlign: 'right' }}>{taka(subtotal)}</td>
                  </tr>
                  <tr>
                    <th>Shipment</th>
                    <td style={{ textAlign: 'right' }}>
                      {isFreeDelivery
                        ? 'Free shipping (৳0)'
                        : `${shippingZone === 'inside' ? 'ঢাকার ভেতরে' : 'ঢাকার বাইরে'}: ${taka(shippingCost)}`}
                    </td>
                  </tr>
                  <tr className="ll-total-row">
                    <th>Total</th>
                    <td style={{ textAlign: 'right' }}>
                      <strong>{taka(total)}</strong>
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* 1-Click Order Bump Offer */}
            {landingCc.showOrderBump && (
              <div className="ll-card" style={{ background: '#fffbeb', border: '2px dashed #f59e0b', marginBottom: 16 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#b45309', marginBottom: 6 }}>
                  {landingCc.bumpHeadline || '🔥 বিশেষ অফার! এই অর্ডারে এক ক্লিকে যোগ করুন:'}
                </div>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={!!bumpAccepted}
                    onChange={(e) => setBumpAccepted(e.target.checked)}
                    style={{ marginTop: 3, width: 18, height: 18, accentColor: '#d97706' }}
                  />
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#92400e' }}>
                      {landingCc.bumpTitle || 'প্রিমিয়াম গিফট বক্স'} (+৳{landingCc.bumpPrice || 190})
                    </div>
                    <div style={{ fontSize: 12, color: '#b45309', marginTop: 2 }}>
                      {landingCc.bumpDescription || 'আপনার পণ্যটি আরও সুরক্ষিত ও আকর্ষণীয় গিফট প্যাকেজে পেতে টিক দিন।'}
                    </div>
                  </div>
                </label>
              </div>
            )}

            {/* Payment Method */}
              <div className="ll-payment-method">
                <div className="ll-payment-title">
                  <input type="radio" checked readOnly id="pay-cod" />
                  <label htmlFor="pay-cod">ক্যাশ অন ডেলিভারি</label>
                </div>
                <div className="ll-payment-desc">পন্য হাতে পেয়ে মূল্য পরিশোধ করুন।</div>
              </div>

              {/* Privacy disclaimer */}
              <p className="ll-privacy-notice">
                Your personal data will be used to process your order, support your experience throughout this website, and for other purposes described in our privacy policy.
              </p>

              {error && <div className="ll-form-error">{error}</div>}

              {/* Place Order CTA Button */}
              <button
                type="submit"
                disabled={loading}
                className="ll-submit-order-btn"
                id="place_order"
                style={{
                  background: landingCc.buttonColor || primaryHex,
                  color: landingCc.buttonTextColor || '#ffffff',
                  boxShadow: landingCc.buttonColor ? `0 6px 20px ${landingCc.buttonColor}55` : undefined,
                  animation: landingCc.buttonPulse ? 'saPulsePreview 1.8s infinite' : undefined,
                }}
              >
                <span>
                  {loading
                    ? 'অর্ডার প্রসেস হচ্ছে...'
                    : (landingCc.buttonText
                        ? `${landingCc.buttonText}  ${total}.00 ৳`
                        : `Place Order  ${total}.00 ৳`)}
                </span>
                {landingCc.buttonSubtitle && (
                  <span style={{ display: 'block', fontSize: 11, fontWeight: 500, opacity: 0.9, marginTop: 2 }}>
                    {landingCc.buttonSubtitle}
                  </span>
                )}
              </button>

              {landingCc.showTrustBadges !== false && (
                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#4b5563', textAlign: 'center' }}>
                  <div>{landingCc.trustBadge1 || '🔒 ১০০% নিরাপদ ক্যাশ অন ডেলিভারি (কোনো অগ্রিম টাকা ছাড়াই)'}</div>
                  <div>{landingCc.trustBadge2 || '🚚 সারা দেশে ২-৩ দিনে দ্রুত ও নিশ্চিত হোম ডেলিভারি'}</div>
                  <div>{landingCc.trustBadge3 || '📦 পার্সেল রিসিভ করার সময় চেক করে নেওয়ার সুযোগ'}</div>
                </div>
              )}
            </div>
          </form>
        </div>
      </div>
    </section>
  );
};

  // If page is set to Custom HTML mode, render custom HTML with embedded or custom checkout form
  if (cfg.mode === 'html' && cfg.customHtml) {
    const phone = cfg.phone || '09638752122';
    const rawWa = String(cfg.whatsapp || '8801351107157').replace(/[^0-9]/g, '');
    const waUrl = `https://wa.me/${rawWa}`;
    let rawHtml = String(cfg.customHtml || '')
      .replaceAll('https://wa.me/[WHATSAPP]', waUrl)
      .replaceAll('wa.me/[WHATSAPP]', `wa.me/${rawWa}`)
      .replaceAll('[PHONE]', phone)
      .replaceAll('{{phone}}', phone)
      .replaceAll('[WHATSAPP_URL]', waUrl)
      .replaceAll('[WHATSAPP]', waUrl)
      .replaceAll('{{whatsapp}}', waUrl)
      .replaceAll('[WHATSAPP_NUMBER]', rawWa);
    const isFullHtmlDoc = /<!doctype\s+html|<html[\s>]/i.test(rawHtml);
    if (isFullHtmlDoc) {
      const bridgeScript = `<script>(function(){window.fbq=function(){if(window.parent&&typeof window.parent.fbq==='function'){window.parent.fbq.apply(window.parent,arguments);}};window._fbq=window.fbq;document.addEventListener('click',function(e){var hashLink=e.target&&e.target.closest?e.target.closest('a[href^="#"]'):null;if(hashLink){var hid=(hashLink.getAttribute('href')||'').slice(1);if(hid){var targetEl=document.getElementById(hid);if(targetEl){e.preventDefault();targetEl.scrollIntoView({behavior:'smooth'});return;}}}var el=e.target&&e.target.closest?e.target.closest('a[href^="tel:"],[data-saika-call]'):null;if(el&&!el.hasAttribute('data-direct-tel')){e.preventDefault();try{window.parent.dispatchEvent(new CustomEvent('open-saika-ai-call'));}catch(_){}}},true);window.secrateSubmitOrder=function(p){if(window.parent&&typeof window.parent.secrateSubmitOrder==='function'){return window.parent.secrateSubmitOrder(p);}return Promise.reject(new Error('অর্ডার সিস্টেম প্রস্তুত নয়, পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।'));};document.addEventListener('submit',function(e){var f=e.target;if(!f||f.tagName!=='FORM'||f.hasAttribute('data-no-intercept'))return;var pick=function(){for(var i=0;i<arguments.length;i++){var k=arguments[i];var els=f.querySelectorAll('input,textarea,select');for(var j=0;j<els.length;j++){var el=els[j];var h=(el.name+' '+el.id+' '+el.placeholder).toLowerCase();if(h.indexOf(k)!==-1&&el.value&&el.value.trim())return el.value.trim();}}return '';};var ph=pick('phone','mobile','tel','number','ফোন','মোবাইল');var nm=pick('name','customername','fullname','নাম');var ad=pick('address','location','thikana','ঠিকানা');var actCol=f.querySelector('[data-color].active,[data-color].selected,input[type="radio"][name*="color" i]:checked')||document.querySelector('[data-color].active,[data-color].selected,input[type="radio"][name*="color" i]:checked');var col=pick('color','colour','রং','কালার','variant')||(actCol?(actCol.getAttribute('data-color')||actCol.value||actCol.textContent||'').trim():'');var img=(actCol&&(actCol.getAttribute('data-image')||actCol.getAttribute('data-img')||(actCol.querySelector('img')&&actCol.querySelector('img').getAttribute('src'))))||'';if(ph&&nm&&ad&&window.secrateSubmitOrder){try{window.secrateSubmitOrder({name:nm,phone:ph,address:ad,area:pick('area','zone','delivery','shipping'),qty:pick('qty','quantity')||'1',color:col,size:pick('size','সাইজ'),price:pick('price','amount','total')||undefined,productName:pick('product','package','item')||undefined,image:img||undefined});}catch(_){}}});})();<\/script>`;
      const docWithBridge = /<\/body>/i.test(rawHtml) ? rawHtml.replace(/<\/body>/i, `${bridgeScript}</body>`) : `${rawHtml}${bridgeScript}`;
      return (
        <div key="ll-iframe" className="custom-html-landing" style={{ width: '100%', height: '100vh', overflow: 'hidden', margin: 0, padding: 0 }}>
          <iframe
            title={cfg.title || 'Landing Page'}
            srcDoc={docWithBridge}
            style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
            allow="autoplay; fullscreen; microphone"
          />
          {renderOrderSuccessModal()}
        </div>
      );
    }
    const isReactCode = /^\s*import\s+React|export\s+default\s+function|\buseState\s*\(/m.test(rawHtml);
    const hasOrderTag = rawHtml.includes('[ORDER_FORM]');
    const hasCustomForm = isReactCode || Boolean(cfg.hideDefaultCheckout) || rawHtml.includes('[CUSTOM_CHECKOUT]') || (!hasOrderTag && /<form[\s>]/i.test(rawHtml));
    const cleanCustomHtml = rawHtml.replaceAll('[CUSTOM_CHECKOUT]', '');
    return (
      <div
        key="ll-custom-html"
        className="custom-html-landing"
        style={{ ...themeVars, fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', system-ui, sans-serif", lineHeight: 1.6, overflowX: 'hidden', width: '100%' }}
      >
        <style>{`
          .custom-html-landing { overflow-x: hidden; width: 100%; max-width: 100vw; }
          .custom-html-landing header, .custom-html-landing section, .custom-html-landing footer { position: static; width: auto; height: auto; }
          .custom-html-landing img, .custom-html-landing video { max-width: 100%; }
          ${cfg.headlineFontSize ? `@media (min-width: 641px) { .custom-html-landing h1 { font-size: ${cfg.headlineFontSize}px !important; } }` : ''}
          @media (max-width: 640px) {
            .custom-html-landing { font-size: 14.5px; }
            .custom-html-landing h1 { font-size: ${cfg.headlineMobileFontSize ? `${cfg.headlineMobileFontSize}px` : 'clamp(1.4rem, 5.8vw, 2.2rem)'} !important; line-height: 1.4 !important; text-wrap: balance !important; letter-spacing: normal !important; }
            .custom-html-landing h2 { font-size: clamp(1.2rem, 4.8vw, 1.8rem) !important; line-height: 1.4 !important; text-wrap: balance !important; }
            .custom-html-landing h3 { font-size: clamp(1.05rem, 4vw, 1.4rem) !important; line-height: 1.42 !important; }
            .custom-html-landing input, .custom-html-landing select, .custom-html-landing textarea { font-size: 16px !important; }
          }
        `}</style>
        {isReactCode ? (
          <div id="custom-react-root" />
        ) : hasOrderTag ? (
          <>
            <div dangerouslySetInnerHTML={{ __html: cleanCustomHtml.split('[ORDER_FORM]')[0] }} />
            {renderCheckoutForm()}
            <div dangerouslySetInnerHTML={{ __html: cleanCustomHtml.split('[ORDER_FORM]')[1] }} />
          </>
        ) : hasCustomForm ? (
          <div dangerouslySetInnerHTML={{ __html: cleanCustomHtml }} />
        ) : (
          <>
            <div dangerouslySetInnerHTML={{ __html: cleanCustomHtml }} />
            {renderCheckoutForm()}
          </>
        )}
        {renderOrderSuccessModal()}
      </div>
    );
  }

  return (
    <div className="lovelock-landing" style={themeVars}>
      {/* Dynamic Manual Font Size overrides if configured */}
      {(cfg.headlineFontSize || cfg.headlineMobileFontSize || cfg.subtitleFontSize) && (
        <style>{`
          ${cfg.headlineFontSize ? `@media (min-width: 769px) { .lovelock-landing .ll-title-main { font-size: ${cfg.headlineFontSize}px !important; } }` : ''}
          ${cfg.headlineMobileFontSize ? `@media (max-width: 768px) { .lovelock-landing .ll-title-main { font-size: ${cfg.headlineMobileFontSize}px !important; } }` : ''}
          ${cfg.subtitleFontSize ? `.lovelock-landing .ll-subtitle { font-size: ${cfg.subtitleFontSize}px !important; }` : ''}
        `}</style>
      )}

      {/* iOS Ambient Glow Orbs for Glass Refraction */}
      <div className="ll-ambient-mesh" aria-hidden="true">
        <span className="ll-orb ll-orb-1" />
        <span className="ll-orb ll-orb-2" />
        <span className="ll-orb ll-orb-3" />
      </div>

      {/* SECTION 1: HERO */}
      {cfg.showHero !== false && (
        <section className="ll-sec ll-sec-hero">
          <div className="ll-inner">
            {cfg.badgeTop && (
              <div className="ll-pill-badge ll-pill-badge-red">
                <CheckCircleIcon color={primaryHex} size={16} />
                <span>{cfg.badgeTop}</span>
              </div>
            )}

            <h1 className="ll-title-main">{cfg.headline || cfg.title}</h1>

            {cfg.subtitle && <p className="ll-subtitle">{cfg.subtitle}</p>}

            {cfg.badgeGuarantee && (
              <div className="ll-pill-badge ll-pill-badge-green">
                <CheckCircleIcon color="#065F46" size={16} />
                <span>{cfg.badgeGuarantee}</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 2: VIDEO & CTA */}
      {cfg.showVideo !== false && cfg.videoUrl && parsedVideo.embedUrl && (
        <section className="ll-sec ll-sec-crimson">
          <div className="ll-inner">
            <button onClick={scrollToOrder} className="ll-pulse-btn" id="pulse-button">
              <CartIcon size={24} />
              <span>অর্ডার করতে ক্লিক করুন</span>
            </button>

            <div className={`ll-video-wrap ${parsedVideo.type === 'youtube-shorts' ? 'll-video-shorts' : ''}`}>
              {parsedVideo.type === 'youtube' || parsedVideo.type === 'youtube-shorts' || parsedVideo.type === 'facebook' ? (
                <iframe
                  key={parsedVideo.embedUrl}
                  className={`ll-video-iframe ${parsedVideo.type === 'youtube-shorts' ? 'll-iframe-shorts' : ''}`}
                  src={parsedVideo.embedUrl}
                  title={cfg.headline || cfg.title || 'Product Video'}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              ) : (
                <video
                  key={parsedVideo.embedUrl}
                  className="ll-video"
                  src={parsedVideo.embedUrl}
                  poster={cfg.videoPoster || (cfg.videoUrl.includes('lovelock-video.mp4') ? '/landing/lovelock-poster.jpg' : undefined)}
                  controls
                  playsInline
                  preload="metadata"
                  controlsList="nodownload"
                />
              )}
            </div>

            {cfg.videoBadge && (
              <div className="ll-pill-badge ll-pill-badge-subcrimson">
                <CheckCircleIcon color="#FAFAFA" size={16} />
                <span>{cfg.videoBadge}</span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 3: PRODUCT INTRO */}
      <section className="ll-sec ll-sec-product">
        <div className="ll-inner">
          <h2 className="ll-sec-title ll-text-crimson">{cfg.productTitle || cfg.headline || cfg.title}</h2>
          {cfg.productTagline && <p className="ll-sec-tagline ll-text-crimson">{cfg.productTagline}</p>}

          {cfg.heroImage && (
            <div className="ll-product-img-box">
              <img
                src={cfg.heroImage}
                alt={cfg.productTitle || cfg.title}
                className="ll-product-hero-img"
                loading="lazy"
                decoding="async"
              />
            </div>
          )}

          <h2 className="ll-package-title">{cfg.packageTitle}</h2>

          <div className="ll-offer-price-box">
            <button onClick={scrollToOrder} className="ll-pulse-price" id="pulse-button">
              {cfg.offerPriceText}
            </button>
            {cfg.freeDeliveryText && <p className="ll-free-ship-note">{cfg.freeDeliveryText}</p>}
          </div>
        </div>
      </section>

      {/* SECTION 4: BENEFITS & USAGE GUIDE */}
      <section className="ll-sec ll-sec-crimson ll-benefits-sec">
        <div className="ll-inner">
          <button onClick={scrollToOrder} className="ll-pulse-btn" id="pulse-button">
            <CartIcon size={24} />
            <span>অর্ডার করতে ক্লিক করুন</span>
          </button>

          {benefitsList.length > 0 && (
            <>
              <div className="ll-pill-badge ll-pill-badge-subcrimson" style={{ marginTop: '20px' }}>
                <span>বিশেষ সুবিধা ও কার্যকারিতা</span>
              </div>

              <h2 className="ll-white-heading">{cfg.benefitsHeading}</h2>

              <div className="ll-cards-grid">
                {benefitsList.map((item: string, i: number) => (
                  <div key={i} className="ll-benefit-card">
                    <SolidCheckIcon color="#05D352" size={24} />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Usage Guide */}
          {(usageStepsList.length > 0 || cfg.usageImage) && (
            <>
              <div className="ll-pill-badge ll-pill-badge-subcrimson" style={{ marginTop: '35px' }}>
                <span>সহজ নির্দেশিকা</span>
              </div>

              <h2 className="ll-white-heading">{cfg.usageHeading}</h2>

              <div className="ll-usage-wrap">
                {usageStepsList.length > 0 && (
                  <div className="ll-usage-card">
                    {usageStepsList.map((step: string, i: number) => (
                      <div key={i} className="ll-usage-item">
                        <SolidCheckIcon color={primaryHex} size={22} />
                        <span>{step}</span>
                      </div>
                    ))}
                  </div>
                )}

                {cfg.usageImage && (
                  <div className="ll-usage-img-box">
                    <img
                      src={cfg.usageImage}
                      alt={cfg.usageHeading}
                      className="ll-usage-img"
                      loading="lazy"
                      decoding="async"
                    />
                    {cfg.usageCaption && <div className="ll-usage-caption">{cfg.usageCaption}</div>}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* SECTION 5: CUSTOMER REVIEWS HEADER */}
      {reviewsList.length > 0 && (
        <section className="ll-sec ll-sec-light">
          <div className="ll-inner">
            <button onClick={scrollToOrder} className="ll-pulse-btn" id="pulse-button">
              <CartIcon size={24} />
              <span>অর্ডার করতে ক্লিক করুন</span>
            </button>

            <h2 className="ll-reviews-main-title">
              অর্ডার করার পূর্বে <span className="ll-red-underlined">কাস্টমারদের মতামত</span> দেখে নিন
            </h2>
          </div>
        </section>
      )}

      {/* SECTION 6: REVIEWS GALLERY & GUARANTEE */}
      <section className="ll-sec ll-sec-light" style={{ paddingTop: reviewsList.length > 0 ? '0px' : undefined }}>
        <div className="ll-inner">
          {reviewsList.length > 0 && (
            <>
              {cfg.reviewsBadge && (
                <div className="ll-pill-badge ll-pill-badge-pink">
                  <span>{cfg.reviewsBadge}</span>
                </div>
              )}

              {cfg.reviewsTitle && <h2 className="ll-reviews-sub-title">{cfg.reviewsTitle}</h2>}

              {/* Carousel */}
              <div className="ll-carousel-wrap">
                <div className="ll-carousel-track">
                  <div className="ll-carousel-slide">
                    <img
                      src={reviewsList[reviewIdx]}
                      alt={`কাস্টমার রিভিউ ${reviewIdx + 1}`}
                      className="ll-review-img"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                  {reviewsList.length > 1 && (
                    <div className="ll-carousel-slide ll-carousel-desktop-second">
                      <img
                        src={reviewsList[(reviewIdx + 1) % reviewsList.length]}
                        alt={`কাস্টমার রিভিউ ${((reviewIdx + 1) % reviewsList.length) + 1}`}
                        className="ll-review-img"
                        loading="lazy"
                        decoding="async"
                      />
                    </div>
                  )}
                </div>

                {reviewsList.length > 1 && (
                  <>
                    <button
                      className="ll-carousel-nav ll-nav-prev"
                      onClick={() => setReviewIdx((prev) => (prev - 1 + reviewsList.length) % reviewsList.length)}
                      aria-label="Previous review"
                    >
                      &#10094;
                    </button>
                    <button
                      className="ll-carousel-nav ll-nav-next"
                      onClick={() => setReviewIdx((prev) => (prev + 1) % reviewsList.length)}
                      aria-label="Next review"
                    >
                      &#10095;
                    </button>

                    <div className="ll-carousel-dots">
                      {reviewsList.map((_: any, i: number) => (
                        <span
                          key={i}
                          className={`ll-dot ${i === reviewIdx ? 'active' : ''}`}
                          onClick={() => setReviewIdx(i)}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}

          {/* Guarantee Box */}
          {(cfg.guaranteeBadge || cfg.guaranteeText) && (
            <div className="ll-guarantee-box">
              {cfg.guaranteeBadge && (
                <div className="ll-pill-badge ll-pill-badge-green" style={{ display: 'inline-flex', marginBottom: '14px' }}>
                  <CheckCircleIcon color="#065F46" size={16} />
                  <span>{cfg.guaranteeBadge}</span>
                </div>
              )}

              {cfg.guaranteeText && <p className="ll-guarantee-text">{cfg.guaranteeText}</p>}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 7: URGENCY & DIRECT CALL / WHATSAPP */}
      <section className="ll-sec ll-sec-pink-banner">
        <div className="ll-inner">
          <div className="ll-banner-buttons">
            <button onClick={scrollToOrder} className="ll-banner-btn ll-btn-delivery">
              {deliveryBannerLabel}
            </button>

            {phoneNum && (
              <a href={`tel:${phoneNum}`} onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('open-saika-ai-call')); }} className="ll-banner-btn ll-btn-phone">
                <PhoneIcon size={20} />
                <span>কল করুনঃ {phoneNum}</span>
              </a>
            )}

            {waNum && (
              <a
                href={`https://wa.me/${waNum}?text=${encodeURIComponent(waMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ll-banner-btn ll-btn-whatsapp"
              >
                <WhatsAppIcon size={24} variant="official" />
                <span>সরাসরি হোয়াটসঅ্যাপ</span>
              </a>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 8: CHECKOUT & PRODUCT SELECTION */}
      {renderCheckoutForm()}

      {/* SECTION 9: FOOTER */}
      <footer className="ll-sec ll-footer-sec">
        <div className="ll-inner ll-footer-inner">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
            {phoneNum && (
              <a href={`tel:${phoneNum}`} onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('open-saika-ai-call')); }} className="ll-footer-call-btn">
                <PhoneIcon size={18} />
                <span>কল করুনঃ {phoneNum}</span>
              </a>
            )}
            {waNum && (
              <a
                href={`https://wa.me/${waNum}?text=${encodeURIComponent(waMessage)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="ll-footer-call-btn"
                style={{ background: '#25D366', color: '#fff', border: '1px solid rgba(255,255,255,0.4)', gap: 8 }}
              >
                <WhatsAppIcon size={20} variant="official" />
                <span>হোয়াটসঅ্যাপে মেসেজ দিন</span>
              </a>
            )}
          </div>

          <div className="ll-footer-links">
            <a href="/info/privacy" onClick={(e) => { e.preventDefault(); go('info/privacy'); }}>Privacy policy</a>
            <span style={{ color: '#aaa' }}>|</span>
            <a href="/info/terms" onClick={(e) => { e.preventDefault(); go('info/terms'); }}>Terms & Conditions</a>
          </div>
        </div>
      </footer>

      {/* Sticky Bottom Order Bar for Mobile */}
      <div className="ll-mobile-sticky-bar">
        {phoneNum && (
          <a href={`tel:${phoneNum}`} onClick={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent('open-saika-ai-call')); }} className="ll-sticky-call" title="কল করুন">
            <PhoneIcon size={15} />
            <span>কল</span>
          </a>
        )}
        {waNum && (
          <a
            href={`https://wa.me/${waNum}?text=${encodeURIComponent(waMessage)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="ll-sticky-wa"
            title="হোয়াটসঅ্যাপে অর্ডার করুন"
          >
            <WhatsAppIcon size={16} variant="official" />
            <span>WhatsApp</span>
          </a>
        )}
        <button onClick={scrollToOrder} className="ll-sticky-order">
          <CartIcon size={17} />
          <span>অর্ডার করুন • {taka(total)}</span>
        </button>
      </div>

      {/* Floating WhatsApp Action Button */}
      {waNum && (
        <a
          className="ll-wafloat"
          href={`https://wa.me/${waNum}?text=${encodeURIComponent(waMessage)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat with us on WhatsApp"
          title="WhatsApp Chat"
        >
          <WhatsAppIcon size={34} variant="official" />
        </a>
      )}
      {renderOrderSuccessModal()}
    </div>
  );
}
