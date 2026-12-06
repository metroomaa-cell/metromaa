import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeOrder, getSource, taka, type Product, type Settings } from './api';
import { go } from './cart';
import { ecBeginCheckout, ecPurchase, pushUserData } from './analytics';
import type { Lang } from './language';

const BUYER_STORAGE_KEY = 'dot_express_buyer_v1';

function toLatinDigits(raw: string): string {
  const bn = '০১২৩৪৫৬৭৮৯';
  return String(raw || '').replace(/[০-৯]/g, (d) => String(bn.indexOf(d)));
}

function normalizeBdPhone(raw: string): { valid: boolean; clean: string; err?: string } {
  const digits = toLatinDigits(raw).replace(/\D/g, '');
  let clean = digits;
  if (clean.startsWith('880') && clean.length === 13) clean = '0' + clean.slice(3);
  else if (clean.length === 10 && clean.startsWith('1')) clean = '0' + clean;
  if (!/^01[3-9]\d{8}$/.test(clean)) {
    return { valid: false, clean, err: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)' };
  }
  return { valid: true, clean };
}

export interface ExpressOrderSheetProps {
  open: boolean;
  onClose: () => void;
  product: Product;
  currentPrice: number;
  qty: number;
  onQtyChange: (nextQty: number) => void;
  selectedColor: string;
  selectedSize: string;
  selectedVar: any;
  settings: Settings | null;
  language: Lang;
  onFullCheckout: () => void;
}

export function ExpressOrderSheet({
  open,
  onClose,
  product,
  currentPrice,
  qty,
  onQtyChange,
  selectedColor,
  selectedSize,
  selectedVar,
  settings,
  language,
  onFullCheckout,
}: ExpressOrderSheetProps) {
  const isBn = language === 'bn';
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [area, setArea] = useState<'inside' | 'outside'>('inside');
  const [manualZone, setManualZone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [savedProfileLoaded, setSavedProfileLoaded] = useState(false);

  // Restore saved buyer info for 1-tap repeat orders
  useEffect(() => {
    try {
      const raw = localStorage.getItem(BUYER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.name) setName(String(parsed.name));
        if (parsed?.phone) setPhone(String(parsed.phone));
        if (parsed?.address) setAddress(String(parsed.address));
        if (parsed?.area === 'outside' || parsed?.area === 'inside') {
          setArea(parsed.area);
          setManualZone(true);
        }
        if (parsed?.name && parsed?.phone && parsed?.address) {
          setSavedProfileLoaded(true);
        }
      }
    } catch {}
  }, []);

  // Lock body scroll & fire InitiateCheckout when sheet opens
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    try {
      ecBeginCheckout(
        currentPrice * qty,
        [{ id: product.id, name: product.name, price: currentPrice, qty }],
        { name: name || undefined, phone: phone || undefined, address: address || undefined }
      );
    } catch {}
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;

  const isDigital = Boolean((product as any).isDigital);
  const subtotal = currentPrice * qty;
  const freeMin = Number(settings?.freeDeliveryMin || 0);
  const freeShip = isDigital || (freeMin > 0 && subtotal >= freeMin);
  const insideFee = Number(settings?.deliveryInside ?? 80);
  const outsideFee = Number(settings?.deliveryOutside ?? 130);
  const deliveryFee = freeShip ? 0 : (area === 'inside' ? insideFee : outsideFee);
  const grandTotal = subtotal + deliveryFee;

  const variantLabel = [selectedColor, selectedSize, selectedVar?.title].filter(Boolean).join(' · ');

  const handleAddressChange = (val: string) => {
    setAddress(val);
    if (!manualZone && val.trim().length >= 3) {
      if (/ঢাকা|dhaka|mirpur|uttara|dhanmondi|gulshan|banani|mohammadpur|badda|rampura|motijheel|jatrabari|wari|tejgaon|bashundhara|খিলগাঁও|মিরপুর|উত্তরা|ধানমন্ডি|গুলশান|বনানী/i.test(val)) {
        setArea('inside');
      } else if (/চট্টগ্রাম|chittagong|chattogram|সিলেট|sylhet|রাজশাহী|rajshahi|খুলনা|khulna|বরিশাল|barisal|রংপুর|rangpur|ময়মনসিংহ|mymensingh|কুমিল্লা|comilla|গাজীপুর|gazipur|নারায়ণগঞ্জ|narayanganj|বগুড়া|bogra|যশোর|jessore|নোয়াখালী|noakhali|কক্সবাজার|cox/i.test(val)) {
        setArea('outside');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    const cleanName = name.trim();
    const cleanAddr = address.trim();
    if (!cleanName) {
      setErr(isBn ? 'অনুগ্রহ করে আপনার নাম লিখুন।' : 'Please enter your name.');
      return;
    }
    const ph = normalizeBdPhone(phone);
    if (!ph.valid) {
      setErr(isBn ? (ph.err || 'সঠিক মোবাইল নম্বর দিন।') : 'Please enter a valid 11-digit mobile number (01XXXXXXXXX).');
      return;
    }
    if (!isDigital && cleanAddr.length < 5) {
      setErr(isBn ? 'অনুগ্রহ করে সম্পূর্ণ ডেলিভারি ঠিকানা লিখুন।' : 'Please enter your complete delivery address.');
      return;
    }

    setBusy(true);
    try {
      try {
        localStorage.setItem(BUYER_STORAGE_KEY, JSON.stringify({ name: cleanName, phone: ph.clean, address: cleanAddr, area }));
        localStorage.setItem('secrate_visitor_profile', JSON.stringify({ name: cleanName, phone: ph.clean }));
      } catch {}

      try {
        pushUserData({ name: cleanName, phone: ph.clean, address: cleanAddr, city: area === 'inside' ? 'Dhaka' : 'Outside Dhaka' });
      } catch {}

      const variantDesc = [selectedColor ? `Color: ${selectedColor}` : '', selectedSize ? `Size: ${selectedSize}` : ''].filter(Boolean).join(' · ');
      const res = await placeOrder({
        items: [
          {
            id: selectedVar?.id ? `${product.id}-${selectedVar.id}` : product.id,
            productId: product.id,
            qty,
            size: selectedSize,
            color: selectedColor,
            variantId: selectedVar?.id,
            name: variantDesc ? `${product.name} (${variantDesc})` : (selectedVar ? `${product.name} (${selectedVar.title})` : product.name),
            price: currentPrice,
            image: product.image,
            isDigital,
          },
        ],
        customer: {
          name: cleanName,
          phone: ph.clean,
          address: isDigital ? 'Instant Digital Access' : cleanAddr,
          area: isDigital ? 'inside' : area,
          district: isDigital ? 'Digital' : (area === 'inside' ? 'Dhaka' : ''),
          thana: isDigital ? 'Instant' : '',
          source: getSource(),
        },
      });

      ecPurchase(
        res.id,
        res.total ?? grandTotal,
        [{ id: product.id, name: product.name, price: currentPrice, qty }],
        getSource(),
        {
          name: cleanName,
          phone: ph.clean,
          address: cleanAddr,
          city: area === 'inside' ? 'Dhaka' : 'Outside Dhaka',
        }
      );

      onClose();
      go(`confirm/${res.id}`);
    } catch (ex: any) {
      setErr(ex?.message || (isBn ? 'অর্ডার কনফার্ম করা যায়নি। আবার চেষ্টা করুন।' : 'Could not place order. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="eos-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={isBn ? 'দ্রুত অর্ডার' : 'Express Order'}>
      <div className="eos-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="eos-handle" />

        {/* Header */}
        <div className="eos-head">
          <div>
            <div className="eos-title">{isBn ? '⚡ ১০ সেকেন্ডে দ্রুত অর্ডার' : '⚡ 10-Second Express Order'}</div>
            <div className="eos-sub">
              {isBn ? 'অগ্রিম ০৳ · পার্সেল হাতে পেয়ে মূল্য পরিশোধ করুন' : '৳0 Advance · Cash on Delivery nationwide'}
            </div>
          </div>
          <button type="button" className="eos-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        {/* Compact Product Summary + Qty Stepper */}
        <div className="eos-item">
          <img src={product.image} alt={product.name} className="eos-thumb" />
          <div className="eos-item-info">
            <div className="eos-item-name">{product.name}</div>
            {variantLabel && <div className="eos-item-var">{variantLabel}</div>}
            <div className="eos-item-price">{taka(currentPrice)} × {qty} = <b>{taka(subtotal)}</b></div>
          </div>
          <div className="eos-qty">
            <button type="button" onClick={() => onQtyChange(Math.max(1, qty - 1))} aria-label="Decrease">−</button>
            <span>{qty}</span>
            <button type="button" onClick={() => onQtyChange(Math.min(20, qty + 1))} aria-label="Increase">+</button>
          </div>
        </div>

        {savedProfileLoaded && (
          <div className="eos-saved-note">
            <span>✓ {isBn ? 'আপনার আগের তথ্য অটো পূরণ করা হয়েছে — ১ ক্লিকে অর্ডার করুন' : 'Saved details filled — 1-tap order ready'}</span>
          </div>
        )}

        {err && <div className="eos-err">⚠️ {err}</div>}

        {/* Clean 3-Field Form */}
        <form className="eos-form" onSubmit={handleSubmit}>
          <div className="eos-field">
            <label>{isBn ? 'আপনার নাম *' : 'Full Name *'}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isBn ? 'যেমন: তানভীর আহমেদ' : 'e.g. Tanvir Ahmed'}
              autoComplete="name"
              required
            />
          </div>

          <div className="eos-field">
            <label>{isBn ? 'মোবাইল নম্বর *' : 'Mobile Number *'}</label>
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01XXXXXXXXX"
              autoComplete="tel"
              required
            />
          </div>

          {!isDigital && (
            <>
              <div className="eos-field">
                <label>{isBn ? 'সম্পূর্ণ ঠিকানা (বাসা, রোড, এলাকা, জেলা) *' : 'Full Delivery Address *'}</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => handleAddressChange(e.target.value)}
                  placeholder={isBn ? 'যেমন: বাসা ১২, রোড ৪, ধানমন্ডি, ঢাকা' : 'House, Road, Area, District'}
                  autoComplete="street-address"
                  required
                />
              </div>

              {/* 1-Tap Delivery Zone Pills */}
              <div className="eos-zones">
                <button
                  type="button"
                  className={'eos-zone-btn' + (area === 'inside' ? ' on' : '')}
                  onClick={() => { setArea('inside'); setManualZone(true); }}
                >
                  <span className="eos-zone-name">{isBn ? 'ঢাকা সিটি' : 'Inside Dhaka'}</span>
                  <span className="eos-zone-fee">{(freeShip || insideFee <= 0) ? (isBn ? 'ফ্রি' : 'FREE') : taka(insideFee)}</span>
                </button>
                <button
                  type="button"
                  className={'eos-zone-btn' + (area === 'outside' ? ' on' : '')}
                  onClick={() => { setArea('outside'); setManualZone(true); }}
                >
                  <span className="eos-zone-name">{isBn ? 'ঢাকার বাইরে' : 'Outside Dhaka'}</span>
                  <span className="eos-zone-fee">{(freeShip || outsideFee <= 0) ? (isBn ? 'ফ্রি' : 'FREE') : taka(outsideFee)}</span>
                </button>
              </div>
            </>
          )}

          {/* Clean Total Summary + Submit CTA */}
          <div className="eos-total-row">
            <span>{isBn ? 'সর্বমোট (ডেলিভারি সহ)' : 'Total Payable (COD)'}</span>
            <strong>{taka(grandTotal)}</strong>
          </div>

          <button type="submit" className="eos-submit" disabled={busy}>
            {busy
              ? (isBn ? 'অর্ডার প্রসেস হচ্ছে…' : 'Confirming Order…')
              : (isBn ? `✓ অর্ডার কনফার্ম করুন · ${taka(grandTotal)}` : `✓ Confirm Order · ${taka(grandTotal)}`)}
          </button>
        </form>

        <div className="eos-foot">
          <button
            type="button"
            className="eos-foot-link"
            onClick={() => {
              onClose();
              onFullCheckout();
            }}
          >
            {isBn ? 'কুপন কোড বা একাধিক পণ্যের জন্য ফুল চেকআউট →' : 'Have a coupon? Go to full checkout →'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
