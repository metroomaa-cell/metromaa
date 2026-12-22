import React, { useEffect, useState, useMemo } from 'react';
import CourierFinanceHub from './CourierFinanceHub';

const ADMIN_TOKEN_KEY = 'dot_admin';

async function apiFetch(path: string, opts: RequestInit = {}) {
  const tok = localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  return fetch('/api' + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': tok,
      ...(opts.headers || {}),
    },
  });
}

function fmtTk(n: any) {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '-' : '';
  return `${sign}৳${Math.abs(v).toLocaleString('en-IN')}`;
}

export interface RealProfitDashboardProps {
  initialSubTab?: 'products' | 'campaigns' | 'daily_spend' | 'courier_finance';
  onViewOrders?: (campaign: string) => void;
  onOpenAdsConfig?: () => void;
}

export default function RealProfitDashboard({
  initialSubTab = 'products',
  onViewOrders,
  onOpenAdsConfig,
}: RealProfitDashboardProps) {
  const [range, setRange] = useState<'today' | 'yesterday' | '7d' | '30d' | 'this_month' | 'all' | 'custom'>('7d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [subTab, setSubTab] = useState<'products' | 'campaigns' | 'daily_spend' | 'courier_finance'>(initialSubTab);

  const [report, setReport] = useState<any>(null);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [toast, setToast] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  // Inline Buying Cost edits
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [savingCostId, setSavingCostId] = useState('');

  // Daily Ad Spend Entry form
  const todayStr = useMemo(() => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10), []);
  const [spDate, setSpDate] = useState(todayStr);
  const [spPlatform, setSpPlatform] = useState<'meta' | 'tiktok' | 'google' | 'manual'>('meta');
  const [spCampaign, setSpCampaign] = useState('');
  const [spProductId, setSpProductId] = useState('');
  const [spUsd, setSpUsd] = useState('');
  const [spBdt, setSpBdt] = useState('');
  const [spNote, setSpNote] = useState('');
  const [savingSpend, setSavingSpend] = useState(false);

  // Profit Settings draft
  const [psDraft, setPsDraft] = useState<any>(null);
  const [usdRateDraft, setUsdRateDraft] = useState('122');
  const [savingSettings, setSavingSettings] = useState(false);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3800);
  };

  const loadReport = async (r = range, f = fromDate, t = toDate) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (r === 'custom' && f && t) {
        qs.set('from', f);
        qs.set('to', t);
      } else {
        qs.set('range', r === 'custom' ? '7d' : r);
      }
      const res = await apiFetch('/admin/campaign-analytics?' + qs.toString());
      if (res.ok) {
        const d = await res.json();
        setReport(d);
        if (d.profitSettings) setPsDraft(d.profitSettings);
        if (d.adsConfig?.usdToBdtRate) setUsdRateDraft(String(d.adsConfig.usdToBdtRate));
        const drafts: Record<string, string> = {};
        (d.products || []).forEach((p: any) => {
          drafts[p.productId] = String(p.buyingCost || 0);
        });
        setCostDrafts(drafts);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiFetch('/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.products)) setCatalogProducts(d.products);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (range !== 'custom' || (fromDate && toDate)) {
      loadReport(range, fromDate, toDate);
    }
  }, [range, fromDate, toDate]);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const handleSaveProductCost = async (prod: any) => {
    const val = Number(costDrafts[prod.productId] || 0);
    setSavingCostId(prod.productId);
    try {
      const res = await apiFetch('/admin/profit/product-cost', {
        method: 'PUT',
        body: JSON.stringify({
          productId: prod.productId,
          productName: prod.productName,
          buyingCost: val,
        }),
      });
      if (res.ok) {
        flash(`✅ "${prod.productName}" কেনা দাম ${fmtTk(val)} সেভ হয়েছে!`);
        loadReport();
      } else {
        flash('⚠️ কেনা দাম সেভ করতে সমস্যা হয়েছে');
      }
    } finally {
      setSavingCostId('');
    }
  };

  const handleAddDailySpend = async (e: React.FormEvent) => {
    e.preventDefault();
    const usdNum = Number(spUsd) || 0;
    const bdtNum = Number(spBdt) || 0;
    if (usdNum <= 0 && bdtNum <= 0) {
      flash('⚠️ USD অথবা BDT অ্যাড খরচ লিখুন');
      return;
    }
    setSavingSpend(true);
    try {
      const matchedProd = catalogProducts.find((p) => String(p.id) === spProductId);
      const res = await apiFetch('/admin/profit/daily-spends', {
        method: 'POST',
        body: JSON.stringify({
          date: spDate || todayStr,
          platform: spPlatform,
          campaign: spCampaign.trim() || (matchedProd ? `${matchedProd.name} (${spPlatform.toUpperCase()})` : `${spPlatform.toUpperCase()} Daily Ads`),
          productId: spProductId,
          productName: matchedProd?.name || '',
          spendUsd: usdNum,
          spendBdt: bdtNum,
          manualBdtOverride: bdtNum > 0 && usdNum === 0,
          note: spNote.trim(),
        }),
      });
      if (res.ok) {
        setSpUsd('');
        setSpBdt('');
        setSpNote('');
        flash('✅ দৈনিক অ্যাড খরচ সেভ হয়েছে এবং লাভ-লস আপডেট হয়েছে!');
        loadReport();
      } else {
        flash('⚠️ অ্যাড খরচ সেভ করা যায়নি');
      }
    } finally {
      setSavingSpend(false);
    }
  };

  const handleDeleteDailySpend = async (id: string) => {
    const res = await apiFetch('/admin/profit/daily-spends/' + encodeURIComponent(id), { method: 'DELETE' });
    if (res.ok) {
      flash('🗑️ অ্যাড খরচ এন্ট্রি ডিলিট করা হয়েছে');
      loadReport();
    }
  };

  const handleSaveSettings = async () => {
    if (!psDraft) return;
    setSavingSettings(true);
    try {
      const res = await apiFetch('/admin/profit/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...psDraft,
          usdToBdtRate: Number(usdRateDraft) || 122,
        }),
      });
      if (res.ok) {
        flash('✅ Profit, Cost & CEO WhatsApp সেটিংস সেভ হয়েছে!');
        setShowSettings(false);
        loadReport();
      } else {
        const d = await res.json().catch(() => ({}));
        flash('⚠️ ' + (d.error || 'শুধুমাত্র Owner এই সেটিংস পরিবর্তন করতে পারবেন'));
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSyncAds = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch('/admin/campaign-analytics/sync-all', {
        method: 'POST',
        body: JSON.stringify({ range: range === 'custom' ? '30d' : range, from: fromDate, to: toDate }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok) {
        flash(`✅ Sync সম্পন্ন: Meta ${d.metaSynced || 0}, TikTok ${d.tiktokSynced || 0} এন্ট্রি আপডেট হয়েছে`);
        loadReport();
      } else {
        flash('⚠️ ' + (d.error || 'Sync ব্যর্থ হয়েছে'));
      }
    } finally {
      setSyncing(false);
    }
  };

  const handleSendDigestNow = async () => {
    setSendingDigest(true);
    try {
      const res = await apiFetch('/admin/profit/send-digest-now', {
        method: 'POST',
        body: JSON.stringify({ range: range === 'this_month' ? 'this_month' : 'today' }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.ok) {
        flash(`✅ Owner WhatsApp (${d.phone || ''})-এ Real P&L রিপোর্ট পাঠানো হয়েছে!`);
      } else {
        flash('⚠️ ' + (d.error || 'Owner WhatsApp কনফিগার করা নেই'));
      }
    } finally {
      setSendingDigest(false);
    }
  };

  const exportFullPnlCsv = () => {
    if (!report) return;
    const sum = report.summary || {};
    const lines: string[] = [];
    lines.push('SECTION,NAME,ORDERS,DELIVERED,IN_TRANSIT,RETURNED,BUYING_COST_BDT,REVENUE_BDT,COGS_BDT,AD_SPEND_BDT,COURIER_RETURN_LOSS_BDT,REALIZED_PROFIT_BDT,EXPECTED_PROFIT_BDT,BREAK_EVEN_CPA,VERDICT');
    lines.push(`SUMMARY,"Store Total (${report.bounds?.start || 'All'} to ${report.bounds?.end || 'All'})",${sum.totalOrders || 0},${sum.deliveredOrders || 0},${(sum.confirmedOrders || 0) + (sum.shippedOrders || 0)},${sum.returnedOrders || 0},,${sum.totalDeliveredSales || 0},${sum.deliveredCogs || 0},${sum.totalAdSpend || 0},${(sum.totalCourierAndReturnLoss || 0) + (sum.deliveredPackaging || 0)},${sum.realizedOrderProfit || 0},${sum.expectedOrderProfit || 0},,"FinalNet:${sum.finalNetProfit || 0}"`);
    for (const p of report.products || []) {
      lines.push(`PRODUCT,"${String(p.productName || '').replace(/"/g, '""')}",${p.orders},${p.delivered},${p.inTransit},${p.returned},${p.buyingCost},${p.deliveredSales},${p.deliveredCogs},${p.adSpend},${p.courierAndReturnLoss + p.packagingCost},${p.realizedProfit},${p.expectedProfit},${p.breakEvenCpa},${p.verdict}`);
    }
    for (const c of report.campaigns || []) {
      lines.push(`CAMPAIGN,"${String(c.campaign || '').replace(/"/g, '""')}",${c.totalOrders},${c.delivered},${c.confirmed + c.shipped},${c.returned},,${c.deliveredSales},${c.deliveredCogs},${c.adSpend},${c.courierAndReturnLoss + c.packagingCost},${c.realizedProfit},${c.expectedProfit},${c.breakEvenCpa},${c.verdict}`);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `real-profit-loss-${report.bounds?.start || range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sum = report?.summary || {};
  const usdRateNow = Number(report?.adsConfig?.usdToBdtRate || 122);
  const vatPctNow = Number(report?.profitSettings?.adVatOrCardFeePct || 0);
  const previewBdt = Number(spUsd) > 0 ? Math.round(Number(spUsd) * usdRateNow * (1 + vatPctNow / 100)) : 0;

  const renderVerdict = (v: string) => {
    if (v === 'scale') {
      return <span style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(16,185,129,0.16)', color: '#34d399', border: '1px solid rgba(16,185,129,0.35)' }}>🟢 Scale (লাভজনক)</span>;
    }
    if (v === 'kill') {
      return <span style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(239,68,68,0.16)', color: '#f87171', border: '1px solid rgba(239,68,68,0.35)' }}>🔴 Loss Alert</span>;
    }
    if (v === 'missing_cost') {
      return <span style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(245,158,11,0.16)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.35)' }}>⚠️ কেনা দাম দিন</span>;
    }
    return <span style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(250,204,21,0.12)', color: '#fde047', border: '1px solid rgba(250,204,21,0.3)' }}>🟡 Watch</span>;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* TOP TOOLBAR */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, background: '#131020', border: '1px solid rgba(139,92,246,0.22)', borderRadius: 14, padding: '14px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {([
            ['today', 'Today'],
            ['yesterday', 'Yesterday'],
            ['7d', '7 Days'],
            ['30d', '30 Days'],
            ['this_month', 'This Month'],
            ['all', 'All Time'],
            ['custom', 'Custom Date'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setRange(k)}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                border: range === k ? '1px solid rgba(167,139,250,0.65)' : '1px solid rgba(255,255,255,0.08)',
                background: range === k ? 'linear-gradient(135deg, #7c3aed, #6d28d9)' : '#1b172e',
                color: range === k ? '#fff' : '#cbd5e1',
              }}
            >
              {lbl}
            </button>
          ))}
          {range === 'custom' && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 4 }}>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} style={{ padding: '5px 8px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.14)', fontSize: 12 }} />
              <span style={{ color: '#94a3b8', fontSize: 12 }}>→</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} style={{ padding: '5px 8px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.14)', fontSize: 12 }} />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button onClick={handleSyncAds} disabled={syncing} style={{ padding: '7px 12px', borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'rgba(59,130,246,0.16)', color: '#93c5fd', border: '1px solid rgba(59,130,246,0.35)' }}>
            {syncing ? '⏳ Syncing...' : '🔄 Sync Meta / TikTok'}
          </button>
          {onOpenAdsConfig && (
            <button onClick={onOpenAdsConfig} style={{ padding: '7px 12px', borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer', background: '#1b172e', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.1)' }}>
              🔌 Ad Accounts
            </button>
          )}
          <button onClick={handleSendDigestNow} disabled={sendingDigest} style={{ padding: '7px 12px', borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'rgba(16,185,129,0.16)', color: '#6ee7b7', border: '1px solid rgba(16,185,129,0.35)' }}>
            {sendingDigest ? '⏳ Sending...' : '📲 Send Owner WA Report'}
          </button>
          <button onClick={() => setShowSettings(!showSettings)} style={{ padding: '7px 12px', borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer', background: showSettings ? '#7c3aed' : '#1b172e', color: '#fff', border: '1px solid rgba(139,92,246,0.4)' }}>
            ⚙️ Cost & CEO Settings
          </button>
          <button onClick={exportFullPnlCsv} style={{ padding: '7px 12px', borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: 'pointer', background: '#1b172e', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.1)' }}>
            📥 Export P&L CSV
          </button>
        </div>
      </div>

      {toast && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(139,92,246,0.18)', border: '1px solid rgba(167,139,250,0.45)', color: '#f5f3ff', fontSize: 13, fontWeight: 600 }}>
          {toast}
        </div>
      )}

      {/* COST & CEO WHATSAPP SETTINGS DRAWER */}
      {showSettings && psDraft && (
        <div style={{ background: '#141122', border: '1px solid rgba(139,92,246,0.4)', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ color: '#fff', fontSize: 15 }}>⚙️ Real Profit, Cost & Saika CEO WhatsApp Settings (Owner Only)</strong>
              <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                একবার সেট করে রাখলেই Free Delivery কুরিয়ার খরচ, রিটার্ন লস, প্যাকেজিং ও Owner WhatsApp অটো-প্রম্পট নির্ভুলভাবে চলবে।
              </div>
            </div>
            <button onClick={() => setShowSettings(false)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: 18, cursor: 'pointer' }}>✕</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: 12 }}>
            {[
              ['ডলার রেট (৳ / USD)', usdRateDraft, (v: string) => setUsdRateDraft(v)],
              ['Ad VAT / Card Fee (%)', psDraft.adVatOrCardFeePct, (v: string) => setPsDraft({ ...psDraft, adVatOrCardFeePct: Number(v) })],
              ['প্যাকেজিং খরচ / অর্ডার (৳)', psDraft.packagingCostPerOrder, (v: string) => setPsDraft({ ...psDraft, packagingCostPerOrder: Number(v) })],
              ['কুরিয়ার চার্জ — ঢাকা (৳)', psDraft.courierInsideDhaka, (v: string) => setPsDraft({ ...psDraft, courierInsideDhaka: Number(v) })],
              ['কুরিয়ার চার্জ — ঢাকার বাইরে (৳)', psDraft.courierOutsideDhaka, (v: string) => setPsDraft({ ...psDraft, courierOutsideDhaka: Number(v) })],
              ['COD চার্জ (%)', psDraft.codFeePct, (v: string) => setPsDraft({ ...psDraft, codFeePct: Number(v) })],
              ['রিটার্ন লস — ঢাকা (৳)', psDraft.returnFeeInsideDhaka, (v: string) => setPsDraft({ ...psDraft, returnFeeInsideDhaka: Number(v) })],
              ['রিটার্ন লস — ঢাকার বাইরে (৳)', psDraft.returnFeeOutsideDhaka, (v: string) => setPsDraft({ ...psDraft, returnFeeOutsideDhaka: Number(v) })],
              ['মাসিক ফিক্সড খরচ / অফিস ভাড়া (৳)', psDraft.monthlyFixedOverhead, (v: string) => setPsDraft({ ...psDraft, monthlyFixedOverhead: Number(v) })],
              ['Ad Burn Alert লিমিট (৳)', psDraft.burnAlertThresholdBdt, (v: string) => setPsDraft({ ...psDraft, burnAlertThresholdBdt: Number(v) })],
            ].map(([label, val, onCh]: any) => (
              <label key={label} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#cbd5e1' }}>
                <span>{label}</span>
                <input
                  type="number"
                  value={val}
                  onChange={(e) => onCh(e.target.value)}
                  style={{ padding: '7px 10px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)', fontSize: 13 }}
                />
              </label>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, paddingTop: 6, borderTop: '1px solid rgba(255,255,255,0.08)', fontSize: 12.5, color: '#e2e8f0' }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!psDraft.includeStaffSalaries} onChange={(e) => setPsDraft({ ...psDraft, includeStaffSalaries: e.target.checked })} />
              <span>Final Net Profit-এ স্টাফ স্যালারি বাদ দাও</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!psDraft.missingCostPromptEnabled} onChange={(e) => setPsDraft({ ...psDraft, missingCostPromptEnabled: e.target.checked })} />
              <span>কেনা দাম না থাকলে Owner WA-এ জিজ্ঞেস করবে</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!psDraft.weeklyDollarCheckEnabled} onChange={(e) => setPsDraft({ ...psDraft, weeklyDollarCheckEnabled: e.target.checked })} />
              <span>সপ্তাহে ১ বার ডলার রেট চেক</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!psDraft.nightlyDigestEnabled} onChange={(e) => setPsDraft({ ...psDraft, nightlyDigestEnabled: e.target.checked })} />
              <span>রাত ১১:৩০-এ CEO P&L রিপোর্ট</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#fcd34d' }}>
              <input type="checkbox" checked={!!psDraft.allowHrCostEntry} onChange={(e) => setPsDraft({ ...psDraft, allowHrCostEntry: e.target.checked })} />
              <span>🔒 HR/Manager-কে শুধু কেনা দাম/ডলার রেট এন্ট্রির অনুমতি দাও (নিট লাভ লুকানো থাকবে)</span>
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button onClick={() => setShowSettings(false)} style={{ padding: '8px 14px', borderRadius: 9, background: '#1b172e', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.1)', cursor: 'pointer' }}>Cancel</button>
            <button onClick={handleSaveSettings} disabled={savingSettings} style={{ padding: '8px 18px', borderRadius: 9, background: 'linear-gradient(135deg, #7c3aed, #6d28d9)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
              {savingSettings ? 'Saving...' : '💾 Save Settings'}
            </button>
          </div>
        </div>
      )}

      {/* 6 CRISP 5-SECOND KPI CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 12 }}>
        <div style={{ background: '#141122', border: `1px solid ${(sum.realizedOrderProfit || 0) >= 0 ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.4)'}`, borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>Confirmed Cash Profit (Delivered)</div>
          <div style={{ fontSize: 23, fontWeight: 800, color: (sum.realizedOrderProfit || 0) >= 0 ? '#34d399' : '#f87171', marginTop: 4 }}>
            {loading && !report ? '...' : fmtTk(sum.realizedOrderProfit)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
            Delivered: {sum.deliveredOrders || 0} ({fmtTk(sum.totalDeliveredSales)})
          </div>
        </div>

        <div style={{ background: '#141122', border: '1px solid rgba(139,92,246,0.35)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>Expected Profit (রাস্তার অর্ডারসহ)</div>
          <div style={{ fontSize: 23, fontWeight: 800, color: (sum.expectedOrderProfit || 0) >= 0 ? '#c4b5fd' : '#fb7185', marginTop: 4 }}>
            {loading && !report ? '...' : fmtTk(sum.expectedOrderProfit)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
            In-Transit: {(sum.confirmedOrders || 0) + (sum.shippedOrders || 0)} · Est. Delivery Rate {report?.storeDeliveryRatePct || 85}%
          </div>
        </div>

        <div style={{ background: '#141122', border: '1px solid rgba(56,189,248,0.3)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>Final Net Profit (স্যালারি/খরচ বাদে)</div>
          <div style={{ fontSize: 23, fontWeight: 800, color: (sum.finalNetProfit || 0) >= 0 ? '#38bdf8' : '#f87171', marginTop: 4 }}>
            {loading && !report ? '...' : fmtTk(sum.finalNetProfit)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
            Prorated Overhead + Salary: {fmtTk(sum.proratedFixedCost)}
          </div>
        </div>

        <div style={{ background: '#141122', border: '1px solid rgba(251,146,60,0.32)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>Total Ad Spend (Date-Matched)</div>
          <div style={{ fontSize: 23, fontWeight: 800, color: '#fb923c', marginTop: 4 }}>
            {loading && !report ? '...' : fmtTk(sum.totalAdSpend)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
            ${sum.totalAdSpendUsd || 0} · Rate ৳{usdRateNow}{vatPctNow > 0 ? ` + ${vatPctNow}% fee` : ''} · ROAS {sum.overallRoas ?? '—'}x
          </div>
        </div>

        <div style={{ background: '#141122', border: '1px solid rgba(244,63,94,0.28)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>COGS + Courier + Return Loss</div>
          <div style={{ fontSize: 21, fontWeight: 800, color: '#fda4af', marginTop: 4 }}>
            {loading && !report ? '...' : fmtTk((sum.deliveredCogs || 0) + (sum.totalCourierAndReturnLoss || 0) + (sum.deliveredPackaging || 0))}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
            COGS {fmtTk(sum.deliveredCogs)} · Ret/Loss {fmtTk((sum.returnLossTotal || 0) + (sum.lostParcelLossTotal || 0))} · FreeDel {fmtTk(sum.freeDeliveryHiddenCost)}
          </div>
        </div>

        <div style={{ background: '#141122', border: '1px solid rgba(250,204,21,0.28)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>Courier Pending Cash (পাওনা)</div>
          <div style={{ fontSize: 23, fontWeight: 800, color: '#fde047', marginTop: 4 }}>
            {loading && !report ? '...' : fmtTk(sum.courierPendingCash)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
            Received in Hand: {fmtTk(sum.courierReconciledCash)}
          </div>
        </div>
      </div>

      {/* MISSING BUYING COST WARNING BANNER */}
      {(report?.missingCostProducts || []).length > 0 && (
        <div style={{ padding: '12px 16px', borderRadius: 12, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.4)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ fontSize: 13, color: '#fde68a' }}>
            ⚠️ <strong>{report.missingCostProducts.length}টি প্রোডাক্টের কেনা দাম (Buying Cost) সেট করা নেই:</strong>{' '}
            {report.missingCostProducts.slice(0, 4).map((m: any) => m.productName).join(', ')}। নিচে ১-ক্লিকে কেনা দাম বসিয়ে দিন (অথবা সাইকার হোয়াটসঅ্যাপ মেসেজে রিপ্লাই দিন)।
          </div>
          <button onClick={() => setSubTab('products')} style={{ padding: '6px 12px', borderRadius: 8, background: '#d97706', color: '#fff', border: 'none', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
            কেনা দাম বসান →
          </button>
        </div>
      )}

      {/* SUB-TABS */}
      <div style={{ display: 'flex', gap: 8, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 10, flexWrap: 'wrap' }}>
        {([
          ['products', `📦 Product-Wise Real P&L (${(report?.products || []).length})`],
          ['campaigns', `🎯 Campaign-Wise ROI (${(report?.campaigns || []).length})`],
          ['daily_spend', `💸 Daily Ad Spend Ledger (${(report?.dailySpends || []).length})`],
          ['courier_finance', '🏦 Courier Balance & Withdrawals (Owner)'],
        ] as const).map(([k, lbl]) => (
          <button
            key={k}
            onClick={() => setSubTab(k)}
            style={{
              padding: '8px 16px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              border: subTab === k ? '1px solid rgba(167,139,250,0.6)' : '1px solid rgba(255,255,255,0.08)',
              background: subTab === k ? 'rgba(139,92,246,0.22)' : '#141122',
              color: subTab === k ? '#fff' : '#94a3b8',
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: PRODUCT-WISE REAL P&L */}
      {subTab === 'products' && (
        <div style={{ background: '#131020', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#1a152e', color: '#94a3b8', textAlign: 'left' }}>
                <th style={{ padding: '11px 14px' }}>Product</th>
                <th style={{ padding: '11px 10px' }}>Buying Cost (1-Click Edit)</th>
                <th style={{ padding: '11px 10px' }}>Orders (Del / Ship / Ret)</th>
                <th style={{ padding: '11px 10px' }}>Delivered Sales</th>
                <th style={{ padding: '11px 10px' }}>Linked Ad Spend</th>
                <th style={{ padding: '11px 10px' }}>COGS + Loss</th>
                <th style={{ padding: '11px 10px' }}>Confirmed Profit</th>
                <th style={{ padding: '11px 10px' }}>Expected Profit</th>
                <th style={{ padding: '11px 10px' }}>Break-Even CPA</th>
                <th style={{ padding: '11px 14px' }}>Verdict</th>
              </tr>
            </thead>
            <tbody>
              {(report?.products || []).length === 0 ? (
                <tr><td colSpan={10} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>এই তারিখে কোনো অর্ডার পাওয়া যায়নি।</td></tr>
              ) : (
                (report.products || []).map((p: any) => (
                  <tr key={p.productId} style={{ borderTop: '1px solid rgba(255,255,255,0.06)', background: p.missingCost ? 'rgba(245,158,11,0.05)' : 'transparent' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc', maxWidth: 230 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                        {p.image && <img src={p.image} alt="" style={{ width: 32, height: 32, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }} />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.productName}</span>
                      </div>
                    </td>
                    <td style={{ padding: '10px' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <input
                          type="number"
                          value={costDrafts[p.productId] ?? String(p.buyingCost || 0)}
                          onChange={(e) => setCostDrafts({ ...costDrafts, [p.productId]: e.target.value })}
                          style={{
                            width: 78,
                            padding: '5px 7px',
                            borderRadius: 7,
                            background: '#0d0b17',
                            color: '#fff',
                            border: p.missingCost ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.14)',
                            fontSize: 12.5,
                          }}
                        />
                        <button
                          onClick={() => handleSaveProductCost(p)}
                          disabled={savingCostId === p.productId}
                          style={{ padding: '5px 9px', borderRadius: 7, background: '#7c3aed', color: '#fff', border: 'none', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                        >
                          {savingCostId === p.productId ? '...' : 'Save'}
                        </button>
                      </div>
                    </td>
                    <td style={{ padding: '10px', color: '#cbd5e1' }}>
                      <strong>{p.orders}</strong> <span style={{ color: '#64748b' }}>({p.delivered} / {p.inTransit} / {p.returned})</span>
                    </td>
                    <td style={{ padding: '10px', color: '#e2e8f0', fontWeight: 600 }}>{fmtTk(p.deliveredSales)}</td>
                    <td style={{ padding: '10px', color: '#fb923c', fontWeight: 600 }}>{fmtTk(p.adSpend)}</td>
                    <td style={{ padding: '10px', color: '#fda4af' }}>{fmtTk(p.deliveredCogs + p.courierAndReturnLoss + p.packagingCost)}</td>
                    <td style={{ padding: '10px', fontWeight: 800, color: p.realizedProfit >= 0 ? '#34d399' : '#f87171' }}>{fmtTk(p.realizedProfit)}</td>
                    <td style={{ padding: '10px', fontWeight: 800, color: p.expectedProfit >= 0 ? '#c4b5fd' : '#fb7185' }}>{fmtTk(p.expectedProfit)}</td>
                    <td style={{ padding: '10px', color: '#93c5fd', fontWeight: 700 }}>{p.breakEvenCpa > 0 ? fmtTk(p.breakEvenCpa) : '—'}</td>
                    <td style={{ padding: '10px 14px' }}>{renderVerdict(p.verdict)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: CAMPAIGN-WISE ROI */}
      {subTab === 'campaigns' && (
        <div style={{ background: '#131020', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#1a152e', color: '#94a3b8', textAlign: 'left' }}>
                <th style={{ padding: '11px 14px' }}>Campaign</th>
                <th style={{ padding: '11px 10px' }}>Orders (Del / Ret)</th>
                <th style={{ padding: '11px 10px' }}>Ad Spend (BDT / $)</th>
                <th style={{ padding: '11px 10px' }}>CPA vs Break-Even</th>
                <th style={{ padding: '11px 10px' }}>ROAS</th>
                <th style={{ padding: '11px 10px' }}>Confirmed Profit</th>
                <th style={{ padding: '11px 10px' }}>Expected Profit</th>
                <th style={{ padding: '11px 14px' }}>Action / Verdict</th>
              </tr>
            </thead>
            <tbody>
              {(report?.campaigns || []).length === 0 ? (
                <tr><td colSpan={8} style={{ padding: 28, textAlign: 'center', color: '#64748b' }}>এই তারিখে কোনো ক্যাম্পেইন ডেটা নেই।</td></tr>
              ) : (
                (report.campaigns || []).map((c: any) => (
                  <tr key={c.campaign} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                    <td style={{ padding: '10px 14px', fontWeight: 700, color: '#f8fafc' }}>
                      <div>{c.campaign}</div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>{c.channel}</div>
                    </td>
                    <td style={{ padding: '10px', color: '#cbd5e1' }}>
                      <strong>{c.totalOrders}</strong> <span style={{ color: '#64748b' }}>({c.delivered} del / {c.returned} ret)</span>
                    </td>
                    <td style={{ padding: '10px', color: '#fb923c', fontWeight: 700 }}>
                      {fmtTk(c.adSpend)} {c.spendUsd > 0 && <span style={{ color: '#94a3b8', fontSize: 11 }}>(${c.spendUsd})</span>}
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span style={{ color: '#f8fafc', fontWeight: 700 }}>{c.costPerOrder > 0 ? fmtTk(c.costPerOrder) : '—'}</span>
                      <span style={{ color: '#64748b', fontSize: 11 }}> / BE: {c.breakEvenCpa > 0 ? fmtTk(c.breakEvenCpa) : '—'}</span>
                    </td>
                    <td style={{ padding: '10px', color: '#93c5fd', fontWeight: 700 }}>
                      {c.roas != null ? `${c.roas}x` : '—'}
                      {c.breakEvenRoas != null && <span style={{ color: '#64748b', fontSize: 11 }}> (BE {c.breakEvenRoas}x)</span>}
                    </td>
                    <td style={{ padding: '10px', fontWeight: 800, color: c.realizedProfit >= 0 ? '#34d399' : '#f87171' }}>{fmtTk(c.realizedProfit)}</td>
                    <td style={{ padding: '10px', fontWeight: 800, color: c.expectedProfit >= 0 ? '#c4b5fd' : '#fb7185' }}>{fmtTk(c.expectedProfit)}</td>
                    <td style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      {renderVerdict(c.verdict)}
                      {onViewOrders && !c.isDirect && (
                        <button onClick={() => onViewOrders(c.campaign)} style={{ padding: '4px 8px', borderRadius: 6, background: '#1b172e', color: '#cbd5e1', border: '1px solid rgba(255,255,255,0.1)', fontSize: 11, cursor: 'pointer' }}>
                          Orders
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: DAILY AD SPEND LEDGER */}
      {subTab === 'daily_spend' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <form onSubmit={handleAddDailySpend} style={{ background: '#141122', border: '1px solid rgba(139,92,246,0.32)', borderRadius: 14, padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, alignItems: 'end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>তারিখ (Date)</span>
              <input type="date" value={spDate} onChange={(e) => setSpDate(e.target.value)} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12.5 }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Platform</span>
              <select value={spPlatform} onChange={(e) => setSpPlatform(e.target.value as any)} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12.5 }}>
                <option value="meta">📘 Meta (FB/IG)</option>
                <option value="tiktok">🎵 TikTok Ads</option>
                <option value="google">🔍 Google Ads</option>
                <option value="manual">💵 Manual Boost</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Linked Product (প্রোডাক্ট)</span>
              <select value={spProductId} onChange={(e) => setSpProductId(e.target.value)} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12.5 }}>
                <option value="">-- General / All --</option>
                {catalogProducts.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Campaign Name</span>
              <input type="text" placeholder="e.g. Love Forever Video 1" value={spCampaign} onChange={(e) => setSpCampaign(e.target.value)} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12.5 }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Spend (USD $) {previewBdt > 0 ? `→ ${fmtTk(previewBdt)}` : ''}</span>
              <input type="number" step="0.01" placeholder="e.g. 25" value={spUsd} onChange={(e) => { setSpUsd(e.target.value); if (e.target.value) setSpBdt(''); }} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12.5 }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>অথবা Direct BDT (৳)</span>
              <input type="number" placeholder="e.g. 3000" value={spBdt} onChange={(e) => { setSpBdt(e.target.value); if (e.target.value) setSpUsd(''); }} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)', fontSize: 12.5 }} />
            </label>
            <button type="submit" disabled={savingSpend} style={{ height: 36, borderRadius: 9, background: 'linear-gradient(135deg, #7c3aed, #6d28d9)', color: '#fff', border: 'none', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
              {savingSpend ? 'Saving...' : '+ Add Daily Spend'}
            </button>
          </form>

          <div style={{ background: '#131020', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: '#1a152e', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '10px 14px' }}>Date</th>
                  <th style={{ padding: '10px' }}>Platform</th>
                  <th style={{ padding: '10px' }}>Campaign</th>
                  <th style={{ padding: '10px' }}>Linked Product</th>
                  <th style={{ padding: '10px' }}>USD ($)</th>
                  <th style={{ padding: '10px' }}>Rate / VAT</th>
                  <th style={{ padding: '10px' }}>Total BDT (৳)</th>
                  <th style={{ padding: '10px 14px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {(report?.dailySpends || []).length === 0 ? (
                  <tr><td colSpan={8} style={{ padding: 26, textAlign: 'center', color: '#64748b' }}>এই তারিখে কোনো Daily Ad Spend এন্ট্রি নেই। উপরে থেকে যোগ করুন অথবা Meta/TikTok Sync করুন।</td></tr>
                ) : (
                  (report.dailySpends || []).map((s: any) => (
                    <tr key={s.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '9px 14px', color: '#e2e8f0', fontWeight: 600 }}>{s.date}</td>
                      <td style={{ padding: '9px 10px', textTransform: 'uppercase', fontSize: 11, fontWeight: 700, color: '#c4b5fd' }}>{s.platform}</td>
                      <td style={{ padding: '9px 10px', color: '#f8fafc', fontWeight: 600 }}>{s.campaign}</td>
                      <td style={{ padding: '9px 10px', color: '#94a3b8' }}>{s.productName || '—'}</td>
                      <td style={{ padding: '9px 10px', color: '#cbd5e1' }}>${Number(s.spendUsd || 0).toFixed(2)}</td>
                      <td style={{ padding: '9px 10px', color: '#64748b', fontSize: 11.5 }}>৳{s.usdRate}{s.vatPct > 0 ? ` +${s.vatPct}%` : ''}</td>
                      <td style={{ padding: '9px 10px', color: '#fb923c', fontWeight: 800 }}>{fmtTk(s.spendBdt)}</td>
                      <td style={{ padding: '9px 14px' }}>
                        <button onClick={() => handleDeleteDailySpend(s.id)} style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.14)', color: '#f87171', border: '1px solid rgba(239,68,68,0.3)', fontSize: 11, cursor: 'pointer' }}>
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* TAB 4: OWNER COURIER FINANCE HUB */}
      {subTab === 'courier_finance' && <CourierFinanceHub />}
    </div>
  );
}
