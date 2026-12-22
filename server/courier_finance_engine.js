/**
 * OWNER COURIER FINANCE HUB ENGINE
 * 100% Per-Store Isolated via store.js getExternalDir()
 *
 * Features:
 * 1. Live Steadfast Balance via official /api/v1/get_balance API
 * 2. Auto-Detect Steadfast Balance Drop -> Automatic Withdrawal Log + Owner WhatsApp Alert
 * 3. Calculated Receivable Balance for Pathao / RedX / CarryBee / Steadfast (uses real synced courier fees & collectedAmount)
 * 4. Owner-Only Withdrawal / Payout Ledger
 * 5. Return Parcel Physical Handover Verification ("Received in Office" check + 3-day overdue alert)
 * 6. Partial Delivery & Cash Mismatch Detector + Owner WhatsApp Alert
 * 7. 5-Day Stuck Parcel Detector (catches parcels before 7-day courier claim window expires)
 * 8. Courier Performance Comparison Scorecard (Delivery %, Return %, Avg Delivery Days, Avg Fee)
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  getExternalDir,
  getIntegrations,
  getOrders,
  updateOrder,
  getSettings,
} from './store.js';
import { getProfitSettings, getBdDateStr } from './ads_profit_engine.js';

function getFile(name) {
  const dir = getExternalDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

function readJson(name, fallback) {
  try {
    const f = getFile(name);
    if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')) ?? fallback;
  } catch (_) {}
  return fallback;
}

function writeJson(name, data) {
  try {
    writeFileSync(getFile(name), JSON.stringify(data, null, 2));
    return true;
  } catch (_) {
    return false;
  }
}

function fmtTk(n) {
  const v = Math.round(Number(n) || 0);
  return `${v < 0 ? '-' : ''}৳${Math.abs(v).toLocaleString('en-IN')}`;
}

function getStoreName() {
  const s = getSettings() || {};
  return String(s.storeName || process.env.STORE_BRAND || 'Store').trim();
}

export function getCourierWithdrawals() {
  const list = readJson('courier_withdrawals.json', []);
  return Array.isArray(list) ? list : [];
}

export function recordCourierWithdrawal(entry = {}) {
  const list = getCourierWithdrawals();
  const rec = {
    id: entry.id || `cw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(entry.date || '')) ? String(entry.date) : getBdDateStr(),
    courierName: String(entry.courierName || 'Steadfast').trim(),
    amount: Math.max(0, Math.round(Number(entry.amount) || 0)),
    method: String(entry.method || 'Bank / bKash').trim(),
    reference: String(entry.reference || '').trim(),
    note: String(entry.note || '').trim(),
    autoDetected: Boolean(entry.autoDetected),
    confirmed: entry.confirmed !== undefined ? Boolean(entry.confirmed) : !entry.autoDetected,
    createdAt: new Date().toISOString(),
  };
  list.unshift(rec);
  writeJson('courier_withdrawals.json', list);
  return rec;
}

export function deleteCourierWithdrawal(id) {
  const list = getCourierWithdrawals();
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return false;
  writeJson('courier_withdrawals.json', next);
  return true;
}

function getFinanceState() {
  return readJson('courier_finance_state.json', {
    lastBalances: {},
    mismatchAlerted: {},
    stuckAlertedDate: '',
  });
}

function saveFinanceState(st) {
  writeJson('courier_finance_state.json', st);
}

/* ---------------- LIVE STEADFAST BALANCE API ---------------- */
async function fetchSteadfastLiveBalance(acc) {
  const apiKey = acc.apiKey;
  const secretKey = acc.apiSecret || acc.secretKey;
  if (!apiKey || !secretKey) return { ok: false, error: 'Missing API Key / Secret Key' };
  const urls = [
    'https://portal.packzy.com/api/v1/get_balance',
    'https://portal.steadfast.com.bd/api/v1/get_balance',
  ];
  for (const url of urls) {
    try {
      const r = await fetch(url, {
        headers: { 'Api-Key': apiKey, 'Secret-Key': secretKey, 'Accept': 'application/json' },
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.current_balance !== undefined) {
        return { ok: true, balance: Number(d.current_balance) || 0 };
      }
    } catch (_) {}
  }
  return { ok: false, error: 'Could not fetch Steadfast balance' };
}

function estimateOrderCourierFee(o, pSettings) {
  const c = o.courier || {};
  if (Number(c.actualDeliveryFee || 0) > 0) {
    return Number(c.actualDeliveryFee) + Number(c.actualCodFee || 0);
  }
  const area = String(o.customer?.area || '').toLowerCase();
  const dist = String(o.customer?.district || o.customer?.city || '').toLowerCase();
  const inside = area === 'inside' || (/dhaka|ঢাকা/i.test(dist) && !/savar|gazipur|narayanganj/i.test(dist));
  const base = inside ? pSettings.courierInsideDhaka : pSettings.courierOutsideDhaka;
  const cod = Math.round((Number(o.total) || 0) * (pSettings.codFeePct / 100));
  return base + cod;
}

/* ---------------- MAIN OVERVIEW COMPUTATION ---------------- */
export async function computeCourierFinanceOverview({ fetchLiveBalances = true, sendOwnerAlert = null } = {}) {
  const orders = getOrders() || [];
  const pSettings = getProfitSettings();
  const couriersCfg = getIntegrations()?.couriers || [];
  const withdrawals = getCourierWithdrawals();
  const state = getFinanceState();
  let stateDirty = false;

  // 1. Live API Balances (Steadfast supports official /get_balance)
  const liveBalances = [];
  for (const acc of couriersCfg) {
    const prov = String(acc.provider || '').toLowerCase();
    const label = acc.label || acc.provider || 'Courier';
    if (prov === 'steadfast' && acc.apiKey) {
      let liveBal = state.lastBalances?.[acc.id]?.balance ?? null;
      let lastCheckedAt = state.lastBalances?.[acc.id]?.checkedAt || null;
      let liveError = '';

      if (fetchLiveBalances) {
        const res = await fetchSteadfastLiveBalance(acc);
        if (res.ok) {
          const prevBal = state.lastBalances?.[acc.id]?.balance;
          // Auto-detect Steadfast withdrawal when live balance drops >= ৳500
          if (typeof prevBal === 'number' && prevBal - res.balance >= 500) {
            const drop = Math.round(prevBal - res.balance);
            const recentSame = withdrawals.some(
              (w) => Math.abs(Number(w.amount) - drop) <= 50 && (Date.now() - new Date(w.createdAt).getTime() < 6 * 3600 * 1000)
            );
            if (!recentSame) {
              recordCourierWithdrawal({
                courierName: label,
                amount: drop,
                method: 'Steadfast Auto-Detected Payout',
                note: `Balance dropped from ${fmtTk(prevBal)} → ${fmtTk(res.balance)}`,
                autoDetected: true,
                confirmed: false,
              });
              if (sendOwnerAlert) {
                sendOwnerAlert(
                  `🏦 *Steadfast Withdraw Detected — ${getStoreName()}*\n\n` +
                  `অ্যাকাউন্ট: *${label}*\n` +
                  `ব্যালেন্স কমেছে: ${fmtTk(prevBal)} → *${fmtTk(res.balance)}* (Withdraw: *${fmtTk(drop)}*)\n` +
                  `✅ আপনার ব্যাংক/বিকাশে ${fmtTk(drop)} ঢুকেছে কি না চেক করে নিন!`
                ).catch(() => {});
              }
            }
          }
          liveBal = res.balance;
          lastCheckedAt = new Date().toISOString();
          state.lastBalances = state.lastBalances || {};
          state.lastBalances[acc.id] = { balance: liveBal, checkedAt: lastCheckedAt, label };
          stateDirty = true;
        } else {
          liveError = res.error || 'Sync error';
        }
      }

      liveBalances.push({
        id: acc.id,
        provider: 'steadfast',
        label,
        supportsLiveApi: true,
        liveBalance: liveBal,
        lastCheckedAt,
        error: liveError,
      });
    } else if (['pathao', 'redx', 'carrybee'].includes(prov)) {
      liveBalances.push({
        id: acc.id,
        provider: prov,
        label,
        supportsLiveApi: false,
        liveBalance: null,
        lastCheckedAt: null,
        error: '',
      });
    }
  }

  // 2. Analyze All Courier Orders: Receivables, Performance Comparison, Stuck Parcels, Cash Mismatches, Return Handovers
  const courierStatsMap = new Map();
  const stuckParcels = [];
  const cashMismatches = [];
  const pendingReturnHandovers = [];

  const nowMs = Date.now();
  const DAY_MS = 24 * 3600 * 1000;

  for (const o of orders) {
    const c = o.courier;
    if (!c || !c.consignment) continue;
    const cName = String(c.name || 'Courier').trim();
    const st = String(o.status || '').toLowerCase();

    if (!courierStatsMap.has(cName)) {
      courierStatsMap.set(cName, {
        courierName: cName,
        totalBooked: 0,
        delivered: 0,
        returned: 0,
        inTransit: 0,
        hold: 0,
        lost: 0,
        totalDeliveredCash: 0,
        totalCourierFees: 0,
        pendingReceivable: 0,
        reconciledCash: 0,
        _deliveryDaysSum: 0,
        _deliveryDaysCount: 0,
      });
    }
    const cs = courierStatsMap.get(cName);
    cs.totalBooked += 1;

    const fee = estimateOrderCourierFee(o, pSettings);
    const totalAmt = Number(o.total || 0);
    const collected = c.collectedAmount != null ? Number(c.collectedAmount) : totalAmt;

    if (st === 'delivered') {
      cs.delivered += 1;
      cs.totalDeliveredCash += collected;
      cs.totalCourierFees += fee;
      const net = Math.max(0, collected - fee);
      if (o.payoutReceived) cs.reconciledCash += net;
      else cs.pendingReceivable += net;

      const startT = new Date(o.createdAt || nowMs).getTime();
      const endT = new Date(o.deliveredAt || c.courierUpdatedAt || c.lastSync || nowMs).getTime();
      if (endT > startT) {
        const days = Math.min(20, (endT - startT) / DAY_MS);
        cs._deliveryDaysSum += days;
        cs._deliveryDaysCount += 1;
      }
    } else if (st === 'return' || st === 'returned') {
      cs.returned += 1;
      if (!o.returnReceivedInOffice) {
        const retSince = new Date(c.courierUpdatedAt || c.lastSync || o.createdAt || nowMs).getTime();
        const daysSinceReturn = Math.max(0, Math.floor((nowMs - retSince) / DAY_MS));
        pendingReturnHandovers.push({
          orderId: o.id,
          consignment: c.consignment,
          courierName: cName,
          customerName: o.customer?.name || 'Customer',
          phone: o.customer?.phone || '',
          total: totalAmt,
          liveStatus: c.liveStatus || 'Returned',
          daysSinceReturn,
          overdue: daysSinceReturn >= 3,
        });
      }
    } else if (st === 'shipped') {
      cs.inTransit += 1;
    } else if (st === 'hold') {
      cs.hold += 1;
    } else if (st === 'lost') {
      cs.lost += 1;
    }

    // Cash Mismatch / Partial Delivery Detection
    const isPartial = Boolean(c.isPartialDelivery) || /partial/i.test(String(c.liveStatus || ''));
    const hasShortCash = c.collectedAmount != null && Number(c.collectedAmount) > 0 && Number(c.collectedAmount) < totalAmt - 10;
    if ((isPartial || hasShortCash) && st !== 'cancelled') {
      const diff = totalAmt - collected;
      cashMismatches.push({
        orderId: o.id,
        consignment: c.consignment,
        courierName: cName,
        customerName: o.customer?.name || 'Customer',
        phone: o.customer?.phone || '',
        expectedAmount: totalAmt,
        collectedAmount: collected,
        shortfall: diff,
        liveStatus: c.liveStatus || st,
      });

      if (sendOwnerAlert && !state.mismatchAlerted?.[o.id]) {
        state.mismatchAlerted = state.mismatchAlerted || {};
        state.mismatchAlerted[o.id] = Date.now();
        stateDirty = true;
        sendOwnerAlert(
          `⚠️ *Cash Mismatch / Partial Delivery — ${getStoreName()}*\n\n` +
          `📦 অর্ডার: *#${o.id}* (${cName} · ${c.consignment})\n` +
          `💰 অর্ডার অ্যামাউন্ট: *${fmtTk(totalAmt)}*\n` +
          `💵 কুরিয়ার কালেক্ট করেছে: *${fmtTk(collected)}* (কম: *${fmtTk(diff)}*)\n` +
          `📌 স্ট্যাটাস: ${c.liveStatus || st}\nদ্রুত চেক করে নিন!`
        ).catch(() => {});
      }
    }

    // 5-Day Stuck Parcel Detection (before 7-day claim window expires!)
    if (['shipped', 'hold'].includes(st)) {
      const refTime = new Date(c.courierUpdatedAt || o.createdAt || nowMs).getTime();
      const stuckDays = Math.floor((nowMs - refTime) / DAY_MS);
      if (stuckDays >= 5) {
        stuckParcels.push({
          orderId: o.id,
          consignment: c.consignment,
          courierName: cName,
          customerName: o.customer?.name || 'Customer',
          phone: o.customer?.phone || '',
          total: totalAmt,
          status: st,
          liveStatus: c.liveStatus || st,
          riderNote: c.riderNote || '',
          stuckDays,
          trackUrl: c.url || '',
        });
      }
    }
  }

  // Finalize Comparison Scorecard
  const comparison = Array.from(courierStatsMap.values()).map((cs) => {
    const resolved = cs.delivered + cs.returned + cs.lost;
    const deliveryRate = resolved > 0 ? Math.round((cs.delivered / resolved) * 100) : null;
    const returnRate = resolved > 0 ? Math.round(((cs.returned + cs.lost) / resolved) * 100) : null;
    const avgDeliveryDays = cs._deliveryDaysCount > 0 ? Number((cs._deliveryDaysSum / cs._deliveryDaysCount).toFixed(1)) : null;
    const avgFee = cs.delivered > 0 ? Math.round(cs.totalCourierFees / cs.delivered) : 0;
    const withdrawnTotal = withdrawals
      .filter((w) => String(w.courierName || '').toLowerCase() === cs.courierName.toLowerCase())
      .reduce((s, w) => s + Number(w.amount || 0), 0);

    return {
      courierName: cs.courierName,
      totalBooked: cs.totalBooked,
      delivered: cs.delivered,
      returned: cs.returned,
      inTransit: cs.inTransit,
      hold: cs.hold,
      lost: cs.lost,
      deliveryRate,
      returnRate,
      avgDeliveryDays,
      avgFee,
      totalDeliveredCash: cs.totalDeliveredCash,
      pendingReceivable: cs.pendingReceivable,
      reconciledCash: cs.reconciledCash,
      withdrawnTotal,
    };
  }).sort((a, b) => b.totalBooked - a.totalBooked);

  stuckParcels.sort((a, b) => b.stuckDays - a.stuckDays);
  pendingReturnHandovers.sort((a, b) => b.daysSinceReturn - a.daysSinceReturn);

  // Send max 1 daily stuck parcel alert to Owner if any parcel is stuck >= 5 days
  const todayStr = getBdDateStr();
  if (sendOwnerAlert && stuckParcels.length > 0 && state.stuckAlertedDate !== todayStr) {
    state.stuckAlertedDate = todayStr;
    stateDirty = true;
    const top3 = stuckParcels.slice(0, 4).map((p) => `• #${p.orderId} (${p.courierName}, ${p.stuckDays} দিন, ${fmtTk(p.total)})`).join('\n');
    sendOwnerAlert(
      `🚨 *Stuck Parcel Alert (৫+ দিন আটকে আছে) — ${getStoreName()}*\n\n` +
      `মোট *${stuckParcels.length}টি পার্সেল* ৫+ দিন ধরে ডেলিভারি হয়নি (৭ দিন পেরোলে কুরিয়ার Claim দেয় না!):\n` +
      `${top3}\n\nদ্রুত কুরিয়ার হাবে ফলো-আপ করুন!`
    ).catch(() => {});
  }

  if (stateDirty) saveFinanceState(state);

  const totalSteadfastLiveBalance = liveBalances.reduce((s, b) => s + (Number(b.liveBalance) || 0), 0);
  const totalCalculatedReceivable = comparison.reduce((s, c) => s + (Number(c.pendingReceivable) || 0), 0);
  const totalWithdrawn = withdrawals.reduce((s, w) => s + (Number(w.amount) || 0), 0);

  return {
    ok: true,
    summary: {
      totalSteadfastLiveBalance,
      totalCalculatedReceivable,
      totalWithdrawn,
      stuckParcelCount: stuckParcels.length,
      cashMismatchCount: cashMismatches.length,
      pendingReturnHandoverCount: pendingReturnHandovers.length,
      overdueReturnHandoverCount: pendingReturnHandovers.filter((r) => r.overdue).length,
    },
    liveBalances,
    comparison,
    withdrawals: getCourierWithdrawals(),
    stuckParcels,
    cashMismatches,
    pendingReturnHandovers,
  };
}

/* ---------------- EXPRESS ROUTES ---------------- */
export function registerCourierFinanceRoutes(app, { adminAuth, requireRole, sendOwnerAlert }) {
  // Owner-Only Full Courier Finance Overview
  app.get('/api/admin/courier-finance/overview', adminAuth, requireRole('owner'), async (req, res) => {
    try {
      const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const data = await computeCourierFinanceOverview({ fetchLiveBalances: refresh, sendOwnerAlert });
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to load courier finance overview' });
    }
  });

  // Refresh Live Balances (Steadfast API)
  app.post('/api/admin/courier-finance/refresh-balances', adminAuth, requireRole('owner'), async (req, res) => {
    try {
      const data = await computeCourierFinanceOverview({ fetchLiveBalances: true, sendOwnerAlert });
      res.json(data);
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to refresh balances' });
    }
  });

  // Record Manual Withdrawal / Payout (Owner Only)
  app.post('/api/admin/courier-finance/withdrawals', adminAuth, requireRole('owner'), (req, res) => {
    try {
      const { courierName, amount, method, reference, date, note } = req.body || {};
      if (!Number(amount) || Number(amount) <= 0) return res.status(400).json({ error: 'Valid amount required' });
      const rec = recordCourierWithdrawal({ courierName, amount, method, reference, date, note, autoDetected: false, confirmed: true });
      res.json({ ok: true, withdrawal: rec });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to record withdrawal' });
    }
  });

  app.delete('/api/admin/courier-finance/withdrawals/:id', adminAuth, requireRole('owner'), (req, res) => {
    const ok = deleteCourierWithdrawal(req.params.id);
    res.json({ ok });
  });

  // 1-Click Physical Return Handover Verification (Owner or Warehouse Manager)
  app.post('/api/admin/courier-finance/return-received', adminAuth, requireRole('owner', 'manager'), (req, res) => {
    try {
      const { orderId, received = true } = req.body || {};
      if (!orderId) return res.status(400).json({ error: 'orderId required' });
      const updated = updateOrder(orderId, {
        returnReceivedInOffice: Boolean(received),
        returnReceivedAt: received ? new Date().toISOString() : null,
        returnReceivedBy: req.adminUser?.username || 'admin',
      });
      if (!updated) return res.status(404).json({ error: 'Order not found' });
      res.json({ ok: true, order: updated });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to update return handover' });
    }
  });
}
