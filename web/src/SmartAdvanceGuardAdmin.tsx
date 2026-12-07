import { useEffect, useState } from 'react';
import type { AdvanceGuardSettings } from './api';

type Props = {
  aFetch: (url: string, opts?: RequestInit) => Promise<Response>;
};

const DEFAULT_AG: AdvanceGuardSettings = {
  enabled: false,
  safeRate: 75,
  highRiskRate: 40,
  minParcels: 2,
  defaultAdvanceInside: 80,
  defaultAdvanceOutside: 120,
  highRiskMode: 'percent',
  highRiskPercent: 20,
  highRiskFixed: 250,
  autoTrustLocalDelivered: true,
  flagLocalCancelled: true,
  highValueThreshold: 0,
  bkashNumber: '',
  bkashType: 'Personal',
  nagadNumber: '',
  nagadType: 'Personal',
  rocketNumber: '',
  rocketType: 'Personal',
  paymentNoteBn: 'আপনার অর্ডারটি নিশ্চিত করতে শুধুমাত্র অগ্রিম টাকা নিচের নম্বরে পাঠিয়ে TrxID দিন। বাকি টাকা পণ্য হাতে পেয়ে কুরিয়ারকে দিবেন।',
  paymentNoteEn: 'Please send the advance amount to confirm your order. Pay the remaining balance Cash on Delivery.',
  whatsappFollowupEnabled: true,
  whatsappFollowupMinutes: 5,
  webhookSecret: '',
};

export function SmartAdvanceGuardAdmin({ aFetch }: Props) {
  const [ag, setAg] = useState<AdvanceGuardSettings>(DEFAULT_AG);
  const [stats, setStats] = useState<any>(null);
  const [smsLogs, setSmsLogs] = useState<any[]>([]);
  const [awaitingOrders, setAwaitingOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [actionBusy, setActionBusy] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  const loadData = async () => {
    try {
      const r = await aFetch('/admin/advance-guard/stats');
      const d = await r.json();
      if (r.ok && d) {
        setAg({ ...DEFAULT_AG, ...(d.config || {}) });
        setStats(d.stats || null);
        setSmsLogs(Array.isArray(d.recentSmsLogs) ? d.recentSmsLogs : []);
        setAwaitingOrders(Array.isArray(d.awaitingOrders) ? d.awaitingOrders : []);
      }
    } catch {}
    finally { setLoading(false); }
  };

  useEffect(() => { loadData(); }, []);

  const setField = <K extends keyof AdvanceGuardSettings>(k: K, v: AdvanceGuardSettings[K]) => {
    setAg((prev) => ({ ...prev, [k]: v }));
  };

  const saveConfig = async () => {
    setSaving(true);
    setSavedMsg('');
    setErrMsg('');
    try {
      if (ag.enabled && !ag.bkashNumber.trim() && !ag.nagadNumber.trim() && !ag.rocketNumber.trim() && ag.highRiskMode !== 'block') {
        setErrMsg('চালু করার আগে অন্তত একটি bKash / Nagad / Rocket নম্বর দিন।');
        setSaving(false);
        return;
      }
      const latestRes = await aFetch('/settings');
      const latest = await latestRes.json();
      const putRes = await aFetch('/settings', {
        method: 'PUT',
        body: JSON.stringify({ ...latest, advanceGuard: ag }),
      });
      if (!putRes.ok) {
        const err = await putRes.json().catch(() => ({}));
        throw new Error(err.error || 'Failed to save settings');
      }
      setSavedMsg('সেভ হয়েছে ✓');
      await loadData();
      setTimeout(() => setSavedMsg(''), 2600);
    } catch (e: any) {
      setErrMsg(e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleOrderAction = async (orderId: string, action: 'verify' | 'waive' | 'reject') => {
    setActionBusy(orderId + action);
    try {
      const r = await aFetch(`/admin/orders/${encodeURIComponent(orderId)}/verify-advance`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      if (r.ok) await loadData();
    } catch {}
    finally { setActionBusy(''); }
  };

  const webhookUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/api/payment-sms/ingest`
    : '/api/payment-sms/ingest';

  const copyWebhook = async () => {
    const text = `${webhookUrl}?secret=${ag.webhookSecret || ''}`;
    try { await navigator.clipboard.writeText(text); } catch {}
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  };

  if (loading) return null;

  return (
    <div
      className="sa-card"
      style={{
        padding: 22,
        marginBottom: 22,
        border: '1px solid rgba(180, 142, 76, 0.45)',
        background: 'linear-gradient(180deg, rgba(180, 142, 76, 0.08) 0%, rgba(15, 23, 42, 0.65) 100%)',
      }}
    >
      {/* Header + Master Toggle */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingBottom: 14, marginBottom: 18, borderBottom: '1px solid rgba(255,255,255,0.09)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 24 }}>⚡</span>
          <div>
            <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 800, color: 'var(--text)' }}>
              Smart Anti-RTO Courier % Advance Guard
            </h2>
            <p className="dim" style={{ margin: '3px 0 0', fontSize: 12.5 }}>
              কুরিয়ার ডেলিভারি % অনুযায়ী অটো অ্যাডভান্স চার্জ, VIP হোয়াইটলিস্ট, ShakilEcom অটো-SMS ভেরিফিকেশন ও WhatsApp ফলো-আপ
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <label className="sa-chk" style={{ fontWeight: 700, fontSize: 13.5, color: ag.enabled ? '#10b981' : '#f59e0b' }}>
            <input
              type="checkbox"
              checked={ag.enabled}
              onChange={(e) => setField('enabled', e.target.checked)}
            />
            {ag.enabled ? '🟢 Active (চালু)' : '⚪ Off (বন্ধ)'}
          </label>
          <button
            type="button"
            className="sa-btn primary"
            disabled={saving}
            onClick={saveConfig}
            style={{ background: '#b48e4c', borderColor: '#9a7638', color: '#14110b', fontWeight: 800 }}
          >
            {saving ? 'Saving…' : savedMsg || '💾 Save Advance Guard'}
          </button>
        </div>
      </div>

      {errMsg && (
        <div style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.4)', color: '#fca5a5', fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
          ⚠️ {errMsg}
        </div>
      )}

      {/* Live RTO Saved KPI Strip */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 20 }}>
          <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="dim" style={{ fontSize: 11.5 }}>🛡️ Risky Orders Checked</div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>{stats.totalFlagged || 0}</div>
          </div>
          <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.28)' }}>
            <div style={{ fontSize: 11.5, color: '#6ee7b7' }}>✅ Advance Verified</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#34d399', marginTop: 4 }}>{stats.verifiedCount || 0}</div>
            <div className="dim" style={{ fontSize: 11 }}>Collected: ৳{(stats.advanceCollectedTotal || 0).toLocaleString()}</div>
          </div>
          <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.28)' }}>
            <div style={{ fontSize: 11.5, color: '#fcd34d' }}>🚫 Unpaid / Fake Stopped</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#fbbf24', marginTop: 4 }}>{stats.abandonedBlockedCount || 0}</div>
          </div>
          <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(180,142,76,0.14)', border: '1px solid rgba(180,142,76,0.4)' }}>
            <div style={{ fontSize: 11.5, color: '#e6c580' }}>💰 Est. RTO Loss Saved</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#f3d48c', marginTop: 4 }}>৳{(stats.estimatedRtoSavedBdt || 0).toLocaleString()}</div>
            <div className="dim" style={{ fontSize: 11 }}>@ ৳180 avg return cost</div>
          </div>
        </div>
      )}

      {/* 3-Level Smart Zone Visual Bar */}
      <div style={{ marginBottom: 18, padding: 14, borderRadius: 12, background: 'rgba(0,0,0,0.22)', border: '1px solid rgba(255,255,255,0.07)' }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#e6c580', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          🎯 ৩-লেভেল স্মার্ট কুরিয়ার রিস্ক জোন (Courier Success %)
        </div>
        <div style={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', marginBottom: 10, background: '#1e293b' }}>
          <div style={{ width: `${ag.highRiskRate}%`, background: '#ef4444' }} title={`High Risk: < ${ag.highRiskRate}%`} />
          <div style={{ width: `${Math.max(0, ag.safeRate - ag.highRiskRate)}%`, background: '#f59e0b' }} title={`Medium Risk: ${ag.highRiskRate}% - ${ag.safeRate - 1}%`} />
          <div style={{ width: `${Math.max(0, 100 - ag.safeRate)}%`, background: '#10b981' }} title={`Safe Zone: >= ${ag.safeRate}%`} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 12 }}>
          <span style={{ color: '#fca5a5' }}>🔴 <b>0% – {Math.max(0, ag.highRiskRate - 1)}%</b>: হাই রিস্ক ({ag.highRiskMode === 'percent' ? `${ag.highRiskPercent}% অ্যাডভান্স` : ag.highRiskMode === 'fixed' ? `৳${ag.highRiskFixed} অ্যাডভান্স` : ag.highRiskMode === 'full' ? '১০০% ফুল পেমেন্ট' : 'অর্ডার ব্লক'})</span>
          <span style={{ color: '#fcd34d' }}>🟡 <b>{ag.highRiskRate}% – {Math.max(0, ag.safeRate - 1)}%</b>: ডেলিভারি চার্জ অ্যাডভান্স</span>
          <span style={{ color: '#6ee7b7' }}>🟢 <b>{ag.safeRate}% – 100%</b>: ফ্রি COD (৳০ অ্যাডভান্স)</span>
        </div>
      </div>

      {/* Threshold Inputs Grid */}
      <div className="sa-sgrid" style={{ marginBottom: 18 }}>
        <label>
          🟢 Safe Zone Min % (এর উপরে ৳০ COD)
          <input
            type="number"
            min={10}
            max={100}
            value={ag.safeRate}
            onChange={(e) => setField('safeRate', Math.max(10, Math.min(100, Number(e.target.value) || 75)))}
          />
        </label>
        <label>
          🔴 High Risk Below % (এর নিচে হাই-রিস্ক)
          <input
            type="number"
            min={0}
            max={Math.max(0, ag.safeRate - 5)}
            value={ag.highRiskRate}
            onChange={(e) => setField('highRiskRate', Math.max(0, Math.min(ag.safeRate - 5, Number(e.target.value) || 0)))}
          />
        </label>
        <label>
          📦 Min Parcels (এর নিচে নতুন কাস্টমার = ফ্রি COD)
          <input
            type="number"
            min={0}
            max={20}
            value={ag.minParcels}
            onChange={(e) => setField('minParcels', Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
          />
        </label>
        <label>
          🔴 High-Risk Action Mode
          <select
            value={ag.highRiskMode}
            onChange={(e) => setField('highRiskMode', e.target.value as any)}
          >
            <option value="percent">Partial % Advance (যেমন ২০%)</option>
            <option value="fixed">Fixed Tk Advance (যেমন ৳২৫০)</option>
            <option value="full">100% Full Advance Payment</option>
            <option value="block">Block Online Order</option>
          </select>
        </label>
        {ag.highRiskMode === 'percent' && (
          <label>
            High-Risk Advance % (মোট বিলের কত %)
            <input
              type="number"
              min={5}
              max={100}
              value={ag.highRiskPercent}
              onChange={(e) => setField('highRiskPercent', Math.max(5, Math.min(100, Number(e.target.value) || 20)))}
            />
          </label>
        )}
        {ag.highRiskMode === 'fixed' && (
          <label>
            High-Risk Fixed Amount (৳)
            <input
              type="number"
              min={50}
              max={10000}
              value={ag.highRiskFixed}
              onChange={(e) => setField('highRiskFixed', Math.max(50, Number(e.target.value) || 250))}
            />
          </label>
        )}
        <label>
          🚚 Fallback Advance (Inside Dhaka ৳ — Free Shipping হলে)
          <input
            type="number"
            min={0}
            max={5000}
            value={ag.defaultAdvanceInside}
            onChange={(e) => setField('defaultAdvanceInside', Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <label>
          🚚 Fallback Advance (Outside Dhaka ৳ — Free Shipping হলে)
          <input
            type="number"
            min={0}
            max={5000}
            value={ag.defaultAdvanceOutside}
            onChange={(e) => setField('defaultAdvanceOutside', Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <label>
          💎 High-Value Order Guard (৳ — 0 দিলে বন্ধ)
          <input
            type="number"
            min={0}
            max={500000}
            value={ag.highValueThreshold}
            onChange={(e) => setField('highValueThreshold', Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
      </div>

      {/* Smart Intelligence Toggles */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10, marginBottom: 18 }}>
        <label className="sa-chk" style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <input type="checkbox" checked={ag.autoTrustLocalDelivered} onChange={(e) => setField('autoTrustLocalDelivered', e.target.checked)} />
          <span>👑 Auto-Trust VIP Repeat Buyers (নিজস্ব Delivered কাস্টমার ৳০ COD)</span>
        </label>
        <label className="sa-chk" style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <input type="checkbox" checked={ag.flagLocalCancelled} onChange={(e) => setField('flagLocalCancelled', e.target.checked)} />
          <span>⚠️ Flag Local Store Returners (আগে রিটার্ন করলে অ্যাডভান্স)</span>
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <label className="sa-chk" style={{ margin: 0 }}>
            <input type="checkbox" checked={ag.whatsappFollowupEnabled} onChange={(e) => setField('whatsappFollowupEnabled', e.target.checked)} />
            <span>💬 Auto WhatsApp Follow-Up</span>
          </label>
          <input
            type="number"
            min={1}
            max={120}
            value={ag.whatsappFollowupMinutes}
            onChange={(e) => setField('whatsappFollowupMinutes', Math.max(1, Number(e.target.value) || 5))}
            style={{ width: 58, padding: '4px 6px' }}
          />
          <span className="dim" style={{ fontSize: 11.5 }}>মিনিট পর</span>
        </div>
      </div>

      {/* Payment Accounts (bKash / Nagad / Rocket) */}
      <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: '#e6c580', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          💳 অ্যাডভান্স রিসিভ করার bKash / Nagad / Rocket নম্বর
        </div>
        <div className="sa-sgrid">
          <label>
            bKash নম্বর
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="text" placeholder="017XXXXXXXX" value={ag.bkashNumber} onChange={(e) => setField('bkashNumber', e.target.value)} style={{ flex: 1 }} />
              <select value={ag.bkashType} onChange={(e) => setField('bkashType', e.target.value as any)} style={{ width: 105 }}>
                <option value="Personal">Personal</option>
                <option value="Merchant">Merchant</option>
                <option value="Agent">Agent</option>
              </select>
            </div>
          </label>
          <label>
            Nagad নম্বর
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="text" placeholder="017XXXXXXXX" value={ag.nagadNumber} onChange={(e) => setField('nagadNumber', e.target.value)} style={{ flex: 1 }} />
              <select value={ag.nagadType} onChange={(e) => setField('nagadType', e.target.value as any)} style={{ width: 105 }}>
                <option value="Personal">Personal</option>
                <option value="Merchant">Merchant</option>
                <option value="Agent">Agent</option>
              </select>
            </div>
          </label>
          <label>
            Rocket নম্বর (অপশনাল)
            <div style={{ display: 'flex', gap: 6 }}>
              <input type="text" placeholder="017XXXXXXXX" value={ag.rocketNumber} onChange={(e) => setField('rocketNumber', e.target.value)} style={{ flex: 1 }} />
              <select value={ag.rocketType} onChange={(e) => setField('rocketType', e.target.value as any)} style={{ width: 105 }}>
                <option value="Personal">Personal</option>
                <option value="Merchant">Merchant</option>
                <option value="Agent">Agent</option>
              </select>
            </div>
          </label>
        </div>
      </div>

      {/* Customer Polite Message */}
      <div className="sa-sgrid" style={{ marginBottom: 18 }}>
        <label>
          কাস্টমারকে দেখানোর ভদ্র মেসেজ (বাংলা)
          <textarea rows={2} value={ag.paymentNoteBn} onChange={(e) => setField('paymentNoteBn', e.target.value)} />
        </label>
        <label>
          Customer Polite Notice (English)
          <textarea rows={2} value={ag.paymentNoteEn} onChange={(e) => setField('paymentNoteEn', e.target.value)} />
        </label>
      </div>

      {/* ShakilEcom Auto-Verify Webhook Info */}
      <div style={{ padding: '12px 14px', borderRadius: 12, background: 'rgba(16,185,129,0.07)', border: '1px solid rgba(16,185,129,0.25)', marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#6ee7b7' }}>
            📱 ShakilEcom App Auto-Verify SMS Sync Connected
          </div>
          <div className="dim" style={{ fontSize: 12, marginTop: 2 }}>
            ShakilEcom অ্যাপ লগইন থাকলেই ব্যাকগ্রাউন্ডে bKash/Nagad SMS অটো সিঙ্ক হয়ে TrxID ভেরিফাই করবে। (বিকল্প SMS Forwarder URL কপি করতে ডানের বাটন চাপুন)
          </div>
        </div>
        <button type="button" className="sa-btn ghost sa-mini" onClick={copyWebhook}>
          {copiedSecret ? '✓ Webhook URL Copied' : '📋 Copy SMS Webhook URL'}
        </button>
      </div>

      {/* Awaiting / Submitted Advance Orders Queue */}
      {awaitingOrders.length > 0 && (
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fbbf24', marginBottom: 8 }}>
            ⏳ Pending / Submitted Advance Orders ({awaitingOrders.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
            {awaitingOrders.map((o) => {
              const adv = o.advance || {};
              return (
                <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '10px 12px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>
                      #{String(o.id).replace('DOT-', '')} · {o.customer?.name} ({o.customer?.phone})
                      <span style={{ marginLeft: 8, padding: '2px 7px', borderRadius: 99, fontSize: 10.5, background: adv.status === 'submitted' ? 'rgba(59,130,246,0.2)' : 'rgba(245,158,11,0.2)', color: adv.status === 'submitted' ? '#93c5fd' : '#fcd34d' }}>
                        {adv.status === 'submitted' ? `TrxID: ${adv.trxId}` : 'Awaiting Payment'}
                      </span>
                    </div>
                    <div className="dim" style={{ fontSize: 11.5, marginTop: 2 }}>
                      Total: ৳{o.total} · Advance Req: <b>৳{adv.amount || 0}</b> · Courier Rate: {adv.courierRate != null ? `${adv.courierRate}%` : 'N/A'} ({adv.totalParcels || 0} parcels)
                      {adv.whatsappFollowupSentAt ? ' · 💬 WA Sent' : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="sa-btn sa-mini" style={{ background: '#10b981', color: '#fff', borderColor: '#059669' }} disabled={!!actionBusy} onClick={() => handleOrderAction(o.id, 'verify')}>
                      ✓ Verify
                    </button>
                    <button type="button" className="sa-btn ghost sa-mini" disabled={!!actionBusy} onClick={() => handleOrderAction(o.id, 'waive')}>
                      Allow COD
                    </button>
                    <button type="button" className="sa-btn ghost sa-mini" style={{ color: '#fca5a5' }} disabled={!!actionBusy} onClick={() => handleOrderAction(o.id, 'reject')}>
                      ✕ Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Captured Payment SMS Logs */}
      {smsLogs.length > 0 && (
        <div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#6ee7b7', marginBottom: 8 }}>
            📩 Recent bKash/Nagad SMS Synced from ShakilEcom ({smsLogs.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
            {smsLogs.slice(0, 12).map((s) => (
              <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 8, background: 'rgba(255,255,255,0.025)', fontSize: 12 }}>
                <span>
                  <b>{s.sender}</b> · ৳{s.amount} · <code style={{ color: '#fcd34d' }}>{s.trxId}</code>
                  {s.senderPhone ? ` · From ${s.senderPhone}` : ''}
                </span>
                <span style={{ color: s.matchedOrderId ? '#34d399' : '#94a3b8', fontWeight: 600 }}>
                  {s.matchedOrderId ? `✓ Matched #${String(s.matchedOrderId).replace('DOT-', '')}` : 'Unmatched'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
