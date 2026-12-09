import React, { useState, useEffect, useCallback } from 'react';
import { useStoreLanguage } from './language';

interface CommentPin {
  postId: string;
  label: string;
  productIds: string[];
  customOfferNote: string;
}

interface CommentConfig {
  enabled: boolean;
  instagramEnabled: boolean;
  privateDmEnabled: boolean;
  priceMode: 'inbox_first' | 'public_and_inbox';
  autoLikeEnabled: boolean;
  autoHidePhoneComments: boolean;
  autoHideSpamAbuse: boolean;
  humanDelayMinSec: number;
  humanDelayMaxSec: number;
  blacklistWords: string[];
  postProductPins: CommentPin[];
}

interface CommentAnalytics {
  todayTotal: number;
  todayReplied: number;
  todayPrivateDms: number;
  todayLiked: number;
  todayHiddenPhones: number;
  todayHiddenSpam: number;
  totalLogged: number;
}

interface CommentLog {
  id: string;
  at: string;
  channel: string;
  postId: string;
  commenterName: string;
  commentText: string;
  classification: string;
  hidden: boolean;
  hideReason: string;
  liked: boolean;
  publicReply: string;
  publicReplySent: boolean;
  privateDm: string;
  privateDmSent: boolean;
  error?: string;
}

interface ActiveProd {
  id: string;
  name: string;
  price: number;
}

function getTok() {
  return localStorage.getItem('dot_admin') || '';
}

async function apiFetch(path: string, opts: RequestInit = {}) {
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

export const CommentAutomationPanel: React.FC = () => {
  const { isBengali } = useStoreLanguage();
  const L = (en: string, bn: string) => (isBengali ? bn : en);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [cfg, setCfg] = useState<CommentConfig>({
    enabled: true,
    instagramEnabled: true,
    privateDmEnabled: true,
    priceMode: 'inbox_first',
    autoLikeEnabled: true,
    autoHidePhoneComments: true,
    autoHideSpamAbuse: true,
    humanDelayMinSec: 3,
    humanDelayMaxSec: 6,
    blacklistWords: [],
    postProductPins: [],
  });
  const [analytics, setAnalytics] = useState<CommentAnalytics>({
    todayTotal: 0,
    todayReplied: 0,
    todayPrivateDms: 0,
    todayLiked: 0,
    todayHiddenPhones: 0,
    todayHiddenSpam: 0,
    totalLogged: 0,
  });
  const [logs, setLogs] = useState<CommentLog[]>([]);
  const [products, setProducts] = useState<ActiveProd[]>([]);
  const [blacklistText, setBlacklistText] = useState('');

  // New Post-to-Product Pin form
  const [pinPostId, setPinPostId] = useState('');
  const [pinLabel, setPinLabel] = useState('');
  const [pinProdId, setPinProdId] = useState('');
  const [pinNote, setPinNote] = useState('');

  // Live Comment Test Simulator
  const [simCaption, setSimCaption] = useState('');
  const [simComment, setSimComment] = useState('pp dam koto?');
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<any>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch('/api/admin/omnichannel/comments/status');
      if (data.config) {
        setCfg(data.config);
        setBlacklistText((data.config.blacklistWords || []).join(', '));
      }
      if (data.analytics) setAnalytics(data.analytics);
      if (Array.isArray(data.logs)) setLogs(data.logs);
      if (Array.isArray(data.activeProducts)) setProducts(data.activeProducts);
    } catch (e: any) {
      setMsg(`❌ ${e?.message || 'Load error'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSave = async () => {
    setSaving(true);
    setMsg('');
    try {
      const words = blacklistText
        .split(/[\n,]+/)
        .map((w) => w.trim())
        .filter(Boolean);
      const res = await apiFetch('/api/admin/omnichannel/comments/config', {
        method: 'PUT',
        body: JSON.stringify({ ...cfg, blacklistWords: words }),
      });
      if (res.config) setCfg(res.config);
      setMsg(L('✅ Comment AI settings saved!', '✅ Comment AI সেটিংস সেভ হয়েছে!'));
    } catch (e: any) {
      setMsg(`❌ ${e?.message || 'Save failed'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddPin = () => {
    const pid = pinPostId.trim();
    if (!pid || !pinProdId) return;
    const nextPins = [
      ...cfg.postProductPins.filter((p) => p.postId !== pid),
      { postId: pid, label: pinLabel.trim() || pid.slice(-10), productIds: [pinProdId], customOfferNote: pinNote.trim() },
    ];
    setCfg({ ...cfg, postProductPins: nextPins });
    setPinPostId('');
    setPinLabel('');
    setPinNote('');
  };

  const handleRemovePin = (postId: string) => {
    setCfg({ ...cfg, postProductPins: cfg.postProductPins.filter((p) => p.postId !== postId) });
  };

  const handleSimulate = async () => {
    if (!simComment.trim()) return;
    setSimBusy(true);
    setSimResult(null);
    try {
      const res = await apiFetch('/api/admin/omnichannel/comments/simulate', {
        method: 'POST',
        body: JSON.stringify({
          channel: 'messenger',
          postId: cfg.postProductPins[0]?.postId || 'sim_post_1',
          postCaption: simCaption,
          commenterName: 'টেস্ট কাস্টমার',
          commentText: simComment,
        }),
      });
      setSimResult(res.result);
      if (res.analytics) setAnalytics(res.analytics);
      loadAll();
    } catch (e: any) {
      setSimResult({ error: e?.message || 'Test failed' });
    } finally {
      setSimBusy(false);
    }
  };

  if (loading) {
    return <div style={{ padding: 18, fontSize: 12, color: '#94a3b8' }}>{L('Loading Comment AI…', 'Comment AI লোড হচ্ছে…')}</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Live Today Analytics */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
        {[
          { val: analytics.todayReplied, label: L('Replies', 'কমেন্ট রিপ্লাই'), col: '#6ee7b7', bg: 'rgba(16,185,129,0.1)', bd: 'rgba(52,211,153,0.28)' },
          { val: analytics.todayPrivateDms, label: L('Private DMs', 'ইনবক্স DM'), col: '#93c5fd', bg: 'rgba(59,130,246,0.1)', bd: 'rgba(96,165,250,0.28)' },
          { val: analytics.todayHiddenPhones, label: L('Phone Shield', 'নম্বর সুরক্ষা'), col: '#fde68a', bg: 'rgba(245,158,11,0.1)', bd: 'rgba(251,191,36,0.28)' },
          { val: analytics.todayHiddenSpam, label: L('Spam Hidden', 'স্প্যাম হাইড'), col: '#fca5a5', bg: 'rgba(239,68,68,0.1)', bd: 'rgba(248,113,113,0.28)' },
        ].map((st, idx) => (
          <div key={idx} style={{ padding: '8px 6px', borderRadius: 10, background: st.bg, border: `1px solid ${st.bd}`, textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: st.col }}>{st.val}</div>
            <div style={{ fontSize: 10, color: '#cbd5e1' }}>{st.label}</div>
          </div>
        ))}
      </div>

      {/* Main Feature Toggles */}
      <div style={{ padding: 12, borderRadius: 11, background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(52,211,153,0.26)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#6ee7b7' }}>
          💬 {L('Saika AI Comment Auto-Reply & Comment-to-DM', 'সাইকা AI কমেন্ট অটো-রিপ্লাই ও ইনবক্স DM')}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#e2e8f0', cursor: 'pointer' }}>
          <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
          <span>{L('Enable Facebook Page AI Comment Auto-Reply', 'Facebook পেজ পোস্টে AI কমেন্ট অটো-রিপ্লাই চালু রাখুন')}</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#e2e8f0', cursor: 'pointer' }}>
          <input type="checkbox" checked={cfg.instagramEnabled} onChange={(e) => setCfg({ ...cfg, instagramEnabled: e.target.checked })} />
          <span>{L('Enable Instagram Post Comment Auto-Reply', 'Instagram পোস্টেও কমেন্ট অটো-রিপ্লাই চালু রাখুন')}</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#e2e8f0', cursor: 'pointer' }}>
          <input type="checkbox" checked={cfg.privateDmEnabled} onChange={(e) => setCfg({ ...cfg, privateDmEnabled: e.target.checked })} />
          <span>{L('Auto Private Inbox DM (Comment-to-DM with price & order prompt)', 'অটো Private Inbox DM (কমেন্ট করলেই ইনবক্সে দাম ও অর্ডার মেসেজ যাবে)')}</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#e2e8f0', cursor: 'pointer' }}>
          <input type="checkbox" checked={cfg.autoLikeEnabled} onChange={(e) => setCfg({ ...cfg, autoLikeEnabled: e.target.checked })} />
          <span>{L('Auto-Like buyer & positive comments (boosts post reach)', 'ভালো ও কিনতে আগ্রহী কমেন্টে অটো Like দেবে (রিচ বাড়াবে)')}</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#fde68a', cursor: 'pointer' }}>
          <input type="checkbox" checked={cfg.autoHidePhoneComments} onChange={(e) => setCfg({ ...cfg, autoHidePhoneComments: e.target.checked })} />
          <span>🔒 {L('Phone Privacy Shield: Auto-Hide comments containing phone numbers & DM privately', 'ফোন প্রাইভেসি শিল্ড: কমেন্টে মোবাইল নম্বর লিখলেই Auto-Hide করে ইনবক্সে অর্ডার নেবে')}</span>
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#fca5a5', cursor: 'pointer' }}>
          <input type="checkbox" checked={cfg.autoHideSpamAbuse} onChange={(e) => setCfg({ ...cfg, autoHideSpamAbuse: e.target.checked })} />
          <span>🛡️ {L('Auto-Hide spam links, competitor promos & abusive comments', 'স্প্যাম লিংক, বাজে কথা ও ব্ল্যাকলিস্ট শব্দ Auto-Hide করবে')}</span>
        </label>

        {/* Price Mode */}
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Public Comment Price Mode:', 'পাবলিক কমেন্টে দাম দেখানোর মোড:')}</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <button
              type="button"
              onClick={() => setCfg({ ...cfg, priceMode: 'inbox_first' })}
              style={{
                padding: '7px 8px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
                border: cfg.priceMode === 'inbox_first' ? '1px solid rgba(52,211,153,0.6)' : '1px solid rgba(255,255,255,0.1)',
                background: cfg.priceMode === 'inbox_first' ? 'rgba(16,185,129,0.2)' : 'rgba(255,255,255,0.03)',
                color: cfg.priceMode === 'inbox_first' ? '#6ee7b7' : '#94a3b8',
              }}
            >
              📩 {L('Mode A: Inbox-First (Recommended)', 'মোড A: ইনবক্সে দাম (সেরা)')}
            </button>
            <button
              type="button"
              onClick={() => setCfg({ ...cfg, priceMode: 'public_and_inbox' })}
              style={{
                padding: '7px 8px',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
                border: cfg.priceMode === 'public_and_inbox' ? '1px solid rgba(232,197,104,0.6)' : '1px solid rgba(255,255,255,0.1)',
                background: cfg.priceMode === 'public_and_inbox' ? 'rgba(232,197,104,0.18)' : 'rgba(255,255,255,0.03)',
                color: cfg.priceMode === 'public_and_inbox' ? '#f6dc93' : '#94a3b8',
              }}
            >
              🏷️ {L('Mode B: Public Price + Inbox', 'মোড B: পাবলিক দাম + ইনবক্স')}
            </button>
          </div>
        </div>
      </div>

      {/* Custom Blacklist Words */}
      <div>
        <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>
          🛡️ {L('Blacklist Words (comma-separated — auto-hidden immediately)', 'ব্ল্যাকলিস্ট শব্দ (কমা দিয়ে লিখুন — দেখলেই Auto-Hide হবে)')}
        </label>
        <input
          type="text"
          value={blacklistText}
          onChange={(e) => setBlacklistText(e.target.value)}
          placeholder="ফেইক, ভুয়া, বাটপার, scam, fake"
          style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
        />
      </div>

      {/* Post-to-Product Pinning (For Boosted Ads / Video Posts) */}
      <div style={{ padding: 11, borderRadius: 11, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#f6dc93' }}>
          📌 {L('Pin Product to Boosted Post / Ad ID (Optional)', 'বুস্টেড পোস্ট / অ্যাডে প্রোডাক্ট পিন করুন (অপশনাল)')}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <input
            type="text"
            value={pinPostId}
            onChange={(e) => setPinPostId(e.target.value)}
            placeholder={L('Facebook/IG Post ID', 'পোস্ট ID (যেমন: 441102_12345)')}
            style={{ padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 11.5 }}
          />
          <select
            value={pinProdId}
            onChange={(e) => setPinProdId(e.target.value)}
            style={{ padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 11.5 }}
          >
            <option value="">{L('-- Select Product --', '-- প্রোডাক্ট সিলেক্ট করুন --')}</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name} (৳{p.price})</option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            value={pinNote}
            onChange={(e) => setPinNote(e.target.value)}
            placeholder={L('Optional special ad offer note (e.g. Buy 2 Free Delivery)', 'স্পেশাল অফার নোট (অপশনাল, যেমন: ২টা নিলে ফ্রি ডেলিভারি)')}
            style={{ flex: 1, padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 11.5 }}
          />
          <button type="button" onClick={handleAddPin} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#2563eb', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
            + {L('Pin', 'পিন')}
          </button>
        </div>
        {cfg.postProductPins.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {cfg.postProductPins.map((pin) => {
              const prod = products.find((p) => pin.productIds.includes(p.id));
              return (
                <div key={pin.postId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 8px', borderRadius: 7, background: 'rgba(255,255,255,0.04)', fontSize: 11, color: '#cbd5e1' }}>
                  <span>📌 <b>{pin.postId}</b> → {prod ? `${prod.name} (৳${prod.price})` : pin.productIds.join(', ')}{pin.customOfferNote ? ` · ${pin.customOfferNote}` : ''}</span>
                  <button type="button" onClick={() => handleRemovePin(pin.postId)} style={{ background: 'transparent', border: 'none', color: '#f87171', cursor: 'pointer', fontWeight: 700 }}>✕</button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <button type="button" disabled={saving} onClick={handleSave} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
        {saving ? L('Saving…', 'সেভ হচ্ছে…') : L('Save Comment AI Settings', 'Comment AI সেটিংস সেভ করুন')}
      </button>

      {msg && (
        <div style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12, color: '#e2e8f0' }}>
          {msg}
        </div>
      )}

      {/* Quick Live Comment Test Simulator */}
      <div style={{ padding: 11, borderRadius: 11, background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.25)', display: 'flex', flexDirection: 'column', gap: 7 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#7dd3fc' }}>
          🧪 {L('Test Comment AI Right Now (Safe Sandbox)', 'এখনই কমেন্ট AI টেস্ট করে দেখুন')}
        </div>
        <input
          type="text"
          value={simCaption}
          onChange={(e) => setSimCaption(e.target.value)}
          placeholder={L('Optional Post Caption (e.g. Melano CC Vitamin C Serum Offer)', 'পোস্টের ক্যাপশন (অপশনাল, যেমন: Melano CC Serum অফার)')}
          style={{ padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 11.5 }}
        />
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            value={simComment}
            onChange={(e) => setSimComment(e.target.value)}
            placeholder={L('Sample comment (e.g. pp, dam koto, or 01712345678 order korbo)', 'স্যাম্পল কমেন্ট (যেমন: pp, দাম কত, অথবা 017... অর্ডার করবো)')}
            style={{ flex: 1, padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 11.5 }}
          />
          <button type="button" disabled={simBusy} onClick={handleSimulate} style={{ padding: '7px 12px', borderRadius: 8, border: 'none', background: '#0ea5e9', color: '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>
            {simBusy ? '…' : L('Test', 'টেস্ট')}
          </button>
        </div>
        {simResult && (
          <div style={{ padding: 9, borderRadius: 8, background: '#090b12', border: '1px solid rgba(255,255,255,0.1)', fontSize: 11.5, color: '#e2e8f0', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div><b>Action:</b> {simResult.classification || simResult.reason || 'done'} {simResult.liked ? '👍 Liked' : ''} {simResult.hidden ? `🔒 Hidden (${simResult.hideReason})` : ''}</div>
            {simResult.publicReply && <div><b>Public Reply:</b> {simResult.publicReply}</div>}
            {simResult.privateDm && <div style={{ color: '#93c5fd', whiteSpace: 'pre-wrap' }}><b>Private Inbox DM:</b> {simResult.privateDm}</div>}
            {simResult.error && <div style={{ color: '#fca5a5' }}>Error: {simResult.error}</div>}
          </div>
        )}
      </div>

      {/* Live Comment Activity Log */}
      {logs.length > 0 && (
        <div style={{ padding: 10, borderRadius: 11, background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: '#94a3b8' }}>📜 {L('Recent Comment Activity', 'সাম্প্রতিক কমেন্ট অ্যাক্টিভিটি')} ({logs.length})</div>
          {logs.slice(0, 12).map((l) => (
            <div key={l.id} style={{ padding: 7, borderRadius: 8, background: 'rgba(255,255,255,0.03)', fontSize: 11, color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <b>{l.commenterName || 'User'}: "{l.commentText}"</b>
                <span style={{ color: l.hidden ? '#fca5a5' : '#6ee7b7' }}>
                  {l.hidden ? `🔒 Hidden` : `${l.liked ? '👍 ' : ''}${l.privateDmSent ? '📩 DM' : '💬 Replied'}`}
                </span>
              </div>
              {l.publicReply && <div style={{ color: '#94a3b8' }}>↳ {l.publicReply}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
