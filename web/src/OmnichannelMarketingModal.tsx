import React, { useCallback, useEffect, useRef, useState } from 'react';

type MktChannel = 'messenger' | 'instagram' | 'telegram' | 'tiktok' | 'whatsapp';

interface Props {
  open: boolean;
  onClose: () => void;
  isEn: boolean;
  catalogProducts: any[];
  onFlash: (type: 'ok' | 'err', msg: string) => void;
}

const CHANNEL_BADGES: Record<MktChannel, { label: string; color: string; bg: string; border: string; hint: string }> = {
  messenger: { label: 'Messenger', color: '#60a5fa', bg: 'rgba(59,130,246,0.16)', border: 'rgba(96,165,250,0.45)', hint: '24h / Opt-in' },
  instagram: { label: 'Instagram', color: '#f472b6', bg: 'rgba(236,72,153,0.16)', border: 'rgba(244,114,182,0.45)', hint: '24h Safe' },
  telegram: { label: 'Telegram', color: '#38bdf8', bg: 'rgba(41,168,235,0.16)', border: 'rgba(56,189,248,0.45)', hint: 'Unlimited' },
  tiktok: { label: 'TikTok', color: '#2dd4bf', bg: 'rgba(20,184,166,0.16)', border: 'rgba(45,212,191,0.45)', hint: '48h Safe' },
  whatsapp: { label: 'WhatsApp', color: '#34d399', bg: 'rgba(16,185,129,0.16)', border: 'rgba(52,211,153,0.45)', hint: 'Anti-Ban Gap' },
};

async function mktFetch(url: string, opts: RequestInit = {}) {
  const token = localStorage.getItem('dot_admin') || localStorage.getItem('dot_admin_token') || '';
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string> || {}),
  };
  if (token) {
    headers['x-admin-token'] = token;
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(url, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export function OmnichannelMarketingModal({ open, onClose, isEn, catalogProducts, onFlash }: Props) {
  const L = useCallback((en: string, bn: string) => (isEn ? en : bn), [isEn]);

  const [tab, setTab] = useState<'campaign' | 'flows' | 'logs'>('campaign');
  const [loading, setLoading] = useState(false);

  // Overview state
  const [config, setConfig] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [optOuts, setOptOuts] = useState<any[]>([]);
  const [todayCounts, setTodayCounts] = useState<Record<string, number>>({});
  const [metaOptInCount, setMetaOptInCount] = useState(0);

  // Campaign Builder state (Manual First + AI Idea Polisher)
  const [campName, setCampName] = useState('');
  const [channels, setChannels] = useState<MktChannel[]>(['messenger', 'instagram', 'telegram', 'tiktok']);
  const [segment, setSegment] = useState('active_window');
  const [whatsappBridge, setWhatsappBridge] = useState(true);
  const [metaSafeOnly, setMetaSafeOnly] = useState(true);
  const [scheduledAt, setScheduledAt] = useState('');
  const [manualPhones, setManualPhones] = useState('');

  // Audience preview + Manual Pick
  const [audLoading, setAudLoading] = useState(false);
  const [audSummary, setAudSummary] = useState<any>(null);
  const [audContacts, setAudContacts] = useState<any[]>([]);
  const [showManualPick, setShowManualPick] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  // Message & AI Polisher
  const [message, setMessage] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [roughIdea, setRoughIdea] = useState('');
  const [selectedProdId, setSelectedProdId] = useState('');
  const [offerType, setOfferType] = useState('flash_sale');
  const [tone, setTone] = useState<'sales' | 'premium' | 'short'>('sales');
  const [aiBusy, setAiBusy] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [launchBusy, setLaunchBusy] = useState(false);
  const [saveFlowBusy, setSaveFlowBusy] = useState(false);

  // Test send state
  const [showTestBar, setShowTestBar] = useState(false);
  const [testChannel, setTestChannel] = useState<MktChannel>('whatsapp');
  const [testTarget, setTestTarget] = useState('');
  const [testBusy, setTestBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const d = await mktFetch('/api/admin/omnichannel/marketing/overview');
      setConfig(d.config || null);
      setCampaigns(Array.isArray(d.campaigns) ? d.campaigns : []);
      setLogs(Array.isArray(d.logs) ? d.logs : []);
      setOptOuts(Array.isArray(d.optOuts) ? d.optOuts : []);
      setTodayCounts(d.todayCounts || {});
      setMetaOptInCount(Number(d.metaOptInCount || 0));
    } catch (e: any) {
      if (!silent) onFlash('err', e.message || L('Failed to load marketing panel', 'মার্কেটিং প্যানেল লোড হয়নি'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [L, onFlash]);

  const loadAudiencePreview = useCallback(async () => {
    if (channels.length === 0) {
      setAudSummary(null);
      setAudContacts([]);
      return;
    }
    setAudLoading(true);
    try {
      const d = await mktFetch('/api/admin/omnichannel/marketing/audience-preview', {
        method: 'POST',
        body: JSON.stringify({ channels, segment, whatsappBridge, metaSafeOnly }),
      });
      setAudSummary(d.summary || null);
      setAudContacts(Array.isArray(d.contacts) ? d.contacts : []);
      setSelectedKeys([]);
    } catch (_) {
    } finally {
      setAudLoading(false);
    }
  }, [channels, segment, whatsappBridge, metaSafeOnly]);

  useEffect(() => {
    if (!open) return;
    loadOverview();
  }, [open, loadOverview]);

  useEffect(() => {
    if (!open || tab !== 'campaign') return;
    loadAudiencePreview();
  }, [open, tab, loadAudiencePreview]);

  // Live poll every 4s while any campaign is running!
  useEffect(() => {
    if (!open) return;
    const hasRunning = campaigns.some((c) => c.status === 'running');
    if (!hasRunning && tab !== 'logs') return;
    const t = setInterval(() => loadOverview(true), 4000);
    return () => clearInterval(t);
  }, [open, tab, campaigns, loadOverview]);

  if (!open) return null;

  const toggleChannel = (ch: MktChannel) => {
    setChannels((prev) => (prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch]));
  };

  const insertToken = (tok: string) => {
    const el = textareaRef.current;
    if (!el) {
      setMessage((m) => `${m}${m ? ' ' : ''}${tok}`);
      return;
    }
    const start = el.selectionStart ?? message.length;
    const end = el.selectionEnd ?? message.length;
    const next = message.slice(0, start) + tok + message.slice(end);
    setMessage(next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + tok.length, start + tok.length);
    }, 10);
  };

  const handleAiPolish = async () => {
    const ideaSource = roughIdea.trim() || message.trim();
    if (!ideaSource && !selectedProdId && !offerType) {
      onFlash('err', L('Type a rough idea or select a product first', 'আগে আপনার আইডিয়া লিখুন বা প্রোডাক্ট সিলেক্ট করুন'));
      return;
    }
    setAiBusy(true);
    try {
      const d = await mktFetch('/api/admin/omnichannel/marketing/ai-copy', {
        method: 'POST',
        body: JSON.stringify({
          roughIdea: ideaSource,
          productId: selectedProdId,
          offerType,
          tone,
          language: isEn ? 'en' : 'bn',
        }),
      });
      if (d?.message) {
        setMessage(d.message);
        if (d.imageUrl && !imageUrl) setImageUrl(d.imageUrl);
        onFlash('ok', d.aiGenerated
          ? L('Saika AI polished your marketing message! Feel free to edit.', 'সাইকা AI আপনার আইডিয়া দারুণভাবে সাজিয়ে দিয়েছে! চাইলে এডিট করতে পারবেন।')
          : L('Formatted message ready! Feel free to edit.', 'মেসেজ সাজানো হয়ে গেছে! চাইলে এডিট করুন।'));
      }
    } catch (e: any) {
      onFlash('err', e.message || L('AI polish failed', 'AI সাজাতে পারেনি'));
    } finally {
      setAiBusy(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4.8 * 1024 * 1024) {
      onFlash('err', L('Image must be under 5MB', 'ছবি ৫MB-এর কম হতে হবে'));
      return;
    }
    setUploadBusy(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const d = await mktFetch('/api/admin/omnichannel/marketing/upload-image', {
          method: 'POST',
          body: JSON.stringify({ dataUrl: String(reader.result || '') }),
        });
        if (d?.url) {
          setImageUrl(d.url);
          onFlash('ok', L('Banner image uploaded!', 'ব্যানার ছবি আপলোড হয়েছে!'));
        }
      } catch (err: any) {
        onFlash('err', err.message || L('Upload failed', 'আপলোড হয়নি'));
      } finally {
        setUploadBusy(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const handleTestSend = async () => {
    if (!testTarget.trim() || !message.trim()) {
      onFlash('err', L('Enter target ID/phone and message first', 'আগে টেস্ট নম্বর/আইডি এবং মেসেজ লিখুন'));
      return;
    }
    setTestBusy(true);
    try {
      const d = await mktFetch('/api/admin/omnichannel/marketing/test-send', {
        method: 'POST',
        body: JSON.stringify({ channel: testChannel, target: testTarget.trim(), message: message.trim(), imageUrl: imageUrl.trim() }),
      });
      if (d?.ok) {
        onFlash('ok', L(`Test sent via ${String(d.actualChannel || testChannel).toUpperCase()}!`, `${String(d.actualChannel || testChannel).toUpperCase()}-এ টেস্ট মেসেজ পাঠানো হয়েছে!`));
      } else {
        onFlash('err', d?.error || d?.reason || L('Test send failed', 'টেস্ট মেসেজ যায়নি'));
      }
    } catch (e: any) {
      onFlash('err', e.message || L('Test failed', 'টেস্ট ফেইল'));
    } finally {
      setTestBusy(false);
    }
  };

  const handleLaunchCampaign = async () => {
    if (!message.trim()) {
      onFlash('err', L('Please write your marketing message first', 'অনুগ্রহ করে আগে মার্কেটিং মেসেজটি লিখুন'));
      return;
    }
    if (channels.length === 0 && !manualPhones.trim()) {
      onFlash('err', L('Select at least one channel or paste manual numbers', 'কমপক্ষে একটি চ্যানেল সিলেক্ট করুন বা ম্যানুয়াল নম্বর দিন'));
      return;
    }
    setLaunchBusy(true);
    try {
      const d = await mktFetch('/api/admin/omnichannel/marketing/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name: campName.trim() || `Offer ${new Date().toLocaleDateString('bn-BD')}`,
          channels,
          segment,
          message: message.trim(),
          imageUrl: imageUrl.trim(),
          productId: selectedProdId,
          whatsappBridge,
          metaSafeOnly,
          scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : '',
          selectedKeys,
          manualPhones,
        }),
      });
      onFlash('ok', d?.campaign?.status === 'scheduled'
        ? L(`Campaign scheduled for ${d.campaign.stats.total} recipients!`, `${d.campaign.stats.total} জন কাস্টমারের জন্য ক্যাম্পেইন শিডিউল হয়েছে!`)
        : L(`Campaign launched to ${d.campaign.stats.total} recipients!`, `${d.campaign.stats.total} জন কাস্টমারের কাছে ক্যাম্পেইন পাঠানো শুরু হয়েছে!`));
      setCampName('');
      setScheduledAt('');
      setSelectedKeys([]);
      setManualPhones('');
      await loadOverview(true);
      setTab('logs');
    } catch (e: any) {
      onFlash('err', e.message || L('Could not launch campaign', 'ক্যাম্পেইন শুরু করা যায়নি'));
    } finally {
      setLaunchBusy(false);
    }
  };

  const handleSaveFlowsConfig = async () => {
    if (!config) return;
    setSaveFlowBusy(true);
    try {
      const d = await mktFetch('/api/admin/omnichannel/marketing/config', {
        method: 'POST',
        body: JSON.stringify(config),
      });
      if (d?.config) setConfig(d.config);
      onFlash('ok', L('Auto-marketing flows & order templates saved!', 'অটো-মার্কেটিং ফ্লো ও অর্ডার টেমপ্লেট সেভ হয়েছে!'));
    } catch (e: any) {
      onFlash('err', e.message || L('Save failed', 'সেভ করা যায়নি'));
    } finally {
      setSaveFlowBusy(false);
    }
  };

  const handleCampaignAction = async (id: string, action: 'pause' | 'resume' | 'retry' | 'cancel' | 'delete') => {
    try {
      await mktFetch(`/api/admin/omnichannel/marketing/campaigns/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
      onFlash('ok', L(`Campaign ${action} updated`, `ক্যাম্পেইন আপডেট হয়েছে (${action})`));
      loadOverview(true);
    } catch (e: any) {
      onFlash('err', e.message || L('Action failed', 'কাজটি হয়নি'));
    }
  };

  const handleRemoveOptOut = async (key: string, phone: string) => {
    try {
      await mktFetch('/api/admin/omnichannel/marketing/optout/remove', {
        method: 'POST',
        body: JSON.stringify({ key, phone }),
      });
      onFlash('ok', L('Customer re-enabled for marketing messages', 'কাস্টমারকে অপ্ট-আউট লিস্ট থেকে সরানো হয়েছে'));
      loadOverview(true);
    } catch (e: any) {
      onFlash('err', e.message || L('Failed', 'ব্যর্থ হয়েছে'));
    }
  };

  const manualPhoneCount = manualPhones.trim()
    ? manualPhones.split(/[\s,;\n]+/).map((s) => s.replace(/\D/g, '')).filter((p) => /^(?:88)?01[3-9]\d{8}$/.test(p)).length
    : 0;
  const effectiveTargetCount = (selectedKeys.length > 0 ? selectedKeys.length : Number(audSummary?.totalReachable || 0)) + manualPhoneCount;
  const totalTodaySent = Object.values(todayCounts).reduce((a, b) => a + Number(b || 0), 0);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(3,5,12,0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 980,
          maxHeight: '92vh',
          borderRadius: 18,
          background: 'linear-gradient(160deg, #0d101b 0%, #090b13 100%)',
          border: '1px solid rgba(232,197,104,0.34)',
          boxShadow: '0 24px 70px rgba(0,0,0,0.65)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          color: '#f8fafc',
        }}
      >
        {/* Header */}
        <div style={{ padding: '14px 18px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>
                📣 {L('Omnichannel Marketing & Auto Messages', 'মাল্টি-চ্যানেল মার্কেটিং ও অটো মেসেজ সেন্টার')}
              </span>
              <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: 'rgba(16,185,129,0.16)', color: '#6ee7b7', border: '1px solid rgba(52,211,153,0.35)' }}>
                ANTI-BAN SAFE
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
              {L('Write manually or let Saika AI polish your rough idea — send across Messenger, Instagram, Telegram, TikTok & WhatsApp.', 'নিজে হাতে লিখুন অথবা কাঁচা আইডিয়া দিন, সাইকা AI সাজিয়ে দেবে — Messenger, Instagram, Telegram, TikTok ও WhatsApp-এ পাঠান।')}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ padding: '6px 12px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: '#cbd5e1', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
          >
            ✕ {L('Close', 'বন্ধ করুন')}
          </button>
        </div>

        {/* Navigation Tabs */}
        <div style={{ display: 'flex', gap: 8, padding: '10px 18px', borderBottom: '1px solid rgba(255,255,255,0.07)', background: 'rgba(255,255,255,0.02)', flexWrap: 'wrap' }}>
          {[
            { id: 'campaign' as const, label: L('📣 Manual & AI Broadcast', '📣 ম্যানুয়াল ও AI ক্যাম্পেইন') },
            { id: 'flows' as const, label: L('⚡ 24/7 Auto Flows & Templates', '⚡ অটো ফ্লো ও অর্ডার টেমপ্লেট') },
            { id: 'logs' as const, label: L(`📊 Campaigns & Logs (${campaigns.length})`, `📊 ক্যাম্পেইন ও ডেলিভারি লগ (${campaigns.length})`) },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                padding: '7px 14px',
                borderRadius: 10,
                border: tab === t.id ? '1px solid rgba(232,197,104,0.52)' : '1px solid rgba(255,255,255,0.09)',
                background: tab === t.id ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.03)',
                color: tab === t.id ? '#f6dc93' : '#94a3b8',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {loading && !config ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>{L('Loading…', 'লোড হচ্ছে…')}</div>
          ) : tab === 'campaign' ? (
            <>
              {/* Step 1: Channels & Audience */}
              <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#f6dc93' }}>
                    1. {L('Select Platforms & Audience', 'প্ল্যাটফর্ম ও কাস্টমার অডিয়েন্স সিলেক্ট করুন')}
                  </div>
                  <input
                    type="text"
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    placeholder={L('Campaign name (optional)', 'ক্যাম্পেইনের নাম (ঐচ্ছিক)')}
                    style={{ width: 220, padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11.5 }}
                  />
                </div>

                {/* Channel Check Pills */}
                <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                  {(Object.keys(CHANNEL_BADGES) as MktChannel[]).map((ch) => {
                    const active = channels.includes(ch);
                    const b = CHANNEL_BADGES[ch];
                    const cnt = audSummary?.byChannel?.[ch];
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => toggleChannel(ch)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 11px',
                          borderRadius: 10,
                          border: active ? `1px solid ${b.border}` : '1px solid rgba(255,255,255,0.09)',
                          background: active ? b.bg : 'rgba(255,255,255,0.02)',
                          color: active ? b.color : '#64748b',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        <span>{active ? '☑' : '☐'} {b.label}</span>
                        <span style={{ fontSize: 9.5, opacity: 0.85 }}>({b.hint})</span>
                        {active && typeof cnt === 'number' && (
                          <span style={{ fontSize: 10, fontWeight: 800, padding: '1px 6px', borderRadius: 999, background: 'rgba(0,0,0,0.35)', color: '#fff' }}>
                            {cnt}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Segment & Safety Row */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Audience Segment', 'কাস্টমার গ্রুপ (Segment)')}</label>
                    <select
                      value={segment}
                      onChange={(e) => setSegment(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: '#111524', color: '#fff', fontSize: 12 }}
                    >
                      <option value="active_window">{L('Active 24h/48h Window (100% Meta Safe)', '২৪/৪৮ ঘণ্টার অ্যাক্টিভ কাস্টমার (১০০% Meta সেফ)')}</option>
                      <option value="unconverted_leads">{L('Hot Leads — Asked Price, Never Ordered', 'হট লিডস — দাম জেনেছে কিন্তু অর্ডার করেনি')}</option>
                      <option value="vip_repeat">{L('VIP Repeat Buyers (Delivered 1+, 0 Returns)', 'VIP রিপিট কাস্টমার (ডেলিভারি নিয়েছে, ০ রিটার্ন)')}</option>
                      <option value="past_buyers">{L('Past Buyers (14+ Days Ago — Refill Offer)', 'পুরনো ক্রেতা (১৪+ দিন আগে — রিফিল অফার)')}</option>
                      <option value="cancelled_winback">{L('Cancelled Orders (Win-Back Offer)', 'ক্যানসেল অর্ডার কাস্টমার (উইন-ব্যাক)')}</option>
                      <option value="all_contacts">{L('All Contacts on Selected Channels', 'সিলেক্টেড চ্যানেলের সব কন্টাক্ট')}</option>
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6, paddingTop: 14 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: '#cbd5e1', cursor: 'pointer' }}>
                      <input type="checkbox" checked={metaSafeOnly} onChange={(e) => setMetaSafeOnly(e.target.checked)} />
                      <span>🛡️ {L('Meta 24h Anti-Ban Safe Mode (Skip expired FB/IG)', 'Meta 24h সেফটি গার্ড (পেজ ব্যান সুরক্ষা)')}</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: '#6ee7b7', cursor: 'pointer' }}>
                      <input type="checkbox" checked={whatsappBridge} onChange={(e) => setWhatsappBridge(e.target.checked)} />
                      <span>🔁 {L('WhatsApp Auto-Bridge (Reach closed 24h/48h leads via WA)', 'WhatsApp Auto-Bridge (২৪ঘণ্টা পার হলে WhatsApp-এ পাঠাবে)')}</span>
                    </label>
                  </div>
                </div>

                {/* Live Reach Preview Strip */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '9px 12px', borderRadius: 10, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(52,211,153,0.25)', fontSize: 11.5 }}>
                  {audLoading ? (
                    <span style={{ color: '#94a3b8' }}>{L('Calculating reachable audience…', 'কাস্টমার সংখ্যা হিসাব হচ্ছে…')}</span>
                  ) : audSummary ? (
                    <>
                      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ fontWeight: 800, color: '#6ee7b7' }}>✅ {L('Reachable', 'মেসেজ যাবে')}: {effectiveTargetCount}</span>
                        <span style={{ color: '#93c5fd' }}>{L('Direct', 'ডাইরেক্ট')}: {audSummary.directReachable}</span>
                        {audSummary.metaOptInReachable > 0 && <span style={{ color: '#c4b5fd' }}>🔔 Meta Opt-in: {audSummary.metaOptInReachable}</span>}
                        {audSummary.whatsappBridgeReachable > 0 && <span style={{ color: '#fcd34d' }}>🔁 WA Bridge: {audSummary.whatsappBridgeReachable}</span>}
                        {audSummary.skippedWindow > 0 && <span style={{ color: '#94a3b8' }}>⏭ {L('Skipped >24h', 'বাদ (>24h)')}: {audSummary.skippedWindow}</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowManualPick((v) => !v)}
                        style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(232,197,104,0.4)', background: 'rgba(232,197,104,0.14)', color: '#f6dc93', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                      >
                        {showManualPick ? L('Hide Manual Pick', 'লিস্ট লুকান') : L(`Manual Pick (${selectedKeys.length || 'All'})`, `নিজে বেছে নিন (${selectedKeys.length || 'সবাই'})`)}
                      </button>
                    </>
                  ) : (
                    <span style={{ color: '#94a3b8' }}>{L('Select channels to preview audience', 'অডিয়েন্স দেখতে চ্যানেল সিলেক্ট করুন')}</span>
                  )}
                </div>

                {/* Expandable Manual Recipient Checklist + Manual Phone Numbers */}
                {showManualPick && (
                  <div style={{ padding: 10, borderRadius: 10, background: 'rgba(0,0,0,0.32)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                      <span style={{ color: '#cbd5e1', fontWeight: 700 }}>
                        {L('Tick specific customers (leave all unticked to send to full segment):', 'নির্দিষ্ট কাস্টমার টিক দিন (সব খালি রাখলে পুরো গ্রুপেই যাবে):')}
                      </span>
                      {selectedKeys.length > 0 && (
                        <button type="button" onClick={() => setSelectedKeys([])} style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', fontSize: 11 }}>
                          {L('Clear selection', 'সিলেকশন মুছুন')}
                        </button>
                      )}
                    </div>
                    <div style={{ maxHeight: 150, overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 5 }}>
                      {audContacts.map((c) => {
                        const checked = selectedKeys.includes(c.key);
                        return (
                          <label key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 7, background: checked ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.03)', border: checked ? '1px solid rgba(232,197,104,0.45)' : '1px solid rgba(255,255,255,0.06)', fontSize: 11, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setSelectedKeys((prev) => (prev.includes(c.key) ? prev.filter((k) => k !== c.key) : [...prev, c.key]))}
                            />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                              <strong style={{ color: CHANNEL_BADGES[c.channel as MktChannel]?.color || '#fff' }}>[{c.channel.toUpperCase()}]</strong> {c.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 10.5, color: '#94a3b8', marginBottom: 3 }}>
                        {L('Or paste extra manual WhatsApp numbers (optional, comma or new line):', 'অথবা অতিরিক্ত ম্যানুয়াল WhatsApp নম্বর পেস্ট করুন (ঐচ্ছিক):')}
                      </label>
                      <input
                        type="text"
                        value={manualPhones}
                        onChange={(e) => setManualPhones(e.target.value)}
                        placeholder="017XXXXXXXX, 018XXXXXXXX"
                        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11.5 }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Optional AI Idea Polisher */}
              <div style={{ padding: 14, borderRadius: 14, background: 'linear-gradient(135deg, rgba(139,92,246,0.1), rgba(232,197,104,0.08))', border: '1px solid rgba(167,139,250,0.32)', display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#ddd6fe' }}>
                    ✨ {L('AI Idea Polisher (Optional — Share a rough idea & Saika formats it beautifully!)', 'AI আইডিয়া সাজানো (ঐচ্ছিক — কাঁচা আইডিয়া লিখুন, সাইকা সুন্দর করে সাজিয়ে দেবে!)')}
                  </div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    {[
                      { id: 'sales' as const, label: L('🔥 Sales Offer', '🔥 সেলস ও অফার') },
                      { id: 'premium' as const, label: L('🌸 Premium Polite', '🌸 প্রিমিয়াম ও ভদ্র') },
                      { id: 'short' as const, label: L('⚡ Short & Crisp', '⚡ শর্ট ও স্মার্ট') },
                    ].map((tn) => (
                      <button
                        key={tn.id}
                        type="button"
                        onClick={() => setTone(tn.id)}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 999,
                          border: tone === tn.id ? '1px solid rgba(232,197,104,0.55)' : '1px solid rgba(255,255,255,0.12)',
                          background: tone === tn.id ? 'rgba(232,197,104,0.2)' : 'rgba(255,255,255,0.04)',
                          color: tone === tn.id ? '#f6dc93' : '#cbd5e1',
                          fontSize: 10.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {tn.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 200px 160px', gap: 8 }}>
                  <input
                    type="text"
                    value={roughIdea}
                    onChange={(e) => setRoughIdea(e.target.value)}
                    placeholder={L('Rough idea: e.g. "eid 20% off today till midnight, 2 items free delivery"', 'আপনার কাঁচা আইডিয়া লিখুন: যেমন "ঈদে ২০% ছাড়, ২টা নিলে ফ্রি ডেলিভারি, আজ রাত ১২টা পর্যন্ত"')}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(9,11,18,0.65)', color: '#fff', fontSize: 12 }}
                  />
                  <select
                    value={selectedProdId}
                    onChange={(e) => {
                      const pid = e.target.value;
                      setSelectedProdId(pid);
                      const fp = catalogProducts.find((p) => String(p.id) === pid);
                      if (fp?.image && !imageUrl) setImageUrl(fp.image);
                    }}
                    style={{ padding: '8px 9px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: '#111524', color: '#fff', fontSize: 11.5 }}
                  >
                    <option value="">{L('-- Link Product (Optional) --', '-- প্রোডাক্ট লিংক (ঐচ্ছিক) --')}</option>
                    {catalogProducts.slice(0, 100).map((p) => (
                      <option key={p.id} value={String(p.id)}>{p.name} (৳{Number(p.salePrice || p.price || 0)})</option>
                    ))}
                  </select>
                  <select
                    value={offerType}
                    onChange={(e) => setOfferType(e.target.value)}
                    style={{ padding: '8px 9px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: '#111524', color: '#fff', fontSize: 11.5 }}
                  >
                    <option value="flash_sale">{L('Flash Sale', 'ফ্ল্যাশ সেল')}</option>
                    <option value="free_delivery">{L('Free Delivery', 'ফ্রি ডেলিভারি')}</option>
                    <option value="vip_coupon">{L('VIP Discount', 'VIP ডিসকাউন্ট')}</option>
                    <option value="combo_deal">{L('Combo Offer', 'কম্বো অফার')}</option>
                    <option value="new_arrival">{L('New Arrival', 'নতুন কালেকশন')}</option>
                    <option value="restock">{L('Restock Alert', 'রিস্টক অ্যালার্ট')}</option>
                    <option value="festival">{L('Eid / Festival', 'ঈদ / ফেস্টিভ্যাল')}</option>
                  </select>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={handleAiPolish}
                    style={{
                      padding: '8px 15px',
                      borderRadius: 9,
                      border: '1px solid rgba(196,181,253,0.48)',
                      background: 'linear-gradient(135deg, rgba(139,92,246,0.45), rgba(99,102,241,0.3))',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      opacity: aiBusy ? 0.6 : 1,
                    }}
                  >
                    {aiBusy ? L('Polishing with Saika AI…', 'সাইকা AI সাজাচ্ছে…') : L('✨ Polish My Idea into Marketing Message', '✨ আমার আইডিয়া সুন্দর করে সাজিয়ে দাও')}
                  </button>
                </div>
              </div>

              {/* Step 3: Manual Message Editor & Image Upload */}
              <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#f6dc93' }}>
                    2. ✍️ {L('Write or Edit Your Message Manually', 'ম্যানুয়ালি মেসেজ লিখুন বা এডিট করুন')}
                  </div>
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 10.5, color: '#94a3b8' }}>{L('Insert:', 'যোগ করুন:')}</span>
                    {['{name}', '{store}', '{domain}'].map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => insertToken(tok)}
                        style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid rgba(232,197,104,0.35)', background: 'rgba(232,197,104,0.1)', color: '#f6dc93', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'monospace' }}
                      >
                        +{tok}
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  ref={textareaRef}
                  rows={6}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={L('Write your marketing message directly here in Bangla or English… (Use {name} for customer name)', 'এখানে সরাসরি আপনার নিজের ভাষায় মার্কেটিং মেসেজ লিখুন… (কাস্টমারের নামের জায়গায় {name} লিখুন)')}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '11px 13px', borderRadius: 11, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(9,11,18,0.65)', color: '#fff', fontSize: 13, lineHeight: 1.6, resize: 'vertical' }}
                />

                {/* Image Upload / URL Bar */}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" style={{ display: 'none' }} onChange={handleFileUpload} />
                  <button
                    type="button"
                    disabled={uploadBusy}
                    onClick={() => fileInputRef.current?.click()}
                    style={{ padding: '8px 12px', borderRadius: 9, border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(14,165,233,0.14)', color: '#7dd3fc', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                  >
                    {uploadBusy ? L('Uploading…', 'আপলোড হচ্ছে…') : L('🖼️ Upload Offer Banner', '🖼️ নিজের ছবি/ব্যানার আপলোড')}
                  </button>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder={L('Or paste image URL (optional — leave empty for text-only)', 'অথবা ছবির লিংক দিন (ঐচ্ছিক — শুধু টেক্সট চাইলে খালি রাখুন)')}
                    style={{ flex: 1, minWidth: 200, padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11.5 }}
                  />
                  {imageUrl && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <img src={imageUrl} alt="Banner" style={{ width: 38, height: 38, borderRadius: 7, objectFit: 'cover', border: '1px solid rgba(255,255,255,0.2)' }} />
                      <button type="button" onClick={() => setImageUrl('')} style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.12)', color: '#fca5a5', fontSize: 10.5, cursor: 'pointer' }}>✕</button>
                    </div>
                  )}
                </div>

                {/* Schedule + Test Send + Launch Row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>⏰ {L('Schedule (Optional):', 'শিডিউল (ঐচ্ছিক):')}</label>
                    <input
                      type="datetime-local"
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                      style={{ padding: '6px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.12)', background: '#111524', color: '#fff', fontSize: 11.5 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowTestBar((v) => !v)}
                      style={{ padding: '7px 11px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.05)', color: '#e2e8f0', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                    >
                      🧪 {L('Test Send', 'টেস্ট মেসেজ')}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={launchBusy || !message.trim()}
                    onClick={handleLaunchCampaign}
                    style={{
                      padding: '10px 20px',
                      borderRadius: 11,
                      border: 'none',
                      background: 'linear-gradient(135deg, #f6dc93, #d4af37)',
                      color: '#090b12',
                      fontSize: 13,
                      fontWeight: 900,
                      cursor: 'pointer',
                      opacity: launchBusy || !message.trim() ? 0.55 : 1,
                    }}
                  >
                    {launchBusy
                      ? L('Launching…', 'শুরু হচ্ছে…')
                      : scheduledAt
                      ? L(`⏰ Schedule Campaign (${effectiveTargetCount})`, `⏰ শিডিউল করুন (${effectiveTargetCount} জন)`)
                      : L(`🚀 Send Marketing Campaign (${effectiveTargetCount})`, `🚀 ক্যাম্পেইন পাঠান (${effectiveTargetCount} জন)`)}
                  </button>
                </div>

                {showTestBar && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: 10, borderRadius: 10, background: 'rgba(56,189,248,0.08)', border: '1px solid rgba(56,189,248,0.28)', alignItems: 'center' }}>
                    <select
                      value={testChannel}
                      onChange={(e) => setTestChannel(e.target.value as MktChannel)}
                      style={{ padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#111524', color: '#fff', fontSize: 11.5 }}
                    >
                      <option value="whatsapp">WhatsApp</option>
                      <option value="messenger">Messenger</option>
                      <option value="instagram">Instagram</option>
                      <option value="telegram">Telegram</option>
                      <option value="tiktok">TikTok</option>
                    </select>
                    <input
                      type="text"
                      value={testTarget}
                      onChange={(e) => setTestTarget(e.target.value)}
                      placeholder={testChannel === 'whatsapp' ? '01XXXXXXXXX' : L('Customer PSID / Chat ID', 'কাস্টমার PSID / Chat ID')}
                      style={{ flex: 1, minWidth: 170, padding: '7px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(9,11,18,0.65)', color: '#fff', fontSize: 11.5 }}
                    />
                    <button
                      type="button"
                      disabled={testBusy}
                      onClick={handleTestSend}
                      style={{ padding: '7px 13px', borderRadius: 8, border: 'none', background: '#38bdf8', color: '#090b12', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                    >
                      {testBusy ? '…' : L('Send Test Now', 'এখনই টেস্ট পাঠান')}
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : tab === 'flows' && config ? (
            <>
              {/* Master Channel & Anti-Ban Caps */}
              <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#f6dc93' }}>
                  🛡️ {L('Channel Master Switches & Daily Anti-Ban Limits', 'চ্যানেল মাস্টার সুইচ ও দৈনিক Anti-Ban লিমিট')}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
                  {(Object.keys(CHANNEL_BADGES) as MktChannel[]).map((ch) => (
                    <div key={ch} style={{ padding: 10, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: CHANNEL_BADGES[ch].color, cursor: 'pointer' }}>
                        <span>{CHANNEL_BADGES[ch].label}</span>
                        <input
                          type="checkbox"
                          checked={config.channels?.[ch] !== false}
                          onChange={(e) => setConfig({ ...config, channels: { ...config.channels, [ch]: e.target.checked } })}
                        />
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: '#94a3b8' }}>
                        <span>{L('Max/day:', 'দৈনিক সীমা:')}</span>
                        <input
                          type="number"
                          min={10}
                          max={2000}
                          value={Number(config.maxDailyPerChannel?.[ch] ?? 200)}
                          onChange={(e) => setConfig({ ...config, maxDailyPerChannel: { ...config.maxDailyPerChannel, [ch]: Number(e.target.value) || 50 } })}
                          style={{ width: 64, padding: '3px 6px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.12)', background: '#111524', color: '#fff', fontSize: 11 }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4 Always-On 24/7 Automated Marketing Flows */}
              <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#6ee7b7' }}>
                  ⚡ {L('24/7 Automated Marketing Flows (Editable Templates)', '২৪/৭ অটোমেটেড মার্কেটিং ফ্লো (নিজে এডিট করতে পারবেন)')}
                </div>
                {[
                  { key: 'abandoned_chat', title: L('Abandoned Chat Follow-Up (Asked price, no order)', 'দাম জেনে অর্ডার না করলে অটো ফলো-আপ'), delayField: 'delayHours', delayLabel: L('Hours after chat:', 'চ্যাটের কত ঘণ্টা পর:') },
                  { key: 'post_delivery_review', title: L('Post-Delivery Review + VIP Coupon', 'ডেলিভারির পর রিভিউ + VIP কুপন অফার'), delayField: 'delayHours', delayLabel: L('Hours after delivery:', 'ডেলিভারির কত ঘণ্টা পর:'), extraField: 'couponCode', extraLabel: L('Coupon:', 'কুপন:') },
                  { key: 'cancelled_winback', title: L('Cancelled Order Win-Back Offer', 'ক্যানসেল অর্ডার উইন-ব্যাক অফার'), delayField: 'delayHours', delayLabel: L('Hours after cancel:', 'ক্যানসেলের কত ঘণ্টা পর:'), extraField: 'offerText', extraLabel: L('Offer:', 'অফার:') },
                  { key: 'refill_repeat', title: L('Repeat Buyer Refill Reminder', 'পুরনো ক্রেতাকে রিফিল/রিপিট অফার'), delayField: 'delayDays', delayLabel: L('Days after order:', 'কত দিন পর:'), extraField: 'couponCode', extraLabel: L('Coupon:', 'কুপন:') },
                ].map((fl) => {
                  const fCfg = config.flows?.[fl.key] || {};
                  return (
                    <div key={fl.key} style={{ padding: 11, borderRadius: 11, background: 'rgba(9,11,18,0.55)', border: fCfg.enabled ? '1px solid rgba(52,211,153,0.38)' : '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 7 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 800, color: fCfg.enabled ? '#6ee7b7' : '#cbd5e1', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(fCfg.enabled)}
                            onChange={(e) => setConfig({ ...config, flows: { ...config.flows, [fl.key]: { ...fCfg, enabled: e.target.checked } } })}
                          />
                          <span>{fl.title}</span>
                        </label>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: '#94a3b8' }}>
                          <span>{fl.delayLabel}</span>
                          <input
                            type="number"
                            min={1}
                            value={Number(fCfg[fl.delayField] || 1)}
                            onChange={(e) => setConfig({ ...config, flows: { ...config.flows, [fl.key]: { ...fCfg, [fl.delayField]: Number(e.target.value) || 1 } } })}
                            style={{ width: 56, padding: '3px 6px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.14)', background: '#111524', color: '#fff', fontSize: 11 }}
                          />
                          {fl.extraField && (
                            <>
                              <span>{fl.extraLabel}</span>
                              <input
                                type="text"
                                value={String(fCfg[fl.extraField] || '')}
                                onChange={(e) => setConfig({ ...config, flows: { ...config.flows, [fl.key]: { ...fCfg, [fl.extraField]: e.target.value } } })}
                                style={{ width: 110, padding: '3px 7px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.14)', background: '#111524', color: '#fff', fontSize: 11 }}
                              />
                            </>
                          )}
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={String(fCfg.template || '')}
                        onChange={(e) => setConfig({ ...config, flows: { ...config.flows, [fl.key]: { ...fCfg, template: e.target.value } } })}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.03)', color: '#e2e8f0', fontSize: 11.5, lineHeight: 1.45 }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* 7 Editable Order Lifecycle Auto-Message Templates */}
              <div style={{ padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#7dd3fc' }}>
                  📦 {L('Order Status Auto-Messages (Messenger / IG / TikTok / Telegram)', 'অর্ডার স্ট্যাটাস অটো মেসেজ টেমপ্লেট (Messenger / IG / TikTok / Telegram)')}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 8 }}>
                  {[
                    { key: 'confirmed', label: L('✅ Order Confirmed / Approved', '✅ অর্ডার কনফার্ম (Approved)') },
                    { key: 'processing', label: L('📦 Processing / Packing', '📦 প্যাকিং চলছে') },
                    { key: 'shipped', label: L('🚚 Shipped / Courier Handover', '🚚 কুরিয়ারে পাঠানো হয়েছে') },
                    { key: 'out_for_delivery', label: L('🔔 Out for Delivery Reminder', '🔔 ডেলিভারি রিমাইন্ডার') },
                    { key: 'delivered', label: L('💖 Delivered Thank You', '💖 ডেলিভারি সম্পন্ন') },
                    { key: 'awaiting_advance', label: L('💳 Advance Charge Reminder', '💳 অগ্রিম ডেলিভারি চার্জ রিমাইন্ডার') },
                    { key: 'cancelled', label: L('ℹ️ Order Cancelled', 'ℹ️ অর্ডার বাতিল') },
                  ].map((ot) => {
                    const oCfg = config.orderTemplates?.[ot.key] || { enabled: true, template: '' };
                    return (
                      <div key={ot.key} style={{ padding: 9, borderRadius: 10, background: 'rgba(9,11,18,0.55)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                        <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 700, color: '#e2e8f0', cursor: 'pointer' }}>
                          <span>{ot.label}</span>
                          <input
                            type="checkbox"
                            checked={oCfg.enabled !== false}
                            onChange={(e) => setConfig({ ...config, orderTemplates: { ...config.orderTemplates, [ot.key]: { ...oCfg, enabled: e.target.checked } } })}
                          />
                        </label>
                        <textarea
                          rows={2}
                          value={String(oCfg.template || '')}
                          onChange={(e) => setConfig({ ...config, orderTemplates: { ...config.orderTemplates, [ot.key]: { ...oCfg, template: e.target.value } } })}
                          style={{ width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.09)', background: 'rgba(255,255,255,0.03)', color: '#cbd5e1', fontSize: 11 }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  disabled={saveFlowBusy}
                  onClick={handleSaveFlowsConfig}
                  style={{ padding: '10px 22px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #f6dc93, #d4af37)', color: '#090b12', fontSize: 12.5, fontWeight: 900, cursor: 'pointer' }}
                >
                  {saveFlowBusy ? L('Saving…', 'সেভ হচ্ছে…') : L('💾 Save All Auto-Message Settings', '💾 সব অটো-মেসেজ সেটিংস সেভ করুন')}
                </button>
              </div>
            </>
          ) : (
            <>
              {/* KPI Summary Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                <div style={{ padding: 12, borderRadius: 12, background: 'rgba(16,185,129,0.09)', border: '1px solid rgba(52,211,153,0.28)' }}>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#6ee7b7' }}>{totalTodaySent}</div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>{L('Sent Today', 'আজকে পাঠানো হয়েছে')}</div>
                </div>
                <div style={{ padding: 12, borderRadius: 12, background: 'rgba(139,92,246,0.1)', border: '1px solid rgba(167,139,250,0.3)' }}>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#ddd6fe' }}>{metaOptInCount}</div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>{L('Meta Offer Subscribers', 'Meta অফার সাবস্ক্রাইবার')}</div>
                </div>
                <div style={{ padding: 12, borderRadius: 12, background: 'rgba(56,189,248,0.09)', border: '1px solid rgba(56,189,248,0.28)' }}>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#7dd3fc' }}>{campaigns.length}</div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>{L('Total Campaigns', 'মোট ক্যাম্পেইন')}</div>
                </div>
                <div style={{ padding: 12, borderRadius: 12, background: 'rgba(239,68,68,0.09)', border: '1px solid rgba(248,113,113,0.28)' }}>
                  <div style={{ fontSize: 20, fontWeight: 900, color: '#fca5a5' }}>{optOuts.length}</div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>{L('STOP Opt-Outs', 'STOP অপ্ট-আউট')}</div>
                </div>
              </div>

              {/* Campaigns List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#f6dc93' }}>{L('Marketing Campaigns', 'মার্কেটিং ক্যাম্পেইনসমূহ')}</div>
                {campaigns.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: '#64748b', fontSize: 12, borderRadius: 12, border: '1px dashed rgba(255,255,255,0.1)' }}>
                    {L('No campaigns yet — create your first campaign from Tab 1!', 'এখনো কোনো ক্যাম্পেইন নেই — প্রথম ট্যাব থেকে ক্যাম্পেইন তৈরি করুন!')}
                  </div>
                ) : (
                  campaigns.map((c) => {
                    const tot = Math.max(1, Number(c.stats?.total || 1));
                    const done = Number(c.stats?.sent || 0) + Number(c.stats?.failed || 0) + Number(c.stats?.skippedWindow || 0);
                    const pct = Math.min(100, Math.round((done / tot) * 100));
                    return (
                      <div key={c.id} style={{ padding: 12, borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', display: 'flex', flexDirection: 'column', gap: 7 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <div>
                            <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>{c.name}</span>
                            <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: c.status === 'running' ? 'rgba(56,189,248,0.2)' : c.status === 'completed' ? 'rgba(16,185,129,0.2)' : c.status === 'scheduled' ? 'rgba(245,158,11,0.2)' : 'rgba(148,163,184,0.2)', color: c.status === 'running' ? '#7dd3fc' : c.status === 'completed' ? '#6ee7b7' : c.status === 'scheduled' ? '#fcd34d' : '#cbd5e1', textTransform: 'uppercase' }}>
                              {c.status}
                            </span>
                            <span style={{ marginLeft: 8, fontSize: 10.5, color: '#94a3b8' }}>{(c.channels || []).join(', ').toUpperCase()}</span>
                          </div>
                          <div style={{ display: 'flex', gap: 5 }}>
                            {c.status === 'running' && <button type="button" onClick={() => handleCampaignAction(c.id, 'pause')} style={{ padding: '4px 9px', borderRadius: 7, border: '1px solid rgba(245,158,11,0.4)', background: 'rgba(245,158,11,0.14)', color: '#fcd34d', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>{L('Pause', 'পজ')}</button>}
                            {(c.status === 'paused' || c.status === 'scheduled') && <button type="button" onClick={() => handleCampaignAction(c.id, 'resume')} style={{ padding: '4px 9px', borderRadius: 7, border: '1px solid rgba(52,211,153,0.4)', background: 'rgba(16,185,129,0.14)', color: '#6ee7b7', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>{L('Start/Resume', 'চালু করুন')}</button>}
                            {(c.stats?.failed || 0) > 0 && <button type="button" onClick={() => handleCampaignAction(c.id, 'retry')} style={{ padding: '4px 9px', borderRadius: 7, border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(56,189,248,0.14)', color: '#7dd3fc', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>{L('Retry Failed', 'আবার পাঠান')}</button>}
                            {c.status === 'running' && <button type="button" onClick={() => handleCampaignAction(c.id, 'cancel')} style={{ padding: '4px 9px', borderRadius: 7, border: '1px solid rgba(239,68,68,0.35)', background: 'rgba(239,68,68,0.12)', color: '#fca5a5', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>{L('Stop', 'বন্ধ')}</button>}
                            {c.status !== 'running' && <button type="button" onClick={() => handleCampaignAction(c.id, 'delete')} style={{ padding: '4px 9px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.12)', background: 'transparent', color: '#94a3b8', fontSize: 10.5, cursor: 'pointer' }}>✕</button>}
                          </div>
                        </div>
                        <div style={{ fontSize: 11.5, color: '#cbd5e1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.message}</div>
                        <div style={{ height: 6, borderRadius: 999, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #34d399, #f6dc93)' }} />
                        </div>
                        <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#94a3b8', flexWrap: 'wrap' }}>
                          <span style={{ color: '#6ee7b7' }}>✅ Sent: {c.stats?.sent || 0}/{c.stats?.total || 0}</span>
                          {(c.stats?.fallbackWa || 0) > 0 && <span style={{ color: '#fcd34d' }}>🔁 WA Bridge: {c.stats.fallbackWa}</span>}
                          {(c.stats?.failed || 0) > 0 && <span style={{ color: '#fca5a5' }}>❌ Failed: {c.stats.failed}</span>}
                          {c.scheduledAt && c.status === 'scheduled' && <span>⏰ {new Date(c.scheduledAt).toLocaleString('bn-BD')}</span>}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Delivery Logs */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12.5, fontWeight: 800, color: '#7dd3fc' }}>{L('Recent Delivery Logs', 'সাম্প্রতিক ডেলিভারি লগ')}</div>
                {logs.length === 0 ? (
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>{L('No delivery logs yet', 'এখনো কোনো ডেলিভারি লগ নেই')}</div>
                ) : (
                  <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {logs.slice(0, 60).map((lg) => (
                      <div key={lg.id} style={{ padding: '7px 10px', borderRadius: 9, background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.07)', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                          <span style={{ fontWeight: 800, color: lg.status === 'sent' ? '#6ee7b7' : lg.status === 'skipped' ? '#fcd34d' : '#fca5a5' }}>
                            {lg.status === 'sent' ? '✅' : lg.status === 'skipped' ? '⏭' : '❌'}
                          </span>
                          <span style={{ fontWeight: 700, color: '#fff' }}>{lg.customerName}</span>
                          <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.08)', color: '#cbd5e1' }}>
                            {String(lg.channel || '').toUpperCase()}{lg.fallbackUsed ? ' → WA' : ''}
                          </span>
                          <span style={{ color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lg.error || lg.preview}</span>
                        </div>
                        <span style={{ fontSize: 10, color: '#64748b', flexShrink: 0 }}>{new Date(lg.at).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* STOP Opt-Out List */}
              {optOuts.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#fca5a5' }}>🚫 {L('STOP Opt-Out List', 'STOP অপ্ট-আউট লিস্ট')}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {optOuts.slice(0, 30).map((o, i) => (
                      <div key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 9px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(248,113,113,0.28)', fontSize: 11 }}>
                        <span>{o.key || o.phone}</span>
                        <button type="button" onClick={() => handleRemoveOptOut(o.key || '', o.phone || '')} style={{ background: 'none', border: 'none', color: '#6ee7b7', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>
                          {L('Re-enable', 'চালু')}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
