/**
 * REAL PROFIT & LOSS + DAILY AD SPEND LEDGER ENGINE
 * 100% Per-Store Isolated via store.js getExternalDir()
 *
 * Calculates true Bangladeshi COD e-commerce P&L:
 * - Delivered Cash Revenue
 * - Product Buying Cost (COGS) including combo / variant multipliers
 * - Daily Ad Spend (USD * Dollar Rate * (1 + VAT/CardFee%)) strictly matched to selected date range
 * - Real Courier Fee + 1% COD (deducted even on Free Delivery orders!)
 * - Return (RTO) Courier Penalty + Packaging Waste
 * - Lost Parcel COGS + Shipping Loss
 * - Packaging Cost per shipped parcel
 * - Confirmed Cash Profit vs Expected Profit (with In-Transit orders x Store Delivery Rate)
 * - Final Net Profit after Prorated Staff Salaries & Fixed Monthly Overhead
 * - Courier Pending Cash (Delivered orders not yet paid out)
 * - Product-Wise P&L (Website + WhatsApp + Messenger + Phone combined)
 * - Campaign-Wise ROI + Break-Even CPA + Break-Even ROAS + Scale/Watch/Kill Verdict
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  getExternalDir,
  getOrders,
  getCatalog,
  saveCatalog,
  getSettings,
  getUsers,
  getCampaignSpends,
  saveCampaignSpend,
  getAdsSyncConfig,
  saveAdsSyncConfig,
} from './store.js';

const BD_OFFSET_MS = 6 * 60 * 60 * 1000;

export function getBdDateStr(dateLike = new Date()) {
  const d = dateLike instanceof Date ? dateLike : new Date(dateLike);
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + BD_OFFSET_MS).toISOString().slice(0, 10);
  return new Date(d.getTime() + BD_OFFSET_MS).toISOString().slice(0, 10);
}

function getFile(name) {
  const dir = getExternalDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

function readJsonSafe(file, fallback) {
  try {
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      return parsed ?? fallback;
    }
  } catch (_) {}
  return fallback;
}

function writeJsonSafe(file, data) {
  try {
    writeFileSync(file, JSON.stringify(data, null, 2));
    return true;
  } catch (_) {
    return false;
  }
}

/* ---------------- PROFIT & COST SETTINGS ---------------- */
const DEFAULT_PROFIT_SETTINGS = {
  packagingCostPerOrder: 30,
  courierInsideDhaka: 80,
  courierOutsideDhaka: 130,
  codFeePct: 1,
  returnFeeInsideDhaka: 80,
  returnFeeOutsideDhaka: 130,
  adVatOrCardFeePct: 0,
  monthlyFixedOverhead: 0,
  includeStaffSalaries: true,
  burnAlertThresholdBdt: 1500,
  burnAlertCpaMultiplier: 1.35,
  allowHrCostEntry: false,
  nightlyDigestEnabled: true,
  nightlyDigestHour: 23,
  nightlyDigestMinute: 30,
  weeklyDollarCheckEnabled: true,
  missingCostPromptEnabled: true,
};

export function getProfitSettings() {
  const saved = readJsonSafe(getFile('profit_settings.json'), {});
  return { ...DEFAULT_PROFIT_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) };
}

export function saveProfitSettings(patch = {}) {
  const cur = getProfitSettings();
  const num = (v, fb, min = 0) => {
    if (v === undefined || v === null || v === '') return fb;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, n) : fb;
  };
  const next = {
    ...cur,
    packagingCostPerOrder: num(patch.packagingCostPerOrder, cur.packagingCostPerOrder, 0),
    courierInsideDhaka: num(patch.courierInsideDhaka, cur.courierInsideDhaka, 0),
    courierOutsideDhaka: num(patch.courierOutsideDhaka, cur.courierOutsideDhaka, 0),
    codFeePct: num(patch.codFeePct, cur.codFeePct, 0),
    returnFeeInsideDhaka: num(patch.returnFeeInsideDhaka, cur.returnFeeInsideDhaka, 0),
    returnFeeOutsideDhaka: num(patch.returnFeeOutsideDhaka, cur.returnFeeOutsideDhaka, 0),
    adVatOrCardFeePct: num(patch.adVatOrCardFeePct, cur.adVatOrCardFeePct, 0),
    monthlyFixedOverhead: num(patch.monthlyFixedOverhead, cur.monthlyFixedOverhead, 0),
    includeStaffSalaries: patch.includeStaffSalaries !== undefined ? Boolean(patch.includeStaffSalaries) : cur.includeStaffSalaries,
    burnAlertThresholdBdt: num(patch.burnAlertThresholdBdt, cur.burnAlertThresholdBdt, 100),
    burnAlertCpaMultiplier: num(patch.burnAlertCpaMultiplier, cur.burnAlertCpaMultiplier, 1.05),
    allowHrCostEntry: patch.allowHrCostEntry !== undefined ? Boolean(patch.allowHrCostEntry) : cur.allowHrCostEntry,
    nightlyDigestEnabled: patch.nightlyDigestEnabled !== undefined ? Boolean(patch.nightlyDigestEnabled) : cur.nightlyDigestEnabled,
    nightlyDigestHour: Math.min(23, Math.max(0, Math.floor(num(patch.nightlyDigestHour, cur.nightlyDigestHour, 0)))),
    nightlyDigestMinute: Math.min(59, Math.max(0, Math.floor(num(patch.nightlyDigestMinute, cur.nightlyDigestMinute, 0)))),
    weeklyDollarCheckEnabled: patch.weeklyDollarCheckEnabled !== undefined ? Boolean(patch.weeklyDollarCheckEnabled) : cur.weeklyDollarCheckEnabled,
    missingCostPromptEnabled: patch.missingCostPromptEnabled !== undefined ? Boolean(patch.missingCostPromptEnabled) : cur.missingCostPromptEnabled,
    updatedAt: new Date().toISOString(),
  };
  writeJsonSafe(getFile('profit_settings.json'), next);
  return next;
}

/* ---------------- PRODUCT BUYING COSTS (COGS) ---------------- */
export function getProductCostsMap() {
  const saved = readJsonSafe(getFile('product_costs.json'), {});
  return saved && typeof saved === 'object' ? saved : {};
}

export function saveProductBuyingCost({ productId, productName, buyingCost, variantCosts, updatedBy = 'admin' }) {
  const costs = getProductCostsMap();
  const cat = getCatalog();
  const products = Array.isArray(cat?.products) ? cat.products : [];

  let prod = null;
  if (productId) {
    prod = products.find((p) => String(p.id) === String(productId) || String(p.slug || '') === String(productId));
  }
  if (!prod && productName) {
    const q = String(productName).trim().toLowerCase();
    prod = products.find((p) =>
      String(p.name || '').toLowerCase() === q ||
      String(p.name || '').toLowerCase().includes(q) ||
      q.includes(String(p.name || '').toLowerCase())
    );
  }

  const key = prod ? String(prod.id) : String(productId || productName || '').trim();
  if (!key) return null;

  const costNum = Math.max(0, Number(buyingCost) || 0);
  const prev = costs[key] || {};
  costs[key] = {
    productId: key,
    productName: prod?.name || productName || prev.productName || key,
    buyingCost: costNum,
    variantCosts: variantCosts && typeof variantCosts === 'object' ? variantCosts : (prev.variantCosts || {}),
    updatedBy,
    updatedAt: new Date().toISOString(),
  };
  writeJsonSafe(getFile('product_costs.json'), costs);

  // Also sync directly onto catalog.json product.costPrice so other modules see it
  if (prod) {
    prod.costPrice = costNum;
    prod.buyingCost = costNum;
    try { saveCatalog(cat); } catch (_) {}
  }

  return costs[key];
}

/* ---------------- DAILY AD SPEND LEDGER ---------------- */
export function getDailyAdSpends() {
  const arr = readJsonSafe(getFile('ad_spend_daily.json'), []);
  return Array.isArray(arr) ? arr : [];
}

export function upsertDailyAdSpend(entry = {}) {
  const list = getDailyAdSpends();
  const adsCfg = getAdsSyncConfig();
  const pSettings = getProfitSettings();

  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(entry.date || '')) ? String(entry.date) : getBdDateStr();
  const platform = ['meta', 'tiktok', 'google', 'manual'].includes(String(entry.platform || '').toLowerCase())
    ? String(entry.platform).toLowerCase()
    : 'manual';
  const campaign = String(entry.campaign || '').trim() || '(General Store Ads)';
  const productId = String(entry.productId || '').trim();
  const productName = String(entry.productName || '').trim();

  const usdRate = Number(entry.usdRate) > 0 ? Number(entry.usdRate) : (Number(adsCfg.usdToBdtRate) || 122);
  const vatPct = entry.vatPct !== undefined && entry.vatPct !== '' ? Math.max(0, Number(entry.vatPct) || 0) : (Number(pSettings.adVatOrCardFeePct) || 0);

  let spendUsd = Math.max(0, Number(entry.spendUsd) || 0);
  let spendBdt = Math.max(0, Number(entry.spendBdt) || 0);

  if (spendUsd > 0 && !(entry.spendBdt > 0 && entry.manualBdtOverride)) {
    spendBdt = Math.round(spendUsd * usdRate * (1 + vatPct / 100));
  } else if (spendBdt > 0 && spendUsd === 0) {
    spendUsd = Number((spendBdt / Math.max(1, usdRate * (1 + vatPct / 100))).toFixed(2));
  }

  const id = entry.id || `ads_${date}_${platform}_${Math.random().toString(36).slice(2, 8)}`;
  const record = {
    id,
    date,
    platform,
    campaign,
    productId,
    productName,
    spendUsd,
    usdRate,
    vatPct,
    spendBdt,
    impressions: Math.max(0, Number(entry.impressions) || 0),
    clicks: Math.max(0, Number(entry.clicks) || 0),
    note: String(entry.note || '').trim(),
    source: String(entry.source || 'manual'),
    updatedAt: new Date().toISOString(),
  };

  let idx = -1;
  if (entry.id) {
    idx = list.findIndex((x) => x.id === entry.id);
  } else if (entry.dedupeByDateCampaign) {
    idx = list.findIndex((x) => x.date === date && x.platform === platform && x.campaign === campaign);
    if (idx >= 0) record.id = list[idx].id;
  }

  if (idx >= 0) list[idx] = { ...list[idx], ...record };
  else list.unshift(record);

  list.sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  writeJsonSafe(getFile('ad_spend_daily.json'), list);
  return record;
}

export function deleteDailyAdSpend(id) {
  const list = getDailyAdSpends();
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return false;
  writeJsonSafe(getFile('ad_spend_daily.json'), next);
  return true;
}

/* ---------------- DATE RANGE RESOLVER ---------------- */
export function resolveDateBounds({ range = '7d', from = '', to = '' } = {}) {
  const today = getBdDateStr();
  const shiftDays = (baseStr, delta) => {
    const d = new Date(`${baseStr}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  };

  if (/^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    const start = from <= to ? from : to;
    const end = from <= to ? to : from;
    const days = Math.max(1, Math.round((new Date(`${end}T00:00:00Z`) - new Date(`${start}T00:00:00Z`)) / 86400000) + 1);
    return { mode: 'custom', start, end, days };
  }

  const r = String(range || '7d').toLowerCase();
  if (r === 'today') return { mode: 'today', start: today, end: today, days: 1 };
  if (r === 'yesterday') {
    const y = shiftDays(today, -1);
    return { mode: 'yesterday', start: y, end: y, days: 1 };
  }
  if (r === 'this_month' || r === 'month') {
    const start = today.slice(0, 8) + '01';
    const days = Math.max(1, Number(today.slice(8, 10)) || 1);
    return { mode: 'this_month', start, end: today, days };
  }
  if (r === '30d') return { mode: '30d', start: shiftDays(today, -29), end: today, days: 30 };
  if (r === 'all') return { mode: 'all', start: '', end: '', days: 30 };
  return { mode: '7d', start: shiftDays(today, -6), end: today, days: 7 };
}

function isDateInBounds(bdDate, bounds) {
  if (!bounds || bounds.mode === 'all' || !bounds.start) return true;
  if (!bdDate) return false;
  return bdDate >= bounds.start && bdDate <= bounds.end;
}

/* ---------------- ORDER & ITEM COST HELPERS ---------------- */
function isInsideDhakaOrder(o) {
  const area = String(o.customer?.area || '').toLowerCase();
  const dist = String(o.customer?.district || o.customer?.city || '').toLowerCase();
  const addr = String(o.customer?.address || '').toLowerCase();
  if (area === 'inside' || area === 'inside_dhaka' || area === 'dhaka') return true;
  if (area === 'outside' || area === 'outside_dhaka') return false;
  if (/dhaka|ঢাকা/i.test(dist) && !/savar|gazipur|narayanganj|keraniganj|dhamrai|dohar|nawabganj/i.test(dist)) return true;
  if (Number(o.delivery) > 0 && Number(o.delivery) <= 85) return true;
  if (/^dhaka\b/i.test(addr)) return true;
  return false;
}

function detectComboMultiplier(variantStr = '', nameStr = '') {
  const txt = `${variantStr} ${nameStr}`.toLowerCase();
  const m = txt.match(/\b([2-9])\s*(pc|pcs|piece|pieces|পিস|box|boxes|bottle|bottles|pack|packs|jar|jars)\b/i);
  if (m) return Math.min(10, Math.max(1, Number(m[1]) || 1));
  if (/২\s*পিস|দুই\s*পিস|combo\s*2|2x\b/i.test(txt)) return 2;
  if (/৩\s*পিস|তিন\s*পিস|combo\s*3|3x\b/i.test(txt)) return 3;
  return 1;
}

function buildProductLookup(catalogProducts, costMap) {
  const byId = new Map();
  const byName = new Map();
  for (const p of catalogProducts) {
    const id = String(p.id || '');
    const saved = costMap[id] || {};
    const unitCost = Number(saved.buyingCost ?? p.costPrice ?? p.buyingCost ?? p.purchasePrice ?? 0) || 0;
    const entry = {
      id,
      name: String(p.name || id),
      price: Number(p.price || 0),
      buyingCost: unitCost,
      variantCosts: saved.variantCosts || {},
      image: p.image || (Array.isArray(p.images) ? p.images[0] : '') || '',
      stock: Number(p.stock ?? 0),
    };
    if (id) byId.set(id, entry);
    if (p.slug) byId.set(String(p.slug), entry);
    if (entry.name) byName.set(entry.name.toLowerCase().trim(), entry);
  }
  // Include any custom cost entries not in catalog
  for (const [k, v] of Object.entries(costMap)) {
    if (!byId.has(k)) {
      const entry = {
        id: k,
        name: v.productName || k,
        price: 0,
        buyingCost: Number(v.buyingCost || 0),
        variantCosts: v.variantCosts || {},
        image: '',
        stock: 0,
      };
      byId.set(k, entry);
      if (entry.name) byName.set(entry.name.toLowerCase().trim(), entry);
    }
  }
  return { byId, byName };
}

function resolveItemUnitCost(item, lookup) {
  const pid = String(item.productId || item.id || '').trim();
  const pname = String(item.name || item.title || '').trim();
  const pLower = pname.toLowerCase();

  let prod = (pid && lookup.byId.get(pid)) || (pLower && lookup.byName.get(pLower)) || null;
  if (!prod && pLower) {
    for (const [k, v] of lookup.byName.entries()) {
      if (k && (pLower.includes(k) || k.includes(pLower))) {
        prod = v;
        break;
      }
    }
  }

  const qty = Math.max(1, Number(item.qty || item.quantity || 1));
  const variant = String(item.variant || item.size || item.color || '').trim();
  let unitCost = Number(item.costPrice || item.buyingCost || prod?.buyingCost || 0) || 0;
  let multiplier = 1;

  if (prod?.variantCosts && variant && prod.variantCosts[variant] > 0) {
    unitCost = Number(prod.variantCosts[variant]);
  } else if (unitCost > 0) {
    multiplier = detectComboMultiplier(variant, pname);
  }

  return {
    productId: prod?.id || pid || pname || 'unknown',
    productName: prod?.name || pname || 'Unknown Product',
    unitCost,
    lineCost: Math.round(unitCost * multiplier * qty),
    qty,
    multiplier,
    missingCost: unitCost <= 0,
    image: prod?.image || item.image || '',
  };
}

function computeStaffMonthlySalaryTotal() {
  try {
    const users = getUsers() || [];
    let total = 0;
    for (const u of users) {
      if (u && u.active !== false && u.role !== 'owner') {
        const sal = Number(u.baseSalary || u.salary || 0);
        if (sal > 0) total += sal;
      }
    }
    return total;
  } catch (_) {
    return 0;
  }
}

/* ---------------- MASTER REAL P&L COMPUTATION ---------------- */
export function computeRealProfitReport({ range = '7d', from = '', to = '' } = {}) {
  const bounds = resolveDateBounds({ range, from, to });
  const pSettings = getProfitSettings();
  const adsCfg = getAdsSyncConfig();
  const allOrders = getOrders() || [];
  const cat = getCatalog();
  const catalogProducts = Array.isArray(cat?.products) ? cat.products : [];
  const costMap = getProductCostsMap();
  const lookup = buildProductLookup(catalogProducts, costMap);
  const dailySpends = getDailyAdSpends();
  const legacySpends = getCampaignSpends();

  // 1. Historical Store Delivery Success Rate (for Expected Profit on Shipped/Confirmed)
  let histDelivered = 0;
  let histResolved = 0;
  for (const o of allOrders) {
    const st = String(o.status || '').toLowerCase();
    if (st === 'delivered') { histDelivered++; histResolved++; }
    else if (st === 'return' || st === 'returned' || st === 'lost') { histResolved++; }
  }
  const storeDeliveryRate = histResolved >= 5 ? Number((histDelivered / histResolved).toFixed(3)) : 0.85;

  // 2. Aggregate Daily Ad Spends strictly within date bounds
  const rangeSpends = dailySpends.filter((s) => isDateInBounds(s.date, bounds));
  const spendByCampaign = new Map();
  const spendByProduct = new Map();
  const spendByPlatform = { meta: 0, tiktok: 0, google: 0, manual: 0 };
  let totalDailyAdSpendBdt = 0;
  let totalDailyAdSpendUsd = 0;

  for (const s of rangeSpends) {
    const bdt = Number(s.spendBdt || 0);
    const usd = Number(s.spendUsd || 0);
    totalDailyAdSpendBdt += bdt;
    totalDailyAdSpendUsd += usd;
    const plat = spendByPlatform[s.platform] !== undefined ? s.platform : 'manual';
    spendByPlatform[plat] += bdt;

    if (s.campaign) {
      const prev = spendByCampaign.get(s.campaign) || { bdt: 0, usd: 0, impressions: 0, clicks: 0, productId: '' };
      prev.bdt += bdt;
      prev.usd += usd;
      prev.impressions += Number(s.impressions || 0);
      prev.clicks += Number(s.clicks || 0);
      if (s.productId && !prev.productId) prev.productId = s.productId;
      spendByCampaign.set(s.campaign, prev);
    }
    if (s.productId) {
      spendByProduct.set(s.productId, (spendByProduct.get(s.productId) || 0) + bdt);
    }
  }

  // 3. Process Orders in Range
  const campaignMap = new Map();
  const productMap = new Map();
  const missingCostMap = new Map();

  let totalOrders = 0;
  let pendingOrders = 0;
  let confirmedOrders = 0;
  let shippedOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let returnedOrders = 0;
  let lostOrders = 0;

  let grossSales = 0;
  let deliveredSales = 0;
  let deliveredCogs = 0;
  let deliveredCourierFees = 0;
  let deliveredPackaging = 0;
  let freeDeliveryHiddenCost = 0;
  let returnLossTotal = 0;
  let lostParcelLossTotal = 0;
  let courierPendingCash = 0;
  let courierReconciledCash = 0;
  let expectedTransitProfit = 0;

  const ensureCampaignRow = (key, o) => {
    if (!campaignMap.has(key)) {
      campaignMap.set(key, {
        campaign: key,
        isDirect: key === '(Direct / No Campaign)',
        channel: o?.attribution?.channel || o?.source || 'direct',
        source: o?.attribution?.source || '',
        totalOrders: 0,
        pending: 0,
        confirmed: 0,
        shipped: 0,
        delivered: 0,
        cancelled: 0,
        returned: 0,
        lost: 0,
        grossSales: 0,
        deliveredSales: 0,
        deliveredCogs: 0,
        courierAndReturnLoss: 0,
        packagingCost: 0,
        expectedTransitProfit: 0,
        avgOrderProfitBeforeAd: 0,
        _profitBeforeAdSum: 0,
        _profitBeforeAdCount: 0,
      });
    }
    return campaignMap.get(key);
  };

  const ensureProductRow = (pid, pname, unitCost, image) => {
    if (!productMap.has(pid)) {
      productMap.set(pid, {
        productId: pid,
        productName: pname,
        image: image || '',
        buyingCost: unitCost,
        missingCost: unitCost <= 0,
        unitsOrdered: 0,
        unitsDelivered: 0,
        orders: 0,
        delivered: 0,
        inTransit: 0,
        returned: 0,
        cancelled: 0,
        lost: 0,
        grossSales: 0,
        deliveredSales: 0,
        deliveredCogs: 0,
        courierAndReturnLoss: 0,
        packagingCost: 0,
        expectedTransitProfit: 0,
        adSpend: 0,
      });
    }
    return productMap.get(pid);
  };

  for (const o of allOrders) {
    const st = String(o.status || '').toLowerCase();
    if (st === 'incomplete') continue;
    const bdDate = getBdDateStr(o.createdAt || new Date());
    if (!isDateInBounds(bdDate, bounds)) continue;

    const totalAmt = Number(o.total || 0);
    const effectiveRevenue = o.courier?.collectedAmount != null && Number(o.courier.collectedAmount) > 0
      ? Number(o.courier.collectedAmount)
      : totalAmt;
    const inside = isInsideDhakaOrder(o);
    const hasRealCourierFee = Number(o.courier?.actualDeliveryFee || 0) > 0;
    const actualCourierFee = hasRealCourierFee
      ? Number(o.courier.actualDeliveryFee)
      : (inside ? pSettings.courierInsideDhaka : pSettings.courierOutsideDhaka);
    const codFee = hasRealCourierFee
      ? Number(o.courier.actualCodFee || 0)
      : Math.round(effectiveRevenue * (pSettings.codFeePct / 100));
    const fullDeliveredCourierCost = actualCourierFee + codFee;
    const returnPenalty = (inside ? pSettings.returnFeeInsideDhaka : pSettings.returnFeeOutsideDhaka) + pSettings.packagingCostPerOrder;
    const isFreeDelivery = Number(o.delivery || 0) === 0;

    // Resolve order items & COGS
    const rawItems = Array.isArray(o.items) && o.items.length > 0
      ? o.items
      : [{ productId: o.productId || '', name: o.productName || 'Order Item', qty: 1, price: totalAmt }];
    const resolvedItems = rawItems.map((it) => resolveItemUnitCost(it, lookup));
    const orderCogs = resolvedItems.reduce((s, x) => s + x.lineCost, 0);

    for (const ri of resolvedItems) {
      if (ri.missingCost && st !== 'cancelled') {
        const mc = missingCostMap.get(ri.productId) || { productId: ri.productId, productName: ri.productName, orders: 0 };
        mc.orders += 1;
        missingCostMap.set(ri.productId, mc);
      }
    }

    const campRaw = String(o.attribution?.campaign || '').trim();
    const campKey = campRaw || '(Direct / No Campaign)';
    const cRow = ensureCampaignRow(campKey, o);

    totalOrders += 1;
    grossSales += totalAmt;
    cRow.totalOrders += 1;
    cRow.grossSales += totalAmt;

    // Order profit before ad spend (for break-even CPA estimation)
    const unitOrderMargin = totalAmt - orderCogs - fullDeliveredCourierCost - pSettings.packagingCostPerOrder;
    if (st !== 'cancelled') {
      cRow._profitBeforeAdSum += unitOrderMargin;
      cRow._profitBeforeAdCount += 1;
    }

    if (st === 'pending' || st === 'approved' || st === 'hold' || st === 'awaiting_advance') {
      pendingOrders += 1;
      cRow.pending += 1;
    } else if (st === 'confirmed') {
      confirmedOrders += 1;
      cRow.confirmed += 1;
      const exp = Math.round((unitOrderMargin * storeDeliveryRate) - (returnPenalty * (1 - storeDeliveryRate)));
      expectedTransitProfit += exp;
      cRow.expectedTransitProfit += exp;
    } else if (st === 'shipped') {
      shippedOrders += 1;
      cRow.shipped += 1;
      const exp = Math.round((unitOrderMargin * storeDeliveryRate) - (returnPenalty * (1 - storeDeliveryRate)));
      expectedTransitProfit += exp;
      cRow.expectedTransitProfit += exp;
    } else if (st === 'delivered') {
      deliveredOrders += 1;
      deliveredSales += effectiveRevenue;
      deliveredCogs += orderCogs;
      deliveredCourierFees += fullDeliveredCourierCost;
      deliveredPackaging += pSettings.packagingCostPerOrder;
      if (isFreeDelivery) freeDeliveryHiddenCost += actualCourierFee;

      const netCash = Math.max(0, effectiveRevenue - fullDeliveredCourierCost);
      if (o.payoutReceived) courierReconciledCash += netCash;
      else courierPendingCash += netCash;

      cRow.delivered += 1;
      cRow.deliveredSales += effectiveRevenue;
      cRow.deliveredCogs += orderCogs;
      cRow.courierAndReturnLoss += fullDeliveredCourierCost;
      cRow.packagingCost += pSettings.packagingCostPerOrder;
    } else if (st === 'cancelled') {
      cancelledOrders += 1;
      cRow.cancelled += 1;
    } else if (st === 'return' || st === 'returned') {
      returnedOrders += 1;
      returnLossTotal += returnPenalty;
      cRow.returned += 1;
      cRow.courierAndReturnLoss += returnPenalty;
    } else if (st === 'lost') {
      lostOrders += 1;
      const lostLoss = orderCogs + actualCourierFee + pSettings.packagingCostPerOrder;
      lostParcelLossTotal += lostLoss;
      cRow.lost += 1;
      cRow.courierAndReturnLoss += lostLoss;
    }

    // Distribute order metrics to Product-Wise P&L
    const itemCount = resolvedItems.length || 1;
    for (const ri of resolvedItems) {
      const pRow = ensureProductRow(ri.productId, ri.productName, ri.unitCost, ri.image);
      const share = 1 / itemCount;
      pRow.orders += 1;
      pRow.unitsOrdered += ri.qty * ri.multiplier;
      pRow.grossSales += Math.round(totalAmt * share);

      if (st === 'delivered') {
        pRow.delivered += 1;
        pRow.unitsDelivered += ri.qty * ri.multiplier;
        pRow.deliveredSales += Math.round(totalAmt * share);
        pRow.deliveredCogs += ri.lineCost;
        pRow.courierAndReturnLoss += Math.round(fullDeliveredCourierCost * share);
        pRow.packagingCost += Math.round(pSettings.packagingCostPerOrder * share);
      } else if (st === 'confirmed' || st === 'shipped') {
        pRow.inTransit += 1;
        const shareMargin = (totalAmt * share) - ri.lineCost - (fullDeliveredCourierCost * share) - (pSettings.packagingCostPerOrder * share);
        const shareRetPen = returnPenalty * share;
        pRow.expectedTransitProfit += Math.round((shareMargin * storeDeliveryRate) - (shareRetPen * (1 - storeDeliveryRate)));
      } else if (st === 'return' || st === 'returned') {
        pRow.returned += 1;
        pRow.courierAndReturnLoss += Math.round(returnPenalty * share);
      } else if (st === 'cancelled') {
        pRow.cancelled += 1;
      } else if (st === 'lost') {
        pRow.lost += 1;
        pRow.courierAndReturnLoss += Math.round((ri.lineCost + (actualCourierFee + pSettings.packagingCostPerOrder) * share));
      }
    }
  }

  // Ensure campaigns with daily ad spend in range appear even if they have 0 orders (critical for Burn Alerts!)
  for (const [campKey, sp] of spendByCampaign.entries()) {
    if (!campaignMap.has(campKey)) {
      ensureCampaignRow(campKey, { attribution: { channel: 'paid' } });
    }
  }

  // 4. Finalize Campaigns Array
  const campaigns = [];
  let totalCampaignSpendFallback = 0;

  for (const row of campaignMap.values()) {
    const cfg = legacySpends[row.campaign] || { adSpend: 0, isPriority: false, notes: '' };
    const dailySp = spendByCampaign.get(row.campaign);
    let adSpend = 0;
    let spendUsd = 0;
    let impressions = Number(cfg.impressions || 0);
    let clicks = Number(cfg.clicks || 0);

    if (dailySp) {
      adSpend = Math.round(dailySp.bdt);
      spendUsd = Number(dailySp.usd.toFixed(2));
      if (dailySp.impressions > 0) impressions = dailySp.impressions;
      if (dailySp.clicks > 0) clicks = dailySp.clicks;
    } else if (totalDailyAdSpendBdt === 0 && Number(cfg.adSpend || 0) > 0) {
      // Backward-compatible fallback only when daily ledger hasn't been used yet
      adSpend = Math.round(Number(cfg.adSpend || 0));
      spendUsd = Number(cfg.spendUsd || 0);
      totalCampaignSpendFallback += adSpend;
    }

    const activeConfirmed = row.confirmed + row.shipped + row.delivered;
    const confirmRate = row.totalOrders > 0 ? Math.round((activeConfirmed / row.totalOrders) * 100) : 0;
    const resolvedTotal = row.delivered + row.returned + row.lost;
    const deliveryRate = resolvedTotal > 0 ? Math.round((row.delivered / resolvedTotal) * 100) : null;
    const failedTotal = row.cancelled + row.returned + row.lost;
    const cancelReturnRate = row.totalOrders > 0 ? Math.round((failedTotal / row.totalOrders) * 100) : 0;

    const costPerOrder = adSpend > 0 && row.totalOrders > 0 ? Math.round(adSpend / row.totalOrders) : 0;
    const costPerDelivered = adSpend > 0 && row.delivered > 0 ? Math.round(adSpend / row.delivered) : 0;

    // REAL Net Profit for campaign
    const realizedProfit = row.deliveredSales - row.deliveredCogs - row.courierAndReturnLoss - row.packagingCost - adSpend;
    const expectedProfit = realizedProfit + row.expectedTransitProfit;
    const roas = adSpend > 0 ? Number((row.deliveredSales / adSpend).toFixed(2)) : null;

    const avgMargin = row._profitBeforeAdCount > 0 ? Math.round(row._profitBeforeAdSum / row._profitBeforeAdCount) : 0;
    const breakEvenCpa = Math.max(0, Math.round(avgMargin * storeDeliveryRate));
    const avgOrderVal = row.totalOrders > 0 ? Math.round(row.grossSales / row.totalOrders) : 0;
    const breakEvenRoas = breakEvenCpa > 0 && avgOrderVal > 0 ? Number((avgOrderVal / breakEvenCpa).toFixed(2)) : null;

    let verdict = 'watch';
    if (adSpend > 0 && row.totalOrders === 0 && adSpend >= pSettings.burnAlertThresholdBdt) verdict = 'kill';
    else if (expectedProfit > 0 && (breakEvenCpa === 0 || costPerOrder <= breakEvenCpa * 0.85)) verdict = 'scale';
    else if (expectedProfit < 0 || (breakEvenCpa > 0 && costPerOrder > breakEvenCpa * pSettings.burnAlertCpaMultiplier)) verdict = 'kill';

    const isHighLossAlert =
      !row.isDirect && (
        (adSpend >= pSettings.burnAlertThresholdBdt && row.totalOrders === 0) ||
        (row.totalOrders >= 3 && cancelReturnRate >= 40) ||
        (adSpend >= pSettings.burnAlertThresholdBdt && breakEvenCpa > 0 && costPerOrder > breakEvenCpa * pSettings.burnAlertCpaMultiplier)
      );

    campaigns.push({
      ...row,
      confirmRate,
      deliveryRate,
      cancelReturnRate,
      adSpend,
      spendUsd,
      costPerOrder,
      costPerDelivered,
      breakEvenCpa,
      breakEvenRoas,
      netProfit: realizedProfit, // backward-compatible field now uses REAL profit!
      realizedProfit,
      expectedProfit,
      roas,
      verdict,
      isPriority: !!cfg.isPriority,
      notes: cfg.notes || '',
      impressions,
      clicks,
      ctr: impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : Number(cfg.ctr || 0),
      metaCampaignName: cfg.metaCampaignName || '',
      adStatus: cfg.adStatus || '',
      syncedAt: cfg.syncedAt || null,
      isHighLossAlert,
    });
  }
  campaigns.sort((a, b) => (b.adSpend - a.adSpend) || (b.totalOrders - a.totalOrders));

  // 5. Finalize Product-Wise P&L Array
  const products = [];
  for (const pRow of productMap.values()) {
    const linkedSpend = Math.round(spendByProduct.get(pRow.productId) || 0);
    pRow.adSpend = linkedSpend;
    const realizedProfit = pRow.deliveredSales - pRow.deliveredCogs - pRow.courierAndReturnLoss - pRow.packagingCost - linkedSpend;
    const expectedProfit = realizedProfit + pRow.expectedTransitProfit;
    const avgSellingPrice = pRow.orders > 0 ? Math.round(pRow.grossSales / pRow.orders) : 0;
    const estCourier = Math.round((pSettings.courierInsideDhaka + pSettings.courierOutsideDhaka) / 2) + Math.round(avgSellingPrice * pSettings.codFeePct / 100);
    const breakEvenCpa = pRow.buyingCost > 0
      ? Math.max(0, Math.round((avgSellingPrice - pRow.buyingCost - estCourier - pSettings.packagingCostPerOrder) * storeDeliveryRate))
      : 0;
    const actualCpa = linkedSpend > 0 && pRow.orders > 0 ? Math.round(linkedSpend / pRow.orders) : 0;

    let verdict = 'watch';
    if (pRow.missingCost) verdict = 'missing_cost';
    else if (expectedProfit > 0) verdict = 'scale';
    else if (expectedProfit < 0) verdict = 'kill';

    products.push({
      ...pRow,
      realizedProfit,
      expectedProfit,
      breakEvenCpa,
      actualCpa,
      verdict,
    });
  }
  products.sort((a, b) => b.orders - a.orders);

  // 6. Store-Wide Totals & Fixed Overhead / Salaries
  const totalAdSpendBdt = Math.round(totalDailyAdSpendBdt > 0 ? totalDailyAdSpendBdt : totalCampaignSpendFallback);
  const totalCourierAndReturnLoss = deliveredCourierFees + returnLossTotal + lostParcelLossTotal;
  const realizedOrderProfit = deliveredSales - deliveredCogs - totalCourierAndReturnLoss - deliveredPackaging - totalAdSpendBdt;
  const expectedOrderProfit = realizedOrderProfit + expectedTransitProfit;

  const monthlySalaries = pSettings.includeStaffSalaries ? computeStaffMonthlySalaryTotal() : 0;
  const totalMonthlyFixed = monthlySalaries + Number(pSettings.monthlyFixedOverhead || 0);
  const proratedFixedCost = Math.round((totalMonthlyFixed / 30) * bounds.days);

  const finalNetProfit = realizedOrderProfit - proratedFixedCost;
  const finalExpectedNetProfit = expectedOrderProfit - proratedFixedCost;

  return {
    range: bounds.mode,
    bounds,
    storeDeliveryRatePct: Math.round(storeDeliveryRate * 100),
    profitSettings: pSettings,
    campaigns,
    products,
    dailySpends: rangeSpends,
    missingCostProducts: Array.from(missingCostMap.values()).sort((a, b) => b.orders - a.orders),
    adsConfig: {
      metaAccounts: (adsCfg.metaAccounts || []).map((a) => ({
        id: a.id,
        label: a.label,
        adAccountId: a.adAccountId,
        usdRate: a.usdRate || null,
        hasToken: !!a.accessToken,
      })),
      tiktokAccounts: (adsCfg.tiktokAccounts || []).map((a) => ({
        id: a.id,
        label: a.label,
        advertiserId: a.advertiserId,
        usdRate: a.usdRate || null,
        hasToken: !!a.accessToken,
      })),
      usdToBdtRate: adsCfg.usdToBdtRate,
      lastSyncedAt: adsCfg.lastSyncedAt,
      webhookSecret: adsCfg.webhookSecret,
    },
    summary: {
      totalCampaigns: campaigns.filter((c) => !c.isDirect).length,
      totalOrders,
      pendingOrders,
      confirmedOrders,
      shippedOrders,
      deliveredOrders,
      cancelledOrders,
      returnedOrders,
      lostOrders,
      grossSales,
      totalDeliveredSales: deliveredSales,
      deliveredCogs,
      deliveredCourierFees,
      freeDeliveryHiddenCost,
      returnLossTotal,
      lostParcelLossTotal,
      deliveredPackaging,
      totalCourierAndReturnLoss,
      totalAdSpend: totalAdSpendBdt,
      totalAdSpendUsd: Number(totalDailyAdSpendUsd.toFixed(2)),
      spendByPlatform,
      realizedOrderProfit,
      expectedOrderProfit,
      expectedTransitProfit,
      monthlySalaries,
      monthlyFixedOverhead: Number(pSettings.monthlyFixedOverhead || 0),
      proratedFixedCost,
      finalNetProfit,
      finalExpectedNetProfit,
      courierPendingCash,
      courierReconciledCash,
      highLossAlerts: campaigns.filter((c) => c.isHighLossAlert).length,
      missingCostCount: missingCostMap.size,
      overallRoas: totalAdSpendBdt > 0 ? Number((deliveredSales / totalAdSpendBdt).toFixed(2)) : null,
    },
  };
}

/* ---------------- LIVE META & TIKTOK DAILY AD SPEND SYNC ---------------- */
export async function syncAllAdAccounts({ range = '7d', from = '', to = '' } = {}) {
  const adsCfg = getAdsSyncConfig();
  const pSettings = getProfitSettings();
  const bounds = resolveDateBounds({ range, from, to });
  const since = bounds.start || getBdDateStr(new Date(Date.now() - 29 * 86400000));
  const until = bounds.end || getBdDateStr();

  let metaSynced = 0;
  let tiktokSynced = 0;
  const errors = [];

  // 1. Meta Marketing API (date-wise time_increment=1)
  for (const acct of adsCfg.metaAccounts || []) {
    if (!acct.adAccountId || !acct.accessToken) continue;
    try {
      const rate = Number(acct.usdRate) > 0 ? Number(acct.usdRate) : (Number(adsCfg.usdToBdtRate) || 122);
      const timeRange = encodeURIComponent(JSON.stringify({ since, until }));
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(acct.adAccountId)}/insights?level=campaign&time_increment=1&fields=campaign_id,campaign_name,spend,impressions,clicks,date_start,account_currency&time_range=${timeRange}&limit=500&access_token=${encodeURIComponent(acct.accessToken)}`;
      const res = await fetch(url);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) {
        errors.push(`Meta (${acct.label || acct.adAccountId}): ${json?.error?.message || res.statusText}`);
        continue;
      }
      const rows = Array.isArray(json.data) ? json.data : [];
      for (const r of rows) {
        const rawSpend = Number(r.spend || 0);
        if (rawSpend <= 0) continue;
        const campName = String(r.campaign_name || r.campaign_id || 'Meta Campaign').trim();
        const isBdt = String(r.account_currency || '').toUpperCase() === 'BDT';
        const vatMult = 1 + (pSettings.adVatOrCardFeePct || 0) / 100;
        const finalBdt = isBdt ? Math.round(rawSpend * vatMult) : Math.round(rawSpend * rate * vatMult);
        upsertDailyAdSpend({
          date: r.date_start || until,
          platform: 'meta',
          campaign: campName,
          spendUsd: isBdt ? 0 : rawSpend,
          spendBdt: finalBdt,
          manualBdtOverride: isBdt,
          usdRate: isBdt ? 1 : rate,
          vatPct: pSettings.adVatOrCardFeePct,
          impressions: Number(r.impressions || 0),
          clicks: Number(r.clicks || 0),
          source: 'meta_sync',
          dedupeByDateCampaign: true,
        });
        saveCampaignSpend(campName, {
          metaCampaignName: campName,
          impressions: Number(r.impressions || 0),
          clicks: Number(r.clicks || 0),
          spendUsd: isBdt ? 0 : rawSpend,
          adSpend: finalBdt,
          syncedAt: new Date().toISOString(),
        });
        metaSynced++;
      }
    } catch (e) {
      errors.push(`Meta (${acct.label || acct.adAccountId}): ${e?.message || 'Network error'}`);
    }
  }

  // 2. TikTok Marketing API (date-wise stat_time_day)
  for (const acct of adsCfg.tiktokAccounts || []) {
    if (!acct.advertiserId || !acct.accessToken) continue;
    try {
      const rate = Number(acct.usdRate) > 0 ? Number(acct.usdRate) : (Number(adsCfg.usdToBdtRate) || 122);
      const params = new URLSearchParams({
        advertiser_id: String(acct.advertiserId),
        report_type: 'BASIC',
        data_level: 'AUCTION_CAMPAIGN',
        dimensions: JSON.stringify(['campaign_id', 'stat_time_day']),
        metrics: JSON.stringify(['campaign_name', 'spend', 'impressions', 'clicks', 'currency']),
        start_date: since,
        end_date: until,
        page_size: '500',
      });
      const res = await fetch(`https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/?${params.toString()}`, {
        headers: { 'Access-Token': acct.accessToken },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || (json.code !== undefined && json.code !== 0)) {
        errors.push(`TikTok (${acct.label || acct.advertiserId}): ${json?.message || res.statusText}`);
        continue;
      }
      const rows = Array.isArray(json?.data?.list) ? json.data.list : [];
      for (const r of rows) {
        const rawSpend = Number(r?.metrics?.spend || 0);
        if (rawSpend <= 0) continue;
        const campName = String(r?.metrics?.campaign_name || r?.dimensions?.campaign_id || 'TikTok Campaign').trim();
        const dayStr = String(r?.dimensions?.stat_time_day || until).slice(0, 10);
        const isBdt = String(r?.metrics?.currency || '').toUpperCase() === 'BDT';
        const vatMult = 1 + (pSettings.adVatOrCardFeePct || 0) / 100;
        const finalBdt = isBdt ? Math.round(rawSpend * vatMult) : Math.round(rawSpend * rate * vatMult);
        upsertDailyAdSpend({
          date: dayStr,
          platform: 'tiktok',
          campaign: campName,
          spendUsd: isBdt ? 0 : rawSpend,
          spendBdt: finalBdt,
          manualBdtOverride: isBdt,
          usdRate: isBdt ? 1 : rate,
          vatPct: pSettings.adVatOrCardFeePct,
          impressions: Number(r?.metrics?.impressions || 0),
          clicks: Number(r?.metrics?.clicks || 0),
          source: 'tiktok_sync',
          dedupeByDateCampaign: true,
        });
        tiktokSynced++;
      }
    } catch (e) {
      errors.push(`TikTok (${acct.label || acct.advertiserId}): ${e?.message || 'Network error'}`);
    }
  }

  saveAdsSyncConfig({ lastSyncedAt: new Date().toISOString() });
  return { ok: true, metaSynced, tiktokSynced, errors };
}

/* ---------------- EXPRESS ROUTES REGISTRATION ---------------- */
export function registerAdsProfitRoutes(app, { adminAuth, requireRole, sendDigestNow }) {
  const ownerOrManager = [adminAuth, requireRole('owner', 'manager')];

  // Upgraded Campaign Analytics + Full Real P&L Report
  app.get('/api/admin/campaign-analytics', ...ownerOrManager, (req, res) => {
    try {
      const range = String(req.query.range || '7d');
      const from = String(req.query.from || '');
      const to = String(req.query.to || '');
      const report = computeRealProfitReport({ range, from, to });
      // Privacy guard: if non-owner (manager) and not explicitly owner, still allow viewing ads ROI,
      // while net profit settings remain protected.
      res.json(report);
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to compute profit report' });
    }
  });

  // Save Meta / TikTok Ad Accounts + Dollar Rate
  app.put('/api/admin/campaign-analytics/ads-config', ...ownerOrManager, (req, res) => {
    try {
      const saved = saveAdsSyncConfig(req.body || {});
      res.json({ ok: true, adsConfig: saved });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to save ads config' });
    }
  });

  // Sync Meta + TikTok Live Ad Spends
  app.post('/api/admin/campaign-analytics/sync-all', ...ownerOrManager, async (req, res) => {
    try {
      const { range = '7d', from = '', to = '' } = req.body || {};
      const out = await syncAllAdAccounts({ range, from, to });
      res.json(out);
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Sync failed' });
    }
  });

  // CSV Spend Import (writes into Daily Ad Spend Ledger for today or provided date)
  app.post('/api/admin/campaign-analytics/import-csv', ...ownerOrManager, (req, res) => {
    try {
      const { rows = [], usdToBdtRate, date } = req.body || {};
      const rate = Number(usdToBdtRate) > 0 ? Number(usdToBdtRate) : (getAdsSyncConfig().usdToBdtRate || 122);
      let imported = 0;
      for (const r of Array.isArray(rows) ? rows : []) {
        const camp = String(r.campaignName || r.campaignId || '').trim();
        if (!camp) continue;
        const isUsd = String(r.currency || 'BDT').toUpperCase() === 'USD';
        const spendNum = Number(r.spend || 0);
        upsertDailyAdSpend({
          date: r.date || date || getBdDateStr(),
          platform: 'manual',
          campaign: camp,
          spendUsd: isUsd ? spendNum : 0,
          spendBdt: isUsd ? 0 : spendNum,
          usdRate: rate,
          impressions: Number(r.impressions || 0),
          clicks: Number(r.clicks || 0),
          source: 'csv_import',
          dedupeByDateCampaign: true,
        });
        imported++;
      }
      res.json({ ok: true, imported });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'CSV import failed' });
    }
  });

  // Legacy per-campaign spend / priority toggle
  app.put('/api/admin/campaign-analytics/:campaign', ...ownerOrManager, (req, res) => {
    try {
      const camp = decodeURIComponent(req.params.campaign || '');
      const saved = saveCampaignSpend(camp, req.body || {});
      res.json({ ok: true, campaign: saved });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to update campaign' });
    }
  });

  // Profit & Cost Settings
  app.get('/api/admin/profit/settings', ...ownerOrManager, (req, res) => {
    res.json({ ok: true, settings: getProfitSettings(), adsConfig: getAdsSyncConfig() });
  });

  app.put('/api/admin/profit/settings', adminAuth, requireRole('owner'), (req, res) => {
    try {
      const next = saveProfitSettings(req.body || {});
      if (req.body?.usdToBdtRate !== undefined) {
        saveAdsSyncConfig({ usdToBdtRate: Number(req.body.usdToBdtRate) || 122 });
      }
      res.json({ ok: true, settings: next });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to save profit settings' });
    }
  });

  // Daily Ad Spend Ledger CRUD
  app.get('/api/admin/profit/daily-spends', ...ownerOrManager, (req, res) => {
    const range = String(req.query.range || '30d');
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const bounds = resolveDateBounds({ range, from, to });
    const items = getDailyAdSpends().filter((s) => isDateInBounds(s.date, bounds));
    res.json({ ok: true, items, bounds });
  });

  app.post('/api/admin/profit/daily-spends', ...ownerOrManager, (req, res) => {
    try {
      const saved = upsertDailyAdSpend(req.body || {});
      res.json({ ok: true, item: saved });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to save daily ad spend' });
    }
  });

  app.delete('/api/admin/profit/daily-spends/:id', ...ownerOrManager, (req, res) => {
    const ok = deleteDailyAdSpend(req.params.id);
    res.json({ ok });
  });

  // 1-Click Product Buying Cost Update
  app.put('/api/admin/profit/product-cost', ...ownerOrManager, (req, res) => {
    try {
      const { productId, productName, buyingCost, variantCosts } = req.body || {};
      const saved = saveProductBuyingCost({
        productId,
        productName,
        buyingCost,
        variantCosts,
        updatedBy: req.adminUser?.username || 'admin',
      });
      if (!saved) return res.status(400).json({ error: 'Product ID or name required' });
      res.json({ ok: true, productCost: saved });
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to save buying cost' });
    }
  });

  // Manual trigger to test CEO Profit Digest on Owner WhatsApp
  app.post('/api/admin/profit/send-digest-now', adminAuth, requireRole('owner'), async (req, res) => {
    try {
      if (!sendDigestNow) return res.status(503).json({ error: 'CEO WhatsApp engine not initialized' });
      const out = await sendDigestNow({ range: req.body?.range || 'today', force: true });
      res.json(out);
    } catch (e) {
      res.status(500).json({ error: e?.message || 'Failed to send CEO digest' });
    }
  });
}
