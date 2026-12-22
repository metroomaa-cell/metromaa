import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEPARTMENT_PRESETS = {
  telesales: {
    label: 'Telesales Agent',
    labelBn: 'টেলিসেলস / অর্ডার কল এজেন্ট',
    role: 'staff',
    permissions: {
      canCancel: true,
      canEditPrice: false,
      canExportCsv: false,
      maskPhone: true,
      viewCostPrice: false,
      viewProfit: false,
      viewOnlyAssignedOrders: true,
      canBookCourier: false,
      canPackOrders: false,
      canSendMarketing: false,
      canApproveAdvance: false,
      canDeleteOrder: false,
    },
  },
  chat_support: {
    label: 'Chat & Inbox Support',
    labelBn: 'মেসেজ ও ইনবক্স সাপোর্ট',
    role: 'staff',
    permissions: {
      canCancel: false,
      canEditPrice: false,
      canExportCsv: false,
      maskPhone: true,
      viewCostPrice: false,
      viewProfit: false,
      viewOnlyAssignedOrders: true,
      canBookCourier: false,
      canPackOrders: false,
      canSendMarketing: false,
      canApproveAdvance: false,
      canDeleteOrder: false,
    },
  },
  packing: {
    label: 'Warehouse & Packing Staff',
    labelBn: 'প্যাকিং ও ডিসপ্যাচ স্টাফ',
    role: 'staff',
    permissions: {
      canCancel: false,
      canEditPrice: false,
      canExportCsv: false,
      maskPhone: true,
      viewCostPrice: false,
      viewProfit: false,
      viewOnlyAssignedOrders: false,
      canBookCourier: true,
      canPackOrders: true,
      canSendMarketing: false,
      canApproveAdvance: false,
      canDeleteOrder: false,
    },
  },
  accounts: {
    label: 'Accounts & Finance',
    labelBn: 'অ্যাকাউন্টস ও ফাইন্যান্স',
    role: 'manager',
    permissions: {
      canCancel: false,
      canEditPrice: false,
      canExportCsv: true,
      maskPhone: false,
      viewCostPrice: true,
      viewProfit: true,
      viewOnlyAssignedOrders: false,
      canBookCourier: false,
      canPackOrders: false,
      canSendMarketing: false,
      canApproveAdvance: true,
      canDeleteOrder: false,
    },
  },
  manager: {
    label: 'Operations Manager',
    labelBn: 'অপারেশনস ম্যানেজার / সুপারভাইজার',
    role: 'manager',
    permissions: {
      canCancel: true,
      canEditPrice: true,
      canExportCsv: true,
      maskPhone: false,
      viewCostPrice: true,
      viewProfit: true,
      viewOnlyAssignedOrders: false,
      canBookCourier: true,
      canPackOrders: true,
      canSendMarketing: true,
      canApproveAdvance: true,
      canDeleteOrder: false,
    },
  },
};

const DEFAULT_SALES_SCRIPTS = [
  {
    id: 'scr_price_obj',
    category: 'objection',
    title: 'দাম বেশি মনে হচ্ছে',
    text: 'আসসালামু আলাইকুম {name}! আমাদের পণ্যটি ১০০% অরিজিনাল ও কোয়ালিটি পরীক্ষিত — তাই কম দামের নকল পণ্যের সাথে তুলনা হয় না। তবুও আপনার জন্য ক্যাশ অন ডেলিভারি সুবিধা আছে, পণ্য হাতে পেয়ে চেক করে তারপর টাকা দেবেন! অর্ডারটি কি কনফার্ম করে দেব?',
  },
  {
    id: 'scr_original',
    category: 'trust',
    title: 'অরিজিনাল প্রোডাক্ট গ্যারান্টি',
    text: 'জি {name}, আমরা ১০০% অরিজিনাল ও সিলড প্রোডাক্ট সরবরাহ করি। ডেলিভারি ম্যানের সামনে প্রোডাক্ট চেক করে রিসিভ করার সুযোগ রয়েছে, কোনো সমস্যা থাকলে সাথে সাথেই রিটার্ন করতে পারবেন। নিশ্চিন্তে অর্ডার করুন! 🌸',
  },
  {
    id: 'scr_cod',
    category: 'trust',
    title: 'আগে টাকা দিতে হবে নাকি? (COD)',
    text: 'না {name}, এক টাকাও অগ্রিম ছাড়া সম্পূর্ণ ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারবেন! পণ্য হাতে পেয়ে দেখে তারপর ডেলিভারি ম্যানকে টাকা দেবেন। আপনার ঠিকানাটা কনফার্ম করে দিলেই আজকেই পার্সেল পাঠিয়ে দেব।',
  },
  {
    id: 'scr_upsell_combo',
    category: 'upsell',
    title: 'কম্বো / ২য় প্রোডাক্ট আপসেল',
    text: '✨ স্পেশাল অফার {name}! আপনার অর্ডারের সাথে আরেকটি প্রোডাক্ট একসাথে নিলে আলাদা কোনো ডেলিভারি চার্জ লাগবে না — এক ডেলিভারিতেই দুটো পৌঁছে যাবে এবং স্পেশাল কম্বো ছাড় পাবেন! আপনার পার্সেলে কি আরেকটি পিস যোগ করে দেব?',
  },
  {
    id: 'scr_later',
    category: 'followup',
    title: '"পরে অর্ডার করবো" ফলো-আপ',
    text: 'কোনো সমস্যা নেই {name}! তবে আজকের অফার প্রাইস ও স্টক খুবই সীমিত। আমি চাইলে আপনার অর্ডারটি এখন হোল্ড করে রেখে আপনার সুবিধামতো সময়ে পাঠানোর ব্যবস্থা করে দিতে পারি — কবে ডেলিভারি নিলে আপনার সুবিধা হবে?',
  },
  {
    id: 'scr_delivery_rescue',
    category: 'rescue',
    title: 'ডেলিভারি ফেইল্ড / রাইডার না পেলে',
    text: 'আসসালামু আলাইকুম {name}! আপনার #{order_id} পার্সেলটি নিয়ে কুরিয়ার রাইডার ফোনে আপনার সাথে যোগাযোগ করতে পারেনি। পার্সেলটি যেন রিটার্ন না হয়ে যায়, অনুগ্রহ করে জানান আগামীকাল কখন রিসিভ করতে পারবেন — আমরা রাইডারকে জানিয়ে দেব! 🚚',
  },
  {
    id: 'scr_confirm_welcome',
    category: 'confirm',
    title: 'অর্ডার কনফার্মেশন ধন্যবাদ',
    text: '✅ ধন্যবাদ {name}! আপনার অর্ডার #{order_id} (বিল ৳{total}) সফলভাবে কনফার্ম করা হয়েছে। খুব শীঘ্রই সম্পূর্ণ গোপনীয় ও সুরক্ষিত প্যাকেজিংয়ে কুরিয়ারে পাঠিয়ে দেওয়া হবে। যেকোনো প্রয়োজনে আমাদের মেসেজ করুন! 💖',
  },
];

const DEFAULT_ENTERPRISE_DATA = {
  slaConfig: {
    enabled: true,
    orderSlaMinutes: 15,
    autoReassignOnTimeout: true,
    autoReassignOnBreakOrOffline: true,
    notifyManagerOnBreach: true,
  },
  securityConfig: {
    ipLockEnabled: false,
    allowedIps: [],
    enforceForRoles: ['staff'],
    maxBreakMinutesPerDay: 45,
    enforceMaskedPhoneDefault: true,
  },
  staffProfiles: {}, // username -> { department, baseSalary, deliveredCommission, returnPenalty, returnPenaltyThresholdPct, upsellBonusPercent, dailyTargetBonus, lateDeductionPerDay, shiftName, weeklyOff }
  breaks: {}, // "YYYY-MM-DD" -> { username -> [{ startAt, endAt, reason, minutes }] }
  slaStrikes: {}, // "YYYY-MM-DD" -> { username -> [{ orderId, at, reason, reassignedTo }] }
  callbacks: [], // [{ id, orderId, customerName, phone, assignedTo, callbackAt, note, status: 'pending'|'done', createdAt, doneAt }]
  tasks: [], // [{ id, title, description, assignedTo, assignedBy, priority: 'high'|'medium'|'low', dueAt, status: 'open'|'in_progress'|'done', createdAt, completedAt }]
  leaves: [], // [{ id, username, staffName, startDate, endDate, days, type, reason, status: 'pending'|'approved'|'rejected', reviewedBy, createdAt, reviewedAt }]
  advances: [], // [{ id, username, staffName, month, amount, type: 'advance'|'bonus'|'deduction', note, date, recordedBy, createdAt }]
  upsells: [], // [{ id, orderId, username, staffName, addedItemName, addedAmount, beforeTotal, afterTotal, at }]
  packLogs: [], // [{ id, orderId, packedBy, packedByName, itemsCount, note, at }]
  scripts: DEFAULT_SALES_SCRIPTS,
  aiAudits: [], // [{ id, at, range, overallSummaryBn, topPerformer, redFlags[], staffScores: [{ username, name, score, verdictBn, strengths, improve }] }]
};

function todayBD() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  } catch (_) {
    return new Date().toISOString().slice(0, 10);
  }
}

function monthBD() {
  return todayBD().slice(0, 7);
}

export function maskPhoneNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 7) return phone || '';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

export function registerStaffEnterpriseRoutes(app, deps) {
  const {
    adminAuth,
    requireRole,
    getPersistentDataDirectory,
    getUsers,
    saveUsers,
    getOrders,
    updateOrder,
    getSettings,
    getIntegrations,
    getStaffMonitoringData,
    getStaffActivity,
    addStaffNotification,
    sendBaileysMessage,
    resolveStoreBrand,
    getClientIp,
    getStorefrontChatGeminiKey,
    getCallCenterGeminiApiKey,
    loadOmniStore,
  } = deps;

  const getDataFile = () => {
    const dir = getPersistentDataDirectory();
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    return join(dir, 'staff_enterprise.json');
  };

  function loadStore() {
    const fp = getDataFile();
    try {
      if (existsSync(fp)) {
        const parsed = JSON.parse(readFileSync(fp, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_ENTERPRISE_DATA,
            ...parsed,
            slaConfig: { ...DEFAULT_ENTERPRISE_DATA.slaConfig, ...(parsed.slaConfig || {}) },
            securityConfig: { ...DEFAULT_ENTERPRISE_DATA.securityConfig, ...(parsed.securityConfig || {}) },
            staffProfiles: parsed.staffProfiles && typeof parsed.staffProfiles === 'object' ? parsed.staffProfiles : {},
            breaks: parsed.breaks && typeof parsed.breaks === 'object' ? parsed.breaks : {},
            slaStrikes: parsed.slaStrikes && typeof parsed.slaStrikes === 'object' ? parsed.slaStrikes : {},
            callbacks: Array.isArray(parsed.callbacks) ? parsed.callbacks : [],
            tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
            leaves: Array.isArray(parsed.leaves) ? parsed.leaves : [],
            advances: Array.isArray(parsed.advances) ? parsed.advances : [],
            upsells: Array.isArray(parsed.upsells) ? parsed.upsells : [],
            packLogs: Array.isArray(parsed.packLogs) ? parsed.packLogs : [],
            scripts: Array.isArray(parsed.scripts) && parsed.scripts.length > 0 ? parsed.scripts : DEFAULT_SALES_SCRIPTS,
            aiAudits: Array.isArray(parsed.aiAudits) ? parsed.aiAudits : [],
          };
        }
      }
    } catch (_) {}
    return structuredClone(DEFAULT_ENTERPRISE_DATA);
  }

  function saveStore(data) {
    const fp = getDataFile();
    const safe = {
      ...data,
      callbacks: (data.callbacks || []).slice(0, 400),
      tasks: (data.tasks || []).slice(0, 300),
      leaves: (data.leaves || []).slice(0, 300),
      advances: (data.advances || []).slice(0, 400),
      upsells: (data.upsells || []).slice(0, 600),
      packLogs: (data.packLogs || []).slice(0, 800),
      aiAudits: (data.aiAudits || []).slice(0, 30),
    };
    writeFileSync(fp, JSON.stringify(safe, null, 2), 'utf8');
    return safe;
  }

  function getStaffProfile(store, username, userObj = null) {
    const key = String(username || '').toLowerCase();
    const saved = store.staffProfiles?.[key] || {};
    return {
      department: saved.department || userObj?.department || (userObj?.role === 'manager' ? 'manager' : 'telesales'),
      baseSalary: Number(saved.baseSalary ?? userObj?.baseSalary ?? 0),
      workingDaysPerMonth: Math.max(1, Number(saved.workingDaysPerMonth ?? 26)),
      deliveredCommission: Number(saved.deliveredCommission ?? userObj?.commissionPerOrder ?? 15),
      returnPenalty: Number(saved.returnPenalty ?? 20),
      returnPenaltyThresholdPct: Number(saved.returnPenaltyThresholdPct ?? 15),
      upsellBonusPercent: Number(saved.upsellBonusPercent ?? 3),
      dailyTargetBonus: Number(saved.dailyTargetBonus ?? 100),
      lateDeductionPerDay: Number(saved.lateDeductionPerDay ?? 100),
      shiftName: saved.shiftName || 'Morning (10:00–19:00)',
      weeklyOff: saved.weeklyOff || 'Friday',
    };
  }

  function getActiveBreakForUser(store, username) {
    const key = String(username || '').toLowerCase();
    const day = todayBD();
    const list = store.breaks?.[day]?.[key] || [];
    return list.find((b) => b && !b.endAt) || null;
  }

  function getTodayBreakMinutes(store, username) {
    const key = String(username || '').toLowerCase();
    const day = todayBD();
    const list = store.breaks?.[day]?.[key] || [];
    let total = 0;
    const nowMs = Date.now();
    for (const b of list) {
      if (!b?.startAt) continue;
      const st = new Date(b.startAt).getTime();
      const en = b.endAt ? new Date(b.endAt).getTime() : nowMs;
      if (!isNaN(st) && !isNaN(en) && en > st) total += Math.round((en - st) / 60000);
    }
    return total;
  }

  function isUserOnApprovedLeaveToday(store, username) {
    const key = String(username || '').toLowerCase();
    const day = todayBD();
    return (store.leaves || []).some((l) =>
      l && l.status === 'approved' && String(l.username || '').toLowerCase() === key && l.startDate <= day && l.endDate >= day
    );
  }

  function isIpAllowedForStaff(user, clientIp) {
    if (!user || user.role === 'owner') return { allowed: true };
    const store = loadStore();
    const sec = store.securityConfig || {};
    if (!sec.ipLockEnabled) return { allowed: true };
    const roles = Array.isArray(sec.enforceForRoles) ? sec.enforceForRoles : ['staff'];
    if (!roles.includes(user.role)) return { allowed: true };
    const allowed = Array.isArray(sec.allowedIps) ? sec.allowedIps.map((x) => String(x || '').trim()).filter(Boolean) : [];
    if (allowed.length === 0) return { allowed: true };
    const cleanIp = String(clientIp || '').replace(/^::ffff:/, '').trim();
    if (allowed.includes(cleanIp) || cleanIp === '127.0.0.1' || cleanIp === '::1') return { allowed: true };
    return {
      allowed: false,
      error: `অফিস Wi-Fi লক চালু আছে! আপনার বর্তমান IP (${cleanIp}) অনুমোদিত নয় — অনুগ্রহ করে অফিস নেটওয়ার্ক থেকে লগইন করুন।`,
    };
  }

  /**
   * 1. Smart SLA Timer & Auto-Reassignment Engine
   * Reassigns unattended pending orders after `orderSlaMinutes` (or when staff goes on break/offline).
   */
  function runSlaAutoReassignmentTick() {
    try {
      const store = loadStore();
      const sla = store.slaConfig || {};
      if (!sla.enabled || !sla.autoReassignOnTimeout) return { checked: 0, reassigned: 0 };

      const mon = getStaffMonitoringData ? getStaffMonitoringData('today') : { staff: [] };
      const allStaff = (mon.staff || []).filter((s) => s && s.role !== 'owner');
      const eligible = allStaff.filter((s) => {
        const u = String(s.username || '').toLowerCase();
        if (s.status !== 'active') return false;
        if (getActiveBreakForUser(store, u)) return false;
        if (isUserOnApprovedLeaveToday(store, u)) return false;
        return true;
      });
      if (eligible.length === 0) return { checked: 0, reassigned: 0 };

      const slaMs = Math.max(3, Number(sla.orderSlaMinutes || 15)) * 60 * 1000;
      const nowMs = Date.now();
      const day = todayBD();
      const orders = getOrders ? (getOrders() || []) : [];
      let checked = 0;
      let reassigned = 0;

      for (const o of orders) {
        if (!o || String(o.status || '').toLowerCase() !== 'pending') continue;
        const curUser = String(o.assignedTo || '').toLowerCase();
        if (!curUser) continue;
        checked++;

        const assignedAtMs = new Date(o.assignedAt || o.createdAt || 0).getTime();
        if (isNaN(assignedAtMs)) continue;
        const waitedMs = nowMs - assignedAtMs;

        const curStaff = allStaff.find((s) => String(s.username || '').toLowerCase() === curUser);
        const curUnavailable = Boolean(
          sla.autoReassignOnBreakOrOffline
          && (getActiveBreakForUser(store, curUser) || isUserOnApprovedLeaveToday(store, curUser) || (curStaff && curStaff.status === 'offline' && waitedMs > 5 * 60 * 1000))
        );
        const timedOut = waitedMs >= slaMs;
        if (!timedOut && !curUnavailable) continue;

        // Pick another eligible staff with fewest pending orders
        const others = eligible.filter((s) => String(s.username || '').toLowerCase() !== curUser);
        if (others.length === 0) continue;
        others.sort((a, b) => (Number(a.assignedToday || 0) - Number(b.assignedToday || 0)));
        const nextStaff = others[0];
        const nextUser = String(nextStaff.username || '').toLowerCase();
        const reason = curUnavailable ? 'Staff on Break/Offline' : `SLA Timeout (${Math.round(waitedMs / 60000)}m unattended)`;

        const nowIso = new Date().toISOString();
        const prevHist = Array.isArray(o.history) ? o.history : [];
        updateOrder(o.id, {
          assignedTo: nextUser,
          assignedToName: nextStaff.name || nextUser,
          assignedAt: nowIso,
          slaReassignCount: Number(o.slaReassignCount || 0) + 1,
          history: [...prevHist, {
            status: o.status,
            at: nowIso,
            by: 'Smart SLA Auto-Reassign',
            note: `Reassigned from ${curUser} → ${nextUser} (${reason})`,
          }],
        });

        if (timedOut) {
          if (!store.slaStrikes[day]) store.slaStrikes[day] = {};
          if (!Array.isArray(store.slaStrikes[day][curUser])) store.slaStrikes[day][curUser] = [];
          store.slaStrikes[day][curUser].push({ orderId: o.id, at: nowIso, reason, reassignedTo: nextUser });
        }

        if (sla.notifyManagerOnBreach && typeof addStaffNotification === 'function') {
          try {
            addStaffNotification({
              type: 'sla_reassign',
              toUsername: 'owner',
              fromUsername: 'system',
              fromName: 'Smart SLA Shield',
              orderId: o.id,
              message: `⚡ [SLA Auto-Transfer] #${o.id} moved ${curUser} → ${nextUser} (${reason})`,
            });
            addStaffNotification({
              type: 'order_assigned',
              toUsername: nextUser,
              fromUsername: 'system',
              fromName: 'Smart SLA Shield',
              orderId: o.id,
              message: `🔴 নতুন প্রায়োরিটি অর্ডার #${o.id} আপনার কিউতে অ্যাসাইন হয়েছে! দ্রুত কল করুন।`,
            });
          } catch (_) {}
        }
        reassigned++;
      }

      if (reassigned > 0) saveStore(store);
      return { checked, reassigned };
    } catch (err) {
      console.error('[Staff SLA Tick Error]:', err?.message || err);
      return { checked: 0, reassigned: 0, error: err?.message };
    }
  }

  // Run SLA tick every 60 seconds
  const slaInterval = setInterval(() => {
    runSlaAutoReassignmentTick();
  }, 60 * 1000);
  if (typeof slaInterval.unref === 'function') slaInterval.unref();

  /**
   * 2. Compute Monthly Auto-Payroll (Delivered-Only Commission + Upsell Bonus + Target Bonus - Return Penalty - Advances)
   */
  function computeMonthlyPayroll(monthStr = monthBD()) {
    const store = loadStore();
    const users = (getUsers ? (getUsers() || []) : []).filter((u) => u && u.role !== 'owner');
    const allOrders = getOrders ? (getOrders() || []) : [];
    const activity = getStaffActivity ? (getStaffActivity() || {}) : {};
    const monthPrefix = String(monthStr || monthBD()).slice(0, 7);

    const rows = users.map((u) => {
      const uname = String(u.username || '').toLowerCase();
      const prof = getStaffProfile(store, uname, u);
      const dailyTarget = Number(u.dailyTarget) > 0 ? Number(u.dailyTarget) : 25;

      // Orders attributed strictly to ONE primary staff member (prevents double-commission payout!)
      const myOrders = allOrders.filter((o) => {
        if (!o || !String(o.createdAt || '').startsWith(monthPrefix)) return false;
        const asg = String(o.assignedTo || '').toLowerCase();
        const upd = String(o.lastUpdatedBy?.username || '').toLowerCase();
        const primaryOwner = asg || upd;
        return primaryOwner === uname;
      });

      const delivered = myOrders.filter((o) => String(o.status || '').toLowerCase() === 'delivered').length;
      const returned = myOrders.filter((o) => ['return', 'returned', 'failed_delivery'].includes(String(o.status || '').toLowerCase())).length;
      const cancelled = myOrders.filter((o) => ['cancelled', 'canceled'].includes(String(o.status || '').toLowerCase())).length;
      const confirmed = myOrders.filter((o) => ['confirmed', 'approved', 'shipped', 'delivered', 'processing'].includes(String(o.status || '').toLowerCase())).length;
      const completedTotal = delivered + returned;
      const returnRatePct = completedTotal > 0 ? Math.round((returned / completedTotal) * 100) : 0;

      // Delivered-only commission!
      const commissionEarned = delivered * prof.deliveredCommission;
      // Return penalty applies ONLY to returns above threshold (fair & anti-fake!)
      const allowedReturns = Math.floor((completedTotal * prof.returnPenaltyThresholdPct) / 100);
      const excessReturns = Math.max(0, returned - allowedReturns);
      const returnPenaltyTotal = excessReturns * prof.returnPenalty;

      // Upsell extra revenue & bonus
      const myUpsells = (store.upsells || []).filter((up) => String(up.username || '').toLowerCase() === uname && String(up.at || '').startsWith(monthPrefix));
      const upsellRevenue = myUpsells.reduce((s, x) => s + Math.max(0, Number(x.addedAmount || 0)), 0);
      const upsellBonus = Math.round((upsellRevenue * prof.upsellBonusPercent) / 100);

      // Attendance, productive hours, late days & daily target hits from staff activity
      let daysPresent = 0;
      let targetHitDays = 0;
      let lateDays = 0;
      let activeMinutes = 0;
      let idleMinutes = 0;
      const shiftStartStr = String(u.shiftStart || '10:00');
      const [shH, shM] = shiftStartStr.split(':').map((n) => parseInt(n, 10) || 0);

      for (const [dKey, dayObj] of Object.entries(activity)) {
        if (!dKey.startsWith(monthPrefix)) continue;
        const rec = dayObj?.[uname];
        if (!rec) continue;
        daysPresent++;
        activeMinutes += Math.round((Number(rec.activeSeconds || 0)) / 60);
        idleMinutes += Math.round((Number(rec.idleSeconds || 0)) / 60);
        const handledToday = Number(rec.ordersHandled?.confirmed || 0) + Number(rec.ordersHandled?.approved || 0);
        if (handledToday >= dailyTarget) targetHitDays++;
        if (rec.firstLogin) {
          try {
            const bdTime = new Date(rec.firstLogin).toLocaleTimeString('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit' });
            const [lh, lm] = bdTime.split(':').map((n) => parseInt(n, 10) || 0);
            if ((lh * 60 + lm) > (shH * 60 + shM + 15)) lateDays++;
          } catch (_) {}
        }
      }

      const targetBonusTotal = targetHitDays * prof.dailyTargetBonus;
      const lateDeductionTotal = lateDays * prof.lateDeductionPerDay;

      // Mid-month advances, manual bonuses, manual deductions
      const myLedger = (store.advances || []).filter((a) => String(a.username || '').toLowerCase() === uname && String(a.month || a.date || '').startsWith(monthPrefix));
      const advanceTaken = myLedger.filter((a) => a.type === 'advance').reduce((s, x) => s + Number(x.amount || 0), 0);
      const manualBonus = myLedger.filter((a) => a.type === 'bonus').reduce((s, x) => s + Number(x.amount || 0), 0);
      const manualDeduction = myLedger.filter((a) => a.type === 'deduction').reduce((s, x) => s + Number(x.amount || 0), 0);

      // Approved leave days in month
      const approvedLeaveDays = (store.leaves || [])
        .filter((l) => l.status === 'approved' && String(l.username || '').toLowerCase() === uname && String(l.startDate || '').startsWith(monthPrefix))
        .reduce((s, l) => s + Math.max(1, Number(l.days || 1)), 0);

      // SLA strikes in month
      let slaMisses = 0;
      for (const [dKey, sObj] of Object.entries(store.slaStrikes || {})) {
        if (dKey.startsWith(monthPrefix) && Array.isArray(sObj?.[uname])) slaMisses += sObj[uname].length;
      }

      // Packing count in month
      const packedCount = (store.packLogs || []).filter((p) => String(p.packedBy || '').toLowerCase() === uname && String(p.at || '').startsWith(monthPrefix)).length;

      // Pro-rata attendance base salary: NEVER pay full monthly salary for absent / 0-day staff!
      const workingDaysPerMonth = Math.max(1, Number(prof.workingDaysPerMonth || 26));
      const paidDays = daysPresent + approvedLeaveDays;
      const earnedBaseSalary = prof.baseSalary > 0 && paidDays > 0
        ? Math.min(prof.baseSalary, Math.round((prof.baseSalary / workingDaysPerMonth) * paidDays))
        : 0;
      const absentDeductionTotal = Math.max(0, prof.baseSalary - earnedBaseSalary);

      const grossPay = earnedBaseSalary + commissionEarned + upsellBonus + targetBonusTotal + manualBonus;
      const totalDeductions = returnPenaltyTotal + lateDeductionTotal + advanceTaken + manualDeduction;
      const netPayable = Math.max(0, Math.round(grossPay - totalDeductions));

      return {
        username: uname,
        name: u.name || uname,
        role: u.role || 'staff',
        department: prof.department,
        profile: prof,
        month: monthPrefix,
        stats: {
          totalOrders: myOrders.length,
          confirmed,
          delivered,
          returned,
          cancelled,
          returnRatePct,
          upsellCount: myUpsells.length,
          upsellRevenue,
          packedCount,
          daysPresent,
          paidDays,
          workingDaysPerMonth,
          targetHitDays,
          lateDays,
          approvedLeaveDays,
          activeHours: Number((activeMinutes / 60).toFixed(1)),
          idleHours: Number((idleMinutes / 60).toFixed(1)),
          slaMisses,
        },
        payroll: {
          baseSalary: prof.baseSalary,
          earnedBaseSalary,
          absentDeductionTotal,
          commissionEarned,
          upsellBonus,
          targetBonusTotal,
          manualBonus,
          returnPenaltyTotal,
          lateDeductionTotal,
          advanceTaken,
          manualDeduction,
          grossPay,
          totalDeductions,
          netPayable,
        },
      };
    });

    return {
      month: monthPrefix,
      totalPayrollLiability: rows.reduce((s, r) => s + r.payroll.netPayable, 0),
      totalDelivered: rows.reduce((s, r) => s + r.stats.delivered, 0),
      totalUpsellRevenue: rows.reduce((s, r) => s + r.stats.upsellRevenue, 0),
      rows,
    };
  }

  /**
   * 3. Live Quality Leaderboard (0–100 Weighted Score)
   */
  function computeLeaderboard(range = 'today') {
    const store = loadStore();
    const mon = getStaffMonitoringData ? getStaffMonitoringData(range) : { staff: [] };
    const day = todayBD();
    const monthPrefix = monthBD();

    const list = (mon.staff || [])
      .filter((s) => s && s.role !== 'owner')
      .map((s) => {
        const uname = String(s.username || '').toLowerCase();
        const prof = getStaffProfile(store, uname, s);
        const hasDelRate = s.deliverySuccessRate != null && !Number.isNaN(Number(s.deliverySuccessRate));
        const delRate = hasDelRate ? Number(s.deliverySuccessRate) : 0;
        const dailyTarget = Number(s.dailyTarget) || 25;
        const handled = Number(s.ordersHandled?.confirmed || 0) + Number(s.ordersHandled?.approved || 0);
        const targetPct = Math.min(100, Math.round((handled / Math.max(1, dailyTarget)) * 100));
        const activeSec = Number(s.activeSeconds || 0);
        const idleSec = Number(s.idleSeconds || 0);
        const callsTotal = Number(s.calls?.total || 0);
        const whatsappSent = Number(s.whatsappSent || 0);
        const todaySlaMisses = Array.isArray(store.slaStrikes?.[day]?.[uname]) ? store.slaStrikes[day][uname].length : 0;
        const upsellToday = (store.upsells || [])
          .filter((x) => String(x.username || '').toLowerCase() === uname && String(x.at || '').startsWith(range === 'today' ? day : monthPrefix))
          .reduce((sum, x) => sum + Number(x.addedAmount || 0), 0);
        const packedToday = (store.packLogs || [])
          .filter((x) => String(x.packedBy || '').toLowerCase() === uname && String(x.at || '').startsWith(day)).length;

        // STRICT ANTI-FAKE SCORING: 0 work & 0 login = 0/100 (NEVER free 62/100 points!)
        const totalWorkEvents = handled + packedToday + callsTotal + whatsappSent;
        const hasPresence = (activeSec + idleSec) > 0 || totalWorkEvents > 0;
        const prodRatio = (activeSec + idleSec) > 0 ? Math.round((activeSec / (activeSec + idleSec)) * 100) : 0;
        const slaScore = totalWorkEvents > 0 ? Math.max(0, 100 - todaySlaMisses * 20) : 0;

        let qualityScore = 0;
        if (!hasPresence) {
          qualityScore = 0;
        } else if (totalWorkEvents === 0) {
          // Logged in & sat idle with 0 orders/calls/WA/packing -> max 15/100
          qualityScore = Math.max(0, Math.min(15, Math.round(prodRatio * 0.15)));
        } else if (hasDelRate) {
          qualityScore = Math.max(0, Math.min(100, Math.round(
            delRate * 0.40 + targetPct * 0.25 + slaScore * 0.20 + prodRatio * 0.15
          )));
        } else {
          // Real work done today, but courier deliveries not yet finalized -> score strictly on real output + SLA + active ratio (no fake 75%!)
          qualityScore = Math.max(0, Math.min(100, Math.round(
            targetPct * 0.50 + slaScore * 0.25 + prodRatio * 0.25
          )));
        }

        const activeBreak = getActiveBreakForUser(store, uname);
        const breakMinsToday = getTodayBreakMinutes(store, uname);
        const onLeaveToday = isUserOnApprovedLeaveToday(store, uname);
        const maxBreak = Number(store.securityConfig?.maxBreakMinutesPerDay || 45);

        return {
          username: uname,
          name: s.name || uname,
          role: s.role || 'staff',
          department: prof.department,
          status: onLeaveToday ? 'on_leave' : activeBreak ? 'on_break' : (s.status || 'offline'),
          activeBreak,
          breakMinsToday,
          breakOverLimit: breakMinsToday > maxBreak,
          qualityScore,
          deliverySuccessRate: s.deliverySuccessRate,
          handled,
          dailyTarget,
          targetPct,
          prodRatio,
          activeMinutes: Math.round(activeSec / 60),
          idleMinutes: Math.round(idleSec / 60),
          todaySlaMisses,
          upsellToday,
          packedToday,
          callsTotal: Number(s.calls?.total || 0),
          whatsappSent: Number(s.whatsappSent || 0),
        };
      })
      .sort((a, b) => b.qualityScore - a.qualityScore || b.handled - a.handled);

    return list.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }

  /**
   * 4. Saika AI Staff Quality Auditor
   */
  async function runSaikaStaffQualityAudit({ range = 'today', sendToOwnerWhatsApp = false } = {}) {
    const store = loadStore();
    const board = computeLeaderboard(range);
    const settings = getSettings ? (getSettings() || {}) : {};
    const brand = resolveStoreBrand ? resolveStoreBrand() : { name: 'Store' };
    const storeName = settings.storeName || brand.name || 'Store';

    // Pull recent staff messages from Omnichannel to spot rude/slow chat handling
    let chatSampleCount = 0;
    try {
      const omni = loadOmniStore ? loadOmniStore() : { threads: [] };
      chatSampleCount = (omni.threads || []).reduce((acc, t) => acc + (t.messages || []).filter((m) => m.senderType === 'staff').length, 0);
    } catch (_) {}

    const top = board.find((s) => s.qualityScore > 0) || null;
    const redFlags = [];
    for (const s of board) {
      if (s.deliverySuccessRate != null && s.deliverySuccessRate < 75) {
        redFlags.push(`🔴 ${s.name}: ডেলিভারি রেট কম (${s.deliverySuccessRate}%) — ফেক/দুর্বল অর্ডার কনফার্ম হচ্ছে`);
      }
      if (s.todaySlaMisses > 0) {
        redFlags.push(`⏰ ${s.name}: আজ ${s.todaySlaMisses}টি অর্ডার SLA মিস করে অন্য স্টাফে ট্রান্সফার হয়েছে`);
      }
      if (s.breakOverLimit) {
        redFlags.push(`☕ ${s.name}: ব্রেক লিমিট ছাড়িয়ে গেছে (${s.breakMinsToday} মি.)`);
      }
      if (s.idleMinutes > 45 && s.prodRatio < 60) {
        redFlags.push(`💤 ${s.name}: Idle সময় বেশি (${s.idleMinutes} মি., প্রোডাক্টিভিটি ${s.prodRatio}%)`);
      }
    }

    const deterministicStaffScores = board.map((s) => ({
      username: s.username,
      name: s.name,
      score: Number((s.qualityScore / 10).toFixed(1)),
      verdictBn: s.qualityScore === 0
        ? `অনুপস্থিত / কোনো কাজ রেকর্ড হয়নি (০ অর্ডার, ০ মি. অ্যাক্টিভ)`
        : s.qualityScore >= 80
        ? `অসাধারণ পারফরম্যান্স! (${s.handled} অর্ডার, প্রোডাক্টিভিটি ${s.prodRatio}%)`
        : s.qualityScore >= 60
        ? `ভালো চলছে, তবে দ্রুত রেসপন্স ও আপসেল বাড়ালে আরও এগিয়ে যাবে।`
        : `কাজ কম / নজরদারি প্রয়োজন (${s.handled} অর্ডার, Active ${s.activeMinutes} মি., Idle ${s.idleMinutes} মি.)।`,
    }));

    let summaryBn = board.length === 0
      ? 'বর্তমানে কোনো অ্যাক্টিভ স্টাফ রেকর্ড নেই।'
      : `📊 ${storeName} স্টাফ কোয়ালিটি অডিট (${range}): মোট ${board.length} জন স্টাফ অডিট করা হয়েছে। ${top ? `🥇 আজকের সেরা: ${top.name} (স্কোর ${top.qualityScore}/100, অর্ডার ${top.handled}টি)।` : ''} ${redFlags.length ? `⚠️ সতর্কতা: ${redFlags.slice(0, 2).join(' | ')}` : '✅ টিমের ডিসিপ্লিন ও রেসপন্স ভালো আছে।'}`;

    // Enhance with Gemini executive coaching summary if API key is available
    const keys = [];
    const pushK = (k) => { const s = String(k || '').trim(); if (s && s.length > 10 && !keys.includes(s)) keys.push(s); };
    try { pushK(getStorefrontChatGeminiKey?.()); } catch (_) {}
    try { pushK(getCallCenterGeminiApiKey?.()); } catch (_) {}
    try {
      const ig = getIntegrations?.() || {};
      pushK(ig?.saikaConfig?.geminiApiKey);
    } catch (_) {}
    pushK(process.env.GEMINI_API_KEY);

    if (keys.length > 0 && board.length > 0) {
      try {
        const prompt = `You are Saika, the AI Operations Supervisor for Bangladeshi e-commerce store "${storeName}".
Review this live staff performance table (${range}, ${chatSampleCount} staff chat replies logged):
${JSON.stringify(board.map((s) => ({ name: s.name, dept: s.department, score: s.qualityScore, handled: s.handled, target: s.dailyTarget, delRate: s.deliverySuccessRate, slaMiss: s.todaySlaMisses, activeMin: s.activeMinutes, idleMin: s.idleMinutes, breakMin: s.breakMinsToday, upsellTk: s.upsellToday })))}
Write a crisp 4-5 line executive Bengali (বাংলা) supervisor report for the Store Owner highlighting:
1. Top performer (🥇)
2. Key risk or coaching point (⚠️)
3. One actionable tip to boost tomorrow's delivery ratio & upsells.
NEVER use "**bold**" double asterisks. Output pure Bengali text only.`;
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 12000);
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${encodeURIComponent(keys[0])}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.5, maxOutputTokens: 450 } }),
        });
        clearTimeout(t);
        if (r.ok) {
          const j = await r.json();
          const txt = j?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought)?.map((p) => p.text || '').join('').trim();
          if (txt && txt.length > 25) summaryBn = txt.replace(/\*\*([^*]+)\*\*/g, '$1').trim();
        }
      } catch (_) {}
    }

    const auditRecord = {
      id: `aud_${Date.now()}`,
      at: new Date().toISOString(),
      range,
      overallSummaryBn: summaryBn,
      topPerformer: top ? { username: top.username, name: top.name, score: top.qualityScore } : null,
      redFlags,
      staffScores: deterministicStaffScores,
    };

    store.aiAudits.unshift(auditRecord);
    saveStore(store);

    let whatsappSent = false;
    if (sendToOwnerWhatsApp && typeof sendBaileysMessage === 'function') {
      const ownerPhone = settings.ownerWhatsappPhone || settings.superAdminReportPhone || settings.whatsappPhone || settings.supportPhone || '';
      if (ownerPhone) {
        try {
          const wr = await sendBaileysMessage(ownerPhone, `🤖 *Saika AI স্টাফ সুপারভাইজার রিপোর্ট (${storeName})*\n\n${summaryBn}`, '', 'staff_ai_audit');
          whatsappSent = Boolean(wr?.sent);
        } catch (_) {}
      }
    }

    return { ok: true, audit: auditRecord, whatsappSent };
  }

  // ==================== REST API ENDPOINTS ====================

  // 1. Staff Personal Overview + My Smart Priority Queue + Break Status + Live Earnings + Scripts
  app.get('/api/admin/staff-hub/my-workspace', adminAuth, (req, res) => {
    try {
      const store = loadStore();
      const me = req.admin || {};
      const uname = String(me.username || '').toLowerCase();
      const isBoss = me.role === 'owner' || me.role === 'manager';
      const targetUser = (isBoss && req.query.username) ? String(req.query.username).toLowerCase() : uname;
      const shouldMask = !isBoss && Boolean(me.permissions?.maskPhone ?? store.securityConfig?.enforceMaskedPhoneDefault);

      const allOrders = getOrders ? (getOrders() || []) : [];
      const nowMs = Date.now();
      const slaMin = Number(store.slaConfig?.orderSlaMinutes || 15);

      const mapOrderForQueue = (o) => {
        const assignedMs = new Date(o.assignedAt || o.createdAt || 0).getTime();
        const elapsedMin = isNaN(assignedMs) ? 0 : Math.max(0, Math.round((nowMs - assignedMs) / 60000));
        return {
          id: o.id,
          status: o.status,
          total: Number(o.total || 0),
          delivery: Number(o.delivery || 0),
          createdAt: o.createdAt,
          assignedTo: o.assignedTo || '',
          customerName: o.customer?.name || 'Customer',
          phone: shouldMask ? maskPhoneNumber(o.customer?.phone) : (o.customer?.phone || ''),
          phoneMasked: shouldMask,
          address: o.customer?.address || '',
          items: (o.items || []).map((i) => `${i.name} ×${i.qty || 1}`).join(', '),
          riderNote: o.courier?.riderNote || '',
          courierName: o.courier?.name || o.courier?.provider || '',
          elapsedMin,
          slaRemainingMin: Math.max(0, slaMin - elapsedMin),
          slaBreached: elapsedMin >= slaMin,
          packedBy: o.packedByName || o.packedBy || '',
          packedAt: o.packedAt || '',
        };
      };

      const belongsToMe = (o) => isBoss && !req.query.username ? true : String(o.assignedTo || '').toLowerCase() === targetUser;

      const hotPending = allOrders
        .filter((o) => String(o.status || '').toLowerCase() === 'pending' && belongsToMe(o))
        .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
        .slice(0, 60)
        .map(mapOrderForQueue);

      const failedDeliveryRescue = allOrders
        .filter((o) => {
          const st = String(o.status || '').toLowerCase();
          const liveSt = String(o.courier?.liveStatus || '').toLowerCase();
          const isRisk = st === 'hold' || liveSt.includes('fail') || liveSt.includes('hold') || Boolean(o.courier?.riderNote);
          return isRisk && !['delivered', 'cancelled', 'return', 'returned'].includes(st) && belongsToMe(o);
        })
        .slice(0, 40)
        .map(mapOrderForQueue);

      const packQueue = allOrders
        .filter((o) => ['confirmed', 'approved', 'processing'].includes(String(o.status || '').toLowerCase()) && !o.packedAt)
        .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
        .slice(0, 60)
        .map(mapOrderForQueue);

      const callbacksDue = (store.callbacks || [])
        .filter((c) => c.status === 'pending' && (isBoss && !req.query.username ? true : String(c.assignedTo || '').toLowerCase() === targetUser))
        .sort((a, b) => new Date(a.callbackAt || 0).getTime() - new Date(b.callbackAt || 0).getTime())
        .map((c) => ({
          ...c,
          phone: shouldMask ? maskPhoneNumber(c.phone) : c.phone,
          isDueNow: new Date(c.callbackAt || 0).getTime() <= nowMs,
        }));

      const myTasks = (store.tasks || [])
        .filter((t) => (isBoss && !req.query.username ? true : String(t.assignedTo || '').toLowerCase() === targetUser))
        .slice(0, 50);

      const myLeaves = (store.leaves || [])
        .filter((l) => (isBoss && !req.query.username ? true : String(l.username || '').toLowerCase() === targetUser))
        .slice(0, 40);

      const payrollAll = computeMonthlyPayroll(monthBD());
      const myPayroll = payrollAll.rows.find((r) => r.username === targetUser) || null;

      res.json({
        ok: true,
        me: {
          username: uname,
          name: me.name || uname,
          role: me.role || 'staff',
          isBoss,
          phoneMasked: shouldMask,
          currentIp: getClientIp ? getClientIp(req) : '',
        },
        breakState: {
          activeBreak: getActiveBreakForUser(store, uname),
          todayBreakMinutes: getTodayBreakMinutes(store, uname),
          maxBreakMinutes: Number(store.securityConfig?.maxBreakMinutesPerDay || 45),
        },
        queues: {
          hotPending,
          callbacksDue,
          failedDeliveryRescue,
          packQueue,
        },
        myTasks,
        myLeaves,
        myPayroll,
        scripts: store.scripts || DEFAULT_SALES_SCRIPTS,
        recentPackLogs: (store.packLogs || []).slice(0, 25),
        slaConfig: store.slaConfig,
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load staff workspace' });
    }
  });

  // 2. Owner/Manager Full Enterprise Overview (Leaderboard, Payroll, Config, Audits, Advances, Presets)
  app.get('/api/admin/staff-hub/overview', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const store = loadStore();
      const range = String(req.query.range || 'today');
      const month = String(req.query.month || monthBD());
      const leaderboard = computeLeaderboard(range);
      const payroll = computeMonthlyPayroll(month);
      res.json({
        ok: true,
        currentIp: getClientIp ? getClientIp(req) : '',
        slaConfig: store.slaConfig,
        securityConfig: store.securityConfig,
        departmentPresets: DEPARTMENT_PRESETS,
        leaderboard,
        payroll,
        tasks: (store.tasks || []).slice(0, 80),
        leaves: (store.leaves || []).slice(0, 80),
        advances: (store.advances || []).slice(0, 80),
        upsells: (store.upsells || []).slice(0, 80),
        packLogs: (store.packLogs || []).slice(0, 60),
        scripts: store.scripts || DEFAULT_SALES_SCRIPTS,
        aiAudits: (store.aiAudits || []).slice(0, 10),
      });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Failed to load staff overview' });
    }
  });

  // 3. Save SLA & Security Config (including Office IP Lock!)
  app.post('/api/admin/staff-hub/config', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const store = loadStore();
      if (req.body?.slaConfig) store.slaConfig = { ...store.slaConfig, ...req.body.slaConfig };
      if (req.body?.securityConfig) store.securityConfig = { ...store.securityConfig, ...req.body.securityConfig };
      saveStore(store);
      res.json({ ok: true, slaConfig: store.slaConfig, securityConfig: store.securityConfig });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Config save failed' });
    }
  });

  // 4. Update Staff Payroll Profile & Apply Department Permission Preset
  app.post('/api/admin/staff-hub/staff-profile', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const username = String(req.body?.username || '').trim().toLowerCase();
      if (!username) return res.status(400).json({ error: 'Username required' });
      const store = loadStore();
      const cur = getStaffProfile(store, username);
      const next = {
        ...cur,
        ...(req.body?.profile || {}),
      };
      store.staffProfiles[username] = next;
      saveStore(store);

      // Optional: apply department permission preset straight onto users.json!
      if (req.body?.applyPreset && DEPARTMENT_PRESETS[next.department] && typeof getUsers === 'function' && typeof saveUsers === 'function') {
        const preset = DEPARTMENT_PRESETS[next.department];
        const users = getUsers() || [];
        const idx = users.findIndex((u) => String(u.username || '').toLowerCase() === username);
        if (idx >= 0) {
          users[idx].role = preset.role;
          users[idx].commissionPerOrder = next.deliveredCommission;
          users[idx].permissions = { ...(users[idx].permissions || {}), ...preset.permissions };
          saveUsers(users);
        }
      }

      res.json({ ok: true, username, profile: next });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Profile update failed' });
    }
  });

  // 5. Break Mode Start / End (Anti-Cheat + Pauses Auto-Assign)
  app.post('/api/admin/staff-hub/break', adminAuth, (req, res) => {
    try {
      const store = loadStore();
      const uname = String(req.admin?.username || '').toLowerCase();
      const action = String(req.body?.action || 'toggle').toLowerCase();
      const reason = String(req.body?.reason || 'Break').trim().slice(0, 40);
      const day = todayBD();
      if (!store.breaks[day]) store.breaks[day] = {};
      if (!Array.isArray(store.breaks[day][uname])) store.breaks[day][uname] = [];

      const active = getActiveBreakForUser(store, uname);
      const nowIso = new Date().toISOString();
      if (action === 'end' || (action === 'toggle' && active)) {
        if (active) {
          active.endAt = nowIso;
          active.minutes = Math.max(1, Math.round((new Date(nowIso).getTime() - new Date(active.startAt).getTime()) / 60000));
        }
      } else if (!active) {
        store.breaks[day][uname].push({ startAt: nowIso, endAt: '', reason, minutes: 0 });
      }
      saveStore(store);
      const todayBreakMinutes = getTodayBreakMinutes(store, uname);
      const maxBreak = Number(store.securityConfig?.maxBreakMinutesPerDay || 45);
      if (todayBreakMinutes > maxBreak && typeof addStaffNotification === 'function') {
        try {
          addStaffNotification({
            type: 'break_alert',
            toUsername: 'owner',
            fromUsername: uname,
            fromName: req.admin?.name || uname,
            message: `☕ [Break Limit Alert] ${req.admin?.name || uname} আজ ${todayBreakMinutes} মিনিট ব্রেকে আছে (লিমিট ${maxBreak} মি.)`,
          });
        } catch (_) {}
      }
      res.json({ ok: true, activeBreak: getActiveBreakForUser(store, uname), todayBreakMinutes, maxBreakMinutes: maxBreak });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Break update failed' });
    }
  });

  // 6. Schedule / Complete Call-Back Alarm
  app.post('/api/admin/staff-hub/callbacks', adminAuth, (req, res) => {
    try {
      const store = loadStore();
      const orderId = String(req.body?.orderId || '').trim();
      const callbackAt = String(req.body?.callbackAt || '').trim();
      const note = String(req.body?.note || '').trim().slice(0, 240);
      if (!orderId || !callbackAt) return res.status(400).json({ error: 'Order ID এবং কল-ব্যাক সময় দিন' });

      const ord = (getOrders ? (getOrders() || []) : []).find((o) => String(o.id || '').toUpperCase() === orderId.toUpperCase());
      const rec = {
        id: `cb_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        orderId: ord?.id || orderId,
        customerName: ord?.customer?.name || String(req.body?.customerName || 'Customer'),
        phone: ord?.customer?.phone || String(req.body?.phone || ''),
        assignedTo: String(req.body?.assignedTo || req.admin?.username || '').toLowerCase(),
        callbackAt: new Date(callbackAt).toISOString(),
        note,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      store.callbacks.unshift(rec);
      saveStore(store);
      res.json({ ok: true, callback: rec });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Callback schedule failed' });
    }
  });

  app.patch('/api/admin/staff-hub/callbacks/:id', adminAuth, (req, res) => {
    try {
      const store = loadStore();
      const cb = (store.callbacks || []).find((c) => c.id === req.params.id);
      if (!cb) return res.status(404).json({ error: 'Callback not found' });
      cb.status = String(req.body?.status || 'done');
      if (cb.status === 'done') cb.doneAt = new Date().toISOString();
      saveStore(store);
      res.json({ ok: true, callback: cb });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Update failed' });
    }
  });

  // 7. Masked-Safe 1-Click WhatsApp Script Send by Order ID (staff never sees full phone!)
  app.post('/api/admin/staff-hub/send-script', adminAuth, async (req, res) => {
    try {
      const orderId = String(req.body?.orderId || '').trim();
      const rawText = String(req.body?.text || '').trim();
      if (!orderId || !rawText) return res.status(400).json({ error: 'Order ID এবং মেসেজ দিন' });
      const ord = (getOrders ? (getOrders() || []) : []).find((o) => String(o.id || '').toUpperCase() === orderId.toUpperCase());
      if (!ord || !ord.customer?.phone) return res.status(404).json({ error: 'Order বা ফোন নম্বর পাওয়া যায়নি' });

      const rendered = rawText
        .replace(/\{name\}/gi, ord.customer?.name || 'সম্মানিত কাস্টমার')
        .replace(/\{order_id\}/gi, ord.id)
        .replace(/\{total\}/gi, String(ord.total || 0));

      if (typeof sendBaileysMessage !== 'function') return res.status(400).json({ error: 'WhatsApp connected নয়' });
      const wr = await sendBaileysMessage(ord.customer.phone, rendered, ord.id, `staff_script_${req.admin?.username || 'staff'}`);
      res.json({ ok: Boolean(wr?.sent), error: wr?.reason || '', rendered });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Send failed' });
    }
  });

  // 8. Record Staff Upsell & Extra Combo Sale (credits Payroll Upsell Bonus!)
  app.post('/api/admin/staff-hub/upsell', adminAuth, (req, res) => {
    try {
      const orderId = String(req.body?.orderId || '').trim();
      const addedItemName = String(req.body?.addedItemName || '').trim();
      const addedAmount = Math.max(0, Number(req.body?.addedAmount || 0));
      if (!orderId || !addedItemName || addedAmount <= 0) {
        return res.status(400).json({ error: 'Order ID, পণ্যের নাম এবং যোগ করা টাকার পরিমাণ দিন' });
      }
      const ord = (getOrders ? (getOrders() || []) : []).find((o) => String(o.id || '').toUpperCase() === orderId.toUpperCase());
      if (!ord) return res.status(404).json({ error: 'Order not found' });

      const beforeTotal = Number(ord.total || 0);
      const afterTotal = beforeTotal + addedAmount;
      const items = Array.isArray(ord.items) ? [...ord.items] : [];
      items.push({ id: `upsell_${Date.now()}`, name: `${addedItemName} (Upsell)`, price: addedAmount, qty: 1, subtotal: addedAmount });
      const nowIso = new Date().toISOString();
      updateOrder(ord.id, {
        items,
        itemsTotal: Number(ord.itemsTotal || 0) + addedAmount,
        total: afterTotal,
        upsellBy: String(req.admin?.username || '').toLowerCase(),
        upsellAmount: Number(ord.upsellAmount || 0) + addedAmount,
        history: [...(ord.history || []), {
          status: ord.status,
          at: nowIso,
          by: `Upsell by ${req.admin?.name || req.admin?.username}`,
          note: `Added "${addedItemName}" (+৳${addedAmount}) → New Total ৳${afterTotal}`,
        }],
      });

      const store = loadStore();
      const rec = {
        id: `up_${Date.now()}`,
        orderId: ord.id,
        username: String(req.admin?.username || '').toLowerCase(),
        staffName: req.admin?.name || req.admin?.username || '',
        addedItemName,
        addedAmount,
        beforeTotal,
        afterTotal,
        at: nowIso,
      };
      store.upsells.unshift(rec);
      saveStore(store);
      res.json({ ok: true, upsell: rec, newTotal: afterTotal });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Upsell record failed' });
    }
  });

  // 9. Warehouse Packing Accountability (Scan / Mark Packed -> stamps packer name & time on order!)
  app.post('/api/admin/staff-hub/pack-order', adminAuth, (req, res) => {
    try {
      const orderId = String(req.body?.orderId || '').trim();
      const note = String(req.body?.note || '').trim().slice(0, 180);
      if (!orderId) return res.status(400).json({ error: 'Order ID দিন' });
      const ord = (getOrders ? (getOrders() || []) : []).find((o) =>
        String(o.id || '').toUpperCase() === orderId.toUpperCase()
        || String(o.id || '').toUpperCase().endsWith(orderId.toUpperCase())
      );
      if (!ord) return res.status(404).json({ error: `অর্ডার #${orderId} পাওয়া যায়নি` });

      const nowIso = new Date().toISOString();
      const packerUser = String(req.admin?.username || '').toLowerCase();
      const packerName = req.admin?.name || packerUser;
      const nextStatus = ['confirmed', 'approved'].includes(String(ord.status || '').toLowerCase()) ? 'processing' : ord.status;

      updateOrder(ord.id, {
        status: nextStatus,
        packedBy: packerUser,
        packedByName: packerName,
        packedAt: nowIso,
        packNote: note,
        history: [...(ord.history || []), {
          status: nextStatus,
          at: nowIso,
          by: `Packed by ${packerName}`,
          note: `📦 Parcel verified & packed by ${packerName}${note ? ` (${note})` : ''}`,
        }],
      });

      const store = loadStore();
      const logRec = {
        id: `pk_${Date.now()}`,
        orderId: ord.id,
        packedBy: packerUser,
        packedByName: packerName,
        itemsCount: (ord.items || []).reduce((s, i) => s + Number(i.qty || 1), 0),
        itemsSummary: (ord.items || []).map((i) => `${i.name} ×${i.qty || 1}`).join(', '),
        note,
        at: nowIso,
      };
      store.packLogs.unshift(logRec);
      saveStore(store);
      res.json({ ok: true, packLog: logRec });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Packing mark failed' });
    }
  });

  // 10. Tasks CRUD
  app.post('/api/admin/staff-hub/tasks', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const assignedTo = String(req.body?.assignedTo || '').trim().toLowerCase();
      if (!title || !assignedTo) return res.status(400).json({ error: 'টাস্কের নাম ও স্টাফ সিলেক্ট করুন' });
      const store = loadStore();
      const task = {
        id: `tsk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        title,
        description: String(req.body?.description || '').trim(),
        assignedTo,
        assignedBy: req.admin?.name || req.admin?.username || 'Owner',
        priority: ['high', 'medium', 'low'].includes(req.body?.priority) ? req.body.priority : 'medium',
        dueAt: req.body?.dueAt ? new Date(req.body.dueAt).toISOString() : '',
        status: 'open',
        createdAt: new Date().toISOString(),
        completedAt: '',
      };
      store.tasks.unshift(task);
      saveStore(store);
      try {
        addStaffNotification?.({
          type: 'staff_task',
          toUsername: assignedTo,
          fromUsername: req.admin?.username || 'owner',
          fromName: req.admin?.name || 'Owner',
          message: `📋 নতুন টাস্ক (${task.priority.toUpperCase()}): ${task.title}`,
        });
      } catch (_) {}
      res.json({ ok: true, task });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Task create failed' });
    }
  });

  app.patch('/api/admin/staff-hub/tasks/:id', adminAuth, (req, res) => {
    try {
      const store = loadStore();
      const t = (store.tasks || []).find((x) => x.id === req.params.id);
      if (!t) return res.status(404).json({ error: 'Task not found' });
      if (req.body?.status) {
        t.status = String(req.body.status);
        if (t.status === 'done') t.completedAt = new Date().toISOString();
      }
      saveStore(store);
      res.json({ ok: true, task: t });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Task update failed' });
    }
  });

  // 11. Leave Requests & 1-Click Approval
  app.post('/api/admin/staff-hub/leaves', adminAuth, (req, res) => {
    try {
      const startDate = String(req.body?.startDate || '').trim();
      const endDate = String(req.body?.endDate || startDate).trim();
      const reason = String(req.body?.reason || '').trim();
      if (!startDate) return res.status(400).json({ error: 'ছুটির তারিখ দিন' });
      const d1 = new Date(startDate).getTime();
      const d2 = new Date(endDate).getTime();
      const days = (!isNaN(d1) && !isNaN(d2) && d2 >= d1) ? Math.round((d2 - d1) / 86400000) + 1 : 1;

      const store = loadStore();
      const lv = {
        id: `lv_${Date.now()}`,
        username: String(req.admin?.username || '').toLowerCase(),
        staffName: req.admin?.name || req.admin?.username || '',
        startDate,
        endDate,
        days,
        type: String(req.body?.type || 'Casual Leave'),
        reason,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      store.leaves.unshift(lv);
      saveStore(store);
      try {
        addStaffNotification?.({
          type: 'leave_request',
          toUsername: 'owner',
          fromUsername: lv.username,
          fromName: lv.staffName,
          message: `📅 [Leave Request] ${lv.staffName} ${days} দিনের ছুটি চেয়েছেন (${startDate})`,
        });
      } catch (_) {}
      res.json({ ok: true, leave: lv });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Leave request failed' });
    }
  });

  app.patch('/api/admin/staff-hub/leaves/:id', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const store = loadStore();
      const lv = (store.leaves || []).find((x) => x.id === req.params.id);
      if (!lv) return res.status(404).json({ error: 'Leave not found' });
      lv.status = req.body?.status === 'approved' ? 'approved' : 'rejected';
      lv.reviewedBy = req.admin?.name || req.admin?.username || 'Owner';
      lv.reviewedAt = new Date().toISOString();
      saveStore(store);
      try {
        addStaffNotification?.({
          type: 'leave_decision',
          toUsername: lv.username,
          fromUsername: req.admin?.username || 'owner',
          fromName: lv.reviewedBy,
          message: lv.status === 'approved' ? `✅ আপনার ${lv.startDate}-এর ছুটি অনুমোদিত হয়েছে!` : `❌ আপনার ${lv.startDate}-এর ছুটির আবেদন বাতিল করা হয়েছে।`,
        });
      } catch (_) {}
      res.json({ ok: true, leave: lv });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Leave update failed' });
    }
  });

  // 12. Salary Advances / Bonuses / Deductions Ledger
  app.post('/api/admin/staff-hub/advances', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const username = String(req.body?.username || '').trim().toLowerCase();
      const amount = Math.max(0, Number(req.body?.amount || 0));
      const type = ['advance', 'bonus', 'deduction'].includes(req.body?.type) ? req.body.type : 'advance';
      if (!username || amount <= 0) return res.status(400).json({ error: 'স্টাফ ও টাকার পরিমাণ দিন' });
      const users = getUsers ? (getUsers() || []) : [];
      const u = users.find((x) => String(x.username || '').toLowerCase() === username);
      const store = loadStore();
      const entry = {
        id: `adv_${Date.now()}`,
        username,
        staffName: u?.name || username,
        month: String(req.body?.month || monthBD()).slice(0, 7),
        amount,
        type,
        note: String(req.body?.note || '').trim().slice(0, 180),
        date: todayBD(),
        recordedBy: req.admin?.name || req.admin?.username || 'Owner',
        createdAt: new Date().toISOString(),
      };
      store.advances.unshift(entry);
      saveStore(store);
      res.json({ ok: true, entry });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Ledger entry failed' });
    }
  });

  app.delete('/api/admin/staff-hub/advances/:id', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const store = loadStore();
      store.advances = (store.advances || []).filter((x) => x.id !== req.params.id);
      saveStore(store);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Delete failed' });
    }
  });

  // 13. Editable Magic Sales Scripts
  app.post('/api/admin/staff-hub/scripts', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const store = loadStore();
      const list = Array.isArray(req.body?.scripts) ? req.body.scripts : null;
      if (list) {
        store.scripts = list.filter((s) => s && s.title && s.text).slice(0, 40);
      } else {
        const title = String(req.body?.title || '').trim();
        const text = String(req.body?.text || '').trim();
        if (!title || !text) return res.status(400).json({ error: 'স্ক্রিপ্টের শিরোনাম ও লেখা দিন' });
        store.scripts.push({
          id: `scr_${Date.now()}`,
          category: String(req.body?.category || 'custom'),
          title,
          text,
        });
      }
      saveStore(store);
      res.json({ ok: true, scripts: store.scripts });
    } catch (err) {
      res.status(500).json({ error: err?.message || 'Script save failed' });
    }
  });

  // 14. Run Saika AI Staff Quality Audit (+ Optional WhatsApp Boss Digest!)
  app.post('/api/admin/staff-hub/ai-audit', adminAuth, requireRole('owner', 'manager'), async (req, res) => {
    try {
      const range = String(req.body?.range || 'today');
      const sendToOwnerWhatsApp = Boolean(req.body?.sendToOwnerWhatsApp);
      const out = await runSaikaStaffQualityAudit({ range, sendToOwnerWhatsApp });
      res.json(out);
    } catch (err) {
      res.status(500).json({ error: err?.message || 'AI audit failed' });
    }
  });

  // 15. Manual SLA Check Trigger
  app.post('/api/admin/staff-hub/run-sla-now', adminAuth, requireRole('owner', 'manager'), (_req, res) => {
    const out = runSlaAutoReassignmentTick();
    res.json({ ok: true, ...out });
  });

  return {
    isIpAllowedForStaff,
    isStaffOnBreakOrLeave: (username) => {
      const store = loadStore();
      return Boolean(getActiveBreakForUser(store, username) || isUserOnApprovedLeaveToday(store, username));
    },
    runSlaAutoReassignmentTick,
    computeMonthlyPayroll,
    computeLeaderboard,
    runSaikaStaffQualityAudit,
  };
}
