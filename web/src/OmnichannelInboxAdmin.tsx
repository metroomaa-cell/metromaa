import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { WhatsAppIcon } from './icons';

type OmniChannel = 'whatsapp' | 'messenger' | 'instagram' | 'telegram' | 'web_chat';

interface OmniThreadSummary {
  id: string;
  channel: OmniChannel;
  externalUserId: string;
  remoteJid?: string;
  customerName: string;
  customerHandle?: string;
  customerPhone?: string;
  avatarUrl?: string;
  aiEnabled: boolean;
  humanTakeover: boolean;
  assignedAgent?: string;
  staffNote?: string;
  unreadCount: number;
  lastMessage: string;
  lastMessageAt: string;
  lastDirection?: 'in' | 'out';
  orderCount?: number;
  deliveredCount?: number;
  cancelCount?: number;
}

interface OmniMsg {
  id: string;
  direction: 'in' | 'out';
  senderType: 'customer' | 'ai' | 'staff';
  senderName?: string;
  text: string;
  imageUrl?: string;
  delivered?: boolean;
  deliveryError?: string;
  at: string;
}

function getTok() {
  return localStorage.getItem('dot_admin') || '';
}

async function omniFetch(path: string, opts: RequestInit = {}) {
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

const CHANNEL_META: Record<OmniChannel, { label: string; short: string; color: string; bg: string; border: string }> = {
  whatsapp: { label: 'WhatsApp', short: 'WA', color: '#34d399', bg: 'rgba(16,185,129,0.14)', border: 'rgba(52,211,153,0.34)' },
  messenger: { label: 'Facebook', short: 'FB', color: '#60a5fa', bg: 'rgba(59,130,246,0.15)', border: 'rgba(96,165,250,0.36)' },
  instagram: { label: 'Instagram', short: 'IG', color: '#f472b6', bg: 'rgba(236,72,153,0.15)', border: 'rgba(244,114,182,0.36)' },
  telegram: { label: 'Telegram', short: 'TG', color: '#38bdf8', bg: 'rgba(14,165,233,0.15)', border: 'rgba(56,189,248,0.36)' },
  web_chat: { label: 'Web Chat', short: 'Web', color: '#f6dc93', bg: 'rgba(212,175,55,0.14)', border: 'rgba(232,197,104,0.36)' },
};

function ChannelIcon({ channel, size = 14 }: { channel: OmniChannel; size?: number }) {
  if (channel === 'whatsapp') return <WhatsAppIcon size={size} variant="official" />;
  if (channel === 'messenger') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#3b82f6">
        <path d="M12 2C6.48 2 2 6.14 2 11.25c0 2.91 1.45 5.5 3.72 7.2V22l3.4-1.87c.91.25 1.88.39 2.88.39 5.52 0 10-4.14 10-9.27S17.52 2 12 2zm1.07 12.47l-2.55-2.72-4.97 2.72 5.47-5.8 2.61 2.72 4.91-2.72-5.47 5.8z" />
      </svg>
    );
  }
  if (channel === 'instagram') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#f472b6" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="2" width="20" height="20" rx="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
      </svg>
    );
  }
  if (channel === 'telegram') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="#38bdf8">
        <path d="M21.9 4.6c.3-1.2-.5-1.7-1.6-1.3L2.8 10.1c-1.2.5-1.2 1.2-.2 1.5l4.5 1.4 10.4-6.6c.5-.3.9-.1.6.2l-8.4 7.6-.3 4.6c.5 0 .7-.2 1-.5l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l2.8-14.2z" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#f6dc93" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

function fmtRelTime(iso: string) {
  if (!iso) return '';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return 'এখনই';
  if (diff < 3600) return `${Math.floor(diff / 60)}মি`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}ঘ`;
  return new Date(iso).toLocaleDateString('bn-BD', { day: 'numeric', month: 'short' });
}

export function OmnichannelInboxAdmin() {
  const [threads, setThreads] = useState<OmniThreadSummary[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({ all: 0, whatsapp: 0, messenger: 0, instagram: 0, telegram: 0, web_chat: 0, unread: 0 });
  const [channelFilter, setChannelFilter] = useState<'all' | OmniChannel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'ai' | 'staff'>('all');
  const [searchQ, setSearchQ] = useState('');
  const [loadingInbox, setLoadingInbox] = useState(true);

  const [activeId, setActiveId] = useState('');
  const [activeThread, setActiveThread] = useState<any>(null);
  const [messages, setMessages] = useState<OmniMsg[]>([]);
  const [custOrders, setCustOrders] = useState<any[]>([]);
  const [orderStats, setOrderStats] = useState({ orderCount: 0, deliveredCount: 0, cancelCount: 0 });

  const [draft, setDraft] = useState('');
  const [draftImage, setDraftImage] = useState('');
  const [showImgInput, setShowImgInput] = useState(false);
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const [rightTab, setRightTab] = useState<'intel' | 'products' | 'order'>('intel');
  const [editPhone, setEditPhone] = useState('');
  const [editNote, setEditNote] = useState('');

  // Products for 1-click push & 1-click order
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [prodSearch, setProdSearch] = useState('');

  // 1-Click Order state
  const [ordName, setOrdName] = useState('');
  const [ordPhone, setOrdPhone] = useState('');
  const [ordAddr, setOrdAddr] = useState('');
  const [ordArea, setOrdArea] = useState<'inside' | 'outside'>('inside');
  const [ordItems, setOrdItems] = useState<Array<{ id: string; name: string; price: number; qty: number; image?: string }>>([]);
  const [ordBusy, setOrdBusy] = useState(false);
  const [ordSendReceipt, setOrdSendReceipt] = useState(true);

  // Config & Modals
  const [config, setConfig] = useState<any>(null);
  const [webhooks, setWebhooks] = useState<{ metaUrl: string; telegramUrl: string; verifyToken: string } | null>(null);
  const [channelHealth, setChannelHealth] = useState<any>({});
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [setupTab, setSetupTab] = useState<'telegram' | 'meta' | 'ai'>('telegram');
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupMsg, setSetupMsg] = useState('');
  const [showSimModal, setShowSimModal] = useState(false);
  const [simChannel, setSimChannel] = useState<'messenger' | 'instagram' | 'telegram'>('messenger');
  const [simName, setSimName] = useState('রাকিব হাসান (Test)');
  const [simText, setSimText] = useState('আসসালামু আলাইকুম, আপনাদের প্রোডাক্টের দাম ও ডেলিভারি চার্জ কত?');
  const [simBusy, setSimBusy] = useState(false);

  const msgEndRef = useRef<HTMLDivElement | null>(null);

  const flash = useCallback((type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast((cur) => (cur?.msg === msg ? null : cur)), 3800);
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const d = await omniFetch('/api/admin/omnichannel/config');
      setConfig(d.config);
      setWebhooks(d.webhooks);
      setChannelHealth(d.channelHealth || {});
    } catch (_) {}
  }, []);

  const loadInbox = useCallback(async (silent = false) => {
    if (!silent) setLoadingInbox(true);
    try {
      const qs = new URLSearchParams();
      if (channelFilter !== 'all') qs.set('channel', channelFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (searchQ.trim()) qs.set('q', searchQ.trim());
      const d = await omniFetch(`/api/admin/omnichannel/inbox?${qs.toString()}`);
      setThreads(Array.isArray(d.threads) ? d.threads : []);
      if (d.counts) setCounts(d.counts);
    } catch (_) {
    } finally {
      if (!silent) setLoadingInbox(false);
    }
  }, [channelFilter, statusFilter, searchQ]);

  const loadThread = useCallback(async (id: string, remoteJid?: string) => {
    if (!id) return;
    try {
      const qs = remoteJid ? `?remoteJid=${encodeURIComponent(remoteJid)}` : '';
      const d = await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(id)}${qs}`);
      setActiveThread(d.thread);
      setMessages(Array.isArray(d.messages) ? d.messages : []);
      setCustOrders(Array.isArray(d.orders) ? d.orders : []);
      setOrderStats({ orderCount: d.orderCount || 0, deliveredCount: d.deliveredCount || 0, cancelCount: d.cancelCount || 0 });
      setEditPhone(d.thread?.customerPhone || '');
      setEditNote(d.thread?.staffNote || '');
      setOrdName(d.thread?.customerName || '');
      setOrdPhone(d.thread?.customerPhone || '');
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadConfig();
    fetch('/api/products')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setCatalogProducts(Array.isArray(list) ? list : (Array.isArray(list?.products) ? list.products : [])))
      .catch(() => {});
  }, [loadConfig]);

  useEffect(() => {
    loadInbox(false);
  }, [loadInbox]);

  useEffect(() => {
    const t = setInterval(() => {
      loadInbox(true);
      if (activeId) {
        const cur = threads.find((x) => x.id === activeId);
        loadThread(activeId, cur?.remoteJid);
      }
    }, 5500);
    return () => clearInterval(t);
  }, [loadInbox, loadThread, activeId, threads]);

  useEffect(() => {
    if (messages.length > 0) {
      msgEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, activeId]);

  const selectThread = (t: OmniThreadSummary) => {
    setActiveId(t.id);
    setOrdItems([]);
    setOrdAddr('');
    loadThread(t.id, t.remoteJid);
  };

  const handleSend = async (overrideText?: string, productId?: string) => {
    if (!activeId) return;
    const textToSend = overrideText !== undefined ? overrideText : draft.trim();
    const imgToSend = productId ? '' : draftImage.trim();
    if (!textToSend && !imgToSend && !productId) return;
    setSending(true);
    try {
      const curSummary = threads.find((x) => x.id === activeId);
      const res = await omniFetch('/api/admin/omnichannel/send', {
        method: 'POST',
        body: JSON.stringify({
          threadId: activeId,
          text: textToSend,
          imageUrl: imgToSend,
          productId: productId || '',
          remoteJid: curSummary?.remoteJid || '',
        }),
      });
      if (!productId && overrideText === undefined) {
        setDraft('');
        setDraftImage('');
        setShowImgInput(false);
      }
      if (res.message) {
        setMessages((prev) => [...prev, res.message]);
      }
      if (res.humanTakeover && activeThread) {
        setActiveThread((prev: any) => (prev ? { ...prev, humanTakeover: true } : prev));
      }
      if (res.deliveryError) {
        flash('err', `সেভ হয়েছে কিন্তু চ্যানেলে যায়নি: ${res.deliveryError}`);
      } else {
        flash('ok', productId ? 'প্রোডাক্ট কার্ড পাঠানো হয়েছে' : 'মেসেজ পাঠানো হয়েছে');
      }
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || 'মেসেজ পাঠানো যায়নি');
    } finally {
      setSending(false);
    }
  };

  const toggleAiMode = async (enableAi: boolean) => {
    if (!activeId) return;
    try {
      await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(activeId)}/update`, {
        method: 'POST',
        body: JSON.stringify({ aiEnabled: enableAi, humanTakeover: !enableAi }),
      });
      setActiveThread((prev: any) => (prev ? { ...prev, aiEnabled: enableAi, humanTakeover: !enableAi } : prev));
      flash('ok', enableAi ? '🤖 Saika AI Auto-Reply চালু করা হয়েছে' : '👤 Staff Takeover চালু — AI পজড');
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || 'আপডেট করা যায়নি');
    }
  };

  const saveCustomerMeta = async () => {
    if (!activeId) return;
    try {
      await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(activeId)}/update`, {
        method: 'POST',
        body: JSON.stringify({ customerPhone: editPhone.trim(), staffNote: editNote.trim() }),
      });
      flash('ok', 'কাস্টমার তথ্য ও নোট সংরক্ষিত হয়েছে');
      loadThread(activeId);
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || 'সেভ করা যায়নি');
    }
  };

  const handleDeleteThread = async () => {
    if (!activeId || !confirm('এই চ্যাট থ্রেডটি মুছে ফেলবেন?')) return;
    try {
      await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(activeId)}`, { method: 'DELETE' });
      setActiveId('');
      setActiveThread(null);
      setMessages([]);
      flash('ok', 'থ্রেড মুছে ফেলা হয়েছে');
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || 'মুছা যায়নি');
    }
  };

  const handleQuickOrder = async () => {
    if (!ordName.trim() || !/^01[3-9]\d{8}$/.test(ordPhone.replace(/\D/g, '').slice(-11)) || !ordAddr.trim() || ordItems.length === 0) {
      flash('err', 'নাম, ১১ ডিজিটের মোবাইল নম্বর, ঠিকানা এবং কমপক্ষে ১টি প্রোডাক্ট দিন');
      return;
    }
    setOrdBusy(true);
    try {
      const cleanPh = ordPhone.replace(/\D/g, '').slice(-11);
      const delFee = ordArea === 'inside' ? 80 : 130;
      const source = activeThread?.channel || 'messenger';
      const res = await omniFetch('/api/admin/orders/quick-create', {
        method: 'POST',
        body: JSON.stringify({
          source,
          customer: {
            name: ordName.trim(),
            phone: cleanPh,
            address: ordAddr.trim(),
            area: ordArea,
            note: `Created from Total Message Dashboard (${source})`,
          },
          items: ordItems.map((it) => ({ id: it.id, name: it.name, price: it.price, qty: it.qty, image: it.image || '' })),
          delivery: delFee,
          adminNote: `Omnichannel ${source.toUpperCase()} 1-Click Order`,
        }),
      });
      const orderId = res?.order?.id || res?.id || '';
      const totalAmt = res?.order?.total || (ordItems.reduce((s, x) => s + x.price * x.qty, 0) + delFee);
      flash('ok', `অর্ডার কনফার্ম হয়েছে (#${orderId})`);
      if (ordSendReceipt && activeId) {
        const receipt = `✅ ধন্যবাদ ${ordName.trim()}! আপনার অর্ডারটি কনফার্ম হয়েছে।\n🧾 অর্ডার আইডি: #${orderId}\n📦 পণ্য: ${ordItems.map((x) => `${x.name} ×${x.qty}`).join(', ')}\n💰 মোট বিল: ৳${totalAmt} (ক্যাশ অন ডেলিভারি)\n📍 ঠিকানা: ${ordAddr.trim()}`;
        await handleSend(receipt);
      }
      setOrdItems([]);
      loadThread(activeId);
    } catch (e: any) {
      flash('err', e.message || 'অর্ডার তৈরি করা যায়নি');
    } finally {
      setOrdBusy(false);
    }
  };

  const handleTelegramConnect = async () => {
    if (!config?.telegram?.botToken) {
      setSetupMsg('অনুগ্রহ করে আগে @BotFather থেকে পাওয়া Bot Token দিন');
      return;
    }
    setSetupBusy(true);
    setSetupMsg('');
    try {
      const d = await omniFetch('/api/admin/omnichannel/telegram/connect', {
        method: 'POST',
        body: JSON.stringify({ botToken: config.telegram.botToken }),
      });
      setConfig(d.config);
      setSetupMsg(`✅ কানেক্ট হয়েছে! Bot: @${d.botUsername} · Webhook অটো সেট সম্পন্ন।`);
      loadConfig();
    } catch (e: any) {
      setSetupMsg(`❌ ${e.message}`);
    } finally {
      setSetupBusy(false);
    }
  };

  const handleMetaTest = async () => {
    setSetupBusy(true);
    setSetupMsg('');
    try {
      // Save current fields first
      await omniFetch('/api/admin/omnichannel/config', {
        method: 'PUT',
        body: JSON.stringify({ messenger: config.messenger, instagram: config.instagram }),
      });
      const d = await omniFetch('/api/admin/omnichannel/meta/test', {
        method: 'POST',
        body: JSON.stringify({
          pageAccessToken: config.messenger?.pageAccessToken || '',
          igAccessToken: config.instagram?.accessToken || '',
        }),
      });
      setConfig(d.config);
      const parts: string[] = [];
      if (d.report?.messenger?.ok) parts.push(`FB Page: ${d.report.messenger.pageName} ✓`);
      else if (d.report?.messenger?.error) parts.push(`FB Error: ${d.report.messenger.error}`);
      if (d.report?.instagram?.ok) parts.push(`IG: @${d.report.instagram.igUsername || d.report.instagram.igAccountId} ✓`);
      else if (d.report?.instagram?.error) parts.push(`IG Error: ${d.report.instagram.error}`);
      setSetupMsg(parts.join(' | ') || '✅ Meta Token ভেরিফাই সম্পন্ন!');
      loadConfig();
    } catch (e: any) {
      setSetupMsg(`❌ ${e.message}`);
    } finally {
      setSetupBusy(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!config) return;
    setSetupBusy(true);
    setSetupMsg('');
    try {
      const d = await omniFetch('/api/admin/omnichannel/config', {
        method: 'PUT',
        body: JSON.stringify(config),
      });
      setConfig(d.config);
      setSetupMsg('✅ সব সেটিংস সফলভাবে সেভ হয়েছে!');
      loadConfig();
    } catch (e: any) {
      setSetupMsg(`❌ ${e.message}`);
    } finally {
      setSetupBusy(false);
    }
  };

  const handleRunSimulation = async () => {
    setSimBusy(true);
    try {
      const d = await omniFetch('/api/admin/omnichannel/simulate', {
        method: 'POST',
        body: JSON.stringify({
          channel: simChannel,
          customerName: simName,
          text: simText,
        }),
      });
      setShowSimModal(false);
      await loadInbox(true);
      if (d.threadId) {
        setActiveId(d.threadId);
        await loadThread(d.threadId);
      }
      flash('ok', d.aiTriggered ? '✅ টেস্ট মেসেজ + Saika AI Auto-Reply সফল!' : '✅ টেস্ট মেসেজ ইনবক্সে এসেছে!');
    } catch (e: any) {
      flash('err', e.message || 'সিমুলেশন ব্যর্থ');
    } finally {
      setSimBusy(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return catalogProducts
      .filter((p) => !q || `${p.name || ''} ${p.slug || ''} ${p.sku || ''}`.toLowerCase().includes(q))
      .slice(0, 20);
  }, [catalogProducts, prodSearch]);

  const quickReplies = config?.quickReplies || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, color: '#f8fafc' }}>
      <style>{`
        .omni-grid {
          display: grid;
          grid-template-columns: 310px minmax(0, 1fr) 300px;
          gap: 14px;
          height: calc(100vh - 205px);
          min-height: 580px;
        }
        @media (max-width: 1240px) {
          .omni-grid { grid-template-columns: 270px minmax(0, 1fr) 265px; }
        }
        @media (max-width: 980px) {
          .omni-grid { grid-template-columns: 1fr; height: auto; }
        }
        .omni-thread-card {
          transition: background 0.16s ease, border-color 0.16s ease;
        }
        .omni-thread-card:hover {
          background: rgba(255,255,255,0.05) !important;
        }
      `}</style>

      {/* Toast Notification */}
      {toast && (
        <div style={{
          position: 'fixed',
          top: 20,
          right: 24,
          zIndex: 99999,
          padding: '10px 16px',
          borderRadius: 12,
          background: toast.type === 'ok' ? 'rgba(6, 78, 59, 0.96)' : 'rgba(127, 29, 29, 0.96)',
          border: toast.type === 'ok' ? '1px solid rgba(52, 211, 153, 0.5)' : '1px solid rgba(248, 113, 113, 0.5)',
          color: '#fff',
          fontSize: 12.5,
          fontWeight: 700,
          boxShadow: '0 14px 36px rgba(0,0,0,0.45)',
        }}>
          {toast.msg}
        </div>
      )}

      {/* Top Luxury Command Header */}
      <div style={{
        padding: '15px 18px',
        borderRadius: 16,
        background: 'linear-gradient(135deg, #0c0e17 0%, #151424 55%, #0d1018 100%)',
        border: '1px solid rgba(232, 197, 104, 0.28)',
        boxShadow: '0 14px 36px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,235,175,0.14)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            background: 'linear-gradient(135deg, rgba(232,197,104,0.22), rgba(16,185,129,0.12))',
            border: '1px solid rgba(232,197,104,0.42)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#f6dc93',
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <path d="M8 10h8M8 14h5" />
            </svg>
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#fff', letterSpacing: '0.01em' }}>
                Total Message Dashboard
              </h2>
              <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: 'rgba(232,197,104,0.15)', color: '#f6dc93', border: '1px solid rgba(232,197,104,0.36)' }}>
                OMNICHANNEL + SAIKA AI
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
              {(['whatsapp', 'messenger', 'instagram', 'telegram', 'web_chat'] as OmniChannel[]).map((ch) => {
                const h = channelHealth[ch];
                const ok = Boolean(h?.connected);
                return (
                  <span key={ch} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: ok ? '#cbd5e1' : '#64748b', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', padding: '2px 8px', borderRadius: 999 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: ok ? '#34d399' : '#475569', boxShadow: ok ? '0 0 6px #34d399' : 'none' }} />
                    <span>{CHANNEL_META[ch].label}</span>
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setShowSimModal(true)}
            style={{
              padding: '8px 13px',
              borderRadius: 10,
              border: '1px solid rgba(56,189,248,0.35)',
              background: 'rgba(14,165,233,0.12)',
              color: '#7dd3fc',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            🧪 লাইভ টেস্ট করুন
          </button>
          <button
            type="button"
            onClick={() => { setShowSetupModal(true); setSetupMsg(''); }}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              border: '1px solid rgba(232,197,104,0.45)',
              background: 'linear-gradient(135deg, rgba(232,197,104,0.22), rgba(212,175,55,0.08))',
              color: '#f6dc93',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ⚙️ চ্যানেল কানেক্ট ও AI সেটিংস
          </button>
        </div>
      </div>

      {/* Main 3-Column Unified Inbox */}
      <div className="omni-grid">
        {/* COLUMN 1: UNIFIED CONVERSATION LIST */}
        <div style={{
          borderRadius: 16,
          background: '#0d0f18',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}>
          <div style={{ padding: '12px 12px 10px', borderBottom: '1px solid rgba(255,255,255,0.07)', display: 'flex', flexDirection: 'column', gap: 9 }}>
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="নাম, মোবাইল বা মেসেজ খুঁজুন…"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '8px 11px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.1)',
                background: 'rgba(255,255,255,0.04)',
                color: '#fff',
                fontSize: 12,
                outline: 'none',
              }}
            />

            {/* Channel Filter Pills */}
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {[
                { id: 'all' as const, label: `সব (${counts.all || 0})` },
                { id: 'whatsapp' as const, label: `WA (${counts.whatsapp || 0})` },
                { id: 'messenger' as const, label: `FB (${counts.messenger || 0})` },
                { id: 'instagram' as const, label: `IG (${counts.instagram || 0})` },
                { id: 'telegram' as const, label: `TG (${counts.telegram || 0})` },
                { id: 'web_chat' as const, label: `Web (${counts.web_chat || 0})` },
              ].map((pill) => {
                const active = channelFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setChannelFilter(pill.id)}
                    style={{
                      padding: '4px 8px',
                      borderRadius: 999,
                      fontSize: 10.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: active ? '1px solid rgba(232,197,104,0.5)' : '1px solid rgba(255,255,255,0.08)',
                      background: active ? 'rgba(232,197,104,0.18)' : 'rgba(255,255,255,0.03)',
                      color: active ? '#f6dc93' : '#94a3b8',
                    }}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Status Filter Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {[
                { id: 'all' as const, label: 'সব' },
                { id: 'unread' as const, label: `নতুন${counts.unread ? ` (${counts.unread})` : ''}` },
                { id: 'ai' as const, label: '🤖 AI' },
                { id: 'staff' as const, label: '👤 Staff' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  style={{
                    padding: '4px 3px',
                    borderRadius: 7,
                    fontSize: 10.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: 'none',
                    background: statusFilter === st.id ? 'rgba(139,92,246,0.24)' : 'rgba(255,255,255,0.03)',
                    color: statusFilter === st.id ? '#ddd6fe' : '#94a3b8',
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Thread List */}
          <div style={{ flex: 1, overflowY: 'auto', padding: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {loadingInbox && threads.length === 0 ? (
              <div style={{ padding: 28, textAlign: 'center', fontSize: 12, color: '#64748b' }}>ইনবক্স লোড হচ্ছে…</div>
            ) : threads.length === 0 ? (
              <div style={{ padding: '28px 14px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
                <div style={{ fontSize: 12.5, color: '#94a3b8' }}>এই ফিল্টারে কোনো মেসেজ নেই</div>
                <button
                  type="button"
                  onClick={() => setShowSimModal(true)}
                  style={{ padding: '7px 12px', borderRadius: 9, border: '1px solid rgba(56,189,248,0.35)', background: 'rgba(14,165,233,0.12)', color: '#7dd3fc', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                >
                  🧪 একটা টেস্ট মেসেজ পাঠিয়ে দেখুন
                </button>
              </div>
            ) : (
              threads.map((t) => {
                const isActive = activeId === t.id;
                const meta = CHANNEL_META[t.channel];
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="omni-thread-card"
                    onClick={() => selectThread(t)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 11px',
                      borderRadius: 12,
                      border: isActive ? '1px solid rgba(232,197,104,0.45)' : '1px solid rgba(255,255,255,0.05)',
                      background: isActive ? 'linear-gradient(135deg, rgba(232,197,104,0.12), rgba(255,255,255,0.03))' : 'rgba(255,255,255,0.02)',
                      cursor: 'pointer',
                      display: 'flex',
                      gap: 10,
                      alignItems: 'flex-start',
                    }}
                  >
                    <div style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: meta.bg,
                      border: `1px solid ${meta.border}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      position: 'relative',
                    }}>
                      <ChannelIcon channel={t.channel} size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {t.customerName}
                        </span>
                        <span style={{ fontSize: 10, color: '#64748b', flexShrink: 0 }}>{fmtRelTime(t.lastMessageAt)}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
                        {t.lastDirection === 'out' ? '↩ ' : ''}{t.lastMessage || 'নতুন চ্যাট'}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 9.5, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: meta.bg, color: meta.color }}>
                          {meta.short}
                        </span>
                        <span style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: 999,
                          background: t.humanTakeover ? 'rgba(232,197,104,0.14)' : 'rgba(16,185,129,0.14)',
                          color: t.humanTakeover ? '#f6dc93' : '#6ee7b7',
                        }}>
                          {t.humanTakeover ? '👤 Staff' : '🤖 AI'}
                        </span>
                        {(t.orderCount || 0) > 0 && (
                          <span style={{ fontSize: 9.5, fontWeight: 700, padding: '1px 6px', borderRadius: 999, background: 'rgba(139,92,246,0.16)', color: '#c4b5fd' }}>
                            অর্ডার {t.orderCount}
                          </span>
                        )}
                        {t.unreadCount > 0 && (
                          <span style={{ marginLeft: 'auto', fontSize: 10, fontWeight: 800, padding: '1px 6px', borderRadius: 999, background: '#ef4444', color: '#fff' }}>
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* COLUMN 2: LIVE CHAT THREAD & COMPOSER */}
        <div style={{
          borderRadius: 16,
          background: '#0d0f18',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}>
          {!activeThread ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 30, textAlign: 'center' }}>
              <div style={{ width: 58, height: 58, borderRadius: 18, background: 'rgba(232,197,104,0.1)', border: '1px solid rgba(232,197,104,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26 }}>
                💬
              </div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>সব চ্যানেলের মেসেজ এক ড্যাশবোর্ডে</div>
              <div style={{ fontSize: 12.5, color: '#94a3b8', maxWidth: 360, lineHeight: 1.6 }}>
                বামপাশ থেকে যেকোনো Facebook, Instagram, Telegram, WhatsApp বা Web Chat সিলেক্ট করুন — অথবা উপরের <strong>🧪 লাইভ টেস্ট</strong> বাটনে ক্লিক করে Saika AI ও Staff Reply পরীক্ষা করুন।
              </div>
            </div>
          ) : (
            <>
              {/* Active Chat Header + 1-Click AI / Staff Takeover Toggle */}
              <div style={{
                padding: '12px 15px',
                borderBottom: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.02)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div style={{
                    width: 38,
                    height: 38,
                    borderRadius: '50%',
                    background: CHANNEL_META[activeThread.channel as OmniChannel]?.bg || 'rgba(255,255,255,0.08)',
                    border: `1px solid ${CHANNEL_META[activeThread.channel as OmniChannel]?.border || 'rgba(255,255,255,0.15)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    <ChannelIcon channel={activeThread.channel} size={18} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{activeThread.customerName}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: CHANNEL_META[activeThread.channel as OmniChannel]?.bg, color: CHANNEL_META[activeThread.channel as OmniChannel]?.color }}>
                        {CHANNEL_META[activeThread.channel as OmniChannel]?.label}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>
                      {activeThread.customerPhone || activeThread.customerHandle || activeThread.externalUserId}
                      {activeThread.assignedAgent ? ` · Assigned: ${activeThread.assignedAgent}` : ''}
                    </div>
                  </div>
                </div>

                {/* 1-Click AI Auto-Reply vs Staff Takeover Control */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  {activeThread.channel !== 'whatsapp' && (
                    activeThread.humanTakeover ? (
                      <button
                        type="button"
                        onClick={() => toggleAiMode(true)}
                        style={{
                          padding: '6px 11px',
                          borderRadius: 999,
                          border: '1px solid rgba(52,211,153,0.45)',
                          background: 'rgba(16,185,129,0.15)',
                          color: '#6ee7b7',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        🤖 Saika AI চালু করুন
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleAiMode(false)}
                        style={{
                          padding: '6px 11px',
                          borderRadius: 999,
                          border: '1px solid rgba(232,197,104,0.45)',
                          background: 'rgba(232,197,104,0.14)',
                          color: '#f6dc93',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        👤 Staff Takeover (AI পজ)
                      </button>
                    )
                  )}
                  {['messenger', 'instagram', 'telegram'].includes(activeThread.channel) && (
                    <button
                      type="button"
                      onClick={handleDeleteThread}
                      title="Delete Thread"
                      style={{ padding: '6px 9px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#fca5a5', fontSize: 11, cursor: 'pointer' }}
                    >
                      🗑️
                    </button>
                  )}
                </div>
              </div>

              {/* Messages Feed */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {messages.length === 0 ? (
                  <div style={{ textAlign: 'center', color: '#64748b', fontSize: 12, padding: 24 }}>এখনো কোনো মেসেজ নেই</div>
                ) : (
                  messages.map((m) => {
                    const isOut = m.direction === 'out';
                    const isAi = m.senderType === 'ai';
                    return (
                      <div key={m.id} style={{ alignSelf: isOut ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
                        <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3, textAlign: isOut ? 'right' : 'left', padding: '0 4px' }}>
                          {isOut ? (isAi ? '🤖 Saika AI (Auto)' : `👤 ${m.senderName || 'Staff'}`) : (m.senderName || activeThread.customerName)} · {new Date(m.at).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        <div style={{
                          padding: '10px 13px',
                          borderRadius: isOut ? '14px 4px 14px 14px' : '4px 14px 14px 14px',
                          background: !isOut
                            ? 'rgba(255,255,255,0.06)'
                            : isAi
                            ? 'linear-gradient(135deg, rgba(232,197,104,0.18), rgba(212,175,55,0.08))'
                            : 'linear-gradient(135deg, rgba(16,185,129,0.24), rgba(5,150,105,0.12))',
                          border: !isOut
                            ? '1px solid rgba(255,255,255,0.09)'
                            : isAi
                            ? '1px solid rgba(232,197,104,0.36)'
                            : '1px solid rgba(52,211,153,0.38)',
                          color: '#f8fafc',
                          fontSize: 12.5,
                          lineHeight: 1.55,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                        }}>
                          {m.imageUrl && (
                            <img src={m.imageUrl} alt="attachment" style={{ maxWidth: '100%', maxHeight: 220, borderRadius: 8, marginBottom: m.text ? 8 : 0, display: 'block' }} />
                          )}
                          {m.text}
                          {m.deliveryError && (
                            <div style={{ marginTop: 6, fontSize: 10.5, color: '#fca5a5', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 4 }}>
                              ⚠️ {m.deliveryError}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={msgEndRef} />
              </div>

              {/* Quick Reply Chips */}
              {quickReplies.length > 0 && (
                <div style={{ padding: '7px 12px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', gap: 6, overflowX: 'auto' }}>
                  {quickReplies.map((qr: any) => (
                    <button
                      key={qr.id}
                      type="button"
                      onClick={() => setDraft((prev) => (prev ? `${prev}\n${qr.text}` : qr.text))}
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        border: '1px solid rgba(255,255,255,0.1)',
                        background: 'rgba(255,255,255,0.04)',
                        color: '#cbd5e1',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      ⚡ {qr.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Composer */}
              <div style={{ padding: '10px 12px 12px', borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.22)', display: 'flex', flexDirection: 'column', gap: 7 }}>
                {showImgInput && (
                  <input
                    type="url"
                    value={draftImage}
                    onChange={(e) => setDraftImage(e.target.value)}
                    placeholder="ছবির URL দিন (https://...)"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, outline: 'none' }}
                  />
                )}
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => setShowImgInput((v) => !v)}
                    title="Attach Image URL"
                    style={{ width: 38, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: showImgInput ? 'rgba(232,197,104,0.18)' : 'rgba(255,255,255,0.05)', color: '#cbd5e1', cursor: 'pointer', flexShrink: 0 }}
                  >
                    🖼️
                  </button>
                  <textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder="স্টাফ হিসেবে মেসেজ লিখুন… (Enter = পাঠান · রিপ্লাই দিলেই এই চ্যাটে AI অটো পজ হবে)"
                    style={{
                      flex: 1,
                      padding: '8px 11px',
                      borderRadius: 10,
                      border: '1px solid rgba(255,255,255,0.12)',
                      background: 'rgba(255,255,255,0.05)',
                      color: '#fff',
                      fontSize: 12.5,
                      resize: 'none',
                      outline: 'none',
                      lineHeight: 1.4,
                    }}
                  />
                  <button
                    type="button"
                    disabled={sending || (!draft.trim() && !draftImage.trim())}
                    onClick={() => handleSend()}
                    style={{
                      height: 40,
                      padding: '0 16px',
                      borderRadius: 10,
                      border: 'none',
                      background: 'linear-gradient(135deg, #f6dc93, #d4af37)',
                      color: '#090b12',
                      fontWeight: 800,
                      fontSize: 12.5,
                      cursor: 'pointer',
                      flexShrink: 0,
                      opacity: sending ? 0.6 : 1,
                    }}
                  >
                    {sending ? '…' : 'পাঠান'}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* COLUMN 3: SMART CUSTOMER INTEL, PRODUCT PUSH & 1-CLICK ORDER */}
        <div style={{
          borderRadius: 16,
          background: '#0d0f18',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}>
          {/* Right Sidebar Tabs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, padding: 8, borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
            {[
              { id: 'intel' as const, label: '👤 কাস্টমার' },
              { id: 'products' as const, label: '🛍️ পণ্য' },
              { id: 'order' as const, label: '⚡ অর্ডার' },
            ].map((tb) => (
              <button
                key={tb.id}
                type="button"
                onClick={() => setRightTab(tb.id)}
                style={{
                  padding: '7px 4px',
                  borderRadius: 9,
                  border: rightTab === tb.id ? '1px solid rgba(232,197,104,0.42)' : '1px solid transparent',
                  background: rightTab === tb.id ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.03)',
                  color: rightTab === tb.id ? '#f6dc93' : '#94a3b8',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {tb.label}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {!activeThread ? (
              <div style={{ textAlign: 'center', color: '#64748b', fontSize: 12, paddingTop: 28 }}>
                কাস্টমার সিলেক্ট করলে তার অর্ডার, প্রোডাক্ট পুশ ও ১-ক্লিক অর্ডার এখানে আসবে
              </div>
            ) : rightTab === 'intel' ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  <div style={{ padding: 9, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>{orderStats.orderCount}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>মোট অর্ডার</div>
                  </div>
                  <div style={{ padding: 9, borderRadius: 10, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(52,211,153,0.22)', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#6ee7b7' }}>{orderStats.deliveredCount}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>ডেলিভারড</div>
                  </div>
                  <div style={{ padding: 9, borderRadius: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(248,113,113,0.22)', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#fca5a5' }}>{orderStats.cancelCount}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>ক্যানসেল</div>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>মোবাইল নম্বর (অর্ডার হিস্ট্রি লিংক করতে)</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>স্টাফ ইন্টারনাল নোট</label>
                  <textarea
                    rows={3}
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="কাস্টমারের পছন্দ বা ফলো-আপ নোট…"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, resize: 'none' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={saveCustomerMeta}
                  style={{ padding: '8px 12px', borderRadius: 9, border: '1px solid rgba(232,197,104,0.4)', background: 'rgba(232,197,104,0.14)', color: '#f6dc93', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                >
                  💾 তথ্য সেভ করুন
                </button>

                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 6 }}>আগের অর্ডারসমূহ</div>
                  {custOrders.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>এই নম্বরে আগের কোনো অর্ডার পাওয়া যায়নি</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {custOrders.map((o) => (
                        <div key={o.id} style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 11 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                            <span style={{ color: '#f6dc93' }}>#{String(o.id).replace('DOT-', '')}</span>
                            <span style={{ color: '#6ee7b7' }}>৳{o.total}</span>
                          </div>
                          <div style={{ color: '#cbd5e1', marginTop: 2 }}>{o.items}</div>
                          <div style={{ color: '#94a3b8', fontSize: 10, marginTop: 2 }}>{o.status} · {fmtRelTime(o.createdAt)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : rightTab === 'products' ? (
              <>
                <input
                  type="text"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="প্রোডাক্ট খুঁজুন…"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {filteredProducts.map((p) => (
                    <div key={p.id} style={{ padding: 8, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      {p.image && <img src={p.image} alt={p.name} style={{ width: 38, height: 38, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }} />}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                        <div style={{ fontSize: 11, fontWeight: 800, color: '#f6dc93' }}>৳{p.price}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSend('', p.id)}
                        style={{ padding: '5px 9px', borderRadius: 7, border: 'none', background: '#d4af37', color: '#090b12', fontSize: 10.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}
                      >
                        পাঠান
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              /* 1-CLICK ORDER CREATOR */
              <>
                <input type="text" value={ordName} onChange={(e) => setOrdName(e.target.value)} placeholder="কাস্টমারের নাম" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }} />
                <input type="tel" value={ordPhone} onChange={(e) => setOrdPhone(e.target.value)} placeholder="মোবাইল নম্বর (01XXXXXXXXX)" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }} />
                <textarea rows={2} value={ordAddr} onChange={(e) => setOrdAddr(e.target.value)} placeholder="সম্পূর্ণ ঠিকানা (থানা, জেলাসহ)" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, resize: 'none' }} />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <button type="button" onClick={() => setOrdArea('inside')} style={{ padding: '7px 6px', borderRadius: 8, border: ordArea === 'inside' ? '1px solid #34d399' : '1px solid rgba(255,255,255,0.1)', background: ordArea === 'inside' ? 'rgba(16,185,129,0.18)' : 'transparent', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                    ঢাকার ভেতরে (৳৮০)
                  </button>
                  <button type="button" onClick={() => setOrdArea('outside')} style={{ padding: '7px 6px', borderRadius: 8, border: ordArea === 'outside' ? '1px solid #34d399' : '1px solid rgba(255,255,255,0.1)', background: ordArea === 'outside' ? 'rgba(16,185,129,0.18)' : 'transparent', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                    ঢাকার বাইরে (৳১৩০)
                  </button>
                </div>

                <input type="text" value={prodSearch} onChange={(e) => setProdSearch(e.target.value)} placeholder="+ প্রোডাক্ট সার্চ করে যোগ করুন…" style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11.5 }} />
                {prodSearch.trim() && (
                  <div style={{ maxHeight: 130, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {filteredProducts.slice(0, 6).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setOrdItems((prev) => {
                            const ex = prev.find((x) => x.id === p.id);
                            if (ex) return prev.map((x) => (x.id === p.id ? { ...x, qty: x.qty + 1 } : x));
                            return [...prev, { id: p.id, name: p.name, price: Number(p.price) || 0, qty: 1, image: p.image || '' }];
                          });
                          setProdSearch('');
                        }}
                        style={{ textAlign: 'left', padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11, cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                        <strong style={{ color: '#f6dc93', marginLeft: 6 }}>+ ৳{p.price}</strong>
                      </button>
                    ))}
                  </div>
                )}

                {ordItems.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: 8, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(232,197,104,0.25)' }}>
                    {ordItems.map((it) => (
                      <div key={it.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, gap: 6 }}>
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.name} ×{it.qty}</span>
                        <span style={{ color: '#f6dc93', fontWeight: 700 }}>৳{it.price * it.qty}</span>
                        <button type="button" onClick={() => setOrdItems((prev) => prev.filter((x) => x.id !== it.id))} style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontWeight: 800 }}>✕</button>
                      </div>
                    ))}
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 5, display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 800, color: '#6ee7b7' }}>
                      <span>মোট (ডেলিভারিসহ)</span>
                      <span>৳{ordItems.reduce((s, x) => s + x.price * x.qty, 0) + (ordArea === 'inside' ? 80 : 130)}</span>
                    </div>
                  </div>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11, color: '#cbd5e1', cursor: 'pointer' }}>
                  <input type="checkbox" checked={ordSendReceipt} onChange={(e) => setOrdSendReceipt(e.target.checked)} />
                  <span>অর্ডার কনফার্মেশন মেসেজ চ্যাটে পাঠান</span>
                </label>

                <button
                  type="button"
                  disabled={ordBusy}
                  onClick={handleQuickOrder}
                  style={{ width: '100%', padding: '10px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}
                >
                  {ordBusy ? 'অর্ডার তৈরি হচ্ছে…' : '⚡ ১-ক্লিকে অর্ডার কনফার্ম করুন'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* CHANNEL SETUP & AI SETTINGS MODAL */}
      {showSetupModal && config && (
        <div
          onClick={() => setShowSetupModal(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(6px)', zIndex: 99990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 640, maxHeight: '90vh', overflowY: 'auto', borderRadius: 18, background: '#10121d', border: '1px solid rgba(232,197,104,0.34)', padding: 22, boxShadow: '0 24px 64px rgba(0,0,0,0.65)' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: '#fff' }}>⚙️ Omnichannel কানেকশন ও Saika AI সেটিংস</h3>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>অফিশিয়াল Webhook API — একবার কানেক্ট করলে কখনোই অটো ডিসকানেক্ট হবে না</div>
              </div>
              <button type="button" onClick={() => setShowSetupModal(false)} style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, marginBottom: 16 }}>
              {[
                { id: 'telegram' as const, label: '✈️ Telegram (২ মিনিট)' },
                { id: 'meta' as const, label: '📘 Facebook & IG' },
                { id: 'ai' as const, label: '🤖 Saika AI ও স্টাফ' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => { setSetupTab(t.id); setSetupMsg(''); }}
                  style={{
                    padding: '9px 8px',
                    borderRadius: 10,
                    border: setupTab === t.id ? '1px solid rgba(232,197,104,0.5)' : '1px solid rgba(255,255,255,0.08)',
                    background: setupTab === t.id ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.03)',
                    color: setupTab === t.id ? '#f6dc93' : '#94a3b8',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {setupTab === 'telegram' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 10, background: 'rgba(56,189,248,0.08)', border: '1px solid rgba(56,189,248,0.25)', fontSize: 12, color: '#bae6fd', lineHeight: 1.5 }}>
                  Telegram-এ <strong>@BotFather</strong>-এ গিয়ে <code>/newbot</code> দিয়ে পাওয়া <strong>Bot Token</strong> নিচে বসিয়ে ক্লিক করলেই অটো Webhook কানেক্ট হয়ে যাবে।
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Telegram Bot Token</label>
                  <input
                    type="password"
                    value={config.telegram.botToken || ''}
                    onChange={(e) => setConfig({ ...config, telegram: { ...config.telegram, botToken: e.target.value } })}
                    placeholder="1234567890:AAFxxxxxxxxxxxxxxxxxxxxxxxx"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#e2e8f0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={config.telegram.aiAutoReply !== false} onChange={(e) => setConfig({ ...config, telegram: { ...config.telegram, aiAutoReply: e.target.checked } })} />
                  <span>Telegram-এ Saika AI Auto-Reply চালু রাখুন</span>
                </label>
                <button type="button" disabled={setupBusy} onClick={handleTelegramConnect} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #0ea5e9, #0284c7)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  {setupBusy ? 'কানেক্ট হচ্ছে…' : '✈️ Connect & Auto-Set Telegram Webhook'}
                </button>
              </div>
            )}

            {setupTab === 'meta' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                {webhooks && (
                  <div style={{ padding: 12, borderRadius: 11, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 11.5 }}>
                    <div>
                      <span style={{ color: '#94a3b8' }}>Meta Callback URL (Webhook): </span>
                      <code style={{ color: '#6ee7b7' }}>{webhooks.metaUrl}</code>
                    </div>
                    <div>
                      <span style={{ color: '#94a3b8' }}>Verify Token: </span>
                      <code style={{ color: '#f6dc93' }}>{webhooks.verifyToken}</code>
                    </div>
                  </div>
                )}
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Facebook Page Permanent Access Token (System User)</label>
                  <input
                    type="password"
                    value={config.messenger.pageAccessToken || ''}
                    onChange={(e) => setConfig({ ...config, messenger: { ...config.messenger, pageAccessToken: e.target.value } })}
                    placeholder="EAAG..."
                    style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Meta App Secret (Optional HMAC)</label>
                    <input
                      type="password"
                      value={config.messenger.appSecret || ''}
                      onChange={(e) => setConfig({ ...config, messenger: { ...config.messenger, appSecret: e.target.value } })}
                      placeholder="App Secret"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Instagram Token (আলাদা হলে দিন)</label>
                    <input
                      type="password"
                      value={config.instagram.accessToken || ''}
                      onChange={(e) => setConfig({ ...config, instagram: { ...config.instagram, accessToken: e.target.value } })}
                      placeholder="ফাঁকা রাখলে FB Page Token ব্যবহার হবে"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={config.messenger.aiAutoReply !== false} onChange={(e) => setConfig({ ...config, messenger: { ...config.messenger, aiAutoReply: e.target.checked } })} />
                    <span>FB Messenger AI Auto-Reply</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={config.instagram.aiAutoReply !== false} onChange={(e) => setConfig({ ...config, instagram: { ...config.instagram, aiAutoReply: e.target.checked } })} />
                    <span>Instagram DM AI Auto-Reply</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={Boolean(config.messenger.commentAutoDm)} onChange={(e) => setConfig({ ...config, messenger: { ...config.messenger, commentAutoDm: e.target.checked } })} />
                    <span>FB Comment Auto-Reply</span>
                  </label>
                </div>
                <button type="button" disabled={setupBusy} onClick={handleMetaTest} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #3b82f6, #2563eb)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  {setupBusy ? 'চেক হচ্ছে…' : '📘 সেভ ও Meta Token Health Check করুন'}
                </button>
              </div>
            )}

            {setupTab === 'ai' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#e2e8f0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={config.autoPauseAiOnStaffReply !== false} onChange={(e) => setConfig({ ...config, autoPauseAiOnStaffReply: e.target.checked })} />
                  <span>স্টাফ নিজে রিপ্লাই দিলেই ওই চ্যাটে Saika AI অটো পজ হয়ে যাবে (Recommended)</span>
                </label>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>অতিরিক্ত Saika AI নির্দেশনা (সকল মেসেজ চ্যানেলের জন্য)</label>
                  <textarea
                    rows={4}
                    value={config.aiSystemPromptExtra || ''}
                    onChange={(e) => setConfig({ ...config, aiSystemPromptExtra: e.target.value })}
                    placeholder="যেমন: কোনো কাস্টমার ডিসকাউন্ট চাইলে WELCOME5 কুপন কোড শেয়ার করবে…"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                  />
                </div>
                <button type="button" disabled={setupBusy} onClick={handleSaveConfig} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #f6dc93, #d4af37)', color: '#090b12', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  {setupBusy ? 'সেভ হচ্ছে…' : '💾 AI ও স্টাফ সেটিংস সেভ করুন'}
                </button>
              </div>
            )}

            {setupMsg && (
              <div style={{ marginTop: 12, padding: '9px 12px', borderRadius: 9, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12, color: '#e2e8f0' }}>
                {setupMsg}
              </div>
            )}
          </div>
        </div>
      )}

      {/* BUILT-IN SANDBOX SIMULATOR MODAL */}
      {showSimModal && (
        <div
          onClick={() => setShowSimModal(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(6px)', zIndex: 99990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: 460, borderRadius: 18, background: '#10121d', border: '1px solid rgba(56,189,248,0.35)', padding: 20 }}>
            <h3 style={{ margin: '0 0 6px', fontSize: 15.5, fontWeight: 800, color: '#fff' }}>🧪 লাইভ চ্যানেল সিমুলেটর (FB / IG / Telegram)</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: '#94a3b8' }}>কোনো Token ছাড়াই এখনই ইনকামিং মেসেজ, Saika AI Auto-Reply এবং Staff Takeover টেস্ট করে দেখুন!</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {(['messenger', 'instagram', 'telegram'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setSimChannel(ch)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 9,
                      border: simChannel === ch ? `1px solid ${CHANNEL_META[ch].color}` : '1px solid rgba(255,255,255,0.1)',
                      background: simChannel === ch ? CHANNEL_META[ch].bg : 'rgba(255,255,255,0.03)',
                      color: simChannel === ch ? CHANNEL_META[ch].color : '#94a3b8',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {CHANNEL_META[ch].label}
                  </button>
                ))}
              </div>
              <input type="text" value={simName} onChange={(e) => setSimName(e.target.value)} placeholder="কাস্টমারের নাম" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
              <textarea rows={3} value={simText} onChange={(e) => setSimText(e.target.value)} placeholder="কাস্টমারের মেসেজ লিখুন…" style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5, resize: 'none' }} />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setShowSimModal(false)} style={{ padding: '8px 14px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: '#cbd5e1', fontSize: 12, cursor: 'pointer' }}>বাতিল</button>
                <button type="button" disabled={simBusy} onClick={handleRunSimulation} style={{ padding: '8px 16px', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg, #0ea5e9, #2563eb)', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                  {simBusy ? 'পাঠানো হচ্ছে…' : '🚀 টেস্ট মেসেজ পাঠান'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
