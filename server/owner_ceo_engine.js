/**
 * SAIKA CEO ASSISTANT (OWNER-ONLY WHATSAPP AI) + SMART AUTO-PROMPTS
 * 100% Per-Store Isolated via store.js getExternalDir()
 *
 * Features:
 * 1. Strict Owner-Only Lock (verified against ownerWhatsappPhone / superAdminReportPhone)
 * 2. Optional HR/Manager Cost-Entry Toggle (allowHrCostEntry) — cost/rate entry ONLY, zero profit leakage
 * 3. Smart Pending Prompt Replies:
 *    - Reply "320" to Missing Buying Cost prompt -> auto-saves product cost + recalculates P&L
 *    - Reply "126" to Weekly Dollar Rate check -> auto-saves dollar rate
 * 4. Instant 1-Second Commands:
 *    - "আজকের লাভ" / "profit" -> Today's Real P&L card
 *    - "মাসের লাভ" / "monthly profit" -> Month-to-date Real P&L card
 *    - "ডলার রেট 126" -> Instant dollar rate update
 *    - "কস্ট <product> <amount>" -> Instant product buying cost update
 * 5. Natural Language CEO Q&A (Bengali/Banglish Text + Voice Notes via Gemini Flash) grounded in 100% real data
 * 6. Non-Spammy Background Scheduler:
 *    - Missing Buying Cost prompt (max once per product per 72h)
 *    - Live Ad Burn Alert (max once per losing campaign per day)
 *    - Weekly Dollar Rate check (Sundays 10:30 AM BD time)
 *    - Nightly CEO Profit Digest (11:30 PM BD time)
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  getExternalDir,
  getSettings,
  getUsers,
  getCatalog,
  getAdsSyncConfig,
  saveAdsSyncConfig,
} from './store.js';
import {
  getBdDateStr,
  getProfitSettings,
  saveProductBuyingCost,
  computeRealProfitReport,
} from './ads_profit_engine.js';
import { computeCourierFinanceOverview } from './courier_finance_engine.js';

const BD_OFFSET_MS = 6 * 60 * 60 * 1000;

function getStateFile() {
  const dir = getExternalDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return join(dir, 'ceo_whatsapp_state.json');
}

function readState() {
  try {
    const f = getStateFile();
    if (existsSync(f)) {
      const d = JSON.parse(readFileSync(f, 'utf8'));
      if (d && typeof d === 'object') return d;
    }
  } catch (_) {}
  return {
    pendingPrompt: null,
    askedProductAt: {},
    burnAlerted: {},
    lastDigestDate: '',
    lastWeeklyDollarCheckDate: '',
  };
}

function writeState(st) {
  try {
    writeFileSync(getStateFile(), JSON.stringify(st, null, 2));
  } catch (_) {}
}

function norm10(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : '';
}

function getOwnerPhones() {
  const s = getSettings() || {};
  const list = [s.ownerWhatsappPhone, s.superAdminReportPhone]
    .map((p) => String(p || '').replace(/\D/g, ''))
    .filter((d) => d.length >= 10);
  return [...new Set(list)];
}

function getPrimaryOwnerPhone() {
  const list = getOwnerPhones();
  if (!list.length) return '';
  const p = list[0];
  return p.startsWith('880') ? p : p.startsWith('0') ? `88${p}` : `880${p.slice(-10)}`;
}

function getHrManagerPhones() {
  try {
    const users = getUsers() || [];
    return users
      .filter((u) => u && u.active !== false && ['manager', 'hr', 'admin'].includes(String(u.role || '').toLowerCase()))
      .map((u) => norm10(u.phone))
      .filter(Boolean);
  } catch (_) {
    return [];
  }
}

function getStoreName() {
  const s = getSettings() || {};
  return String(s.storeName || process.env.STORE_BRAND || 'Store').trim();
}

function fmtTk(n) {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '-' : '';
  return `${sign}৳${Math.abs(v).toLocaleString('en-IN')}`;
}

function getGeminiKey() {
  const s = getSettings() || {};
  return String(
    s.geminiApiKey ||
    s.aiApiKey ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

export function formatProfitDigest(report, title = 'আজকের Real Profit & Loss রিপোর্ট') {
  const sum = report.summary || {};
  const store = getStoreName();
  const topProd = (report.products || [])[0];
  const losingCamps = (report.campaigns || []).filter((c) => c.verdict === 'kill' && c.adSpend > 0).slice(0, 2);

  const lines = [
    `📊 *${store} — ${title}*`,
    `📅 তারিখ: ${report.bounds?.start || ''}${report.bounds?.end && report.bounds?.end !== report.bounds?.start ? ` → ${report.bounds.end}` : ''}`,
    ``,
    `📦 *অর্ডার সামারি:* মোট ${sum.totalOrders || 0}টি | ✅ ডেলিভার্ড ${sum.deliveredOrders || 0} | 🚚 রাস্তায় ${(sum.confirmedOrders || 0) + (sum.shippedOrders || 0)} | ↩️ রিটার্ন ${sum.returnedOrders || 0} | ❌ বাতিল ${sum.cancelledOrders || 0}`,
    `💰 *ডেলিভার্ড সেলস:* ${fmtTk(sum.totalDeliveredSales)}`,
    `🏷️ *প্রোডাক্ট কেনা দাম (COGS):* ${fmtTk(sum.deliveredCogs)}`,
    `📢 *অ্যাড খরচ:* ${fmtTk(sum.totalAdSpend)}${sum.totalAdSpendUsd > 0 ? ` ($${sum.totalAdSpendUsd})` : ''}`,
    `🚚 *কুরিয়ার + রিটার্ন + প্যাকেজিং:* ${fmtTk((sum.totalCourierAndReturnLoss || 0) + (sum.deliveredPackaging || 0))}${sum.freeDeliveryHiddenCost > 0 ? ` (Free Del. সহ)` : ''}`,
    ``,
    `${(sum.realizedOrderProfit || 0) >= 0 ? '🟢' : '🔴'} *Confirmed Cash Profit:* ${fmtTk(sum.realizedOrderProfit)}`,
    `${(sum.expectedOrderProfit || 0) >= 0 ? '🟢' : '🟡'} *Expected Profit (রাস্তার অর্ডারসহ):* ${fmtTk(sum.expectedOrderProfit)}`,
    `${(sum.finalNetProfit || 0) >= 0 ? '💎' : '⚠️'} *Final Net Profit (স্যালারি/খরচ বাদে):* ${fmtTk(sum.finalNetProfit)}`,
    `🏦 *কুরিয়ারে পাওনা ক্যাশ:* ${fmtTk(sum.courierPendingCash)}`,
  ];

  if (topProd) {
    lines.push(``, `🏆 *টপ প্রোডাক্ট:* ${topProd.productName} (${topProd.orders} অর্ডার, Expected: ${fmtTk(topProd.expectedProfit)})`);
  }
  if (losingCamps.length > 0) {
    lines.push(`🚨 *লস অ্যালার্ট ক্যাম্পেইন:* ${losingCamps.map((c) => `${c.campaign} (খরচ ${fmtTk(c.adSpend)}, অর্ডার ${c.totalOrders})`).join(' | ')}`);
  }
  if ((report.missingCostProducts || []).length > 0) {
    const mc = report.missingCostProducts[0];
    lines.push(`⚠️ *কেনা দাম মিসিং:* ${mc.productName} — রিপ্লাই দিন \`কস্ট ${mc.productName} 320\``);
  }

  return lines.join('\n');
}

async function buildLiveCeoSnapshot() {
  const todayPnl = computeRealProfitReport({ range: 'today' });
  const monthPnl = computeRealProfitReport({ range: 'this_month' });
  const courierFinance = await computeCourierFinanceOverview({ fetchLiveBalances: true }).catch(() => null);
  const cat = getCatalog();
  const lowStock = (cat?.products || [])
    .filter((p) => p && Number(p.stock ?? 999) <= 10)
    .slice(0, 8)
    .map((p) => ({ name: p.name, stock: Number(p.stock || 0), price: Number(p.price || 0) }));

  const staffList = (getUsers() || [])
    .filter((u) => u && u.active !== false && u.role !== 'owner')
    .map((u) => ({ name: u.name || u.username, role: u.role, baseSalary: Number(u.baseSalary || 0) }));

  return {
    storeName: getStoreName(),
    todayDate: getBdDateStr(),
    dollarRateBdt: getAdsSyncConfig().usdToBdtRate || 122,
    today: {
      summary: todayPnl.summary,
      topProducts: (todayPnl.products || []).slice(0, 6).map((p) => ({
        name: p.productName,
        orders: p.orders,
        delivered: p.delivered,
        inTransit: p.inTransit,
        returned: p.returned,
        buyingCost: p.buyingCost,
        adSpend: p.adSpend,
        realizedProfit: p.realizedProfit,
        expectedProfit: p.expectedProfit,
        verdict: p.verdict,
      })),
      campaigns: (todayPnl.campaigns || []).slice(0, 8).map((c) => ({
        campaign: c.campaign,
        orders: c.totalOrders,
        delivered: c.delivered,
        adSpend: c.adSpend,
        cpa: c.costPerOrder,
        breakEvenCpa: c.breakEvenCpa,
        expectedProfit: c.expectedProfit,
        verdict: c.verdict,
      })),
    },
    thisMonth: {
      summary: monthPnl.summary,
      topProducts: (monthPnl.products || []).slice(0, 6).map((p) => ({
        name: p.productName,
        orders: p.orders,
        delivered: p.delivered,
        returned: p.returned,
        adSpend: p.adSpend,
        realizedProfit: p.realizedProfit,
        expectedProfit: p.expectedProfit,
      })),
    },
    missingCostProducts: monthPnl.missingCostProducts || [],
    lowStockProducts: lowStock,
    activeStaffCount: staffList.length,
    staffList,
    courierFinance: courierFinance ? {
      summary: courierFinance.summary,
      liveBalances: courierFinance.liveBalances,
      comparison: courierFinance.comparison,
      stuckParcels: (courierFinance.stuckParcels || []).slice(0, 6),
      cashMismatches: (courierFinance.cashMismatches || []).slice(0, 6),
      pendingReturnHandovers: (courierFinance.pendingReturnHandovers || []).slice(0, 6),
    } : null,
  };
}

async function askGeminiCeo(question, audioBuffer = null, audioMime = 'audio/ogg') {
  const apiKey = getGeminiKey();
  if (!apiKey) {
    return null;
  }
  const snapshot = await buildLiveCeoSnapshot();
  const sysPrompt = `You are Saika, the loyal, razor-sharp personal CEO Business Assistant for the Store Owner of "${snapshot.storeName}".
Answer the Owner's question in warm, concise, natural Bengali (max 8-12 lines, WhatsApp friendly with clean bullet points).
STRICT RULES:
1. NEVER invent, guess, or hallucinate any number. Use ONLY the live JSON business snapshot below.
2. If data is 0 or missing (e.g. buying cost missing), state it honestly and tell the Owner how to fix it in 1 short line.
3. Always highlight actionable advice (which ad to scale/pause, return rate warning, or courier cash pending) when relevant.

LIVE STORE SNAPSHOT (JSON):
${JSON.stringify(snapshot)}`;

  const parts = [];
  if (audioBuffer && Buffer.isBuffer(audioBuffer) && audioBuffer.length > 0) {
    parts.push({
      inline_data: {
        mime_type: audioMime || 'audio/ogg',
        data: audioBuffer.toString('base64'),
      },
    });
    parts.push({
      text: question
        ? `Owner sent a voice message with caption: "${question}". Listen to the audio and answer the Owner's business question using the live snapshot.`
        : `Owner sent a voice message. Listen to the audio and answer the Owner's business question concisely in Bengali using the live snapshot.`,
    });
  } else {
    parts.push({ text: `Owner's question: ${question}` });
  }

  for (const model of ['gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.5-flash-lite']) {
    try {
      const ctrl = new AbortController();
      const tmr = setTimeout(() => ctrl.abort(), 22000);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          system_instruction: { parts: [{ text: sysPrompt }] },
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0.25, maxOutputTokens: 700 },
        }),
      });
      clearTimeout(tmr);
      if (!res.ok) continue;
      const json = await res.json();
      const text = (json?.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
      if (text) return text;
    } catch (_) {}
  }
  return null;
}

/* ---------------- FACTORY ---------------- */
export function createOwnerCeoEngine({ sendWhatsAppMessage }) {
  async function sendToOwner(text) {
    const phone = getPrimaryOwnerPhone();
    if (!phone || !sendWhatsAppMessage) return { ok: false, error: 'Owner WhatsApp phone not configured' };
    try {
      await sendWhatsAppMessage(phone, text, null, `ceo_alert_${Date.now()}`);
      return { ok: true, phone };
    } catch (e) {
      return { ok: false, error: e?.message || 'WhatsApp send failed' };
    }
  }

  async function sendDigestNow({ range = 'today', force = false } = {}) {
    const st = readState();
    const today = getBdDateStr();
    if (!force && st.lastDigestDate === today) return { ok: true, skipped: true };
    const report = computeRealProfitReport({ range });
    const title = range === 'this_month' ? 'চলতি মাসের Real Profit & Loss রিপোর্ট' : 'আজকের Real Profit & Loss রিপোর্ট';
    const msg = formatProfitDigest(report, title);
    const out = await sendToOwner(msg);
    if (out.ok && range === 'today') {
      st.lastDigestDate = today;
      writeState(st);
    }
    return { ...out, preview: msg };
  }

  /**
   * Inbound WhatsApp interceptor for Owner (and optional HR/Manager cost entry).
   * Returns true if handled (so customer shopping AI stays completely silent).
   */
  async function handleIncomingCeoWhatsApp({ phone, text, audioBuffer, audioMime }) {
    const p10 = norm10(phone);
    if (!p10) return false;

    const ownerSet = new Set(getOwnerPhones().map(norm10));
    const isOwner = ownerSet.has(p10);
    const pSettings = getProfitSettings();
    const isAllowedHr = !isOwner && pSettings.allowHrCostEntry && getHrManagerPhones().includes(p10);

    if (!isOwner && !isAllowedHr) return false;

    const clean = String(text || '').trim();
    const reply = async (msg) => {
      if (!sendWhatsAppMessage) return;
      const dest = String(phone).replace(/\D/g, '');
      await sendWhatsAppMessage(dest, msg, null, `ceo_reply_${Date.now()}`).catch(() => {});
    };

    const st = readState();

    // Convert Bengali digits (০-৯) to ASCII (0-9) so "কেনা দাম ৪১০ টাকা করে।" works seamlessly!
    const bnMap = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
    const cleanAscii = clean.replace(/[০-৯]/g, (d) => bnMap[d] || d);

    // 1. Check active pending prompt (e.g., Owner or allowed HR replies "320", "৪১০", or "কেনা দাম ৪১০ টাকা করে।")
    const bareNumberMatch = cleanAscii.match(/^(?:(?:কেনা\s*দাম|কস্ট|cost|buying\s*cost|দাম|রেট|ডলার\s*রেট)\s*[:=\-]?\s*)?[৳$tk\s]*(\d+(?:\.\d{1,2})?)\s*(?:টাকা|taka|tk|bdt|করে|হবে|৳)*[।.!?\s]*$/i);
    if (bareNumberMatch && st.pendingPrompt && (Date.now() - Number(st.pendingPrompt.askedAt || 0) < 48 * 3600 * 1000)) {
      const val = Number(bareNumberMatch[1]);
      if (st.pendingPrompt.type === 'buying_cost' && val > 0 && val < 500000) {
        const saved = saveProductBuyingCost({
          productId: st.pendingPrompt.productId,
          productName: st.pendingPrompt.productName,
          buyingCost: val,
          updatedBy: isOwner ? 'owner_whatsapp' : 'hr_whatsapp',
        });
        st.pendingPrompt = null;
        writeState(st);
        await reply(
          `✅ ধন্যবাদ! *${saved?.productName || 'Product'}*-এর কেনা দাম *${fmtTk(val)}* অটোমেটিক সেভ হয়ে গেছে।\nএখন থেকে এই প্রোডাক্টের লাভ-লস ও Break-Even CPA ১০০% নিখুঁতভাবে হিসাব হবে।`
        );
        return true;
      }
      if (st.pendingPrompt.type === 'dollar_rate' && val >= 80 && val <= 250) {
        saveAdsSyncConfig({ usdToBdtRate: val });
        st.pendingPrompt = null;
        writeState(st);
        await reply(`✅ আপডেট হয়েছে! নতুন ডলার রেট *৳${val} / USD* সেভ করা হয়েছে। এখন থেকে সব অ্যাড খরচ এই রেটেই হিসাব হবে।`);
        return true;
      }
    }

    // 2. Direct Quick Update Commands (Owner OR allowed HR/Manager)
    const dollarCmd = cleanAscii.match(/(?:dollar\s*rate|ডলার\s*রেট|usd\s*rate)\s*[:=\-]?\s*(\d+(?:\.\d{1,2})?)/i);
    if (dollarCmd) {
      const rate = Number(dollarCmd[1]);
      if (rate >= 80 && rate <= 250) {
        saveAdsSyncConfig({ usdToBdtRate: rate });
        if (st.pendingPrompt?.type === 'dollar_rate') {
          st.pendingPrompt = null;
          writeState(st);
        }
        await reply(`✅ ডলার রেট আপডেট হয়েছে: *৳${rate} / USD*।`);
        return true;
      }
    }

    const costCmd = cleanAscii.match(/^(?:কস্ট|কেনা\s*দাম|cost|buying\s*cost)\s+(.+?)\s+(\d+(?:\.\d{1,2})?)/i);
    if (costCmd) {
      const prodQuery = costCmd[1].trim();
      const amount = Number(costCmd[2]);
      if (prodQuery && amount > 0) {
        const saved = saveProductBuyingCost({
          productName: prodQuery,
          buyingCost: amount,
          updatedBy: isOwner ? 'owner_whatsapp' : 'hr_whatsapp',
        });
        st.pendingPrompt = null;
        writeState(st);
        await reply(`✅ *${saved?.productName || prodQuery}*-এর কেনা দাম *${fmtTk(amount)}* সেভ করা হয়েছে!`);
        return true;
      }
    }

    // 2b. Natural Buying Cost Saver (NO product name required! e.g. "প্রডাক্টের কেনা দাম ৪২০৳", "নাহ ৪১০ টাকা কেনা", "৪২০ টাকা")
    const hasCostKeyword = /(?:কেনা\s*দাম|কেনা|কস্ট|buying\s*cost|buy\s*price|cost\s*price|প্রডাক্টের\s*দাম)/i.test(cleanAscii);
    const isShortAmountReply = /^[৳$tk\s]*(\d+(?:\.\d{1,2})?)\s*(?:টাকা|taka|tk|bdt|৳|করে)*[।.!?\s]*$/i.test(cleanAscii);
    const numMatchAny = cleanAscii.match(/(\d+(?:\.\d{1,2})?)/);
    if ((hasCostKeyword || isShortAmountReply) && numMatchAny && !/(?:ডলার|dollar|usd|রেট|rate)/i.test(cleanAscii)) {
      const amount = Number(numMatchAny[1]);
      if (amount >= 10 && amount < 500000) {
        const rep7 = computeRealProfitReport({ range: '7d' });
        const missingList = rep7?.missingCostProducts || [];
        let targetProdId = st.pendingPrompt?.type === 'buying_cost' ? st.pendingPrompt.productId : '';
        let targetProdName = st.pendingPrompt?.type === 'buying_cost' ? st.pendingPrompt.productName : '';
        if (!targetProdId && missingList.length > 0) {
          targetProdId = missingList[0].productId;
          targetProdName = missingList[0].productName;
        }
        if (!targetProdId) {
          const allProds = (getCatalog?.()?.products || []).filter((p) => p && p.active !== false);
          const singleProd = allProds.find((p) => !/combo|কম্বো|2\s*p/i.test(String(p.name || ''))) || allProds[0];
          if (singleProd) {
            targetProdId = singleProd.id;
            targetProdName = singleProd.name;
          }
        }
        if (targetProdId || targetProdName) {
          const saved = saveProductBuyingCost({
            productId: targetProdId,
            productName: targetProdName,
            buyingCost: amount,
            updatedBy: isOwner ? 'owner_whatsapp' : 'hr_whatsapp',
          });
          st.pendingPrompt = null;
          writeState(st);
          await reply(
            `✅ সেভ করা হয়েছে! *${saved?.productName || targetProdName}*-এর কেনা দাম এখন *${fmtTk(amount)}*।\nএখন থেকে এই কেনা দাম ধরেই আপনার লাভ-লস হিসাব হবে!`
          );
          return true;
        }
      }
    }

    // If HR/Manager (NOT Owner), STOP here — never expose Owner P&L / CEO Q&A!
    if (!isOwner) return false;

    // 3. Owner Instant 1-Second Commands (Pending Orders + P&L)
    if (/(?:পেন্ডিং|pending).{0,25}(?:অর্ডার|order)|(?:অর্ডার|order).{0,25}(?:পেন্ডিং|pending)/i.test(clean)) {
      const allOrds = getOrders ? (getOrders() || []) : [];
      const pendingOrds = allOrds.filter((o) => String(o?.status || '').toLowerCase() === 'pending');
      if (pendingOrds.length === 0) {
        await reply(`✅ *${getStoreName()}*: এই মুহূর্তে কোনো পেন্ডিং অর্ডার নেই! সব অর্ডার প্রসেস করা আছে।`);
      } else {
        const listLines = pendingOrds.slice(0, 10).map((o, idx) =>
          `${idx + 1}. *#${o.id}* — ${o.customer?.name || 'Customer'} (${o.customer?.phone || ''}) · ${fmtTk(o.total)}`
        );
        await reply(
          `⏳ *${getStoreName()} — পেন্ডিং অর্ডার (${pendingOrds.length}টি)*\n\n${listLines.join('\n')}${pendingOrds.length > 10 ? `\n...আরও ${pendingOrds.length - 10}টি পেন্ডিং আছে।` : ''}`
        );
      }
      return true;
    }
    if (/^(?:আজকের\s*লাভ|আজকের\s*হিসাব|লাভ\s*লস|today\s*profit|profit|pnl|p&l)$/i.test(clean)) {
      const rep = computeRealProfitReport({ range: 'today' });
      await reply(formatProfitDigest(rep, 'আজকের Real Profit & Loss রিপোর্ট'));
      return true;
    }
    if (/^(?:মাসের\s*লাভ|এই\s*মাসের\s*লাভ|monthly\s*profit|month\s*profit|month\s*pnl)$/i.test(clean)) {
      const rep = computeRealProfitReport({ range: 'this_month' });
      await reply(formatProfitDigest(rep, 'চলতি মাসের Real Profit & Loss রিপোর্ট'));
      return true;
    }

    // 4. Owner Natural-Language CEO Q&A (Text or Voice Note!)
    if (!clean && !audioBuffer) return true;
    const aiAnswer = await askGeminiCeo(clean, audioBuffer, audioMime);
    if (aiAnswer) {
      await reply(aiAnswer);
    } else {
      // Offline/no-key graceful fallback: send today's real P&L digest
      const rep = computeRealProfitReport({ range: 'today' });
      await reply(formatProfitDigest(rep, 'আজকের লাইভ স্টোর সামারি'));
    }
    return true;
  }

  /* ---------------- SMART NON-SPAMMY BACKGROUND SCHEDULER ---------------- */
  async function runScheduledChecks() {
    const ownerPhone = getPrimaryOwnerPhone();
    if (!ownerPhone) return;

    const pSettings = getProfitSettings();
    const st = readState();
    const nowBd = new Date(Date.now() + BD_OFFSET_MS);
    const todayStr = nowBd.toISOString().slice(0, 10);
    const bdHour = nowBd.getUTCHours();
    const bdMin = nowBd.getUTCMinutes();
    const bdDay = nowBd.getUTCDay(); // 0 = Sunday

    let stateDirty = false;

    // A. Missing Buying Cost Prompt (once per product per 72h, only during daytime 9 AM - 10 PM BD)
    if (pSettings.missingCostPromptEnabled && bdHour >= 9 && bdHour <= 22) {
      const rep7d = computeRealProfitReport({ range: '7d' });
      const missing = (rep7d.missingCostProducts || []).find((m) => {
        const lastAsked = Number(st.askedProductAt?.[m.productId] || 0);
        return m.orders >= 1 && (Date.now() - lastAsked > 72 * 3600 * 1000);
      });
      if (missing) {
        const msg =
          `👋 স্যার, *${getStoreName()}*-এর *${missing.productName}* প্রোডাক্টে গত ৭ দিনে *${missing.orders}টি অর্ডার* এসেছে কিন্তু এটার কেনা দাম (Buying Cost) সেট করা নেই।\n\n` +
          `প্রতি পিস কেনা দাম কত টাকা? শুধু সংখ্যাটা রিপ্লাই দিন (যেমন: \`320\`), আমি অটোমেটিক সেভ করে লাভ-লস হিসাব ঠিক করে নেব!`;
        const out = await sendToOwner(msg);
        if (out.ok) {
          st.askedProductAt = st.askedProductAt || {};
          st.askedProductAt[missing.productId] = Date.now();
          st.pendingPrompt = {
            type: 'buying_cost',
            productId: missing.productId,
            productName: missing.productName,
            askedAt: Date.now(),
          };
          stateDirty = true;
        }
      }
    }

    // B. Live Ad Burn Alert (max 1 alert per campaign per day)
    const todayRep = computeRealProfitReport({ range: 'today' });
    for (const c of todayRep.campaigns || []) {
      if (c.isDirect || !c.isHighLossAlert || c.adSpend < pSettings.burnAlertThresholdBdt) continue;
      const alertKey = `${todayStr}:${c.campaign}`;
      if (st.burnAlerted?.[alertKey]) continue;
      const msg =
        `🚨 *Ad Burn / Loss Alert — ${getStoreName()}*\n\n` +
        `📢 ক্যাম্পেইন: *${c.campaign}*\n` +
        `💸 আজকের অ্যাড খরচ: *${fmtTk(c.adSpend)}*\n` +
        `📦 অর্ডার: *${c.totalOrders}টি*${c.costPerOrder ? ` (CPA: ${fmtTk(c.costPerOrder)})` : ''}\n` +
        `${c.breakEvenCpa > 0 ? `🎯 আপনার Break-Even CPA: *${fmtTk(c.breakEvenCpa)}*\n` : ''}` +
        `⚠️ টাকা নষ্ট হওয়ার আগেই অ্যাডটা এখনই চেক বা পজ করার পরামর্শ রইল!`;
      const out = await sendToOwner(msg);
      if (out.ok) {
        st.burnAlerted = st.burnAlerted || {};
        st.burnAlerted[alertKey] = Date.now();
        stateDirty = true;
      }
    }

    // C. Weekly Dollar Rate Check (Sundays 10:30-11:00 AM BD time — zero daily spam!)
    if (pSettings.weeklyDollarCheckEnabled && bdDay === 0 && bdHour === 10 && bdMin >= 30 && st.lastWeeklyDollarCheckDate !== todayStr) {
      const curRate = getAdsSyncConfig().usdToBdtRate || 122;
      const msg =
        `💵 *সাপ্তাহিক ডলার রেট চেক — ${getStoreName()}*\n` +
        `বর্তমানে অ্যাড খরচের ডলার রেট *৳${curRate} / USD* সেট করা আছে।\n` +
        `রেট পরিবর্তন হলে শুধু নতুন রেট (যেমন: \`126\`) রিপ্লাই দিন — না বদলালে কিছু লিখতে হবে না!`;
      const out = await sendToOwner(msg);
      if (out.ok) {
        st.lastWeeklyDollarCheckDate = todayStr;
        st.pendingPrompt = { type: 'dollar_rate', askedAt: Date.now() };
        stateDirty = true;
      }
    }

    // D. Nightly CEO Profit Digest (default 23:30 BD time, once per day)
    const targetH = Number(pSettings.nightlyDigestHour ?? 23);
    const targetM = Number(pSettings.nightlyDigestMinute ?? 30);
    if (
      pSettings.nightlyDigestEnabled &&
      st.lastDigestDate !== todayStr &&
      (bdHour > targetH || (bdHour === targetH && bdMin >= targetM))
    ) {
      await sendDigestNow({ range: 'today', force: false });
    }

    // E. Courier Finance Live Balance, Auto-Withdraw Detect, Cash Mismatch & 5-Day Stuck Parcel Checks
    await computeCourierFinanceOverview({
      fetchLiveBalances: true,
      sendOwnerAlert: sendToOwner,
    }).catch(() => {});

    if (stateDirty) writeState(st);
  }

  let _timer = null;
  function startScheduler() {
    if (_timer) return;
    // Initial gentle check 45s after boot, then every 15 minutes
    setTimeout(() => { runScheduledChecks().catch(() => {}); }, 45000);
    _timer = setInterval(() => { runScheduledChecks().catch(() => {}); }, 15 * 60 * 1000);
  }

  return {
    handleIncomingCeoWhatsApp,
    sendDigestNow,
    sendToOwner,
    startScheduler,
    runScheduledChecks,
  };
}
