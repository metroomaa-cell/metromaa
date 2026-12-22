import React, { useEffect, useState } from 'react';

export default function PublicReviewPage() {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const orderId = params.get('order') || params.get('id') || '';

  const [info, setInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!orderId) {
      setError('অর্ডার আইডি পাওয়া যায়নি। আপনার হোয়াটসঅ্যাপের রিভিউ লিংক থেকে আবার ঢুকুন।');
      setLoading(false);
      return;
    }
    fetch(`/api/public/review-order/${encodeURIComponent(orderId)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.ok) setError(d.error || 'অর্ডারটি খুঁজে পাওয়া যায়নি।');
        else {
          setInfo(d);
          if (d.alreadyReviewed && d.couponCode) setCouponCode(d.couponCode);
        }
      })
      .catch(() => setError('লোড করতে সমস্যা হয়েছে, আবার চেষ্টা করুন।'))
      .finally(() => setLoading(false));
  }, [orderId]);

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setPhotoDataUrl(String(reader.result || ''));
    reader.readAsDataURL(f);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setError('দয়া করে প্রোডাক্ট সম্পর্কে ১–২ লাইন লিখুন।');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/public/review-order/${encodeURIComponent(orderId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, text: text.trim(), photoDataUrl }),
      });
      const d = await res.json();
      if (d.ok) {
        setCouponCode(d.couponCode || 'VIP100');
      } else {
        setError(d.error || 'সাবমিট করা যায়নি, আবার চেষ্টা করুন।');
      }
    } catch {
      setError('নেটওয়ার্ক সমস্যা, আবার চেষ্টা করুন।');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(160deg, #faf7f2 0%, #f3ece2 100%)', padding: '28px 16px 48px', fontFamily: "'Hind Siliguri', -apple-system, sans-serif", color: '#1f161b' }}>
      <div style={{ maxWidth: 520, margin: '0 auto', background: '#ffffff', borderRadius: 20, border: '1px solid #e7dccb', boxShadow: '0 18px 48px rgba(31,22,27,0.08)', overflow: 'hidden' }}>
        <div style={{ background: 'linear-gradient(135deg, #1b1116, #351524)', padding: '22px 24px', color: '#fff', textAlign: 'center' }}>
          <div style={{ fontSize: 11.5, letterSpacing: '0.16em', textTransform: 'uppercase', color: '#e5c17b', fontWeight: 700 }}>
            {info?.storeName || 'Official Store'} · Verified Buyer Review
          </div>
          <h1 style={{ margin: '8px 0 4px', fontSize: 22, fontWeight: 700 }}>আপনার অভিজ্ঞতা শেয়ার করুন</h1>
          <div style={{ fontSize: 13.5, color: '#e9d8de' }}>রিভিউ দিলেই সাথে সাথে পাচ্ছেন পরের অর্ডারে ৳১০০ ডিসকাউন্ট কুপন!</div>
        </div>

        <div style={{ padding: '24px 22px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: 30, color: '#786c72' }}>লোড হচ্ছে...</div>
          ) : error && !info ? (
            <div style={{ padding: 18, borderRadius: 12, background: '#fef2f2', color: '#991b1b', textAlign: 'center', fontSize: 14 }}>{error}</div>
          ) : couponCode ? (
            <div style={{ textAlign: 'center', padding: '12px 6px' }}>
              <div style={{ width: 58, height: 58, borderRadius: '50%', background: '#ecfdf5', color: '#059669', display: 'grid', placeItems: 'center', margin: '0 auto 14px', fontSize: 28 }}>✓</div>
              <h2 style={{ margin: '0 0 8px', fontSize: 21, color: '#14532d' }}>অসংখ্য ধন্যবাদ, {info?.customerFirstName}!</h2>
              <p style={{ margin: '0 0 18px', fontSize: 14.5, color: '#4b5563' }}>
                আপনার ভেরিফায়েড রিভিউ সফলভাবে যুক্ত হয়েছে। আপনার পরের অর্ডারের জন্য <strong>৳১০০ ডিসকাউন্ট কুপন</strong>:
              </p>
              <div style={{ background: '#fdf8ef', border: '1.5px dashed #b8883b', borderRadius: 14, padding: '16px 14px', marginBottom: 18 }}>
                <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: '0.08em', color: '#6b1230', fontFamily: 'monospace' }}>{couponCode}</div>
                <div style={{ fontSize: 12, color: '#786c72', marginTop: 4 }}>৳৫০০+ যেকোনো অর্ডারে প্রযোজ্য (৩০ দিন মেয়াদ)</div>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button
                  onClick={() => { navigator.clipboard?.writeText(couponCode); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                  style={{ padding: '10px 20px', borderRadius: 10, background: '#6b1230', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}
                >
                  {copied ? '✓ কপি হয়েছে!' : 'কুপন কপি করুন'}
                </button>
                <a href="/" style={{ padding: '10px 20px', borderRadius: 10, background: '#f3ece2', color: '#1f161b', textDecoration: 'none', fontWeight: 700, fontSize: 14 }}>
                  স্টোরে যান →
                </a>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {info && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, background: '#faf7f2', border: '1px solid #ebe2d3' }}>
                  {info.productImage && <img src={info.productImage} alt="" style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover' }} />}
                  <div>
                    <div style={{ fontSize: 12, color: '#786c72' }}>অর্ডার #{info.orderId}</div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#1f161b' }}>{info.productName}</div>
                  </div>
                </div>
              )}

              <div>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>আপনার রেটিং দিন:</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      onClick={() => setRating(n)}
                      style={{
                        flex: 1,
                        height: 44,
                        borderRadius: 10,
                        border: rating >= n ? '1.5px solid #b8883b' : '1px solid #e5ddd0',
                        background: rating >= n ? '#fdf6e7' : '#fff',
                        color: rating >= n ? '#d97706' : '#cbd5e1',
                        fontSize: 22,
                        cursor: 'pointer',
                      }}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>প্রোডাক্টটি আপনার কেমন লেগেছে?</label>
                <textarea
                  rows={4}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="যেমন: প্যাকিং খুব সুন্দর ছিল, প্রোডাক্ট কোয়ালিটি ১০০% অরিজিনাল..."
                  style={{ width: '100%', padding: '12px 14px', borderRadius: 12, border: '1px solid #d9cdbb', fontSize: 14.5, fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>প্রোডাক্টের ছবি যোগ করুন (ঐচ্ছিক):</label>
                <input type="file" accept="image/*" onChange={handlePhoto} style={{ fontSize: 13 }} />
                {photoDataUrl && (
                  <img src={photoDataUrl} alt="Preview" style={{ marginTop: 10, maxHeight: 140, borderRadius: 10, border: '1px solid #e5ddd0' }} />
                )}
              </div>

              {error && <div style={{ color: '#b91c1c', fontSize: 13, fontWeight: 600 }}>{error}</div>}

              <button
                type="submit"
                disabled={submitting}
                style={{ width: '100%', padding: '13px 16px', borderRadius: 12, background: 'linear-gradient(135deg, #6b1230, #4a0a20)', color: '#fff', border: 'none', fontSize: 15.5, fontWeight: 700, cursor: 'pointer', boxShadow: '0 8px 20px rgba(107,18,48,0.25)' }}
              >
                {submitting ? 'সাবমিট হচ্ছে...' : 'রিভিউ সাবমিট করুন ও ৳১০০ কুপন নিন 🎁'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
