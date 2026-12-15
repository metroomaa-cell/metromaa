import React, { useState, useEffect, useCallback, useMemo } from 'react';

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
    ...(opts.headers as Record<string, string> || {}),
  };
  if (token) {
    headers['x-admin-token'] = token;
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

const fmtTk = (n: number | undefined | null) => `৳${Math.round(Number(n || 0)).toLocaleString('en-US')}`;

const DEPT_LABELS: Record<string, string> = {
  telesales: 'টেলিসেলস এজেন্ট',
  chat_support: 'চ্যাট সাপোর্ট',
  packing: 'প্যাকিং ও ডিসপ্যাচ',
  accounts: 'অ্যাকাউন্টস ও ফাইন্যান্স',
  manager: 'টিম ম্যানেজার',
};

const currentMonthStr = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
};

const todayDateStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function StaffEnterpriseHub({ me, onOpenOrder }: Props) {
  const isBoss = me?.role === 'owner' || me?.role === 'manager';

  const [tab, setTab] = useState<HubTab>('queue');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Core data from API
  const [workspace, setWorkspace] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);

  // Filters
  const [range, setRange] = useState<'today' | '7d' | '30d'>('today');
  const [month, setMonth] = useState<string>(currentMonthStr());

  // Break mode
  const [breakReason, setBreakReason] = useState('নামাজ / লাঞ্চ');
  const [busyAction, setBusyAction] = useState('');

  // Quick modals
  const [scriptModalOrder, setScriptModalOrder] = useState<any>(null);
  const [customScriptText, setCustomScriptText] = useState('');
  const [upsellOrder, setUpsellOrder] = useState<any>(null);
  const [upsellItemName, setUpsellItemName] = useState('');
  const [upsellAmount, setUpsellAmount] = useState('');

  // Callback schedule modal
  const [cbModalOrder, setCbModalOrder] = useState<any>(null);
  const [cbTime, setCbTime] = useState('');
  const [cbNote, setCbNote] = useState('');

  // Packing scanner
  const [scanOrderId, setScanOrderId] = useState('');
  const [packNote, setPackNote] = useState('');

  // Payroll edit modal & payslip modal
  const [editProfileRow, setEditProfileRow] = useState<any>(null);
  const [profileForm, setProfileForm] = useState<any>({});
  const [applyDeptPreset, setApplyDeptPreset] = useState(true);
  const [payslipRow, setPayslipRow] = useState<any>(null);

  // Advances ledger form
  const [advUser, setAdvUser] = useState('');
  const [advType, setAdvType] = useState<'advance' | 'bonus' | 'deduction'>('advance');
  const [advAmount, setAdvAmount] = useState('');
  const [advNote, setAdvNote] = useState('');

  // Tasks, Leaves, Scripts forms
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

  // SLA & Security Config editable draft
  const [slaDraft, setSlaDraft] = useState<any>(null);
  const [secDraft, setSecDraft] = useState<any>(null);
  const [newAllowedIp, setNewAllowedIp] = useState('');

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const ws = await hubFetch('/api/admin/staff-hub/my-workspace');
      setWorkspace(ws);
      if (ws?.me?.isBoss || isBoss) {
        const ov = await hubFetch(`/api/admin/staff-hub/overview?range=${encodeURIComponent(range)}&month=${encodeURIComponent(month)}`);
        setOverview(ov);
        setSlaDraft((prev: any) => prev || ov.slaConfig);
        setSecDraft((prev: any) => prev || ov.securityConfig);
        if (!advUser && ov?.payroll?.rows?.[0]?.username) {
          setAdvUser(ov.payroll.rows[0].username);
        }
        if (!taskAssignee && ov?.payroll?.rows?.[0]?.username) {
          setTaskAssignee(ov.payroll.rows[0].username);
        }
      }
    } catch (err: any) {
      showToast(err?.message || 'ডাটা লোড করতে সমস্যা হয়েছে', 'err');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [isBoss, range, month, showToast]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  // Auto-refresh every 45 seconds for live SLA countdown & Call-Back alarms
  useEffect(() => {
    const t = setInterval(() => loadAll(true), 45000);
    return () => clearInterval(t);
  }, [loadAll]);

  // Sync draft configs when overview first arrives or saves
  const syncConfigDrafts = (ov: any) => {
    if (ov?.slaConfig) setSlaDraft({ ...ov.slaConfig });
    if (ov?.securityConfig) setSecDraft({ ...ov.securityConfig });
  };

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
          ? `☕ ব্রেক মোড চালু হয়েছে (${breakReason}) — আপনার কিউতে নতুন অর্ডার অটো-অ্যাসাইন সাময়িকভাবে বন্ধ থাকবে।`
          : `✅ ব্রেকে থেকে কাজে ফিরেছেন! আজকের মোট ব্রেক: ${res.todayBreakMinutes} মিনিট।`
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
      showToast(`✅ অর্ডার #${orderId} → ${status.toUpperCase()} আপডেট হয়েছে!`);
      await loadAll(true);
    } catch (e: any) {
      showToast(e.message, 'err');
    } finally {
      setBusyAction('');
    }
  };

  const handleScheduleCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cbModalOrder || !cbTime) return;
    setBusyAction('cb_save');
    try {
      await hubFetch('/api/admin/staff-hub/callbacks', {
        method: 'POST',
        body: JSON.stringify({
          orderId: cbModalOrder.id,
          callbackAt: cbTime,
          note: cbNote,
        }),
      });
      showToast(`⏰ অর্ডার #${cbModalOrder.id}-এর কল-ব্যাক অ্যালার্ম সেট হয়েছে!`);
      setCbModalOrder(null);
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
      showToast('✅ কল-ব্যাক সম্পন্ন মার্ক করা হয়েছে!');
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
        showToast(`📲 অর্ডার #${orderId}-এ WhatsApp মেসেজ পাঠানো হয়েছে!`);
        setScriptModalOrder(null);
      } else {
        showToast(r.error || 'WhatsApp পাঠানো যায়নি (WhatsApp কানেকশন চেক করুন)', 'err');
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
      showToast(`🚀 আপসেল সফল! নতুন বিল ${fmtTk(r.newTotal)} — আপনার পেরোলে আপসেল বোনাস যুক্ত হয়েছে!`);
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
      showToast(`📦 অর্ডার #${r.packLog?.orderId} প্যাকড মার্ক হয়েছে (প্যাকার: ${r.packLog?.packedByName})!`);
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
          ? (r.whatsappSent ? '📲 Saika AI স্টাফ অডিট রিপোর্ট মালিকের WhatsApp-এ পাঠানো হয়েছে!' : '🤖 AI অডিট সম্পন্ন হয়েছে (মালিকের WhatsApp নম্বর না থাকায় শুধু প্যানেলে সেভ হয়েছে)।')
          : '🤖 Saika AI স্টাফ পারফরম্যান্স অডিট সম্পন্ন হয়েছে!'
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
      showToast(`✅ ${editProfileRow.name}-এর স্যালারি ও ডিপার্টমেন্ট প্রোফাইল আপডেট হয়েছে!`);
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
        body: JSON.stringify({
          username: advUser,
          month,
          type: advType,
          amount: Number(advAmount),
          note: advNote,
        }),
      });
      showToast('✅ পেরোল লেজারে এন্ট্রি যুক্ত হয়েছে!');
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
      showToast('🗑️ লেজার এন্ট্রি মুছে ফেলা হয়েছে');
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
        body: JSON.stringify({
          title: taskTitle.trim(),
          assignedTo: taskAssignee,
          priority: taskPriority,
          dueAt: taskDue || undefined,
        }),
      });
      showToast('📋 নতুন টাস্ক অ্যাসাইন হয়েছে!');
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
      showToast(nextStatus === 'done' ? '✅ টাস্ক সম্পন্ন হয়েছে!' : '🔄 টাস্ক রি-ওপেন করা হয়েছে');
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
      showToast('📅 ছুটির আবেদন পাঠানো হয়েছে — মালিক/ম্যানেজার অনুমোদন করলে জানিয়ে দেওয়া হবে।');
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
      showToast(status === 'approved' ? '✅ ছুটি অনুমোদিত হয়েছে (সেদিন স্টাফকে অটো-অ্যাসাইন করা হবে না)!' : '❌ ছুটির আবেদন বাতিল করা হয়েছে');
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
      showToast('💬 নতুন সেলস স্ক্রিপ্ট সেভ হয়েছে!');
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
      syncConfigDrafts(r);
      showToast('🛡️ SLA ও সিকিউরিটি সেটিংস সেভ হয়েছে!');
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
      showToast(`⚡ SLA চেক সম্পন্ন: ${r.checked || 0}টি পেন্ডিং অর্ডার চেক করা হয়েছে, ${r.reassigned || 0}টি অটো-ট্রান্সফার হয়েছে!`);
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
      body{font-family:Segoe UI,Arial,sans-serif;padding:32px;color:#111;background:#fff;max-width:740px;margin:0 auto;}
      .hd{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #111;padding-bottom:14px;margin-bottom:20px;}
      h1{margin:0;font-size:22px;} .sub{color:#555;font-size:13px;}
      .meta{display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#f7f8fa;padding:14px;border-radius:8px;margin-bottom:20px;font-size:13px;}
      table{width:100%;border-collapse:collapse;margin-bottom:20px;font-size:14px;}
      th,td{border:1px solid #ddd;padding:10px 12px;text-align:left;} th{background:#f0f2f5;}
      .r{text-align:right;font-weight:600;} .tot{background:#ecfdf5;font-size:16px;font-weight:800;}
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
      <div><strong>Attendance / Target Hits:</strong> ${st.daysPresent} Days Present · ${st.targetHitDays} Target Hits · ${st.lateDays} Late</div>
    </div>
    <table>
      <thead><tr><th>Earnings (আয়)</th><th class="r">Amount</th><th>Deductions (কর্তন)</th><th class="r">Amount</th></tr></thead>
      <tbody>
        <tr><td>Base Salary (মূল বেতন)</td><td class="r earn">${fmtTk(p.baseSalary)}</td><td>Return Penalty (রিটার্ন জরিমানা)</td><td class="r ded">${fmtTk(p.returnPenaltyTotal)}</td></tr>
        <tr><td>Delivered Commission (${st.delivered} × ${fmtTk(row.profile?.deliveredCommission)})</td><td class="r earn">${fmtTk(p.commissionEarned)}</td><td>Late Deduction (${st.lateDays} দিন)</td><td class="r ded">${fmtTk(p.lateDeductionTotal)}</td></tr>
        <tr><td>Upsell Bonus (${fmtTk(st.upsellRevenue)} সেল)</td><td class="r earn">${fmtTk(p.upsellBonus)}</td><td>Salary Advance (অগ্রিম নেওয়া)</td><td class="r ded">${fmtTk(p.advanceTaken)}</td></tr>
        <tr><td>Daily Target Bonus (${st.targetHitDays} দিন)</td><td class="r earn">${fmtTk(p.targetBonusTotal)}</td><td>Other Deduction (অন্যান্য)</td><td class="r ded">${fmtTk(p.manualDeduction)}</td></tr>
        <tr><td>Extra Bonus (অতিরিক্ত বোনাস)</td><td class="r earn">${fmtTk(p.manualBonus)}</td><td></td><td></td></tr>
        <tr><td><strong>Gross Earnings</strong></td><td class="r earn"><strong>${fmtTk(p.grossPay)}</strong></td><td><strong>Total Deductions</strong></td><td class="r ded"><strong>${fmtTk(p.totalDeductions)}</strong></td></tr>
        <tr class="tot"><td colspan="3">NET PAYABLE SALARY (মোট প্রাপ্য বেতন)</td><td class="r">${fmtTk(p.netPayable)}</td></tr>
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
      showToast('পপ-আপ ব্লক করা আছে — ব্রাউজারে Pop-up Allow করুন', 'err');
    }
  };

  // Derived values
  const dueCallbacks = useMemo(
    () => (workspace?.queues?.callbacksDue || []).filter((c: any) => c.isDueNow),
    [workspace]
  );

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

  const tabs: { id: HubTab; label: string; bossOnly?: boolean; badge?: number }[] = [
    { id: 'queue', label: '🎯 আমার প্রায়োরিটি কিউ', badge: (workspace?.queues?.hotPending?.length || 0) + dueCallbacks.length },
    { id: 'leaderboard', label: '🏆 লিডারবোর্ড ও AI অডিট', bossOnly: true },
    { id: 'payroll', label: '💰 অটো পেরোল ও পে-স্লিপ', bossOnly: true },
    { id: 'packing', label: '📦 প্যাকিং ডেস্ক', badge: workspace?.queues?.packQueue?.length || 0 },
    { id: 'ops', label: '📋 টাস্ক, ছুটি ও স্ক্রিপ্ট', badge: (workspace?.myTasks || []).filter((t: any) => t.status !== 'done').length },
    { id: 'security', label: '🛡️ SLA ও সিকিউরিটি শিল্ড', bossOnly: true },
  ];

  // ==================== STYLES ====================
  const cardStyle: React.CSSProperties = {
    background: 'linear-gradient(145deg, rgba(22,25,36,0.96), rgba(15,17,26,0.96))',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 18,
  };

  const inputStyle: React.CSSProperties = {
    background: 'rgba(10,12,20,0.85)',
    border: '1px solid rgba(255,255,255,0.14)',
    borderRadius: 10,
    padding: '9px 12px',
    color: '#f8fafc',
    fontSize: 13,
    outline: 'none',
    width: '100%',
  };

  const btnPrimary: React.CSSProperties = {
    background: 'linear-gradient(135deg, #f59e0b, #d97706)',
    color: '#0b0e14',
    fontWeight: 700,
    border: 'none',
    borderRadius: 10,
    padding: '9px 15px',
    cursor: 'pointer',
    fontSize: 13,
  };

  const btnGhost: React.CSSProperties = {
    background: 'rgba(255,255,255,0.06)',
    color: '#e2e8f0',
    fontWeight: 600,
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 10,
    padding: '8px 13px',
    cursor: 'pointer',
    fontSize: 12.5,
  };

  if (loading && !workspace) {
    return (
      <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8' }}>
        ⏳ Staff Command Center লোড হচ্ছে...
      </div>
    );
  }

  return (
    <div style={{ padding: '14px 16px 60px', color: '#f1f5f9', maxWidth: 1460, margin: '0 auto' }}>
      {/* Toast Notification */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 9999,
            background: toast.type === 'err' ? '#991b1b' : '#065f46',
            color: '#fff',
            padding: '12px 18px',
            borderRadius: 12,
            boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
            border: '1px solid rgba(255,255,255,0.18)',
            fontSize: 13.5,
            fontWeight: 600,
            maxWidth: 420,
          }}
        >
          {toast.text}
        </div>
      )}

      {/* Executive Header Bar */}
      <div
        style={{
          ...cardStyle,
          marginBottom: 14,
          background: 'linear-gradient(135deg, rgba(30,24,14,0.95), rgba(16,20,32,0.98))',
          borderColor: 'rgba(245,158,11,0.28)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#fef3c7' }}>
              🚀 Staff Command Center (Enterprise 9-in-1)
            </h2>
            <span style={{ fontSize: 11.5, padding: '3px 10px', borderRadius: 99, background: 'rgba(16,185,129,0.16)', color: '#34d399', border: '1px solid rgba(16,185,129,0.3)', fontWeight: 700 }}>
              {workspace?.me?.name || me?.name || 'Admin'} · {workspace?.me?.role || me?.role}
            </span>
            {workspace?.me?.phoneMasked && (
              <span style={{ fontSize: 11.5, padding: '3px 10px', borderRadius: 99, background: 'rgba(59,130,246,0.16)', color: '#93c5fd', border: '1px solid rgba(59,130,246,0.3)' }}>
                🔒 Masked Phone Shield চালু
              </span>
            )}
          </div>
          <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 4 }}>
            SLA অটো-ট্রান্সফার ({workspace?.slaConfig?.orderSlaMinutes || 15} মি.) · ডেলিভারড-অনলি পেরোল · কোয়ালিটি লিডারবোর্ড · প্যাকিং অ্যাকাউন্ট্যাবিলিটি · IP: <code style={{ color: '#cbd5e1' }}>{workspace?.me?.currentIp || '-'}</code>
          </div>
        </div>

        {/* Break Mode Widget */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 12, color: todayBreakMin > maxBreakMin ? '#fca5a5' : '#cbd5e1', background: 'rgba(255,255,255,0.05)', padding: '6px 12px', borderRadius: 10 }}>
            ☕ আজকের ব্রেক: <strong>{todayBreakMin}</strong> / {maxBreakMin} মি.
          </div>
          {activeBreak ? (
            <button
              type="button"
              disabled={busyAction === 'break'}
              onClick={() => handleBreakToggle('end')}
              style={{
                background: 'linear-gradient(135deg, #10b981, #059669)',
                color: '#fff',
                fontWeight: 700,
                border: 'none',
                borderRadius: 10,
                padding: '9px 15px',
                cursor: 'pointer',
                fontSize: 13,
              }}
            >
              ✅ ব্রেক শেষ করুন ({activeBreak.reason})
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <select
                value={breakReason}
                onChange={(e) => setBreakReason(e.target.value)}
                style={{ ...inputStyle, width: 132, padding: '7px 10px', fontSize: 12 }}
              >
                <option value="নামাজ">🕌 নামাজ</option>
                <option value="লাঞ্চ">🍱 লাঞ্চ</option>
                <option value="নামাজ / লাঞ্চ">☕ নামাজ / লাঞ্চ</option>
                <option value="চা / বিশ্রাম">🫖 চা / বিশ্রাম</option>
                <option value="জরুরি কাজ">⚡ জরুরি কাজ</option>
              </select>
              <button
                type="button"
                disabled={busyAction === 'break'}
                onClick={() => handleBreakToggle('start')}
                style={{
                  background: 'rgba(245,158,11,0.16)',
                  color: '#fbbf24',
                  border: '1px solid rgba(245,158,11,0.4)',
                  fontWeight: 700,
                  borderRadius: 10,
                  padding: '8px 13px',
                  cursor: 'pointer',
                  fontSize: 12.5,
                }}
              >
                ☕ ব্রেক নিন
              </button>
            </div>
          )}
          <button type="button" onClick={() => loadAll(false)} style={btnGhost}>
            🔄 রিফ্রেশ
          </button>
        </div>
      </div>

      {/* Live Call-Back Due Alarm Banner */}
      {dueCallbacks.length > 0 && (
        <div
          style={{
            marginBottom: 14,
            padding: '12px 16px',
            borderRadius: 14,
            background: 'linear-gradient(90deg, rgba(180,83,9,0.35), rgba(153,27,27,0.35))',
            border: '1px solid rgba(251,191,36,0.55)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 13.5, fontWeight: 700, color: '#fef08a' }}>
            ⏰ কল-ব্যাক অ্যালার্ম! এখন {dueCallbacks.length} জন কাস্টমারকে কল দেওয়ার সময় হয়েছে: {dueCallbacks[0].customerName} (#{dueCallbacks[0].orderId}) — {dueCallbacks[0].note || 'ফলো-আপ কল'}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {onOpenOrder && (
              <button type="button" onClick={() => onOpenOrder(dueCallbacks[0].orderId)} style={btnPrimary}>
                ↗ অর্ডার খুলুন
              </button>
            )}
            <button type="button" onClick={() => handleMarkCallbackDone(dueCallbacks[0].id)} style={btnGhost}>
              ✅ কল দিয়েছি
            </button>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {tabs
          .filter((t) => !t.bossOnly || isBoss)
          .map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                style={{
                  padding: '10px 16px',
                  borderRadius: 12,
                  border: active ? '1px solid rgba(245,158,11,0.65)' : '1px solid rgba(255,255,255,0.09)',
                  background: active ? 'linear-gradient(135deg, rgba(245,158,11,0.22), rgba(217,119,6,0.12))' : 'rgba(255,255,255,0.04)',
                  color: active ? '#fde68a' : '#cbd5e1',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                }}
              >
                <span>{t.label}</span>
                {typeof t.badge === 'number' && t.badge > 0 && (
                  <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 99, background: active ? '#f59e0b' : 'rgba(239,68,68,0.85)', color: active ? '#0b0e14' : '#fff', fontWeight: 800 }}>
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
      </div>

      {/* ==================== TAB 1: MY SMART PRIORITY QUEUE ==================== */}
      {tab === 'queue' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Personal Live Earnings Strip (for Staff) */}
          {workspace?.myPayroll && (
            <div style={{ ...cardStyle, borderColor: 'rgba(16,185,129,0.32)', background: 'linear-gradient(135deg, rgba(6,78,59,0.28), rgba(15,23,42,0.94))' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#6ee7b7', fontWeight: 700 }}>💰 আমার চলতি মাসের লাইভ আয় ({workspace.myPayroll.month}) — Delivered-Only Commission</div>
                  <div style={{ fontSize: 26, fontWeight: 800, color: '#fff', marginTop: 2 }}>{fmtTk(workspace.myPayroll.payroll.netPayable)} <span style={{ fontSize: 12.5, fontWeight: 500, color: '#94a3b8' }}>নেট প্রাপ্য</span></div>
                </div>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
                  <div><span style={{ color: '#94a3b8' }}>বেসিক:</span> <strong>{fmtTk(workspace.myPayroll.payroll.baseSalary)}</strong></div>
                  <div><span style={{ color: '#94a3b8' }}>ডেলিভারড কমিশন ({workspace.myPayroll.stats.delivered}টি):</span> <strong style={{ color: '#34d399' }}>+{fmtTk(workspace.myPayroll.payroll.commissionEarned)}</strong></div>
                  <div><span style={{ color: '#94a3b8' }}>আপসেল বোনাস:</span> <strong style={{ color: '#fbbf24' }}>+{fmtTk(workspace.myPayroll.payroll.upsellBonus)}</strong></div>
                  <div><span style={{ color: '#94a3b8' }}>টার্গেট বোনাস:</span> <strong style={{ color: '#60a5fa' }}>+{fmtTk(workspace.myPayroll.payroll.targetBonusTotal)}</strong></div>
                  <div><span style={{ color: '#94a3b8' }}>কর্তন/অগ্রিম:</span> <strong style={{ color: '#f87171' }}>-{fmtTk(workspace.myPayroll.payroll.totalDeductions)}</strong></div>
                </div>
              </div>
            </div>
          )}

          {/* 3-Box Smart Priority Queue Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
            {/* Box 1: Hot Pending Orders with SLA Countdown */}
            <div style={{ ...cardStyle, borderColor: 'rgba(239,68,68,0.28)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, color: '#fca5a5' }}>🔴 হট পেন্ডিং অর্ডার ({workspace?.queues?.hotPending?.length || 0})</h3>
                <span style={{ fontSize: 11.5, color: '#94a3b8' }}>SLA: {workspace?.slaConfig?.orderSlaMinutes || 15} মি.</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 540, overflowY: 'auto' }}>
                {(workspace?.queues?.hotPending || []).length === 0 ? (
                  <div style={{ padding: 26, textAlign: 'center', color: '#64748b', fontSize: 13 }}>✅ দারুণ! কোনো পেন্ডিং অর্ডার বাকি নেই।</div>
                ) : (
                  (workspace?.queues?.hotPending || []).map((o: any) => (
                    <div key={o.id} style={{ padding: 12, borderRadius: 12, background: o.slaBreached ? 'rgba(153,27,27,0.22)' : 'rgba(255,255,255,0.04)', border: o.slaBreached ? '1px solid rgba(248,113,113,0.45)' : '1px solid rgba(255,255,255,0.08)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13.5, color: '#fde68a' }}>#{o.id} · {o.customerName}</strong>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 99, background: o.slaBreached ? '#dc2626' : o.slaRemainingMin <= 5 ? '#d97706' : 'rgba(16,185,129,0.2)', color: o.slaBreached ? '#fff' : o.slaRemainingMin <= 5 ? '#fff' : '#34d399' }}>
                          {o.slaBreached ? `⚠️ SLA ওভার (${o.elapsedMin}m)` : `⏳ বাকি ${o.slaRemainingMin}m`}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                        📞 {o.phone} {o.phoneMasked && <span style={{ color: '#60a5fa' }}>(সুরক্ষিত)</span>} · 💰 <strong>{fmtTk(o.total)}</strong>
                      </div>
                      <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>{o.items}</div>
                      {o.address && <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>📍 {o.address}</div>}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 9 }}>
                        <button type="button" disabled={busyAction === `ord_${o.id}`} onClick={() => handleQuickOrderStatus(o.id, 'confirmed')} style={{ ...btnPrimary, padding: '5px 10px', fontSize: 11.5, background: '#10b981', color: '#042f2e' }}>✅ কনফার্ম</button>
                        <button type="button" disabled={busyAction === `ord_${o.id}`} onClick={() => handleQuickOrderStatus(o.id, 'hold')} style={{ ...btnGhost, padding: '5px 9px', fontSize: 11.5 }}>⏸️ হোল্ড</button>
                        <button type="button" onClick={() => { setCbModalOrder(o); setCbTime(''); setCbNote(''); }} style={{ ...btnGhost, padding: '5px 9px', fontSize: 11.5 }}>⏰ কল-ব্যাক</button>
                        <button type="button" onClick={() => { setScriptModalOrder(o); setCustomScriptText(renderScriptWithOrder(scriptsList[0]?.text || '', o)); }} style={{ ...btnGhost, padding: '5px 9px', fontSize: 11.5, color: '#6ee7b7' }}>💬 স্ক্রিপ্ট</button>
                        <button type="button" onClick={() => { setUpsellOrder(o); setUpsellItemName(''); setUpsellAmount(''); }} style={{ ...btnGhost, padding: '5px 9px', fontSize: 11.5, color: '#fde68a' }}>➕ আপসেল</button>
                        {onOpenOrder && <button type="button" onClick={() => onOpenOrder(o.id)} style={{ ...btnGhost, padding: '5px 9px', fontSize: 11.5 }}>↗</button>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Box 2: Scheduled Call-Backs */}
            <div style={{ ...cardStyle, borderColor: 'rgba(245,158,11,0.28)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, color: '#fcd34d' }}>⏰ নির্ধারিত কল-ব্যাক ({workspace?.queues?.callbacksDue?.length || 0})</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 540, overflowY: 'auto' }}>
                {(workspace?.queues?.callbacksDue || []).length === 0 ? (
                  <div style={{ padding: 26, textAlign: 'center', color: '#64748b', fontSize: 13 }}>কোনো পেন্ডিং কল-ব্যাক শিডিউল নেই। হট পেন্ডিং অর্ডারে ⏰ ক্লিক করে কল-ব্যাক সেট করুন।</div>
                ) : (
                  (workspace?.queues?.callbacksDue || []).map((c: any) => (
                    <div key={c.id} style={{ padding: 12, borderRadius: 12, background: c.isDueNow ? 'rgba(217,119,6,0.22)' : 'rgba(255,255,255,0.04)', border: c.isDueNow ? '1px solid rgba(251,191,36,0.55)' : '1px solid rgba(255,255,255,0.08)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 13.5 }}>#{c.orderId} · {c.customerName}</strong>
                        <span style={{ fontSize: 11, fontWeight: 700, color: c.isDueNow ? '#fef08a' : '#94a3b8' }}>
                          {c.isDueNow ? '🔔 এখন কল দিন!' : new Date(c.callbackAt).toLocaleString('en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>📞 {c.phone}</div>
                      {c.note && <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>📝 {c.note}</div>}
                      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                        <button type="button" onClick={() => handleMarkCallbackDone(c.id)} style={{ ...btnPrimary, padding: '5px 11px', fontSize: 11.5, background: '#10b981', color: '#042f2e' }}>✅ কল সম্পন্ন</button>
                        {onOpenOrder && <button type="button" onClick={() => onOpenOrder(c.orderId)} style={{ ...btnGhost, padding: '5px 10px', fontSize: 11.5 }}>↗ অর্ডার</button>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Box 3: Delivery-Failed & Rider Hold Rescue */}
            <div style={{ ...cardStyle, borderColor: 'rgba(59,130,246,0.28)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h3 style={{ margin: 0, fontSize: 15.5, color: '#93c5fd' }}>🚚 ডেলিভারি রেসকিউ / হোল্ড ({workspace?.queues?.failedDeliveryRescue?.length || 0})</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 540, overflowY: 'auto' }}>
                {(workspace?.queues?.failedDeliveryRescue || []).length === 0 ? (
                  <div style={{ padding: 26, textAlign: 'center', color: '#64748b', fontSize: 13 }}>✅ কোনো রাইডার হোল্ড বা ডেলিভারি ফেইল্ড অর্ডার নেই।</div>
                ) : (
                  (workspace?.queues?.failedDeliveryRescue || []).map((o: any) => (
                    <div key={o.id} style={{ padding: 12, borderRadius: 12, background: 'rgba(30,58,138,0.18)', border: '1px solid rgba(96,165,250,0.25)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 13.5 }}>#{o.id} · {o.customerName}</strong>
                        <span style={{ fontSize: 11, color: '#fbbf24', fontWeight: 700 }}>{o.courierName || o.status}</span>
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>📞 {o.phone} · 💰 {fmtTk(o.total)}</div>
                      {o.riderNote && <div style={{ fontSize: 11.5, color: '#fca5a5', marginTop: 4 }}>🚨 রাইডার নোট: {o.riderNote}</div>}
                      <div style={{ display: 'flex', gap: 6, marginTop: 9 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const rescueScr = scriptsList.find((s: any) => s.category === 'rescue') || scriptsList[0];
                            setScriptModalOrder(o);
                            setCustomScriptText(renderScriptWithOrder(rescueScr?.text || '', o));
                          }}
                          style={{ ...btnPrimary, padding: '5px 10px', fontSize: 11.5 }}
                        >
                          💬 রেসকিউ WhatsApp
                        </button>
                        {onOpenOrder && <button type="button" onClick={() => onOpenOrder(o.id)} style={{ ...btnGhost, padding: '5px 10px', fontSize: 11.5 }}>↗ অর্ডার</button>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: LEADERBOARD & SAIKA AI AUDITOR ==================== */}
      {tab === 'leaderboard' && isBoss && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ ...cardStyle, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, color: '#fde68a' }}>🏆 লাইভ স্টাফ কোয়ালিটি লিডারবোর্ড (০–১০০ স্কোর)</h3>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
                হিসাব: ডেলিভারি সাকসেস (৪০%) + ডেইলি টার্গেট (২৫%) + SLA স্পিড (২০%) + প্রোডাক্টিভ অ্যাক্টিভিটি (১৫%)
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['today', '7d', '30d'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  style={{ ...btnGhost, background: range === r ? '#f59e0b' : 'rgba(255,255,255,0.06)', color: range === r ? '#0b0e14' : '#e2e8f0', fontWeight: 700 }}
                >
                  {r === 'today' ? 'আজ' : r === '7d' ? '৭ দিন' : '৩০ দিন'}
                </button>
              ))}
              <button type="button" disabled={busyAction === 'ai_audit'} onClick={() => handleRunAiAudit(false)} style={btnPrimary}>
                {busyAction === 'ai_audit' ? '⏳ অডিট চলছে...' : '🤖 Saika AI অডিট চালান'}
              </button>
              <button type="button" disabled={busyAction === 'ai_wa'} onClick={() => handleRunAiAudit(true)} style={{ ...btnPrimary, background: 'linear-gradient(135deg,#10b981,#059669)', color: '#fff' }}>
                {busyAction === 'ai_wa' ? '⏳ পাঠানো হচ্ছে...' : '📲 AI রিপোর্ট WhatsApp-এ পাঠান'}
              </button>
            </div>
          </div>

          {/* Leaderboard Table */}
          <div style={{ ...cardStyle, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '10px 8px' }}>র‍্যাংক</th>
                  <th style={{ padding: '10px 8px' }}>স্টাফ ও ডিপার্টমেন্ট</th>
                  <th style={{ padding: '10px 8px' }}>স্ট্যাটাস</th>
                  <th style={{ padding: '10px 8px' }}>কোয়ালিটি স্কোর</th>
                  <th style={{ padding: '10px 8px' }}>ডেলিভারি রেট</th>
                  <th style={{ padding: '10px 8px' }}>টার্গেট / হ্যান্ডেল</th>
                  <th style={{ padding: '10px 8px' }}>প্রোডাক্টিভ / আইডল</th>
                  <th style={{ padding: '10px 8px' }}>ব্রেক / SLA মিস</th>
                  <th style={{ padding: '10px 8px' }}>আপসেল / প্যাকিং</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.leaderboard || []).length === 0 ? (
                  <tr><td colSpan={9} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>এখনো কোনো স্টাফ যুক্ত করা হয়নি। Work Inbox → Staff & Roles থেকে স্টাফ যোগ করুন।</td></tr>
                ) : (
                  (overview?.leaderboard || []).map((s: any) => {
                    const medal = s.rank === 1 ? '🥇' : s.rank === 2 ? '🥈' : s.rank === 3 ? '🥉' : `#${s.rank}`;
                    const scoreColor = s.qualityScore >= 80 ? '#34d399' : s.qualityScore >= 60 ? '#fbbf24' : '#f87171';
                    const stBadge: Record<string, { lbl: string; bg: string; fg: string }> = {
                      active: { lbl: '🟢 অনলাইন', bg: 'rgba(16,185,129,0.16)', fg: '#34d399' },
                      on_break: { lbl: '☕ ব্রেকে', bg: 'rgba(245,158,11,0.18)', fg: '#fbbf24' },
                      on_leave: { lbl: '📅 ছুটিতে', bg: 'rgba(59,130,246,0.18)', fg: '#93c5fd' },
                      idle: { lbl: '🟡 আইডল', bg: 'rgba(234,179,8,0.16)', fg: '#fde047' },
                      offline: { lbl: '⚫ অফলাইন', bg: 'rgba(148,163,184,0.14)', fg: '#94a3b8' },
                    };
                    const sb = stBadge[s.status] || stBadge.offline;
                    return (
                      <tr key={s.username} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                        <td style={{ padding: '11px 8px', fontSize: 16, fontWeight: 800 }}>{medal}</td>
                        <td style={{ padding: '11px 8px' }}>
                          <div style={{ fontWeight: 700 }}>{s.name}</div>
                          <div style={{ fontSize: 11.5, color: '#94a3b8' }}>@{s.username} · {DEPT_LABELS[s.department] || s.department}</div>
                        </td>
                        <td style={{ padding: '11px 8px' }}>
                          <span style={{ fontSize: 11.5, padding: '3px 9px', borderRadius: 99, background: sb.bg, color: sb.fg, fontWeight: 700 }}>{sb.lbl}</span>
                        </td>
                        <td style={{ padding: '11px 8px', minWidth: 130 }}>
                          <div style={{ fontWeight: 800, color: scoreColor }}>{s.qualityScore}/100</div>
                          <div style={{ height: 6, background: 'rgba(255,255,255,0.08)', borderRadius: 99, overflow: 'hidden', marginTop: 4 }}>
                            <div style={{ width: `${s.qualityScore}%`, height: '100%', background: scoreColor }} />
                          </div>
                        </td>
                        <td style={{ padding: '11px 8px', fontWeight: 700 }}>
                          {s.deliverySuccessRate != null ? `${s.deliverySuccessRate}%` : 'N/A'}
                        </td>
                        <td style={{ padding: '11px 8px' }}>
                          <strong>{s.handled}</strong> / {s.dailyTarget} ({s.targetPct}%)
                        </td>
                        <td style={{ padding: '11px 8px', fontSize: 12 }}>
                          <span style={{ color: '#34d399' }}>{s.activeMinutes}m অ্যাক্টিভ</span> · <span style={{ color: '#94a3b8' }}>{s.idleMinutes}m আইডল</span>
                        </td>
                        <td style={{ padding: '11px 8px', fontSize: 12 }}>
                          <span style={{ color: s.breakOverLimit ? '#f87171' : '#cbd5e1' }}>☕ {s.breakMinsToday}m</span>
                          {' · '}
                          <span style={{ color: s.todaySlaMisses > 0 ? '#f87171' : '#34d399', fontWeight: 700 }}>SLA মিস: {s.todaySlaMisses}</span>
                        </td>
                        <td style={{ padding: '11px 8px', fontSize: 12 }}>
                          <div style={{ color: '#fde68a', fontWeight: 700 }}>+{fmtTk(s.upsellToday)}</div>
                          <div style={{ color: '#94a3b8' }}>📦 {s.packedToday} প্যাকড</div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Latest Saika AI Audits */}
          {(overview?.aiAudits || []).length > 0 && (
            <div style={{ ...cardStyle, borderColor: 'rgba(139,92,246,0.35)', background: 'linear-gradient(135deg, rgba(46,16,101,0.28), rgba(15,23,42,0.95))' }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 15.5, color: '#ddd6fe' }}>🤖 সর্বশেষ Saika AI স্টাফ সুপারভাইজার রিপোর্ট</h3>
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5, lineHeight: 1.7, color: '#e2e8f0', background: 'rgba(0,0,0,0.25)', padding: 14, borderRadius: 12 }}>
                {overview.aiAudits[0].overallSummaryBn || overview.aiAudits[0].summaryBn}
              </div>
              {(overview.aiAudits[0].redFlags || []).length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {(overview.aiAudits[0].redFlags || []).map((rf: string, i: number) => (
                    <span key={i} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 99, background: 'rgba(239,68,68,0.16)', border: '1px solid rgba(248,113,113,0.35)', color: '#fca5a5' }}>
                      🚨 {rf}
                    </span>
                  ))}
                </div>
              )}
              <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 8 }}>
                জেনারেট হয়েছে: {new Date(overview.aiAudits[0].at).toLocaleString('en-GB')} · রেঞ্জ: {overview.aiAudits[0].range || 'today'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: AUTO PAYROLL & 1-CLICK PAYSLIP ==================== */}
      {tab === 'payroll' && isBoss && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Month Selector & Summary KPIs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div style={cardStyle}>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>📅 মাস নির্বাচন করুন</div>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                style={{ ...inputStyle, marginTop: 8, fontWeight: 700 }}
              />
            </div>
            <div style={{ ...cardStyle, borderColor: 'rgba(16,185,129,0.3)' }}>
              <div style={{ fontSize: 12, color: '#6ee7b7' }}>মোট প্রদেয় বেতন (Payroll Liability)</div>
              <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6 }}>{fmtTk(overview?.payroll?.totalPayrollLiability)}</div>
            </div>
            <div style={{ ...cardStyle, borderColor: 'rgba(59,130,246,0.3)' }}>
              <div style={{ fontSize: 12, color: '#93c5fd' }}>মোট সফল ডেলিভারি (Delivered)</div>
              <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6 }}>{overview?.payroll?.totalDelivered || 0} টি</div>
            </div>
            <div style={{ ...cardStyle, borderColor: 'rgba(245,158,11,0.3)' }}>
              <div style={{ fontSize: 12, color: '#fcd34d' }}>মোট আপসেল এক্সট্রা সেল</div>
              <div style={{ fontSize: 24, fontWeight: 800, marginTop: 6 }}>{fmtTk(overview?.payroll?.totalUpsellRevenue)}</div>
            </div>
          </div>

          {/* Payroll Table */}
          <div style={{ ...cardStyle, overflowX: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: '#fde68a' }}>💰 অটোমেটিক পেরোল শিট ({month}) — শুধু ডেলিভারড অর্ডারে কমিশন</h3>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '10px 7px' }}>স্টাফ</th>
                  <th style={{ padding: '10px 7px' }}>বেসিক</th>
                  <th style={{ padding: '10px 7px' }}>ডেলিভারড কমিশন</th>
                  <th style={{ padding: '10px 7px' }}>আপসেল ও টার্গেট বোনাস</th>
                  <th style={{ padding: '10px 7px' }}>রিটার্ন / লেট কর্তন</th>
                  <th style={{ padding: '10px 7px' }}>অগ্রিম / বোনাস</th>
                  <th style={{ padding: '10px 7px' }}>নেট প্রাপ্য</th>
                  <th style={{ padding: '10px 7px' }}>অ্যাকশন</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.payroll?.rows || []).map((row: any) => (
                  <tr key={row.username} style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                    <td style={{ padding: '10px 7px' }}>
                      <div style={{ fontWeight: 700 }}>{row.name}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>{DEPT_LABELS[row.department] || row.department} · {row.stats.daysPresent} দিন উপস্থিত</div>
                    </td>
                    <td style={{ padding: '10px 7px', fontWeight: 600 }}>{fmtTk(row.payroll.baseSalary)}</td>
                    <td style={{ padding: '10px 7px' }}>
                      <div style={{ color: '#34d399', fontWeight: 700 }}>+{fmtTk(row.payroll.commissionEarned)}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>{row.stats.delivered} Del / {row.stats.returned} Ret ({row.stats.returnRatePct}%)</div>
                    </td>
                    <td style={{ padding: '10px 7px' }}>
                      <div style={{ color: '#fbbf24' }}>আপসেল: +{fmtTk(row.payroll.upsellBonus)}</div>
                      <div style={{ color: '#60a5fa', fontSize: 11 }}>টার্গেট ({row.stats.targetHitDays}d): +{fmtTk(row.payroll.targetBonusTotal)}</div>
                    </td>
                    <td style={{ padding: '10px 7px' }}>
                      <div style={{ color: '#f87171' }}>রিটার্ন: -{fmtTk(row.payroll.returnPenaltyTotal)}</div>
                      <div style={{ color: '#fca5a5', fontSize: 11 }}>লেট ({row.stats.lateDays}d): -{fmtTk(row.payroll.lateDeductionTotal)}</div>
                    </td>
                    <td style={{ padding: '10px 7px', fontSize: 11.5 }}>
                      <div style={{ color: '#f87171' }}>অগ্রিম: -{fmtTk(row.payroll.advanceTaken + row.payroll.manualDeduction)}</div>
                      <div style={{ color: '#34d399' }}>বোনাস: +{fmtTk(row.payroll.manualBonus)}</div>
                    </td>
                    <td style={{ padding: '10px 7px', fontSize: 15, fontWeight: 800, color: '#6ee7b7' }}>
                      {fmtTk(row.payroll.netPayable)}
                    </td>
                    <td style={{ padding: '10px 7px' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setEditProfileRow(row);
                            setProfileForm({ ...row.profile });
                            setApplyDeptPreset(true);
                          }}
                          style={{ ...btnGhost, padding: '5px 9px', fontSize: 11.5 }}
                        >
                          ⚙️ সেটিংস
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayslipRow(row)}
                          style={{ ...btnPrimary, padding: '5px 10px', fontSize: 11.5 }}
                        >
                          🖨️ পে-স্লিপ
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Salary Advance / Bonus / Deduction Ledger */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15.5, color: '#93c5fd' }}>💳 অগ্রিম বেতন / বোনাস / কর্তন লেজার (অটো-পেরোলে যুক্ত হয়)</h3>
            <form onSubmit={handleAddAdvance} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 14 }}>
              <select value={advUser} onChange={(e) => setAdvUser(e.target.value)} style={inputStyle} required>
                <option value="">স্টাফ সিলেক্ট করুন</option>
                {(overview?.payroll?.rows || []).map((r: any) => (
                  <option key={r.username} value={r.username}>{r.name} (@{r.username})</option>
                ))}
              </select>
              <select value={advType} onChange={(e) => setAdvType(e.target.value as any)} style={inputStyle}>
                <option value="advance">➖ অগ্রিম বেতন (Advance)</option>
                <option value="bonus">➕ অতিরিক্ত বোনাস (Bonus)</option>
                <option value="deduction">➖ জরিমানা / কর্তন (Deduction)</option>
              </select>
              <input type="number" min={1} placeholder="টাকার পরিমাণ (৳)" value={advAmount} onChange={(e) => setAdvAmount(e.target.value)} style={inputStyle} required />
              <input type="text" placeholder="কারণ / নোট (যেমন: ঈদ বোনাস / অগ্রিম)" value={advNote} onChange={(e) => setAdvNote(e.target.value)} style={inputStyle} />
              <button type="submit" disabled={busyAction === 'add_adv'} style={btnPrimary}>+ লেজারে যোগ করুন</button>
            </form>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
              {(overview?.advances || []).map((a: any) => (
                <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.04)', fontSize: 12.5 }}>
                  <div>
                    <strong>{a.staffName}</strong> · <span style={{ color: a.type === 'bonus' ? '#34d399' : '#f87171', fontWeight: 700 }}>{a.type === 'bonus' ? '+' : '-'}{fmtTk(a.amount)} ({a.type})</span> · <span style={{ color: '#94a3b8' }}>{a.month} · {a.note || '-'}</span>
                  </div>
                  <button type="button" onClick={() => handleDeleteAdvance(a.id)} style={{ ...btnGhost, padding: '4px 9px', fontSize: 11, color: '#fca5a5' }}>মুছুন</button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: WAREHOUSE PACKING ACCOUNTABILITY DESK ==================== */}
      {tab === 'packing' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
          <div style={{ ...cardStyle, borderColor: 'rgba(245,158,11,0.3)' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 16, color: '#fde68a' }}>📦 বারকোড স্ক্যান / দ্রুত প্যাকিং ডেস্ক</h3>
            <p style={{ margin: '0 0 12px', fontSize: 12.5, color: '#94a3b8' }}>
              অর্ডার আইডি স্ক্যান বা টাইপ করে Enter চাপুন — অর্ডারে প্যাকারের নাম ও সময় স্থায়ীভাবে রেকর্ড হয়ে যাবে এবং স্ট্যাটাস Processing হবে।
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePackOrder(scanOrderId, packNote);
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}
            >
              <input
                type="text"
                placeholder="অর্ডার আইডি স্ক্যান বা লিখুন (যেমন: ORD-1024)"
                value={scanOrderId}
                onChange={(e) => setScanOrderId(e.target.value)}
                style={{ ...inputStyle, fontSize: 15, fontWeight: 700, padding: '12px 14px' }}
                autoFocus
              />
              <input
                type="text"
                placeholder="প্যাকিং নোট (ঐচ্ছিক, যেমন: বক্স চেকড + গিফট দেওয়া হয়েছে)"
                value={packNote}
                onChange={(e) => setPackNote(e.target.value)}
                style={inputStyle}
              />
              <button type="submit" disabled={!scanOrderId.trim()} style={btnPrimary}>
                ✅ পার্সেল প্যাকড মার্ক করুন
              </button>
            </form>

            <h4 style={{ margin: '0 0 10px', fontSize: 14, color: '#cbd5e1' }}>
              ⏳ প্যাকিং বাকি আছে ({workspace?.queues?.packQueue?.length || 0}টি কনফার্মড অর্ডার)
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
              {(workspace?.queues?.packQueue || []).length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', color: '#64748b', fontSize: 13 }}>✅ সব কনফার্মড অর্ডার প্যাক করা সম্পন্ন!</div>
              ) : (
                (workspace?.queues?.packQueue || []).map((o: any) => (
                  <div key={o.id} style={{ padding: 11, borderRadius: 11, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <strong style={{ color: '#fde68a', fontSize: 13.5 }}>#{o.id} · {o.customerName}</strong>
                      <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 2 }}>{o.items}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>বিল: {fmtTk(o.total)}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction === `pack_${o.id}`}
                      onClick={() => handlePackOrder(o.id)}
                      style={{ ...btnPrimary, padding: '7px 12px', fontSize: 12, whiteSpace: 'nowrap', background: '#10b981', color: '#042f2e' }}
                    >
                      📦 প্যাকড
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#6ee7b7' }}>🧾 সাম্প্রতিক প্যাকিং অ্যাকাউন্ট্যাবিলিটি লগ</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 600, overflowY: 'auto' }}>
              {(overview?.packLogs || workspace?.recentPackLogs || []).length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13 }}>এখনো কোনো প্যাকিং লগ নেই।</div>
              ) : (
                (overview?.packLogs || workspace?.recentPackLogs || []).map((p: any) => (
                  <div key={p.id} style={{ padding: 11, borderRadius: 11, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <strong>#{p.orderId} ({p.itemsCount} আইটেম)</strong>
                      <span style={{ color: '#34d399', fontWeight: 700 }}>👤 {p.packedByName}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 3 }}>{p.itemsSummary}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>
                      🕒 {new Date(p.at).toLocaleString('en-GB')} {p.note ? `· 📝 ${p.note}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: TASKS, LEAVES & MAGIC SALES SCRIPTS ==================== */}
      {tab === 'ops' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
          {/* Tasks */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15.5, color: '#fde68a' }}>📋 ডেডলাইন টাস্ক বোর্ড</h3>
            {isBoss && (
              <form onSubmit={handleCreateTask} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14, padding: 12, borderRadius: 12, background: 'rgba(255,255,255,0.03)' }}>
                <input type="text" placeholder="টাস্কের বিবরণ (যেমন: আজকের ৫০টি পেন্ডিং কল শেষ করা)" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} style={inputStyle} required />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <select value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} style={inputStyle} required>
                    <option value="">স্টাফ সিলেক্ট করুন</option>
                    {(overview?.payroll?.rows || []).map((r: any) => (
                      <option key={r.username} value={r.username}>{r.name}</option>
                    ))}
                  </select>
                  <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as any)} style={inputStyle}>
                    <option value="high">🔴 High Priority</option>
                    <option value="medium">🟡 Medium</option>
                    <option value="low">🟢 Low</option>
                  </select>
                </div>
                <input type="datetime-local" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} style={inputStyle} />
                <button type="submit" disabled={busyAction === 'add_task'} style={btnPrimary}>+ টাস্ক অ্যাসাইন করুন</button>
              </form>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
              {(isBoss ? (overview?.tasks || []) : (workspace?.myTasks || [])).map((t: any) => (
                <div key={t.id} style={{ padding: 11, borderRadius: 11, background: t.status === 'done' ? 'rgba(16,185,129,0.08)' : 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, textDecoration: t.status === 'done' ? 'line-through' : 'none', color: t.status === 'done' ? '#6ee7b7' : '#f8fafc', fontSize: 13 }}>{t.title}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                      👤 @{t.assignedTo} · {t.priority.toUpperCase()} {t.dueAt ? `· ⏳ ${new Date(t.dueAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleTask(t.id, t.status === 'done' ? 'open' : 'done')}
                    style={{ ...btnGhost, padding: '5px 10px', fontSize: 11.5 }}
                  >
                    {t.status === 'done' ? '↩️ রি-ওপেন' : '✅ সম্পন্ন'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Leave Requests */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15.5, color: '#93c5fd' }}>📅 ছুটির আবেদন ও অনুমোদন</h3>
            <form onSubmit={handleRequestLeave} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14, padding: 12, borderRadius: 12, background: 'rgba(255,255,255,0.03)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} style={inputStyle} required />
                <input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} style={inputStyle} required />
              </div>
              <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} style={inputStyle}>
                <option value="Casual Leave">সাধারণ ছুটি (Casual)</option>
                <option value="Sick Leave">অসুস্থতাজনিত ছুটি (Sick)</option>
                <option value="Emergency">জরুরি ছুটি (Emergency)</option>
              </select>
              <input type="text" placeholder="ছুটির কারণ লিখুন..." value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} style={inputStyle} />
              <button type="submit" disabled={busyAction === 'req_leave'} style={btnPrimary}>📅 ছুটির আবেদন পাঠান</button>
            </form>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
              {(isBoss ? (overview?.leaves || []) : (workspace?.myLeaves || [])).map((l: any) => (
                <div key={l.id} style={{ padding: 11, borderRadius: 11, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>{l.staffName} · {l.days} দিন</strong>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: l.status === 'approved' ? 'rgba(16,185,129,0.2)' : l.status === 'rejected' ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)', color: l.status === 'approved' ? '#34d399' : l.status === 'rejected' ? '#fca5a5' : '#fbbf24' }}>
                      {l.status === 'approved' ? '✅ অনুমোদিত' : l.status === 'rejected' ? '❌ বাতিল' : '⏳ অপেক্ষমাণ'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 3 }}>
                    {l.startDate} → {l.endDate} ({l.type}) {l.reason ? `· ${l.reason}` : ''}
                  </div>
                  {isBoss && l.status === 'pending' && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <button type="button" onClick={() => handleReviewLeave(l.id, 'approved')} style={{ ...btnPrimary, padding: '5px 10px', fontSize: 11.5, background: '#10b981', color: '#042f2e' }}>✅ অনুমোদন</button>
                      <button type="button" onClick={() => handleReviewLeave(l.id, 'rejected')} style={{ ...btnGhost, padding: '5px 10px', fontSize: 11.5, color: '#fca5a5' }}>❌ বাতিল</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Magic Bengali Sales Scripts Library */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15.5, color: '#6ee7b7' }}>💬 ১-ক্লিক ম্যাজিক বাংলা সেলস স্ক্রিপ্ট</h3>
            {isBoss && (
              <form onSubmit={handleAddScript} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14, padding: 12, borderRadius: 12, background: 'rgba(255,255,255,0.03)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 8 }}>
                  <input type="text" placeholder="স্ক্রিপ্টের শিরোনাম" value={newScriptTitle} onChange={(e) => setNewScriptTitle(e.target.value)} style={inputStyle} required />
                  <select value={newScriptCat} onChange={(e) => setNewScriptCat(e.target.value)} style={inputStyle}>
                    <option value="upsell">আপসেল</option>
                    <option value="objection">অবজেকশন</option>
                    <option value="rescue">রেসকিউ</option>
                    <option value="followup">ফলো-আপ</option>
                  </select>
                </div>
                <textarea rows={2} placeholder="মেসেজ লিখুন ({name}, {order_id}, {total} ব্যবহার করতে পারবেন)" value={newScriptText} onChange={(e) => setNewScriptText(e.target.value)} style={inputStyle} required />
                <button type="submit" disabled={busyAction === 'add_scr'} style={btnPrimary}>+ নতুন স্ক্রিপ্ট যোগ করুন</button>
              </form>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 420, overflowY: 'auto' }}>
              {scriptsList.map((s: any) => (
                <div key={s.id} style={{ padding: 11, borderRadius: 11, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong style={{ fontSize: 13, color: '#fde68a' }}>{s.title}</strong>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(s.text);
                        showToast('📋 স্ক্রিপ্ট কপি হয়েছে!');
                      }}
                      style={{ ...btnGhost, padding: '3px 9px', fontSize: 11 }}
                    >
                      📋 কপি
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.5 }}>{s.text}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 6: SLA & SECURITY SHIELD ==================== */}
      {tab === 'security' && isBoss && slaDraft && secDraft && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16 }}>
          {/* SLA Config */}
          <div style={cardStyle}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16, color: '#fde68a' }}>⚡ স্মার্ট SLA টাইমার ও অটো-রিঅ্যাসাইনমেন্ট</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}>
                <input type="checkbox" checked={!!slaDraft.enabled} onChange={(e) => setSlaDraft({ ...slaDraft, enabled: e.target.checked })} />
                <span>অটোমেটিক SLA অর্ডার ট্রান্সফার চালু রাখুন</span>
              </label>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>অর্ডার পেন্ডিং থাকার সর্বোচ্চ সময় (মিনিট)</div>
                <input type="number" min={3} max={180} value={slaDraft.orderSlaMinutes || 15} onChange={(e) => setSlaDraft({ ...slaDraft, orderSlaMinutes: Number(e.target.value) })} style={inputStyle} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13 }}>
                <input type="checkbox" checked={!!slaDraft.autoReassignOnTimeout} onChange={(e) => setSlaDraft({ ...slaDraft, autoReassignOnTimeout: e.target.checked })} />
                <span>সময় পার হলে অন্য অনলাইন স্টাফকে অটো-ট্রান্সফার করুন</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13 }}>
                <input type="checkbox" checked={!!slaDraft.autoReassignOnBreakOrOffline} onChange={(e) => setSlaDraft({ ...slaDraft, autoReassignOnBreakOrOffline: e.target.checked })} />
                <span>স্টাফ ব্রেক / ছুটি / অফলাইনে থাকলে অর্ডার অন্য অ্যাক্টিভ স্টাফকে দিন</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13 }}>
                <input type="checkbox" checked={!!slaDraft.notifyManagerOnBreach} onChange={(e) => setSlaDraft({ ...slaDraft, notifyManagerOnBreach: e.target.checked })} />
                <span>SLA মিস হলে মালিককে নোটিফিকেশন দিন</span>
              </label>
              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <button type="button" disabled={busyAction === 'save_cfg'} onClick={handleSaveSecurityConfig} style={btnPrimary}>💾 সেটিংস সেভ করুন</button>
                <button type="button" disabled={busyAction === 'run_sla'} onClick={handleRunSlaNow} style={btnGhost}>⚡ এখনই SLA চেক চালান</button>
              </div>
            </div>
          </div>

          {/* Office Wi-Fi IP Lock & Anti-Leak Security */}
          <div style={{ ...cardStyle, borderColor: 'rgba(59,130,246,0.35)' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 16, color: '#93c5fd' }}>🛡️ অফিস ওয়াই-ফাই IP লক ও ডাটা-লিক সুরক্ষা</h3>
            <div style={{ padding: '9px 12px', borderRadius: 10, background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)', fontSize: 12, color: '#6ee7b7', marginBottom: 12 }}>
              ✅ নিরাপত্তা গ্যারান্টি: <strong>স্টোর ওনার (Owner)</strong> কখনোই Office IP Lock-এ ব্লক হবেন না — আপনি বিশ্বের যেকোনো জায়গা থেকে লগইন করতে পারবেন।
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', fontSize: 13.5 }}>
                <input type="checkbox" checked={!!secDraft.ipLockEnabled} onChange={(e) => setSecDraft({ ...secDraft, ipLockEnabled: e.target.checked })} />
                <span>শুধু অনুমোদিত অফিস Wi-Fi IP থেকে স্টাফ লগইন করতে পারবে</span>
              </label>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 6 }}>অনুমোদিত অফিস IP তালিকা (আপনার বর্তমান IP: <code style={{ color: '#fde68a' }}>{overview?.currentIp}</code>)</div>
                <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <input type="text" placeholder="যেমন: 103.112.45.10" value={newAllowedIp} onChange={(e) => setNewAllowedIp(e.target.value)} style={inputStyle} />
                  <button
                    type="button"
                    onClick={() => {
                      const ip = newAllowedIp.trim();
                      if (!ip) return;
                      const list = Array.from(new Set([...(secDraft.allowedIps || []), ip]));
                      setSecDraft({ ...secDraft, allowedIps: list });
                      setNewAllowedIp('');
                    }}
                    style={btnGhost}
                  >
                    + যোগ
                  </button>
                  {overview?.currentIp && (
                    <button
                      type="button"
                      onClick={() => {
                        const list = Array.from(new Set([...(secDraft.allowedIps || []), overview.currentIp]));
                        setSecDraft({ ...secDraft, allowedIps: list });
                      }}
                      style={{ ...btnPrimary, whiteSpace: 'nowrap', fontSize: 11.5 }}
                    >
                      + আমার IP
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(secDraft.allowedIps || []).map((ip: string) => (
                    <span key={ip} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 99, background: 'rgba(59,130,246,0.18)', border: '1px solid rgba(59,130,246,0.35)', fontSize: 12 }}>
                      {ip}
                      <button
                        type="button"
                        onClick={() => setSecDraft({ ...secDraft, allowedIps: (secDraft.allowedIps || []).filter((x: string) => x !== ip) })}
                        style={{ background: 'none', border: 'none', color: '#fca5a5', cursor: 'pointer', fontWeight: 800 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>দৈনিক সর্বোচ্চ ব্রেক লিমিট (মিনিট)</div>
                  <input type="number" min={10} max={180} value={secDraft.maxBreakMinutesPerDay || 45} onChange={(e) => setSecDraft({ ...secDraft, maxBreakMinutesPerDay: Number(e.target.value) })} style={inputStyle} />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5, paddingTop: 18 }}>
                  <input type="checkbox" checked={!!secDraft.enforceMaskedPhoneDefault} onChange={(e) => setSecDraft({ ...secDraft, enforceMaskedPhoneDefault: e.target.checked })} />
                  <span>ডিফল্ট Masked Phone (`017****4762`)</span>
                </label>
              </div>
              <button type="button" disabled={busyAction === 'save_cfg'} onClick={handleSaveSecurityConfig} style={btnPrimary}>💾 সিকিউরিটি সেটিংস সেভ করুন</button>
            </div>
          </div>

          {/* Department Role Presets Reference */}
          <div style={{ ...cardStyle, gridColumn: '1 / -1' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15.5, color: '#fde68a' }}>🎭 ডিপার্টমেন্ট রোল প্রিসেটসমূহ (পেরোল ট্যাবে যেকোনো স্টাফের ⚙️ সেটিংস থেকে ১ ক্লিকে অ্যাপ্লাই করুন)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
              {Object.entries(overview?.departmentPresets || {}).map(([key, p]: [string, any]) => (
                <div key={key} style={{ padding: 12, borderRadius: 12, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div style={{ fontWeight: 800, color: '#fef3c7', fontSize: 13.5 }}>{p.labelBn}</div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', marginBottom: 6 }}>Role: {p.role}</div>
                  <div style={{ fontSize: 11.5, color: '#cbd5e1', lineHeight: 1.6 }}>
                    • Masked Phone: {p.permissions?.maskPhone ? '🔒 হ্যাঁ' : '🔓 না'}<br />
                    • CSV এক্সপোর্ট: {p.permissions?.canExportCsv ? '✅ হ্যাঁ' : '❌ নিষিদ্ধ'}<br />
                    • লাভ/ক্রয়মূল্য দেখা: {p.permissions?.viewProfit ? '✅ হ্যাঁ' : '❌ গোপন'}<br />
                    • প্যাকিং/কুরিয়ার: {p.permissions?.canPackOrders ? '📦 হ্যাঁ' : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SEND MAGIC SCRIPT VIA WHATSAPP ==================== */}
      {scriptModalOrder && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 9990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ ...cardStyle, width: '100%', maxWidth: 560, borderColor: 'rgba(16,185,129,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: '#6ee7b7' }}>💬 ১-ক্লিক WhatsApp সেলস স্ক্রিপ্ট (#{scriptModalOrder.id})</h3>
              <button type="button" onClick={() => setScriptModalOrder(null)} style={btnGhost}>✕</button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {scriptsList.map((s: any) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setCustomScriptText(renderScriptWithOrder(s.text, scriptModalOrder))}
                  style={{ ...btnGhost, padding: '5px 10px', fontSize: 11.5 }}
                >
                  {s.title}
                </button>
              ))}
            </div>
            <textarea
              rows={5}
              value={customScriptText}
              onChange={(e) => setCustomScriptText(e.target.value)}
              style={{ ...inputStyle, lineHeight: 1.5 }}
            />
            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 6 }}>
              🔒 কাস্টমারের নম্বর মাস্ক করা থাকলেও সার্ভার নিরাপদে সরাসরি WhatsApp-এ এই মেসেজ পাঠিয়ে দেবে।
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(customScriptText);
                  showToast('📋 মেসেজ কপি হয়েছে!');
                }}
                style={btnGhost}
              >
                📋 শুধু কপি
              </button>
              <button
                type="button"
                disabled={busyAction === 'send_script'}
                onClick={() => handleSendScriptWhatsApp(scriptModalOrder.id, customScriptText)}
                style={{ ...btnPrimary, background: '#10b981', color: '#042f2e' }}
              >
                {busyAction === 'send_script' ? '⏳ পাঠানো হচ্ছে...' : '📲 সরাসরি WhatsApp পাঠান'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECORD UPSELL / COMBO BONUS ==================== */}
      {upsellOrder && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 9990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleRecordUpsell} style={{ ...cardStyle, width: '100%', maxWidth: 460, borderColor: 'rgba(245,158,11,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: '#fde68a' }}>🚀 আপসেল / কম্বো যোগ করুন (#{upsellOrder.id})</h3>
              <button type="button" onClick={() => setUpsellOrder(null)} style={btnGhost}>✕</button>
            </div>
            <div style={{ fontSize: 12.5, color: '#94a3b8', marginBottom: 12 }}>
              বর্তমান বিল: <strong style={{ color: '#fff' }}>{fmtTk(upsellOrder.total)}</strong> · অতিরিক্ত পণ্য যোগ করলে অর্ডারের বিল আপডেট হবে এবং আপনার পেরোলে আপসেল বোনাস জমা হবে!
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input type="text" placeholder="অতিরিক্ত পণ্যের নাম (যেমন: 2nd Bottle Combo)" value={upsellItemName} onChange={(e) => setUpsellItemName(e.target.value)} style={inputStyle} required />
              <input type="number" min={1} placeholder="যোগ হওয়া অতিরিক্ত টাকা (৳)" value={upsellAmount} onChange={(e) => setUpsellAmount(e.target.value)} style={inputStyle} required />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
                <button type="button" onClick={() => setUpsellOrder(null)} style={btnGhost}>বাতিল</button>
                <button type="submit" disabled={busyAction === 'upsell'} style={btnPrimary}>✅ আপসেল সেভ করুন</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: SCHEDULE CALLBACK ALARM ==================== */}
      {cbModalOrder && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.72)', zIndex: 9990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleScheduleCallback} style={{ ...cardStyle, width: '100%', maxWidth: 440, borderColor: 'rgba(245,158,11,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: '#fcd34d' }}>⏰ কল-ব্যাক অ্যালার্ম (#{cbModalOrder.id})</h3>
              <button type="button" onClick={() => setCbModalOrder(null)} style={btnGhost}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ fontSize: 12, color: '#94a3b8' }}>কখন কল দিতে হবে?</label>
              <input type="datetime-local" value={cbTime} onChange={(e) => setCbTime(e.target.value)} style={inputStyle} required />
              <input type="text" placeholder="নোট (যেমন: বিকেল ৫টায় কল দিতে বলেছে)" value={cbNote} onChange={(e) => setCbNote(e.target.value)} style={inputStyle} />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
                <button type="button" onClick={() => setCbModalOrder(null)} style={btnGhost}>বাতিল</button>
                <button type="submit" disabled={busyAction === 'cb_save'} style={btnPrimary}>⏰ অ্যালার্ম সেট করুন</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: EDIT STAFF PAYROLL PROFILE & DEPT PRESET ==================== */}
      {editProfileRow && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 9990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onSubmit={handleSaveStaffProfile} style={{ ...cardStyle, width: '100%', maxWidth: 540, maxHeight: '90vh', overflowY: 'auto', borderColor: 'rgba(245,158,11,0.45)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, color: '#fde68a' }}>⚙️ {editProfileRow.name} — স্যালারি ও ডিপার্টমেন্ট প্রিসেট</h3>
              <button type="button" onClick={() => setEditProfileRow(null)} style={btnGhost}>✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>ডিপার্টমেন্ট রোল প্রিসেট</div>
                <select value={profileForm.department || 'telesales'} onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })} style={inputStyle}>
                  {Object.entries(DEPT_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 12, color: '#93c5fd', cursor: 'pointer' }}>
                  <input type="checkbox" checked={applyDeptPreset} onChange={(e) => setApplyDeptPreset(e.target.checked)} />
                  <span>এই ডিপার্টমেন্টের সিকিউরিটি পারমিশন (Masked Phone / No CSV Export) অটো অ্যাপ্লাই করুন</span>
                </label>
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>মূল বেতন (৳/মাস)</div>
                <input type="number" value={profileForm.baseSalary ?? 0} onChange={(e) => setProfileForm({ ...profileForm, baseSalary: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>ডেলিভারড কমিশন (৳/অর্ডার)</div>
                <input type="number" value={profileForm.deliveredCommission ?? 0} onChange={(e) => setProfileForm({ ...profileForm, deliveredCommission: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>আপসেল বোনাস (%)</div>
                <input type="number" value={profileForm.upsellBonusPercent ?? 5} onChange={(e) => setProfileForm({ ...profileForm, upsellBonusPercent: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>ডেইলি টার্গেট হিট বোনাস (৳/দিন)</div>
                <input type="number" value={profileForm.dailyTargetBonus ?? 100} onChange={(e) => setProfileForm({ ...profileForm, dailyTargetBonus: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>রিটার্ন ছাড় লিমিট (%)</div>
                <input type="number" value={profileForm.returnPenaltyThresholdPct ?? 15} onChange={(e) => setProfileForm({ ...profileForm, returnPenaltyThresholdPct: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>অতিরিক্ত রিটার্ন জরিমানা (৳/অর্ডার)</div>
                <input type="number" value={profileForm.returnPenalty ?? 15} onChange={(e) => setProfileForm({ ...profileForm, returnPenalty: e.target.value })} style={inputStyle} />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>দেরিতে লগইন (Late) কর্তন (৳/দিন)</div>
                <input type="number" value={profileForm.lateDeductionPerDay ?? 50} onChange={(e) => setProfileForm({ ...profileForm, lateDeductionPerDay: e.target.value })} style={inputStyle} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" onClick={() => setEditProfileRow(null)} style={btnGhost}>বাতিল</button>
              <button type="submit" disabled={busyAction === 'save_profile'} style={btnPrimary}>💾 প্রোফাইল সেভ করুন</button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: PAYSLIP PREVIEW & 1-CLICK PRINT/PDF ==================== */}
      {payslipRow && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 9990, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ ...cardStyle, width: '100%', maxWidth: 560, borderColor: 'rgba(16,185,129,0.5)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: 17, color: '#6ee7b7' }}>🧾 পে-স্লিপ প্রিভিউ — {payslipRow.name} ({payslipRow.month})</h3>
              <button type="button" onClick={() => setPayslipRow(null)} style={btnGhost}>✕</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13, background: 'rgba(255,255,255,0.03)', padding: 14, borderRadius: 12 }}>
              <div>মূল বেতন:</div><div style={{ textAlign: 'right', fontWeight: 700 }}>{fmtTk(payslipRow.payroll.baseSalary)}</div>
              <div>ডেলিভারড কমিশন ({payslipRow.stats.delivered}টি):</div><div style={{ textAlign: 'right', color: '#34d399', fontWeight: 700 }}>+{fmtTk(payslipRow.payroll.commissionEarned)}</div>
              <div>আপসেল বোনাস ({fmtTk(payslipRow.stats.upsellRevenue)}):</div><div style={{ textAlign: 'right', color: '#fbbf24', fontWeight: 700 }}>+{fmtTk(payslipRow.payroll.upsellBonus)}</div>
              <div>ডেইলি টার্গেট বোনাস ({payslipRow.stats.targetHitDays} দিন):</div><div style={{ textAlign: 'right', color: '#60a5fa', fontWeight: 700 }}>+{fmtTk(payslipRow.payroll.targetBonusTotal)}</div>
              <div>অতিরিক্ত বোনাস:</div><div style={{ textAlign: 'right', color: '#34d399', fontWeight: 700 }}>+{fmtTk(payslipRow.payroll.manualBonus)}</div>
              <div>রিটার্ন পেনাল্টি ({payslipRow.stats.returnRatePct}%):</div><div style={{ textAlign: 'right', color: '#f87171', fontWeight: 700 }}>-{fmtTk(payslipRow.payroll.returnPenaltyTotal)}</div>
              <div>লেট কর্তন ({payslipRow.stats.lateDays} দিন):</div><div style={{ textAlign: 'right', color: '#f87171', fontWeight: 700 }}>-{fmtTk(payslipRow.payroll.lateDeductionTotal)}</div>
              <div>অগ্রিম বেতন / অন্যান্য কর্তন:</div><div style={{ textAlign: 'right', color: '#f87171', fontWeight: 700 }}>-{fmtTk(payslipRow.payroll.advanceTaken + payslipRow.payroll.manualDeduction)}</div>
              <div style={{ gridColumn: '1 / -1', borderTop: '1px solid rgba(255,255,255,0.12)', marginTop: 6, paddingTop: 10, display: 'flex', justifyContent: 'space-between', fontSize: 17, fontWeight: 800, color: '#6ee7b7' }}>
                <span>নেট প্রাপ্য বেতন (Net Payable)</span>
                <span>{fmtTk(payslipRow.payroll.netPayable)}</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" onClick={() => setPayslipRow(null)} style={btnGhost}>বন্ধ করুন</button>
              <button type="button" onClick={() => handlePrintPayslip(payslipRow)} style={btnPrimary}>🖨️ প্রিন্ট / PDF সেভ করুন</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
