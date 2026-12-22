import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useStoreLanguage } from './language';
import './StaffEnterpriseHub.css';

type StaffMe = {
  username?: string;
  name?: string;
  role?: string;
  permissions?: Record<string, any>;
};

type Props = {
  me?: StaffMe | null;
  onOpenOrder?: (orderId: string) => void;
};

type HubTab = 'queue' | 'leaderboard' | 'payroll' | 'packing' | 'ops' | 'security';

function getAdminToken(): string {
  try {
    return localStorage.getItem('dot_admin') || localStorage.getItem('dot_admin_token') || '';
  } catch {
    return '';
  }
}

async function hubFetch(path: string, opts: RequestInit = {}) {
  const token = getAdminToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['x-admin-token'] = token;
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

const fmtTk = (n: number | undefined | null) =>
  `৳${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

const fmtDuration = (mins: number) => {
  const m = Math.max(0, Math.round(Number(mins || 0)));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d}d ${rh}h` : `${d}d`;
};

const currentMonthStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const todayDateStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/* Crisp Minimal SVG Icons */
const Ico = {
  command: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2L2 7l10 5 10-5-10-5z" /><path d="M2 17l10 5 10-5" /><path d="M2 12l10 5 10-5" />
    </svg>
  ),
  queue: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
    </svg>
  ),
  trophy: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" /><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" /><path d="M4 22h16" /><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" /><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" /><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  ),
  wallet: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-5" /><path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
    </svg>
  ),
  box: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /><polyline points="3.27 6.96 12 12.01 20.73 6.96" /><line x1="12" y1="22.08" x2="12" y2="12" />
    </svg>
  ),
  clipboard: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" />
    </svg>
  ),
  shield: (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  ),
  coffee: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 8h1a4 4 0 1 1 0 8h-1" /><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" /><line x1="6" y1="2" x2="6" y2="4" /><line x1="10" y1="2" x2="10" y2="4" /><line x1="14" y1="2" x2="14" y2="4" />
    </svg>
  ),
  refresh: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </svg>
  ),
  phone: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  ),
  check: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  pause: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" />
    </svg>
  ),
  bell: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  ),
  msg: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  ),
  plus: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  ),
  ext: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" />
    </svg>
  ),
  sparkle: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" />
    </svg>
  ),
  truck: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1" y="3" width="15" height="13" /><polygon points="16 8 20 8 23 11 23 16 16 16 16 8" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" />
    </svg>
  ),
  alert: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  ),
  printer: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 6 2 18 2 18 9" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" />
    </svg>
  ),
  settings: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  lock: (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  copy: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  ),
  send: (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  ),
  zap: (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  ),
};

export function StaffEnterpriseHub({ me, onOpenOrder }: Props) {
  const adminLang = useStoreLanguage();
  const isBn = adminLang === 'bn';
  const L = (en: string, bn: string) => (isBn ? bn : en);

  const isBoss = me?.role === 'owner' || me?.role === 'manager';

  const DEPT_LABELS: Record<string, string> = {
    telesales: L('Telesales Agent', 'টেলিসেলস এজেন্ট'),
    chat_support: L('Chat Support', 'চ্যাট সাপোর্ট'),
    packing: L('Warehouse & Packing', 'প্যাকিং ও ডিসপ্যাচ'),
    accounts: L('Accounts & Finance', 'অ্যাকাউন্টস ও ফাইন্যান্স'),
    manager: L('Team Manager', 'টিম ম্যানেজার'),
  };

  const [tab, setTab] = useState<HubTab>('queue');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [workspace, setWorkspace] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);

  const [range, setRange] = useState<'today' | '7d' | '30d'>('today');
  const [month, setMonth] = useState<string>(currentMonthStr());

  const [breakReason, setBreakReason] = useState('Prayer / Lunch');
  const [busyAction, setBusyAction] = useState('');

  // Modals
  const [scriptModalOrder, setScriptModalOrder] = useState<any>(null);
  const [customScriptText, setCustomScriptText] = useState('');
  const [upsellOrder, setUpsellOrder] = useState<any>(null);
  const [upsellItemName, setUpsellItemName] = useState('');
  const [upsellAmount, setUpsellAmount] = useState('');

  const [cbModalOrder, setCbModalOrder] = useState<any>(null);
  const [cbManualId, setCbManualId] = useState('');
  const [cbTime, setCbTime] = useState('');
  const [cbNote, setCbNote] = useState('');

  const [scanOrderId, setScanOrderId] = useState('');
  const [packNote, setPackNote] = useState('');

  const [editProfileRow, setEditProfileRow] = useState<any>(null);
  const [profileForm, setProfileForm] = useState<any>({});
  const [applyDeptPreset, setApplyDeptPreset] = useState(true);
  const [payslipRow, setPayslipRow] = useState<any>(null);

  const [advUser, setAdvUser] = useState('');
  const [advType, setAdvType] = useState<'advance' | 'bonus' | 'deduction'>('advance');
  const [advAmount, setAdvAmount] = useState('');
  const [advNote, setAdvNote] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskPriority, setTaskPriority] = useState<'high' | 'medium' | 'low'>('high');
  const [taskDue, setTaskDue] = useState('');

  const [leaveStart, setLeaveStart] = useState(todayDateStr());
  const [leaveEnd, setLeaveEnd] = useState(todayDateStr());
  const [leaveType, setLeaveType] = useState('Casual Leave');
  const [leaveReason, setLeaveReason] = useState('');

  const [newScriptTitle, setNewScriptTitle] = useState('');
  const [newScriptCat, setNewScriptCat] = useState('upsell');
  const [newScriptText, setNewScriptText] = useState('');

  const [slaDraft, setSlaDraft] = useState<any>(null);
  const [secDraft, setSecDraft] = useState<any>(null);
  const [newAllowedIp, setNewAllowedIp] = useState('');

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  }, []);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const ws = await hubFetch('/api/admin/staff-hub/my-workspace');
        setWorkspace(ws);
        if (ws?.me?.isBoss || isBoss) {
          const ov = await hubFetch(
            `/api/admin/staff-hub/overview?range=${encodeURIComponent(range)}&month=${encodeURIComponent(month)}`
          );
          setOverview(ov);
          setSlaDraft((prev: any) => prev || ov.slaConfig);
          setSecDraft((prev: any) => prev || ov.securityConfig);
          if (!advUser && ov?.payroll?.rows?.[0]?.username) setAdvUser(ov.payroll.rows[0].username);
          if (!taskAssignee && ov?.payroll?.rows?.[0]?.username) setTaskAssignee(ov.payroll.rows[0].username);
        }
      } catch (err: any) {
        showToast(err?.message || L('Failed to load workspace data', 'ডাটা লোড করতে সমস্যা হয়েছে'), 'err');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isBoss, range, month, showToast]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    const t = setInterval(() => loadAll(true), 45000);
    return () => clearInterval(t);
  }, [loadAll]);

  // ==================== HANDLERS ====================

  const handleBreakToggle = async (action: 'start' | 'end') => {
    setBusyAction('break');
    try {
      const res = await hubFetch('/api/admin/staff-hub/break', {
        method: 'POST',
        body: JSON.stringify({ action, reason: breakReason }),
      });
      showToast(
        action === 'start'
          ? L(
              `Break started (${breakReason}) — auto-assignment paused.`,
              `ব্রেক মোড চালু হয়েছে (${breakReason}) — নতুন অর্ডার অটো-অ্যাসাইন বন্ধ থাকবে।`
            )
          : L(
              `Back to work! Today's total break: ${res.todayBreakMinutes}m.`,
              `কাজে ফিরেছেন! আজকের মোট ব্রেক: ${res.todayBreakMinutes} মিনিট।`
            )
      );
      await loadAll(true);
    } catch (e: any) {
      showToast(e.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleQuickOrderStatus = async (orderId: string, status: string) => {
    setBusyAction(`ord_${orderId}`);
    try {
      await hubFetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(L(`Order #${orderId} updated to ${status.toUpperCase()}`, `অর্ডার #${orderId} → ${status.toUpperCase()} আপডেট হয়েছে`));
      await loadAll(true);
    } catch (e: any) {
      showToast(e.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleScheduleCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    const oid = cbModalOrder?.id || cbManualId.trim();
    if (!oid || !cbTime) return;
    setBusyAction('cb_save');
    try {
      await hubFetch('/api/admin/staff-hub/callbacks', {
        method: 'POST',
        body: JSON.stringify({ orderId: oid, callbackAt: cbTime, note: cbNote }),
      });
      showToast(L(`Call-back alarm set for #${oid}`, `অর্ডার #${oid}-এর কল-ব্যাক অ্যালার্ম সেট হয়েছে`));
      setCbModalOrder(null);
      setCbManualId('');
      setCbTime('');
      setCbNote('');
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleMarkCallbackDone = async (id: string) => {
    setBusyAction(`cb_${id}`);
    try {
      await hubFetch(`/api/admin/staff-hub/callbacks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'done' }),
      });
      showToast(L('Call-back marked complete', 'কল-ব্যাক সম্পন্ন মার্ক হয়েছে'));
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleSendScriptWhatsApp = async (orderId: string, text: string) => {
    if (!orderId || !text.trim()) return;
    setBusyAction('send_script');
    try {
      const r = await hubFetch('/api/admin/staff-hub/send-script', {
        method: 'POST',
        body: JSON.stringify({ orderId, text }),
      });
      if (r.ok) {
        showToast(L(`WhatsApp sent to #${orderId}`, `অর্ডার #${orderId}-এ WhatsApp পাঠানো হয়েছে`));
        setScriptModalOrder(null);
      } else {
        showToast(r.error || L('WhatsApp send failed — check connection', 'WhatsApp পাঠানো যায়নি'), 'err');
      }
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleRecordUpsell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upsellOrder || !upsellItemName.trim() || Number(upsellAmount) <= 0) return;
    setBusyAction('upsell');
    try {
      const r = await hubFetch('/api/admin/staff-hub/upsell', {
        method: 'POST',
        body: JSON.stringify({
          orderId: upsellOrder.id,
          addedItemName: upsellItemName.trim(),
          addedAmount: Number(upsellAmount),
        }),
      });
      showToast(
        L(
          `Upsell recorded! New total ${fmtTk(r.newTotal)} — bonus credited to payroll.`,
          `আপসেল সফল! নতুন বিল ${fmtTk(r.newTotal)} — পেরোলে বোনাস যুক্ত হয়েছে।`
        )
      );
      setUpsellOrder(null);
      setUpsellItemName('');
      setUpsellAmount('');
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handlePackOrder = async (orderId: string, note = '') => {
    const cleanId = orderId.trim();
    if (!cleanId) return;
    setBusyAction(`pack_${cleanId}`);
    try {
      const r = await hubFetch('/api/admin/staff-hub/pack-order', {
        method: 'POST',
        body: JSON.stringify({ orderId: cleanId, note }),
      });
      showToast(
        L(
          `Order #${r.packLog?.orderId} marked packed by ${r.packLog?.packedByName}`,
          `অর্ডার #${r.packLog?.orderId} প্যাকড মার্ক হয়েছে (প্যাকার: ${r.packLog?.packedByName})`
        )
      );
      setScanOrderId('');
      setPackNote('');
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleRunAiAudit = async (sendToOwnerWhatsApp: boolean) => {
    setBusyAction(sendToOwnerWhatsApp ? 'ai_wa' : 'ai_audit');
    try {
      const r = await hubFetch('/api/admin/staff-hub/ai-audit', {
        method: 'POST',
        body: JSON.stringify({ range, sendToOwnerWhatsApp }),
      });
      showToast(
        sendToOwnerWhatsApp
          ? r.whatsappSent
            ? L('Saika AI audit sent to Owner WhatsApp!', 'Saika AI রিপোর্ট মালিকের WhatsApp-এ পাঠানো হয়েছে!')
            : L('AI audit saved (Owner WhatsApp number not configured).', 'AI অডিট সেভ হয়েছে (মালিকের WhatsApp নম্বর পাওয়া যায়নি)।')
          : L('Saika AI Staff Audit complete!', 'Saika AI স্টাফ অডিট সম্পন্ন হয়েছে!')
      );
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleSaveStaffProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editProfileRow) return;
    setBusyAction('save_profile');
    try {
      await hubFetch('/api/admin/staff-hub/staff-profile', {
        method: 'POST',
        body: JSON.stringify({
          username: editProfileRow.username,
          profile: {
            department: profileForm.department,
            baseSalary: Number(profileForm.baseSalary || 0),
            deliveredCommission: Number(profileForm.deliveredCommission || 0),
            upsellBonusPercent: Number(profileForm.upsellBonusPercent || 0),
            dailyTargetBonus: Number(profileForm.dailyTargetBonus || 0),
            returnPenalty: Number(profileForm.returnPenalty || 0),
            returnPenaltyThresholdPct: Number(profileForm.returnPenaltyThresholdPct || 15),
            lateDeductionPerDay: Number(profileForm.lateDeductionPerDay || 0),
          },
          applyPreset: applyDeptPreset,
        }),
      });
      showToast(L(`${editProfileRow.name}'s payroll & department saved`, `${editProfileRow.name}-এর প্রোফাইল আপডেট হয়েছে`));
      setEditProfileRow(null);
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleAddAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advUser || Number(advAmount) <= 0) return;
    setBusyAction('add_adv');
    try {
      await hubFetch('/api/admin/staff-hub/advances', {
        method: 'POST',
        body: JSON.stringify({ username: advUser, month, type: advType, amount: Number(advAmount), note: advNote }),
      });
      showToast(L('Payroll ledger entry added', 'পেরোল লেজারে এন্ট্রি যুক্ত হয়েছে'));
      setAdvAmount('');
      setAdvNote('');
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleDeleteAdvance = async (id: string) => {
    setBusyAction(`del_adv_${id}`);
    try {
      await hubFetch(`/api/admin/staff-hub/advances/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showToast(L('Ledger entry removed', 'লেজার এন্ট্রি মুছে ফেলা হয়েছে'));
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !taskAssignee) return;
    setBusyAction('add_task');
    try {
      await hubFetch('/api/admin/staff-hub/tasks', {
        method: 'POST',
        body: JSON.stringify({ title: taskTitle.trim(), assignedTo: taskAssignee, priority: taskPriority, dueAt: taskDue || undefined }),
      });
      showToast(L('Task assigned', 'নতুন টাস্ক অ্যাসাইন হয়েছে'));
      setTaskTitle('');
      setTaskDue('');
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleToggleTask = async (id: string, nextStatus: string) => {
    setBusyAction(`tsk_${id}`);
    try {
      await hubFetch(`/api/admin/staff-hub/tasks/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleRequestLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveStart) return;
    setBusyAction('req_leave');
    try {
      await hubFetch('/api/admin/staff-hub/leaves', {
        method: 'POST',
        body: JSON.stringify({ startDate: leaveStart, endDate: leaveEnd || leaveStart, type: leaveType, reason: leaveReason }),
      });
      showToast(L('Leave request submitted', 'ছুটির আবেদন পাঠানো হয়েছে'));
      setLeaveReason('');
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleReviewLeave = async (id: string, status: 'approved' | 'rejected') => {
    setBusyAction(`lv_${id}`);
    try {
      await hubFetch(`/api/admin/staff-hub/leaves/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(
        status === 'approved'
          ? L('Leave approved — staff excluded from auto-assign on leave dates.', 'ছুটি অনুমোদিত হয়েছে!')
          : L('Leave request rejected', 'ছুটির আবেদন বাতিল করা হয়েছে')
      );
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleAddScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newScriptTitle.trim() || !newScriptText.trim()) return;
    setBusyAction('add_scr');
    try {
      await hubFetch('/api/admin/staff-hub/scripts', {
        method: 'POST',
        body: JSON.stringify({ title: newScriptTitle.trim(), category: newScriptCat, text: newScriptText.trim() }),
      });
      showToast(L('Sales script saved', 'নতুন সেলস স্ক্রিপ্ট সেভ হয়েছে'));
      setNewScriptTitle('');
      setNewScriptText('');
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleSaveSecurityConfig = async () => {
    setBusyAction('save_cfg');
    try {
      const r = await hubFetch('/api/admin/staff-hub/config', {
        method: 'POST',
        body: JSON.stringify({ slaConfig: slaDraft, securityConfig: secDraft }),
      });
      if (r?.slaConfig) setSlaDraft({ ...r.slaConfig });
      if (r?.securityConfig) setSecDraft({ ...r.securityConfig });
      showToast(L('SLA & Security settings saved', 'SLA ও সিকিউরিটি সেটিংস সেভ হয়েছে'));
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleRunSlaNow = async () => {
    setBusyAction('run_sla');
    try {
      const r = await hubFetch('/api/admin/staff-hub/run-sla-now', { method: 'POST' });
      showToast(
        L(
          `SLA check complete: ${r.checked || 0} checked, ${r.reassigned || 0} reassigned.`,
          `SLA চেক সম্পন্ন: ${r.checked || 0}টি চেকড, ${r.reassigned || 0}টি অটো-ট্রান্সফার হয়েছে।`
        )
      );
      await loadAll(true);
    } catch (err: any) {
      showToast(err.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handlePrintPayslip = (row: any) => {
    const p = row.payroll || {};
    const st = row.stats || {};
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Payslip - ${row.name} (${row.month})</title>
    <style>
      body{font-family:Inter,Segoe UI,Arial,sans-serif;padding:36px;color:#111;background:#fff;max-width:740px;margin:0 auto;}
      .hd{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #4c1d95;padding-bottom:14px;margin-bottom:20px;}
      h1{margin:0;font-size:21px;color:#1e1b4b;} .sub{color:#555;font-size:12.5px;}
      .meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#f5f3ff;padding:14px;border-radius:8px;margin-bottom:20px;font-size:13px;}
      table{width:100%;border-collapse:collapse;margin-bottom:20px;font-size:13.5px;}
      th,td{border:1px solid #e2e8f0;padding:10px 12px;text-align:left;} th{background:#f8fafc;color:#475569;}
      .r{text-align:right;font-weight:600;} .tot{background:#ecfdf5;font-size:15.5px;font-weight:800;}
      .ded{color:#b91c1c;} .earn{color:#047857;}
      .ft{display:flex;justify-content:space-between;margin-top:48px;font-size:12px;color:#555;}
      .sig{border-top:1px solid #333;padding-top:6px;width:180px;text-align:center;}
    </style></head><body>
    <div class="hd">
      <div><h1>MONTHLY SALARY PAYSLIP</h1><div class="sub">Month: ${row.month} · Generated ${new Date().toLocaleDateString('en-GB')}</div></div>
      <div style="text-align:right"><strong>${window.location.hostname}</strong><div class="sub">Delivered-Only Fair Payroll</div></div>
    </div>
    <div class="meta">
      <div><strong>Employee:</strong> ${row.name} (@${row.username})</div>
      <div><strong>Department:</strong> ${DEPT_LABELS[row.department] || row.department}</div>
      <div><strong>Delivered / Returned:</strong> ${st.delivered} Delivered / ${st.returned} Returned (${st.returnRatePct}%)</div>
      <div><strong>Attendance:</strong> ${st.daysPresent} Days · ${st.targetHitDays} Target Hits · ${st.lateDays} Late</div>
    </div>
    <table>
      <thead><tr><th>Earnings</th><th class="r">Amount</th><th>Deductions</th><th class="r">Amount</th></tr></thead>
      <tbody>
        <tr><td>Earned Base (${st.paidDays ?? st.daysPresent}/${st.workingDaysPerMonth ?? 26}d of ${fmtTk(p.baseSalary)})</td><td class="r earn">${fmtTk(p.earnedBaseSalary ?? p.baseSalary)}</td><td>Return Penalty</td><td class="r ded">${fmtTk(p.returnPenaltyTotal)}</td></tr>
        <tr><td>Delivered Commission (${st.delivered} × ${fmtTk(row.profile?.deliveredCommission)})</td><td class="r earn">${fmtTk(p.commissionEarned)}</td><td>Late Deduction (${st.lateDays}d)</td><td class="r ded">${fmtTk(p.lateDeductionTotal)}</td></tr>
        <tr><td>Upsell Bonus (${fmtTk(st.upsellRevenue)} sales)</td><td class="r earn">${fmtTk(p.upsellBonus)}</td><td>Salary Advance</td><td class="r ded">${fmtTk(p.advanceTaken)}</td></tr>
        <tr><td>Daily Target Bonus (${st.targetHitDays}d)</td><td class="r earn">${fmtTk(p.targetBonusTotal)}</td><td>Other Deduction</td><td class="r ded">${fmtTk(p.manualDeduction)}</td></tr>
        <tr><td>Extra Bonus</td><td class="r earn">${fmtTk(p.manualBonus)}</td><td></td><td></td></tr>
        <tr><td><strong>Gross Earnings</strong></td><td class="r earn"><strong>${fmtTk(p.grossPay)}</strong></td><td><strong>Total Deductions</strong></td><td class="r ded"><strong>${fmtTk(p.totalDeductions)}</strong></td></tr>
        <tr class="tot"><td colspan="3">NET PAYABLE SALARY</td><td class="r">${fmtTk(p.netPayable)}</td></tr>
      </tbody>
    </table>
    <div class="ft"><div class="sig">Employee Signature</div><div class="sig">Authorized Owner Signature</div></div>
    <script>window.onload=function(){window.print();};</script></body></html>`;
    const w = window.open('', '_blank', 'width=820,height=920');
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    } else {
      showToast(L('Pop-up blocked — allow pop-ups to print PDF', 'পপ-আপ ব্লক করা আছে'), 'err');
    }
  };

  const hotPending = workspace?.queues?.hotPending || [];
  const callbacksDue = workspace?.queues?.callbacksDue || [];
  const failedDeliveryRescue = workspace?.queues?.failedDeliveryRescue || [];
  const packQueue = workspace?.queues?.packQueue || [];
  const dueCallbacks = useMemo(() => callbacksDue.filter((c: any) => c.isDueNow), [callbacksDue]);
  const slaBreachedCount = useMemo(() => hotPending.filter((o: any) => o.slaBreached).length, [hotPending]);

  const activeBreak = workspace?.breakState?.activeBreak;
  const todayBreakMin = workspace?.breakState?.todayBreakMinutes || 0;
  const maxBreakMin = workspace?.breakState?.maxBreakMinutes || 45;
  const scriptsList = workspace?.scripts || overview?.scripts || [];

  const renderScriptWithOrder = (tpl: string, ord: any) => {
    if (!ord) return tpl;
    return tpl
      .replace(/\{name\}/gi, ord.customerName || 'সম্মানিত কাস্টমার')
      .replace(/\{order_id\}/gi, ord.id || '')
      .replace(/\{total\}/gi, String(ord.total || 0));
  };

  const tabs: { id: HubTab; label: string; icon: React.ReactNode; bossOnly?: boolean; badge?: number }[] = [
    { id: 'queue', label: L('Priority Queue', 'প্রায়োরিটি কিউ'), icon: Ico.queue, badge: hotPending.length + dueCallbacks.length },
    { id: 'leaderboard', label: L('Leaderboard & AI Audit', 'লিডারবোর্ড ও AI অডিট'), icon: Ico.trophy, bossOnly: true },
    { id: 'payroll', label: L('Payroll & Payslip', 'অটো পেরোল ও পে-স্লিপ'), icon: Ico.wallet, bossOnly: true },
    { id: 'packing', label: L('Packing Desk', 'প্যাকিং ডেস্ক'), icon: Ico.box, badge: packQueue.length },
    { id: 'ops', label: L('Tasks, Leaves & Scripts', 'টাস্ক, ছুটি ও স্ক্রিপ্ট'), icon: Ico.clipboard, badge: (workspace?.myTasks || []).filter((t: any) => t.status !== 'done').length },
    { id: 'security', label: L('SLA & Security Shield', 'SLA ও সিকিউরিটি শিল্ড'), icon: Ico.shield, bossOnly: true },
  ];

  if (loading && !workspace) {
    return (
      <div className="sh-root">
        <div className="sh-panel" style={{ padding: 48, alignItems: 'center', color: '#8b8fa3' }}>
          {L('Loading Staff Command Center...', 'Staff Command Center লোড হচ্ছে...')}
        </div>
      </div>
    );
  }

  return (
    <div className="sh-root">
      {/* Toast */}
      {toast && <div className={`sh-toast ${toast.type}`}>{toast.text}</div>}

      {/* Executive Header */}
      <div className="sh-header">
        <div className="sh-header-left">
          <div className="sh-logo-badge">{Ico.command}</div>
          <div style={{ minWidth: 0 }}>
            <div className="sh-title-row">
              <h1 className="sh-title">{L('Staff Command Center', 'স্টাফ কমান্ড সেন্টার')}</h1>
              <span className="sh-badge violet">
                {workspace?.me?.name || me?.name || 'Admin'} · {workspace?.me?.role || me?.role}
              </span>
              {workspace?.me?.phoneMasked && (
                <span className="sh-badge sky">
                  {Ico.lock} {L('Masked Phone Shield', 'মাস্কড ফোন শিল্ড')}
                </span>
              )}
            </div>
            <div className="sh-sub">
              <span>{L(`SLA ${workspace?.slaConfig?.orderSlaMinutes || 15}m Auto-Transfer`, `SLA ${workspace?.slaConfig?.orderSlaMinutes || 15} মি. অটো-ট্রান্সফার`)}</span>
              <span>·</span>
              <span>{L('Delivered-Only Payroll', 'ডেলিভারড-অনলি পেরোল')}</span>
              <span>·</span>
              <span>IP: <code>{workspace?.me?.currentIp || '-'}</code></span>
            </div>
          </div>
        </div>

        <div className="sh-header-right">
          <div className={`sh-break-pill ${todayBreakMin > maxBreakMin ? 'over' : ''}`}>
            {Ico.coffee}
            <span>
              {L('Break', 'ব্রেক')}: <strong>{todayBreakMin}</strong> / {maxBreakMin}m
            </span>
          </div>

          {activeBreak ? (
            <button type="button" disabled={busyAction === 'break'} onClick={() => handleBreakToggle('end')} className="sh-btn emerald">
              {Ico.check} {L(`Resume Work (${activeBreak.reason})`, `ব্রেক শেষ করুন (${activeBreak.reason})`)}
            </button>
          ) : (
            <div className="sh-break-group">
              <select value={breakReason} onChange={(e) => setBreakReason(e.target.value)} className="sh-break-select">
                <option value="Prayer">{L('Prayer', 'নামাজ')}</option>
                <option value="Lunch">{L('Lunch', 'লাঞ্চ')}</option>
                <option value="Prayer / Lunch">{L('Prayer / Lunch', 'নামাজ / লাঞ্চ')}</option>
                <option value="Tea / Rest">{L('Tea / Rest', 'চা / বিশ্রাম')}</option>
                <option value="Urgent">{L('Urgent', 'জরুরি কাজ')}</option>
              </select>
              <button type="button" disabled={busyAction === 'break'} onClick={() => handleBreakToggle('start')} className="sh-btn sm soft-violet">
                {Ico.coffee} {L('Take Break', 'ব্রেক নিন')}
              </button>
            </div>
          )}

          <button type="button" onClick={() => loadAll(false)} className="sh-btn ghost icon" title={L('Refresh', 'রিফ্রেশ')}>
            {Ico.refresh}
          </button>
        </div>
      </div>

      {/* 4-Card Executive KPI Strip */}
      <div className="sh-kpi-grid">
        <div className="sh-kpi-card" onClick={() => setTab('queue')} style={{ cursor: 'pointer' }}>
          <div>
            <div className="sh-kpi-label">{L('Hot Pending Orders', 'হট পেন্ডিং অর্ডার')}</div>
            <div className="sh-kpi-val">{hotPending.length}</div>
            <div className="sh-kpi-meta" style={{ color: slaBreachedCount > 0 ? '#f87171' : '#6ee7b7' }}>
              {slaBreachedCount > 0
                ? L(`${slaBreachedCount} SLA overdue`, `${slaBreachedCount}টি SLA ওভারডিউ`)
                : L('All within SLA limit', 'সবগুলো SLA সীমায় আছে')}
            </div>
          </div>
          <div className="sh-kpi-ico rose">{Ico.alert}</div>
        </div>

        <div className="sh-kpi-card" onClick={() => setTab('queue')} style={{ cursor: 'pointer' }}>
          <div>
            <div className="sh-kpi-label">{L('Delivery Rescue / Hold', 'ডেলিভারি রেসকিউ / হোল্ড')}</div>
            <div className="sh-kpi-val">{failedDeliveryRescue.length}</div>
            <div className="sh-kpi-meta">{L('Needs customer follow-up', 'রাইডার হোল্ড / ফলো-আপ')}</div>
          </div>
          <div className="sh-kpi-ico sky">{Ico.truck}</div>
        </div>

        <div className="sh-kpi-card" onClick={() => setTab('packing')} style={{ cursor: 'pointer' }}>
          <div>
            <div className="sh-kpi-label">{L('Ready to Pack', 'প্যাকিং বাকি')}</div>
            <div className="sh-kpi-val">{packQueue.length}</div>
            <div className="sh-kpi-meta">{L('Confirmed warehouse queue', 'কনফার্মড ওয়্যারহাউস কিউ')}</div>
          </div>
          <div className="sh-kpi-ico violet">{Ico.box}</div>
        </div>

        <div className="sh-kpi-card" onClick={() => setTab(isBoss ? 'payroll' : 'queue')} style={{ cursor: 'pointer' }}>
          <div>
            <div className="sh-kpi-label">
              {isBoss ? L(`Payroll (${month})`, `পেরোল (${month})`) : L('My Live Net Pay', 'আমার চলতি মাসের আয়')}
            </div>
            <div className="sh-kpi-val">
              {isBoss
                ? fmtTk(overview?.payroll?.totalPayrollLiability)
                : fmtTk(workspace?.myPayroll?.payroll?.netPayable)}
            </div>
            <div className="sh-kpi-meta">
              {isBoss
                ? L(`${overview?.payroll?.totalDelivered || 0} delivered · ${callbacksDue.length} call-backs`, `${overview?.payroll?.totalDelivered || 0} ডেলিভারড · ${callbacksDue.length} কল-ব্যাক`)
                : L(`${callbacksDue.length} scheduled call-backs`, `${callbacksDue.length}টি কল-ব্যাক শিডিউল`)}
            </div>
          </div>
          <div className="sh-kpi-ico emerald">{Ico.wallet}</div>
        </div>
      </div>

      {/* Live Call-Back Alarm Bar */}
      {dueCallbacks.length > 0 && (
        <div className="sh-alarm-bar">
          <div className="sh-alarm-text">
            {Ico.bell}
            <span>
              {L(
                `Call-Back Alarm: ${dueCallbacks.length} customer(s) due now — ${dueCallbacks[0].customerName} (#${dueCallbacks[0].orderId})`,
                `কল-ব্যাক অ্যালার্ম: এখন ${dueCallbacks.length} জনকে কল দেওয়ার সময় — ${dueCallbacks[0].customerName} (#${dueCallbacks[0].orderId})`
              )}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onOpenOrder && (
              <button type="button" onClick={() => onOpenOrder(dueCallbacks[0].orderId)} className="sh-btn sm primary">
                {Ico.ext} {L('Open Order', 'অর্ডার খুলুন')}
              </button>
            )}
            <button type="button" onClick={() => handleMarkCallbackDone(dueCallbacks[0].id)} className="sh-btn sm emerald">
              {Ico.check} {L('Mark Called', 'কল দিয়েছি')}
            </button>
          </div>
        </div>
      )}

      {/* Segmented Navigation Bar */}
      <div className="sh-tabs-wrap">
        {tabs
          .filter((t) => !t.bossOnly || isBoss)
          .map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`sh-tab ${tab === t.id ? 'active' : ''}`}>
              {t.icon}
              <span>{t.label}</span>
              {typeof t.badge === 'number' && t.badge > 0 && <span className="sh-tab-count">{t.badge}</span>}
            </button>
          ))}
      </div>

      {/* ==================== TAB 1: SMART PRIORITY QUEUE ==================== */}
      {tab === 'queue' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Personal Earnings Breakdown Strip for Staff */}
          {workspace?.myPayroll && (
            <div className="sh-earn-strip">
              <div>
                <div style={{ fontSize: 12, color: '#6ee7b7', fontWeight: 600 }}>
                  {L(`My Live Monthly Earnings (${workspace.myPayroll.month})`, `আমার চলতি মাসের লাইভ আয় (${workspace.myPayroll.month})`)}
                </div>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                  {fmtTk(workspace.myPayroll.payroll.netPayable)}{' '}
                  <span style={{ fontSize: 12.5, fontWeight: 500, color: '#8b8fa3' }}>{L('Net Payable', 'নেট প্রাপ্য')}</span>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12.5 }}>
                <div><span style={{ color: '#8b8fa3' }}>{L('Base', 'বেসিক')}:</span> <strong>{fmtTk(workspace.myPayroll.payroll.baseSalary)}</strong></div>
                <div><span style={{ color: '#8b8fa3' }}>{L('Delivered Comm.', 'ডেলিভারড কমিশন')}:</span> <strong style={{ color: '#34d399' }}>+{fmtTk(workspace.myPayroll.payroll.commissionEarned)}</strong></div>
                <div><span style={{ color: '#8b8fa3' }}>{L('Upsell', 'আপসেল')}:</span> <strong style={{ color: '#c4b5fd' }}>+{fmtTk(workspace.myPayroll.payroll.upsellBonus)}</strong></div>
                <div><span style={{ color: '#8b8fa3' }}>{L('Target', 'টার্গেট')}:</span> <strong style={{ color: '#7dd3fc' }}>+{fmtTk(workspace.myPayroll.payroll.targetBonusTotal)}</strong></div>
                <div><span style={{ color: '#8b8fa3' }}>{L('Deductions', 'কর্তন')}:</span> <strong style={{ color: '#fca5a5' }}>-{fmtTk(workspace.myPayroll.payroll.totalDeductions)}</strong></div>
              </div>
            </div>
          )}

          <div className="sh-queue-grid">
            {/* Column 1: Hot Pending Orders */}
            <div className="sh-panel">
              <div className="sh-panel-hd">
                <h3 className="sh-panel-title">
                  <span className="sh-dot rose" />
                  {L('Hot Pending Orders', 'হট পেন্ডিং অর্ডার')}
                  <span className="sh-badge rose">{hotPending.length}</span>
                </h3>
                <span style={{ fontSize: 11.5, color: '#7c8197' }}>SLA {workspace?.slaConfig?.orderSlaMinutes || 15}m</span>
              </div>

              <div className="sh-scroll-list">
                {hotPending.length === 0 ? (
                  <div className="sh-empty">
                    <div className="sh-empty-ico">{Ico.check}</div>
                    <div className="sh-empty-title">{L('All caught up!', 'সব অর্ডার ক্লিয়ার!')}</div>
                    <div className="sh-empty-sub">{L('No pending orders waiting for confirmation right now.', 'এই মুহূর্তে কোনো পেন্ডিং অর্ডার বাকি নেই।')}</div>
                  </div>
                ) : (
                  hotPending.map((o: any) => (
                    <div key={o.id} className={`sh-ord-card ${o.slaBreached ? 'breached' : 'fresh'}`}>
                      <div className="sh-ord-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <span className="sh-ord-id">#{o.id}</span>
                          <span className="sh-ord-name">{o.customerName}</span>
                        </div>
                        <span className={`sh-badge ${o.slaBreached ? 'rose' : o.slaRemainingMin <= 5 ? 'amber' : 'emerald'}`}>
                          {o.slaBreached
                            ? `${L('Overdue', 'SLA ওভার')} ${fmtDuration(o.elapsedMin)}`
                            : `${o.slaRemainingMin}m ${L('left', 'বাকি')}`}
                        </span>
                      </div>

                      <div className="sh-ord-meta">
                        <span className="sh-ord-phone">
                          {Ico.phone} {o.phone}
                          {o.phoneMasked && <span title="Masked">{Ico.lock}</span>}
                        </span>
                        <span className="sh-ord-price">{fmtTk(o.total)}</span>
                      </div>

                      <div className="sh-ord-items">{o.items}</div>
                      {o.address && <div className="sh-ord-addr">{o.address}</div>}

                      <div className="sh-ord-actions">
                        <button
                          type="button"
                          disabled={busyAction === `ord_${o.id}`}
                          onClick={() => handleQuickOrderStatus(o.id, 'confirmed')}
                          className="sh-btn sm emerald"
                        >
                          {Ico.check} {L('Confirm', 'কনফার্ম')}
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `ord_${o.id}`}
                          onClick={() => handleQuickOrderStatus(o.id, 'hold')}
                          className="sh-btn sm ghost"
                          title={L('Hold Order', 'হোল্ড')}
                        >
                          {Ico.pause} {L('Hold', 'হোল্ড')}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setCbModalOrder(o); setCbTime(''); setCbNote(''); }}
                          className="sh-btn sm ghost"
                          title={L('Schedule Call-Back', 'কল-ব্যাক')}
                        >
                          {Ico.bell}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setScriptModalOrder(o); setCustomScriptText(renderScriptWithOrder(scriptsList[0]?.text || '', o)); }}
                          className="sh-btn sm soft-emerald"
                          title={L('Send WhatsApp Script', 'WhatsApp স্ক্রিপ্ট')}
                        >
                          {Ico.msg}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setUpsellOrder(o); setUpsellItemName(''); setUpsellAmount(''); }}
                          className="sh-btn sm soft-violet"
                          title={L('Add Upsell', 'আপসেল যোগ')}
                        >
                          {Ico.plus} {L('Upsell', 'আপসেল')}
                        </button>
                        <span className="sh-spacer" />
                        {onOpenOrder && (
                          <button
                            type="button"
                            onClick={() => onOpenOrder(o.id)}
                            className="sh-btn sm ghost icon"
                            title={L('Open Full Order', 'অর্ডার খুলুন')}
                          >
                            {Ico.ext}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Column 2: Scheduled Call-Backs */}
            <div className="sh-panel">
              <div className="sh-panel-hd">
                <h3 className="sh-panel-title">
                  <span className="sh-dot amber" />
                  {L('Scheduled Call-Backs', 'নির্ধারিত কল-ব্যাক')}
                  <span className="sh-badge amber">{callbacksDue.length}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => { setCbModalOrder({ id: '' }); setCbManualId(''); setCbTime(''); setCbNote(''); }}
                  className="sh-btn sm soft-violet"
                >
                  {Ico.plus} {L('Add', 'যোগ')}
                </button>
              </div>

              <div className="sh-scroll-list">
                {callbacksDue.length === 0 ? (
                  <div className="sh-empty">
                    <div className="sh-empty-ico">{Ico.bell}</div>
                    <div className="sh-empty-title">{L('No call-backs scheduled', 'কোনো কল-ব্যাক শিডিউল নেই')}</div>
                    <div className="sh-empty-sub">
                      {L('Click the bell icon on any pending order to set an automatic reminder.', 'যেকোনো পেন্ডিং অর্ডারের বেল আইকনে ক্লিক করে কল-ব্যাক অ্যালার্ম সেট করুন।')}
                    </div>
                  </div>
                ) : (
                  callbacksDue.map((c: any) => (
                    <div key={c.id} className={`sh-ord-card ${c.isDueNow ? 'due' : ''}`}>
                      <div className="sh-ord-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <span className="sh-ord-id">#{c.orderId}</span>
                          <span className="sh-ord-name">{c.customerName}</span>
                        </div>
                        <span className={`sh-badge ${c.isDueNow ? 'amber' : 'slate'}`}>
                          {c.isDueNow
                            ? L('Due Now', 'এখন কল দিন')
                            : new Date(c.callbackAt).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                        </span>
                      </div>
                      <div className="sh-ord-meta">
                        <span className="sh-ord-phone">{Ico.phone} {c.phone}</span>
                      </div>
                      {c.note && <div className="sh-ord-items">{c.note}</div>}
                      <div className="sh-ord-actions">
                        <button type="button" onClick={() => handleMarkCallbackDone(c.id)} className="sh-btn sm emerald">
                          {Ico.check} {L('Done', 'সম্পন্ন')}
                        </button>
                        <span className="sh-spacer" />
                        {onOpenOrder && (
                          <button type="button" onClick={() => onOpenOrder(c.orderId)} className="sh-btn sm ghost">
                            {Ico.ext} {L('Order', 'অর্ডার')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Column 3: Delivery Rescue / Hold */}
            <div className="sh-panel">
              <div className="sh-panel-hd">
                <h3 className="sh-panel-title">
                  <span className="sh-dot sky" />
                  {L('Delivery Rescue & Hold', 'ডেলিভারি রেসকিউ / হোল্ড')}
                  <span className="sh-badge sky">{failedDeliveryRescue.length}</span>
                </h3>
              </div>

              <div className="sh-scroll-list">
                {failedDeliveryRescue.length === 0 ? (
                  <div className="sh-empty">
                    <div className="sh-empty-ico">{Ico.truck}</div>
                    <div className="sh-empty-title">{L('Zero delivery issues', 'কোনো ডেলিভারি সমস্যা নেই')}</div>
                    <div className="sh-empty-sub">{L('Orders on hold or flagged by courier riders appear here.', 'কুরিয়ার হোল্ড বা ডেলিভারি ফেইল্ড অর্ডার এখানে দেখাবে।')}</div>
                  </div>
                ) : (
                  failedDeliveryRescue.map((o: any) => (
                    <div key={o.id} className="sh-ord-card rescue">
                      <div className="sh-ord-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                          <span className="sh-ord-id">#{o.id}</span>
                          <span className="sh-ord-name">{o.customerName}</span>
                        </div>
                        <span className="sh-badge amber">{o.courierName || o.status}</span>
                      </div>
                      <div className="sh-ord-meta">
                        <span className="sh-ord-phone">{Ico.phone} {o.phone}</span>
                        <span className="sh-ord-price">{fmtTk(o.total)}</span>
                      </div>
                      {o.riderNote && <div className="sh-rider-note">{L('Rider Note', 'রাইডার নোট')}: {o.riderNote}</div>}
                      <div className="sh-ord-actions">
                        <button
                          type="button"
                          onClick={() => {
                            const rescueScr = scriptsList.find((s: any) => s.category === 'rescue') || scriptsList[0];
                            setScriptModalOrder(o);
                            setCustomScriptText(renderScriptWithOrder(rescueScr?.text || '', o));
                          }}
                          className="sh-btn sm soft-emerald"
                        >
                          {Ico.msg} {L('Rescue WhatsApp', 'রেসকিউ মেসেজ')}
                        </button>
                        <span className="sh-spacer" />
                        {onOpenOrder && (
                          <button type="button" onClick={() => onOpenOrder(o.id)} className="sh-btn sm ghost">
                            {Ico.ext} {L('Order', 'অর্ডার')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: LEADERBOARD & SAIKA AI AUDIT ==================== */}
      {tab === 'leaderboard' && isBoss && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="sh-panel">
            <div className="sh-panel-hd" style={{ flexWrap: 'wrap' }}>
              <div>
                <h3 className="sh-panel-title">
                  <span className="sh-dot violet" />
                  {L('Staff Quality Leaderboard (0–100 Weighted Score)', 'স্টাফ কোয়ালিটি লিডারবোর্ড (০–১০০ স্কোর)')}
                </h3>
                <div style={{ fontSize: 12, color: '#7c8197', marginTop: 4 }}>
                  {L(
                    'Delivery Success (40%) + Daily Target (25%) + SLA Speed (20%) + Productive Activity (15%)',
                    'ডেলিভারি সাকসেস (৪০%) + ডেইলি টার্গেট (২৫%) + SLA স্পিড (২০%) + প্রোডাক্টিভ অ্যাক্টিভিটি (১৫%)'
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(['today', '7d', '30d'] as const).map((r) => (
                  <button key={r} type="button" onClick={() => setRange(r)} className={`sh-btn sm ${range === r ? 'primary' : 'ghost'}`}>
                    {r === 'today' ? L('Today', 'আজ') : r === '7d' ? L('7 Days', '৭ দিন') : L('30 Days', '৩০ দিন')}
                  </button>
                ))}
                <button type="button" disabled={busyAction === 'ai_audit'} onClick={() => handleRunAiAudit(false)} className="sh-btn sm soft-violet">
                  {Ico.sparkle} {busyAction === 'ai_audit' ? L('Auditing...', 'চলছে...') : L('Run Saika AI Audit', 'AI অডিট চালান')}
                </button>
                <button type="button" disabled={busyAction === 'ai_wa'} onClick={() => handleRunAiAudit(true)} className="sh-btn sm emerald">
                  {Ico.send} {busyAction === 'ai_wa' ? L('Sending...', 'পাঠানো হচ্ছে...') : L('Send Boss Digest (WA)', 'মালিকের WhatsApp-এ পাঠান')}
                </button>
              </div>
            </div>

            <div className="sh-table-wrap">
              <table className="sh-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{L('Staff & Department', 'স্টাফ ও ডিপার্টমেন্ট')}</th>
                    <th>{L('Status', 'স্ট্যাটাস')}</th>
                    <th>{L('Quality Score', 'কোয়ালিটি স্কোর')}</th>
                    <th>{L('Delivery Rate', 'ডেলিভারি রেট')}</th>
                    <th>{L('Target / Handled', 'টার্গেট')}</th>
                    <th>{L('Active / Idle', 'অ্যাক্টিভ / আইডল')}</th>
                    <th>{L('Break / SLA Miss', 'ব্রেক / SLA মিস')}</th>
                    <th>{L('Upsell / Packed', 'আপসেল / প্যাকিং')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.leaderboard || []).length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: 36, textAlign: 'center', color: '#7c8197' }}>
                        {L('No staff accounts yet. Add staff under Work Inbox → Staff & Roles.', 'এখনো কোনো স্টাফ যুক্ত করা হয়নি। Work Inbox → Staff & Roles থেকে যোগ করুন।')}
                      </td>
                    </tr>
                  ) : (
                    (overview?.leaderboard || []).map((s: any) => {
                      const scoreColor = s.qualityScore >= 80 ? '#34d399' : s.qualityScore >= 60 ? '#fbbf24' : '#f87171';
                      const stClass =
                        s.status === 'active'
                          ? 'emerald'
                          : s.status === 'on_break'
                            ? 'amber'
                            : s.status === 'on_leave'
                              ? 'sky'
                              : 'slate';
                      const stLabel =
                        s.status === 'active'
                          ? L('Online', 'অনলাইন')
                          : s.status === 'on_break'
                            ? L('On Break', 'ব্রেকে')
                            : s.status === 'on_leave'
                              ? L('On Leave', 'ছুটিতে')
                              : s.status === 'idle'
                                ? L('Idle', 'আইডল')
                                : L('Offline', 'অফলাইন');
                      return (
                        <tr key={s.username}>
                          <td style={{ fontWeight: 700, color: s.rank <= 3 ? '#c4b5fd' : '#8b8fa3' }}>#{s.rank}</td>
                          <td>
                            <div style={{ fontWeight: 600, color: '#fff' }}>{s.name}</div>
                            <div style={{ fontSize: 11.5, color: '#7c8197' }}>@{s.username} · {DEPT_LABELS[s.department] || s.department}</div>
                          </td>
                          <td><span className={`sh-badge ${stClass}`}>{stLabel}</span></td>
                          <td>
                            <div style={{ fontWeight: 700, color: scoreColor, fontVariantNumeric: 'tabular-nums' }}>{s.qualityScore} / 100</div>
                            <div className="sh-score-bar">
                              <div style={{ width: `${s.qualityScore}%`, height: '100%', background: scoreColor, borderRadius: 99 }} />
                            </div>
                          </td>
                          <td style={{ fontWeight: 600 }}>{s.deliverySuccessRate != null ? `${s.deliverySuccessRate}%` : '—'}</td>
                          <td><strong>{s.handled}</strong> / {s.dailyTarget} <span style={{ color: '#7c8197' }}>({s.targetPct}%)</span></td>
                          <td style={{ fontSize: 12 }}>
                            <span style={{ color: '#6ee7b7' }}>{s.activeMinutes}m</span> · <span style={{ color: '#7c8197' }}>{s.idleMinutes}m idle</span>
                          </td>
                          <td style={{ fontSize: 12 }}>
                            <span style={{ color: s.breakOverLimit ? '#fca5a5' : '#cbd5e1' }}>{s.breakMinsToday}m</span>
                            {' · '}
                            <span style={{ color: s.todaySlaMisses > 0 ? '#fca5a5' : '#6ee7b7', fontWeight: 600 }}>SLA: {s.todaySlaMisses}</span>
                          </td>
                          <td style={{ fontSize: 12 }}>
                            <div style={{ color: '#c4b5fd', fontWeight: 600 }}>+{fmtTk(s.upsellToday)}</div>
                            <div style={{ color: '#7c8197' }}>{s.packedToday} packed</div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {(overview?.aiAudits || []).length > 0 && (
            <div className="sh-panel" style={{ borderColor: 'rgba(139, 92, 246, 0.3)' }}>
              <div className="sh-panel-hd">
                <h3 className="sh-panel-title">
                  <span className="sh-dot violet" />
                  {L('Latest Saika AI Supervisor Report', 'সর্বশেষ Saika AI সুপারভাইজার রিপোর্ট')}
                </h3>
                <span style={{ fontSize: 11.5, color: '#7c8197' }}>
                  {new Date(overview.aiAudits[0].at).toLocaleString('en-GB')}
                </span>
              </div>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5, lineHeight: 1.7, color: '#e2e8f0', background: '#171524', padding: 16, borderRadius: 12 }}>
                {overview.aiAudits[0].overallSummaryBn || overview.aiAudits[0].summaryBn}
              </div>
              {(overview.aiAudits[0].redFlags || []).length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  {(overview.aiAudits[0].redFlags || []).map((rf: string, idx: number) => (
                    <span key={idx} className="sh-badge rose">{rf}</span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: AUTO PAYROLL & PAYSLIP ==================== */}
      {tab === 'payroll' && isBoss && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="sh-panel">
            <div className="sh-panel-hd" style={{ flexWrap: 'wrap' }}>
              <div>
                <h3 className="sh-panel-title">
                  <span className="sh-dot emerald" />
                  {L('Delivered-Only Auto Payroll', 'ডেলিভারড-অনলি অটো পেরোল')}
                </h3>
                <div style={{ fontSize: 12, color: '#7c8197', marginTop: 3 }}>
                  {L('Fair commission credited strictly on delivered parcels + upsell & target bonuses minus excess returns and advances.', 'শুধু ডেলিভারড অর্ডারেই কমিশন + আপসেল/টার্গেট বোনাস – অতিরিক্ত রিটার্ন ও অগ্রিম কর্তন।')}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 165, height: 36, padding: '0 10px', fontSize: 13 }} />
              </div>
            </div>

            <div className="sh-table-wrap">
              <table className="sh-table">
                <thead>
                  <tr>
                    <th>{L('Employee', 'স্টাফ')}</th>
                    <th>{L('Base Salary', 'বেসিক')}</th>
                    <th>{L('Delivered Comm.', 'ডেলিভারড কমিশন')}</th>
                    <th>{L('Upsell & Target', 'আপসেল ও টার্গেট')}</th>
                    <th>{L('Return / Late', 'রিটার্ন / লেট')}</th>
                    <th>{L('Advance / Bonus', 'অগ্রিম / বোনাস')}</th>
                    <th>{L('Net Payable', 'নেট প্রাপ্য')}</th>
                    <th>{L('Actions', 'অ্যাকশন')}</th>
                  </tr>
                </thead>
                <tbody>
                  {(overview?.payroll?.rows || []).length === 0 ? (
                    <tr><td colSpan={8} style={{ padding: 32, textAlign: 'center', color: '#7c8197' }}>{L('No staff found for payroll.', 'পেরোলের জন্য কোনো স্টাফ পাওয়া যায়নি।')}</td></tr>
                  ) : (
                    (overview?.payroll?.rows || []).map((row: any) => (
                      <tr key={row.username}>
                        <td>
                          <div style={{ fontWeight: 600, color: '#fff' }}>{row.name}</div>
                          <div style={{ fontSize: 11.5, color: '#7c8197' }}>{DEPT_LABELS[row.department] || row.department} · {row.stats.daysPresent}d</div>
                        </td>
                        <td style={{ fontWeight: 600 }}>
                          <div>{fmtTk(row.payroll.earnedBaseSalary ?? row.payroll.baseSalary)}</div>
                          <div style={{ fontSize: 11, color: '#7c8197' }}>
                            {L(`of ${fmtTk(row.payroll.baseSalary)} (${row.stats.paidDays ?? row.stats.daysPresent}/${row.stats.workingDaysPerMonth ?? 26}d)`, `মূল ${fmtTk(row.payroll.baseSalary)} (${row.stats.paidDays ?? row.stats.daysPresent}/${row.stats.workingDaysPerMonth ?? 26} দিন)`)}
                          </div>
                        </td>
                        <td>
                          <div style={{ color: '#6ee7b7', fontWeight: 600 }}>+{fmtTk(row.payroll.commissionEarned)}</div>
                          <div style={{ fontSize: 11.5, color: '#7c8197' }}>{row.stats.delivered} Del / {row.stats.returned} Ret ({row.stats.returnRatePct}%)</div>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <div style={{ color: '#c4b5fd' }}>Upsell: +{fmtTk(row.payroll.upsellBonus)}</div>
                          <div style={{ color: '#7dd3fc' }}>Target ({row.stats.targetHitDays}d): +{fmtTk(row.payroll.targetBonusTotal)}</div>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <div style={{ color: '#fca5a5' }}>Return: -{fmtTk(row.payroll.returnPenaltyTotal)}</div>
                          <div style={{ color: '#f87171' }}>Late ({row.stats.lateDays}d): -{fmtTk(row.payroll.lateDeductionTotal)}</div>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          <div style={{ color: '#fca5a5' }}>Adv: -{fmtTk(row.payroll.advanceTaken + row.payroll.manualDeduction)}</div>
                          <div style={{ color: '#6ee7b7' }}>Bonus: +{fmtTk(row.payroll.manualBonus)}</div>
                        </td>
                        <td style={{ fontSize: 15, fontWeight: 700, color: '#6ee7b7', fontVariantNumeric: 'tabular-nums' }}>
                          {fmtTk(row.payroll.netPayable)}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => { setEditProfileRow(row); setProfileForm({ ...row.profile }); setApplyDeptPreset(true); }}
                              className="sh-btn sm ghost"
                            >
                              {Ico.settings} {L('Edit', 'সেটিংস')}
                            </button>
                            <button type="button" onClick={() => setPayslipRow(row)} className="sh-btn sm primary">
                              {Ico.printer} {L('Payslip', 'পে-স্লিপ')}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Salary Advance / Bonus / Deduction Ledger */}
          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title">
                <span className="sh-dot sky" />
                {L('Salary Advances, Bonuses & Deductions Ledger', 'অগ্রিম বেতন, বোনাস ও কর্তন লেজার')}
              </h3>
            </div>
            <form onSubmit={handleAddAdvance} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 14 }}>
              <select value={advUser} onChange={(e) => setAdvUser(e.target.value)} required>
                <option value="">{L('Select Staff', 'স্টাফ সিলেক্ট করুন')}</option>
                {(overview?.payroll?.rows || []).map((r: any) => (
                  <option key={r.username} value={r.username}>{r.name} (@{r.username})</option>
                ))}
              </select>
              <select value={advType} onChange={(e) => setAdvType(e.target.value as any)}>
                <option value="advance">{L('Advance (-)', 'অগ্রিম বেতন (-)')}</option>
                <option value="bonus">{L('Extra Bonus (+)', 'অতিরিক্ত বোনাস (+)')}</option>
                <option value="deduction">{L('Deduction (-)', 'জরিমানা / কর্তন (-)')}</option>
              </select>
              <input type="number" min={1} placeholder={L('Amount (৳)', 'টাকার পরিমাণ (৳)')} value={advAmount} onChange={(e) => setAdvAmount(e.target.value)} required />
              <input type="text" placeholder={L('Reason / Note', 'কারণ / নোট')} value={advNote} onChange={(e) => setAdvNote(e.target.value)} />
              <button type="submit" disabled={busyAction === 'add_adv'} className="sh-btn primary">
                {Ico.plus} {L('Add Entry', 'যোগ করুন')}
              </button>
            </form>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
              {(overview?.advances || []).map((a: any) => (
                <div key={a.id} className="sh-row-card">
                  <div style={{ fontSize: 13 }}>
                    <strong style={{ color: '#fff' }}>{a.staffName}</strong>{' '}
                    <span className={`sh-badge ${a.type === 'bonus' ? 'emerald' : 'rose'}`} style={{ marginLeft: 6 }}>
                      {a.type === 'bonus' ? '+' : '-'}{fmtTk(a.amount)} · {a.type}
                    </span>{' '}
                    <span style={{ color: '#7c8197', marginLeft: 8, fontSize: 12 }}>{a.month} · {a.note || '—'}</span>
                  </div>
                  <button type="button" onClick={() => handleDeleteAdvance(a.id)} className="sh-btn sm soft-rose">
                    {L('Delete', 'মুছুন')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: WAREHOUSE PACKING DESK ==================== */}
      {tab === 'packing' && (
        <div className="sh-grid-2">
          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title">
                <span className="sh-dot violet" />
                {L('Barcode Scan & Quick Pack Desk', 'বারকোড স্ক্যান ও প্যাকিং ডেস্ক')}
              </h3>
              <span className="sh-badge violet">{packQueue.length} {L('pending', 'বাকি')}</span>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handlePackOrder(scanOrderId, packNote); }} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
              <input
                type="text"
                placeholder={L('Scan or type Order ID and press Enter...', 'অর্ডার আইডি স্ক্যান বা টাইপ করে Enter চাপুন...')}
                value={scanOrderId}
                onChange={(e) => setScanOrderId(e.target.value)}
                autoFocus
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input type="text" placeholder={L('Optional pack note (e.g. QC verified)', 'প্যাকিং নোট (ঐচ্ছিক)')} value={packNote} onChange={(e) => setPackNote(e.target.value)} />
                <button type="submit" disabled={!scanOrderId.trim()} className="sh-btn emerald">
                  {Ico.check} {L('Mark Packed', 'প্যাকড')}
                </button>
              </div>
            </form>

            <div className="sh-scroll-list" style={{ maxHeight: 420 }}>
              {packQueue.length === 0 ? (
                <div className="sh-empty">
                  <div className="sh-empty-ico">{Ico.box}</div>
                  <div className="sh-empty-title">{L('All confirmed orders packed!', 'সব কনফার্মড অর্ডার প্যাকড!')}</div>
                </div>
              ) : (
                packQueue.map((o: any) => (
                  <div key={o.id} className="sh-row-card">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="sh-ord-id">#{o.id}</span>
                        <strong style={{ fontSize: 13.5, color: '#fff' }}>{o.customerName}</strong>
                      </div>
                      <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>{o.items}</div>
                      <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 2 }}>{fmtTk(o.total)}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction === `pack_${o.id}`}
                      onClick={() => handlePackOrder(o.id)}
                      className="sh-btn sm emerald"
                    >
                      {Ico.box} {L('Pack', 'প্যাকড')}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title">
                <span className="sh-dot emerald" />
                {L('Packing Accountability Audit Log', 'প্যাকিং অ্যাকাউন্ট্যাবিলিটি লগ')}
              </h3>
            </div>
            <div className="sh-scroll-list" style={{ maxHeight: 540 }}>
              {(overview?.packLogs || workspace?.recentPackLogs || []).length === 0 ? (
                <div className="sh-empty">
                  <div className="sh-empty-ico">{Ico.clipboard}</div>
                  <div className="sh-empty-title">{L('No packing logs yet', 'এখনো কোনো প্যাকিং লগ নেই')}</div>
                </div>
              ) : (
                (overview?.packLogs || workspace?.recentPackLogs || []).map((p: any) => (
                  <div key={p.id} className="sh-row-card" style={{ alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="sh-ord-id">#{p.orderId}</span>
                        <span className="sh-badge emerald">{p.packedByName}</span>
                        <span style={{ fontSize: 11.5, color: '#7c8197' }}>{p.itemsCount} items</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>{p.itemsSummary}</div>
                      <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 3 }}>
                        {new Date(p.at).toLocaleString('en-GB')} {p.note ? `· ${p.note}` : ''}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: TASKS, LEAVES & SALES SCRIPTS ==================== */}
      {tab === 'ops' && (
        <div className="sh-grid-3">
          {/* Tasks */}
          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title"><span className="sh-dot violet" /> {L('Deadline Tasks', 'ডেডলাইন টাস্ক')}</h3>
            </div>
            {isBoss && (
              <form onSubmit={handleCreateTask} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                <input type="text" placeholder={L('Task title...', 'টাস্কের বিবরণ...')} value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} required />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <select value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} required>
                    <option value="">{L('Assign to...', 'স্টাফ...')}</option>
                    {(overview?.payroll?.rows || []).map((r: any) => (
                      <option key={r.username} value={r.username}>{r.name}</option>
                    ))}
                  </select>
                  <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as any)}>
                    <option value="high">High Priority</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <input type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} />
                <button type="submit" disabled={busyAction === 'add_task'} className="sh-btn sm primary">
                  {Ico.plus} {L('Assign Task', 'টাস্ক অ্যাসাইন করুন')}
                </button>
              </form>
            )}
            <div className="sh-scroll-list" style={{ maxHeight: 400 }}>
              {(isBoss ? (overview?.tasks || []) : (workspace?.myTasks || [])).map((t: any) => (
                <div key={t.id} className="sh-row-card">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13, color: t.status === 'done' ? '#6ee7b7' : '#fff', textDecoration: t.status === 'done' ? 'line-through' : 'none' }}>
                      {t.title}
                    </div>
                    <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 3 }}>
                      @{t.assignedTo} · {t.priority.toUpperCase()}
                    </div>
                  </div>
                  <button type="button" onClick={() => handleToggleTask(t.id, t.status === 'done' ? 'open' : 'done')} className="sh-btn sm ghost">
                    {t.status === 'done' ? L('Reopen', 'রি-ওপেন') : L('Done', 'সম্পন্ন')}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Leaves */}
          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title"><span className="sh-dot sky" /> {L('Leave Requests', 'ছুটির আবেদন')}</h3>
            </div>
            <form onSubmit={handleRequestLeave} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} required />
                <input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} required />
              </div>
              <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)}>
                <option value="Casual Leave">{L('Casual Leave', 'সাধারণ ছুটি')}</option>
                <option value="Sick Leave">{L('Sick Leave', 'অসুস্থতাজনিত ছুটি')}</option>
                <option value="Emergency">{L('Emergency', 'জরুরি ছুটি')}</option>
              </select>
              <input type="text" placeholder={L('Reason...', 'ছুটির কারণ...')} value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} />
              <button type="submit" disabled={busyAction === 'req_leave'} className="sh-btn sm primary">
                {L('Submit Leave Request', 'ছুটির আবেদন পাঠান')}
              </button>
            </form>
            <div className="sh-scroll-list" style={{ maxHeight: 360 }}>
              {(isBoss ? (overview?.leaves || []) : (workspace?.myLeaves || [])).map((l: any) => (
                <div key={l.id} className="sh-ord-card" style={{ paddingLeft: 14 }}>
                  <div className="sh-ord-top">
                    <strong style={{ fontSize: 13 }}>{l.staffName} · {l.days}d</strong>
                    <span className={`sh-badge ${l.status === 'approved' ? 'emerald' : l.status === 'rejected' ? 'rose' : 'amber'}`}>
                      {l.status}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 4 }}>
                    {l.startDate} → {l.endDate} ({l.type})
                  </div>
                  {isBoss && l.status === 'pending' && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 9 }}>
                      <button type="button" onClick={() => handleReviewLeave(l.id, 'approved')} className="sh-btn sm emerald">{L('Approve', 'অনুমোদন')}</button>
                      <button type="button" onClick={() => handleReviewLeave(l.id, 'rejected')} className="sh-btn sm soft-rose">{L('Reject', 'বাতিল')}</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Magic Bengali Sales Scripts */}
          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title"><span className="sh-dot emerald" /> {L('Magic Sales Scripts', 'ম্যাজিক সেলস স্ক্রিপ্ট')}</h3>
            </div>
            {isBoss && (
              <form onSubmit={handleAddScript} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 8 }}>
                  <input type="text" placeholder={L('Script title', 'শিরোনাম')} value={newScriptTitle} onChange={(e) => setNewScriptTitle(e.target.value)} required />
                  <select value={newScriptCat} onChange={(e) => setNewScriptCat(e.target.value)}>
                    <option value="upsell">Upsell</option>
                    <option value="objection">Objection</option>
                    <option value="rescue">Rescue</option>
                    <option value="followup">Follow-up</option>
                  </select>
                </div>
                <textarea rows={2} placeholder={L('Message ({name}, {order_id}, {total})', 'মেসেজ ({name}, {order_id}, {total})')} value={newScriptText} onChange={(e) => setNewScriptText(e.target.value)} required />
                <button type="submit" disabled={busyAction === 'add_scr'} className="sh-btn sm primary">
                  {Ico.plus} {L('Save Script', 'স্ক্রিপ্ট যোগ করুন')}
                </button>
              </form>
            )}
            <div className="sh-scroll-list" style={{ maxHeight: 380 }}>
              {scriptsList.map((s: any) => (
                <div key={s.id} className="sh-ord-card fresh">
                  <div className="sh-ord-top">
                    <strong style={{ fontSize: 13, color: '#fff' }}>{s.title}</strong>
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard?.writeText(s.text); showToast(L('Script copied', 'স্ক্রিপ্ট কপি হয়েছে')); }}
                      className="sh-btn sm ghost"
                    >
                      {Ico.copy} {L('Copy', 'কপি')}
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 5, lineHeight: 1.55 }}>{s.text}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 6: SLA & SECURITY SHIELD ==================== */}
      {tab === 'security' && isBoss && slaDraft && secDraft && (
        <div className="sh-grid-2">
          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title"><span className="sh-dot violet" /> {L('Smart SLA Auto-Reassignment', 'স্মার্ট SLA অটো-রিঅ্যাসাইনমেন্ট')}</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <label className="sh-check-row">
                <input type="checkbox" checked={!!slaDraft.enabled} onChange={(e) => setSlaDraft({ ...slaDraft, enabled: e.target.checked })} />
                <span>{L('Enable automatic SLA order transfer', 'অটোমেটিক SLA অর্ডার ট্রান্সফার চালু রাখুন')}</span>
              </label>
              <div>
                <span className="sh-field-label">{L('Max pending time before transfer (minutes)', 'পেন্ডিং থাকার সর্বোচ্চ সময় (মিনিট)')}</span>
                <input type="number" min={3} max={180} value={slaDraft.orderSlaMinutes || 15} onChange={(e) => setSlaDraft({ ...slaDraft, orderSlaMinutes: Number(e.target.value) })} />
              </div>
              <label className="sh-check-row">
                <input type="checkbox" checked={!!slaDraft.autoReassignOnTimeout} onChange={(e) => setSlaDraft({ ...slaDraft, autoReassignOnTimeout: e.target.checked })} />
                <span>{L('Auto-reassign to active staff on SLA timeout', 'সময় পার হলে অন্য অ্যাক্টিভ স্টাফকে দিন')}</span>
              </label>
              <label className="sh-check-row">
                <input type="checkbox" checked={!!slaDraft.autoReassignOnBreakOrOffline} onChange={(e) => setSlaDraft({ ...slaDraft, autoReassignOnBreakOrOffline: e.target.checked })} />
                <span>{L('Reassign when assigned staff goes on Break / Leave / Offline', 'স্টাফ ব্রেক / ছুটি / অফলাইনে থাকলে ট্রান্সফার করুন')}</span>
              </label>
              <label className="sh-check-row">
                <input type="checkbox" checked={!!slaDraft.notifyManagerOnBreach} onChange={(e) => setSlaDraft({ ...slaDraft, notifyManagerOnBreach: e.target.checked })} />
                <span>{L('Alert Owner/Manager on SLA breach', 'SLA মিস হলে মালিককে নোটিফিকেশন দিন')}</span>
              </label>
              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button type="button" disabled={busyAction === 'save_cfg'} onClick={handleSaveSecurityConfig} className="sh-btn primary">
                  {L('Save SLA Settings', 'সেটিংস সেভ করুন')}
                </button>
                <button type="button" disabled={busyAction === 'run_sla'} onClick={handleRunSlaNow} className="sh-btn ghost">
                  {Ico.zap} {L('Run SLA Check Now', 'এখনই SLA চেক চালান')}
                </button>
              </div>
            </div>
          </div>

          <div className="sh-panel">
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title"><span className="sh-dot sky" /> {L('Office Wi-Fi IP Lock & Data Shield', 'অফিস ওয়াই-ফাই IP লক ও ডাটা সুরক্ষা')}</h3>
            </div>
            <div style={{ padding: '10px 13px', borderRadius: 10, background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', fontSize: 12, color: '#6ee7b7', marginBottom: 12 }}>
              {L('Safety Guarantee: The Store Owner is NEVER blocked by Office IP Lock and can log in from anywhere.', 'নিরাপত্তা গ্যারান্টি: স্টোর ওনার (Owner) কখনোই Office IP Lock-এ ব্লক হবেন না।')}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <label className="sh-check-row">
                <input type="checkbox" checked={!!secDraft.ipLockEnabled} onChange={(e) => setSecDraft({ ...secDraft, ipLockEnabled: e.target.checked })} />
                <span>{L('Restrict staff login strictly to whitelisted Office Wi-Fi IPs', 'শুধু অনুমোদিত অফিস Wi-Fi IP থেকে স্টাফ লগইন')}</span>
              </label>
              <div>
                <span className="sh-field-label">
                  {L('Whitelisted Office IPs', 'অনুমোদিত অফিস IP')} ({L('Current', 'বর্তমান')}: <code style={{ color: '#c4b5fd' }}>{overview?.currentIp}</code>)
                </span>
                <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input type="text" placeholder="103.112.45.10" value={newAllowedIp} onChange={(e) => setNewAllowedIp(e.target.value)} />
                  <button
                    type="button"
                    onClick={() => {
                      const ip = newAllowedIp.trim();
                      if (!ip) return;
                      setSecDraft({ ...secDraft, allowedIps: Array.from(new Set([...(secDraft.allowedIps || []), ip])) });
                      setNewAllowedIp('');
                    }}
                    className="sh-btn ghost"
                  >
                    {L('Add', 'যোগ')}
                  </button>
                  {overview?.currentIp && (
                    <button
                      type="button"
                      onClick={() => setSecDraft({ ...secDraft, allowedIps: Array.from(new Set([...(secDraft.allowedIps || []), overview.currentIp])) })}
                      className="sh-btn soft-violet"
                    >
                      + {L('My IP', 'আমার IP')}
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(secDraft.allowedIps || []).map((ip: string) => (
                    <span key={ip} className="sh-badge sky">
                      {ip}
                      <button
                        type="button"
                        onClick={() => setSecDraft({ ...secDraft, allowedIps: (secDraft.allowedIps || []).filter((x: string) => x !== ip) })}
                        style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', padding: 0, marginLeft: 4, fontWeight: 700 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <span className="sh-field-label">{L('Max Daily Break (minutes)', 'দৈনিক ব্রেক লিমিট (মিনিট)')}</span>
                  <input type="number" min={10} max={180} value={secDraft.maxBreakMinutesPerDay || 45} onChange={(e) => setSecDraft({ ...secDraft, maxBreakMinutesPerDay: Number(e.target.value) })} />
                </div>
                <label className="sh-check-row" style={{ marginTop: 21 }}>
                  <input type="checkbox" checked={!!secDraft.enforceMaskedPhoneDefault} onChange={(e) => setSecDraft({ ...secDraft, enforceMaskedPhoneDefault: e.target.checked })} />
                  <span>{L('Default Masked Phone', 'ডিফল্ট Masked Phone')}</span>
                </label>
              </div>
              <button type="button" disabled={busyAction === 'save_cfg'} onClick={handleSaveSecurityConfig} className="sh-btn primary">
                {L('Save Security Settings', 'সিকিউরিটি সেভ করুন')}
              </button>
            </div>
          </div>

          {/* Department Role Presets */}
          <div className="sh-panel" style={{ gridColumn: '1 / -1' }}>
            <div className="sh-panel-hd">
              <h3 className="sh-panel-title"><span className="sh-dot emerald" /> {L('Department Permission Presets (Apply via Payroll → Edit)', 'ডিপার্টমেন্ট রোল প্রিসেটসমূহ (পেরোল → সেটিংস থেকে ১ ক্লিকে অ্যাপ্লাই করুন)')}</h3>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {Object.entries(overview?.departmentPresets || {}).map(([key, p]: [string, any]) => (
                <div key={key} className="sh-ord-card">
                  <div style={{ fontWeight: 700, color: '#fff', fontSize: 13.5 }}>{isBn ? p.labelBn : p.label}</div>
                  <div style={{ fontSize: 11.5, color: '#a78bfa', marginTop: 2 }}>Role: {p.role}</div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 8, lineHeight: 1.65 }}>
                    • Masked Phone: <strong style={{ color: '#e2e8f0' }}>{p.permissions?.maskPhone ? 'Yes' : 'No'}</strong><br />
                    • CSV Export: <strong style={{ color: '#e2e8f0' }}>{p.permissions?.canExportCsv ? 'Allowed' : 'Blocked'}</strong><br />
                    • View Profit: <strong style={{ color: '#e2e8f0' }}>{p.permissions?.viewProfit ? 'Yes' : 'Hidden'}</strong><br />
                    • Packing Access: <strong style={{ color: '#e2e8f0' }}>{p.permissions?.canPackOrders ? 'Yes' : 'No'}</strong>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SEND WHATSAPP SCRIPT ==================== */}
      {scriptModalOrder && (
        <div className="sh-modal-bg" onClick={() => setScriptModalOrder(null)}>
          <div className="sh-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sh-modal-hd">
              <h3>{L(`Send WhatsApp Script (#${scriptModalOrder.id})`, `WhatsApp সেলস স্ক্রিপ্ট (#${scriptModalOrder.id})`)}</h3>
              <button type="button" onClick={() => setScriptModalOrder(null)} className="sh-btn sm ghost icon">✕</button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {scriptsList.map((s: any) => (
                <button key={s.id} type="button" onClick={() => setCustomScriptText(renderScriptWithOrder(s.text, scriptModalOrder))} className="sh-btn sm ghost">
                  {s.title}
                </button>
              ))}
            </div>
            <textarea rows={5} value={customScriptText} onChange={(e) => setCustomScriptText(e.target.value)} />
            <div style={{ fontSize: 12, color: '#7c8197', marginTop: 8 }}>
              {L('Sent securely from server using Order ID — customer phone remains masked for staff.', 'সার্ভার সরাসরি অর্ডার আইডি দিয়ে নিরাপদে WhatsApp পাঠাবে — নম্বর সুরক্ষিত থাকবে।')}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(customScriptText); showToast(L('Copied!', 'কপি হয়েছে!')); }} className="sh-btn ghost">
                {Ico.copy} {L('Copy', 'কপি')}
              </button>
              <button type="button" disabled={busyAction === 'send_script'} onClick={() => handleSendScriptWhatsApp(scriptModalOrder.id, customScriptText)} className="sh-btn emerald">
                {Ico.send} {busyAction === 'send_script' ? L('Sending...', 'পাঠানো হচ্ছে...') : L('Send WhatsApp', 'WhatsApp পাঠান')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECORD UPSELL ==================== */}
      {upsellOrder && (
        <div className="sh-modal-bg" onClick={() => setUpsellOrder(null)}>
          <form onSubmit={handleRecordUpsell} className="sh-modal" style={{ maxWidth: 450 }} onClick={(e) => e.stopPropagation()}>
            <div className="sh-modal-hd">
              <h3>{L(`Record Upsell (#${upsellOrder.id})`, `আপসেল / কম্বো যোগ (#${upsellOrder.id})`)}</h3>
              <button type="button" onClick={() => setUpsellOrder(null)} className="sh-btn sm ghost icon">✕</button>
            </div>
            <div style={{ fontSize: 12.5, color: '#94a3b8', marginBottom: 12 }}>
              {L('Current total:', 'বর্তমান বিল:')} <strong style={{ color: '#fff' }}>{fmtTk(upsellOrder.total)}</strong>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input type="text" placeholder={L('Added item / combo name', 'অতিরিক্ত পণ্যের নাম')} value={upsellItemName} onChange={(e) => setUpsellItemName(e.target.value)} required />
              <input type="number" min={1} placeholder={L('Extra amount (৳)', 'অতিরিক্ত টাকা (৳)')} value={upsellAmount} onChange={(e) => setUpsellAmount(e.target.value)} required />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setUpsellOrder(null)} className="sh-btn ghost">{L('Cancel', 'বাতিল')}</button>
                <button type="submit" disabled={busyAction === 'upsell'} className="sh-btn primary">{L('Save Upsell', 'সেভ করুন')}</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: SCHEDULE CALLBACK ==================== */}
      {cbModalOrder && (
        <div className="sh-modal-bg" onClick={() => setCbModalOrder(null)}>
          <form onSubmit={handleScheduleCallback} className="sh-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="sh-modal-hd">
              <h3>{cbModalOrder.id ? L(`Schedule Call-Back (#${cbModalOrder.id})`, `কল-ব্যাক অ্যালার্ম (#${cbModalOrder.id})`) : L('Schedule Call-Back', 'নতুন কল-ব্যাক অ্যালার্ম')}</h3>
              <button type="button" onClick={() => setCbModalOrder(null)} className="sh-btn sm ghost icon">✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {!cbModalOrder.id && (
                <div>
                  <span className="sh-field-label">{L('Order ID', 'অর্ডার আইডি')}</span>
                  <input type="text" placeholder="DOT-..." value={cbManualId} onChange={(e) => setCbManualId(e.target.value)} required />
                </div>
              )}
              <div>
                <span className="sh-field-label">{L('Call-Back Date & Time', 'কল দেওয়ার সময়')}</span>
                <input type="datetime-local" value={cbTime} onChange={(e) => setCbTime(e.target.value)} required />
              </div>
              <input type="text" placeholder={L('Reminder note (e.g. Call after 5 PM)', 'নোট (যেমন: বিকেল ৫টায় কল দিতে বলেছে)')} value={cbNote} onChange={(e) => setCbNote(e.target.value)} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                <button type="button" onClick={() => setCbModalOrder(null)} className="sh-btn ghost">{L('Cancel', 'বাতিল')}</button>
                <button type="submit" disabled={busyAction === 'cb_save'} className="sh-btn primary">{L('Set Alarm', 'অ্যালার্ম সেট করুন')}</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: EDIT STAFF PAYROLL PROFILE ==================== */}
      {editProfileRow && (
        <div className="sh-modal-bg" onClick={() => setEditProfileRow(null)}>
          <form onSubmit={handleSaveStaffProfile} className="sh-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sh-modal-hd">
              <h3>{editProfileRow.name} — {L('Salary & Role Preset', 'স্যালারি ও রোল প্রিসেট')}</h3>
              <button type="button" onClick={() => setEditProfileRow(null)} className="sh-btn sm ghost icon">✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="sh-field-label">{L('Department Preset', 'ডিপার্টমেন্ট প্রিসেট')}</span>
                <select value={profileForm.department || 'telesales'} onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })}>
                  {Object.entries(DEPT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
                <label className="sh-check-row" style={{ marginTop: 8 }}>
                  <input type="checkbox" checked={applyDeptPreset} onChange={(e) => setApplyDeptPreset(e.target.checked)} />
                  <span>{L('Apply department security permissions (Masked Phone / No CSV Export)', 'ডিপার্টমেন্টের সিকিউরিটি পারমিশন অটো অ্যাপ্লাই করুন')}</span>
                </label>
              </div>
              <div>
                <span className="sh-field-label">{L('Base Salary (৳)', 'মূল বেতন (৳)')}</span>
                <input type="number" value={profileForm.baseSalary ?? 0} onChange={(e) => setProfileForm({ ...profileForm, baseSalary: e.target.value })} />
              </div>
              <div>
                <span className="sh-field-label">{L('Delivered Commission (৳/order)', 'ডেলিভারড কমিশন (৳)')}</span>
                <input type="number" value={profileForm.deliveredCommission ?? 0} onChange={(e) => setProfileForm({ ...profileForm, deliveredCommission: e.target.value })} />
              </div>
              <div>
                <span className="sh-field-label">{L('Upsell Bonus (%)', 'আপসেল বোনাস (%)')}</span>
                <input type="number" value={profileForm.upsellBonusPercent ?? 5} onChange={(e) => setProfileForm({ ...profileForm, upsellBonusPercent: e.target.value })} />
              </div>
              <div>
                <span className="sh-field-label">{L('Daily Target Bonus (৳/day)', 'টার্গেট বোনাস (৳/দিন)')}</span>
                <input type="number" value={profileForm.dailyTargetBonus ?? 100} onChange={(e) => setProfileForm({ ...profileForm, dailyTargetBonus: e.target.value })} />
              </div>
              <div>
                <span className="sh-field-label">{L('Return Free Threshold (%)', 'রিটার্ন ছাড় লিমিট (%)')}</span>
                <input type="number" value={profileForm.returnPenaltyThresholdPct ?? 15} onChange={(e) => setProfileForm({ ...profileForm, returnPenaltyThresholdPct: e.target.value })} />
              </div>
              <div>
                <span className="sh-field-label">{L('Excess Return Penalty (৳)', 'অতিরিক্ত রিটার্ন জরিমানা (৳)')}</span>
                <input type="number" value={profileForm.returnPenalty ?? 15} onChange={(e) => setProfileForm({ ...profileForm, returnPenalty: e.target.value })} />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <span className="sh-field-label">{L('Late Deduction (৳/day)', 'দেরিতে লগইন কর্তন (৳/দিন)')}</span>
                <input type="number" value={profileForm.lateDeductionPerDay ?? 50} onChange={(e) => setProfileForm({ ...profileForm, lateDeductionPerDay: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => setEditProfileRow(null)} className="sh-btn ghost">{L('Cancel', 'বাতিল')}</button>
              <button type="submit" disabled={busyAction === 'save_profile'} className="sh-btn primary">{L('Save Profile', 'সেভ করুন')}</button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: PAYSLIP PREVIEW ==================== */}
      {payslipRow && (
        <div className="sh-modal-bg" onClick={() => setPayslipRow(null)}>
          <div className="sh-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sh-modal-hd">
              <h3>{L(`Payslip — ${payslipRow.name} (${payslipRow.month})`, `পে-স্লিপ — ${payslipRow.name} (${payslipRow.month})`)}</h3>
              <button type="button" onClick={() => setPayslipRow(null)} className="sh-btn sm ghost icon">✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, fontSize: 13, background: '#171524', padding: 16, borderRadius: 12 }}>
              <div style={{ color: '#94a3b8' }}>{L(`Earned Base (${payslipRow.stats.paidDays ?? payslipRow.stats.daysPresent}/${payslipRow.stats.workingDaysPerMonth ?? 26}d of ${fmtTk(payslipRow.payroll.baseSalary)})`, `অর্জিত মূল বেতন (${payslipRow.stats.paidDays ?? payslipRow.stats.daysPresent}/${payslipRow.stats.workingDaysPerMonth ?? 26} দিন · মূল ${fmtTk(payslipRow.payroll.baseSalary)})`)}</div><div style={{ textAlign: 'right', fontWeight: 600 }}>{fmtTk(payslipRow.payroll.earnedBaseSalary ?? payslipRow.payroll.baseSalary)}</div>
              <div style={{ color: '#94a3b8' }}>{L(`Delivered Commission (${payslipRow.stats.delivered})`, `ডেলিভারড কমিশন (${payslipRow.stats.delivered})`)}</div><div style={{ textAlign: 'right', color: '#6ee7b7', fontWeight: 600 }}>+{fmtTk(payslipRow.payroll.commissionEarned)}</div>
              <div style={{ color: '#94a3b8' }}>{L('Upsell Bonus', 'আপসেল বোনাস')}</div><div style={{ textAlign: 'right', color: '#c4b5fd', fontWeight: 600 }}>+{fmtTk(payslipRow.payroll.upsellBonus)}</div>
              <div style={{ color: '#94a3b8' }}>{L(`Target Bonus (${payslipRow.stats.targetHitDays}d)`, `টার্গেট বোনাস (${payslipRow.stats.targetHitDays} দিন)`)}</div><div style={{ textAlign: 'right', color: '#7dd3fc', fontWeight: 600 }}>+{fmtTk(payslipRow.payroll.targetBonusTotal)}</div>
              <div style={{ color: '#94a3b8' }}>{L('Extra Bonus', 'অতিরিক্ত বোনাস')}</div><div style={{ textAlign: 'right', color: '#6ee7b7', fontWeight: 600 }}>+{fmtTk(payslipRow.payroll.manualBonus)}</div>
              <div style={{ color: '#94a3b8' }}>{L(`Return Penalty (${payslipRow.stats.returnRatePct}%)`, `রিটার্ন পেনাল্টি (${payslipRow.stats.returnRatePct}%)`)}</div><div style={{ textAlign: 'right', color: '#fca5a5', fontWeight: 600 }}>-{fmtTk(payslipRow.payroll.returnPenaltyTotal)}</div>
              <div style={{ color: '#94a3b8' }}>{L(`Late Deduction (${payslipRow.stats.lateDays}d)`, `লেট কর্তন (${payslipRow.stats.lateDays} দিন)`)}</div><div style={{ textAlign: 'right', color: '#fca5a5', fontWeight: 600 }}>-{fmtTk(payslipRow.payroll.lateDeductionTotal)}</div>
              <div style={{ color: '#94a3b8' }}>{L('Advances & Deductions', 'অগ্রিম ও অন্যান্য কর্তন')}</div><div style={{ textAlign: 'right', color: '#fca5a5', fontWeight: 600 }}>-{fmtTk(payslipRow.payroll.advanceTaken + payslipRow.payroll.manualDeduction)}</div>
              <div style={{ gridColumn: '1 / -1', borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: 6, paddingTop: 12, display: 'flex', justifyContent: 'space-between', fontSize: 16.5, fontWeight: 700, color: '#6ee7b7' }}>
                <span>{L('Net Payable Salary', 'নেট প্রাপ্য বেতন')}</span>
                <span>{fmtTk(payslipRow.payroll.netPayable)}</span>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <button type="button" onClick={() => setPayslipRow(null)} className="sh-btn ghost">{L('Close', 'বন্ধ করুন')}</button>
              <button type="button" onClick={() => handlePrintPayslip(payslipRow)} className="sh-btn primary">
                {Ico.printer} {L('Print / Save PDF', 'প্রিন্ট / PDF সেভ করুন')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
