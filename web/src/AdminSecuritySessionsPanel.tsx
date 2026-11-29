import React, { useState, useEffect } from 'react';
import { tr, StoreLanguage } from './language';

export interface AdminSession {
  id: string;
  username: string;
  name: string;
  role: string;
  email: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  lastActive: string;
  expiresAt: number;
  isCurrent: boolean;
}

export interface LoginAudit {
  id: string;
  epoch: number;
  at: string;
  username: string;
  email: string;
  ip: string;
  userAgent: string;
  status: 'success' | 'failed' | 'otp_sent';
  reason: string;
}

const getTok = () => localStorage.getItem('dot_admin') || '';

function parseDevice(ua: string) {
  if (!ua) return { icon: '💻', text: 'Unknown Device' };
  const lower = ua.toLowerCase();
  let os = 'Unknown OS';
  if (lower.includes('windows')) os = 'Windows PC';
  else if (lower.includes('macintosh') || lower.includes('mac os')) os = 'Mac';
  else if (lower.includes('iphone')) os = 'iPhone';
  else if (lower.includes('ipad')) os = 'iPad';
  else if (lower.includes('android')) os = 'Android Phone';
  else if (lower.includes('linux')) os = 'Linux PC';

  let browser = 'Browser';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('chrome') && !lower.includes('edg/')) browser = 'Chrome';
  else if (lower.includes('safari') && !lower.includes('chrome')) browser = 'Safari';
  else if (lower.includes('firefox')) browser = 'Firefox';

  const isMobile = lower.includes('mobile') || lower.includes('iphone') || lower.includes('android');
  return {
    icon: isMobile ? '📱' : '💻',
    text: `${browser} on ${os}`
  };
}

export function AdminSecuritySessionsPanel({
  adminLanguage = 'en'
}: {
  adminLanguage?: StoreLanguage;
}) {
  const isEn = adminLanguage === 'en';
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [audits, setAudits] = useState<LoginAudit[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; isErr?: boolean } | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const tok = getTok();
      const headers = { 'Authorization': `Bearer ${tok}`, 'x-admin-token': tok };

      const [sRes, aRes] = await Promise.all([
        fetch('/api/admin/security/sessions', { headers }).then((r) => r.json()),
        fetch('/api/admin/security/audit-logs', { headers }).then((r) => r.json())
      ]);

      if (Array.isArray(sRes?.sessions)) setSessions(sRes.sessions);
      if (Array.isArray(aRes?.audits)) setAudits(aRes.audits);
    } catch (_) {}
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleRevokeSession = async (id: string, name: string) => {
    if (!confirm(isEn ? `Are you sure you want to kick out session for ${name}?` : `${name}-এর এই সেশনটি লগআউট করিয়ে দিতে চান?`)) return;
    setActionBusy(true);
    try {
      const tok = getTok();
      const r = await fetch(`/api/admin/security/sessions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${tok}`, 'x-admin-token': tok }
      });
      if (r.ok) {
        setMsg({ text: isEn ? 'Session kicked out successfully.' : 'সেশন সফলভাবে লগআউট করানো হয়েছে।' });
        fetchData();
      } else {
        setMsg({ text: isEn ? 'Failed to revoke session' : 'সেশন বাতিল করা যায়নি', isErr: true });
      }
    } catch (_) {}
    setActionBusy(false);
    setTimeout(() => setMsg(null), 4000);
  };

  const handleRevokeOthers = async () => {
    if (!confirm(isEn ? 'Revoke and kick out all other logged-in devices?' : 'অন্য সব কম্পিউটার ও মোবাইল থেকে লগআউট করিয়ে দিতে চান?')) return;
    setActionBusy(true);
    try {
      const tok = getTok();
      const r = await fetch('/api/admin/security/revoke-others', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${tok}`, 'x-admin-token': tok }
      });
      const d = await r.json();
      if (r.ok) {
        setMsg({ text: isEn ? `Logged out ${d.revoked || 0} other sessions.` : `অন্যান্য ${d.revoked || 0}টি সেশন সফলভাবে লগআউট করানো হয়েছে।` });
        fetchData();
      }
    } catch (_) {}
    setActionBusy(false);
    setTimeout(() => setMsg(null), 4000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header Banner */}
      <div
        className="sa-card"
        style={{
          padding: '20px 24px',
          background: 'linear-gradient(135deg, rgba(30, 24, 54, 0.9) 0%, rgba(15, 12, 27, 0.9) 100%)',
          border: '1px solid rgba(139, 92, 246, 0.3)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #8b5cf6, #3b82f6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 22,
              boxShadow: '0 8px 20px rgba(139, 92, 246, 0.35)'
            }}
          >
            🔐
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, color: '#f8fafc', fontWeight: 700 }}>
              {isEn ? 'Admin Security & Live Session Shield' : 'অ্যাডমিন সিকিউরিটি ও লাইভ সেশন শিল্ড'}
            </h2>
            <p style={{ margin: '3px 0 0', fontSize: 13, color: '#94a3b8' }}>
              {isEn ? 'Triple-credential login policy, live active devices, and security audit tracking' : 'ট্রিপল-লক লগইন পলিসি, লাইভ ডিভাইস কন্ট্রোল এবং সিকিউরিটি অডিট হিস্ট্রি'}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="sa-btn"
            onClick={fetchData}
            disabled={loading}
            style={{ background: 'rgba(255, 255, 255, 0.08)', borderColor: 'rgba(255, 255, 255, 0.15)', color: '#e2e8f0', fontSize: 12.5 }}
          >
            <span>🔄</span>
            <span>{isEn ? 'Refresh' : 'রিফ্রেশ'}</span>
          </button>
          <button
            type="button"
            className="sa-btn"
            onClick={handleRevokeOthers}
            disabled={actionBusy || sessions.length <= 1}
            style={{ background: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.4)', color: '#f87171', fontWeight: 700, fontSize: 12.5 }}
          >
            <span>🚨</span>
            <span>{isEn ? 'Kick Out All Other Devices' : 'অন্য সব ডিভাইস লগআউট'}</span>
          </button>
        </div>
      </div>

      {msg && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 8,
            background: msg.isErr ? 'rgba(239, 68, 68, 0.15)' : 'rgba(34, 197, 94, 0.15)',
            border: `1px solid ${msg.isErr ? 'rgba(239, 68, 68, 0.4)' : 'rgba(34, 197, 94, 0.4)'}`,
            color: msg.isErr ? '#f87171' : '#4ade80',
            fontSize: 13,
            fontWeight: 600
          }}
        >
          {msg.text}
        </div>
      )}

      {/* Triple Lock Policy Card */}
      <div
        className="sa-card"
        style={{
          padding: '20px 24px',
          background: 'rgba(15, 12, 27, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>🛡️</span>
            <span>{isEn ? 'Triple-Credential Login Policy (Active & Enforced)' : 'ট্রিপল-লক লগইন প্রতিরক্ষা (সক্রিয়)'}</span>
          </h3>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              background: 'rgba(34, 197, 94, 0.15)',
              border: '1px solid rgba(34, 197, 94, 0.35)',
              color: '#4ade80',
              fontSize: 11.5,
              fontWeight: 700
            }}
          >
            ✓ {isEn ? 'ENFORCED' : 'চালু আছে'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div style={{ padding: '14px', borderRadius: 10, background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0', marginBottom: 4 }}>
              1. 📧 {isEn ? 'Registered Email' : 'রেজিস্টার্ড ইমেইল'}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.4 }}>
              {isEn ? 'Account must match the exact registered email in system.' : 'শুধুমাত্র রেজিস্টার্ড নির্দিষ্ট ইমেইল দিলেই একাউন্ট ভ্যালিড হবে।'}
            </p>
          </div>

          <div style={{ padding: '14px', borderRadius: 10, background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0', marginBottom: 4 }}>
              2. 👤 {isEn ? 'Secret Username' : 'গোপন ইউজারনেম'}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.4 }}>
              {isEn ? 'Account internal username must match exactly.' : 'গোপন ইউজারনেম না জানলে কেউ ঢুকতে পারবে না।'}
            </p>
          </div>

          <div style={{ padding: '14px', borderRadius: 10, background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0', marginBottom: 4 }}>
              3. 🔑 {isEn ? 'Strong Password' : 'গোপন পাসওয়ার্ড'}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.4 }}>
              {isEn ? 'Salted cryptographic hash password authentication.' : 'এনক্রিপ্টেড পাসওয়ার্ড চেক করা হয়।'}
            </p>
          </div>

          <div style={{ padding: '14px', borderRadius: 10, background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(255, 255, 255, 0.06)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0', marginBottom: 4 }}>
              4. 🔢 {isEn ? 'Email OTP (2FA)' : 'ইমেইল ওটিপি (2FA)'}
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#94a3b8', lineHeight: 1.4 }}>
              {isEn ? '6-digit OTP code sent to email with 10-minute expiry.' : 'সব তথ্য মিললে ইমেইলে ৬ ডিজিটের ওটিপি যাবে।'}
            </p>
          </div>
        </div>
      </div>

      {/* Active Sessions List */}
      <div
        className="sa-card"
        style={{
          padding: '20px 24px',
          background: 'rgba(15, 12, 27, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>💻</span>
            <span>{isEn ? 'Active Logged-in Devices & Sessions' : 'বর্তমানে লগইন থাকা ডিভাইস ও সেশন'}</span>
            <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 400 }}>({sessions.length})</span>
          </h3>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sessions.map((s) => {
            const dev = parseDevice(s.userAgent);
            return (
              <div
                key={s.id}
                style={{
                  padding: '14px 16px',
                  borderRadius: 10,
                  background: s.isCurrent ? 'rgba(139, 92, 246, 0.12)' : 'rgba(255, 255, 255, 0.03)',
                  border: s.isCurrent ? '1.5px solid rgba(139, 92, 246, 0.4)' : '1px solid rgba(255, 255, 255, 0.06)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: 'rgba(255, 255, 255, 0.08)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 20
                    }}
                  >
                    {dev.icon}
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 14, color: '#f8fafc' }}>{dev.text}</strong>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          padding: '1px 6px',
                          borderRadius: 4,
                          background: s.role === 'owner' ? 'rgba(234, 179, 8, 0.15)' : 'rgba(56, 189, 248, 0.15)',
                          color: s.role === 'owner' ? '#facc15' : '#38bdf8',
                          border: `1px solid ${s.role === 'owner' ? 'rgba(234, 179, 8, 0.3)' : 'rgba(56, 189, 248, 0.3)'}`
                        }}
                      >
                        {s.role === 'owner' ? '👑 Owner' : `🎧 ${s.name || s.username}`}
                      </span>
                      {s.isCurrent && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: '#4ade80' }}>
                          🟢 {isEn ? 'This Device (Current)' : 'এই ডিভাইস (বর্তমান)'}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 3 }}>
                      IP: <span style={{ fontFamily: 'monospace', color: '#cbd5e1' }}>{s.ip}</span> · {isEn ? 'Login' : 'লগইন'}: {new Date(s.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}, {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>

                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => handleRevokeSession(s.id, s.name || s.username)}
                    disabled={actionBusy}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 6,
                      background: 'rgba(239, 68, 68, 0.15)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      color: '#f87171',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer'
                    }}
                  >
                    {isEn ? 'Kick Out' : 'লগআউট করান'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Login Security Audit Logs */}
      <div
        className="sa-card"
        style={{
          padding: '20px 24px',
          background: 'rgba(15, 12, 27, 0.6)',
          border: '1px solid rgba(255, 255, 255, 0.08)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>📜</span>
            <span>{isEn ? 'Login Security Audit Logs' : 'লগইন হিস্ট্রি ও সিকিউরিটি অডিট'}</span>
          </h3>
        </div>

        {audits.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '24px 0', color: '#64748b', fontSize: 13 }}>
            {isEn ? 'No login events recorded yet.' : 'এখনও কোনো লগইন অডিট রেকর্ড নেই।'}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', color: '#94a3b8' }}>
                  <th style={{ padding: '10px 12px' }}>{isEn ? 'Time' : 'সময়'}</th>
                  <th style={{ padding: '10px 12px' }}>{isEn ? 'User & Email' : 'ইউজার ও ইমেইল'}</th>
                  <th style={{ padding: '10px 12px' }}>{isEn ? 'IP Address' : 'আইপি'}</th>
                  <th style={{ padding: '10px 12px' }}>{isEn ? 'Status' : 'স্ট্যাটাস'}</th>
                  <th style={{ padding: '10px 12px' }}>{isEn ? 'Note / Reason' : 'নোট / কারণ'}</th>
                </tr>
              </thead>
              <tbody>
                {audits.slice(0, 25).map((a) => {
                  const isSuccess = a.status === 'success';
                  const isFailed = a.status === 'failed';
                  return (
                    <tr key={a.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.04)' }}>
                      <td style={{ padding: '10px 12px', color: '#94a3b8', whiteSpace: 'nowrap' }}>
                        {new Date(a.epoch || a.at).toLocaleDateString([], { month: 'short', day: 'numeric' })}, {new Date(a.epoch || a.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td style={{ padding: '10px 12px', color: '#f8fafc' }}>
                        <div><strong>{a.username}</strong></div>
                        <div style={{ fontSize: 11, color: '#64748b' }}>{a.email}</div>
                      </td>
                      <td style={{ padding: '10px 12px', fontFamily: 'monospace', color: '#cbd5e1' }}>
                        {a.ip}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontSize: 11,
                            fontWeight: 700,
                            background: isSuccess ? 'rgba(34, 197, 94, 0.15)' : isFailed ? 'rgba(239, 68, 68, 0.15)' : 'rgba(234, 179, 8, 0.15)',
                            color: isSuccess ? '#4ade80' : isFailed ? '#f87171' : '#facc15',
                            border: `1px solid ${isSuccess ? 'rgba(34, 197, 94, 0.3)' : isFailed ? 'rgba(239, 68, 68, 0.3)' : 'rgba(234, 179, 8, 0.3)'}`
                          }}
                        >
                          {isSuccess ? '✓ Success' : isFailed ? '✕ Failed' : '🔢 OTP Sent'}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', color: '#94a3b8', fontSize: 12 }}>
                        {a.reason}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
