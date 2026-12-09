import React, { useState, useEffect, useCallback } from 'react';
import { useStoreLanguage } from './language';

interface StudioConfig {
  enabled: boolean;
  publishMode: 'review_queue' | 'autopilot';
  dailyPostsTarget: number;
  dailyVideoTarget: number;
  dailyReviewTarget: number;
  repeatSmallCatalogCount: number;
  scheduleTimesDhaka: string[];
  imageModel: string;
  videoModel: string;
  aspectRatio: string;
  separateGeminiApiKey: string;
  hasSeparateKey?: boolean;
  dailyQuotaCap: number;
  excludedProductIds: string[];
  priorityVideoProductIds: string[];
  publishFacebook: boolean;
  publishInstagram: boolean;
  autoPinCommentProduct: boolean;
  lastQuotaError?: string;
  lastQuotaErrorAt?: string | null;
}

interface RankedProd {
  id: string;
  name: string;
  price: number;
  image: string;
  category: string;
  demandScore: number;
  orders30d: number;
  inquiries14d: number;
  reviews5Star: number;
  excluded: boolean;
  priorityVideo: boolean;
  totalPosts: number;
  postsLast7d: number;
}

interface StudioItem {
  id: string;
  type: 'poster' | 'video' | 'review_card' | 'review_screenshot';
  status: 'draft' | 'published' | 'failed';
  productId: string;
  productName: string;
  productPrice: number;
  angleLabel: string;
  modelUsed: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  caption: string;
  fbPostId?: string;
  igMediaId?: string;
  publishError?: string;
  createdAt: string;
  publishedAt?: string | null;
}

function getTok() {
  return localStorage.getItem('dot_admin') || '';
}

async function studioFetch(path: string, opts: RequestInit = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': getTok(),
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const ContentStudioAdmin: React.FC = () => {
  const { isBengali } = useStoreLanguage();
  const L = (en: string, bn: string) => (isBengali ? bn : en);

  const [tab, setTab] = useState<'studio' | 'products' | 'settings'>('studio');
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState('');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [cfg, setCfg] = useState<StudioConfig>({
    enabled: false,
    publishMode: 'review_queue',
    dailyPostsTarget: 5,
    dailyVideoTarget: 1,
    dailyReviewTarget: 1,
    repeatSmallCatalogCount: 2,
    scheduleTimesDhaka: ['10:30', '13:30', '16:30', '19:30', '21:30'],
    imageModel: 'gemini-3.1-flash-lite-image',
    videoModel: 'gemini-omni-1.2-flash',
    aspectRatio: '4:5',
    separateGeminiApiKey: '',
    dailyQuotaCap: 8,
    excludedProductIds: [],
    priorityVideoProductIds: [],
    publishFacebook: true,
    publishInstagram: false,
    autoPinCommentProduct: true,
  });
  const [timesInput, setTimesInput] = useState('10:30, 13:30, 16:30, 19:30, 21:30');
  const [todayUsage, setTodayUsage] = useState({ images: 0, videos: 0, reviews: 0, published: 0, totalGenerated: 0 });
  const [dhakaNow, setDhakaNow] = useState('');
  const [fbConnected, setFbConnected] = useState(false);
  const [igConnected, setIgConnected] = useState(false);
  const [products, setProducts] = useState<RankedProd[]>([]);
  const [queue, setQueue] = useState<StudioItem[]>([]);

  // Generator controls
  const [selectedProdId, setSelectedProdId] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [editingCaptions, setEditingCaptions] = useState<Record<string, string>>({});

  // Review Screenshot Upload
  const [revProdId, setRevProdId] = useState('');
  const [revImgPreview, setRevImgPreview] = useState('');

  const flash = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await studioFetch('/api/admin/content-studio/overview');
      if (data.config) {
        setCfg(data.config);
        setTimesInput((data.config.scheduleTimesDhaka || []).join(', '));
      }
      if (data.todayUsage) setTodayUsage(data.todayUsage);
      if (data.dhakaNow) setDhakaNow(data.dhakaNow);
      setFbConnected(Boolean(data.fbConnected));
      setIgConnected(Boolean(data.igConnected));
      if (Array.isArray(data.products)) setProducts(data.products);
      if (Array.isArray(data.queue)) setQueue(data.queue);
    } catch (e: any) {
      flash('err', e?.message || 'Failed to load Content Studio');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleSaveConfig = async (overridePatch?: Partial<StudioConfig>) => {
    setBusyMsg(L('Saving settings…', 'সেটিংস সেভ হচ্ছে…'));
    try {
      const times = timesInput
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter((t) => /^\d{2}:\d{2}$/.test(t));
      const payload = {
        ...cfg,
        scheduleTimesDhaka: times.length > 0 ? times : cfg.scheduleTimesDhaka,
        ...(overridePatch || {}),
      };
      const res = await studioFetch('/api/admin/content-studio/config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res.config) setCfg(res.config);
      flash('ok', L('Content Studio settings saved!', 'Content Studio সেটিংস সেভ হয়েছে!'));
      loadOverview();
    } catch (e: any) {
      flash('err', e?.message || 'Save failed');
    } finally {
      setBusyMsg('');
    }
  };

  const handleGenerate = async (type: 'poster' | 'video' | 'review_card', prodIdOverride?: string) => {
    const label = type === 'video'
      ? L('Generating AI Commercial Video (may take 30–90s)…', 'AI প্রোডাক্ট ভিডিও তৈরি হচ্ছে (৩০–৯০ সেকেন্ড লাগতে পারে)…')
      : type === 'review_card'
      ? L('Designing 5★ Verified Review Poster…', '৫★ কাস্টমার রিভিউ কার্ড তৈরি হচ্ছে…')
      : L('Generating Market-Friendly Product Poster…', 'মার্কেট-ফ্রেন্ডলি প্রোডাক্ট পোস্টার তৈরি হচ্ছে…');
    setBusyMsg(label);
    try {
      const res = await studioFetch('/api/admin/content-studio/generate', {
        method: 'POST',
        body: JSON.stringify({ type, productId: prodIdOverride !== undefined ? prodIdOverride : selectedProdId }),
      });
      flash('ok', L(`Generated "${res.item?.productName}"! Preview in queue below.`, `"${res.item?.productName}" তৈরি হয়েছে! নিচে প্রিভিউ দেখে ১ ক্লিকে পাবলিশ করুন।`));
      setTab('studio');
      await loadOverview();
    } catch (e: any) {
      flash('err', e?.message || 'Generation failed');
    } finally {
      setBusyMsg('');
    }
  };

  const handleUploadScreenshot = async () => {
    if (!revImgPreview) return;
    setBusyMsg(L('Reading screenshot & writing pro Bengali caption…', 'রিভিউ স্ক্রিনশট পড়ে প্রফেশনাল বাংলা ক্যাপশন লেখা হচ্ছে…'));
    try {
      await studioFetch('/api/admin/content-studio/upload-review-screenshot', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: revImgPreview, productId: revProdId }),
      });
      setRevImgPreview('');
      flash('ok', L('Review screenshot queued with AI caption!', 'রিভিউ স্ক্রিনশট AI ক্যাপশনসহ কিউয়ে যুক্ত হয়েছে!'));
      await loadOverview();
    } catch (e: any) {
      flash('err', e?.message || 'Upload failed');
    } finally {
      setBusyMsg('');
    }
  };

  const handlePublishItem = async (itemId: string) => {
    setBusyMsg(L('Publishing to Facebook / Instagram & Auto-Pinning Comment AI…', 'Facebook / Instagram-এ পাবলিশ হচ্ছে ও Comment AI অটো পিন হচ্ছে…'));
    try {
      const captionEd = editingCaptions[itemId];
      if (captionEd !== undefined) {
        await studioFetch(`/api/admin/content-studio/queue/${encodeURIComponent(itemId)}`, {
          method: 'PUT',
          body: JSON.stringify({ caption: captionEd }),
        });
      }
      const res = await studioFetch(`/api/admin/content-studio/queue/${encodeURIComponent(itemId)}/publish`, { method: 'POST' });
      if (res.ok) {
        flash('ok', L('Published live & auto-pinned to Comment AI!', 'সফলভাবে লাইভ পাবলিশ ও Comment AI-তে অটো পিন হয়েছে!'));
      } else {
        flash('err', (res.errors || []).join(' | ') || 'Publish failed');
      }
      await loadOverview();
    } catch (e: any) {
      flash('err', e?.message || 'Publish failed');
    } finally {
      setBusyMsg('');
    }
  };

  const handleSaveCaption = async (itemId: string) => {
    const captionEd = editingCaptions[itemId];
    if (captionEd === undefined) return;
    try {
      await studioFetch(`/api/admin/content-studio/queue/${encodeURIComponent(itemId)}`, {
        method: 'PUT',
        body: JSON.stringify({ caption: captionEd }),
      });
      flash('ok', L('Caption updated!', 'ক্যাপশন আপডেট হয়েছে!'));
      await loadOverview();
    } catch (e: any) {
      flash('err', e?.message || 'Update failed');
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    try {
      await studioFetch(`/api/admin/content-studio/queue/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
      flash('ok', L('Removed from queue', 'কিউ থেকে মুছে ফেলা হয়েছে'));
      await loadOverview();
    } catch (e: any) {
      flash('err', e?.message || 'Delete failed');
    }
  };

  const toggleExcludeProduct = async (prodId: string) => {
    const cur = cfg.excludedProductIds || [];
    const next = cur.includes(prodId) ? cur.filter((x) => x !== prodId) : [...cur, prodId];
    await handleSaveConfig({ excludedProductIds: next });
  };

  const togglePriorityVideo = async (prodId: string) => {
    const cur = cfg.priorityVideoProductIds || [];
    const next = cur.includes(prodId) ? cur.filter((x) => x !== prodId) : [...cur, prodId];
    await handleSaveConfig({ priorityVideoProductIds: next });
  };

  const filteredProds = products.filter((p) => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
  });

  const activeEligibleCount = products.filter((p) => !p.excluded).length;

  return (
    <div style={{ padding: 18, maxWidth: 1320, margin: '0 auto', color: '#e2e8f0', fontFamily: 'inherit' }}>
      {/* Header */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>🎬</span>
            <span>{L('AI Content Studio & Auto-Publisher', 'AI কনটেন্ট স্টুডিও ও অটো-পাবলিশার')}</span>
          </h2>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
            {L(
              'Auto-generate studio posters, high-demand commercial videos & 5★ review posts from your real product photos and publish regularly to Facebook & Instagram.',
              'আসল প্রোডাক্ট ছবি থেকে প্রতিদিন ৪–৭টি প্রফেশনাল পোস্টার, হাই-ডিমান্ড ভিডিও ও ৫★ কাস্টমার রিভিউ পোস্ট অটো তৈরি ও Facebook/Instagram-এ পাবলিশ করুন।'
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ padding: '5px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: fbConnected ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.15)', color: fbConnected ? '#6ee7b7' : '#fca5a5', border: `1px solid ${fbConnected ? 'rgba(52,211,153,0.35)' : 'rgba(248,113,113,0.35)'}` }}>
            {fbConnected ? '● Facebook Connected' : '○ Facebook Not Connected'}
          </span>
          <span style={{ padding: '5px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700, background: cfg.enabled ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.06)', color: cfg.enabled ? '#f6dc93' : '#94a3b8', border: '1px solid rgba(255,255,255,0.12)' }}>
            {cfg.enabled ? `⚡ Auto-Schedule ON (${cfg.publishMode === 'autopilot' ? 'Autopilot' : 'Review Queue'})` : '⏸ Auto-Schedule Paused'}
          </span>
          {dhakaNow && <span style={{ fontSize: 11, color: '#94a3b8' }}>🕒 Dhaka: {dhakaNow}</span>}
        </div>
      </div>

      {/* Live Metrics Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
        {[
          { val: `${todayUsage.totalGenerated} / ${cfg.dailyQuotaCap}`, label: L('Generated Today / Cap', 'আজ জেনারেট / লিমিট'), col: '#f6dc93' },
          { val: todayUsage.published, label: L('Published Today', 'আজ পাবলিশ হয়েছে'), col: '#6ee7b7' },
          { val: `${activeEligibleCount} / ${products.length}`, label: L('Eligible Products', 'অ্যাক্টিভ প্রোডাক্ট'), col: '#93c5fd' },
          { val: `${cfg.dailyPostsTarget}/day`, label: L('Daily Post Target', 'দৈনিক পোস্ট টার্গেট'), col: '#c4b5fd' },
          { val: queue.filter((q) => q.status === 'draft').length, label: L('Drafts Ready', 'প্রিভিউ ড্রাফট'), col: '#fde68a' },
        ].map((st, idx) => (
          <div key={idx} style={{ padding: '12px 14px', borderRadius: 12, background: '#10121d', border: '1px solid rgba(255,255,255,0.09)' }}>
            <div style={{ fontSize: 20, fontWeight: 800, color: st.col }}>{st.val}</div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{st.label}</div>
          </div>
        ))}
      </div>

      {/* Quota Warning if any */}
      {cfg.lastQuotaError && (
        <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(248,113,113,0.4)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 12, color: '#fecaca' }}>
          <span>⚠️ {L('Auto-paused due to Gemini API quota:', 'API কোটা লিমিটের কারণে অটো-পজ হয়েছে:')} {cfg.lastQuotaError}</span>
          <button type="button" onClick={() => handleSaveConfig({ clearQuotaError: true } as any)} style={{ padding: '4px 10px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#fff', fontSize: 11, cursor: 'pointer' }}>
            {L('Dismiss', 'ক্লিয়ার')}
          </button>
        </div>
      )}

      {/* Toast & Busy Banner */}
      {busyMsg && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 10, background: 'rgba(56,189,248,0.14)', border: '1px solid rgba(56,189,248,0.35)', fontSize: 12.5, fontWeight: 700, color: '#bae6fd' }}>
          ⏳ {busyMsg}
        </div>
      )}
      {toast && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 10, background: toast.type === 'ok' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', border: `1px solid ${toast.type === 'ok' ? 'rgba(52,211,153,0.4)' : 'rgba(248,113,113,0.4)'}`, fontSize: 12.5, fontWeight: 700, color: toast.type === 'ok' ? '#6ee7b7' : '#fca5a5' }}>
          {toast.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {[
          { id: 'studio', label: L('🎬 Studio & Publish Queue', '🎬 স্টুডিও ও পাবলিশ কিউ') },
          { id: 'products', label: L(`📦 Products & Demand (${activeEligibleCount})`, `📦 প্রোডাক্ট ও ডিমান্ড (${activeEligibleCount})`) },
          { id: 'settings', label: L('⚙️ Daily Schedule & API Safety', '⚙️ ডেইলি শিডিউল ও API সেফটি') },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            style={{
              padding: '9px 15px',
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              border: tab === t.id ? '1px solid rgba(232,197,104,0.55)' : '1px solid rgba(255,255,255,0.1)',
              background: tab === t.id ? 'rgba(232,197,104,0.16)' : '#10121d',
              color: tab === t.id ? '#f6dc93' : '#94a3b8',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ padding: 30, textAlign: 'center', color: '#94a3b8' }}>{L('Loading Studio…', 'স্টুডিও লোড হচ্ছে…')}</div>
      ) : tab === 'studio' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Quick Generator Studio Card */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
            <div style={{ padding: 16, borderRadius: 14, background: '#10121d', border: '1px solid rgba(232,197,104,0.28)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#f6dc93' }}>✨ {L('Instant AI Content Generator', 'ইনস্ট্যান্ট AI পোস্টার, ভিডিও ও রিভিউ তৈরি করুন')}</div>
              <select
                value={selectedProdId}
                onChange={(e) => setSelectedProdId(e.target.value)}
                style={{ width: '100%', padding: '9px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }}
              >
                <option value="">{L('🤖 Auto-Pick Smart Next / High-Demand Product', '🤖 অটো-পিক (স্মার্ট রোটেশন / হাই-ডিমান্ড প্রোডাক্ট)')}</option>
                {products.filter((p) => !p.excluded).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (৳{p.price} · Demand {p.demandScore})
                  </option>
                ))}
              </select>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                <button type="button" disabled={!!busyMsg} onClick={() => handleGenerate('poster')} style={{ padding: '10px 8px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #f6dc93, #d4af37)', color: '#090b12', fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>
                  🖼️ {L('Pro Poster', 'প্রো পোস্টার')}
                </button>
                <button type="button" disabled={!!busyMsg} onClick={() => handleGenerate('video')} style={{ padding: '10px 8px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #ec4899, #8b5cf6)', color: '#fff', fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>
                  🎬 {L('AI Video Reel', 'AI ভিডিও রিল')}
                </button>
                <button type="button" disabled={!!busyMsg} onClick={() => handleGenerate('review_card')} style={{ padding: '10px 8px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>
                  ⭐ {L('5★ Review Card', '৫★ রিভিউ কার্ড')}
                </button>
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                {L('Uses your real product image as reference so packaging stays 100% authentic.', 'আপনার ওয়েবসাইটের আসল প্রোডাক্টের ছবি রেফারেন্স হিসেবে ব্যবহার করে — বোতল/প্যাকেজিং ১০০% অরিজিনাল থাকবে।')}
              </div>
            </div>

            {/* Real Review Screenshot Uploader */}
            <div style={{ padding: 16, borderRadius: 14, background: '#10121d', border: '1px solid rgba(56,189,248,0.28)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#7dd3fc' }}>📸 {L('Upload Best Review Screenshot', 'বেস্ট রিভিউ স্ক্রিনশট পোস্ট করুন')}</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <select
                  value={revProdId}
                  onChange={(e) => setRevProdId(e.target.value)}
                  style={{ flex: 1, padding: '8px 9px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                >
                  <option value="">{L('-- Link Product (Optional) --', '-- প্রোডাক্ট লিংক করুন (অপশনাল) --')}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} (৳{p.price})</option>
                  ))}
                </select>
                <label style={{ padding: '8px 12px', borderRadius: 9, border: '1px solid rgba(56,189,248,0.45)', background: 'rgba(56,189,248,0.14)', color: '#bae6fd', fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  {L('Choose Image', 'ছবি সিলেক্ট')}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const reader = new FileReader();
                      reader.onload = () => setRevImgPreview(String(reader.result || ''));
                      reader.readAsDataURL(f);
                    }}
                  />
                </label>
              </div>
              {revImgPreview ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img src={revImgPreview} alt="Review preview" style={{ width: 58, height: 58, objectFit: 'cover', borderRadius: 8, border: '1px solid rgba(255,255,255,0.18)' }} />
                  <button type="button" disabled={!!busyMsg} onClick={handleUploadScreenshot} style={{ flex: 1, padding: '9px 12px', borderRadius: 9, border: 'none', background: '#0ea5e9', color: '#fff', fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>
                    ✨ {L('Write AI Caption & Add to Queue', 'AI ক্যাপশন লিখে কিউয়ে যুক্ত করুন')}
                  </button>
                </div>
              ) : (
                <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
                  {L('Upload any real WhatsApp/Messenger happy customer screenshot — Saika reads it and writes a high-trust Bengali caption automatically!', 'WhatsApp বা Messenger-এর যেকোনো আসল কাস্টমার রিভিউ স্ক্রিনশট আপলোড করলে সাইকা নিজেই সেটি পড়ে প্রফেশনাল বাংলা ক্যাপশন লিখে পোস্টের জন্য রেডি করে দেবে!')}
                </div>
              )}
            </div>
          </div>

          {/* Publish Queue Grid */}
          <div>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800, color: '#fff' }}>
              📋 {L(`Content Queue & Published History (${queue.length})`, `কনটেন্ট কিউ ও পাবলিশ হিস্ট্রি (${queue.length})`)}
            </h3>
            {queue.length === 0 ? (
              <div style={{ padding: 28, borderRadius: 14, background: '#10121d', border: '1px dashed rgba(255,255,255,0.14)', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
                {L('No generated posters or videos yet. Click "Pro Poster" or "AI Video Reel" above to create your first one!', 'এখনো কোনো পোস্টার বা ভিডিও তৈরি হয়নি। উপরের "প্রো পোস্টার" বা "AI ভিডিও রিল" বাটনে ক্লিক করে প্রথম কনটেন্ট তৈরি করুন!')}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 14 }}>
                {queue.map((item) => {
                  const capVal = editingCaptions[item.id] !== undefined ? editingCaptions[item.id] : item.caption;
                  const typeBadge = item.type === 'video' ? '🎬 VIDEO' : item.type === 'review_card' ? '⭐ 5★ REVIEW' : item.type === 'review_screenshot' ? '📸 SCREENSHOT' : '🖼️ POSTER';
                  return (
                    <div key={item.id} style={{ borderRadius: 14, background: '#10121d', border: `1px solid ${item.status === 'published' ? 'rgba(52,211,153,0.35)' : item.status === 'failed' ? 'rgba(248,113,113,0.4)' : 'rgba(255,255,255,0.1)'}`, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ position: 'relative', background: '#07090f', aspectRatio: '4/4', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                        {item.mediaType === 'video' ? (
                          <video src={item.mediaUrl} controls style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        ) : (
                          <img src={item.mediaUrl} alt={item.productName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        )}
                        <span style={{ position: 'absolute', top: 8, left: 8, padding: '3px 8px', borderRadius: 6, background: 'rgba(9,11,18,0.82)', color: '#f6dc93', fontSize: 10.5, fontWeight: 800 }}>{typeBadge}</span>
                        <span style={{ position: 'absolute', top: 8, right: 8, padding: '3px 8px', borderRadius: 6, background: item.status === 'published' ? 'rgba(16,185,129,0.9)' : item.status === 'failed' ? 'rgba(239,68,68,0.9)' : 'rgba(245,158,11,0.9)', color: '#090b12', fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase' }}>
                          {item.status}
                        </span>
                      </div>
                      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#fff' }}>
                          {item.productName} {item.productPrice > 0 ? <span style={{ color: '#6ee7b7' }}>৳{item.productPrice}</span> : null}
                        </div>
                        <div style={{ fontSize: 10.5, color: '#94a3b8' }}>
                          {item.angleLabel} · {item.modelUsed}
                        </div>
                        <textarea
                          rows={5}
                          value={capVal}
                          onChange={(e) => setEditingCaptions({ ...editingCaptions, [item.id]: e.target.value })}
                          style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: '#090b12', color: '#e2e8f0', fontSize: 11.5, lineHeight: 1.45, resize: 'vertical' }}
                        />
                        {item.publishError && (
                          <div style={{ fontSize: 11, color: '#fca5a5', padding: '5px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.1)' }}>⚠️ {item.publishError}</div>
                        )}
                        {item.fbPostId && (
                          <div style={{ fontSize: 11, color: '#6ee7b7' }}>✅ FB Post: {item.fbPostId} (Comment AI Auto-Pinned)</div>
                        )}
                        <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                          {editingCaptions[item.id] !== undefined && editingCaptions[item.id] !== item.caption && (
                            <button type="button" onClick={() => handleSaveCaption(item.id)} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
                              💾
                            </button>
                          )}
                          <button type="button" disabled={!!busyMsg} onClick={() => handlePublishItem(item.id)} style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: 'none', background: item.status === 'published' ? 'rgba(59,130,246,0.22)' : 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>
                            🚀 {item.status === 'published' ? L('Re-Publish', 'আবার পোস্ট') : L('Publish Now', 'পাবলিশ করুন')}
                          </button>
                          <button type="button" onClick={() => handleDeleteItem(item.id)} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(248,113,113,0.3)', background: 'rgba(239,68,68,0.12)', color: '#fca5a5', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                            🗑️
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'products' ? (
        <div style={{ padding: 16, borderRadius: 14, background: '#10121d', border: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff' }}>
              📊 {L('Live Product Demand Ranking & Exclude Control', 'প্রোডাক্ট ডিমান্ড র‍্যাংকিং ও বাদ দেওয়ার (Exclude) কন্ট্রোল')}
            </div>
            <input
              type="text"
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder={L('Search products…', 'প্রোডাক্ট খুঁজুন…')}
              style={{ padding: '7px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12, minWidth: 220 }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 540, overflowY: 'auto' }}>
            {filteredProds.map((p) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 11px', borderRadius: 10, background: p.excluded ? 'rgba(239,68,68,0.06)' : 'rgba(255,255,255,0.03)', border: `1px solid ${p.excluded ? 'rgba(248,113,113,0.28)' : 'rgba(255,255,255,0.07)'}`, opacity: p.excluded ? 0.65 : 1, flexWrap: 'wrap' }}>
                {p.image && <img src={p.image} alt={p.name} style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />}
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>{p.name} <span style={{ color: '#6ee7b7' }}>৳{p.price}</span></div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                    🔥 Demand: <b style={{ color: '#f6dc93' }}>{p.demandScore}</b> · Orders(30d): {p.orders30d} · Inquiries: {p.inquiries14d} · 5★ Reviews: {p.reviews5Star} · Posted: {p.totalPosts}×
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => togglePriorityVideo(p.id)} style={{ padding: '5px 9px', borderRadius: 7, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: p.priorityVideo ? '1px solid rgba(236,72,153,0.6)' : '1px solid rgba(255,255,255,0.14)', background: p.priorityVideo ? 'rgba(236,72,153,0.2)' : 'transparent', color: p.priorityVideo ? '#f9a8d4' : '#94a3b8' }}>
                    {p.priorityVideo ? '🎬 Video Priority ★' : '🎬 Video Priority'}
                  </button>
                  <button type="button" onClick={() => toggleExcludeProduct(p.id)} style={{ padding: '5px 9px', borderRadius: 7, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: p.excluded ? '1px solid rgba(248,113,113,0.6)' : '1px solid rgba(255,255,255,0.14)', background: p.excluded ? 'rgba(239,68,68,0.22)' : 'transparent', color: p.excluded ? '#fca5a5' : '#cbd5e1' }}>
                    {p.excluded ? L('Excluded (Undo)', 'বাদ দেওয়া (চালু করুন)') : L('Exclude', 'বাদ দিন')}
                  </button>
                  {!p.excluded && (
                    <>
                      <button type="button" disabled={!!busyMsg} onClick={() => handleGenerate('poster', p.id)} style={{ padding: '5px 9px', borderRadius: 7, border: 'none', background: '#d4af37', color: '#090b12', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}>🖼️ Poster</button>
                      <button type="button" disabled={!!busyMsg} onClick={() => handleGenerate('video', p.id)} style={{ padding: '5px 9px', borderRadius: 7, border: 'none', background: '#9333ea', color: '#fff', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}>🎬 Video</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div style={{ padding: 18, borderRadius: 14, background: '#10121d', border: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 760 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 800, color: '#6ee7b7', cursor: 'pointer' }}>
            <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
            <span>⚡ {L('Enable Daily Automatic Content Scheduler', 'প্রতিদিনের অটোমেটিক কনটেন্ট শিডিউলার চালু করুন')}</span>
          </label>

          {/* Publish Mode */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button type="button" onClick={() => setCfg({ ...cfg, publishMode: 'review_queue' })} style={{ padding: 10, borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: 'pointer', border: cfg.publishMode === 'review_queue' ? '1px solid rgba(232,197,104,0.6)' : '1px solid rgba(255,255,255,0.1)', background: cfg.publishMode === 'review_queue' ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.03)', color: cfg.publishMode === 'review_queue' ? '#f6dc93' : '#94a3b8' }}>
              📝 {L('Review Queue Mode (Preview before Publish)', 'রিভিউ কিউ মোড (আগে দেখে ১ ক্লিকে পাবলিশ)')}
            </button>
            <button type="button" onClick={() => setCfg({ ...cfg, publishMode: 'autopilot' })} style={{ padding: 10, borderRadius: 10, fontSize: 12, fontWeight: 700, cursor: 'pointer', border: cfg.publishMode === 'autopilot' ? '1px solid rgba(52,211,153,0.6)' : '1px solid rgba(255,255,255,0.1)', background: cfg.publishMode === 'autopilot' ? 'rgba(16,185,129,0.18)' : 'rgba(255,255,255,0.03)', color: cfg.publishMode === 'autopilot' ? '#6ee7b7' : '#94a3b8' }}>
              🚀 {L('100% Full Autopilot (Auto-Generate & Publish)', '১০০% ফুল অটোপাইলট (অটো তৈরি ও পাবলিশ)')}
            </button>
          </div>

          {/* Daily Mix Numbers */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Daily Posts (4–7)', 'দৈনিক পোস্ট (৪–৭)')}</label>
              <input type="number" min={1} max={10} value={cfg.dailyPostsTarget} onChange={(e) => setCfg({ ...cfg, dailyPostsTarget: Math.max(1, Math.min(10, Number(e.target.value) || 5)) })} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Daily Videos', 'দৈনিক ভিডিও')}</label>
              <input type="number" min={0} max={3} value={cfg.dailyVideoTarget} onChange={(e) => setCfg({ ...cfg, dailyVideoTarget: Math.max(0, Math.min(3, Number(e.target.value) || 0)) })} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Daily 5★ Reviews', 'দৈনিক ৫★ রিভিউ')}</label>
              <input type="number" min={0} max={3} value={cfg.dailyReviewTarget} onChange={(e) => setCfg({ ...cfg, dailyReviewTarget: Math.max(0, Math.min(3, Number(e.target.value) || 0)) })} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('API Daily Cap', 'দৈনিক API লিমিট')}</label>
              <input type="number" min={1} max={20} value={cfg.dailyQuotaCap} onChange={(e) => setCfg({ ...cfg, dailyQuotaCap: Math.max(1, Math.min(20, Number(e.target.value) || 8)) })} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Poster AI Model', 'পোস্টার AI মডেল')}</label>
              <select value={cfg.imageModel} onChange={(e) => setCfg({ ...cfg, imageModel: e.target.value })} style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}>
                <option value="gemini-3.1-flash-lite-image">gemini-3.1-flash-lite-image (Fast & Low Cost — Recommended)</option>
                <option value="gemini-3-pro-image">gemini-3-pro-image (Nano Banana Pro — Studio Luxury)</option>
                <option value="gemini-nano-banana-2.1">gemini-nano-banana-2.1 (Nano Banana 2.1)</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Poster Aspect Ratio', 'পোস্টার সাইজ রেশিও')}</label>
              <select value={cfg.aspectRatio} onChange={(e) => setCfg({ ...cfg, aspectRatio: e.target.value })} style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}>
                <option value="4:5">4:5 Portrait (Best for Facebook & IG Feed)</option>
                <option value="1:1">1:1 Square</option>
                <option value="9:16">9:16 Vertical (Stories / Reels)</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Schedule Times (Dhaka 24h HH:MM, comma-separated)', 'পোস্টের সময়সূচি (ঢাকা সময় 24h, কমা দিয়ে)')}</label>
            <input type="text" value={timesInput} onChange={(e) => setTimesInput(e.target.value)} placeholder="10:30, 13:30, 16:30, 19:30, 21:30" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Optional Dedicated Gemini API Key (keeps Auto-Reply quota 100% isolated)', 'আলাদা Gemini API Key (অপশনাল — ফাঁকা রাখলে মেইন Key ব্যবহার করবে)')}</label>
            <input type="password" value={cfg.separateGeminiApiKey} onChange={(e) => setCfg({ ...cfg, separateGeminiApiKey: e.target.value })} placeholder="AIza..." style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={cfg.publishFacebook} onChange={(e) => setCfg({ ...cfg, publishFacebook: e.target.checked })} />
              <span>{L('Publish to Connected Facebook Page', 'কানেক্টেড Facebook পেজে পাবলিশ করুন')}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={cfg.publishInstagram} onChange={(e) => setCfg({ ...cfg, publishInstagram: e.target.checked })} />
              <span>{L('Also publish to Connected Instagram Business Account', 'Instagram বিজনেস অ্যাকাউন্টেও পাবলিশ করুন')} {igConnected ? '(Connected)' : '(Connect in Omnichannel)'}</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#6ee7b7', cursor: 'pointer' }}>
              <input type="checkbox" checked={cfg.autoPinCommentProduct} onChange={(e) => setCfg({ ...cfg, autoPinCommentProduct: e.target.checked })} />
              <span>📌 {L('Auto-Pin every new published post to Comment AI (instant "PP" -> Private DM sales!)', 'প্রতিটি নতুন পোস্ট অটো Comment AI-তে পিন করবে (কমেন্টে PP লিখলেই ইনবক্সে দাম+অর্ডার!)')}</span>
            </label>
          </div>

          <button type="button" disabled={!!busyMsg} onClick={() => handleSaveConfig()} style={{ padding: '11px 16px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #f6dc93, #d4af37)', color: '#090b12', fontWeight: 800, fontSize: 13.5, cursor: 'pointer' }}>
            💾 {L('Save Content Studio Settings', 'Content Studio সেটিংস সেভ করুন')}
          </button>
        </div>
      )}
    </div>
  );
};
