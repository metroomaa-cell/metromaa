import React, { useEffect, useState } from 'react';

const ADMIN_TOKEN_KEY = 'dot_admin';

async function cfFetch(path: string, opts: RequestInit = {}) {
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
  return `${v < 0 ? '-' : ''}৳${Math.abs(v).toLocaleString('en-IN')}`;
}

export default function CourierFinanceHub() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [toast, setToast] = useState('');
  const [section, setSection] = useState<'balances' | 'withdrawals' | 'returns' | 'alerts'>('balances');

  // Record Withdrawal Form
  const todayStr = new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);
  const [wDate, setWDate] = useState(todayStr);
  const [wCourier, setWCourier] = useState('Steadfast');
  const [wAmount, setWAmount] = useState('');
  const [wMethod, setWMethod] = useState('Bank Transfer');
  const [wRef, setWRef] = useState('');
  const [wNote, setWNote] = useState('');
  const [savingW, setSavingW] = useState(false);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3800);
  };

  const load = async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await cfFetch(`/admin/courier-finance/overview${refresh ? '?refresh=1' : ''}`);
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      if (res.ok) {
        const d = await res.json();
        setData(d);
        if (refresh) flash('✅ Steadfast Live Balance ও সব কুরিয়ার হিসাব আপডেট হয়েছে!');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load(true);
  }, []);

  const handleAddWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(wAmount) || 0;
    if (amt <= 0) {
      flash('⚠️ সঠিক Withdraw অ্যামাউন্ট লিখুন');
      return;
    }
    setSavingW(true);
    try {
      const res = await cfFetch('/admin/courier-finance/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          date: wDate,
          courierName: wCourier,
          amount: amt,
          method: wMethod,
          reference: wRef,
          note: wNote,
        }),
      });
      if (res.ok) {
        setWAmount('');
        setWRef('');
        setWNote('');
        flash(`✅ ${wCourier} Withdraw ${fmtTk(amt)} সেভ হয়েছে!`);
        load(false);
      }
    } finally {
      setSavingW(false);
    }
  };

  const handleDeleteWithdrawal = async (id: string) => {
    const res = await cfFetch('/admin/courier-finance/withdrawals/' + encodeURIComponent(id), { method: 'DELETE' });
    if (res.ok) {
      flash('🗑️ Withdrawal এন্ট্রি ডিলিট হয়েছে');
      load(false);
    }
  };

  const handleMarkReturnReceived = async (orderId: string) => {
    const res = await cfFetch('/admin/courier-finance/return-received', {
      method: 'POST',
      body: JSON.stringify({ orderId, received: true }),
    });
    if (res.ok) {
      flash(`✅ Order #${orderId} রিটার্ন পার্সেল অফিসে রিসিভ কনফার্ম হয়েছে!`);
      load(false);
    }
  };

  if (forbidden) {
    return (
      <div style={{ padding: 28, borderRadius: 14, background: '#141122', border: '1px solid rgba(239,68,68,0.35)', textAlign: 'center', color: '#fca5a5' }}>
        🔒 <strong>Owner Only Section:</strong> কুরিয়ার লাইভ ব্যালেন্স ও Withdraw হিস্ট্রি শুধুমাত্র Store Owner দেখতে পারবেন।
      </div>
    );
  }

  const sum = data?.summary || {};
  const liveBalances = data?.liveBalances || [];
  const comparison = data?.comparison || [];
  const withdrawals = data?.withdrawals || [];
  const stuckParcels = data?.stuckParcels || [];
  const cashMismatches = data?.cashMismatches || [];
  const pendingReturns = data?.pendingReturnHandovers || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* HEADER BAR */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, background: '#141122', border: '1px solid rgba(16,185,129,0.28)', borderRadius: 14, padding: '14px 18px' }}>
        <div>
          <strong style={{ color: '#fff', fontSize: 15.5 }}>🏦 Owner Courier Finance Hub — Live Balance, Withdrawals & Parcel Safety</strong>
          <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
            Steadfast লাইভ ব্যালেন্স + Pathao/RedX আসল চার্জ, Withdraw হিস্ট্রি, রিটার্ন হ্যান্ডওভার চেক, ও ৫+ দিন আটকে থাকা পার্সেল অ্যালার্ট
          </div>
        </div>
        <button
          onClick={() => load(true)}
          disabled={refreshing}
          style={{ padding: '8px 14px', borderRadius: 9, background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', border: 'none', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
        >
          {refreshing ? '⏳ Checking Live API...' : '🔄 Refresh Live Courier Balances'}
        </button>
      </div>

      {toast && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(16,185,129,0.16)', border: '1px solid rgba(16,185,129,0.4)', color: '#d1fae5', fontSize: 13, fontWeight: 600 }}>
          {toast}
        </div>
      )}

      {/* TOP KPI STRIP */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <div style={{ background: '#141122', border: '1px solid rgba(16,185,129,0.4)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#6ee7b7', fontWeight: 700 }}>Steadfast Live API Balance</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
            {loading && !data ? '...' : fmtTk(sum.totalSteadfastLiveBalance)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>সরাসরি Steadfast API থেকে লাইভ ব্যালেন্স</div>
        </div>

        <div style={{ background: '#141122', border: '1px solid rgba(250,204,21,0.35)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#fde047', fontWeight: 700 }}>All Couriers Pending Receivable</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#fef08a', marginTop: 4 }}>
            {loading && !data ? '...' : fmtTk(sum.totalCalculatedReceivable)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Pathao + Steadfast + RedX পাওনা ক্যাশ</div>
        </div>

        <div style={{ background: '#141122', border: '1px solid rgba(56,189,248,0.35)', borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#7dd3fc', fontWeight: 700 }}>Total Recorded Withdrawals</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
            {loading && !data ? '...' : fmtTk(sum.totalWithdrawn)}
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{withdrawals.length}টি Payout / Withdraw রেকর্ড</div>
        </div>

        <div style={{ background: '#141122', border: `1px solid ${(sum.stuckParcelCount || 0) + (sum.cashMismatchCount || 0) + (sum.overdueReturnHandoverCount || 0) > 0 ? 'rgba(239,68,68,0.45)' : 'rgba(255,255,255,0.08)'}`, borderRadius: 14, padding: '14px 16px' }}>
          <div style={{ fontSize: 11.5, color: '#fda4af', fontWeight: 700 }}>Safety & Leakage Alerts</div>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f8fafc', marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span>🚨 Stuck 5+ Days: <strong style={{ color: sum.stuckParcelCount > 0 ? '#f87171' : '#34d399' }}>{sum.stuckParcelCount || 0}</strong></span>
            <span>⚠️ Cash Mismatch: <strong style={{ color: sum.cashMismatchCount > 0 ? '#fbbf24' : '#34d399' }}>{sum.cashMismatchCount || 0}</strong></span>
            <span>📦 Return Not Received: <strong style={{ color: sum.pendingReturnHandoverCount > 0 ? '#fb923c' : '#34d399' }}>{sum.pendingReturnHandoverCount || 0}</strong></span>
          </div>
        </div>
      </div>

      {/* SECTION PILLS */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {([
          ['balances', '📊 Live Balances & Courier Comparison'],
          ['withdrawals', `💳 Withdrawals & Payouts (${withdrawals.length})`],
          ['returns', `📦 Return Handover Check (${pendingReturns.length})`],
          ['alerts', `🚨 Stuck & Cash Mismatch (${stuckParcels.length + cashMismatches.length})`],
        ] as const).map(([k, lbl]) => (
          <button
            key={k}
            onClick={() => setSection(k)}
            style={{
              padding: '7px 14px',
              borderRadius: 9,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              border: section === k ? '1px solid rgba(16,185,129,0.55)' : '1px solid rgba(255,255,255,0.08)',
              background: section === k ? 'rgba(16,185,129,0.18)' : '#141122',
              color: section === k ? '#d1fae5' : '#94a3b8',
            }}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* SECTION 1: LIVE BALANCES + PERFORMANCE COMPARISON */}
      {section === 'balances' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {liveBalances.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 10 }}>
              {liveBalances.map((b: any) => (
                <div key={b.id} style={{ background: '#131020', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: '12px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: '#fff', fontSize: 13.5 }}>{b.label}</strong>
                    <span style={{ fontSize: 10.5, padding: '2px 7px', borderRadius: 999, background: b.supportsLiveApi ? 'rgba(16,185,129,0.16)' : 'rgba(148,163,184,0.14)', color: b.supportsLiveApi ? '#34d399' : '#94a3b8', fontWeight: 700 }}>
                      {b.supportsLiveApi ? 'LIVE API' : 'CALCULATED'}
                    </span>
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: b.supportsLiveApi ? '#34d399' : '#fde047', marginTop: 6 }}>
                    {b.supportsLiveApi ? (b.liveBalance != null ? fmtTk(b.liveBalance) : '—') : 'See Receivable Below'}
                  </div>
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                    {b.error ? `⚠️ ${b.error}` : b.lastCheckedAt ? `Synced: ${new Date(b.lastCheckedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}` : `${b.provider.toUpperCase()} — Per-parcel fee tracked`}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ background: '#131020', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: '#1a152e', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '11px 14px' }}>Courier</th>
                  <th style={{ padding: '11px 10px' }}>Booked</th>
                  <th style={{ padding: '11px 10px' }}>Delivered / Returned</th>
                  <th style={{ padding: '11px 10px' }}>Delivery %</th>
                  <th style={{ padding: '11px 10px' }}>Avg Days</th>
                  <th style={{ padding: '11px 10px' }}>Avg Fee</th>
                  <th style={{ padding: '11px 10px' }}>Pending Cash</th>
                  <th style={{ padding: '11px 14px' }}>Withdrawn</th>
                </tr>
              </thead>
              <tbody>
                {comparison.length === 0 ? (
                  <tr><td colSpan={8} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>এখনো কোনো কুরিয়ার বুকড অর্ডার পাওয়া যায়নি।</td></tr>
                ) : (
                  comparison.map((c: any) => (
                    <tr key={c.courierName} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 700, color: '#fff' }}>{c.courierName}</td>
                      <td style={{ padding: '10px', color: '#cbd5e1' }}>{c.totalBooked} <span style={{ color: '#64748b', fontSize: 11 }}>({c.inTransit} transit)</span></td>
                      <td style={{ padding: '10px' }}><span style={{ color: '#34d399', fontWeight: 700 }}>{c.delivered}</span> / <span style={{ color: '#f87171' }}>{c.returned}</span></td>
                      <td style={{ padding: '10px', fontWeight: 800, color: (c.deliveryRate ?? 0) >= 80 ? '#34d399' : '#fbbf24' }}>{c.deliveryRate != null ? `${c.deliveryRate}%` : '—'}</td>
                      <td style={{ padding: '10px', color: '#cbd5e1' }}>{c.avgDeliveryDays != null ? `${c.avgDeliveryDays}d` : '—'}</td>
                      <td style={{ padding: '10px', color: '#fda4af' }}>{c.avgFee > 0 ? fmtTk(c.avgFee) : '—'}</td>
                      <td style={{ padding: '10px', color: '#fde047', fontWeight: 800 }}>{fmtTk(c.pendingReceivable)}</td>
                      <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: 700 }}>{fmtTk(c.withdrawnTotal)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 2: WITHDRAWAL / PAYOUT LEDGER */}
      {section === 'withdrawals' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <form onSubmit={handleAddWithdrawal} style={{ background: '#141122', border: '1px solid rgba(56,189,248,0.32)', borderRadius: 14, padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, alignItems: 'end' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>তারিখ</span>
              <input type="date" value={wDate} onChange={(e) => setWDate(e.target.value)} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Courier</span>
              <select value={wCourier} onChange={(e) => setWCourier(e.target.value)} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)' }}>
                <option value="Steadfast">Steadfast</option>
                <option value="Pathao">Pathao</option>
                <option value="RedX">RedX</option>
                <option value="CarryBee">CarryBee</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Amount (৳)</span>
              <input type="number" placeholder="e.g. 25000" value={wAmount} onChange={(e) => setWAmount(e.target.value)} style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Method</span>
              <input type="text" value={wMethod} onChange={(e) => setWMethod(e.target.value)} placeholder="Bank / bKash / Nagad" style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)' }} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: '#94a3b8' }}>
              <span>Invoice / Ref</span>
              <input type="text" value={wRef} onChange={(e) => setWRef(e.target.value)} placeholder="Optional TrxID" style={{ padding: '7px 9px', borderRadius: 8, background: '#0d0b17', color: '#fff', border: '1px solid rgba(255,255,255,0.12)' }} />
            </label>
            <button type="submit" disabled={savingW} style={{ height: 36, borderRadius: 9, background: 'linear-gradient(135deg, #0284c7, #0369a1)', color: '#fff', border: 'none', fontWeight: 700, cursor: 'pointer' }}>
              {savingW ? 'Saving...' : '+ Record Withdrawal'}
            </button>
          </form>

          <div style={{ background: '#131020', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ background: '#1a152e', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '10px 14px' }}>Date</th>
                  <th style={{ padding: '10px' }}>Courier</th>
                  <th style={{ padding: '10px' }}>Amount</th>
                  <th style={{ padding: '10px' }}>Method / Source</th>
                  <th style={{ padding: '10px' }}>Note / Ref</th>
                  <th style={{ padding: '10px 14px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {withdrawals.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>এখনো কোনো Withdrawal রেকর্ড নেই। Steadfast ব্যালেন্স কমলে অটো এখানে যুক্ত হবে অথবা উপরে থেকে এন্ট্রি দিন।</td></tr>
                ) : (
                  withdrawals.map((w: any) => (
                    <tr key={w.id} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '9px 14px', color: '#e2e8f0', fontWeight: 600 }}>{w.date}</td>
                      <td style={{ padding: '9px 10px', color: '#fff', fontWeight: 700 }}>{w.courierName}</td>
                      <td style={{ padding: '9px 10px', color: '#38bdf8', fontWeight: 800 }}>{fmtTk(w.amount)}</td>
                      <td style={{ padding: '9px 10px', color: '#cbd5e1' }}>
                        {w.method} {w.autoDetected && <span style={{ marginLeft: 6, fontSize: 10, padding: '2px 6px', borderRadius: 999, background: 'rgba(139,92,246,0.2)', color: '#c4b5fd', fontWeight: 700 }}>🤖 Auto-Detected</span>}
                      </td>
                      <td style={{ padding: '9px 10px', color: '#94a3b8' }}>{w.reference || w.note || '—'}</td>
                      <td style={{ padding: '9px 14px' }}>
                        <button onClick={() => handleDeleteWithdrawal(w.id)} style={{ padding: '4px 8px', borderRadius: 6, background: 'rgba(239,68,68,0.14)', color: '#f87171', border: '1px solid rgba(239,68,68,0.3)', fontSize: 11, cursor: 'pointer' }}>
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

      {/* SECTION 3: RETURN PARCEL PHYSICAL HANDOVER VERIFICATION */}
      {section === 'returns' && (
        <div style={{ background: '#131020', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: '#1a152e', color: '#94a3b8', textAlign: 'left' }}>
                <th style={{ padding: '10px 14px' }}>Order / Consignment</th>
                <th style={{ padding: '10px' }}>Courier</th>
                <th style={{ padding: '10px' }}>Customer</th>
                <th style={{ padding: '10px' }}>Value</th>
                <th style={{ padding: '10px' }}>Waiting Days</th>
                <th style={{ padding: '10px 14px' }}>Physical Handover</th>
              </tr>
            </thead>
            <tbody>
              {pendingReturns.length === 0 ? (
                <tr><td colSpan={6} style={{ padding: 26, textAlign: 'center', color: '#34d399', fontWeight: 600 }}>✅ সব রিটার্ন পার্সেল অফিসে রিসিভ হয়ে গেছে! কোনো বকেয়া রিটার্ন নেই।</td></tr>
              ) : (
                pendingReturns.map((r: any) => (
                  <tr key={r.orderId} style={{ borderTop: '1px solid rgba(255,255,255,0.06)', background: r.overdue ? 'rgba(239,68,68,0.06)' : 'transparent' }}>
                    <td style={{ padding: '9px 14px', color: '#fff', fontWeight: 700 }}>#{r.orderId} <div style={{ fontSize: 11, color: '#64748b' }}>{r.consignment}</div></td>
                    <td style={{ padding: '9px 10px', color: '#cbd5e1' }}>{r.courierName}</td>
                    <td style={{ padding: '9px 10px', color: '#e2e8f0' }}>{r.customerName} <div style={{ fontSize: 11, color: '#64748b' }}>{r.phone}</div></td>
                    <td style={{ padding: '9px 10px', color: '#fb923c', fontWeight: 700 }}>{fmtTk(r.total)}</td>
                    <td style={{ padding: '9px 10px', fontWeight: 700, color: r.overdue ? '#f87171' : '#fbbf24' }}>{r.daysSinceReturn} দিন {r.overdue ? '🚨 Overdue' : ''}</td>
                    <td style={{ padding: '9px 14px' }}>
                      <button onClick={() => handleMarkReturnReceived(r.orderId)} style={{ padding: '5px 11px', borderRadius: 7, background: '#10b981', color: '#fff', border: 'none', fontWeight: 700, fontSize: 11.5, cursor: 'pointer' }}>
                        ✅ Received in Office
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* SECTION 4: STUCK PARCELS & CASH MISMATCHES */}
      {section === 'alerts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ background: '#131020', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 14, padding: 14 }}>
            <strong style={{ color: '#fde047', fontSize: 13.5 }}>⚠️ Cash Mismatch & Partial Delivery ({cashMismatches.length})</strong>
            {cashMismatches.length === 0 ? (
              <div style={{ fontSize: 12.5, color: '#34d399', marginTop: 8 }}>✅ কোনো Cash Mismatch বা আংশিক ডেলিভারি ঘাটতি পাওয়া যায়নি।</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, marginTop: 10 }}>
                <thead>
                  <tr style={{ color: '#94a3b8', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px' }}>Order</th>
                    <th style={{ padding: '6px 8px' }}>Courier</th>
                    <th style={{ padding: '6px 8px' }}>Expected</th>
                    <th style={{ padding: '6px 8px' }}>Collected</th>
                    <th style={{ padding: '6px 8px' }}>Shortfall</th>
                    <th style={{ padding: '6px 8px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {cashMismatches.map((m: any) => (
                    <tr key={m.orderId} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '7px 8px', color: '#fff', fontWeight: 700 }}>#{m.orderId}</td>
                      <td style={{ padding: '7px 8px', color: '#cbd5e1' }}>{m.courierName} ({m.consignment})</td>
                      <td style={{ padding: '7px 8px', color: '#e2e8f0' }}>{fmtTk(m.expectedAmount)}</td>
                      <td style={{ padding: '7px 8px', color: '#fbbf24', fontWeight: 700 }}>{fmtTk(m.collectedAmount)}</td>
                      <td style={{ padding: '7px 8px', color: '#f87171', fontWeight: 800 }}>-{fmtTk(m.shortfall)}</td>
                      <td style={{ padding: '7px 8px', color: '#94a3b8' }}>{m.liveStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div style={{ background: '#131020', border: '1px solid rgba(239,68,68,0.32)', borderRadius: 14, padding: 14 }}>
            <strong style={{ color: '#fca5a5', fontSize: 13.5 }}>🚨 5+ Days Stuck Parcels — Claim Window Warning ({stuckParcels.length})</strong>
            {stuckParcels.length === 0 ? (
              <div style={{ fontSize: 12.5, color: '#34d399', marginTop: 8 }}>✅ ৫+ দিন ধরে আটকে থাকা কোনো পার্সেল নেই।</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, marginTop: 10 }}>
                <thead>
                  <tr style={{ color: '#94a3b8', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px' }}>Order</th>
                    <th style={{ padding: '6px 8px' }}>Courier</th>
                    <th style={{ padding: '6px 8px' }}>Customer</th>
                    <th style={{ padding: '6px 8px' }}>Value</th>
                    <th style={{ padding: '6px 8px' }}>Stuck</th>
                    <th style={{ padding: '6px 8px' }}>Live Status / Note</th>
                  </tr>
                </thead>
                <tbody>
                  {stuckParcels.map((p: any) => (
                    <tr key={p.orderId} style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <td style={{ padding: '7px 8px', color: '#fff', fontWeight: 700 }}>#{p.orderId}</td>
                      <td style={{ padding: '7px 8px', color: '#cbd5e1' }}>{p.courierName} ({p.consignment})</td>
                      <td style={{ padding: '7px 8px', color: '#e2e8f0' }}>{p.customerName} ({p.phone})</td>
                      <td style={{ padding: '7px 8px', color: '#fb923c', fontWeight: 700 }}>{fmtTk(p.total)}</td>
                      <td style={{ padding: '7px 8px', color: '#f87171', fontWeight: 800 }}>{p.stuckDays} দিন</td>
                      <td style={{ padding: '7px 8px', color: '#94a3b8' }}>{p.liveStatus}{p.riderNote ? ` · ${p.riderNote}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
