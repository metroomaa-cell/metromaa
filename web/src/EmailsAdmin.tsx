import React, { useEffect, useState, useMemo, useRef } from 'react';
import './EmailsAdmin.css';
import { buildSafeEmailDocument, cleanEmailSnippet, escapeEmailHtml } from './emailSecurity';

const ADMIN_TOKEN_KEY = 'dot_admin';

async function adminApi(path: string, opts: RequestInit = {}) {
  const tok = localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  const res = await fetch('/api' + path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': tok,
      ...(opts.headers || {}),
    },
  });
  if (res.status === 401) {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    window.dispatchEvent(new Event('admin-logout'));
  }
  return res;
}

async function safeJson(res: any) {
  try {
    const contentType = res?.headers?.get?.('content-type') || '';
    if (!contentType.includes('application/json')) {
      const txt = await res.text();
      return { ok: false, error: txt.slice(0, 120) || `Server error (${res?.status || 500})` };
    }
    return await res.json();
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Invalid response' };
  }
}

/* ---------- CRISP MINIMAL SVG ICONS (APPLE / LINEAR STYLE) ---------- */
const Icon = {
  Inbox: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </svg>
  ),
  Star: ({ filled = false }: { filled?: boolean }) => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill={filled ? '#fbbf24' : 'none'} stroke={filled ? '#fbbf24' : 'currentColor'} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  ),
  Send: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  ),
  Draft: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  ),
  Trash: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  ),
  Pen: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  ),
  Search: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  ),
  Refresh: ({ spin = false }: { spin?: boolean }) => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={spin ? { animation: 'spin 0.8s linear infinite' } : undefined}>
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  ),
  Reply: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 17 4 12 9 7" />
      <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
    </svg>
  ),
  Forward: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 17 20 12 15 7" />
      <path d="M4 18v-2a4 4 0 0 1 4-4h12" />
    </svg>
  ),
  Sparkles: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" />
    </svg>
  ),
  Clip: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  ),
  Image: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </svg>
  ),
  Settings: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  ),
  Campaign: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </svg>
  ),
  Mail: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </svg>
  ),
  Sun: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  ),
  Moon: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  ),
  Printer: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </svg>
  ),
  MailOpen: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21.2 8.4c.5.38.8.97.8 1.6v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V10a2 2 0 0 1 .8-1.6l8-6a2 2 0 0 1 2.4 0l8 6Z" />
      <path d="m22 10-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 10" />
    </svg>
  ),
  Restore: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="1 4 1 10 7 10" />
      <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
    </svg>
  ),
  Back: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  ),
  Download: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  ),
  Plus: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  ),
};

export interface CustomMailAddress {
  email: string;
  label: string;
  isDefault?: boolean;
}

export interface EmailAttachment {
  filename: string;
  url?: string;
  path?: string;
  size?: number;
  type?: string;
  name?: string;
}

export interface EmailItem {
  id: string;
  folder: 'inbox' | 'sent' | 'trash' | 'draft';
  category?: 'primary' | 'orders' | 'updates';
  from: string;
  fromName: string;
  fromEmail: string;
  to: string;
  toName?: string;
  toEmail?: string;
  cc?: string | string[] | null;
  bcc?: string | string[] | null;
  subject: string;
  snippet?: string;
  bodyHtml?: string;
  bodyText?: string;
  attachments?: EmailAttachment[];
  isRead: boolean;
  isStarred: boolean;
  createdAt: string;
  deliveryStatus?: 'sent' | 'failed';
  deliveryVia?: string;
  deliveryError?: string;
  orderInfo?: {
    id: string;
    customerName: string;
    phone: string;
    status: string;
    total: number;
    totalOrders?: number;
    totalSpent?: number;
  } | null;
  staffInfo?: {
    name: string;
    username: string;
    employeeId?: string;
    designation?: string;
    department?: string;
    role?: string;
    phone?: string;
    avatar?: string;
  } | null;
  senderAvatar?: string;
  gravatarUrl?: string;
  brandLogoUrl?: string;
  senderStats?: {
    email: string;
    domain: string;
    totalMessages: number;
    isFreeProvider?: boolean;
  };
  securityInfo?: {
    mailedBy: string;
    signedBy: string;
    encryption: string;
  };
}

export interface MailSignature {
  enabled: boolean;
  name: string;
  title: string;
  phone: string;
  website: string;
  customNote: string;
}

export interface EmailsAdminProps {
  onUnreadChange?: (unread: number) => void;
}

const QUICK_TEMPLATES = [
  {
    id: 'order_confirm',
    label: 'Order Confirmation',
    subject: 'আপনার অর্ডারটি কনফার্ম করা হয়েছে',
    body: 'আসসালামু আলাইকুম,\n\nআমাদের স্টোর থেকে অর্ডার করার জন্য আন্তরিক ধন্যবাদ। আপনার পার্সেলটি যত্নসহকারে প্যাকিং করা হচ্ছে এবং খুব শীঘ্রই কুরিয়ারের মাধ্যমে ২৪–৪৮ ঘণ্টার মধ্যে ডেলিভারি করা হবে।\n\nযেকোনো প্রয়োজনে আমাদের সাথে যোগাযোগ করুন।',
  },
  {
    id: 'delivery_update',
    label: 'Delivery Update',
    subject: 'আপনার পার্সেল কুরিয়ারে হ্যান্ডওভার করা হয়েছে',
    body: 'আসসালামু আলাইকুম,\n\nআপনার অর্ডারকৃত পণ্যটি কুরিয়ারে হস্তান্তর করা হয়েছে। ডেলিভারি ম্যান কল করলে অনুগ্রহ করে রিসিভ করে পার্সেলটি চেক করে নেবেন।\n\nআমাদের সাথে থাকার জন্য ধন্যবাদ।',
  },
  {
    id: 'staff_notice',
    label: 'Staff HR Notice',
    subject: 'অফিশিয়াল টিম ও শিফট নোটিশ',
    body: 'আসসালামু আলাইকুম,\n\nসকল টিম মেম্বারকে জানানো যাচ্ছে যে নির্ধারিত সময়ে শিফটে উপস্থিত থেকে পেন্ডিং অর্ডার ও কাস্টমার মেসেজ দ্রুত প্রসেস করার অনুরোধ রইল। কোনো জরুরি ছুটির প্রয়োজন হলে এই মেইলে (HR Desk) আগেই জানান।',
  },
  {
    id: 'vip_offer',
    label: 'VIP Exclusive Offer',
    subject: 'আপনার জন্য বিশেষ VIP ডিসকাউন্ট অফার!',
    body: 'আসসালামু আলাইকুম,\n\nআমাদের সম্মানিত কাস্টমার হিসেবে আপনার জন্য থাকছে বিশেষ ডিসকাউন্ট ও ফ্রি ডেলিভারি সুবিধা! অফারটি সীমিত সময়ের জন্য প্রযোজ্য। এখনই ভিজিট করুন আমাদের অফিশিয়াল স্টোর।',
  },
];

function formatSmartTime(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

function formatFileSize(bytes?: number) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function buildSignatureHtml(sig: MailSignature, storeName: string) {
  if (!sig.enabled) return '';
  const parts = [
    sig.name ? `<div style="font-weight:700;color:#0f172a;font-size:13.5px;">${sig.name}</div>` : '',
    sig.title ? `<div style="color:#64748b;font-size:12px;">${sig.title} · ${storeName}</div>` : '',
    (sig.phone || sig.website)
      ? `<div style="color:#475569;font-size:12px;margin-top:4px;">${sig.phone ? `Tel: ${sig.phone}` : ''}${sig.phone && sig.website ? ' &bull; ' : ''}${sig.website ? `<a href="https://${sig.website.replace(/^https?:\/\//, '')}" style="color:#4f46e5;text-decoration:none;">${sig.website}</a>` : ''}</div>`
      : '',
    sig.customNote ? `<div style="color:#94a3b8;font-size:11.5px;margin-top:4px;">${sig.customNote}</div>` : '',
  ].filter(Boolean);
  if (parts.length === 0) return '';
  return `<div style="margin-top:20px;padding-top:12px;border-top:1px solid #e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">${parts.join('')}</div>`;
}

function getInitials(name?: string, email?: string) {
  const clean = String(name || '').replace(/["'<>]/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  if (words.length === 1 && words[0].length >= 2) return words[0].slice(0, 2).toUpperCase();
  return String(email || 'M').slice(0, 2).toUpperCase();
}

function getAvatarGradient(seed: string) {
  const palettes = [
    'linear-gradient(135deg, #6366f1, #8b5cf6)',
    'linear-gradient(135deg, #0ea5e9, #2563eb)',
    'linear-gradient(135deg, #10b981, #059669)',
    'linear-gradient(135deg, #f59e0b, #d97706)',
    'linear-gradient(135deg, #ec4899, #db2777)',
    'linear-gradient(135deg, #14b8a6, #0d9488)',
    'linear-gradient(135deg, #a855f7, #7c3aed)',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return palettes[hash % palettes.length];
}

function SmartSenderAvatar({
  em,
  size = 34,
  editable = false,
  onClick,
}: {
  em: EmailItem;
  size?: number;
  editable?: boolean;
  onClick?: () => void;
}) {
  const candidates = useMemo(() => {
    const arr: string[] = [];
    if (em.senderAvatar) arr.push(em.senderAvatar);
    if (em.gravatarUrl) arr.push(em.gravatarUrl);
    if (em.brandLogoUrl) arr.push(em.brandLogoUrl);
    return arr;
  }, [em.senderAvatar, em.gravatarUrl, em.brandLogoUrl]);

  const [idx, setIdx] = useState(0);
  useEffect(() => { setIdx(0); }, [em.id, em.senderAvatar]);

  const activeUrl = candidates[idx] || '';
  const isSent = em.folder === 'sent' || em.folder === 'draft';
  const displayName = em.staffInfo?.name || (isSent ? em.toName : em.fromName) || em.fromEmail;
  const seed = em.senderStats?.email || em.fromEmail || displayName || 'mail';

  return (
    <div
      className={`wm-avatar ${em.staffInfo ? 'staff' : ''} ${editable ? 'wm-avatar-editable' : ''}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.37),
        background: activeUrl ? '#18142b' : getAvatarGradient(seed),
        color: '#ffffff',
      }}
      onClick={onClick}
      title={editable ? 'Click to upload/change contact profile photo' : displayName}
    >
      {activeUrl ? (
        <img
          src={activeUrl}
          alt={displayName}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          onError={() => setIdx((cur) => cur + 1)}
        />
      ) : (
        <span>{getInitials(displayName, em.fromEmail)}</span>
      )}
      {editable && <span className="wm-avatar-edit-badge">Photo</span>}
    </div>
  );
}

export function EmailsAdmin({ onUnreadChange }: EmailsAdminProps) {
  // Store brand metadata (dynamic for secrate.shop / timingboost.xyz / metrroma.com)
  const [brand, setBrand] = useState({
    storeName: 'Store',
    domain: 'secrate.shop',
    mailHost: 'mail.secrate.shop',
    hrEmail: 'hr@secrate.shop',
    supportEmail: 'support@secrate.shop',
    logo: '/uploads/logo_secrate_emblem.png',
  });
  const [workspaceLogo, setWorkspaceLogo] = useState<string>(() => localStorage.getItem('wm_workspace_logo') || '');
  const [workspaceTitle, setWorkspaceTitle] = useState<string>(() => localStorage.getItem('wm_workspace_title') || '');

  // Navigation & listing
  const [folder, setFolder] = useState<'inbox' | 'starred' | 'sent' | 'drafts' | 'trash'>('inbox');
  const [inboxTab, setInboxTab] = useState<'all' | 'primary' | 'orders' | 'updates'>('all');
  const [filterChip, setFilterChip] = useState<'all' | 'unread' | 'starred'>('all');
  const [activeMailbox, setActiveMailbox] = useState<string>('');
  const [search, setSearch] = useState('');
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [counts, setCounts] = useState<{
    inbox: number;
    unread: number;
    sent: number;
    starred: number;
    draft: number;
    trash: number;
    mailboxCounts?: Record<string, { total: number; unread: number }>;
  }>({ inbox: 0, unread: 0, sent: 0, starred: 0, draft: 0, trash: 0, mailboxCounts: {} });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Selection & Reader state
  const [selectedEmail, setSelectedEmail] = useState<EmailItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [paperMode, setPaperMode] = useState<'light' | 'dark'>('light');
  const safeEmailSrcDoc = useMemo(
    () => (selectedEmail?.bodyHtml ? buildSafeEmailDocument(selectedEmail.bodyHtml, paperMode) : ''),
    [selectedEmail?.bodyHtml, paperMode]
  );
  const [iframeHeight, setIframeHeight] = useState(420);
  const emailIframeRef = useRef<HTMLIFrameElement>(null);
  const syncEmailIframe = () => {
    const iframe = emailIframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc || !doc.body) return;
      // Gracefully hide broken/blocked remote images & 1x1 tracking pixels instead of showing ugly "Image" alt text
      const imgs = Array.from(doc.querySelectorAll('img'));
      const updateH = () => {
        try {
          const h = Math.max(doc.body.scrollHeight || 0, doc.documentElement.scrollHeight || 0);
          if (h > 80) setIframeHeight(Math.min(h + 24, 4800));
        } catch {}
      };
      imgs.forEach((img) => {
        const w = Number(img.getAttribute('width') || 0);
        const h = Number(img.getAttribute('height') || 0);
        if ((w === 1 && h === 1) || (img.complete && img.naturalWidth === 0)) {
          img.style.display = 'none';
          return;
        }
        img.addEventListener('error', () => {
          img.style.display = 'none';
          updateH();
        }, { once: true });
        img.addEventListener('load', () => {
          if (img.naturalWidth <= 2 && img.naturalHeight <= 2) img.style.display = 'none';
          updateH();
        }, { once: true });
      });
      updateH();
      setTimeout(updateH, 250);
      setTimeout(updateH, 900);
    } catch {}
  };
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [aiSummary, setAiSummary] = useState('');
  const [aiSummarizing, setAiSummarizing] = useState(false);
  const contactPhotoRef = useRef<HTMLInputElement>(null);

  // Inline Reply / Forward state
  const [replyMode, setReplyMode] = useState<null | 'reply' | 'replyAll' | 'forward'>(null);
  const [replyTo, setReplyTo] = useState('');
  const [replyCc, setReplyCc] = useState('');
  const [replyFrom, setReplyFrom] = useState('');
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [aiReplying, setAiReplying] = useState(false);

  // Mailboxes & Signature
  const [customAddresses, setCustomAddresses] = useState<CustomMailAddress[]>([]);
  const [signature, setSignature] = useState<MailSignature>({
    enabled: true,
    name: '',
    title: 'Official Business Support',
    phone: '',
    website: '',
    customNote: '',
  });

  // Floating Compose State
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeMinimized, setComposeMinimized] = useState(false);
  const [composeMaximized, setComposeMaximized] = useState(false);
  const [composeDraftId, setComposeDraftId] = useState<string>('');
  const [composeFrom, setComposeFrom] = useState('');
  const [composeTo, setComposeTo] = useState('');
  const [composeCc, setComposeCc] = useState('');
  const [composeBcc, setComposeBcc] = useState('');
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [composeSubject, setComposeSubject] = useState('');
  const [useSignature, setUseSignature] = useState(true);
  const [composeAttachments, setComposeAttachments] = useState<Array<{ id: string; name: string; size: number; type: string; url: string }>>([]);
  const [attachUploading, setAttachUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [composeError, setComposeError] = useState('');
  const [aiPromptOpen, setAiPromptOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiTone, setAiTone] = useState<'professional' | 'friendly' | 'firm' | 'sales'>('professional');
  const [aiWriting, setAiWriting] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const attachFileRef = useRef<HTMLInputElement>(null);
  const attachImageRef = useRef<HTMLInputElement>(null);

  // Modals: Mailboxes, Bulk Campaign, Settings
  const [mailboxesModalOpen, setMailboxesModalOpen] = useState(false);
  const [newAddrEmail, setNewAddrEmail] = useState('');
  const [newAddrLabel, setNewAddrLabel] = useState('');
  const [addrBusy, setAddrBusy] = useState(false);
  const [addrError, setAddrError] = useState('');

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSegment, setBulkSegment] = useState<'all' | 'delivered' | 'pending' | 'vip' | 'manual'>('all');
  const [bulkManualEmails, setBulkManualEmails] = useState('');
  const [bulkFrom, setBulkFrom] = useState('');
  const [bulkFromName, setBulkFromName] = useState('');
  const [bulkSubject, setBulkSubject] = useState('');
  const [bulkBody, setBulkBody] = useState('');
  const [bulkCount, setBulkCount] = useState(0);
  const [bulkPreviewLoading, setBulkPreviewLoading] = useState(false);
  const [bulkStatus, setBulkStatus] = useState<any>(null);
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkError, setBulkError] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'signature' | 'branding' | 'server' | 'maintenance'>('signature');
  const [tempLogo, setTempLogo] = useState('');
  const [tempTitle, setTempTitle] = useState('');
  const [logoUploading, setLogoUploading] = useState(false);
  const logoFileRef = useRef<HTMLInputElement>(null);

  const [toast, setToast] = useState('');
  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  };

  // Load initial meta, signature & mailboxes
  const loadMetaAndAddresses = async () => {
    try {
      const [metaRes, addrRes] = await Promise.all([adminApi('/mail/meta'), adminApi('/mail/addresses')]);
      const meta = await safeJson(metaRes);
      const addr = await safeJson(addrRes);
      if (meta.ok && meta.brand) {
        setBrand(meta.brand);
        if (!bulkFromName) setBulkFromName(`${meta.brand.storeName} Official`);
      }
      if (meta.ok && meta.signature) {
        setSignature(meta.signature);
      }
      if (addr.ok && Array.isArray(addr.addresses)) {
        setCustomAddresses(addr.addresses);
        const def = addr.addresses.find((a: CustomMailAddress) => a.isDefault)?.email || addr.addresses[0]?.email || meta?.brand?.supportEmail || '';
        if (def) {
          setComposeFrom((cur) => cur || def);
          setBulkFrom((cur) => cur || def);
          setReplyFrom((cur) => cur || def);
        }
      }
    } catch (_) {}
  };

  useEffect(() => {
    loadMetaAndAddresses();
  }, []);

  // Load emails cleanly whenever folder / activeMailbox / debounced search changes
  const loadEmails = async (
    targetFolder = folder,
    targetMailbox = activeMailbox,
    targetQ = search,
    silent = false
  ) => {
    try {
      if (!silent) setLoading(true);
      const apiFolder = targetFolder === 'drafts' ? 'draft' : targetFolder;
      const qs = new URLSearchParams({ folder: apiFolder });
      if (targetMailbox) qs.set('mailbox', targetMailbox);
      if (targetQ.trim()) qs.set('q', targetQ.trim());
      const res = await adminApi(`/mail/list?${qs.toString()}`);
      const data = await safeJson(res);
      if (data.ok) {
        const list: EmailItem[] = data.emails || [];
        setEmails(list);
        if (data.counts) {
          setCounts(data.counts);
          onUnreadChange?.(data.counts.unread || 0);
        }
        // Keep currently selected email synced if still present
        setSelectedEmail((prev) => {
          if (!prev) return null;
          const fresh = list.find((x) => x.id === prev.id);
          return fresh || prev;
        });
      }
    } catch (_) {
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      loadEmails(folder, activeMailbox, search);
    }, search ? 220 : 0);
    return () => clearTimeout(t);
  }, [folder, activeMailbox, search]);

  // Background auto-sync every 20s
  useEffect(() => {
    const timer = setInterval(() => {
      loadEmails(folder, activeMailbox, search, true);
    }, 20000);
    return () => clearInterval(timer);
  }, [folder, activeMailbox, search]);

  // Bulk campaign polling & preview
  useEffect(() => {
    if (!bulkOpen && !bulkSending) return;
    const poll = async () => {
      try {
        const data = await safeJson(await adminApi('/mail/bulk-status'));
        if (data.ok && data.campaign) {
          setBulkStatus(data.campaign);
          setBulkSending(data.campaign.status === 'running' || data.campaign.status === 'sending');
        }
      } catch (_) {}
    };
    poll();
    const t = setInterval(poll, 1600);
    return () => clearInterval(t);
  }, [bulkOpen, bulkSending]);

  useEffect(() => {
    if (!bulkOpen) return;
    const t = setTimeout(async () => {
      try {
        setBulkPreviewLoading(true);
        const data = await safeJson(
          await adminApi(`/mail/recipients-preview?segment=${bulkSegment}&manual=${encodeURIComponent(bulkManualEmails)}`)
        );
        if (data.ok) setBulkCount(data.count || 0);
      } finally {
        setBulkPreviewLoading(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [bulkOpen, bulkSegment, bulkManualEmails]);

  // Filtered emails for Inbox tabs & chips
  const displayedEmails = useMemo(() => {
    let list = emails;
    if (folder === 'inbox' && inboxTab !== 'all' && !activeMailbox && !search.trim()) {
      list = list.filter((m) => (m.category || 'primary') === inboxTab);
    }
    if (filterChip === 'unread') list = list.filter((m) => !m.isRead);
    if (filterChip === 'starred') list = list.filter((m) => m.isStarred);
    return list;
  }, [emails, folder, inboxTab, filterChip, activeMailbox, search]);

  // Open an email (or re-open a Draft directly inside Compose!)
  const handleSelectEmail = async (em: EmailItem) => {
    if (em.folder === 'draft') {
      openComposeWith({
        draftId: em.id,
        from: em.fromEmail || activeMailbox || customAddresses[0]?.email || brand.supportEmail,
        to: em.toEmail || em.to || '',
        cc: typeof em.cc === 'string' ? em.cc : '',
        bcc: typeof em.bcc === 'string' ? em.bcc : '',
        subject: em.subject === '(No Subject)' ? '' : em.subject,
        html: em.bodyHtml || (em.bodyText || '').replace(/\n/g, '<br/>'),
        attachments: (em.attachments || []).map((a, i) => ({
          id: `draft_att_${i}`,
          name: a.filename || a.name || 'attachment',
          size: a.size || 0,
          type: a.type || '',
          url: a.url || '',
        })),
      });
      return;
    }

    setSelectedEmail(em);
    setReplyMode(null);
    setAiSummary('');
    if (!em.isRead) {
      setEmails((prev) => prev.map((x) => (x.id === em.id ? { ...x, isRead: true } : x)));
      try {
        const res = await adminApi(`/mail/${em.id}`);
        const data = await safeJson(res);
        if (data.ok && data.email) setSelectedEmail(data.email);
        setCounts((prev) => {
          const nextUnread = Math.max(0, prev.unread - 1);
          onUnreadChange?.(nextUnread);
          return { ...prev, unread: nextUnread };
        });
      } catch (_) {}
    }
  };

  // Open Compose helper
  const openComposeWith = (preset?: {
    draftId?: string;
    from?: string;
    to?: string;
    cc?: string;
    bcc?: string;
    subject?: string;
    html?: string;
    attachments?: Array<{ id: string; name: string; size: number; type: string; url: string }>;
  }) => {
    const defaultFrom = preset?.from || activeMailbox || customAddresses[0]?.email || brand.supportEmail;
    setComposeDraftId(preset?.draftId || '');
    setComposeFrom(defaultFrom);
    setComposeTo(preset?.to || '');
    setComposeCc(preset?.cc || '');
    setComposeBcc(preset?.bcc || '');
    setShowCc(Boolean(preset?.cc));
    setShowBcc(Boolean(preset?.bcc));
    setComposeSubject(preset?.subject || '');
    setComposeAttachments(preset?.attachments || []);
    setComposeError('');
    setAiPromptOpen(false);
    setComposeOpen(true);
    setComposeMinimized(false);
    setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = preset?.html || '';
      }
    }, 30);
  };

  // Start inline Reply / Reply All / Forward (FIXED: never replies to yourself on Sent mail!)
  const openInlineReply = (mode: 'reply' | 'replyAll' | 'forward') => {
    if (!selectedEmail) return;
    const isSentMail = selectedEmail.folder === 'sent';
    const smartTarget = isSentMail ? (selectedEmail.toEmail || selectedEmail.to || '') : (selectedEmail.fromEmail || selectedEmail.from || '');
    const defaultSender =
      (isSentMail ? selectedEmail.fromEmail : selectedEmail.toEmail) ||
      activeMailbox ||
      customAddresses[0]?.email ||
      brand.supportEmail;
    const matchedSender = customAddresses.find((a) => a.email.toLowerCase() === String(defaultSender).toLowerCase())?.email || customAddresses[0]?.email || brand.supportEmail;

    setReplyMode(mode);
    setReplyFrom(matchedSender);
    setReplyTo(mode === 'forward' ? '' : smartTarget);
    setReplyCc(mode === 'replyAll' && typeof selectedEmail.cc === 'string' ? selectedEmail.cc : '');
    setReplyText(
      mode === 'forward'
        ? `\n\n---------- Forwarded message ----------\nFrom: ${selectedEmail.from}\nSubject: ${selectedEmail.subject}\n\n${selectedEmail.bodyText || ''}`
        : ''
    );
  };

  // Send Inline Reply / Forward
  const handleSendReply = async () => {
    if (!selectedEmail) return;
    if (!replyTo.trim() || !replyTo.includes('@')) {
      showToast('Please enter a valid recipient email');
      return;
    }
    if (!replyText.trim()) {
      showToast('Please type your message');
      return;
    }
    setReplySending(true);
    try {
      const prefix = replyMode === 'forward' ? 'Fwd: ' : 'Re: ';
      const cleanSubj = selectedEmail.subject || '(No Subject)';
      const subj = cleanSubj.toLowerCase().startsWith(prefix.trim().toLowerCase()) ? cleanSubj : `${prefix}${cleanSubj}`;
      const sigHtml = useSignature ? buildSignatureHtml(signature, brand.storeName) : '';
      const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14.5px;color:#111827;line-height:1.65;">${replyText.replace(/\n/g, '<br/>')}</div>${sigHtml}`;
      const fromLabel = customAddresses.find((a) => a.email === replyFrom)?.label;
      const fromName = fromLabel ? `${brand.storeName} · ${fromLabel}` : `${brand.storeName} Support`;

      const res = await adminApi('/mail/send', {
        method: 'POST',
        body: JSON.stringify({
          to: replyTo.trim(),
          cc: replyCc.trim() || undefined,
          subject: subj,
          html,
          text: replyText.trim(),
          from: replyFrom || customAddresses[0]?.email || brand.supportEmail,
          fromName,
        }),
      });
      const data = await safeJson(res);
      if (data.ok) {
        setReplyMode(null);
        setReplyText('');
        if (data.delivery && data.delivery.ok === false) {
          showToast(`Saved in Sent, but delivery failed: ${data.delivery.error || 'SMTP error'}`);
        } else {
          showToast(`Sent from ${replyFrom} via ${brand.mailHost}`);
        }
        loadEmails(folder, activeMailbox, search, true);
      } else {
        showToast(data.error || 'Failed to send');
      }
    } finally {
      setReplySending(false);
    }
  };

  // Send Compose
  const handleSendCompose = async () => {
    if (!composeTo.trim() || !composeTo.includes('@')) {
      setComposeError('Please enter a valid recipient email');
      return;
    }
    if (!composeSubject.trim()) {
      setComposeError('Subject cannot be empty');
      return;
    }
    const rawHtml = editorRef.current?.innerHTML || '';
    const plainText = editorRef.current?.innerText || '';
    if (!plainText.trim() && composeAttachments.length === 0) {
      setComposeError('Message body cannot be empty');
      return;
    }

    setSending(true);
    setComposeError('');
    try {
      const sigHtml = useSignature ? buildSignatureHtml(signature, brand.storeName) : '';
      const finalHtml = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14.5px;color:#111827;line-height:1.65;">${rawHtml}</div>${sigHtml}`;
      const fromLabel = customAddresses.find((a) => a.email === composeFrom)?.label;
      const fromName = fromLabel ? `${brand.storeName} · ${fromLabel}` : `${brand.storeName} Support`;

      const res = await adminApi('/mail/send', {
        method: 'POST',
        body: JSON.stringify({
          draftId: composeDraftId || undefined,
          to: composeTo.trim(),
          cc: showCc && composeCc.trim() ? composeCc.trim() : undefined,
          bcc: showBcc && composeBcc.trim() ? composeBcc.trim() : undefined,
          subject: composeSubject.trim(),
          html: finalHtml,
          text: plainText.trim(),
          from: composeFrom || brand.supportEmail,
          fromName,
          attachments: composeAttachments.map((a) => ({
            filename: a.name,
            name: a.name,
            url: a.url,
            size: a.size,
            type: a.type,
          })),
        }),
      });
      const data = await safeJson(res);
      if (data.ok) {
        setComposeOpen(false);
        setComposeDraftId('');
        if (data.delivery && data.delivery.ok === false) {
          showToast(`Delivery warning: ${data.delivery.error || 'SMTP error'}`);
        } else {
          showToast(`Email sent from ${composeFrom} via ${brand.mailHost}`);
        }
        loadEmails(folder, activeMailbox, search, true);
      } else {
        setComposeError(data.error || 'Failed to send email');
      }
    } catch (e: any) {
      setComposeError(e.message || 'Network error');
    } finally {
      setSending(false);
    }
  };

  // Save Real Draft
  const handleSaveDraft = async () => {
    setSavingDraft(true);
    try {
      const rawHtml = editorRef.current?.innerHTML || '';
      const plainText = editorRef.current?.innerText || '';
      const res = await adminApi('/mail/draft', {
        method: 'POST',
        body: JSON.stringify({
          id: composeDraftId || undefined,
          from: composeFrom || brand.supportEmail,
          to: composeTo.trim(),
          cc: showCc ? composeCc.trim() : '',
          bcc: showBcc ? composeBcc.trim() : '',
          subject: composeSubject.trim() || '(No Subject)',
          html: rawHtml,
          text: plainText,
          attachments: composeAttachments.map((a) => ({
            filename: a.name,
            name: a.name,
            url: a.url,
            size: a.size,
            type: a.type,
          })),
        }),
      });
      const data = await safeJson(res);
      if (data.ok && data.draft) {
        setComposeDraftId(data.draft.id);
        if (data.counts) setCounts(data.counts);
        showToast('Draft saved to Drafts folder');
        if (folder === 'drafts') loadEmails('drafts', activeMailbox, search, true);
      }
    } finally {
      setSavingDraft(false);
    }
  };

  // Saika AI Write / Polish inside Compose
  const handleAiWrite = async () => {
    const existingText = editorRef.current?.innerText?.trim() || '';
    const promptToUse = aiPrompt.trim() || existingText;
    if (!promptToUse) {
      showToast('Write a short idea first for Saika AI');
      return;
    }
    setAiWriting(true);
    try {
      const res = await adminApi('/mail/ai-assist', {
        method: 'POST',
        body: JSON.stringify({
          mode: existingText && !aiPrompt.trim() ? 'polish' : 'write',
          prompt: promptToUse,
          subject: composeSubject,
          tone: aiTone,
        }),
      });
      const data = await safeJson(res);
      if (data.ok) {
        if (data.subject && !composeSubject.trim()) setComposeSubject(data.subject);
        else if (data.subject && aiPrompt.trim()) setComposeSubject(data.subject);
        if (data.body && editorRef.current) {
          editorRef.current.innerHTML = String(data.body).replace(/\n/g, '<br/>');
        }
        setAiPromptOpen(false);
        setAiPrompt('');
        showToast('Saika AI drafted your email');
      }
    } finally {
      setAiWriting(false);
    }
  };

  // Saika AI Smart Reply inside Reader
  const handleAiSmartReply = async () => {
    if (!selectedEmail) return;
    if (!replyMode) openInlineReply('reply');
    setAiReplying(true);
    try {
      const res = await adminApi('/mail/ai-assist', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'smart_reply',
          email: selectedEmail,
          tone: 'professional',
        }),
      });
      const data = await safeJson(res);
      if (data.ok && data.body) {
        setReplyText(String(data.body));
        showToast('Saika AI generated a smart reply');
      }
    } finally {
      setAiReplying(false);
    }
  };

  // Saika AI Summarize inside Reader
  const handleAiSummarize = async () => {
    if (!selectedEmail) return;
    setAiSummarizing(true);
    try {
      const res = await adminApi('/mail/ai-assist', {
        method: 'POST',
        body: JSON.stringify({ mode: 'summarize', email: selectedEmail }),
      });
      const data = await safeJson(res);
      if (data.ok && data.summary) setAiSummary(String(data.summary));
    } finally {
      setAiSummarizing(false);
    }
  };

  // Attachments upload (FIXED filename preserved!)
  const handleAttachUpload = async (files: FileList | null, isImg = false) => {
    if (!files || files.length === 0) return;
    setAttachUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 25 * 1024 * 1024) {
          showToast(`"${file.name}" exceeds 25MB limit`);
          continue;
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ''));
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        const data = await safeJson(
          await adminApi('/mail/upload-attachment', {
            method: 'POST',
            body: JSON.stringify({
              dataUrl,
              filename: file.name,
              name: file.name,
              mimeType: file.type || (isImg ? 'image/jpeg' : 'application/octet-stream'),
            }),
          })
        );
        if (data.ok) {
          setComposeAttachments((prev) => [
            ...prev,
            {
              id: `att_${Date.now()}_${i}`,
              name: data.filename || file.name,
              size: data.size || file.size,
              type: data.type || file.type,
              url: data.url,
            },
          ]);
        } else {
          showToast(data.error || 'Attachment upload failed');
        }
      }
    } finally {
      setAttachUploading(false);
      if (attachFileRef.current) attachFileRef.current.value = '';
      if (attachImageRef.current) attachImageRef.current.value = '';
    }
  };

  // Row / Reader actions
  const toggleStar = async (e: React.MouseEvent, em: EmailItem) => {
    e.stopPropagation();
    const next = !em.isStarred;
    setEmails((prev) => prev.map((x) => (x.id === em.id ? { ...x, isStarred: next } : x)));
    if (selectedEmail?.id === em.id) setSelectedEmail({ ...selectedEmail, isStarred: next });
    const data = await safeJson(
      await adminApi(`/mail/${em.id}`, { method: 'PATCH', body: JSON.stringify({ isStarred: next }) })
    );
    if (data.ok && data.counts) setCounts(data.counts);
    if (folder === 'starred' && !next) loadEmails('starred', activeMailbox, search, true);
  };

  const toggleRead = async (e: React.MouseEvent | null, em: EmailItem) => {
    e?.stopPropagation();
    const next = !em.isRead;
    setEmails((prev) => prev.map((x) => (x.id === em.id ? { ...x, isRead: next } : x)));
    if (selectedEmail?.id === em.id) setSelectedEmail({ ...selectedEmail, isRead: next });
    const data = await safeJson(
      await adminApi(`/mail/${em.id}`, { method: 'PATCH', body: JSON.stringify({ isRead: next }) })
    );
    if (data.ok && data.counts) {
      setCounts(data.counts);
      onUnreadChange?.(data.counts.unread || 0);
    }
  };

  const deleteEmail = async (e: React.MouseEvent | null, em: EmailItem) => {
    e?.stopPropagation();
    const perm = em.folder === 'trash' || em.folder === 'draft';
    if (perm && !window.confirm('Delete permanently?')) return;
    setEmails((prev) => prev.filter((x) => x.id !== em.id));
    if (selectedEmail?.id === em.id) setSelectedEmail(null);
    const data = await safeJson(
      await adminApi(`/mail/${em.id}${perm ? '?permanent=true' : ''}`, { method: 'DELETE' })
    );
    if (data.ok && data.counts) setCounts(data.counts);
    showToast(perm ? 'Deleted permanently' : 'Moved to Trash');
  };

  const restoreEmail = async (em: EmailItem) => {
    setEmails((prev) => prev.filter((x) => x.id !== em.id));
    if (selectedEmail?.id === em.id) setSelectedEmail(null);
    const data = await safeJson(
      await adminApi(`/mail/${em.id}`, { method: 'PATCH', body: JSON.stringify({ folder: 'inbox' }) })
    );
    if (data.ok && data.counts) setCounts(data.counts);
    showToast('Restored to Inbox');
  };

  const handleBatchTrash = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    const perm = folder === 'trash' || folder === 'drafts';
    if (perm && !window.confirm(`Permanently delete ${ids.length} email(s)?`)) return;
    setSelectedIds(new Set());
    setEmails((prev) => prev.filter((x) => !ids.includes(x.id)));
    if (selectedEmail && ids.includes(selectedEmail.id)) setSelectedEmail(null);
    const data = await safeJson(
      await adminApi('/mail/batch-delete', { method: 'POST', body: JSON.stringify({ ids, permanent: perm }) })
    );
    if (data.ok && data.counts) setCounts(data.counts);
    showToast(perm ? `Deleted ${ids.length} permanently` : `Moved ${ids.length} to Trash`);
  };

  const handleBatchMarkRead = async (isRead: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setSelectedIds(new Set());
    for (const id of ids) {
      await adminApi(`/mail/${id}`, { method: 'PATCH', body: JSON.stringify({ isRead }) }).catch(() => {});
    }
    loadEmails(folder, activeMailbox, search, true);
  };

  const handleEmptyTrash = async () => {
    if (!window.confirm('Empty entire Trash permanently?')) return;
    const data = await safeJson(await adminApi('/mail/empty-trash', { method: 'POST' }));
    if (data.ok) {
      setEmails([]);
      setSelectedEmail(null);
      if (data.counts) setCounts(data.counts);
      showToast('Trash emptied');
    }
  };

  // Print / Save PDF of opened email
  const handlePrintEmail = () => {
    if (!selectedEmail) return;
    const w = window.open('', '_blank', 'width=820,height=740');
    if (!w) return;
    w.opener = null;
    const safeSubject = escapeEmailHtml(selectedEmail.subject);
    const safeFrom = escapeEmailHtml(selectedEmail.from);
    const safeTo = escapeEmailHtml(selectedEmail.to);
    const safeDate = escapeEmailHtml(new Date(selectedEmail.createdAt).toLocaleString());
    const safeBody = safeSelectedEmailHtml || `<pre style="white-space:pre-wrap;font-family:inherit;">${escapeEmailHtml(selectedEmail.bodyText || '')}</pre>`;
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${safeSubject}</title><style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;padding:32px;color:#111827;line-height:1.65;}h2{margin:0 0 8px;}.meta{color:#475569;font-size:13px;border-bottom:1px solid #e2e8f0;padding-bottom:14px;margin-bottom:20px;}img{max-width:100%;height:auto}</style></head><body><h2>${safeSubject}</h2><div class="meta"><b>From:</b> ${safeFrom}<br/><b>To:</b> ${safeTo}<br/><b>Date:</b> ${safeDate}</div><div>${safeBody}</div></body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 250);
  };

  // Mailboxes add/remove
  const handleAddMailbox = async () => {
    if (!newAddrEmail.trim().includes('@')) {
      setAddrError(`Enter a valid address (e.g. billing@${brand.domain})`);
      return;
    }
    setAddrBusy(true);
    setAddrError('');
    try {
      const data = await safeJson(
        await adminApi('/mail/addresses', {
          method: 'POST',
          body: JSON.stringify({ email: newAddrEmail.trim(), label: newAddrLabel.trim() || newAddrEmail.split('@')[0] }),
        })
      );
      if (data.ok) {
        setCustomAddresses(data.addresses || []);
        setNewAddrEmail('');
        setNewAddrLabel('');
        showToast('Mailbox added');
      } else {
        setAddrError(data.error || 'Failed to add');
      }
    } finally {
      setAddrBusy(false);
    }
  };

  const handleDeleteMailbox = async (email: string) => {
    if (!window.confirm(`Remove mailbox ${email}?`)) return;
    const data = await safeJson(await adminApi(`/mail/addresses/${encodeURIComponent(email)}`, { method: 'DELETE' }));
    if (data.ok) {
      setCustomAddresses(data.addresses || []);
      if (activeMailbox === email) setActiveMailbox('');
      showToast(`Removed ${email}`);
    }
  };

  // Bulk Campaign launch
  const handleStartBulk = async () => {
    if (!bulkSubject.trim() || !bulkBody.trim()) {
      setBulkError('Subject and message body are required');
      return;
    }
    setBulkError('');
    setBulkSending(true);
    try {
      const data = await safeJson(
        await adminApi('/mail/bulk-send', {
          method: 'POST',
          body: JSON.stringify({
            segment: bulkSegment,
            manualEmails: bulkManualEmails,
            from: bulkFrom || brand.supportEmail,
            fromName: bulkFromName || `${brand.storeName} Official`,
            subject: bulkSubject.trim(),
            html: `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:14.5px;color:#111827;line-height:1.65;">${bulkBody.replace(/\n/g, '<br/>')}</div>`,
            text: bulkBody,
          }),
        })
      );
      if (data.ok) {
        if (data.campaign) setBulkStatus(data.campaign);
        showToast(`Campaign started for ${data.count} recipient(s)`);
      } else {
        setBulkError(data.error || 'Failed to start campaign');
        setBulkSending(false);
      }
    } catch (e: any) {
      setBulkError(e.message || 'Network error');
      setBulkSending(false);
    }
  };

  const handleStopBulk = async () => {
    await adminApi('/mail/bulk-stop', { method: 'POST' });
    setBulkSending(false);
    showToast('Bulk campaign stopped');
  };

  // Save Signature / Branding / Purge Demo
  const handleSaveSignature = async () => {
    const data = await safeJson(await adminApi('/mail/signature', { method: 'POST', body: JSON.stringify(signature) }));
    if (data.ok) showToast('Email signature saved');
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setLogoUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = reject;
        r.readAsDataURL(f);
      });
      const data = await safeJson(await adminApi('/upload', { method: 'POST', body: JSON.stringify({ dataUrl }) }));
      if (data.url) setTempLogo(data.url);
    } finally {
      setLogoUploading(false);
    }
  };

  const handleSaveBranding = () => {
    setWorkspaceLogo(tempLogo.trim());
    setWorkspaceTitle(tempTitle.trim());
    if (tempLogo.trim()) localStorage.setItem('wm_workspace_logo', tempLogo.trim());
    else localStorage.removeItem('wm_workspace_logo');
    if (tempTitle.trim()) localStorage.setItem('wm_workspace_title', tempTitle.trim());
    else localStorage.removeItem('wm_workspace_title');
    showToast('Workspace branding updated');
  };

  const handlePurgeDemo = async () => {
    if (!window.confirm('Remove sample/demo emails only? Your real emails will stay safe.')) return;
    const data = await safeJson(await adminApi('/mail/purge-demo', { method: 'POST' }));
    if (data.ok) {
      if (data.counts) setCounts(data.counts);
      loadEmails(folder, activeMailbox, search, true);
      showToast(data.removed > 0 ? `Removed ${data.removed} demo email(s)` : 'No demo emails found — inbox is already 100% live');
    }
  };

  const handleContactAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f || !selectedEmail) return;
    const targetEmail = selectedEmail.senderStats?.email || (selectedEmail.folder === 'sent' ? selectedEmail.toEmail : selectedEmail.fromEmail) || '';
    if (!targetEmail) return;
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = reject;
        r.readAsDataURL(f);
      });
      const up = await safeJson(await adminApi('/upload', { method: 'POST', body: JSON.stringify({ dataUrl }) }));
      if (!up.url) {
        showToast(up.error || 'Failed to upload photo');
        return;
      }
      const saved = await safeJson(
        await adminApi('/mail/contact-avatar', {
          method: 'POST',
          body: JSON.stringify({ email: targetEmail, avatar: up.url, name: selectedEmail.fromName }),
        })
      );
      if (saved.ok) {
        setSelectedEmail((prev) => (prev ? { ...prev, senderAvatar: up.url } : null));
        setEmails((prev) =>
          prev.map((m) => (m.senderStats?.email === targetEmail ? { ...m, senderAvatar: up.url } : m))
        );
        showToast(`Profile photo saved for ${targetEmail}`);
      }
    } finally {
      if (contactPhotoRef.current) contactPhotoRef.current.value = '';
    }
  };

  const applyFormat = (cmd: string, val?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, val);
  };

  const effectiveLogo = workspaceLogo || brand.logo || '/uploads/logo_secrate_emblem.png';
  const effectiveTitle = workspaceTitle || `${brand.storeName} Mail`;

  return (
    <div className={`wm-shell ${selectedEmail ? 'has-selection' : ''}`}>
      {/* ==================== 1. RAZOR-CLEAN TOP BAR ==================== */}
      <header className="wm-topbar">
        <div className="wm-brand">
          <div className="wm-brand-avatar">
            <img
              src={effectiveLogo}
              alt={brand.storeName}
              onError={(e) => { (e.currentTarget as HTMLElement).style.display = 'none'; }}
            />
          </div>
          <div>
            <div className="wm-brand-title">
              <span>{effectiveTitle}</span>
              <span className="wm-live-pill">Live</span>
            </div>
            <div className="wm-brand-sub">@{brand.domain}</div>
          </div>
        </div>

        <div className="wm-search-wrap">
          <span className="wm-search-icon"><Icon.Search /></span>
          <input
            type="text"
            className="wm-search-input"
            placeholder="Search mail, sender, subject, order..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className="wm-search-clear" onClick={() => setSearch('')} title="Clear search">×</button>
          )}
        </div>

        <div className="wm-top-actions">
          <button className="wm-btn wm-btn-primary" onClick={() => setBulkOpen(true)}>
            <Icon.Campaign />
            <span>Bulk Campaign</span>
          </button>
          <button className="wm-btn" onClick={() => setMailboxesModalOpen(true)}>
            <Icon.Mail />
            <span>Mailboxes ({customAddresses.length})</span>
          </button>
          <button
            className="wm-btn"
            onClick={() => {
              setTempLogo(workspaceLogo || brand.logo);
              setTempTitle(effectiveTitle);
              setSettingsOpen(true);
            }}
            title="Mail Settings, Signature & Routing"
          >
            <Icon.Settings />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* ==================== 2. 3-PANE SPLIT WORKSPACE ==================== */}
      <div className="wm-body">
        {/* PANE 1: LEFT NAVIGATION RAIL */}
        <aside className="wm-sidebar">
          <button className="wm-compose-btn" onClick={() => openComposeWith()}>
            <Icon.Pen />
            <span>Compose</span>
          </button>

          <nav className="wm-nav-list">
            {[
              { id: 'inbox', label: 'Inbox', icon: <Icon.Inbox />, count: counts.unread },
              { id: 'starred', label: 'Starred', icon: <Icon.Star />, count: counts.starred },
              { id: 'sent', label: 'Sent', icon: <Icon.Send />, count: counts.sent },
              { id: 'drafts', label: 'Drafts', icon: <Icon.Draft />, count: counts.draft },
              { id: 'trash', label: 'Trash', icon: <Icon.Trash />, count: counts.trash },
            ].map((f) => (
              <button
                key={f.id}
                className={`wm-nav-item ${folder === f.id ? 'active' : ''}`}
                onClick={() => {
                  setFolder(f.id as any);
                  setSelectedIds(new Set());
                }}
              >
                <span className="wm-nav-left">
                  {f.icon}
                  <span>{f.label}</span>
                </span>
                {f.count > 0 && <span className="wm-nav-count">{f.count}</span>}
              </button>
            ))}
          </nav>

          <div className="wm-divider" />

          <div className="wm-section-head">
            <span>Mailboxes</span>
            <button
              className="wm-btn-icon"
              style={{ width: 22, height: 22 }}
              onClick={() => setMailboxesModalOpen(true)}
              title="Add or manage mailboxes"
            >
              <Icon.Plus />
            </button>
          </div>

          <div className="wm-mailbox-list">
            <button
              className={`wm-mailbox-item ${activeMailbox === '' ? 'active' : ''}`}
              onClick={() => setActiveMailbox('')}
            >
              <span className="wm-nav-left">
                <span className="wm-mailbox-dot" style={{ background: '#64748b' }} />
                <span className="wm-mailbox-name">All Mailboxes</span>
              </span>
              {counts.unread > 0 && <span className="wm-nav-count">{counts.unread}</span>}
            </button>

            {customAddresses.map((addr) => {
              const mc = counts.mailboxCounts?.[addr.email.toLowerCase()];
              const isHr = addr.email.toLowerCase().startsWith('hr@');
              return (
                <button
                  key={addr.email}
                  className={`wm-mailbox-item ${activeMailbox === addr.email ? 'active' : ''}`}
                  onClick={() => setActiveMailbox(activeMailbox === addr.email ? '' : addr.email)}
                  title={addr.email}
                >
                  <span className="wm-nav-left">
                    <span className={`wm-mailbox-dot ${isHr ? 'hr' : ''}`} />
                    <span className="wm-mailbox-name">{addr.label}</span>
                  </span>
                  {mc && mc.unread > 0 ? (
                    <span className="wm-nav-count">{mc.unread}</span>
                  ) : mc && mc.total > 0 ? (
                    <span style={{ fontSize: 10.5, color: '#64748b' }}>{mc.total}</span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="wm-server-foot">
            <div className="wm-server-line">
              <span className="wm-status-dot" />
              <span>{brand.mailHost}</span>
            </div>
            <div>HR AI Desk: {brand.hrEmail}</div>
            <div>OTP Reserve: Resend Locked</div>
          </div>
        </aside>

        {/* PANE 2: MIDDLE MESSAGE LIST */}
        <div className="wm-list-pane">
          <div className="wm-list-toolbar">
            <div className="wm-toolbar-left">
              <input
                type="checkbox"
                checked={displayedEmails.length > 0 && selectedIds.size === displayedEmails.length}
                onChange={() => {
                  if (selectedIds.size === displayedEmails.length) setSelectedIds(new Set());
                  else setSelectedIds(new Set(displayedEmails.map((x) => x.id)));
                }}
                style={{ cursor: 'pointer', accentColor: '#8b5cf6' }}
                title="Select all"
              />
              <button
                className="wm-btn-icon"
                onClick={() => {
                  setRefreshing(true);
                  loadEmails(folder, activeMailbox, search);
                }}
                title="Refresh"
              >
                <Icon.Refresh spin={refreshing} />
              </button>

              {selectedIds.size > 0 && (
                <>
                  <button className="wm-btn-icon danger" onClick={handleBatchTrash} title="Delete selected">
                    <Icon.Trash />
                  </button>
                  <button className="wm-btn-icon" onClick={() => handleBatchMarkRead(true)} title="Mark read">
                    <Icon.MailOpen />
                  </button>
                  <span style={{ fontSize: 11.5, color: '#a78bfa', fontWeight: 600 }}>{selectedIds.size} selected</span>
                </>
              )}
            </div>

            {folder === 'trash' && displayedEmails.length > 0 && (
              <button
                className="wm-chip"
                style={{ color: '#fca5a5', borderColor: 'rgba(239,68,68,0.35)' }}
                onClick={handleEmptyTrash}
              >
                Empty Trash
              </button>
            )}
          </div>

          {activeMailbox && (
            <div className="wm-mailbox-banner">
              <span>Mailbox: <b>{activeMailbox}</b></span>
              <button onClick={() => setActiveMailbox('')}>Show All</button>
            </div>
          )}

          {folder === 'inbox' && !activeMailbox && !search.trim() && (
            <div className="wm-tabs-bar">
              {[
                { id: 'all', label: 'All', count: emails.length },
                { id: 'primary', label: 'Primary', count: emails.filter((m) => (m.category || 'primary') === 'primary').length },
                { id: 'orders', label: 'Orders', count: emails.filter((m) => m.category === 'orders').length },
                { id: 'updates', label: 'Updates', count: emails.filter((m) => m.category === 'updates').length },
              ].map((t) => (
                <button
                  key={t.id}
                  className={`wm-tab-btn ${inboxTab === t.id ? 'active' : ''}`}
                  onClick={() => setInboxTab(t.id as any)}
                >
                  {t.label}
                  <span style={{ marginLeft: 6, opacity: .72, fontSize: 10 }}>{t.count}</span>
                </button>
              ))}
            </div>
          )}

          <div className="wm-filter-strip">
            <div className="wm-chips">
              {(['all', 'unread', 'starred'] as const).map((c) => (
                <button
                  key={c}
                  className={`wm-chip ${filterChip === c ? 'active' : ''}`}
                  onClick={() => setFilterChip(c)}
                >
                  {c === 'all' ? 'All' : c === 'unread' ? 'Unread' : 'Starred'}
                </button>
              ))}
            </div>
            <span style={{ fontSize: 11, color: '#64748b' }}>{displayedEmails.length} msg</span>
          </div>

          <div className="wm-list-scroll">
            {loading && displayedEmails.length === 0 ? (
              <div style={{ padding: 36, textAlign: 'center', color: '#7c759a', fontSize: 13 }}>Loading messages...</div>
            ) : displayedEmails.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: '#7c759a', fontSize: 13 }}>
                No emails in this view.
              </div>
            ) : (
              displayedEmails.map((em) => {
                const isSelected = selectedEmail?.id === em.id;
                const isSentOrDraft = em.folder === 'sent' || em.folder === 'draft';
                const displayWho = isSentOrDraft ? `To: ${em.toEmail || em.to || '(No recipient)'}` : (em.fromName || em.fromEmail || em.from);
                const initial = (em.staffInfo?.name || (isSentOrDraft ? em.toName : em.fromName) || em.fromEmail || 'M').charAt(0).toUpperCase();
                return (
                  <div
                    key={em.id}
                    className={`wm-row ${!em.isRead ? 'unread' : ''} ${isSelected ? 'selected' : ''}`}
                    onClick={() => handleSelectEmail(em)}
                  >
                    <div className="wm-row-check">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(em.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (next.has(em.id)) next.delete(em.id);
                          else next.add(em.id);
                          setSelectedIds(next);
                        }}
                        style={{ cursor: 'pointer', accentColor: '#8b5cf6' }}
                      />
                      <button
                        className="wm-btn-icon"
                        style={{ width: 22, height: 22 }}
                        onClick={(e) => toggleStar(e, em)}
                        title={em.isStarred ? 'Unstar' : 'Star'}
                      >
                        <Icon.Star filled={em.isStarred} />
                      </button>
                    </div>

                    <SmartSenderAvatar em={em} size={34} />

                    <div className="wm-row-main">
                      <div className="wm-row-top">
                        <div className="wm-row-sender">
                          {!em.isRead && <span className="wm-unread-dot" />}
                          <span>{displayWho}</span>
                        </div>
                        <span className="wm-row-time">{formatSmartTime(em.createdAt)}</span>
                      </div>
                      <div className="wm-row-subj">{em.subject || '(No Subject)'}</div>
                      <div className="wm-row-snip">{cleanEmailSnippet(em.snippet, em.bodyText)}</div>

                      <div className="wm-row-badges">
                        {em.folder === 'draft' && <span className="wm-badge draft">Draft</span>}
                        {em.orderInfo && <span className="wm-badge order">Order #{em.orderInfo.id}</span>}
                        {em.staffInfo && <span className="wm-badge staff">{em.staffInfo.designation || 'Staff'}</span>}
                        {em.deliveryStatus === 'failed' && <span className="wm-badge failed">Failed</span>}
                        {em.attachments && em.attachments.length > 0 && (
                          <span className="wm-badge attach"><Icon.Clip /> {em.attachments.length}</span>
                        )}
                      </div>
                    </div>

                    <div className="wm-row-hover-actions" onClick={(e) => e.stopPropagation()}>
                      <button className="wm-btn-icon" style={{ width: 26, height: 26 }} onClick={(e) => toggleRead(e, em)} title={em.isRead ? 'Mark unread' : 'Mark read'}>
                        <Icon.MailOpen />
                      </button>
                      <button className="wm-btn-icon danger" style={{ width: 26, height: 26 }} onClick={(e) => deleteEmail(e, em)} title="Delete">
                        <Icon.Trash />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* PANE 3: RIGHT REALISTIC READER & REPLY VIEW */}
        <main className="wm-reader-pane">
          {!selectedEmail ? (
            <div className="wm-reader-empty">
              <div className="wm-reader-empty-icon"><Icon.Mail /></div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#cbd5e1' }}>Select an email to read</div>
              <div style={{ fontSize: 12.5, maxWidth: 320, lineHeight: 1.6 }}>
                Click any message on the left to inspect its full content, customer order profile, or reply with Saika AI.
              </div>
              <button className="wm-btn wm-btn-primary" style={{ marginTop: 8 }} onClick={() => openComposeWith()}>
                <Icon.Pen />
                <span>Compose New Email</span>
              </button>
            </div>
          ) : (
            <>
              {/* Reader Action Toolbar */}
              <div className="wm-reader-bar">
                <div className="wm-toolbar-left">
                  <button className="wm-btn-icon wm-mobile-back" onClick={() => setSelectedEmail(null)} title="Back">
                    <Icon.Back />
                  </button>
                  <button className="wm-btn-icon" onClick={(e) => toggleStar(e, selectedEmail)} title="Star">
                    <Icon.Star filled={selectedEmail.isStarred} />
                  </button>
                  <button className="wm-btn-icon" onClick={(e) => toggleRead(e, selectedEmail)} title={selectedEmail.isRead ? 'Mark unread' : 'Mark read'}>
                    <Icon.MailOpen />
                  </button>
                  {selectedEmail.folder === 'trash' ? (
                    <button className="wm-btn-icon" onClick={() => restoreEmail(selectedEmail)} title="Restore to Inbox">
                      <Icon.Restore />
                    </button>
                  ) : null}
                  <button className="wm-btn-icon danger" onClick={(e) => deleteEmail(e, selectedEmail)} title="Delete">
                    <Icon.Trash />
                  </button>
                  <button className="wm-btn-icon" onClick={handlePrintEmail} title="Print / Save PDF">
                    <Icon.Printer />
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button
                    className="wm-btn wm-btn-ai"
                    style={{ height: 29, padding: '0 10px', fontSize: 11.5 }}
                    onClick={handleAiSummarize}
                    disabled={aiSummarizing}
                  >
                    <Icon.Sparkles />
                    <span>{aiSummarizing ? 'Summarizing...' : 'AI Summary'}</span>
                  </button>
                  <button
                    className="wm-btn"
                    style={{ height: 29, padding: '0 10px', fontSize: 11.5 }}
                    onClick={() => setPaperMode((m) => (m === 'light' ? 'dark' : 'light'))}
                    title="Switch Email Paper Theme"
                  >
                    {paperMode === 'light' ? <Icon.Moon /> : <Icon.Sun />}
                    <span>{paperMode === 'light' ? 'Dark Paper' : 'Light Paper'}</span>
                  </button>
                </div>
              </div>

              {/* Reader Content Scroll */}
              <div className="wm-reader-scroll">
                <div className="wm-subject-row">
                  <h1 className="wm-subject-title">{selectedEmail.subject || '(No Subject)'}</h1>
                  {selectedEmail.folder === 'sent' && (
                    selectedEmail.deliveryStatus === 'failed' ? (
                      <span className="wm-badge failed" style={{ padding: '4px 10px', fontSize: 11 }}>
                        Failed: {selectedEmail.deliveryError || 'Delivery error'}
                      </span>
                    ) : (
                      <span className="wm-badge order" style={{ padding: '4px 10px', fontSize: 11 }}>
                        Sent via {selectedEmail.deliveryVia === 'resend' ? 'Resend' : brand.mailHost}
                      </span>
                    )
                  )}
                </div>

                {/* Live Customer Order Profile Card */}
                {selectedEmail.orderInfo && (
                  <div className="wm-profile-card order">
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ecfdf5' }}>
                        Customer Order #{selectedEmail.orderInfo.id}
                      </div>
                      <div style={{ fontSize: 12, color: '#a7f3d0', marginTop: 2 }}>
                        {selectedEmail.orderInfo.customerName}
                        {selectedEmail.orderInfo.phone ? ` · ${selectedEmail.orderInfo.phone}` : ''}
                        {` · Latest: ৳${selectedEmail.orderInfo.total}`}
                        {selectedEmail.orderInfo.totalOrders && selectedEmail.orderInfo.totalOrders > 1
                          ? ` · ${selectedEmail.orderInfo.totalOrders} Orders (৳${selectedEmail.orderInfo.totalSpent || selectedEmail.orderInfo.total})`
                          : ''}
                      </div>
                    </div>
                    <span className="wm-badge order" style={{ padding: '4px 10px', textTransform: 'uppercase' }}>
                      {selectedEmail.orderInfo.status}
                    </span>
                  </div>
                )}

                {/* Live Staff HR Profile Card */}
                {selectedEmail.staffInfo && (
                  <div className="wm-profile-card staff">
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f0f9ff' }}>
                        Team Member: {selectedEmail.staffInfo.name}
                        {selectedEmail.staffInfo.employeeId ? ` (${selectedEmail.staffInfo.employeeId})` : ''}
                      </div>
                      <div style={{ fontSize: 12, color: '#bae6fd', marginTop: 2 }}>
                        {selectedEmail.staffInfo.designation}
                        {selectedEmail.staffInfo.department ? ` · ${selectedEmail.staffInfo.department}` : ''}
                        {selectedEmail.staffInfo.phone ? ` · ${selectedEmail.staffInfo.phone}` : ''}
                      </div>
                    </div>
                    <span className="wm-badge staff" style={{ padding: '4px 10px' }}>HR & Saika Linked</span>
                  </div>
                )}

                {/* AI Summary Box */}
                {aiSummary && (
                  <div className="wm-ai-summary-box">
                    <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#c4b5fd', marginBottom: 4 }}>
                      Saika AI Summary
                    </div>
                    {aiSummary}
                  </div>
                )}

                {/* Sender / Recipient Header Card with Real Avatar & Gmail-Style Details Toggle */}
                <div className="wm-meta-card">
                  <div className="wm-meta-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <input ref={contactPhotoRef} type="file" accept="image/*" hidden onChange={handleContactAvatarUpload} />
                      <SmartSenderAvatar
                        em={selectedEmail}
                        size={42}
                        editable
                        onClick={() => contactPhotoRef.current?.click()}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14.5, fontWeight: 700, color: '#f8fafc', wordBreak: 'break-word' }}>
                          {selectedEmail.fromName || selectedEmail.fromEmail}
                          <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 12, marginLeft: 6 }}>
                            &lt;{selectedEmail.fromEmail || selectedEmail.from}&gt;
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: '#a78bfa', marginTop: 2 }}>
                          To: {selectedEmail.to}
                          {selectedEmail.cc ? ` · Cc: ${selectedEmail.cc}` : ''}
                        </div>
                        <div className="wm-meta-actions">
                          <button className="wm-mini-link" onClick={() => setDetailsOpen(!detailsOpen)}>
                            <span>{detailsOpen ? 'Hide Details ▴' : 'Details ▾'}</span>
                          </button>
                          <button
                            className="wm-mini-link"
                            onClick={() => {
                              const target = selectedEmail.senderStats?.email || selectedEmail.fromEmail || '';
                              if (target) {
                                navigator.clipboard?.writeText(target).catch(() => {});
                                showToast(`Copied ${target}`);
                              }
                            }}
                          >
                            Copy Email
                          </button>
                          {selectedEmail.senderStats && (
                            <button
                              className="wm-mini-link"
                              onClick={() => setSearch(selectedEmail.senderStats?.email || '')}
                              title="Show all emails with this contact"
                            >
                              {selectedEmail.senderStats.totalMessages} Email{selectedEmail.senderStats.totalMessages > 1 ? 's' : ''}
                            </button>
                          )}
                          <button
                            className="wm-mini-link"
                            onClick={() => contactPhotoRef.current?.click()}
                            title="Upload a profile photo for this sender"
                          >
                            Set Photo
                          </button>
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#94a3b8', whiteSpace: 'nowrap', textAlign: 'right' }}>
                      <div>{new Date(selectedEmail.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
                      {selectedEmail.securityInfo?.mailedBy && (
                        <div style={{ fontSize: 10.5, color: '#34d399', marginTop: 3 }}>
                          TLS Verified · {selectedEmail.securityInfo.mailedBy}
                        </div>
                      )}
                    </div>
                  </div>

                  {detailsOpen && (
                    <div className="wm-details-grid">
                      <div className="wm-details-k">From:</div>
                      <div className="wm-details-v">{selectedEmail.from}</div>

                      <div className="wm-details-k">To:</div>
                      <div className="wm-details-v">{selectedEmail.to}</div>

                      {selectedEmail.cc && (
                        <>
                          <div className="wm-details-k">Cc:</div>
                          <div className="wm-details-v">{String(selectedEmail.cc)}</div>
                        </>
                      )}

                      <div className="wm-details-k">Date:</div>
                      <div className="wm-details-v">
                        {new Date(selectedEmail.createdAt).toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'medium' })}
                      </div>

                      <div className="wm-details-k">Subject:</div>
                      <div className="wm-details-v">{selectedEmail.subject || '(No Subject)'}</div>

                      <div className="wm-details-k">Mailed-by:</div>
                      <div className="wm-details-v">{selectedEmail.securityInfo?.mailedBy || brand.domain}</div>

                      <div className="wm-details-k">Signed-by:</div>
                      <div className="wm-details-v">{selectedEmail.securityInfo?.signedBy || brand.domain}</div>

                      <div className="wm-details-k">Security:</div>
                      <div className="wm-details-v" style={{ color: '#34d399' }}>
                        {selectedEmail.securityInfo?.encryption || 'Standard encryption (TLS)'}
                      </div>

                      <div className="wm-details-k">Folder:</div>
                      <div className="wm-details-v" style={{ textTransform: 'capitalize' }}>
                        {selectedEmail.folder} · {selectedEmail.category || 'primary'}
                      </div>
                    </div>
                  )}
                </div>

                {/* REALISTIC EMAIL PAPER CANVAS (GMAIL-GRADE ISOLATED IFRAME — ZERO CSS BLEED!) */}
                <div className={`wm-paper ${paperMode} ${safeEmailSrcDoc ? 'has-iframe' : ''}`}>
                  {safeEmailSrcDoc ? (
                    <iframe
                      ref={emailIframeRef}
                      key={`${selectedEmail.id}-${paperMode}`}
                      title={selectedEmail.subject || 'Email preview'}
                      className="wm-paper-iframe"
                      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                      srcDoc={safeEmailSrcDoc}
                      onLoad={syncEmailIframe}
                      style={{ height: iframeHeight }}
                    />
                  ) : (
                    <pre>{selectedEmail.bodyText || '(Empty message body)'}</pre>
                  )}
                </div>

                {/* Attachments Grid */}
                {selectedEmail.attachments && selectedEmail.attachments.length > 0 && (
                  <div style={{ background: '#141122', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, padding: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#c4b5fd', marginBottom: 10 }}>
                      <Icon.Clip />
                      <span>Attachments ({selectedEmail.attachments.length})</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 10 }}>
                      {selectedEmail.attachments.map((att, idx) => {
                        const name = att.filename || att.name || `attachment_${idx + 1}`;
                        const isImg = /\.(jpe?g|png|webp|gif|svg)$/i.test(name) || Boolean(att.type?.startsWith('image/'));
                        const fileUrl = att.url || (att.path?.startsWith('/uploads/') ? att.path : '');
                        return (
                          <div key={idx} style={{ background: '#1b172e', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {isImg && fileUrl && (
                              <a href={fileUrl} target="_blank" rel="noreferrer" style={{ display: 'block', height: 105, borderRadius: 6, overflow: 'hidden', background: '#0b0914' }}>
                                <img src={fileUrl} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                              </a>
                            )}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontSize: 12, fontWeight: 600, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                                {att.size ? <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{formatFileSize(att.size)}</div> : null}
                              </div>
                              {fileUrl && (
                                <a href={fileUrl} download={name} target="_blank" rel="noreferrer" className="wm-btn" style={{ height: 28, padding: '0 9px', fontSize: 11, textDecoration: 'none' }}>
                                  <Icon.Download />
                                  <span>Save</span>
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quick Reply / Reply All / Forward / AI Smart Reply Dock */}
                <div className="wm-reply-dock">
                  <button className="wm-btn wm-btn-primary" onClick={() => openInlineReply('reply')}>
                    <Icon.Reply />
                    <span>Reply</span>
                  </button>
                  <button className="wm-btn" onClick={() => openInlineReply('replyAll')}>
                    <Icon.Reply />
                    <span>Reply All</span>
                  </button>
                  <button className="wm-btn" onClick={() => openInlineReply('forward')}>
                    <Icon.Forward />
                    <span>Forward</span>
                  </button>
                  <button className="wm-btn wm-btn-ai" onClick={handleAiSmartReply} disabled={aiReplying}>
                    <Icon.Sparkles />
                    <span>{aiReplying ? 'Saika writing...' : 'Saika AI Smart Reply'}</span>
                  </button>
                </div>

                {/* Inline Reply Composer */}
                {replyMode && (
                  <div className="wm-inline-reply">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#c4b5fd' }}>
                        {replyMode === 'forward' ? 'Forward Email' : replyMode === 'replyAll' ? 'Reply All' : 'Reply'}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <select
                          className="wm-input"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }}
                          value={replyFrom}
                          onChange={(e) => setReplyFrom(e.target.value)}
                        >
                          {customAddresses.map((a) => (
                            <option key={a.email} value={a.email}>{a.email}</option>
                          ))}
                        </select>
                        <button className="wm-btn wm-btn-ai" style={{ height: 28, fontSize: 11.5 }} onClick={handleAiSmartReply} disabled={aiReplying}>
                          <Icon.Sparkles />
                          <span>{aiReplying ? 'Drafting...' : 'AI Reply'}</span>
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <input
                        className="wm-input"
                        placeholder="Recipient email..."
                        value={replyTo}
                        onChange={(e) => setReplyTo(e.target.value)}
                      />
                      <input
                        className="wm-input"
                        placeholder="Cc (optional)"
                        value={replyCc}
                        onChange={(e) => setReplyCc(e.target.value)}
                      />
                    </div>

                    <textarea
                      className="wm-textarea"
                      rows={5}
                      placeholder="Write your reply..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                    />

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#94a3b8', cursor: 'pointer' }}>
                        <input type="checkbox" checked={useSignature} onChange={(e) => setUseSignature(e.target.checked)} />
                        Include Signature
                      </label>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button className="wm-btn" onClick={() => setReplyMode(null)}>Cancel</button>
                        <button className="wm-btn wm-btn-primary" onClick={handleSendReply} disabled={replySending}>
                          <Icon.Send />
                          <span>{replySending ? 'Sending...' : 'Send Reply'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* ==================== 3. FLOATING REALISTIC COMPOSE WINDOW ==================== */}
      {composeOpen && (
        <div className={`wm-compose-win ${composeMaximized ? 'maximized' : ''}`}>
          <div className="wm-compose-head" onClick={() => setComposeMinimized(!composeMinimized)}>
            <span style={{ fontSize: 13, fontWeight: 700, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon.Pen />
              <span>{composeDraftId ? 'Edit Draft' : 'New Message'}</span>
            </span>
            <div style={{ display: 'flex', gap: 4 }} onClick={(e) => e.stopPropagation()}>
              <button className="wm-btn-icon" style={{ width: 26, height: 26 }} onClick={() => setComposeMinimized(!composeMinimized)} title="Minimize">_</button>
              <button className="wm-btn-icon" style={{ width: 26, height: 26 }} onClick={() => { setComposeMinimized(false); setComposeMaximized(!composeMaximized); }} title="Expand">□</button>
              <button className="wm-btn-icon" style={{ width: 26, height: 26 }} onClick={() => setComposeOpen(false)} title="Close">×</button>
            </div>
          </div>

          {!composeMinimized && (
            <>
              <div className="wm-compose-field">
                <label>From</label>
                <select value={composeFrom} onChange={(e) => setComposeFrom(e.target.value)}>
                  {customAddresses.map((a) => (
                    <option key={a.email} value={a.email}>{a.label} &lt;{a.email}&gt;</option>
                  ))}
                  {customAddresses.length === 0 && <option value={brand.supportEmail}>{brand.supportEmail}</option>}
                </select>
              </div>

              <div className="wm-compose-field">
                <label>To</label>
                <input
                  type="text"
                  placeholder="recipient@example.com"
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                />
                <button className="wm-fmt-btn" onClick={() => setShowCc(!showCc)}>Cc</button>
                <button className="wm-fmt-btn" onClick={() => setShowBcc(!showBcc)}>Bcc</button>
              </div>

              {showCc && (
                <div className="wm-compose-field">
                  <label>Cc</label>
                  <input type="text" placeholder="cc@example.com" value={composeCc} onChange={(e) => setComposeCc(e.target.value)} />
                </div>
              )}

              {showBcc && (
                <div className="wm-compose-field">
                  <label>Bcc</label>
                  <input type="text" placeholder="bcc@example.com" value={composeBcc} onChange={(e) => setComposeBcc(e.target.value)} />
                </div>
              )}

              <div className="wm-compose-field">
                <label>Subject</label>
                <input
                  type="text"
                  placeholder="Email subject..."
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                />
              </div>

              {/* Rich Formatting + Templates + Saika AI Toolbar */}
              <div className="wm-format-bar">
                <button className="wm-fmt-btn" onClick={() => applyFormat('bold')} title="Bold"><b>B</b></button>
                <button className="wm-fmt-btn" onClick={() => applyFormat('italic')} title="Italic"><i>I</i></button>
                <button className="wm-fmt-btn" onClick={() => applyFormat('underline')} title="Underline"><u>U</u></button>
                <button className="wm-fmt-btn" onClick={() => applyFormat('insertUnorderedList')} title="Bullet List">• List</button>
                <button
                  className="wm-fmt-btn"
                  onClick={() => {
                    const url = window.prompt('Enter URL (https://...)');
                    if (url) applyFormat('createLink', url);
                  }}
                >
                  Link
                </button>
                <select
                  className="wm-fmt-btn"
                  style={{ background: '#171426', border: '1px solid rgba(255,255,255,0.08)' }}
                  value=""
                  onChange={(e) => {
                    const tpl = QUICK_TEMPLATES.find((t) => t.id === e.target.value);
                    if (tpl) {
                      if (!composeSubject.trim()) setComposeSubject(tpl.subject);
                      if (editorRef.current) editorRef.current.innerHTML = tpl.body.replace(/\n/g, '<br/>');
                    }
                  }}
                >
                  <option value="">Templates...</option>
                  {QUICK_TEMPLATES.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
                <button
                  className="wm-btn wm-btn-ai"
                  style={{ height: 26, padding: '0 9px', fontSize: 11.5, marginLeft: 'auto' }}
                  onClick={() => setAiPromptOpen(!aiPromptOpen)}
                >
                  <Icon.Sparkles />
                  <span>Saika AI Write</span>
                </button>
              </div>

              {/* Saika AI Writer Drawer */}
              {aiPromptOpen && (
                <div style={{ padding: '10px 14px', background: 'rgba(139,92,246,0.1)', borderBottom: '1px solid rgba(139,92,246,0.28)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      className="wm-input"
                      placeholder="Write rough idea (e.g. 'কাস্টমারকে ডেলিভারি দেরির জন্য সরি বলে মেইল লেখো')..."
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleAiWrite(); }}
                    />
                    <select
                      className="wm-input"
                      style={{ width: 125 }}
                      value={aiTone}
                      onChange={(e) => setAiTone(e.target.value as any)}
                    >
                      <option value="professional">Professional</option>
                      <option value="friendly">Friendly</option>
                      <option value="firm">Firm / HR</option>
                      <option value="sales">Sales / VIP</option>
                    </select>
                    <button className="wm-btn wm-btn-primary" onClick={handleAiWrite} disabled={aiWriting}>
                      {aiWriting ? 'Writing...' : 'Generate'}
                    </button>
                  </div>
                </div>
              )}

              {/* ContentEditable Rich Editor */}
              <div
                ref={editorRef}
                className="wm-editor-area"
                contentEditable
                suppressContentEditableWarning
                data-placeholder="Write your message here..."
              />

              {/* Attached files pills */}
              {composeAttachments.length > 0 && (
                <div style={{ padding: '8px 14px', borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexWrap: 'wrap', gap: 6, background: '#100d1c' }}>
                  {composeAttachments.map((a) => (
                    <span key={a.id} className="wm-badge attach" style={{ padding: '4px 8px', fontSize: 11.5 }}>
                      <Icon.Clip />
                      <span>{a.name} ({formatFileSize(a.size)})</span>
                      <button
                        style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', marginLeft: 4 }}
                        onClick={() => setComposeAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {composeError && (
                <div style={{ padding: '6px 14px', background: 'rgba(239,68,68,0.14)', color: '#fca5a5', fontSize: 12 }}>
                  {composeError}
                </div>
              )}

              {/* Compose Footer */}
              <div className="wm-compose-foot">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button className="wm-btn wm-btn-primary" onClick={handleSendCompose} disabled={sending}>
                    <Icon.Send />
                    <span>{sending ? 'Sending...' : 'Send'}</span>
                  </button>
                  <button className="wm-btn" onClick={handleSaveDraft} disabled={savingDraft}>
                    <Icon.Draft />
                    <span>{savingDraft ? 'Saving...' : 'Save Draft'}</span>
                  </button>
                  <input ref={attachFileRef} type="file" multiple hidden onChange={(e) => handleAttachUpload(e.target.files, false)} />
                  <input ref={attachImageRef} type="file" accept="image/*" multiple hidden onChange={(e) => handleAttachUpload(e.target.files, true)} />
                  <button className="wm-btn-icon" onClick={() => attachFileRef.current?.click()} disabled={attachUploading} title="Attach File">
                    <Icon.Clip />
                  </button>
                  <button className="wm-btn-icon" onClick={() => attachImageRef.current?.click()} disabled={attachUploading} title="Attach Image">
                    <Icon.Image />
                  </button>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#94a3b8', cursor: 'pointer' }}>
                  <input type="checkbox" checked={useSignature} onChange={(e) => setUseSignature(e.target.checked)} />
                  Signature
                </label>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== 4. MAILBOX MANAGER MODAL ==================== */}
      {mailboxesModalOpen && (
        <div className="wm-modal-backdrop" onClick={() => setMailboxesModalOpen(false)}>
          <div className="wm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="wm-modal-head">
              <strong style={{ fontSize: 15 }}>Manage Official Mailboxes (@{brand.domain})</strong>
              <button className="wm-btn-icon" onClick={() => setMailboxesModalOpen(false)}>×</button>
            </div>
            <div className="wm-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr auto', gap: 8 }}>
                <input
                  className="wm-input"
                  placeholder={`e.g. billing@${brand.domain}`}
                  value={newAddrEmail}
                  onChange={(e) => setNewAddrEmail(e.target.value)}
                />
                <input
                  className="wm-input"
                  placeholder="Label (e.g. Billing)"
                  value={newAddrLabel}
                  onChange={(e) => setNewAddrLabel(e.target.value)}
                />
                <button className="wm-btn wm-btn-primary" onClick={handleAddMailbox} disabled={addrBusy}>
                  Add
                </button>
              </div>
              {addrError && <div style={{ fontSize: 12, color: '#fca5a5' }}>{addrError}</div>}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {customAddresses.map((addr) => (
                  <div
                    key={addr.email}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: '#18142b',
                      border: '1px solid rgba(255,255,255,0.07)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f8fafc' }}>{addr.label}</div>
                      <div style={{ fontSize: 12, color: '#a78bfa' }}>{addr.email}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        className="wm-btn"
                        style={{ height: 28, fontSize: 11.5 }}
                        onClick={() => {
                          setMailboxesModalOpen(false);
                          openComposeWith({ from: addr.email });
                        }}
                      >
                        Compose
                      </button>
                      <button className="wm-btn-icon danger" onClick={() => handleDeleteMailbox(addr.email)} title="Remove">
                        <Icon.Trash />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 5. BULK CAMPAIGN STUDIO MODAL ==================== */}
      {bulkOpen && (
        <div className="wm-modal-backdrop" onClick={() => setBulkOpen(false)}>
          <div className="wm-modal" style={{ width: 680 }} onClick={(e) => e.stopPropagation()}>
            <div className="wm-modal-head">
              <strong style={{ fontSize: 15 }}>Bulk Email Campaign Studio</strong>
              <button className="wm-btn-icon" onClick={() => setBulkOpen(false)}>×</button>
            </div>
            <div className="wm-modal-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11.5, color: '#94a3b8', display: 'block', marginBottom: 4 }}>Target Segment</label>
                  <select className="wm-input" value={bulkSegment} onChange={(e) => setBulkSegment(e.target.value as any)}>
                    <option value="all">All Customers</option>
                    <option value="delivered">Delivered Orders Only</option>
                    <option value="pending">Pending / Active Orders Only</option>
                    <option value="vip">VIP Customers (2+ Orders / ৳3000+)</option>
                    <option value="manual">Manual Email List</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11.5, color: '#94a3b8', display: 'block', marginBottom: 4 }}>From Mailbox</label>
                  <select className="wm-input" value={bulkFrom} onChange={(e) => setBulkFrom(e.target.value)}>
                    {customAddresses.map((a) => (
                      <option key={a.email} value={a.email}>{a.email}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ padding: '8px 12px', borderRadius: 10, background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.28)', fontSize: 12.5, color: '#ddd6fe' }}>
                Matched Recipients: <b>{bulkPreviewLoading ? 'Calculating...' : `${bulkCount} unique email(s)`}</b> (via {brand.mailHost})
              </div>

              {bulkSegment === 'manual' && (
                <textarea
                  className="wm-textarea"
                  rows={3}
                  placeholder="Enter emails separated by commas or new lines..."
                  value={bulkManualEmails}
                  onChange={(e) => setBulkManualEmails(e.target.value)}
                />
              )}

              <input
                className="wm-input"
                placeholder="Sender Display Name (e.g. Secrate Official)"
                value={bulkFromName}
                onChange={(e) => setBulkFromName(e.target.value)}
              />
              <input
                className="wm-input"
                placeholder="Campaign Subject Line..."
                value={bulkSubject}
                onChange={(e) => setBulkSubject(e.target.value)}
              />
              <textarea
                className="wm-textarea"
                rows={5}
                placeholder="Write campaign message... Use {name} to personalize customer name."
                value={bulkBody}
                onChange={(e) => setBulkBody(e.target.value)}
              />

              {bulkStatus && (
                <div style={{ padding: 12, borderRadius: 10, background: '#18142b', border: '1px solid rgba(255,255,255,0.08)', fontSize: 12.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span>Status: <b style={{ textTransform: 'uppercase', color: '#a78bfa' }}>{bulkStatus.status}</b></span>
                    <span>Sent: <b style={{ color: '#34d399' }}>{bulkStatus.sent}</b> / {bulkStatus.total} {bulkStatus.failed > 0 ? `(Failed: ${bulkStatus.failed})` : ''}</span>
                  </div>
                  <div style={{ height: 7, borderRadius: 99, background: '#0b0914', overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${bulkStatus.total ? Math.round(((bulkStatus.sent + bulkStatus.failed) / bulkStatus.total) * 100) : 0}%`,
                        background: 'linear-gradient(90deg, #8b5cf6, #10b981)',
                        transition: 'width 0.3s ease',
                      }}
                    />
                  </div>
                </div>
              )}

              {bulkError && <div style={{ fontSize: 12, color: '#fca5a5' }}>{bulkError}</div>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                {bulkSending ? (
                  <button className="wm-btn" style={{ color: '#fca5a5', borderColor: 'rgba(239,68,68,0.4)' }} onClick={handleStopBulk}>
                    Stop Campaign
                  </button>
                ) : (
                  <button className="wm-btn wm-btn-primary" onClick={handleStartBulk} disabled={bulkCount === 0}>
                    <Icon.Send />
                    <span>Launch Campaign ({bulkCount})</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 6. CLEAN TABBED SETTINGS MODAL ==================== */}
      {settingsOpen && (
        <div className="wm-modal-backdrop" onClick={() => setSettingsOpen(false)}>
          <div className="wm-modal" onClick={(e) => e.stopPropagation()}>
            <div className="wm-modal-head">
              <strong style={{ fontSize: 15 }}>Webmail Settings</strong>
              <button className="wm-btn-icon" onClick={() => setSettingsOpen(false)}>×</button>
            </div>
            <div className="wm-tabs-bar">
              {[
                { id: 'signature', label: 'Signature' },
                { id: 'branding', label: 'Branding' },
                { id: 'server', label: 'Mail Server' },
                { id: 'maintenance', label: 'Maintenance' },
              ].map((t) => (
                <button
                  key={t.id}
                  className={`wm-tab-btn ${settingsTab === t.id ? 'active' : ''}`}
                  onClick={() => setSettingsTab(t.id as any)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="wm-modal-body">
              {settingsTab === 'signature' && (
                <>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={signature.enabled}
                      onChange={(e) => setSignature({ ...signature, enabled: e.target.checked })}
                    />
                    Auto-append signature to outgoing emails
                  </label>
                  <input className="wm-input" placeholder="Your Name / Team Name" value={signature.name} onChange={(e) => setSignature({ ...signature, name: e.target.value })} />
                  <input className="wm-input" placeholder="Designation / Title" value={signature.title} onChange={(e) => setSignature({ ...signature, title: e.target.value })} />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <input className="wm-input" placeholder="Phone / Helpline" value={signature.phone} onChange={(e) => setSignature({ ...signature, phone: e.target.value })} />
                    <input className="wm-input" placeholder="Website" value={signature.website} onChange={(e) => setSignature({ ...signature, website: e.target.value })} />
                  </div>
                  <input className="wm-input" placeholder="Custom footer line (optional)" value={signature.customNote} onChange={(e) => setSignature({ ...signature, customNote: e.target.value })} />
                  <button className="wm-btn wm-btn-primary" style={{ alignSelf: 'flex-end' }} onClick={handleSaveSignature}>
                    Save Signature
                  </button>
                </>
              )}

              {settingsTab === 'branding' && (
                <>
                  <input className="wm-input" placeholder="Workspace Title" value={tempTitle} onChange={(e) => setTempTitle(e.target.value)} />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="wm-input" placeholder="Logo URL" value={tempLogo} onChange={(e) => setTempLogo(e.target.value)} />
                    <input ref={logoFileRef} type="file" accept="image/*" hidden onChange={handleLogoUpload} />
                    <button className="wm-btn" onClick={() => logoFileRef.current?.click()} disabled={logoUploading}>
                      {logoUploading ? 'Uploading...' : 'Upload'}
                    </button>
                  </div>
                  <button className="wm-btn wm-btn-primary" style={{ alignSelf: 'flex-end' }} onClick={handleSaveBranding}>
                    Save Branding
                  </button>
                </>
              )}

              {settingsTab === 'server' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: 1.65 }}>
                  <div style={{ padding: 12, borderRadius: 10, background: '#18142b', border: '1px solid rgba(16,185,129,0.28)' }}>
                    <div style={{ fontWeight: 700, color: '#34d399', marginBottom: 4 }}>Dual-Channel Official Mail Active</div>
                    <div><b>Outgoing Business & HR Mail:</b> {brand.mailHost} (Unlimited)</div>
                    <div><b>Dedicated Staff & Saika AI Desk:</b> {brand.hrEmail}</div>
                    <div><b>Login OTP Security Reserve:</b> Resend API (Strictly OTP Only)</div>
                  </div>
                  <div style={{ padding: 12, borderRadius: 10, background: '#18142b', border: '1px solid rgba(255,255,255,0.08)', color: '#cbd5e1' }}>
                    <div style={{ fontWeight: 700, color: '#f8fafc', marginBottom: 4 }}>Recommended DNS Checklist</div>
                    <div>• MX: <code>10 {brand.mailHost}</code></div>
                    <div>• DKIM: <code>mail._domainkey.{brand.domain}</code> (Active)</div>
                    <div>• DMARC: <code>v=DMARC1; p=none; rua=mailto:{brand.hrEmail}</code></div>
                  </div>
                </div>
              )}

              {settingsTab === 'maintenance' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
                  <div style={{ color: '#94a3b8' }}>
                    Safely clear any sample/demo messages without affecting your real incoming or sent emails.
                  </div>
                  <button className="wm-btn" style={{ alignSelf: 'flex-start' }} onClick={handlePurgeDemo}>
                    Clean Demo Emails Only
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {toast && <div className="wm-toast">{toast}</div>}
    </div>
  );
}

export default EmailsAdmin;
