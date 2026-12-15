import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useStoreLanguage } from './language';
import './CorporateTeamPortal.css';

type Props = {
  products?: any[];
  ownerEmail?: string;
  onUpdateOwnerEmail?: (email: string) => Promise<void>;
  onSendOwnerTestOtp?: () => Promise<void>;
  resendConnected?: boolean;
  resendSender?: string;
};

type SubTab = 'directory' | 'orgchart' | 'supervisor' | 'sessions' | 'owner';

function getToken(): string {
  try {
    return localStorage.getItem('dot_admin') || localStorage.getItem('dot_admin_token') || '';
  } catch {
    return '';
  }
}

async function hrFetch(path: string, opts: RequestInit = {}) {
  const token = getToken();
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

const fmtTk = (n: number | undefined | null) => `৳${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const Icons = {
  building: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M9 22v-4h6v4" /><path d="M8 6h.01" /><path d="M16 6h.01" /><path d="M12 6h.01" /><path d="M12 10h.01" /><path d="M12 14h.01" /><path d="M16 10h.01" /><path d="M16 14h.01" /><path d="M8 10h.01" /><path d="M8 14h.01" /></svg>,
  users: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>,
  org: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="2" width="6" height="6" rx="1" /><rect x="2" y="16" width="6" height="6" rx="1" /><rect x="16" y="16" width="6" height="6" rx="1" /><path d="M12 8v4" /><path d="M5 16v-2a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2" /></svg>,
  bot: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2" /><circle cx="12" cy="5" r="2" /><path d="M12 7v4" /><line x1="8" y1="16" x2="8.01" y2="16" /><line x1="16" y1="16" x2="16.01" y2="16" /></svg>,
  radio: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="2" /><path d="M16.24 7.76a6 6 0 0 1 0 8.49" /><path d="M7.76 16.24a6 6 0 0 1 0-8.49" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /><path d="M4.93 19.07a10 10 0 0 1 0-14.14" /></svg>,
  shield: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>,
  plus: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>,
  refresh: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10" /><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" /></svg>,
  send: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>,
  zap: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>,
};

const EMPTY_WIZARD = {
  id: '',
  mode: 'create' as 'create' | 'edit' | 'clone',
  tier: 'management_executive',
  designationId: 'sales_executive',
  designation: 'Sales Executive / Telesales',
  department: 'Sales & Telesales',
  role: 'staff',
  name: '',
  employeeId: '',
  phone: '',
  joiningDate: todayStr(),
  reportsTo: 'owner',
  baseSalary: 10000,
  dailyTarget: 25,
  commissionPerOrder: 15,
  shiftStart: '10:00',
  shiftEnd: '20:00',
  panelLoginEnabled: true,
  username: '',
  email: '',
  password: '',
  skipOtp: false,
  mustChangePassword: false,
  allowedTabs: ['dashboard', 'staff_hub', 'orders', 'calls', 'customers', 'courier_intelligence', 'fraud'] as string[],
  accessAllProducts: true,
  allowedProducts: [] as string[],
  enforceShiftHours: false,
  singleDeviceOnly: true,
  maxDiscountTk: 0,
  expiresAt: '',
  sendWelcomeOnSave: false,
  permissions: {
    canCancel: false,
    canEditPrice: false,
    canExportCsv: false,
    maskPhone: true,
    viewOnlyAssignedOrders: true,
    hideCostAndProfit: true,
    protectShippedOrders: true,
    canDeleteOrder: false,
    canBookCourier: false,
    canPackOrders: false,
    canViewCampaigns: false,
    canViewWhatsApp: false,
    canViewFinance: false,
    canAccessSaika: false,
  } as Record<string, boolean>,
};

export function CorporateTeamPortal({
  products = [],
  ownerEmail = '',
  onUpdateOwnerEmail,
  onSendOwnerTestOtp,
  resendConnected = false,
  resendSender = '',
}: Props) {
  const adminLang = useStoreLanguage();
  const isBn = adminLang === 'bn';
  const L = (en: string, bn: string) => (isBn ? bn : en);

  const [subTab, setSubTab] = useState<SubTab>('directory');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState('');

  // Server Data
  const [meta, setMeta] = useState<any>(null);
  const [supervisor, setSupervisor] = useState<any>(null);
  const [supDraft, setSupDraft] = useState<any>(null);

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [tierFilter, setTierFilter] = useState('all');
  const [deptFilter, setDeptFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // 3-Step Employee Wizard Modal
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [wf, setWf] = useState<typeof EMPTY_WIZARD>({ ...EMPTY_WIZARD });

  // Owner email & personal WhatsApp edit
  const [editOwnerEmail, setEditOwnerEmail] = useState(ownerEmail || '');
  const [editOwnerWa, setEditOwnerWa] = useState('');
  useEffect(() => {
    if (ownerEmail) setEditOwnerEmail(ownerEmail);
  }, [ownerEmail]);

  const notify = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ text, type });
    setTimeout(() => setToast((p) => (p?.text === text ? null : p)), 4000);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [m, sup] = await Promise.all([
        hrFetch('/api/admin/hr/meta'),
        hrFetch('/api/admin/hr/supervisor'),
      ]);
      setMeta(m);
      setSupervisor(sup);
      setSupDraft((prev: any) => prev || sup.config);
      if (m?.ownerWhatsappPhone !== undefined) {
        setEditOwnerWa((prev) => prev || m.ownerWhatsappPhone || '');
      }
    } catch (err: any) {
      notify(err?.message || 'Failed to load corporate HR data', 'err');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const users: any[] = meta?.users || [];
  const liveSessions: any[] = meta?.liveSessions || [];
  const designations: any[] = meta?.designations || [];
  const menuMatrix: any[] = meta?.menuMatrix || [];

  const sessionsByUser = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const s of liveSessions) {
      const k = String(s.username || '').toLowerCase();
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(s);
    }
    return map;
  }, [liveSessions]);

  const departments = useMemo(() => {
    return Array.from(new Set(users.map((u) => u.department).filter(Boolean))).sort();
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return users.filter((u) => {
      if (tierFilter !== 'all' && u.tier !== tierFilter) return false;
      if (deptFilter !== 'all' && u.department !== deptFilter) return false;
      const isOnline = sessionsByUser.has(String(u.username || '').toLowerCase());
      if (statusFilter === 'online' && !isOnline) return false;
      if (statusFilter === 'suspended' && !u.suspended) return false;
      if (statusFilter === 'hr_only' && u.panelLoginEnabled !== false) return false;
      if (statusFilter === 'active' && (u.suspended || u.panelLoginEnabled === false)) return false;
      if (q) {
        const hay = `${u.name} ${u.username} ${u.employeeId} ${u.designation} ${u.department} ${u.phone} ${u.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, searchQ, tierFilter, deptFilter, statusFilter, sessionsByUser]);

  // KPIs
  const totalEmployees = users.length;
  const onlineStaffCount = useMemo(() => {
    const uniq = new Set(liveSessions.filter((s) => s.role !== 'owner').map((s) => s.username));
    return uniq.size;
  }, [liveSessions]);
  const panelCount = users.filter((u) => u.panelLoginEnabled !== false).length;
  const hrOnlyCount = users.filter((u) => u.panelLoginEnabled === false).length;
  const suspendedCount = users.filter((u) => u.suspended).length;

  // Apply Designation Preset inside Wizard
  const applyDesignationPreset = (desId: string) => {
    const found = designations.find((d) => d.id === desId);
    if (!found) {
      setWf((s) => ({ ...s, designationId: 'custom' }));
      return;
    }
    setWf((s) => ({
      ...s,
      designationId: found.id,
      designation: found.title,
      tier: found.tier,
      department: found.department,
      role: found.role,
      panelLoginEnabled: found.panelLoginEnabled,
      baseSalary: s.mode === 'create' ? found.baseSalary : s.baseSalary,
      allowedTabs: Array.isArray(found.allowedTabs) ? [...found.allowedTabs] : [],
      permissions: { ...EMPTY_WIZARD.permissions, ...(found.permissions || {}) },
    }));
  };

  const openCreateWizard = () => {
    const def = designations.find((d) => d.id === 'sales_executive');
    setWf({
      ...EMPTY_WIZARD,
      mode: 'create',
      allowedTabs: def?.allowedTabs ? [...def.allowedTabs] : [...EMPTY_WIZARD.allowedTabs],
      permissions: { ...EMPTY_WIZARD.permissions, ...(def?.permissions || {}) },
    });
    setWizardStep(1);
    setWizardOpen(true);
  };

  const openEditOrCloneWizard = (u: any, mode: 'edit' | 'clone') => {
    const matchedDes = designations.find((d) => d.title.toLowerCase() === String(u.designation || '').toLowerCase());
    setWf({
      ...EMPTY_WIZARD,
      mode,
      id: mode === 'edit' ? u.id : '',
      tier: u.tier || 'management_executive',
      designationId: matchedDes ? matchedDes.id : 'custom',
      designation: u.designation || '',
      department: u.department || 'Sales & Telesales',
      role: u.role || 'staff',
      name: mode === 'edit' ? u.name : '',
      employeeId: mode === 'edit' ? (u.employeeId || '') : '',
      phone: mode === 'edit' ? (u.phone || '') : '',
      joiningDate: mode === 'edit' ? (u.joiningDate || todayStr()) : todayStr(),
      reportsTo: u.reportsTo || 'owner',
      baseSalary: Number(u.baseSalary || 0),
      dailyTarget: Number(u.dailyTarget ?? 25),
      commissionPerOrder: Number(u.commissionPerOrder ?? 0),
      shiftStart: u.shiftStart || '10:00',
      shiftEnd: u.shiftEnd || '20:00',
      panelLoginEnabled: u.panelLoginEnabled !== false,
      username: mode === 'edit' ? u.username : '',
      email: mode === 'edit' ? (u.email || '') : '',
      password: '',
      skipOtp: !!u.skipOtp,
      mustChangePassword: !!u.mustChangePassword,
      allowedTabs: Array.isArray(u.allowedTabs) ? [...u.allowedTabs] : menuMatrix.map((m) => m.id),
      accessAllProducts: !Array.isArray(u.allowedProducts) || u.allowedProducts.length === 0,
      allowedProducts: Array.isArray(u.allowedProducts) ? [...u.allowedProducts] : [],
      enforceShiftHours: !!u.enforceShiftHours,
      singleDeviceOnly: !!u.singleDeviceOnly,
      maxDiscountTk: Number(u.maxDiscountTk ?? 0),
      expiresAt: u.expiresAt ? String(u.expiresAt).slice(0, 10) : '',
      sendWelcomeOnSave: false,
      permissions: { ...EMPTY_WIZARD.permissions, ...(u.permissions || {}), canAccessSaika: !!u.canAccessSaika },
    });
    setWizardStep(1);
    setWizardOpen(true);
  };

  const handleSaveWizard = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('save_emp');
    try {
      const payload: any = {
        name: wf.name.trim(),
        employeeId: wf.employeeId.trim() || undefined,
        tier: wf.tier,
        designation: wf.designation.trim(),
        department: wf.department.trim(),
        role: wf.role,
        phone: wf.phone.trim(),
        joiningDate: wf.joiningDate,
        reportsTo: wf.reportsTo,
        baseSalary: Number(wf.baseSalary || 0),
        dailyTarget: Number(wf.dailyTarget || 25),
        commissionPerOrder: Number(wf.commissionPerOrder || 0),
        shiftStart: wf.shiftStart,
        shiftEnd: wf.shiftEnd,
        panelLoginEnabled: wf.panelLoginEnabled,
        username: wf.username.trim(),
        email: wf.email.trim(),
        skipOtp: wf.skipOtp,
        mustChangePassword: wf.mustChangePassword,
        allowedTabs: wf.panelLoginEnabled ? wf.allowedTabs : [],
        allowedProducts: wf.accessAllProducts ? [] : wf.allowedProducts,
        enforceShiftHours: wf.enforceShiftHours,
        singleDeviceOnly: wf.singleDeviceOnly,
        maxDiscountTk: Number(wf.maxDiscountTk || 0),
        expiresAt: wf.expiresAt ? new Date(`${wf.expiresAt}T23:59:59+06:00`).toISOString() : '',
        permissions: wf.permissions,
        canAccessSaika: !!wf.permissions.canAccessSaika,
      };
      if (wf.password) payload.password = wf.password;

      let savedUser: any;
      if (wf.mode === 'edit' && wf.id) {
        savedUser = await hrFetch(`/api/admin/users/${encodeURIComponent(wf.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        notify(L(`Updated ${savedUser.name} (${savedUser.employeeId})`, `${savedUser.name}-এর প্রোফাইল আপডেট হয়েছে`));
      } else {
        savedUser = await hrFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify(L(`Created employee ${savedUser.name} (${savedUser.employeeId})`, `নতুন এমপ্লয়ি ${savedUser.name} (${savedUser.employeeId}) যুক্ত হয়েছে`));
      }

      if (wf.sendWelcomeOnSave && savedUser?.id) {
        await hrFetch(`/api/admin/hr/users/${encodeURIComponent(savedUser.id)}/send-welcome`, {
          method: 'POST',
          body: JSON.stringify({ tempPassword: wf.password || '' }),
        }).catch(() => {});
      }

      setWizardOpen(false);
      await loadAll(true);
    } catch (err: any) {
      notify(err?.message || 'Save failed', 'err');
    } finally {
      setBusy('');
    }
  };

  const handleToggleSuspend = async (u: any) => {
    setBusy(`sus_${u.id}`);
    try {
      const r = await hrFetch(`/api/admin/hr/users/${encodeURIComponent(u.id)}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ suspended: !u.suspended }),
      });
      notify(
        r.suspended
          ? L(`${u.name} suspended (${r.kickedSessions} session(s) revoked)`, `${u.name} সাসপেন্ড করা হয়েছে (${r.kickedSessions}টি সেশন লগআউট)`)
          : L(`${u.name} reactivated`, `${u.name} পুনরায় সক্রিয় করা হয়েছে`)
      );
      await loadAll(true);
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleForceLogout = async (u: any) => {
    setBusy(`kick_${u.id}`);
    try {
      const r = await hrFetch(`/api/admin/hr/users/${encodeURIComponent(u.id)}/force-logout`, { method: 'POST' });
      notify(L(`Logged out ${u.name} from ${r.kickedSessions} device(s)`, `${u.name}-কে ${r.kickedSessions}টি ডিভাইস থেকে লগআউট করা হয়েছে`));
      await loadAll(true);
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleSendWelcome = async (u: any) => {
    setBusy(`wel_${u.id}`);
    try {
      const r = await hrFetch(`/api/admin/hr/users/${encodeURIComponent(u.id)}/send-welcome`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      notify(
        r.ok
          ? L(`Welcome sent (WA: ${r.waSent ? 'Yes' : 'No'}, Email: ${r.emailSent ? 'Yes' : 'No'})`, `ওয়েলকাম মেসেজ পাঠানো হয়েছে (WA: ${r.waSent ? 'হ্যাঁ' : 'না'}, Email: ${r.emailSent ? 'হ্যাঁ' : 'না'})`)
          : L('Could not send — check employee phone/email & WhatsApp connection', 'পাঠানো যায়নি — ফোন/ইমেইল ও WhatsApp চেক করুন'),
        r.ok ? 'ok' : 'err'
      );
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleRemoveUser = async (u: any) => {
    if (!window.confirm(L(`Permanently remove ${u.name}? Tip: Use Suspend to keep payroll & audit history.`, `${u.name}-কে স্থায়ীভাবে মুছবেন? (হিস্ট্রি রাখতে চাইলে Suspend ব্যবহার করুন)`))) return;
    setBusy(`del_${u.id}`);
    try {
      await hrFetch(`/api/admin/users/${encodeURIComponent(u.id)}`, { method: 'DELETE' });
      notify(L(`${u.name} removed`, `${u.name}-কে মুছে ফেলা হয়েছে`));
      await loadAll(true);
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleKickSession = async (key: string) => {
    setBusy(`ks_${key}`);
    try {
      await hrFetch(`/api/admin/hr/sessions/${encodeURIComponent(key)}/kick`, { method: 'POST' });
      notify(L('Device session terminated', 'ডিভাইস সেশন বন্ধ করা হয়েছে'));
      await loadAll(true);
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleLogoutAllStaff = async () => {
    if (!window.confirm(L('Force logout ALL staff & managers from every device? (Owner stays logged in)', 'মালিক বাদে সব স্টাফ ও ম্যানেজারকে সব ডিভাইস থেকে লগআউট করবেন?'))) return;
    setBusy('kick_all');
    try {
      const r = await hrFetch('/api/admin/hr/logout-all-staff', { method: 'POST' });
      notify(L(`Emergency logout complete: ${r.kickedSessions} session(s) terminated`, `${r.kickedSessions}টি স্টাফ সেশন বন্ধ করা হয়েছে`));
      await loadAll(true);
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleSaveSupervisorConfig = async () => {
    setBusy('sup_save');
    try {
      const r = await hrFetch('/api/admin/hr/supervisor/config', {
        method: 'POST',
        body: JSON.stringify({ config: supDraft }),
      });
      setSupDraft({ ...r.config });
      notify(L('Saika AI HR Supervisor settings saved', 'Saika AI HR সুপারভাইজার সেটিংস সেভ হয়েছে'));
      await loadAll(true);
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleRunSupervisorCheck = async (mode: 'attendance' | 'mistakes' | 'morning_report' | 'nightly_report' | 'all') => {
    setBusy(`sup_${mode}`);
    try {
      const r = await hrFetch('/api/admin/hr/supervisor/run-check', {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      if (mode === 'attendance') {
        notify(L(`Attendance check done: ${r.attendance?.checkInsSent || 0} check-in(s) sent, ${r.attendance?.escalated || 0} escalated.`, `হাজিরা চেক সম্পন্ন: ${r.attendance?.checkInsSent || 0} জনকে খোঁজ নেওয়া হয়েছে, ${r.attendance?.escalated || 0}টি এস্কালেট হয়েছে।`));
      } else if (mode === 'mistakes') {
        notify(L(`Mistake scan done: ${r.mistakes?.found || 0} issue(s) found (${r.mistakes?.coached || 0} coached, ${r.mistakes?.escalatedToOwner || 0} alerts).`, `ভুল স্ক্যান সম্পন্ন: ${r.mistakes?.found || 0}টি ইস্যু ধরা পড়েছে।`));
      } else {
        notify(L(`Report sent! WA: ${r.report?.report?.whatsappSent ? 'Sent' : 'No'}, Email: ${r.report?.report?.emailSent ? 'Sent' : 'No'}`, `রিপোর্ট পাঠানো হয়েছে! WA: ${r.report?.report?.whatsappSent ? 'হ্যাঁ' : 'না'}, Email: ${r.report?.report?.emailSent ? 'হ্যাঁ' : 'না'}`));
      }
      await loadAll(true);
    } catch (err: any) {
      notify(err.message, 'err');
    } finally {
      setBusy('');
    }
  };

  const handleSaveOwnerWa = async () => {
    setBusy('save_owner_wa');
    try {
      const r = await hrFetch('/api/admin/owner-whatsapp', {
        method: 'PUT',
        body: JSON.stringify({ phone: editOwnerWa.trim() }),
      });
      setEditOwnerWa(r.ownerWhatsappPhone || '');
      notify(L('Store Owner personal WhatsApp number saved!', 'স্টোর ওনারের পার্সোনাল WhatsApp নম্বর সেভ হয়েছে!'));
      await loadAll(true);
    } catch (err: any) {
      notify(err?.message || 'Failed to save WhatsApp number', 'err');
    } finally {
      setBusy('');
    }
  };

  const handleTestOwnerWa = async () => {
    setBusy('test_owner_wa');
    try {
      const r = await hrFetch('/api/admin/owner-whatsapp/test', {
        method: 'POST',
        body: JSON.stringify({ phone: editOwnerWa.trim() }),
      });
      notify(L(`Test WhatsApp delivered to ${r.sentTo}!`, `${r.sentTo} নম্বরে টেস্ট WhatsApp পাঠানো হয়েছে!`));
    } catch (err: any) {
      notify(err?.message || 'Test WhatsApp failed', 'err');
    } finally {
      setBusy('');
    }
  };

  // Group menuMatrix by group for Step 2
  const menuGroups = useMemo(() => {
    const g: Record<string, any[]> = {};
    for (const item of menuMatrix) {
      if (!g[item.group]) g[item.group] = [];
      g[item.group].push(item);
    }
    return g;
  }, [menuMatrix]);

  if (loading && !meta) {
    return <div className="ct-panel" style={{ padding: 40, textAlign: 'center', color: '#8b8fa3' }}>{L('Loading Corporate HR & Access Portal...', 'কর্পোরেট HR ও অ্যাক্সেস পোর্টাল লোড হচ্ছে...')}</div>;
  }

  return (
    <div className="ct-root">
      {toast && <div className={`ct-toast ${toast.type}`}>{toast.text}</div>}

      {/* Executive Header */}
      <div className="ct-header">
        <div className="ct-header-left">
          <div className="ct-logo">{Icons.building}</div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 className="ct-title">{L('Corporate Team & HR Access Portal', 'কর্পোরেট টিম ও HR অ্যাক্সেস পোর্টাল')}</h2>
              <span className="ct-badge violet">29+ Designations</span>
              <span className={`ct-badge ${resendConnected ? 'emerald' : 'amber'}`}>
                {resendConnected ? L('2FA Resend Active', '2FA ইমেইল চালু') : L('Email Setup Needed', 'ইমেইল সেটআপ বাকি')}
              </span>
            </div>
            <div className="ct-sub">
              {L('3-Tier Hierarchy · Granular Menu Matrix · Bank-Grade Guardrails · 24/7 Saika AI HR Supervisor', '৩-টিয়ার হায়ারার্কি · মেনু-ভিত্তিক অ্যাক্সেস · সিকিউরিটি গার্ডরেইল · ২৪/৭ Saika AI HR সুপারভাইজার')}
            </div>
          </div>
        </div>

        <div className="ct-header-actions">
          <button type="button" onClick={openCreateWizard} className="ct-btn primary">
            {Icons.plus} {L('Add Employee', 'নতুন এমপ্লয়ি যোগ')}
          </button>
          {onSendOwnerTestOtp && (
            <button type="button" onClick={() => onSendOwnerTestOtp()} className="ct-btn ghost">
              {L('Send Test OTP', 'টেস্ট OTP')}
            </button>
          )}
          <button type="button" onClick={() => loadAll(false)} className="ct-btn ghost" title={L('Refresh', 'রিফ্রেশ')}>
            {Icons.refresh}
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="ct-kpis">
        <div className="ct-kpi">
          <div>
            <div className="ct-kpi-l">{L('Total Employees', 'মোট এমপ্লয়ি')}</div>
            <div className="ct-kpi-v">{totalEmployees}</div>
            <div className="ct-kpi-m">
              {users.filter((u) => u.tier === 'top_management').length} Board · {users.filter((u) => u.tier === 'management_executive').length} Exec · {users.filter((u) => u.tier === 'support_staff').length} Support
            </div>
          </div>
          <div className="ct-kpi-ico violet">{Icons.users}</div>
        </div>
        <div className="ct-kpi">
          <div>
            <div className="ct-kpi-l">{L('Active Online Now', 'এখন অনলাইনে')}</div>
            <div className="ct-kpi-v">{onlineStaffCount}</div>
            <div className="ct-kpi-m">{liveSessions.length} {L('live device sessions', 'লাইভ ডিভাইস সেশন')}</div>
          </div>
          <div className="ct-kpi-ico emerald">{Icons.radio}</div>
        </div>
        <div className="ct-kpi">
          <div>
            <div className="ct-kpi-l">{L('Panel vs HR-Only', 'প্যানেল বনাম HR-Only')}</div>
            <div className="ct-kpi-v">{panelCount} / {hrOnlyCount}</div>
            <div className="ct-kpi-m">{L('Support staff safe in Payroll-Only', 'সাপোর্ট স্টাফ লগইন ছাড়াই পেরোলে')}</div>
          </div>
          <div className="ct-kpi-ico sky">{Icons.org}</div>
        </div>
        <div className="ct-kpi">
          <div>
            <div className="ct-kpi-l">{L('Saika HR Alerts (Today)', 'Saika HR অ্যালার্ট')}</div>
            <div className="ct-kpi-v">{(supervisor?.todayCheckIns?.length || 0) + (supervisor?.mistakeLogs?.length || 0)}</div>
            <div className="ct-kpi-m">{suspendedCount} {L('suspended accounts', 'সাসপেন্ডেড অ্যাকাউন্ট')}</div>
          </div>
          <div className="ct-kpi-ico amber">{Icons.bot}</div>
        </div>
      </div>

      {/* 5 Clean Sub-Tabs */}
      <div className="ct-tabs">
        <button type="button" onClick={() => setSubTab('directory')} className={`ct-tab ${subTab === 'directory' ? 'active' : ''}`}>
          {Icons.users} {L('Team Directory', 'টিম ডিরেক্টরি')} <span className="ct-cnt">{totalEmployees}</span>
        </button>
        <button type="button" onClick={() => setSubTab('orgchart')} className={`ct-tab ${subTab === 'orgchart' ? 'active' : ''}`}>
          {Icons.org} {L('Company Org Chart', 'অর্গ চার্ট (হায়ারার্কি)')}
        </button>
        <button type="button" onClick={() => setSubTab('supervisor')} className={`ct-tab ${subTab === 'supervisor' ? 'active' : ''}`}>
          {Icons.bot} {L('Saika AI HR Supervisor', 'Saika AI HR সুপারভাইজার')}
          {(supervisor?.todayCheckIns?.length || 0) > 0 && <span className="ct-cnt">{supervisor.todayCheckIns.length}</span>}
        </button>
        <button type="button" onClick={() => setSubTab('sessions')} className={`ct-tab ${subTab === 'sessions' ? 'active' : ''}`}>
          {Icons.radio} {L('Live Sessions', 'লাইভ সেশন')} <span className="ct-cnt">{liveSessions.length}</span>
        </button>
        <button type="button" onClick={() => setSubTab('owner')} className={`ct-tab ${subTab === 'owner' ? 'active' : ''}`}>
          {Icons.shield} {L('Owner & OTP Security', 'মালিক ও OTP সিকিউরিটি')}
        </button>
      </div>

      {/* ==================== TAB 1: TEAM DIRECTORY ==================== */}
      {subTab === 'directory' && (
        <div className="ct-panel">
          <div className="ct-filters">
            <input
              type="text"
              placeholder={L('Search by name, EMP-ID, designation, phone...', 'নাম, EMP-ID, পদবি বা ফোন দিয়ে খুঁজুন...')}
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
            <select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)}>
              <option value="all">{L('All Tiers', 'সব স্তর')}</option>
              <option value="top_management">{L('Top Management / Board', 'টপ ম্যানেজমেন্ট')}</option>
              <option value="management_executive">{L('Management & Executive', 'ম্যানেজমেন্ট ও এক্সিকিউটিভ')}</option>
              <option value="support_staff">{L('Support Staff', 'সাপোর্ট স্টাফ')}</option>
            </select>
            <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
              <option value="all">{L('All Departments', 'সব ডিপার্টমেন্ট')}</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">{L('All Status', 'সব স্ট্যাটাস')}</option>
              <option value="active">{L('Active Panel Access', 'সক্রিয় প্যানেল')}</option>
              <option value="online">{L('Online Now', 'এখন অনলাইন')}</option>
              <option value="hr_only">{L('HR & Payroll Only', 'শুধু HR ও পেরোল')}</option>
              <option value="suspended">{L('Suspended', 'সাসপেন্ডেড')}</option>
            </select>
          </div>

          <div className="ct-table-wrap">
            <table className="ct-table">
              <thead>
                <tr>
                  <th>{L('Employee & Designation', 'এমপ্লয়ি ও পদবি')}</th>
                  <th>{L('Access Mode', 'অ্যাক্সেস মোড')}</th>
                  <th>{L('Live Status & Devices', 'লাইভ স্ট্যাটাস')}</th>
                  <th>{L('Security Guardrails', 'সিকিউরিটি গার্ডরেইল')}</th>
                  <th style={{ textAlign: 'right' }}>{L('Actions', 'অ্যাকশন')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ padding: 36, textAlign: 'center', color: '#7c8197' }}>
                      {L('No employees match your filter. Click "+ Add Employee" to build your corporate team.', 'কোনো এমপ্লয়ি পাওয়া যায়নি। ওপরে "+ Add Employee" ক্লিক করে টিম যুক্ত করুন।')}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const userSess = sessionsByUser.get(String(u.username || '').toLowerCase()) || [];
                    const isOnline = userSess.length > 0;
                    const initials = String(u.name || u.username || 'E').split(' ').map((x: string) => x[0]).join('').slice(0, 2).toUpperCase();
                    return (
                      <tr key={u.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                            <div className="ct-avatar">{initials}</div>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                                <strong style={{ color: '#fff', fontSize: 13.5 }}>{u.name}</strong>
                                {u.employeeId && <span className="ct-emp-id">{u.employeeId}</span>}
                              </div>
                              <div style={{ fontSize: 12, color: '#a78bfa', marginTop: 2 }}>
                                {u.designation} <span style={{ color: '#7c8197' }}>· {u.department}</span>
                              </div>
                              <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 1 }}>
                                @{u.username} {u.phone ? `· ${u.phone}` : ''} {u.baseSalary > 0 ? `· ${fmtTk(u.baseSalary)}/mo` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          {u.panelLoginEnabled === false ? (
                            <span className="ct-badge sky">{L('HR & Payroll Only', 'শুধু HR ও পেরোল')}</span>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                              <span className={`ct-badge ${u.role === 'manager' ? 'violet' : 'slate'}`}>
                                {u.role.toUpperCase()} · {u.skipOtp ? 'Direct' : '2FA OTP'}
                              </span>
                              <span style={{ fontSize: 11, color: '#7c8197' }}>
                                {Array.isArray(u.allowedTabs) ? `${u.allowedTabs.length} menus` : 'Role default'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td>
                          {u.suspended ? (
                            <span className="ct-badge rose">{L('Suspended', 'সাসপেন্ডেড')}</span>
                          ) : u.panelLoginEnabled === false ? (
                            <span className="ct-badge slate">{L('No Panel Login', 'লগইন নেই')}</span>
                          ) : isOnline ? (
                            <div>
                              <span className="ct-badge emerald">{L(`Online (${userSess.length})`, `অনলাইন (${userSess.length})`)}</span>
                              <div style={{ fontSize: 11, color: '#7c8197', marginTop: 3 }}>
                                {userSess[0].device} · {userSess[0].ip}
                              </div>
                            </div>
                          ) : (
                            <span className="ct-badge slate">{L('Offline', 'অফলাইন')}</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, maxWidth: 260 }}>
                            {u.enforceShiftHours && <span className="ct-badge amber">Shift {u.shiftStart}–{u.shiftEnd}</span>}
                            {u.singleDeviceOnly && <span className="ct-badge violet">1-Device</span>}
                            {u.permissions?.maskPhone && <span className="ct-badge sky">Masked Phone</span>}
                            {u.permissions?.viewOnlyAssignedOrders && <span className="ct-badge slate">Assigned Only</span>}
                            {u.maxDiscountTk > 0 && <span className="ct-badge amber">Max Disc ৳{u.maxDiscountTk}</span>}
                            {u.expiresAt && <span className="ct-badge rose">Exp {String(u.expiresAt).slice(0, 10)}</span>}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            <button type="button" onClick={() => openEditOrCloneWizard(u, 'edit')} className="ct-btn sm ghost">{L('Edit', 'এডিট')}</button>
                            <button type="button" onClick={() => openEditOrCloneWizard(u, 'clone')} className="ct-btn sm soft-violet">{L('Clone', 'ক্লোন')}</button>
                            {(u.phone || u.email) && (
                              <button type="button" disabled={busy === `wel_${u.id}`} onClick={() => handleSendWelcome(u)} className="ct-btn sm soft-emerald" title={L('Send Welcome Credentials via WhatsApp & Email', 'WhatsApp ও ইমেইলে ওয়েলকাম মেসেজ পাঠান')}>
                                {Icons.send} WA
                              </button>
                            )}
                            {isOnline && (
                              <button type="button" disabled={busy === `kick_${u.id}`} onClick={() => handleForceLogout(u)} className="ct-btn sm soft-amber">
                                {L('Logout', 'লগআউট')}
                              </button>
                            )}
                            <button type="button" disabled={busy === `sus_${u.id}`} onClick={() => handleToggleSuspend(u)} className={`ct-btn sm ${u.suspended ? 'soft-emerald' : 'soft-rose'}`}>
                              {u.suspended ? L('Activate', 'সক্রিয়') : L('Suspend', 'সাসপেন্ড')}
                            </button>
                            <button type="button" disabled={busy === `del_${u.id}`} onClick={() => handleRemoveUser(u)} className="ct-btn sm ghost" style={{ color: '#fca5a5' }}>✕</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: COMPANY ORG CHART ==================== */}
      {subTab === 'orgchart' && (
        <div className="ct-panel">
          <div className="ct-panel-hd">
            <h3 className="ct-panel-title">{Icons.org} {L('Company Organizational Hierarchy (3-Tier Org Chart)', 'কোম্পানি হায়ারার্কি / অর্গ চার্ট')}</h3>
            <button type="button" onClick={openCreateWizard} className="ct-btn sm primary">{Icons.plus} {L('Add Position', 'নতুন পদ যোগ')}</button>
          </div>

          {/* Tier 1: Board & Top Management */}
          <div className="ct-org-tier">
            <div className="ct-org-tier-hd">
              <span>{L('Tier 1 — Board & Top Management (Owner / C-Suite / Directors)', 'স্তর ১ — বোর্ড ও টপ ম্যানেজমেন্ট')}</span>
            </div>
            <div className="ct-org-grid">
              <div className="ct-org-card tier1">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: '#fff' }}>Store Owner (Master)</strong>
                  <span className="ct-badge amber">CEO-001</span>
                </div>
                <div style={{ fontSize: 12, color: '#fcd34d', marginTop: 3 }}>Chairman / Super Admin</div>
                <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 6 }}>
                  {ownerEmail} {meta?.ownerWhatsappPhone ? `· WA: ${meta.ownerWhatsappPhone}` : ''} · 100% Master Control
                </div>
              </div>
              {users.filter((u) => u.tier === 'top_management').map((u) => (
                <div key={u.id} className="ct-org-card tier1">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#fff' }}>{u.name}</strong>
                    <span className="ct-emp-id">{u.employeeId || 'EXEC'}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#fcd34d', marginTop: 3 }}>{u.designation}</div>
                  <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 6 }}>
                    {u.department} · Reports to: @{u.reportsTo || 'owner'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tier 2: Management & Executives */}
          <div className="ct-org-tier">
            <div className="ct-org-tier-hd">
              <span>{L('Tier 2 — Management & Department Executives', 'স্তর ২ — ম্যানেজমেন্ট ও ডিপার্টমেন্ট এক্সিকিউটিভ')}</span>
            </div>
            <div className="ct-org-grid">
              {users.filter((u) => u.tier === 'management_executive' || !u.tier).length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#7c8197' }}>{L('No management/executive staff added yet.', 'এখনো কোনো এক্সিকিউটিভ যুক্ত হয়নি।')}</div>
              ) : (
                users.filter((u) => u.tier === 'management_executive' || !u.tier).map((u) => (
                  <div key={u.id} className="ct-org-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: '#fff' }}>{u.name}</strong>
                      <span className="ct-emp-id">{u.employeeId || 'EMP'}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#c4b5fd', marginTop: 3 }}>{u.designation}</div>
                    <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 6 }}>
                      {u.department} · Reports to: @{u.reportsTo || 'owner'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Tier 3: Support Staff */}
          <div className="ct-org-tier" style={{ marginBottom: 0 }}>
            <div className="ct-org-tier-hd">
              <span>{L('Tier 3 — Support & Field Staff (HR & Payroll Integrated)', 'স্তর ৩ — সাপোর্ট ও ফিল্ড স্টাফ (HR ও পেরোল সংযুক্ত)')}</span>
            </div>
            <div className="ct-org-grid">
              {users.filter((u) => u.tier === 'support_staff').length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#7c8197' }}>{L('No support staff added yet (Driver, Security Guard, Delivery Man, Peon, Cleaner).', 'এখনো কোনো সাপোর্ট স্টাফ যুক্ত হয়নি (ড্রাইভার, গার্ড, পিয়ন, ক্লিনার, ডেলিভারি ম্যান)।')}</div>
              ) : (
                users.filter((u) => u.tier === 'support_staff').map((u) => (
                  <div key={u.id} className="ct-org-card tier3">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: '#fff' }}>{u.name}</strong>
                      <span className="ct-badge sky">{u.panelLoginEnabled === false ? 'HR-Only' : 'Scanner'}</span>
                    </div>
                    <div style={{ fontSize: 12, color: '#7dd3fc', marginTop: 3 }}>{u.designation} · {u.employeeId}</div>
                    <div style={{ fontSize: 11.5, color: '#7c8197', marginTop: 6 }}>
                      {fmtTk(u.baseSalary)}/mo · Reports to: @{u.reportsTo || 'owner'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: SAIKA AI 24/7 HR & MISTAKE SUPERVISOR ==================== */}
      {subTab === 'supervisor' && supDraft && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="ct-grid-2">
            {/* Settings Card */}
            <div className="ct-panel">
              <div className="ct-panel-hd">
                <h3 className="ct-panel-title">{Icons.bot} {L('Saika AI 24/7 HR & Mistake Supervisor', 'Saika AI ২৪/৭ HR ও ভুল নজরদারি')}</h3>
                <span className={`ct-badge ${supDraft.enabled ? 'emerald' : 'slate'}`}>
                  {supDraft.enabled ? L('Autonomous Active', 'অটো চালু') : L('Paused', 'বন্ধ')}
                </span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label className="ct-check">
                  <input type="checkbox" checked={!!supDraft.enabled} onChange={(e) => setSupDraft({ ...supDraft, enabled: e.target.checked })} />
                  <span><strong>{L('Enable 24/7 Autonomous HR & Mistake Supervision', '২৪/৭ অটোমেটিক হাজিরা খোঁজখবর ও ভুল নজরদারি চালু রাখুন')}</strong></span>
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Communication Tone', 'Saika-র কথার ধরন')}</span>
                    <select value={supDraft.tone || 'friendly'} onChange={(e) => setSupDraft({ ...supDraft, tone: e.target.value })}>
                      <option value="friendly">{L('Friendly & Caring HR', 'আন্তরিক ও ভদ্র (Friendly HR)')}</option>
                      <option value="formal">{L('Formal Corporate', 'অফিসিয়াল ও পেশাদার (Formal)')}</option>
                    </select>
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Anti-Spam Cooldown (min)', 'কুলডাউন সময় (মিনিট)')}</span>
                    <input type="number" min={15} max={720} value={supDraft.cooldownMinutes || 120} onChange={(e) => setSupDraft({ ...supDraft, cooldownMinutes: Number(e.target.value) })} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <label className="ct-check">
                    <input type="checkbox" checked={!!supDraft.sendWhatsApp} onChange={(e) => setSupDraft({ ...supDraft, sendWhatsApp: e.target.checked })} />
                    <span>{L('Send via WhatsApp', 'WhatsApp-এ পাঠাবে')}</span>
                  </label>
                  <label className="ct-check">
                    <input type="checkbox" checked={!!supDraft.sendEmail} onChange={(e) => setSupDraft({ ...supDraft, sendEmail: e.target.checked })} />
                    <span>{L('Send via Official Email', 'ইমেইলে পাঠাবে (রেকর্ড)')}</span>
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Absence Check-In Delay (min)', 'অনুপস্থিতি খোঁজ নেওয়ার সময় (মি.)')}</span>
                    <input type="number" min={5} max={180} value={supDraft.absenceGraceMinutes || 20} onChange={(e) => setSupDraft({ ...supDraft, absenceGraceMinutes: Number(e.target.value) })} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('No-Reply Escalation (min)', 'উত্তর না দিলে মালিককে অ্যালার্ট (মি.)')}</span>
                    <input type="number" min={15} max={240} value={supDraft.escalateAfterMinutes || 45} onChange={(e) => setSupDraft({ ...supDraft, escalateAfterMinutes: Number(e.target.value) })} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Owner Alert WhatsApp (Optional)', 'মালিকের WhatsApp (খালি রাখলে স্টোর নম্বর)')}</span>
                    <input type="text" placeholder="017XXXXXXXX" value={supDraft.ownerAlertPhone || ''} onChange={(e) => setSupDraft({ ...supDraft, ownerAlertPhone: e.target.value })} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Owner Alert Email (Optional)', 'মালিকের ইমেইল (খালি রাখলে 2FA ইমেইল)')}</span>
                    <input type="email" placeholder="owner@company.com" value={supDraft.ownerAlertEmail || ''} onChange={(e) => setSupDraft({ ...supDraft, ownerAlertEmail: e.target.value })} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <label className="ct-check"><input type="checkbox" checked={!!supDraft.checkAddressMistakes} onChange={(e) => setSupDraft({ ...supDraft, checkAddressMistakes: e.target.checked })} /><span>{L('Order Address/Phone Errors', 'ভুল ঠিকানা/ফোন ধরা')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!supDraft.checkPackingDelay} onChange={(e) => setSupDraft({ ...supDraft, checkPackingDelay: e.target.checked })} /><span>{L('Packing Delay (>4h)', 'প্যাকিং দেরি (>৪ ঘ.)')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!supDraft.checkChatNeglect} onChange={(e) => setSupDraft({ ...supDraft, checkChatNeglect: e.target.checked })} /><span>{L('Unreplied Chats (>20m)', 'মেসেজ ফেলে রাখা (>২০ মি.)')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!supDraft.checkHighReturnRate} onChange={(e) => setSupDraft({ ...supDraft, checkHighReturnRate: e.target.checked })} /><span>{L('High Return Rate Alert', 'বেশি রিটার্ন রেট অ্যালার্ট')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!supDraft.checkExcessiveBreakIdle} onChange={(e) => setSupDraft({ ...supDraft, checkExcessiveBreakIdle: e.target.checked })} /><span>{L('Break & SLA Abuse', 'ব্রেক ও SLA অ্যালার্ট')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!supDraft.autoReassignOnAbsence} onChange={(e) => setSupDraft({ ...supDraft, autoReassignOnAbsence: e.target.checked })} /><span>{L('Auto-Transfer Absent Orders', 'অনুপস্থিত হলে অর্ডার ট্রান্সফার')}</span></label>
                </div>

                <button type="button" disabled={busy === 'sup_save'} onClick={handleSaveSupervisorConfig} className="ct-btn primary" style={{ marginTop: 4 }}>
                  {L('Save Saika HR Supervisor Settings', 'সুপারভাইজার সেটিংস সেভ করুন')}
                </button>
              </div>
            </div>

            {/* Instant Run Triggers & Today's Attendance Check-Ins */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="ct-panel">
                <div className="ct-panel-hd">
                  <h3 className="ct-panel-title">{Icons.zap} {L('1-Click Supervisor Actions', '১-ক্লিক সুপারভাইজার অ্যাকশন')}</h3>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
                  <button type="button" disabled={busy === 'sup_attendance'} onClick={() => handleRunSupervisorCheck('attendance')} className="ct-btn soft-violet">
                    {busy === 'sup_attendance' ? '...' : L('Check Absent Staff Now', 'অনুপস্থিতদের খোঁজ নিন')}
                  </button>
                  <button type="button" disabled={busy === 'sup_mistakes'} onClick={() => handleRunSupervisorCheck('mistakes')} className="ct-btn soft-amber">
                    {busy === 'sup_mistakes' ? '...' : L('Scan Work Mistakes Now', 'ভুল ও অনিয়ম স্ক্যান')}
                  </button>
                  <button type="button" disabled={busy === 'sup_morning_report'} onClick={() => handleRunSupervisorCheck('morning_report')} className="ct-btn soft-emerald">
                    {busy === 'sup_morning_report' ? '...' : L('Send Morning Attendance', 'সকালের হাজিরা রিপোর্ট')}
                  </button>
                  <button type="button" disabled={busy === 'sup_nightly_report'} onClick={() => handleRunSupervisorCheck('nightly_report')} className="ct-btn primary">
                    {busy === 'sup_nightly_report' ? '...' : L('Send Nightly CEO Report', 'রাতের CEO রিপোর্ট')}
                  </button>
                </div>
              </div>

              <div className="ct-panel">
                <div className="ct-panel-hd">
                  <h3 className="ct-panel-title">{L(`Today's Absence Check-Ins & Staff Replies (${supervisor?.dateKey || ''})`, `আজকের অনুপস্থিতি খোঁজখবর ও স্টাফদের উত্তর`)}</h3>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                  {(supervisor?.todayCheckIns || []).length === 0 ? (
                    <div style={{ padding: 20, textAlign: 'center', color: '#7c8197', fontSize: 12.5 }}>
                      {L('No absence check-ins triggered today yet.', 'আজ এখনো কাউকে অনুপস্থিতির মেসেজ পাঠানোর প্রয়োজন হয়নি।')}
                    </div>
                  ) : (
                    (supervisor?.todayCheckIns || []).map((c: any) => (
                      <div key={c.id} className="ct-row-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <strong style={{ color: '#fff', fontSize: 13 }}>{c.staffName} <span className="ct-emp-id">{c.employeeId || c.username}</span></strong>
                          <span className={`ct-badge ${c.status === 'replied' ? 'emerald' : c.status === 'escalated' ? 'rose' : 'amber'}`}>{c.status}</span>
                        </div>
                        <div style={{ fontSize: 11.5, color: '#8b8fa3' }}>
                          Shift {c.shiftStart} · WA: {c.waSent ? 'Sent' : 'No'} · Email: {c.emailSent ? 'Sent' : 'No'}
                        </div>
                        {c.replyText && (
                          <div style={{ fontSize: 12, color: '#a7f3d0', background: 'rgba(16,185,129,0.08)', padding: '6px 10px', borderRadius: 8 }}>
                            <strong>{c.classification}:</strong> "{c.replyText}"
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Mistake & Report History Logbook */}
          <div className="ct-grid-2">
            <div className="ct-panel">
              <div className="ct-panel-hd">
                <h3 className="ct-panel-title">{L('Saika Mistake & Red-Flag Logbook', 'Saika ভুল ও রেড-ফ্ল্যাগ লগবুক')}</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                {(supervisor?.mistakeLogs || []).length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: '#7c8197', fontSize: 12.5 }}>{L('Zero mistakes logged yet.', 'এখনো কোনো ভুল বা অনিয়ম ধরা পড়েনি।')}</div>
                ) : (
                  (supervisor?.mistakeLogs || []).map((m: any) => (
                    <div key={m.id} className="ct-row-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 13, color: '#fff' }}>{m.staffName} — {m.title}</strong>
                        <span className={`ct-badge ${m.severity === 'critical' ? 'rose' : 'amber'}`}>
                          {m.severity === 'critical' ? L('Owner Alert', 'মালিক অ্যালার্ট') : L('Coached Staff', 'স্টাফ গাইড')}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#94a3b8' }}>{m.detail}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{new Date(m.at).toLocaleString('en-GB')}</div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="ct-panel">
              <div className="ct-panel-hd">
                <h3 className="ct-panel-title">{L('Sent CEO Reports (WhatsApp & Email)', 'পাঠানো CEO রিপোর্টসমূহ')}</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
                {(supervisor?.reports || []).length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: '#7c8197', fontSize: 12.5 }}>{L('No executive reports sent yet.', 'এখনো কোনো রিপোর্ট পাঠানো হয়নি।')}</div>
                ) : (
                  (supervisor?.reports || []).map((rep: any) => (
                    <div key={rep.id} className="ct-row-item" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 12.5, color: '#c4b5fd' }}>{rep.type.toUpperCase()} · {rep.dateKey}</strong>
                        <span className="ct-badge emerald">WA: {rep.whatsappSent ? '✓' : '—'} · Email: {rep.emailSent ? '✓' : '—'}</span>
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap', fontSize: 12, color: '#cbd5e1', lineHeight: 1.55 }}>{rep.summaryBn}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: LIVE SESSIONS CONTROL ROOM ==================== */}
      {subTab === 'sessions' && (
        <div className="ct-panel">
          <div className="ct-panel-hd">
            <h3 className="ct-panel-title">{Icons.radio} {L('Active Logged-In Devices & Sessions', 'লাইভ অ্যাক্টিভ ডিভাইস ও সেশন')}</h3>
            <button type="button" disabled={busy === 'kick_all'} onClick={handleLogoutAllStaff} className="ct-btn sm soft-rose">
              {L('Emergency: Logout All Staff', 'ইমার্জেন্সি: সব স্টাফ লগআউট')}
            </button>
          </div>
          <div className="ct-table-wrap">
            <table className="ct-table">
              <thead>
                <tr>
                  <th>{L('User', 'ইউজার')}</th>
                  <th>{L('Device / Browser', 'ডিভাইস')}</th>
                  <th>IP</th>
                  <th>{L('Last Active', 'সর্বশেষ অ্যাক্টিভ')}</th>
                  <th style={{ textAlign: 'right' }}>{L('Action', 'অ্যাকশন')}</th>
                </tr>
              </thead>
              <tbody>
                {liveSessions.map((s) => (
                  <tr key={s.key}>
                    <td>
                      <strong style={{ color: '#fff' }}>{s.name}</strong>{' '}
                      <span className="ct-emp-id">{s.employeeId || s.role}</span>
                      <div style={{ fontSize: 11.5, color: '#7c8197' }}>{s.designation} · @{s.username}</div>
                    </td>
                    <td>{s.device}</td>
                    <td><code style={{ color: '#c4b5fd', fontSize: 12 }}>{s.ip}</code></td>
                    <td style={{ fontSize: 12, color: '#94a3b8' }}>{s.lastActive ? new Date(s.lastActive).toLocaleString('en-GB') : '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {s.role === 'owner' ? (
                        <span className="ct-badge emerald">{L('Protected Owner', 'সুরক্ষিত মালিক')}</span>
                      ) : (
                        <button type="button" disabled={busy === `ks_${s.key}`} onClick={() => handleKickSession(s.key)} className="ct-btn sm soft-rose">
                          {L('Kick Device', 'লগআউট করুন')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 5: OWNER & OTP SECURITY ==================== */}
      {subTab === 'owner' && (
        <div className="ct-grid-2">
          <div className="ct-panel">
            <div className="ct-panel-hd">
              <h3 className="ct-panel-title">{Icons.shield} {L('Store Owner 2FA Security', 'স্টোর ওনার 2FA সিকিউরিটি')}</h3>
              <span className="ct-badge emerald">Super Admin</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span className="ct-field-lbl">{L('Owner 2FA Security Email', 'মালিকের 2FA ইমেইল')}</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input type="email" value={editOwnerEmail} onChange={(e) => setEditOwnerEmail(e.target.value)} />
                  {onUpdateOwnerEmail && (
                    <button type="button" onClick={() => onUpdateOwnerEmail(editOwnerEmail)} className="ct-btn primary">
                      {L('Update', 'আপডেট')}
                    </button>
                  )}
                </div>
              </div>
              <div style={{ paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <span className="ct-field-lbl">
                  {L('Store Owner Personal WhatsApp Number (Separate from Store WhatsApp)', 'স্টোর ওনারের পার্সোনাল WhatsApp নম্বর (স্টোরের নম্বর থেকে আলাদা)')}
                </span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    style={{ flex: '1 1 180px' }}
                    placeholder="e.g. 017XXXXXXXX or 88017XXXXXXXX"
                    value={editOwnerWa}
                    onChange={(e) => setEditOwnerWa(e.target.value)}
                  />
                  <button type="button" disabled={busy === 'save_owner_wa'} onClick={handleSaveOwnerWa} className="ct-btn primary">
                    {busy === 'save_owner_wa' ? '...' : L('Save Number', 'সেভ করুন')}
                  </button>
                  <button type="button" disabled={busy === 'test_owner_wa' || !editOwnerWa.trim()} onClick={handleTestOwnerWa} className="ct-btn soft-emerald">
                    {Icons.send} {busy === 'test_owner_wa' ? '...' : L('Test WA', 'টেস্ট WA')}
                  </button>
                </div>
                <div style={{ fontSize: 11.5, color: '#8b8fa3', marginTop: 6, lineHeight: 1.55 }}>
                  {L(
                    `All CEO daily reports, Saika AI HR absence alerts, mistake reports & security warnings go strictly to this personal number.${meta?.storeWhatsappPhone ? ` (Store Customer WA: ${meta.storeWhatsappPhone})` : ''}`,
                    `সব CEO রিপোর্ট, Saika AI HR অনুপস্থিতি খোঁজখবর, ভুলের রিপোর্ট ও সিকিউরিটি অ্যালার্ট সরাসরি আপনার এই পার্সোনাল নম্বরে আসবে।${meta?.storeWhatsappPhone ? ` (স্টোরের কাস্টমার WhatsApp: ${meta.storeWhatsappPhone})` : ''}`
                  )}
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: '#94a3b8', lineHeight: 1.6 }}>
                {L('The Owner account can never be suspended, shift-locked, or IP-locked. All OTP codes and high-priority Saika HR security alerts arrive here.', 'মালিক অ্যাকাউন্ট কখনোই সাসপেন্ড, শিফট-লক বা IP-লক হবে না। সব OTP ও গুরুত্বপূর্ণ অ্যালার্ট এই ইমেইলে যাবে।')}
              </div>
            </div>
          </div>

          <div className="ct-panel">
            <div className="ct-panel-hd">
              <h3 className="ct-panel-title">{L('Staff OTP & HR Email Delivery', 'স্টাফ OTP ও HR ইমেইল ডেলিভারি')}</h3>
              <span className={`ct-badge ${resendConnected ? 'emerald' : 'amber'}`}>{resendConnected ? 'Active' : 'Configure'}</span>
            </div>
            <div style={{ fontSize: 13, color: '#cbd5e1', lineHeight: 1.65, marginBottom: 14 }}>
              Sender: <strong style={{ color: '#c4b5fd' }}>{resendSender || 'Configured in Integrations → Email'}</strong><br />
              {L('Used automatically for Staff Login 2FA OTPs, Corporate Onboarding Welcome Emails, Attendance Check-Ins, and Nightly CEO Reports.', 'স্টাফ লগইন OTP, ওয়েলকাম মেইল, অনুপস্থিতি খোঁজখবর ও রাতের CEO রিপোর্টের জন্য ব্যবহৃত হয়।')}
            </div>
            {onSendOwnerTestOtp && (
              <button type="button" onClick={() => onSendOwnerTestOtp()} className="ct-btn soft-violet">
                {L('Send Test OTP Email Now', 'টেস্ট OTP ইমেইল পাঠান')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== 3-STEP EMPLOYEE WIZARD MODAL ==================== */}
      {wizardOpen && (
        <div className="ct-modal-bg" onClick={() => setWizardOpen(false)}>
          <form onSubmit={handleSaveWizard} className="ct-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ct-modal-hd">
              <h3>
                {wf.mode === 'edit'
                  ? L(`Edit Employee: ${wf.name}`, `এমপ্লয়ি এডিট: ${wf.name}`)
                  : wf.mode === 'clone'
                    ? L('Clone Employee Permissions', 'পারমিশন ক্লোন করে নতুন এমপ্লয়ি')
                    : L('Add New Corporate Employee', 'নতুন কর্পোরেট এমপ্লয়ি যোগ করুন')}
              </h3>
              <button type="button" onClick={() => setWizardOpen(false)} className="ct-btn sm ghost">✕</button>
            </div>

            {/* 3 Step Tabs */}
            <div className="ct-steps">
              <button type="button" onClick={() => setWizardStep(1)} className={`ct-step-btn ${wizardStep === 1 ? 'active' : ''}`}>
                <span className="ct-step-num">1</span> {L('Profile & Designation', 'পরিচয় ও পদবি')}
              </button>
              <button type="button" onClick={() => setWizardStep(2)} className={`ct-step-btn ${wizardStep === 2 ? 'active' : ''}`}>
                <span className="ct-step-num">2</span> {L('Login & Menu Matrix', 'লগইন ও মেনু')}
              </button>
              <button type="button" onClick={() => setWizardStep(3)} className={`ct-step-btn ${wizardStep === 3 ? 'active' : ''}`}>
                <span className="ct-step-num">3</span> {L('Security Guardrails', 'সিকিউরিটি ও লিমিট')}
              </button>
            </div>

            {/* STEP 1: PROFILE & 29+ DESIGNATIONS */}
            {wizardStep === 1 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Corporate Tier', 'কর্পোরেট স্তর')}</span>
                    <select value={wf.tier} onChange={(e) => setWf((s) => ({ ...s, tier: e.target.value }))}>
                      <option value="top_management">{L('Top Management / Board (Chairman–AGM)', 'টপ ম্যানেজমেন্ট ও বোর্ড')}</option>
                      <option value="management_executive">{L('Management & Executive', 'ম্যানেজমেন্ট ও এক্সিকিউটিভ')}</option>
                      <option value="support_staff">{L('Support Staff (Driver/Guard/Delivery/Peon)', 'সাপোর্ট স্টাফ')}</option>
                    </select>
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Official Designation (Auto-Fills Access!)', 'অফিসিয়াল পদবি (অটো-ফিল হবে!)')}</span>
                    <select value={wf.designationId} onChange={(e) => applyDesignationPreset(e.target.value)}>
                      <optgroup label={L('Top Management / Board', 'টপ ম্যানেজমেন্ট ও বোর্ড')}>
                        {designations.filter((d) => d.tier === 'top_management').map((d) => (
                          <option key={d.id} value={d.id}>{isBn ? `${d.title} (${d.titleBn})` : d.title}</option>
                        ))}
                      </optgroup>
                      <optgroup label={L('Management & Executive', 'ম্যানেজমেন্ট ও এক্সিকিউটিভ')}>
                        {designations.filter((d) => d.tier === 'management_executive').map((d) => (
                          <option key={d.id} value={d.id}>{isBn ? `${d.title} (${d.titleBn})` : d.title}</option>
                        ))}
                      </optgroup>
                      <optgroup label={L('Support Staff (HR & Payroll Only)', 'সাপোর্ট স্টাফ')}>
                        {designations.filter((d) => d.tier === 'support_staff').map((d) => (
                          <option key={d.id} value={d.id}>{isBn ? `${d.title} (${d.titleBn})` : d.title}</option>
                        ))}
                      </optgroup>
                      <option value="custom">{L('+ Custom Designation...', '+ নিজের মতো পদবি লিখুন...')}</option>
                    </select>
                  </div>
                </div>

                {wf.designationId === 'custom' && (
                  <div>
                    <span className="ct-field-lbl">{L('Custom Designation Title', 'কাস্টম পদবির নাম')}</span>
                    <input type="text" placeholder="e.g. Brand Ambassador" value={wf.designation} onChange={(e) => setWf((s) => ({ ...s, designation: e.target.value }))} required />
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr 1fr', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Full Name *', 'পূর্ণ নাম *')}</span>
                    <input type="text" placeholder="e.g. Md. Tanvir Hasan" value={wf.name} onChange={(e) => setWf((s) => ({ ...s, name: e.target.value }))} required />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Employee ID (Auto)', 'EMP ID (অটো)')}</span>
                    <input type="text" placeholder="EMP-101" value={wf.employeeId} onChange={(e) => setWf((s) => ({ ...s, employeeId: e.target.value }))} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('WhatsApp Phone', 'হোয়াটসঅ্যাপ নম্বর')}</span>
                    <input type="text" placeholder="017XXXXXXXX" value={wf.phone} onChange={(e) => setWf((s) => ({ ...s, phone: e.target.value }))} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Department', 'ডিপার্টমেন্ট')}</span>
                    <input type="text" value={wf.department} onChange={(e) => setWf((s) => ({ ...s, department: e.target.value }))} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Reports To (Manager)', 'রিপোর্টিং ম্যানেজার')}</span>
                    <select value={wf.reportsTo} onChange={(e) => setWf((s) => ({ ...s, reportsTo: e.target.value }))}>
                      <option value="owner">Store Owner (CEO)</option>
                      {users.filter((u) => u.id !== wf.id).map((u) => (
                        <option key={u.username} value={u.username}>{u.name} ({u.designation})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Joining Date', 'জয়েনিং ডেট')}</span>
                    <input type="date" value={wf.joiningDate} onChange={(e) => setWf((s) => ({ ...s, joiningDate: e.target.value }))} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Base Salary (৳)', 'মূল বেতন (৳)')}</span>
                    <input type="number" min={0} value={wf.baseSalary} onChange={(e) => setWf((s) => ({ ...s, baseSalary: Number(e.target.value) }))} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Commission/Del (৳)', 'কমিশন/অর্ডার')}</span>
                    <input type="number" min={0} value={wf.commissionPerOrder} onChange={(e) => setWf((s) => ({ ...s, commissionPerOrder: Number(e.target.value) }))} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Shift Start', 'শিফট শুরু')}</span>
                    <input type="time" value={wf.shiftStart} onChange={(e) => setWf((s) => ({ ...s, shiftStart: e.target.value }))} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Shift End', 'শিফট শেষ')}</span>
                    <input type="time" value={wf.shiftEnd} onChange={(e) => setWf((s) => ({ ...s, shiftEnd: e.target.value }))} />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: PANEL LOGIN & MENU ACCESS MATRIX */}
            {wizardStep === 2 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => setWf((s) => ({ ...s, panelLoginEnabled: true }))}
                    className={`ct-btn ${wf.panelLoginEnabled ? 'primary' : 'ghost'}`}
                    style={{ height: 42 }}
                  >
                    {L('Admin Panel Login Enabled', 'অ্যাডমিন প্যানেল লগইন চালু')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWf((s) => ({ ...s, panelLoginEnabled: false }))}
                    className={`ct-btn ${!wf.panelLoginEnabled ? 'primary' : 'ghost'}`}
                    style={{ height: 42 }}
                  >
                    {L('HR & Payroll Only (No Login)', 'শুধু HR ও পেরোল (লগইন নেই)')}
                  </button>
                </div>

                {!wf.panelLoginEnabled ? (
                  <div style={{ padding: 18, borderRadius: 12, background: 'rgba(56,189,248,0.08)', border: '1px solid rgba(56,189,248,0.25)', fontSize: 13, color: '#bae6fd', lineHeight: 1.6 }}>
                    {L(
                      'Perfect for Driver, Security Guard, Peon, Cleaner, and Field Delivery staff! Zero admin login risk, while their Salary, Advances, Leave, Attendance & 1-Click PDF Payslip run automatically inside Staff Command Center.',
                      'ড্রাইভার, সিকিউরিটি গার্ড, অফিস পিয়ন, ক্লিনার ও ডেলিভারি স্টাফদের জন্য সেরা! কোনো অ্যাডমিন লগইন রিস্ক নেই, কিন্তু তাদের বেতন, অগ্রিম, ছুটি ও PDF পে-স্লিপ অটো চলবে।'
                    )}
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 0.8fr', gap: 10 }}>
                      <div>
                        <span className="ct-field-lbl">{L('Username *', 'ইউজারনেম *')}</span>
                        <input type="text" disabled={wf.mode === 'edit'} placeholder="tanvir" value={wf.username} onChange={(e) => setWf((s) => ({ ...s, username: e.target.value }))} required={wf.panelLoginEnabled} />
                      </div>
                      <div>
                        <span className="ct-field-lbl">{L('Email (2FA OTP)', 'ইমেইল (2FA OTP)')}</span>
                        <input type="email" placeholder="tanvir@gmail.com" value={wf.email} onChange={(e) => setWf((s) => ({ ...s, email: e.target.value }))} required={wf.panelLoginEnabled && !wf.skipOtp} />
                      </div>
                      <div>
                        <span className="ct-field-lbl">{wf.mode === 'edit' ? L('New Password (optional)', 'নতুন পাসওয়ার্ড') : L('Password (4+ chars) *', 'পাসওয়ার্ড *')}</span>
                        <input type="password" placeholder="••••••" value={wf.password} onChange={(e) => setWf((s) => ({ ...s, password: e.target.value }))} required={wf.panelLoginEnabled && wf.mode !== 'edit'} />
                      </div>
                      <div>
                        <span className="ct-field-lbl">{L('System Role', 'সিস্টেম রোল')}</span>
                        <select value={wf.role} onChange={(e) => setWf((s) => ({ ...s, role: e.target.value }))}>
                          <option value="staff">Staff</option>
                          <option value="manager">Manager</option>
                        </select>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <label className="ct-check">
                        <input type="checkbox" checked={wf.skipOtp} onChange={(e) => setWf((s) => ({ ...s, skipOtp: e.target.checked }))} />
                        <span>{L('Direct Login (Skip Email OTP)', 'ডিরেক্ট লগইন (ইমেইল OTP ছাড়া)')}</span>
                      </label>
                      <label className="ct-check">
                        <input type="checkbox" checked={wf.mustChangePassword} onChange={(e) => setWf((s) => ({ ...s, mustChangePassword: e.target.checked }))} />
                        <span>{L('Force Password Change on 1st Login', 'প্রথম লগইনে পাসওয়ার্ড বদলাতে বাধ্য')}</span>
                      </label>
                    </div>

                    {/* Granular Menu Access Matrix */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span className="ct-field-lbl" style={{ margin: 0 }}>{L(`Sidebar Menu Access (${wf.allowedTabs.length} selected)`, `সাইডবার মেনু অ্যাক্সেস (${wf.allowedTabs.length}টি সিলেক্টেড)`)}</span>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button type="button" onClick={() => setWf((s) => ({ ...s, allowedTabs: menuMatrix.map((m) => m.id) }))} className="ct-btn sm ghost">{L('Select All', 'সব')}</button>
                          <button type="button" onClick={() => setWf((s) => ({ ...s, allowedTabs: ['staff_hub'] }))} className="ct-btn sm ghost">{L('Minimal', 'মিনিমাল')}</button>
                        </div>
                      </div>
                      <div className="ct-menu-grid">
                        {Object.entries(menuGroups).map(([grp, items]) => (
                          <React.Fragment key={grp}>
                            {items.map((m: any) => {
                              const checked = wf.allowedTabs.includes(m.id);
                              return (
                                <label key={m.id} className="ct-check" style={{ padding: '6px 9px', fontSize: 12, borderColor: checked ? 'rgba(139,92,246,0.45)' : undefined }}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      const next = e.target.checked
                                        ? Array.from(new Set([...wf.allowedTabs, m.id]))
                                        : wf.allowedTabs.filter((x) => x !== m.id);
                                      setWf((s) => ({ ...s, allowedTabs: next }));
                                    }}
                                  />
                                  <span>{isBn ? m.labelBn : m.label}</span>
                                </label>
                              );
                            })}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>

                    {/* Product Scope */}
                    {products.length > 0 && (
                      <div>
                        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                          <button type="button" onClick={() => setWf((s) => ({ ...s, accessAllProducts: true, allowedProducts: [] }))} className={`ct-btn sm ${wf.accessAllProducts ? 'primary' : 'ghost'}`}>
                            {L('All Store Products', 'সব প্রোডাক্ট')}
                          </button>
                          <button type="button" onClick={() => setWf((s) => ({ ...s, accessAllProducts: false }))} className={`ct-btn sm ${!wf.accessAllProducts ? 'primary' : 'ghost'}`}>
                            {L(`Specific Products Only (${wf.allowedProducts.length})`, `নির্দিষ্ট প্রোডাক্ট (${wf.allowedProducts.length})`)}
                          </button>
                        </div>
                        {!wf.accessAllProducts && (
                          <div className="ct-menu-grid" style={{ maxHeight: 130 }}>
                            {products.map((p: any) => {
                              const checked = wf.allowedProducts.includes(String(p.id));
                              return (
                                <label key={p.id} className="ct-check" style={{ padding: '5px 8px', fontSize: 11.5 }}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      const pid = String(p.id);
                                      setWf((s) => ({
                                        ...s,
                                        allowedProducts: e.target.checked ? [...s.allowedProducts, pid] : s.allowedProducts.filter((x) => x !== pid),
                                      }));
                                    }}
                                  />
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* STEP 3: BANK-GRADE SECURITY GUARDRAILS */}
            {wizardStep === 3 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
                  <label className="ct-check"><input type="checkbox" checked={wf.enforceShiftHours} onChange={(e) => setWf((s) => ({ ...s, enforceShiftHours: e.target.checked }))} /><span>{L('Enforce Shift-Hours Login Lock', 'শুধু শিফট সময়ে লগইন লক')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={wf.singleDeviceOnly} onChange={(e) => setWf((s) => ({ ...s, singleDeviceOnly: e.target.checked }))} /><span>{L('Single-Device Lock (Anti-Sharing)', 'একসাথে ১টি ডিভাইস লক')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.maskPhone} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, maskPhone: e.target.checked } }))} /><span>{L('Mask Customer Phone (017****4762)', 'কাস্টমারের নম্বর মাস্ক করা')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.viewOnlyAssignedOrders} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, viewOnlyAssignedOrders: e.target.checked } }))} /><span>{L('View Only Assigned Orders', 'শুধু নিজের অ্যাসাইন করা অর্ডার')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.hideCostAndProfit} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, hideCostAndProfit: e.target.checked } }))} /><span>{L('Hide Cost Price & Store Profit', 'ক্রয়মূল্য ও লাভ লুকানো')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.protectShippedOrders} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, protectShippedOrders: e.target.checked } }))} /><span>{L('Protect Shipped/Delivered Orders', 'ডেলিভারড অর্ডার পরিবর্তন ব্লক')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.canCancel} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, canCancel: e.target.checked } }))} /><span>{L('Allow Cancel Orders', 'অর্ডার ক্যান্সেল অনুমতি')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.canEditPrice} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, canEditPrice: e.target.checked } }))} /><span>{L('Allow Edit Price / Discount', 'দাম ও ডিসকাউন্ট এডিট')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.canExportCsv} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, canExportCsv: e.target.checked } }))} /><span>{L('Allow Export CSV (Caution)', 'CSV এক্সপোর্ট অনুমতি')}</span></label>
                  <label className="ct-check"><input type="checkbox" checked={!!wf.permissions.canAccessSaika} onChange={(e) => setWf((s) => ({ ...s, permissions: { ...s.permissions, canAccessSaika: e.target.checked } }))} /><span>{L('Access Saika AI Control', 'Saika AI কন্ট্রোল')}</span></label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <span className="ct-field-lbl">{L('Max Discount Cap (৳) — 0 = No Discount', 'সর্বোচ্চ ডিসকাউন্ট লিমিট (৳) — ০ = বন্ধ')}</span>
                    <input type="number" min={0} value={wf.maxDiscountTk} onChange={(e) => setWf((s) => ({ ...s, maxDiscountTk: Number(e.target.value) }))} />
                  </div>
                  <div>
                    <span className="ct-field-lbl">{L('Contract Auto-Expire Date (Optional)', 'মেয়াদ শেষের তারিখ (ঐচ্ছিক)')}</span>
                    <input type="date" value={wf.expiresAt} onChange={(e) => setWf((s) => ({ ...s, expiresAt: e.target.value }))} />
                  </div>
                </div>

                <label className="ct-check" style={{ borderColor: 'rgba(16,185,129,0.35)', background: 'rgba(16,185,129,0.08)' }}>
                  <input type="checkbox" checked={wf.sendWelcomeOnSave} onChange={(e) => setWf((s) => ({ ...s, sendWelcomeOnSave: e.target.checked }))} />
                  <span style={{ color: '#a7f3d0' }}>{L('Send Professional Welcome Letter via WhatsApp & Email on Save', 'সেভ করার সাথে সাথে WhatsApp ও ইমেইলে অফিসিয়াল ওয়েলকাম মেসেজ পাঠান')}</span>
                </label>
              </div>
            )}

            {/* Wizard Footer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
              <div>
                {wizardStep > 1 && (
                  <button type="button" onClick={() => setWizardStep((s) => (s - 1) as 1 | 2 | 3)} className="ct-btn ghost">
                    ← {L('Previous', 'পূর্ববর্তী')}
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => setWizardOpen(false)} className="ct-btn ghost">{L('Cancel', 'বাতিল')}</button>
                {wizardStep < 3 ? (
                  <button type="button" onClick={() => setWizardStep((s) => (s + 1) as 1 | 2 | 3)} className="ct-btn primary">
                    {L('Next Step', 'পরবর্তী ধাপ')} →
                  </button>
                ) : (
                  <button type="submit" disabled={busy === 'save_emp'} className="ct-btn emerald">
                    {busy === 'save_emp' ? L('Saving...', 'সেভ হচ্ছে...') : wf.mode === 'edit' ? L('Save Changes', 'পরিবর্তন সেভ করুন') : L('Create Employee', 'এমপ্লয়ি তৈরি করুন')}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
