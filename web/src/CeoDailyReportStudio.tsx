import React, { useState, useEffect, useCallback } from 'react';
import { useStoreLanguage } from './language';

function getToken(): string {
  try {
    return localStorage.getItem('dot_admin') || localStorage.getItem('dot_admin_token') || '';
  } catch {
    return '';
  }
}

async function apiReq(path: string, opts: RequestInit = {}) {
  const tok = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((opts.headers as Record<string, string>) || {}),
  };
  if (tok) {
    headers['x-admin-token'] = tok;
    headers['Authorization'] = `Bearer ${tok}`;
  }
  const r = await fetch(path, { ...opts, headers });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error || `HTTP ${r.status}`);
  return d;
}

const fmtTk = (n: number | undefined | null) => `৳${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
const fmtSec = (sec: number) => {
  const s = Math.max(0, Number(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
};

function renderWhatsAppFormattedText(raw: string) {
  return String(raw || '').split('\n').map((line, i) => {
    const parts = line.split(/(\*[^*]+\*)/g);
    return (
      <div key={i} style={{ minHeight: line.trim() ? undefined : 8 }}>
        {parts.map((seg, j) => {
          if (seg.startsWith('*') && seg.endsWith('*') && seg.length > 2) {
            return <strong key={j} style={{ color: '#f8fafc', fontWeight: 700 }}>{seg.slice(1, -1)}</strong>;
          }
          return <React.Fragment key={j}>{seg}</React.Fragment>;
        })}
      </div>
    );
  });
}

export function CeoDailyReportStudio() {
  const lang = useStoreLanguage();
  const isBn = lang === 'bn';
  const L = (en: string, bn: string) => (isBn ? bn : en);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [phone, setPhone] = useState('');
  const [waConnected, setWaConnected] = useState(false);
  const [preview, setPreview] = useState('');
  const [structured, setStructured] = useState<any>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiReq('/api/admin/staff/daily-report-preview');
      setPreview(d.preview || '');
      setStructured(d.structured || null);
      setWaConnected(Boolean(d.whatsappConnected));
      if (d.phone) setPhone((prev) => prev || d.phone);
    } catch (e: any) {
      setNotice({ ok: false, text: e?.message || 'Failed to load daily report' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleSendWhatsApp = async () => {
    setSending(true);
    setNotice(null);
    try {
      const r = await apiReq('/api/admin/staff/send-daily-report', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim() }),
      });
      setNotice({
        ok: true,
        text: L(
          `Executive briefing delivered to WhatsApp (${r.recipient})!`,
          `CEO দৈনিক রিপোর্ট আপনার WhatsApp (${r.recipient})-এ সফলভাবে পাঠানো হয়েছে!`
        ),
      });
    } catch (e: any) {
      setNotice({ ok: false, text: e?.message || 'Send failed' });
    } finally {
      setSending(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(preview);
    setNotice({ ok: true, text: L('Report copied to clipboard!', 'রিপোর্ট টেক্সট কপি করা হয়েছে!') });
  };

  const handlePrintPdf = () => {
    if (!structured) return;
    const s = structured.summary || {};
    const rows = (structured.activeStaff || []).map((st: any) => `
      <tr>
        <td><strong>${st.name}</strong><br/><span style="color:#64748b;font-size:11px">${st.designation}</span></td>
        <td>${fmtSec(st.activeSeconds)} active / ${fmtSec(st.idleSeconds)} idle</td>
        <td>${st.firstLoginBn}</td>
        <td>${st.confirmed} Confirmed / ${st.cancelled} Cancelled</td>
        <td>${st.booked}</td>
        <td style="text-align:right;font-weight:700">${fmtTk(st.revenue)}</td>
      </tr>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Daily CEO Report - ${structured.storeName}</title>
    <style>
      body{font-family:Inter,Segoe UI,Arial,sans-serif;padding:32px;color:#0f172a;max-width:820px;margin:0 auto;}
      .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #4c1d95;padding-bottom:14px;margin-bottom:20px;}
      h1{margin:0;font-size:20px;color:#1e1b4b;} .sub{color:#64748b;font-size:12.5px;margin-top:4px;}
      .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:20px;}
      .kpi{background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:12px;}
      .kpi .l{font-size:11px;color:#64748b;text-transform:uppercase;} .kpi .v{font-size:20px;font-weight:800;margin-top:4px;}
      table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px;}
      th,td{border:1px solid #e2e8f0;padding:10px;text-align:left;} th{background:#f1f5f9;color:#475569;font-size:11.5px;text-transform:uppercase;}
      .off{margin-top:16px;padding:12px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;font-size:12.5px;color:#991b1b;}
    </style></head><body>
    <div class="hd">
      <div><h1>${structured.storeName} — Daily CEO Performance Report</h1><div class="sub">${structured.bnDate} · ${structured.bnTime} (Bangladesh Time)</div></div>
      <div style="font-size:12px;color:#4c1d95;font-weight:700">${structured.domain}</div>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="l">New Orders</div><div class="v">${s.createdToday}</div></div>
      <div class="kpi"><div class="l">Confirmed (${s.conversionRate}%)</div><div class="v">${s.confirmedToday}</div></div>
      <div class="kpi"><div class="l">Confirmed Sales</div><div class="v">${fmtTk(s.confirmedRevenue)}</div></div>
      <div class="kpi"><div class="l">Courier Booked</div><div class="v">${s.bookedToday}</div></div>
    </div>
    <h3 style="margin:0 0 8px;font-size:14px">Active Staff Performance (${structured.attendance?.present}/${structured.attendance?.total} Present)</h3>
    <table>
      <thead><tr><th>Employee</th><th>Work / Idle</th><th>First Login</th><th>Orders</th><th>Booked</th><th style="text-align:right">Revenue</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="6" style="text-align:center;color:#64748b">No active staff logins recorded today yet.</td></tr>'}</tbody>
    </table>
    ${(structured.offlineStaff || []).length > 0 ? `<div class="off"><strong>Absent / Offline Today (${structured.offlineStaff.length}):</strong> ${structured.offlineStaff.map((x: any) => `${x.name} (${x.designation})`).join(', ')}</div>` : ''}
    <script>window.onload=function(){window.print();};</script></body></html>`;
    const w = window.open('', '_blank', 'width=880,height=920');
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    }
  };

  const sum = structured?.summary || {};
  const att = structured?.attendance || { total: 0, present: 0, absent: 0 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Executive Control Bar */}
      <div
        style={{
          background: 'radial-gradient(500px circle at 0% 0%, rgba(16,185,129,0.12), transparent 60%), #13111c',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 16,
          padding: '18px 22px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#fff' }}>
                {L('Executive Daily CEO Report Studio', 'দৈনিক CEO এক্সিকিউটিভ রিপোর্ট স্টুডিও')}
              </h3>
              <span style={{ fontSize: 11.5, padding: '3px 10px', borderRadius: 99, background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.3)', color: '#6ee7b7', fontWeight: 600 }}>
                {L('Auto-Send Daily 11:00 PM BD', 'অটো রিপোর্ট: প্রতিদিন রাত ১১:০০ (BD)')}
              </span>
              <span style={{ fontSize: 11.5, padding: '3px 10px', borderRadius: 99, background: waConnected ? 'rgba(139,92,246,0.14)' : 'rgba(239,68,68,0.14)', border: `1px solid ${waConnected ? 'rgba(139,92,246,0.3)' : 'rgba(239,68,68,0.3)'}`, color: waConnected ? '#c4b5fd' : '#fca5a5', fontWeight: 600 }}>
                {waConnected ? L('WhatsApp Connected', 'WhatsApp কানেক্টেড') : L('WhatsApp Offline', 'WhatsApp অফলাইন')}
              </span>
            </div>
            <div style={{ fontSize: 12.5, color: '#8b8fa3', marginTop: 4 }}>
              {L('Clean CEO briefing sent directly to Store Owner personal WhatsApp — zero clutter, accurate Bengali numbers, and PDF export.', 'স্টোর ওনারের পার্সোনাল WhatsApp-এ পরিষ্কার CEO রিপোর্ট — অপ্রয়োজনীয় জঞ্জাল ছাড়া, সাথে ১-ক্লিক PDF প্রিন্ট।')}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={loadReport} disabled={loading} className="sa-btn ghost" style={{ height: 36, fontSize: 12.5 }}>
              {loading ? L('Refreshing...', 'লোড হচ্ছে...') : L('Refresh Live', 'রিফ্রেশ')}
            </button>
            <button type="button" onClick={handleCopy} disabled={!preview} className="sa-btn ghost" style={{ height: 36, fontSize: 12.5 }}>
              {L('Copy Text', 'কপি')}
            </button>
            <button type="button" onClick={handlePrintPdf} disabled={!structured} className="sa-btn ghost" style={{ height: 36, fontSize: 12.5 }}>
              {L('Print / PDF', 'প্রিন্ট / PDF')}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ flex: '1 1 260px', maxWidth: 360 }}>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={L('Owner Personal WhatsApp (e.g. 017XXXXXXXX)', 'মালিকের পার্সোনাল WhatsApp নম্বর')}
              style={{ height: 38, fontSize: 13.5, fontWeight: 600 }}
            />
          </div>
          <button
            type="button"
            disabled={sending || !phone.trim()}
            onClick={handleSendWhatsApp}
            className="sa-btn-create-order"
            style={{ height: 38 }}
          >
            {sending ? L('Sending...', 'পাঠানো হচ্ছে...') : L('Send Briefing to Owner WhatsApp Now', 'এখনই মালিকের WhatsApp-এ পাঠান')}
          </button>
        </div>

        {notice && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              background: notice.ok ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
              border: `1px solid ${notice.ok ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)'}`,
              color: notice.ok ? '#6ee7b7' : '#fca5a5',
            }}
          >
            {notice.text}
          </div>
        )}
      </div>

      {/* 2-Column Executive Visual Report + Authentic WhatsApp Phone Bubble */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16, alignItems: 'start' }}>
        {/* Left: Visual Executive Report Card */}
        <div style={{ background: '#13111c', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: 12 }}>
            <div>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: '#fff' }}>
                {structured?.storeName || 'Store'} — {L('Executive Summary', 'এক্সিকিউটিভ সারাংশ')}
              </div>
              <div style={{ fontSize: 12, color: '#8b8fa3', marginTop: 2 }}>
                {structured ? `${structured.bnDate} · ${structured.bnTime}` : L('Loading live metrics...', 'লাইভ ডাটা লোড হচ্ছে...')}
              </div>
            </div>
            <span style={{ fontSize: 12, padding: '4px 10px', borderRadius: 99, background: 'rgba(139,92,246,0.15)', color: '#c4b5fd', border: '1px solid rgba(139,92,246,0.3)', fontWeight: 600 }}>
              {L(`Attendance: ${att.present}/${att.total}`, `হাজিরা: ${att.present}/${att.total}`)}
            </span>
          </div>

          {/* 6 KPI Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {[
              { label: L('New Orders', 'নতুন অর্ডার'), value: String(sum.createdToday ?? 0), color: '#c4b5fd' },
              { label: L('Confirmed', 'কনফার্মড'), value: `${sum.confirmedToday ?? 0} (${sum.conversionRate ?? 0}%)`, color: '#6ee7b7' },
              { label: L('Confirmed Sales', 'কনফার্মড সেলস'), value: fmtTk(sum.confirmedRevenue), color: '#fff' },
              { label: L('Courier Booked', 'কুরিয়ার বুকিং'), value: String(sum.bookedToday ?? 0), color: '#7dd3fc' },
              { label: L('Pending / Hold', 'পেন্ডিং / হোল্ড'), value: String((sum.pendingToday ?? 0) + (sum.holdToday ?? 0)), color: '#fcd34d' },
              { label: L('Cancelled', 'বাতিল'), value: String(sum.cancelledToday ?? 0), color: '#fca5a5' },
            ].map((k, idx) => (
              <div key={idx} style={{ background: '#171524', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 11, padding: '11px 13px' }}>
                <div style={{ fontSize: 11.5, color: '#8b8fa3' }}>{k.label}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: k.color, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{k.value}</div>
              </div>
            ))}
          </div>

          {/* Top Performer Spotlight */}
          {structured?.topPerformer && (
            <div style={{ padding: '12px 14px', borderRadius: 12, background: 'linear-gradient(135deg, rgba(124,58,237,0.18), rgba(16,185,129,0.1))', border: '1px solid rgba(167,139,250,0.3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 11.5, color: '#c4b5fd', fontWeight: 600 }}>{L("Today's Top Performer", 'আজকের সেরা পারফর্মার')}</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: '#fff', marginTop: 2 }}>
                  {structured.topPerformer.name} <span style={{ fontSize: 12, fontWeight: 500, color: '#94a3b8' }}>· {structured.topPerformer.designation}</span>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#6ee7b7' }}>{structured.topPerformer.confirmed} {L('Confirmed', 'কনফার্ম')}</div>
                <div style={{ fontSize: 11.5, color: '#cbd5e1' }}>{fmtTk(structured.topPerformer.revenue)}</div>
              </div>
            </div>
          )}

          {/* Active Staff Cards */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#a78bfa', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>
              {L(`Active Team Performance (${structured?.activeStaff?.length || 0})`, `অ্যাক্টিভ স্টাফ পারফরম্যান্স (${structured?.activeStaff?.length || 0})`)}
            </div>
            {(structured?.activeStaff || []).length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', borderRadius: 11, border: '1px dashed rgba(255,255,255,0.09)', color: '#7c8197', fontSize: 12.5 }}>
                {L('No staff members have logged in today yet.', 'আজ এখনো কোনো স্টাফ সদস্য লগইন করেননি।')}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {(structured?.activeStaff || []).map((st: any) => {
                  const totalSec = Math.max(1, (st.activeSeconds || 0) + (st.idleSeconds || 0));
                  const prodPct = Math.round(((st.activeSeconds || 0) / totalSec) * 100);
                  return (
                    <div key={st.username} style={{ background: '#171524', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 12, padding: '12px 14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <strong style={{ color: '#fff', fontSize: 13.5 }}>{st.name}</strong>{' '}
                          <span style={{ fontSize: 11.5, color: '#a78bfa' }}>· {st.designation}</span>
                        </div>
                        <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 99, background: st.status === 'active' ? 'rgba(16,185,129,0.15)' : 'rgba(148,163,184,0.14)', color: st.status === 'active' ? '#6ee7b7' : '#cbd5e1', fontWeight: 600 }}>
                          {st.status === 'active' ? L('Online', 'সক্রিয়') : st.status}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94a3b8', marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
                        <span>{L('Active', 'সক্রিয়')}: <strong style={{ color: '#6ee7b7' }}>{fmtSec(st.activeSeconds)}</strong> · {L('Idle', 'আইডল')}: {fmtSec(st.idleSeconds)}</span>
                        <span>{L('Login', 'লগইন')}: {st.firstLoginBn}</span>
                      </div>
                      <div style={{ height: 5, background: 'rgba(255,255,255,0.07)', borderRadius: 99, overflow: 'hidden', marginTop: 7 }}>
                        <div style={{ width: `${prodPct}%`, height: '100%', background: 'linear-gradient(90deg, #8b5cf6, #10b981)' }} />
                      </div>
                      <div style={{ display: 'flex', gap: 14, fontSize: 12, color: '#cbd5e1', marginTop: 8, flexWrap: 'wrap' }}>
                        <span>{L('Confirmed', 'কনফার্ম')}: <strong style={{ color: '#6ee7b7' }}>{st.confirmed}</strong></span>
                        <span>{L('Cancelled', 'বাতিল')}: <strong style={{ color: '#fca5a5' }}>{st.cancelled}</strong></span>
                        <span>{L('Booked', 'বুকিং')}: <strong style={{ color: '#7dd3fc' }}>{st.booked}</strong></span>
                        {st.revenue > 0 && <span>{L('Sales', 'সেলস')}: <strong style={{ color: '#fff' }}>{fmtTk(st.revenue)}</strong></span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Offline / Absent Staff Compact Strip */}
          {(structured?.offlineStaff || []).length > 0 && (
            <div style={{ paddingTop: 10, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: '#fca5a5', marginBottom: 7 }}>
                {L(`Offline / Not Logged In Today (${structured.offlineStaff.length})`, `আজ লগইন হয়নি / অনুপস্থিত (${structured.offlineStaff.length} জন)`)}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {structured.offlineStaff.map((o: any) => (
                  <span key={o.username} style={{ fontSize: 11.5, padding: '4px 10px', borderRadius: 99, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.22)', color: '#fecaca' }}>
                    {o.name} · {o.designation}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Authentic WhatsApp Mobile Preview Bubble */}
        <div style={{ background: '#0b141a', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '13px 16px', background: '#1f2c34', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 34, height: 34, borderRadius: 99, background: 'linear-gradient(135deg, #10b981, #059669)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: '#fff', fontSize: 14 }}>S</div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#e9edef' }}>Saika AI · CEO Briefing</div>
                <div style={{ fontSize: 11, color: '#8696a0' }}>{L('Live WhatsApp preview (exact phone view)', 'ফোনে WhatsApp মেসেজ ঠিক এমন দেখাবে')}</div>
              </div>
            </div>
          </div>
          <div style={{ padding: 18 }}>
            <div
              style={{
                background: '#005c4b',
                color: '#e9edef',
                borderRadius: '12px 2px 12px 12px',
                padding: '13px 15px',
                fontSize: 13,
                lineHeight: 1.6,
                boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
              }}
            >
              {preview ? renderWhatsAppFormattedText(preview) : L('Loading WhatsApp preview...', 'প্রিভিউ লোড হচ্ছে...')}
              <div style={{ textAlign: 'right', fontSize: 10.5, color: 'rgba(233,237,239,0.68)', marginTop: 6 }}>
                {structured?.bnTime || '11:00 PM'} ✓✓
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
