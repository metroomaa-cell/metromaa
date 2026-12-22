import { qualityRequest } from './SaikaQualityCenter';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { WhatsAppIcon } from './icons';
import { useStoreLanguage } from './language';
import { CommentAutomationPanel } from './CommentAutomationPanel';
import { OmnichannelMarketingModal } from './OmnichannelMarketingModal';

type OmniChannel = 'whatsapp' | 'messenger' | 'instagram' | 'telegram' | 'tiktok' | 'imo' | 'web_chat';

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
  answerSources?: { name: string; price: number; capturedAt: string }[];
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

const CHANNEL_META: Record<OmniChannel, { label: string; color: string; bg: string; border: string }> = {
  whatsapp: { label: 'WhatsApp', color: '#25D366', bg: 'rgba(37, 211, 102, 0.14)', border: 'rgba(37, 211, 102, 0.36)' },
  messenger: { label: 'Messenger', color: '#3b82f6', bg: 'rgba(59, 130, 246, 0.15)', border: 'rgba(96, 165, 250, 0.38)' },
  instagram: { label: 'Instagram', color: '#f472b6', bg: 'rgba(236, 72, 153, 0.15)', border: 'rgba(244, 114, 182, 0.38)' },
  telegram: { label: 'Telegram', color: '#29A8EB', bg: 'rgba(41, 168, 235, 0.15)', border: 'rgba(56, 189, 248, 0.38)' },
  tiktok: { label: 'TikTok', color: '#2dd4bf', bg: 'rgba(0, 242, 234, 0.14)', border: 'rgba(45, 212, 191, 0.42)' },
  imo: { label: 'imo', color: '#38bdf8', bg: 'rgba(14, 165, 233, 0.16)', border: 'rgba(56, 189, 248, 0.45)' },
  web_chat: { label: 'Web Chat', color: '#f6dc93', bg: 'rgba(212, 175, 55, 0.14)', border: 'rgba(232, 197, 104, 0.38)' },
};

/** Official Full-Color Brand Logos for Every Channel */
function ChannelLogo({ channel, size = 16 }: { channel: OmniChannel; size?: number }) {
  if (channel === 'whatsapp') {
    return <WhatsAppIcon size={size} variant="official" />;
  }
  if (channel === 'messenger') {
    const gid = `fbMsgGrad_${size}`;
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, display: 'block' }}>
        <defs>
          <linearGradient id={gid} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0084FF" />
            <stop offset="55%" stopColor="#A033FF" />
            <stop offset="100%" stopColor="#FF5280" />
          </linearGradient>
        </defs>
        <path
          d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.61.94 1.13.71l1.98-.87c.17-.08.36-.1.55-.06.91.25 1.87.38 2.88.38 5.64 0 10-4.13 10-9.7C22 6.13 17.64 2 12 2z"
          fill={`url(#${gid})`}
        />
        <path
          d="M6.08 14.56l2.94-4.66c.47-.74 1.47-.92 2.17-.4l2.33 1.75c.21.16.51.16.72 0l3.15-2.39c.42-.32.97.18.69.63l-2.94 4.66c-.47.74-1.47.92-2.17.4l-2.33-1.75a.6.6 0 0 0-.72 0l-3.15 2.39c-.42.32-.97-.18-.69-.63z"
          fill="#ffffff"
        />
      </svg>
    );
  }
  if (channel === 'instagram') {
    const gid = `igBrandGrad_${size}`;
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, display: 'block' }}>
        <defs>
          <radialGradient id={gid} cx="30%" cy="107%" r="150%">
            <stop offset="0%" stopColor="#fdf497" />
            <stop offset="5%" stopColor="#fdf497" />
            <stop offset="45%" stopColor="#fd5949" />
            <stop offset="60%" stopColor="#d6249f" />
            <stop offset="90%" stopColor="#285AEB" />
          </radialGradient>
        </defs>
        <rect x="2" y="2" width="20" height="20" rx="6" fill={`url(#${gid})`} />
        <rect x="5.6" y="5.6" width="12.8" height="12.8" rx="3.8" stroke="#ffffff" strokeWidth="1.65" />
        <circle cx="12" cy="12" r="3.1" stroke="#ffffff" strokeWidth="1.65" />
        <circle cx="16.1" cy="7.9" r="0.95" fill="#ffffff" />
      </svg>
    );
  }
  if (channel === 'telegram') {
    const gid = `tgBrandGrad_${size}`;
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, display: 'block' }}>
        <defs>
          <linearGradient id={gid} x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#37AEE2" />
            <stop offset="100%" stopColor="#1E96C8" />
          </linearGradient>
        </defs>
        <circle cx="12" cy="12" r="10.5" fill={`url(#${gid})`} />
        <path
          d="M17.3 7.65l-1.92 9.05c-.14.64-.52.8-1.06.5l-2.93-2.16-1.41 1.36c-.16.16-.29.29-.6.29l.21-2.98 5.42-4.9c.24-.21-.05-.33-.37-.12l-6.7 4.22-2.89-.9c-.63-.2-.64-.63.13-.93l11.29-4.35c.52-.19.98.13.83.92z"
          fill="#ffffff"
        />
      </svg>
    );
  }
  if (channel === 'imo') {
    return (
      <span style={{ display: 'inline-grid', placeItems: 'center', width: size, height: size, borderRadius: '50%', background: '#0ea5e9', color: '#fff', fontSize: Math.max(7, Math.round(size * 0.44)), fontWeight: 900, lineHeight: 1, flexShrink: 0 }}>
        imo
      </span>
    );
  }
  if (channel === 'tiktok') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, display: 'block' }}>
        <rect x="2" y="2" width="20" height="20" rx="6" fill="#09090b" stroke="rgba(45,212,191,0.45)" strokeWidth="1.2" />
        <path d="M15.8 6.5c.6 1.2 1.6 2 2.9 2.2v2.3c-1.1 0-2.1-.3-2.9-.9v4.6a4.4 4.4 0 1 1-3.8-4.35v2.4a2.05 2.05 0 1 0 1.45 1.96V5.5h2.35v1z" fill="#25F4EE" transform="translate(-0.5,-0.3)" />
        <path d="M15.8 6.5c.6 1.2 1.6 2 2.9 2.2v2.3c-1.1 0-2.1-.3-2.9-.9v4.6a4.4 4.4 0 1 1-3.8-4.35v2.4a2.05 2.05 0 1 0 1.45 1.96V5.5h2.35v1z" fill="#FE2C55" transform="translate(0.5,0.3)" />
        <path d="M15.8 6.5c.6 1.2 1.6 2 2.9 2.2v2.3c-1.1 0-2.1-.3-2.9-.9v4.6a4.4 4.4 0 1 1-3.8-4.35v2.4a2.05 2.05 0 1 0 1.45 1.96V5.5h2.35v1z" fill="#ffffff" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, display: 'block' }}>
      <defs>
        <linearGradient id={`webChatGold_${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f8e3a3" />
          <stop offset="100%" stopColor="#c99b2e" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.2" fill={`url(#webChatGold_${size})`} />
      <path d="M12 6.4c-3.15 0-5.7 2.24-5.7 5 0 1.46.72 2.77 1.86 3.68l-.52 2.15 2.26-.96c.66.2 1.37.31 2.1.31 3.15 0 5.7-2.24 5.7-5s-2.55-5.18-5.7-5.18z" fill="#0b0d16" />
    </svg>
  );
}

function fmtRelTime(iso: string, isEn: boolean) {
  if (!iso) return '';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return isEn ? 'Just now' : 'এখনই';
  if (diff < 3600) return isEn ? `${Math.floor(diff / 60)}m` : `${Math.floor(diff / 60)}মি`;
  if (diff < 86400) return isEn ? `${Math.floor(diff / 3600)}h` : `${Math.floor(diff / 3600)}ঘ`;
  return new Date(iso).toLocaleDateString(isEn ? 'en-US' : 'bn-BD', { day: 'numeric', month: 'short' });
}

export function OmnichannelInboxAdmin() {
  const lang = useStoreLanguage();
  const isEn = lang === 'en';
  const L = useCallback((en: string, bn: string) => (isEn ? en : bn), [isEn]);

  const [threads, setThreads] = useState<OmniThreadSummary[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({ all: 0, whatsapp: 0, messenger: 0, instagram: 0, telegram: 0, tiktok: 0, imo: 0, web_chat: 0, unread: 0 });
  const [channelFilter, setChannelFilter] = useState<'all' | OmniChannel>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'ai' | 'staff'>('all');
  const [searchQ, setSearchQ] = useState('');
  const [loadingInbox, setLoadingInbox] = useState(true);

  const [activeId, setActiveId] = useState('');
  const activeIdRef = useRef('');
  const sendingRef = useRef(false);
  const lastScrolledMsgKeyRef = useRef('');
  const [activeThread, setActiveThread] = useState<any>(null);
  const [messages, setMessages] = useState<OmniMsg[]>([]);
  const [custOrders, setCustOrders] = useState<any[]>([]);
  const [orderStats, setOrderStats] = useState({ orderCount: 0, deliveredCount: 0, cancelCount: 0 });
  const [identityIntel, setIdentityIntel] = useState<any>(null);
  const [flagBusy, setFlagBusy] = useState(false);
  const [notifyBusyKey, setNotifyBusyKey] = useState('');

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
  const [storeDelFees, setStoreDelFees] = useState<{ inside: number; outside: number }>({ inside: 80, outside: 130 });

  // Config & Modals
  const [config, setConfig] = useState<any>(null);
  const [webhooks, setWebhooks] = useState<{ metaUrl: string; telegramUrl: string; tiktokUrl?: string; verifyToken: string } | null>(null);
  const [channelHealth, setChannelHealth] = useState<any>({});
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [showMarketingModal, setShowMarketingModal] = useState(false);
  const [optInBusy, setOptInBusy] = useState(false);
  const [syncHistoryBusy, setSyncHistoryBusy] = useState(false);
  const [setupTab, setSetupTab] = useState<'telegram' | 'meta' | 'tiktok' | 'imo' | 'ai' | 'comments'>('telegram');
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupMsg, setSetupMsg] = useState('');
  const [showSimModal, setShowSimModal] = useState(false);
  const [simChannel, setSimChannel] = useState<'messenger' | 'instagram' | 'telegram' | 'tiktok'>('messenger');
  const [simName, setSimName] = useState('');
  const [simText, setSimText] = useState('');
  const [simBusy, setSimBusy] = useState(false);

  const msgEndRef = useRef<HTMLDivElement | null>(null);
  const threadsRef = useRef<OmniThreadSummary[]>([]);
  useEffect(() => {
    threadsRef.current = threads;
  }, [threads]);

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
    } catch (e: any) {
      if (!silent) flash('err', e?.message || L('Could not load inbox messages', 'ইনবক্স মেসেজ লোড করা যায়নি'));
    } finally {
      if (!silent) setLoadingInbox(false);
    }
  }, [channelFilter, statusFilter, searchQ, flash, L]);

  const loadThread = useCallback(async (id: string, remoteJid?: string, syncFormInputs = false) => {
    if (!id) return;
    try {
      const qs = remoteJid ? `?remoteJid=${encodeURIComponent(remoteJid)}` : '';
      const d = await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(id)}${qs}`);
      // Prevent stale poll response from overwriting a newly selected thread or in-flight send!
      if (activeIdRef.current !== id) return;
      if (sendingRef.current && !syncFormInputs) return;
      setActiveThread(d.thread);
      const nextMsgs = Array.isArray(d.messages) ? d.messages : [];
      setMessages((prev) => {
        if (!syncFormInputs && prev.length === nextMsgs.length && prev[prev.length - 1]?.id === nextMsgs[nextMsgs.length - 1]?.id) {
          return prev;
        }
        return nextMsgs;
      });
      setCustOrders(Array.isArray(d.orders) ? d.orders : []);
      setOrderStats({ orderCount: d.orderCount || 0, deliveredCount: d.deliveredCount || 0, cancelCount: d.cancelCount || 0 });
      setIdentityIntel(d.identityIntel || null);
      if (syncFormInputs) {
        const savedPh = d.thread?.customerPhone || d.identityIntel?.savedPhone || '';
        const savedNm = d.thread?.customerName || d.identityIntel?.savedName || '';
        const savedAd = d.identityIntel?.savedAddress || '';
        setEditPhone(savedPh);
        setEditNote(d.thread?.staffNote || '');
        setOrdName(savedNm);
        setOrdPhone(savedPh);
        setOrdAddr(savedAd);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    loadConfig();
    fetch('/api/products')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setCatalogProducts(Array.isArray(list) ? list : (Array.isArray(list?.products) ? list.products : [])))
      .catch(() => {});
    fetch('/api/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((st) => {
        if (st && typeof st === 'object') {
          setStoreDelFees({
            inside: Number(st.deliveryInside ?? st.deliveryInsideDhaka ?? 80),
            outside: Number(st.deliveryOutside ?? st.deliveryOutsideDhaka ?? 130),
          });
        }
      })
      .catch(() => {});
  }, [loadConfig]);

  useEffect(() => {
    loadInbox(false);
  }, [loadInbox]);

  useEffect(() => {
    const t = setInterval(() => {
      loadInbox(true);
      if (activeId) {
        const cur = threadsRef.current.find((x) => x.id === activeId);
        loadThread(activeId, cur?.remoteJid, false);
      }
    }, 5500);
    return () => clearInterval(t);
  }, [loadInbox, loadThread, activeId]);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    if (messages.length > 0) {
      const lastId = messages[messages.length - 1]?.id || '';
      const nextKey = `${activeId}:${messages.length}:${lastId}`;
      if (nextKey !== lastScrolledMsgKeyRef.current) {
        lastScrolledMsgKeyRef.current = nextKey;
        msgEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }
    }
  }, [messages, activeId]);

  const selectThread = (t: OmniThreadSummary) => {
    activeIdRef.current = t.id;
    setActiveId(t.id);
    setOrdItems([]);
    setOrdAddr('');
    loadThread(t.id, t.remoteJid, true);
  };

  const handleSend = async (overrideText?: string, productId?: string) => {
    if (!activeId || sendingRef.current) return;
    const textToSend = overrideText !== undefined ? overrideText : draft.trim();
    const imgToSend = productId ? '' : draftImage.trim();
    if (!textToSend && !imgToSend && !productId) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const curSummary = threadsRef.current.find((x) => x.id === activeId);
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
        setMessages((prev) => (prev.some((x) => x.id === res.message.id) ? prev : [...prev, res.message]));
      }
      if (res.humanTakeover && activeThread) {
        setActiveThread((prev: any) => (prev ? { ...prev, humanTakeover: true } : prev));
      }
      if (res.hiddenCommand && res.order) {
        flash(
          'ok',
          L(
            `⚡ Order #${res.order.id} auto-created (৳${res.order.total})${res.giftNote ? ' · 🎁 Gift Note saved!' : ''}`,
            `⚡ অর্ডার #${res.order.id} অটো তৈরি হয়েছে (৳${res.order.total})${res.giftNote ? ' · 🎁 গিফট নোট সেভ হয়েছে!' : ''}`
          )
        );
        loadThread(activeId, curSummary?.remoteJid || '', true);
      } else if (res.deliveryError) {
        flash('err', L(`Saved locally, channel delivery failed: ${res.deliveryError}`, `সেভ হয়েছে কিন্তু চ্যানেলে যায়নি: ${res.deliveryError}`));
      } else {
        flash('ok', productId ? L('Product card sent', 'প্রোডাক্ট কার্ড পাঠানো হয়েছে') : L('Message sent', 'মেসেজ পাঠানো হয়েছে'));
      }
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || L('Failed to send message', 'মেসেজ পাঠানো যায়নি'));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const toggleAiMode = async (enableAi: boolean) => {
    if (!activeId) return;
    try {
      const curSummary = threadsRef.current.find((x) => x.id === activeId);
      await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(activeId)}/update`, {
        method: 'POST',
        body: JSON.stringify({ aiEnabled: enableAi, humanTakeover: !enableAi, remoteJid: curSummary?.remoteJid || activeThread?.remoteJid || '' }),
      });
      setActiveThread((prev: any) => (prev ? { ...prev, aiEnabled: enableAi, humanTakeover: !enableAi } : prev));
      flash('ok', enableAi ? L('Saika AI Auto-Reply resumed', 'Saika AI Auto-Reply চালু করা হয়েছে') : L('Staff Takeover active — AI paused', 'Staff Takeover চালু — AI পজড'));
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || L('Update failed', 'আপডেট করা যায়নি'));
    }
  };

  const saveCustomerMeta = async () => {
    if (!activeId) return;
    try {
      await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(activeId)}/update`, {
        method: 'POST',
        body: JSON.stringify({ customerPhone: editPhone.trim(), staffNote: editNote.trim() }),
      });
      flash('ok', L('Customer details & note saved', 'কাস্টমার তথ্য ও নোট সংরক্ষিত হয়েছে'));
      loadThread(activeId);
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || L('Save failed', 'সেভ করা যায়নি'));
    }
  };

  const handleDeleteThread = async () => {
    if (!activeId || !confirm(L('Delete this conversation thread?', 'এই চ্যাট থ্রেডটি মুছে ফেলবেন?'))) return;
    try {
      await omniFetch(`/api/admin/omnichannel/thread/${encodeURIComponent(activeId)}`, { method: 'DELETE' });
      setActiveId('');
      setActiveThread(null);
      setMessages([]);
      setIdentityIntel(null);
      flash('ok', L('Thread deleted', 'থ্রেড মুছে ফেলা হয়েছে'));
      loadInbox(true);
    } catch (e: any) {
      flash('err', e.message || L('Delete failed', 'মুছা যায়নি'));
    }
  };

  const handleIdentityFlag = async (patch: { blacklisted?: boolean; trustedOverride?: boolean }) => {
    if (!activeThread || flagBusy) return;
    setFlagBusy(true);
    try {
      const extId = activeThread.externalUserId || activeThread.remoteJid || activeThread.id;
      const d = await omniFetch('/api/admin/omnichannel/identity/flag', {
        method: 'POST',
        body: JSON.stringify({
          channel: activeThread.channel,
          externalUserId: extId,
          phone: editPhone || activeThread.customerPhone || identityIntel?.savedPhone || '',
          ...patch,
        }),
      });
      if (d?.identityIntel) setIdentityIntel(d.identityIntel);
      flash('ok', patch.blacklisted === true
        ? L('Customer ID blacklisted (auto-order blocked)', 'কাস্টমার আইডি ব্ল্যাকলিস্ট করা হয়েছে')
        : patch.blacklisted === false
        ? L('Removed from blacklist', 'ব্ল্যাকলিস্ট থেকে সরানো হয়েছে')
        : patch.trustedOverride === true
        ? L('Marked as VIP trusted customer', 'VIP ট্রাস্টেড কাস্টমার হিসেবে মার্ক করা হয়েছে')
        : L('VIP override removed', 'VIP স্ট্যাটাস সরানো হয়েছে'));
      loadThread(activeId, activeThread.remoteJid);
    } catch (e: any) {
      flash('err', e.message || L('Failed to update trust status', 'ট্রাস্ট স্ট্যাটাস আপডেট করা যায়নি'));
    } finally {
      setFlagBusy(false);
    }
  };

  const handleSendOrderNotify = async (orderId: string, eventType: string) => {
    const busyKey = `${orderId}:${eventType}`;
    if (notifyBusyKey) return;
    setNotifyBusyKey(busyKey);
    try {
      const d = await omniFetch('/api/admin/omnichannel/order-notify', {
        method: 'POST',
        body: JSON.stringify({ orderId, eventType, force: true }),
      });
      if (d?.ok) {
        const chLabel = String(d.channel || activeThread?.channel || 'chat').toUpperCase();
        const fbNote = d.fallbackUsed ? L(' (via WhatsApp fallback)', ' (WhatsApp ফলব্যাকে পাঠানো হয়েছে)') : '';
        flash('ok', L(`Sent ${eventType} update via ${chLabel}${fbNote}`, `${chLabel}-এ আপডেট পাঠানো হয়েছে${fbNote}`));
        loadThread(activeId, activeThread?.remoteJid);
      } else {
        flash('err', d?.error || d?.reason || L('Notification could not be delivered', 'মেসেজ পাঠানো যায়নি'));
      }
    } catch (e: any) {
      flash('err', e.message || L('Failed to send notification', 'নোটিফিকেশন পাঠানো যায়নি'));
    } finally {
      setNotifyBusyKey('');
    }
  };

  const handleSyncMetaHistory = async () => {
    if (syncHistoryBusy) return;
    setSyncHistoryBusy(true);
    try {
      const d = await omniFetch('/api/admin/omnichannel/meta/sync-history', {
        method: 'POST',
        body: JSON.stringify({ maxPages: 8 }),
      });
      flash('ok', L(
        `Synced ${d.syncedThreads || 0} FB/IG chats (${d.syncedMessages || 0} new messages)!`,
        `${d.syncedThreads || 0}টি FB/IG চ্যাট সিংক হয়েছে (${d.syncedMessages || 0}টি নতুন মেসেজ লোড)!`
      ));
      await loadInbox(false);
    } catch (e: any) {
      flash('err', e.message || L('Could not sync Facebook/Instagram messages', 'Facebook/Instagram মেসেজ সিংক করা যায়নি'));
    } finally {
      setSyncHistoryBusy(false);
    }
  };

  const handleSendMetaOptIn = async () => {
    if (!activeThread || activeThread.channel !== 'messenger' || optInBusy) return;
    setOptInBusy(true);
    try {
      const d = await omniFetch('/api/admin/omnichannel/marketing/send-optin', {
        method: 'POST',
        body: JSON.stringify({ externalUserId: activeThread.externalUserId }),
      });
      if (d?.ok) {
        flash('ok', L('Official Meta Offer Opt-In card sent to customer!', 'অফিশিয়াল অফার অ্যালার্ট Opt-In কার্ড পাঠানো হয়েছে!'));
      } else {
        flash('err', d?.error || L('Could not send Opt-In card', 'Opt-In কার্ড পাঠানো যায়নি'));
      }
    } catch (e: any) {
      flash('err', e.message || L('Opt-In request failed', 'Opt-In পাঠানো যায়নি'));
    } finally {
      setOptInBusy(false);
    }
  };

  const handleQuickOrder = async () => {
    if (!ordName.trim() || !/^01[3-9]\d{8}$/.test(ordPhone.replace(/\D/g, '').slice(-11)) || !ordAddr.trim() || ordItems.length === 0) {
      flash('err', L('Please enter name, valid 11-digit phone, address, and at least 1 product', 'নাম, ১১ ডিজিটের মোবাইল নম্বর, ঠিকানা এবং কমপক্ষে ১টি প্রোডাক্ট দিন'));
      return;
    }
    setOrdBusy(true);
    try {
      const cleanPh = ordPhone.replace(/\D/g, '').slice(-11);
      const delFee = ordArea === 'inside' ? storeDelFees.inside : storeDelFees.outside;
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
      flash('ok', L(`Order confirmed (#${orderId})`, `অর্ডার কনফার্ম হয়েছে (#${orderId})`));
      if (ordSendReceipt && activeId) {
        const receipt = isEn
          ? `Order Confirmed! Thank you ${ordName.trim()}.\nOrder ID: #${orderId}\nItems: ${ordItems.map((x) => `${x.name} ×${x.qty}`).join(', ')}\nTotal Payable: ৳${totalAmt} (Cash on Delivery)\nAddress: ${ordAddr.trim()}`
          : `✅ ধন্যবাদ ${ordName.trim()}! আপনার অর্ডারটি কনফার্ম হয়েছে।\n🧾 অর্ডার আইডি: #${orderId}\n📦 পণ্য: ${ordItems.map((x) => `${x.name} ×${x.qty}`).join(', ')}\n💰 মোট বিল: ৳${totalAmt} (ক্যাশ অন ডেলিভারি)\n📍 ঠিকানা: ${ordAddr.trim()}`;
        await handleSend(receipt);
      }
      setOrdItems([]);
      loadThread(activeId);
    } catch (e: any) {
      flash('err', e.message || L('Could not create order', 'অর্ডার তৈরি করা যায়নি'));
    } finally {
      setOrdBusy(false);
    }
  };

  const handleTelegramConnect = async () => {
    if (!config?.telegram?.botToken) {
      setSetupMsg(L('Please enter the Bot Token from @BotFather first', 'অনুগ্রহ করে আগে @BotFather থেকে পাওয়া Bot Token দিন'));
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
      setSetupMsg(L(`Connected! Bot: @${d.botUsername} · Webhook configured automatically.`, `কানেক্ট হয়েছে! Bot: @${d.botUsername} · Webhook অটো সেট সম্পন্ন।`));
      loadConfig();
    } catch (e: any) {
      setSetupMsg(`Error: ${e.message}`);
    } finally {
      setSetupBusy(false);
    }
  };

  const handleMetaTest = async () => {
    setSetupBusy(true);
    setSetupMsg('');
    try {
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
      if (d.report?.messenger?.ok) parts.push(`Facebook Page: ${d.report.messenger.pageName} ✓`);
      else if (d.report?.messenger?.error) parts.push(`Facebook Error: ${d.report.messenger.error}`);
      if (d.report?.instagram?.ok) parts.push(`Instagram: @${d.report.instagram.igUsername || d.report.instagram.igAccountId} ✓`);
      else if (d.report?.instagram?.error) parts.push(`Instagram Error: ${d.report.instagram.error}`);
      setSetupMsg(parts.join(' | ') || L('Meta Token verified successfully!', 'Meta Token ভেরিফাই সম্পন্ন!'));
      loadConfig();
    } catch (e: any) {
      setSetupMsg(`Error: ${e.message}`);
    } finally {
      setSetupBusy(false);
    }
  };

  const handleTikTokTestConnect = async () => {
    if (!config?.tiktok?.businessId || !config?.tiktok?.accessToken) {
      setSetupMsg(L('Please enter TikTok Business Account ID and Business Access Token.', 'অনুগ্রহ করে TikTok Business ID ও Access Token দিন।'));
      return;
    }
    setSetupBusy(true);
    setSetupMsg('');
    try {
      const d = await omniFetch('/api/admin/omnichannel/tiktok/test', {
        method: 'POST',
        body: JSON.stringify(config.tiktok),
      });
      if (d.config) setConfig(d.config);
      setSetupMsg(d.ok
        ? `✅ TikTok Business DM Connected${d.username ? `: @${d.username}` : ''}!`
        : `⚠️ TikTok API: ${d.error || 'Verification failed'}`);
      loadConfig();
    } catch (e: any) {
      setSetupMsg(`Error: ${e.message}`);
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
      setSetupMsg(L('All settings saved successfully!', 'সব সেটিংস সফলভাবে সেভ হয়েছে!'));
      loadConfig();
    } catch (e: any) {
      setSetupMsg(`Error: ${e.message}`);
    } finally {
      setSetupBusy(false);
    }
  };

  const openSimulator = () => {
    setSimName(isEn ? 'Rakib Hasan (Test)' : 'রাকিব হাসান (Test)');
    setSimText(isEn ? 'Hello, what is the price and delivery charge?' : 'আসসালামু আলাইকুম, আপনাদের প্রোডাক্টের দাম ও ডেলিভারি চার্জ কত?');
    setShowSimModal(true);
  };

  const handleRunSimulation = async () => {
    setSimBusy(true);
    try {
      const d = await omniFetch('/api/admin/omnichannel/simulate', {
        method: 'POST',
        body: JSON.stringify({
          channel: simChannel,
          customerName: simName || (isEn ? 'Test Customer' : 'টেস্ট কাস্টমার'),
          text: simText || (isEn ? 'Hi, tell me the price please' : 'দাম কত?'),
        }),
      });
      setShowSimModal(false);
      await loadInbox(true);
      if (d.threadId) {
        setActiveId(d.threadId);
        await loadThread(d.threadId);
      }
      flash('ok', d.aiTriggered ? L('Test message + Saika AI Auto-Reply succeeded!', 'টেস্ট মেসেজ + Saika AI Auto-Reply সফল!') : L('Test message delivered to inbox!', 'টেস্ট মেসেজ ইনবক্সে এসেছে!'));
    } catch (e: any) {
      flash('err', e.message || L('Simulation failed', 'সিমুলেশন ব্যর্থ'));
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

  const quickReplies = useMemo(() => {
    const raw = config?.quickReplies || [];
    if (!isEn) return raw;
    const enLabelMap: Record<string, string> = {
      qr_price: 'Price & Offer',
      qr_delivery: 'Delivery Fee',
      qr_cod: 'Cash on Delivery',
      qr_order: 'Ask Order Info',
      qr_confirm: 'Order Confirmed',
    };
    return raw.map((q: any) => ({ ...q, label: enLabelMap[q.id] || q.label }));
  }, [config, isEn]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, color: '#f8fafc' }}>
      <style>{`
        .omni-grid {
          display: grid;
          grid-template-columns: 316px minmax(0, 1fr) 304px;
          gap: 14px;
          height: calc(100vh - 205px);
          min-height: 580px;
        }
        @media (max-width: 1240px) {
          .omni-grid { grid-template-columns: 278px minmax(0, 1fr) 268px; }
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
                {L('Total Message Dashboard', 'টোটাল মেসেজ ড্যাশবোর্ড')}
              </h2>
              <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 8px', borderRadius: 999, background: 'rgba(232,197,104,0.15)', color: '#f6dc93', border: '1px solid rgba(232,197,104,0.36)' }}>
                OMNICHANNEL + SAIKA AI
              </span>
            </div>
            {/* Official Brand Logo Health Strip */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 6, flexWrap: 'wrap' }}>
              {(['whatsapp', 'messenger', 'instagram', 'telegram', 'tiktok', 'imo', 'web_chat'] as OmniChannel[]).map((ch) => {
                const h = channelHealth[ch];
                const ok = Boolean(h?.connected);
                return (
                  <span
                    key={ch}
                    title={`${CHANNEL_META[ch].label}: ${ok ? L('Connected', 'কানেক্টেড') : L('Not Connected', 'কানেক্ট করা নেই')}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11,
                      fontWeight: 600,
                      color: ok ? '#e2e8f0' : '#64748b',
                      background: 'rgba(255,255,255,0.035)',
                      border: ok ? `1px solid ${CHANNEL_META[ch].border}` : '1px solid rgba(255,255,255,0.07)',
                      padding: '3px 9px 3px 6px',
                      borderRadius: 999,
                    }}
                  >
                    <ChannelLogo channel={ch} size={14} />
                    <span>{CHANNEL_META[ch].label}</span>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: ok ? '#34d399' : '#475569', boxShadow: ok ? '0 0 6px #34d399' : 'none' }} />
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={syncHistoryBusy}
            onClick={handleSyncMetaHistory}
            title={L('Pull all historical & latest Messenger and Instagram conversations from Facebook Page', 'Facebook Page ও Instagram-এর সব পুরনো ও নতুন মেসেজ সিংক করুন')}
            style={{
              padding: '8px 13px',
              borderRadius: 10,
              border: '1px solid rgba(96,165,250,0.45)',
              background: 'rgba(59,130,246,0.16)',
              color: '#93c5fd',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              opacity: syncHistoryBusy ? 0.65 : 1,
            }}
          >
            {syncHistoryBusy ? L('Syncing…', 'সিংক হচ্ছে…') : L('🔄 Sync All FB/IG Chats', '🔄 সব FB/IG মেসেজ আনুন')}
          </button>
          <button
            type="button"
            onClick={() => setShowMarketingModal(true)}
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              border: '1px solid rgba(52,211,153,0.48)',
              background: 'linear-gradient(135deg, rgba(16,185,129,0.24), rgba(5,150,105,0.12))',
              color: '#6ee7b7',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            📣 {L('Marketing & Auto Messages', 'মার্কেটিং ও অটো মেসেজ')}
          </button>
          <button
            type="button"
            onClick={openSimulator}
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
            {L('Live Test Simulator', 'লাইভ টেস্ট করুন')}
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
            {L('Channel Setup & AI Settings', 'চ্যানেল কানেক্ট ও AI সেটিংস')}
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
              placeholder={L('Search name, phone, or message…', 'নাম, মোবাইল বা মেসেজ খুঁজুন…')}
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

            {/* Official Logo Channel Filter Bar (No Short Names!) */}
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                onClick={() => setChannelFilter('all')}
                style={{
                  padding: '5px 10px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  border: channelFilter === 'all' ? '1px solid rgba(232,197,104,0.55)' : '1px solid rgba(255,255,255,0.09)',
                  background: channelFilter === 'all' ? 'rgba(232,197,104,0.18)' : 'rgba(255,255,255,0.03)',
                  color: channelFilter === 'all' ? '#f6dc93' : '#94a3b8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <span>{L('All', 'সব')}</span>
                <span style={{ fontSize: 10, opacity: 0.85 }}>{counts.all || 0}</span>
              </button>
              {(['whatsapp', 'messenger', 'instagram', 'telegram', 'tiktok', 'imo', 'web_chat'] as OmniChannel[]).map((ch) => {
                const active = channelFilter === ch;
                const meta = CHANNEL_META[ch];
                return (
                  <button
                    key={ch}
                    type="button"
                    title={meta.label}
                    onClick={() => setChannelFilter(ch)}
                    style={{
                      padding: '4.5px 8px',
                      borderRadius: 999,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: active ? `1px solid ${meta.border}` : '1px solid rgba(255,255,255,0.08)',
                      background: active ? meta.bg : 'rgba(255,255,255,0.03)',
                      color: active ? '#fff' : '#94a3b8',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <ChannelLogo channel={ch} size={15} />
                    <span>{counts[ch] || 0}</span>
                  </button>
                );
              })}
            </div>

            {/* Status Filter Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {[
                { id: 'all' as const, label: L('All', 'সব') },
                { id: 'unread' as const, label: `${L('Unread', 'নতুন')}${counts.unread ? ` (${counts.unread})` : ''}` },
                { id: 'ai' as const, label: L('AI', 'AI') },
                { id: 'staff' as const, label: L('Staff', 'স্টাফ') },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  style={{
                    padding: '4.5px 3px',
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
              <div style={{ padding: 28, textAlign: 'center', fontSize: 12, color: '#64748b' }}>{L('Loading inbox…', 'ইনবক্স লোড হচ্ছে…')}</div>
            ) : threads.length === 0 ? (
              <div style={{ padding: '28px 14px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
                <div style={{ fontSize: 12.5, color: '#94a3b8' }}>{L('No messages in this filter', 'এই ফিল্টারে কোনো মেসেজ নেই')}</div>
                <button
                  type="button"
                  onClick={openSimulator}
                  style={{ padding: '7px 12px', borderRadius: 9, border: '1px solid rgba(56,189,248,0.35)', background: 'rgba(14,165,233,0.12)', color: '#7dd3fc', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}
                >
                  {L('Send a live test message', 'একটা টেস্ট মেসেজ পাঠিয়ে দেখুন')}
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
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: meta.bg,
                      border: `1px solid ${meta.border}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      <ChannelLogo channel={t.channel} size={20} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {t.customerName}
                        </span>
                        <span style={{ fontSize: 10, color: '#64748b', flexShrink: 0 }}>{fmtRelTime(t.lastMessageAt, isEn)}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#94a3b8', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>
                        {t.lastDirection === 'out' ? '↩ ' : ''}{t.lastMessage || L('New conversation', 'নতুন চ্যাট')}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5, flexWrap: 'wrap' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: '1.5px 6px',
                          borderRadius: 999,
                          background: meta.bg,
                          color: meta.color,
                        }}>
                          <ChannelLogo channel={t.channel} size={11} />
                          <span>{meta.label}</span>
                        </span>
                        <span style={{
                          fontSize: 9.5,
                          fontWeight: 700,
                          padding: '1.5px 6px',
                          borderRadius: 999,
                          background: t.humanTakeover ? 'rgba(232,197,104,0.14)' : 'rgba(16,185,129,0.14)',
                          color: t.humanTakeover ? '#f6dc93' : '#6ee7b7',
                        }}>
                          {t.humanTakeover ? L('Staff', 'স্টাফ') : L('Saika AI', 'সাইকা AI')}
                        </span>
                        {(t.orderCount || 0) > 0 && (
                          <span style={{ fontSize: 9.5, fontWeight: 700, padding: '1.5px 6px', borderRadius: 999, background: 'rgba(139,92,246,0.16)', color: '#c4b5fd' }}>
                            {L(`Orders ${t.orderCount}`, `অর্ডার ${t.orderCount}`)}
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
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30, textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {(['whatsapp', 'messenger', 'instagram', 'telegram', 'web_chat'] as OmniChannel[]).map((ch) => (
                  <div key={ch} style={{ width: 42, height: 42, borderRadius: 12, background: CHANNEL_META[ch].bg, border: `1px solid ${CHANNEL_META[ch].border}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <ChannelLogo channel={ch} size={22} />
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>
                {L('All Customer Messages in One Unified Dashboard', 'সব চ্যানেলের মেসেজ এক ড্যাশবোর্ডে')}
              </div>
              <div style={{ fontSize: 12.5, color: '#94a3b8', maxWidth: 380, lineHeight: 1.6 }}>
                {L(
                  'Select any WhatsApp, Messenger, Instagram, Telegram, or Web Chat conversation on the left — or click Live Test Simulator above to test Saika AI Auto-Reply & Staff Takeover right now.',
                  'বামপাশ থেকে যেকোনো WhatsApp, Messenger, Instagram, Telegram বা Web Chat সিলেক্ট করুন — অথবা উপরের লাইভ টেস্ট বাটনে ক্লিক করে Saika AI ও স্টাফ রিপ্লাই পরীক্ষা করুন।'
                )}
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
                    width: 40,
                    height: 40,
                    borderRadius: '50%',
                    background: CHANNEL_META[activeThread.channel as OmniChannel]?.bg || 'rgba(255,255,255,0.08)',
                    border: `1px solid ${CHANNEL_META[activeThread.channel as OmniChannel]?.border || 'rgba(255,255,255,0.15)'}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    <ChannelLogo channel={activeThread.channel} size={22} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: '#fff', display: 'flex', alignItems: 'center', gap: 7 }}>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{activeThread.customerName}</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: CHANNEL_META[activeThread.channel as OmniChannel]?.bg, color: CHANNEL_META[activeThread.channel as OmniChannel]?.color }}>
                        <ChannelLogo channel={activeThread.channel} size={12} />
                        <span>{CHANNEL_META[activeThread.channel as OmniChannel]?.label}</span>
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>
                      {activeThread.customerPhone || activeThread.customerHandle || activeThread.externalUserId}
                      {activeThread.assignedAgent ? ` · ${L('Assigned', 'দায়িত্বে')}: ${activeThread.assignedAgent}` : ''}
                    </div>
                  </div>
                </div>

                {/* 1-Click AI Auto-Reply vs Staff Takeover Control (Works on ALL 5 Channels including WhatsApp!) */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                  {activeThread.channel === 'messenger' && (
                    <button
                      type="button"
                      disabled={optInBusy}
                      onClick={handleSendMetaOptIn}
                      title={L('Send official Meta Offer Alerts opt-in card so you can send marketing messages anytime beyond 24h', 'অফিশিয়াল Meta অফার অ্যালার্ট Opt-in কার্ড পাঠান (২৪ ঘণ্টার পরেও মার্কেটিং মেসেজ পাঠাতে)')}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 999,
                        border: '1px solid rgba(167,139,250,0.42)',
                        background: 'rgba(139,92,246,0.16)',
                        color: '#ddd6fe',
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: 'pointer',
                        opacity: optInBusy ? 0.6 : 1,
                      }}
                    >
                      🔔 {optInBusy ? '…' : L('Offer Opt-In', 'অফার Opt-In')}
                    </button>
                  )}
                  {activeThread.humanTakeover ? (
                      <button
                        type="button"
                        onClick={() => toggleAiMode(true)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 999,
                          border: '1px solid rgba(52,211,153,0.45)',
                          background: 'rgba(16,185,129,0.15)',
                          color: '#6ee7b7',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {L('Resume Saika AI', 'Saika AI চালু করুন')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleAiMode(false)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: 999,
                          border: '1px solid rgba(232,197,104,0.45)',
                          background: 'rgba(232,197,104,0.14)',
                          color: '#f6dc93',
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {L('Staff Takeover (Pause AI)', 'স্টাফ কন্ট্রোল (AI পজ)')}
                      </button>
                    )}
                  {['messenger', 'instagram', 'telegram'].includes(activeThread.channel) && (
                    <button
                      type="button"
                      onClick={handleDeleteThread}
                      title={L('Delete Thread', 'থ্রেড মুছুন')}
                      style={{ padding: '6px 9px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#fca5a5', fontSize: 11, cursor: 'pointer', fontWeight: 700 }}
                    >
                      {L('Delete', 'মুছুন')}
                    </button>
                  )}
                </div>
              </div>

              {/* Messages Feed */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {messages.length === 0 ? (
                  <div style={{ textAlign: 'center', color: '#64748b', fontSize: 12, padding: 24 }}>{L('No messages yet', 'এখনো কোনো মেসেজ নেই')}</div>
                ) : (
                  messages.map((m) => {
                    if (m.senderType === 'system') {
                      return (
                        <div key={m.id} style={{ alignSelf: 'center', fontSize: 10.5, color: '#94a3b8', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', padding: '4px 11px', borderRadius: 999 }}>
                          {m.text}
                        </div>
                      );
                    }
                    const isOut = m.direction === 'out';
                    const isAi = m.senderType === 'ai';
                    return (
                      <div key={m.id} style={{ alignSelf: isOut ? 'flex-end' : 'flex-start', maxWidth: '80%' }}>
                        <div style={{ fontSize: 10, color: '#94a3b8', marginBottom: 3, textAlign: isOut ? 'right' : 'left', padding: '0 4px' }}>
                          {isOut ? (isAi ? L('Saika AI (Auto)', 'সাইকা AI (অটো)') : (m.senderName || L('Staff', 'স্টাফ'))) : (m.senderName || activeThread.customerName)} · {new Date(m.at).toLocaleTimeString(isEn ? 'en-US' : 'bn-BD', { hour: '2-digit', minute: '2-digit' })}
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
                          {(() => {
                            const imgs: string[] = Array.isArray((m as any).imageUrls) && (m as any).imageUrls.length > 0
                              ? (m as any).imageUrls.filter(Boolean)
                              : (m.imageUrl ? [m.imageUrl] : []);
                            return imgs.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: m.text ? 8 : 0 }}>
                                {imgs.map((imgSrc, idx) => (
                                  <img key={idx} src={imgSrc} alt="attachment" style={{ maxWidth: imgs.length > 1 ? '48%' : '100%', maxHeight: 220, borderRadius: 8, display: 'block', objectFit: 'cover' }} />
                                ))}
                              </div>
                            ) : null;
                          })()}
                          {(m as any).audioUrl && (
                            <audio controls src={(m as any).audioUrl} style={{ width: '100%', maxWidth: 260, height: 34, marginBottom: m.text ? 6 : 0, display: 'block' }} />
                          )}
                          {m.text || (!m.imageUrl && !(m as any).audioUrl ? L('(Media message)', '(মিডিয়া মেসেজ)') : '')}
                          {isAi && Boolean(m.answerSources?.length) && <details style={{ marginTop: 6, fontSize: 11, color: '#cbd5e1' }}>
                            <summary>মিলে যাওয়া ক্যাটালগ তথ্য</summary>
                            {m.answerSources?.map(s => <div key={s.name}>{s.name} · ৳{s.price} · {new Date(s.capturedAt).toLocaleDateString()}</div>)}
                          </details>}
                          {m.deliveryError && (
                            <div style={{ marginTop: 6, fontSize: 10.5, color: '#fca5a5', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 4 }}>
                              {m.deliveryError}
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
                      {qr.label}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ padding: '5px 12px' }}>
                <button type="button" className="sa-btn ghost" onClick={async () => {
                  const question = [...messages].reverse().find(m => m.direction === 'in')?.text || '';
                  if (!question) return;
                  try {
                    const r = await qualityRequest('/suggest', { question });
                    setDraft(r.draft);
                  } catch (e: any) { flash('err', e.message || 'খসড়া তৈরি করা যায়নি।'); }
                }}>Saika খসড়া তৈরি করুন</button>
              </div>
              {/* Composer */}
              <div style={{ padding: '10px 12px 12px', borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.22)', display: 'flex', flexDirection: 'column', gap: 7 }}>
                {showImgInput && (
                  <input
                    type="url"
                    value={draftImage}
                    onChange={(e) => setDraftImage(e.target.value)}
                    placeholder={L('Paste image URL (https://...)', 'ছবির URL দিন (https://...)')}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, outline: 'none' }}
                  />
                )}
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <button
                    type="button"
                    onClick={() => setShowImgInput((v) => !v)}
                    title={L('Attach Image URL', 'ছবি যুক্ত করুন')}
                    style={{ width: 38, height: 38, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: showImgInput ? 'rgba(232,197,104,0.18)' : 'rgba(255,255,255,0.05)', color: '#cbd5e1', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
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
                    placeholder={L('Reply as staff… (Type /order to auto-create order + gift note silently · Enter to send)', 'স্টাফ হিসেবে লিখুন… (অর্ডার + গিফট নোট অটো সেভ করতে /order লিখে Enter দিন — কাস্টমার /order দেখবে না)')}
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
                    disabled={sending}
                    onClick={() => handleSend('/order')}
                    title={L('Hidden /order: Auto-extract Name, Phone, Address, Product & Gift Note from chat and confirm order', 'হিডেন /order: চ্যাট থেকে নাম, ফোন, ঠিকানা, প্রোডাক্ট ও গিফট নোট অটো নিয়ে অর্ডার কনফার্ম করুন')}
                    style={{
                      height: 40,
                      padding: '0 12px',
                      borderRadius: 10,
                      border: '1px solid rgba(52,211,153,0.45)',
                      background: 'rgba(16,185,129,0.16)',
                      color: '#6ee7b7',
                      fontWeight: 800,
                      fontSize: 12,
                      cursor: 'pointer',
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                      opacity: sending ? 0.6 : 1,
                    }}
                  >
                    ⚡ /order
                  </button>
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
                    {sending ? '…' : L('Send', 'পাঠান')}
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
              { id: 'intel' as const, label: L('Customer', 'কাস্টমার') },
              { id: 'products' as const, label: L('Products', 'পণ্য') },
              { id: 'order' as const, label: L('Order', 'অর্ডার') },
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
                {L('Select a customer to view order history, push products, or create a 1-click order.', 'কাস্টমার সিলেক্ট করলে তার অর্ডার, প্রোডাক্ট পুশ ও ১-ক্লিক অর্ডার এখানে আসবে')}
              </div>
            ) : rightTab === 'intel' ? (
              <>
                {/* Customer Identity Memory & Anti-Fraud Shield Card */}
                {identityIntel && (() => {
                  const tier = String(identityIntel.trustTier || 'neutral');
                  const tierCfg = tier === 'blacklisted'
                    ? { bg: 'rgba(239,68,68,0.14)', border: 'rgba(248,113,113,0.45)', color: '#fca5a5', label: L('⛔ Blacklisted', '⛔ ব্ল্যাকলিস্টেড') }
                    : tier === 'high_risk'
                    ? { bg: 'rgba(245,158,11,0.14)', border: 'rgba(251,191,36,0.45)', color: '#fcd34d', label: L('🔴 High-Risk Returner', '🔴 হাই-রিস্ক / রিটার্নার') }
                    : tier === 'vip'
                    ? { bg: 'rgba(16,185,129,0.14)', border: 'rgba(52,211,153,0.45)', color: '#6ee7b7', label: L('🟢 VIP Trusted', '🟢 VIP বিশ্বস্ত কাস্টমার') }
                    : { bg: 'rgba(148,163,184,0.1)', border: 'rgba(148,163,184,0.28)', color: '#cbd5e1', label: L('🟡 New / Normal', '🟡 সাধারণ / নতুন') };
                  const linkedPhones: string[] = Array.isArray(identityIntel.allPhones) ? identityIntel.allPhones : (Array.isArray(identityIntel.phones) ? identityIntel.phones : []);
                  const riskReasons: string[] = Array.isArray(isEn ? identityIntel.riskReasonsEn : identityIntel.riskReasonsBn)
                    ? (isEn ? identityIntel.riskReasonsEn : identityIntel.riskReasonsBn)
                    : (Array.isArray(identityIntel.riskReasons) ? identityIntel.riskReasons : []);
                  const isVipOverride = Boolean(identityIntel.trustedOverride || identityIntel.vipOverride);
                  return (
                    <div style={{ padding: 10, borderRadius: 12, background: tierCfg.bg, border: `1px solid ${tierCfg.border}`, display: 'flex', flexDirection: 'column', gap: 7 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 11, fontWeight: 800, color: tierCfg.color }}>{tierCfg.label}</span>
                        {(identityIntel.returnedCount || 0) > 0 && (
                          <span style={{ fontSize: 10, fontWeight: 800, padding: '2px 7px', borderRadius: 999, background: 'rgba(239,68,68,0.22)', color: '#fecaca' }}>
                            {L(`Returned: ${identityIntel.returnedCount}`, `রিটার্ন: ${identityIntel.returnedCount} বার`)}
                          </span>
                        )}
                      </div>

                      {identityIntel.hasSavedProfile && (
                        <div style={{ fontSize: 11, color: '#e2e8f0', lineHeight: 1.45, background: 'rgba(9,11,18,0.45)', borderRadius: 8, padding: '7px 8px', border: '1px solid rgba(255,255,255,0.06)' }}>
                          <div style={{ fontSize: 9.5, fontWeight: 800, color: '#f6dc93', marginBottom: 3, textTransform: 'uppercase', letterSpacing: 0.4 }}>
                            {L('Saved Identity Memory', 'সেভড কাস্টমার প্রোফাইল')}
                          </div>
                          {identityIntel.savedName && <div>👤 {identityIntel.savedName}</div>}
                          {identityIntel.savedPhone && <div>📞 {identityIntel.savedPhone}</div>}
                          {identityIntel.savedAddress && <div>📍 {identityIntel.savedAddress}</div>}
                        </div>
                      )}

                      {linkedPhones.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                          {linkedPhones.length >= 2 && (
                            <span style={{ fontSize: 9.5, fontWeight: 800, padding: '2px 6px', borderRadius: 6, background: 'rgba(245,158,11,0.22)', color: '#fde68a' }}>
                              {L(`⚠️ ${linkedPhones.length} SIMs Used`, `⚠️ ${linkedPhones.length}টি নম্বর ব্যবহার`)}
                            </span>
                          )}
                          {linkedPhones.slice(0, 4).map((ph) => (
                            <span key={ph} style={{ fontSize: 10, padding: '2px 6px', borderRadius: 6, background: 'rgba(255,255,255,0.08)', color: '#f1f5f9', fontFamily: 'monospace' }}>
                              {ph}
                            </span>
                          ))}
                        </div>
                      )}

                      {riskReasons.length > 0 && (
                        <div style={{ fontSize: 10.5, color: '#fecaca', lineHeight: 1.4 }}>
                          {riskReasons.map((r, idx) => (
                            <div key={idx}>• {r}</div>
                          ))}
                        </div>
                      )}

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 2 }}>
                        <button
                          type="button"
                          disabled={flagBusy}
                          onClick={() => handleIdentityFlag({ blacklisted: tier !== 'blacklisted' })}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 8,
                            border: tier === 'blacklisted' ? '1px solid rgba(52,211,153,0.4)' : '1px solid rgba(248,113,113,0.4)',
                            background: tier === 'blacklisted' ? 'rgba(16,185,129,0.16)' : 'rgba(239,68,68,0.16)',
                            color: tier === 'blacklisted' ? '#6ee7b7' : '#fca5a5',
                            fontSize: 10.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            opacity: flagBusy ? 0.6 : 1,
                          }}
                        >
                          {tier === 'blacklisted' ? L('Unblock ID', 'আনব্লক করুন') : L('Blacklist ID', 'ব্ল্যাকলিস্ট করুন')}
                        </button>
                        <button
                          type="button"
                          disabled={flagBusy}
                          onClick={() => handleIdentityFlag({ trustedOverride: !isVipOverride })}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 8,
                            border: '1px solid rgba(232,197,104,0.4)',
                            background: isVipOverride ? 'rgba(232,197,104,0.22)' : 'rgba(255,255,255,0.05)',
                            color: '#f6dc93',
                            fontSize: 10.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            opacity: flagBusy ? 0.6 : 1,
                          }}
                        >
                          {isVipOverride ? L('Remove VIP', 'VIP সরান') : L('Mark VIP', 'VIP মার্ক করুন')}
                        </button>
                      </div>
                    </div>
                  );
                })()}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                  <div style={{ padding: 9, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>{orderStats.orderCount}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>{L('Total', 'মোট অর্ডার')}</div>
                  </div>
                  <div style={{ padding: 9, borderRadius: 10, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(52,211,153,0.22)', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#6ee7b7' }}>{orderStats.deliveredCount}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>{L('Delivered', 'ডেলিভারড')}</div>
                  </div>
                  <div style={{ padding: 9, borderRadius: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(248,113,113,0.22)', textAlign: 'center' }}>
                    <div style={{ fontSize: 16, fontWeight: 800, color: '#fca5a5' }}>{orderStats.cancelCount}</div>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>{L('Cancelled', 'ক্যানসেল')}</div>
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Mobile Number (Links Order History)', 'মোবাইল নম্বর (অর্ডার হিস্ট্রি লিংক করতে)')}</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 4 }}>{L('Internal Staff Note', 'স্টাফ ইন্টারনাল নোট')}</label>
                  <textarea
                    rows={3}
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder={L('Customer preferences or follow-up note…', 'কাস্টমারের পছন্দ বা ফলো-আপ নোট…')}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, resize: 'none' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={saveCustomerMeta}
                  style={{ padding: '8px 12px', borderRadius: 9, border: '1px solid rgba(232,197,104,0.4)', background: 'rgba(232,197,104,0.14)', color: '#f6dc93', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                >
                  {L('Save Details', 'তথ্য সেভ করুন')}
                </button>

                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', marginBottom: 6 }}>{L('Previous Orders', 'আগের অর্ডারসমূহ')}</div>
                  {custOrders.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{L('No previous orders found for this number', 'এই নম্বরে আগের কোনো অর্ডার পাওয়া যায়নি')}</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {custOrders.map((o) => (
                        <div key={o.id} style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', fontSize: 11 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                            <span style={{ color: '#f6dc93' }}>#{String(o.id).replace('DOT-', '')}</span>
                            <span style={{ color: '#6ee7b7' }}>৳{o.total}</span>
                          </div>
                          <div style={{ color: '#cbd5e1', marginTop: 2 }}>{o.items}</div>
                          <div style={{ color: '#94a3b8', fontSize: 10, marginTop: 2 }}>{o.status} · {fmtRelTime(o.createdAt, isEn)}</div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, marginTop: 7 }}>
                            {[
                              { ev: 'confirmed', label: L('Confirm', 'কনফার্ম'), bg: 'rgba(16,185,129,0.14)', border: 'rgba(52,211,153,0.3)', color: '#6ee7b7' },
                              { ev: 'delivery_reminder', label: L('Delivery', 'ডেলিভারি'), bg: 'rgba(56,189,248,0.14)', border: 'rgba(56,189,248,0.32)', color: '#7dd3fc' },
                              { ev: 'advance_reminder', label: L('Advance', 'অ্যাডভান্স'), bg: 'rgba(245,158,11,0.14)', border: 'rgba(251,191,36,0.32)', color: '#fcd34d' },
                            ].map((btn) => {
                              const k = `${o.id}:${btn.ev}`;
                              const busy = notifyBusyKey === k;
                              return (
                                <button
                                  key={btn.ev}
                                  type="button"
                                  disabled={Boolean(notifyBusyKey)}
                                  onClick={() => handleSendOrderNotify(o.id, btn.ev)}
                                  title={L(`Send ${btn.label} notification to customer's platform`, `কাস্টমারের প্ল্যাটফর্মে ${btn.label} মেসেজ পাঠান`)}
                                  style={{
                                    padding: '4px 4px',
                                    borderRadius: 6,
                                    border: `1px solid ${btn.border}`,
                                    background: btn.bg,
                                    color: btn.color,
                                    fontSize: 9.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    opacity: notifyBusyKey && !busy ? 0.5 : 1,
                                  }}
                                >
                                  {busy ? '…' : btn.label}
                                </button>
                              );
                            })}
                          </div>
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
                  placeholder={L('Search products…', 'প্রোডাক্ট খুঁজুন…')}
                  style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {filteredProducts.map((p) => (
                    <div key={p.id} style={{ padding: 8, borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      {p.image && <img src={p.image} alt={p.name} style={{ width: 38, height: 38, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }} />}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</div>
                        <div style={{ fontSize: 11, fontWeight: 800, color: '#f6dc93' }}>৳{Number(p.salePrice || p.price || 0)}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSend('', p.id)}
                        style={{ padding: '5px 9px', borderRadius: 7, border: 'none', background: '#d4af37', color: '#090b12', fontSize: 10.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}
                      >
                        {L('Send', 'পাঠান')}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              /* 1-CLICK ORDER CREATOR */
              <>
                <input type="text" value={ordName} onChange={(e) => setOrdName(e.target.value)} placeholder={L('Customer Name', 'কাস্টমারের নাম')} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }} />
                <input type="tel" value={ordPhone} onChange={(e) => setOrdPhone(e.target.value)} placeholder={L('Mobile Number (01XXXXXXXXX)', 'মোবাইল নম্বর (01XXXXXXXXX)')} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12 }} />
                <textarea rows={2} value={ordAddr} onChange={(e) => setOrdAddr(e.target.value)} placeholder={L('Full Delivery Address (Thana, District)', 'সম্পূর্ণ ঠিকানা (থানা, জেলাসহ)')} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, resize: 'none' }} />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  <button type="button" onClick={() => setOrdArea('inside')} style={{ padding: '7px 6px', borderRadius: 8, border: ordArea === 'inside' ? '1px solid #34d399' : '1px solid rgba(255,255,255,0.1)', background: ordArea === 'inside' ? 'rgba(16,185,129,0.18)' : 'transparent', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                    {L(`Inside Dhaka (৳${storeDelFees.inside})`, `ঢাকার ভেতরে (৳${storeDelFees.inside})`)}
                  </button>
                  <button type="button" onClick={() => setOrdArea('outside')} style={{ padding: '7px 6px', borderRadius: 8, border: ordArea === 'outside' ? '1px solid #34d399' : '1px solid rgba(255,255,255,0.1)', background: ordArea === 'outside' ? 'rgba(16,185,129,0.18)' : 'transparent', color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                    {L(`Outside Dhaka (৳${storeDelFees.outside})`, `ঢাকার বাইরে (৳${storeDelFees.outside})`)}
                  </button>
                </div>

                <input type="text" value={prodSearch} onChange={(e) => setProdSearch(e.target.value)} placeholder={L('+ Search & add product…', '+ প্রোডাক্ট সার্চ করে যোগ করুন…')} style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11.5 }} />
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
                            return [...prev, { id: p.id, name: p.name, price: Number(p.salePrice || p.price) || 0, qty: 1, image: p.image || '' }];
                          });
                          setProdSearch('');
                        }}
                        style={{ textAlign: 'left', padding: '6px 8px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 11, cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                        <strong style={{ color: '#f6dc93', marginLeft: 6 }}>+ ৳{Number(p.salePrice || p.price || 0)}</strong>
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
                      <span>{L('Total (incl. delivery)', 'মোট (ডেলিভারিসহ)')}</span>
                      <span>৳{ordItems.reduce((s, x) => s + x.price * x.qty, 0) + (ordArea === 'inside' ? storeDelFees.inside : storeDelFees.outside)}</span>
                    </div>
                  </div>
                )}

                <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11, color: '#cbd5e1', cursor: 'pointer' }}>
                  <input type="checkbox" checked={ordSendReceipt} onChange={(e) => setOrdSendReceipt(e.target.checked)} />
                  <span>{L('Send order confirmation in chat', 'অর্ডার কনফার্মেশন মেসেজ চ্যাটে পাঠান')}</span>
                </label>

                <button
                  type="button"
                  disabled={ordBusy}
                  onClick={handleQuickOrder}
                  style={{ width: '100%', padding: '10px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}
                >
                  {ordBusy ? L('Creating Order…', 'অর্ডার তৈরি হচ্ছে…') : L('Confirm 1-Click Order', '১-ক্লিকে অর্ডার কনফার্ম করুন')}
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
                <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: '#fff' }}>{L('Omnichannel Connection & Saika AI Settings', 'Omnichannel কানেকশন ও Saika AI সেটিংস')}</h3>
                <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>{L('Official Webhook APIs — permanent connection with zero auto-disconnects', 'অফিশিয়াল Webhook API — একবার কানেক্ট করলে কখনোই অটো ডিসকানেক্ট হবে না')}</div>
              </div>
              <button type="button" onClick={() => setShowSetupModal(false)} style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff', width: 32, height: 32, borderRadius: '50%', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginBottom: 16 }}>
              <button
                type="button"
                onClick={() => { setSetupTab('telegram'); setSetupMsg(''); }}
                style={{
                  padding: '9px 8px',
                  borderRadius: 10,
                  border: setupTab === 'telegram' ? '1px solid rgba(41,168,235,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  background: setupTab === 'telegram' ? 'rgba(41,168,235,0.16)' : 'rgba(255,255,255,0.03)',
                  color: setupTab === 'telegram' ? '#7dd3fc' : '#94a3b8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <ChannelLogo channel="telegram" size={16} />
                <span>Telegram</span>
              </button>
              <button
                type="button"
                onClick={() => { setSetupTab('meta'); setSetupMsg(''); }}
                style={{
                  padding: '9px 8px',
                  borderRadius: 10,
                  border: setupTab === 'meta' ? '1px solid rgba(96,165,250,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  background: setupTab === 'meta' ? 'rgba(59,130,246,0.16)' : 'rgba(255,255,255,0.03)',
                  color: setupTab === 'meta' ? '#93c5fd' : '#94a3b8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <ChannelLogo channel="messenger" size={15} />
                <ChannelLogo channel="instagram" size={15} />
                <span>Meta</span>
              </button>
              <button
                type="button"
                onClick={() => { setSetupTab('ai'); setSetupMsg(''); }}
                style={{
                  padding: '9px 8px',
                  borderRadius: 10,
                  border: setupTab === 'ai' ? '1px solid rgba(232,197,104,0.5)' : '1px solid rgba(255,255,255,0.08)',
                  background: setupTab === 'ai' ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.03)',
                  color: setupTab === 'ai' ? '#f6dc93' : '#94a3b8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {L('Saika AI & Staff', 'Saika AI ও স্টাফ')}
              </button>
              <button
                type="button"
                onClick={() => { setSetupTab('tiktok'); setSetupMsg(''); }}
                style={{
                  padding: '9px 6px',
                  borderRadius: 10,
                  border: setupTab === 'tiktok' ? '1px solid rgba(45,212,191,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  background: setupTab === 'tiktok' ? 'rgba(0,242,234,0.14)' : 'rgba(255,255,255,0.03)',
                  color: setupTab === 'tiktok' ? '#5eead4' : '#94a3b8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                <ChannelLogo channel="tiktok" size={14} />
                <span>TikTok</span>
              </button>
              <button
                type="button"
                onClick={() => { setSetupTab('imo'); setSetupMsg(''); }}
                style={{
                  padding: '9px 6px',
                  borderRadius: 10,
                  border: setupTab === 'imo' ? '1px solid rgba(56,189,248,0.6)' : '1px solid rgba(255,255,255,0.08)',
                  background: setupTab === 'imo' ? 'rgba(14,165,233,0.16)' : 'rgba(255,255,255,0.03)',
                  color: setupTab === 'imo' ? '#7dd3fc' : '#94a3b8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                <ChannelLogo channel="imo" size={14} />
                <span>imo</span>
              </button>
              <button
                type="button"
                onClick={() => { setSetupTab('comments'); setSetupMsg(''); }}
                style={{
                  padding: '9px 8px',
                  borderRadius: 10,
                  border: setupTab === 'comments' ? '1px solid rgba(52,211,153,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  background: setupTab === 'comments' ? 'rgba(16,185,129,0.16)' : 'rgba(255,255,255,0.03)',
                  color: setupTab === 'comments' ? '#6ee7b7' : '#94a3b8',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                💬 {L('Comment AI', 'কমেন্ট AI')}
              </button>
            </div>

            {setupTab === 'telegram' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 10, background: 'rgba(56,189,248,0.08)', border: '1px solid rgba(56,189,248,0.25)', fontSize: 12, color: '#bae6fd', lineHeight: 1.5 }}>
                  {L(
                    'Open @BotFather in Telegram, run /newbot to get your Bot Token, paste it below, and click Connect — the webhook registers automatically.',
                    'Telegram-এ @BotFather-এ গিয়ে /newbot দিয়ে পাওয়া Bot Token নিচে বসিয়ে ক্লিক করলেই অটো Webhook কানেক্ট হয়ে যাবে।'
                  )}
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
                  <span>{L('Enable Saika AI Auto-Reply on Telegram', 'Telegram-এ Saika AI Auto-Reply চালু রাখুন')}</span>
                </label>
                <button type="button" disabled={setupBusy} onClick={handleTelegramConnect} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #0ea5e9, #0284c7)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  {setupBusy ? L('Connecting…', 'কানেক্ট হচ্ছে…') : L('Connect & Auto-Set Telegram Webhook', 'Telegram কানেক্ট ও অটো Webhook সেট করুন')}
                </button>
              </div>
            )}

            {setupTab === 'meta' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                {webhooks && (
                  <div style={{ padding: 12, borderRadius: 11, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(59,130,246,0.28)', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 11.5 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ color: '#94a3b8' }}>Webhook URL: </span>
                        <code style={{ color: '#6ee7b7' }}>{webhooks.metaUrl}</code>
                      </div>
                      <button
                        type="button"
                        onClick={() => { try { navigator.clipboard.writeText(webhooks.metaUrl); flash('ok', L('Webhook URL copied!', 'Webhook URL কপি হয়েছে!')); } catch (_) {} }}
                        style={{ padding: '3px 9px', borderRadius: 6, border: '1px solid rgba(110,231,183,0.35)', background: 'rgba(16,185,129,0.14)', color: '#6ee7b7', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                      >
                        {L('Copy', 'কপি')}
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ color: '#94a3b8' }}>Verify Token: </span>
                        <code style={{ color: '#f6dc93' }}>{webhooks.verifyToken}</code>
                      </div>
                      <button
                        type="button"
                        onClick={() => { try { navigator.clipboard.writeText(webhooks.verifyToken); flash('ok', L('Verify Token copied!', 'Verify Token কপি হয়েছে!')); } catch (_) {} }}
                        style={{ padding: '3px 9px', borderRadius: 6, border: '1px solid rgba(232,197,104,0.35)', background: 'rgba(232,197,104,0.14)', color: '#f6dc93', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                      >
                        {L('Copy', 'কপি')}
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.22)', fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.6 }}>
                  <div style={{ fontWeight: 700, color: '#93c5fd', marginBottom: 4 }}>
                    {L('Quick 3-Step Permanent Setup (Zero Disconnects):', 'সহজ ৩ ধাপে স্থায়ী কানেকশন (কখনোই ডিসকানেক্ট হবে না):')}
                  </div>
                  <div>{L('1. In Meta Developers → Your App → Messenger → Webhooks, paste the Webhook URL & Verify Token above and subscribe to "messages" & "messaging_postbacks".', '১. Meta Developers → Your App → Messenger → Webhooks-এ উপরের Webhook URL ও Verify Token বসিয়ে "messages" ও "messaging_postbacks" সাবস্ক্রাইব করুন।')}</div>
                  <div>{L('2. In Meta Business Settings → System Users → Generate a Never-Expiring Token with pages_messaging & instagram_manage_messages permissions.', '২. Meta Business Settings → System Users থেকে আপনার পেজের Never-Expiring Page Token (pages_messaging ও instagram_manage_messages সহ) নিন।')}</div>
                  <div>{L('3. Paste the Token below and click Verify — your Page & linked Instagram auto-connect!', '৩. নিচে Token বসিয়ে Verify বাটনে ক্লিক করলেই Facebook Page ও লিংক করা Instagram অটো কানেক্ট হয়ে যাবে!')}</div>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>{L('Facebook Page Permanent Access Token (System User)', 'Facebook Page Permanent Access Token (System User)')}</label>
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
                    <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>{L('Meta App Secret (Optional HMAC)', 'Meta App Secret (ঐচ্ছিক HMAC)')}</label>
                    <input
                      type="password"
                      value={config.messenger.appSecret || ''}
                      onChange={(e) => setConfig({ ...config, messenger: { ...config.messenger, appSecret: e.target.value } })}
                      placeholder="App Secret"
                      style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>{L('Instagram Token (if separate)', 'Instagram Token (আলাদা হলে দিন)')}</label>
                    <input
                      type="password"
                      value={config.instagram.accessToken || ''}
                      onChange={(e) => setConfig({ ...config, instagram: { ...config.instagram, accessToken: e.target.value } })}
                      placeholder={L('Leave blank to reuse Page Token', 'ফাঁকা রাখলে FB Page Token ব্যবহার হবে')}
                      style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                    />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={config.messenger.aiAutoReply !== false} onChange={(e) => setConfig({ ...config, messenger: { ...config.messenger, aiAutoReply: e.target.checked } })} />
                    <span>{L('Messenger AI Auto-Reply', 'Messenger AI Auto-Reply')}</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={config.instagram.aiAutoReply !== false} onChange={(e) => setConfig({ ...config, instagram: { ...config.instagram, aiAutoReply: e.target.checked } })} />
                    <span>{L('Instagram DM AI Auto-Reply', 'Instagram DM AI Auto-Reply')}</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                    <input type="checkbox" checked={Boolean(config.messenger.commentAutoDm)} onChange={(e) => setConfig({ ...config, messenger: { ...config.messenger, commentAutoDm: e.target.checked } })} />
                    <span>{L('Facebook Comment Auto-Reply', 'Facebook কমেন্ট অটো-রিপ্লাই')}</span>
                  </label>
                </div>
                <button type="button" disabled={setupBusy} onClick={handleMetaTest} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #3b82f6, #2563eb)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  {setupBusy ? L('Checking…', 'চেক হচ্ছে…') : L('Save & Verify Meta Token Health', 'সেভ ও Meta Token Health Check করুন')}
                </button>
              </div>
            )}

            {setupTab === 'ai' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#e2e8f0', cursor: 'pointer' }}>
                  <input type="checkbox" checked={config.autoPauseAiOnStaffReply !== false} onChange={(e) => setConfig({ ...config, autoPauseAiOnStaffReply: e.target.checked })} />
                  <span>{L('Automatically pause Saika AI in a chat when staff replies (Recommended)', 'স্টাফ নিজে রিপ্লাই দিলেই ওই চ্যাটে Saika AI অটো পজ হয়ে যাবে (Recommended)')}</span>
                </label>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>{L('Auto-resume Saika AI after staff inactivity (minutes; 0 = manual only)', 'স্টাফ চুপ থাকলে কত মিনিট পর Saika AI অটো চালু হবে (0 = ম্যানুয়াল)')}</label>
                  <input
                    type="number"
                    min={0}
                    max={1440}
                    value={config.staffTakeoverResumeMinutes ?? 30}
                    onChange={(e) => setConfig({ ...config, staffTakeoverResumeMinutes: Math.max(0, Number(e.target.value) || 0) })}
                    style={{ width: 120, padding: '7px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }}
                  />
                </div>

                {/* Saika Smart Fraud-Checked Auto-Approval (Chat/Message Orders Only!) */}
                <div style={{ padding: 12, borderRadius: 11, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(52,211,153,0.28)', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#6ee7b7' }}>
                    {L('Saika Fraud-Checked Auto-Approval (Chat Orders Only + BD 64-District Geo Fix)', 'Saika ফ্রড-চেকড অটো অর্ডার অ্যাপ্রুভাল (শুধু মেসেজ অর্ডার + ৬৪ জেলা অটো ঠিকানা ফিক্স)')}
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#e2e8f0', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={config.autoApprove?.enabled !== false}
                      onChange={(e) => setConfig({ ...config, autoApprove: { ...(config.autoApprove || {}), enabled: e.target.checked } })}
                    />
                    <span>{L('Auto-Approve verified chat orders when courier success rate & BD address pass', 'কুরিয়ার ফ্রড-চেক ও ঠিকানা ঠিক থাকলে মেসেজ অর্ডার অটো Approved (Confirmed) হবে')}</span>
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 3 }}>{L('Min Courier Success (%)', 'ন্যূনতম কুরিয়ার সাকসেস (%)')}</label>
                      <input
                        type="number"
                        min={50}
                        max={100}
                        value={config.autoApprove?.minCourierSuccessRate ?? 80}
                        onChange={(e) => setConfig({ ...config, autoApprove: { ...(config.autoApprove || {}), minCourierSuccessRate: Math.max(0, Math.min(100, Number(e.target.value) || 80)) } })}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 3 }}>{L('Max Auto-Approve Bill (৳)', 'সর্বোচ্চ অটো-অ্যাপ্রুভ বিল (৳)')}</label>
                      <input
                        type="number"
                        min={0}
                        max={100000}
                        value={config.autoApprove?.maxAutoApproveTotal ?? 3000}
                        onChange={(e) => setConfig({ ...config, autoApprove: { ...(config.autoApprove || {}), maxAutoApproveTotal: Math.max(0, Number(e.target.value) || 0) } })}
                        style={{ width: '100%', boxSizing: 'border-box', padding: '7px 9px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                      />
                    </div>
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: '#cbd5e1', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(config.autoApprove?.allowNewCustomerAutoApprove)}
                      onChange={(e) => setConfig({ ...config, autoApprove: { ...(config.autoApprove || {}), allowNewCustomerAutoApprove: e.target.checked } })}
                    />
                    <span>{L('Also auto-approve brand-new numbers (0 courier history) — leave OFF for safest review', 'একদম নতুন নম্বরও (০ কুরিয়ার হিস্ট্রি) অটো অ্যাপ্রুভ করবে — নিরাপদ রাখতে বন্ধ রাখুন')}</span>
                  </label>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>{L('Extra Saika AI Instructions (All Message Channels)', 'অতিরিক্ত Saika AI নির্দেশনা (সকল মেসেজ চ্যানেলের জন্য)')}</label>
                  <textarea
                    rows={4}
                    value={config.aiSystemPromptExtra || ''}
                    onChange={(e) => setConfig({ ...config, aiSystemPromptExtra: e.target.value })}
                    placeholder={L('e.g. Share promo code WELCOME5 if a customer asks for a discount…', 'যেমন: কোনো কাস্টমার ডিসকাউন্ট চাইলে WELCOME5 কুপন কোড শেয়ার করবে…')}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '9px 11px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12 }}
                  />
                </div>
                <button type="button" disabled={setupBusy} onClick={handleSaveConfig} style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #f6dc93, #d4af37)', color: '#090b12', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                  {setupBusy ? L('Saving…', 'সেভ হচ্ছে…') : L('Save AI & Staff Settings', 'AI ও স্টাফ সেটিংস সেভ করুন')}
                </button>
              </div>
            )}

            {setupTab === 'tiktok' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 10, background: 'rgba(0,242,234,0.08)', border: '1px solid rgba(45,212,191,0.28)', fontSize: 12, color: '#ccfbf1', lineHeight: 1.55 }}>
                  {L(
                    'Connect TikTok Business Messaging API so Saika AI auto-replies to TikTok DMs with live prices, photos, fraud check & order confirmation! Paste the Webhook URL below inside TikTok Business Developer Portal.',
                    'TikTok Business Messaging API কানেক্ট করলে Messenger/WhatsApp-এর মতো TikTok ইনবক্সেও Saika অটোমেটিক দাম, ছবি ও অর্ডার কনফার্ম করবে! নিচের Webhook URL-টি TikTok Business Portal-এ বসিয়ে দিন।'
                  )}
                </div>

                {webhooks?.tiktokUrl && (
                  <div style={{ padding: '9px 12px', borderRadius: 9, background: '#090b12', border: '1px solid rgba(255,255,255,0.1)', fontSize: 11.5, color: '#94a3b8', wordBreak: 'break-all' }}>
                    <strong style={{ color: '#5eead4' }}>TikTok Webhook URL:</strong> {webhooks.tiktokUrl}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: '#e2e8f0' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(config?.tiktok?.enabled)}
                      onChange={(e) => setConfig((c: any) => ({ ...c, tiktok: { ...(c?.tiktok || {}), enabled: e.target.checked } }))}
                    />
                    {L('Enable TikTok DM Channel', 'TikTok DM চালু করুন')}
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={config?.tiktok?.aiAutoReply !== false}
                      onChange={(e) => setConfig((c: any) => ({ ...c, tiktok: { ...(c?.tiktok || {}), aiAutoReply: e.target.checked } }))}
                    />
                    🤖 {L('Saika AI Auto-Reply on TikTok DMs', 'TikTok DM-এ Saika AI অটো-রিপ্লাই')}
                  </label>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>TikTok Business Account ID (`business_id`)</label>
                  <input
                    type="text"
                    value={config?.tiktok?.businessId || ''}
                    onChange={(e) => setConfig((c: any) => ({ ...c, tiktok: { ...(c?.tiktok || {}), businessId: e.target.value } }))}
                    placeholder="7xxxxxxxxxxxxxxx"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>TikTok Business Access Token</label>
                  <input
                    type="password"
                    value={config?.tiktok?.accessToken || ''}
                    onChange={(e) => setConfig((c: any) => ({ ...c, tiktok: { ...(c?.tiktok || {}), accessToken: e.target.value } }))}
                    placeholder="Paste TikTok Business API Access-Token"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Webhook App Secret (Optional HMAC Security)</label>
                  <input
                    type="password"
                    value={config?.tiktok?.appSecret || ''}
                    onChange={(e) => setConfig((c: any) => ({ ...c, tiktok: { ...(c?.tiktok || {}), appSecret: e.target.value } }))}
                    placeholder="Optional TikTok App Secret"
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    disabled={setupBusy}
                    onClick={handleTikTokTestConnect}
                    style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #00f2ea, #ff0050)', color: '#09090f', fontWeight: 900, fontSize: 12.5, cursor: 'pointer' }}
                  >
                    {setupBusy ? L('Verifying…', 'ভেরিফাই হচ্ছে…') : L('Verify & Connect TikTok DM', 'TikTok DM ভেরিফাই ও কানেক্ট করুন')}
                  </button>
                  <button
                    type="button"
                    disabled={setupBusy}
                    onClick={handleSaveConfig}
                    style={{ padding: '10px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.06)', color: '#e2e8f0', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
                  >
                    {L('Save Only', 'শুধু সেভ')}
                  </button>
                </div>
              </div>
            )}

            {setupTab === 'imo' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ padding: 12, borderRadius: 10, background: 'rgba(14,165,233,0.1)', border: '1px solid rgba(56,189,248,0.3)', fontSize: 12, color: '#bae6fd', lineHeight: 1.55 }}>
                  <strong>imo Android Webhook Bridge (Saika AI Auto-Reply):</strong> অফিসের Android ফোনে আসল imo অ্যাপ চালু রেখে Play Store-এর <strong>AutoResponder</strong> বা <strong>MacroDroid</strong> অ্যাপে নিচের Webhook URL বসিয়ে দিলেই Saika AI অটো-রিপ্লাই দেবে এবং সব imo চ্যাট এই ইনবক্সে সেভ হবে।
                </div>
                <div style={{ padding: 10, borderRadius: 9, background: '#090b12', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12, color: '#7dd3fc', wordBreak: 'break-all' }}>
                  <strong>imo Webhook URL:</strong> {typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/imo` : 'https://metrroma.com/api/webhooks/imo'}
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: '#e2e8f0' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={config?.imo?.enabled !== false}
                      onChange={(e) => setConfig((c: any) => ({ ...c, imo: { ...(c?.imo || {}), enabled: e.target.checked } }))}
                    />
                    <span>Enable imo Bridge</span>
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={config?.imo?.aiAutoReply !== false}
                      onChange={(e) => setConfig((c: any) => ({ ...c, imo: { ...(c?.imo || {}), aiAutoReply: e.target.checked } }))}
                    />
                    <span>Saika AI Auto-Reply on imo</span>
                  </label>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, color: '#94a3b8', marginBottom: 4 }}>Bridge Secret Key (Optional)</label>
                  <input
                    type="text"
                    placeholder="Optional secret (pass as ?secret=... or x-imo-secret header)"
                    value={config?.imo?.bridgeSecret || ''}
                    onChange={(e) => setConfig((c: any) => ({ ...c, imo: { ...(c?.imo || {}), bridgeSecret: e.target.value } }))}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }}
                  />
                </div>
                <button
                  type="button"
                  disabled={setupBusy}
                  onClick={handleSaveConfig}
                  style={{ padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #0ea5e9, #0284c7)', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}
                >
                  {setupBusy ? 'Saving...' : '💾 Save imo Settings'}
                </button>
              </div>
            )}

            {setupTab === 'comments' && <CommentAutomationPanel />}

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
            <h3 style={{ margin: '0 0 6px', fontSize: 15.5, fontWeight: 800, color: '#fff' }}>{L('Live Channel Test Simulator', 'লাইভ চ্যানেল টেস্ট সিমুলেটর')}</h3>
            <p style={{ margin: '0 0 14px', fontSize: 12, color: '#94a3b8' }}>{L('Test incoming Messenger, Instagram, or Telegram messages, Saika AI Auto-Reply, and Staff Takeover without needing any token first.', 'কোনো Token ছাড়াই এখনই Messenger, Instagram বা Telegram-এর ইনকামিং মেসেজ, Saika AI Auto-Reply এবং Staff Takeover টেস্ট করে দেখুন!')}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                {(['messenger', 'instagram', 'telegram', 'tiktok'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setSimChannel(ch)}
                    style={{
                      padding: '8px 6px',
                      borderRadius: 9,
                      border: simChannel === ch ? `1px solid ${CHANNEL_META[ch].border}` : '1px solid rgba(255,255,255,0.1)',
                      background: simChannel === ch ? CHANNEL_META[ch].bg : 'rgba(255,255,255,0.03)',
                      color: simChannel === ch ? '#fff' : '#94a3b8',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <ChannelLogo channel={ch} size={16} />
                    <span>{CHANNEL_META[ch].label}</span>
                  </button>
                ))}
              </div>
              <input type="text" value={simName} onChange={(e) => setSimName(e.target.value)} placeholder={L('Customer Name', 'কাস্টমারের নাম')} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5 }} />
              <textarea rows={3} value={simText} onChange={(e) => setSimText(e.target.value)} placeholder={L('Type simulated customer message…', 'কাস্টমারের মেসেজ লিখুন…')} style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: '#090b12', color: '#fff', fontSize: 12.5, resize: 'none' }} />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setShowSimModal(false)} style={{ padding: '8px 14px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.14)', background: 'transparent', color: '#cbd5e1', fontSize: 12, cursor: 'pointer' }}>{L('Cancel', 'বাতিল')}</button>
                <button type="button" disabled={simBusy} onClick={handleRunSimulation} style={{ padding: '8px 16px', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg, #0ea5e9, #2563eb)', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>
                  {simBusy ? L('Sending…', 'পাঠানো হচ্ছে…') : L('Send Test Message', 'টেস্ট মেসেজ পাঠান')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <OmnichannelMarketingModal
        open={showMarketingModal}
        onClose={() => setShowMarketingModal(false)}
        isEn={isEn}
        catalogProducts={catalogProducts}
        onFlash={flash}
      />
    </div>
  );
}
