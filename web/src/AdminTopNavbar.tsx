import React, { useState, useEffect, useRef } from 'react';
import { setStoreLanguage, useStoreLanguage } from './language';
import { StaffChatModal, playTeamChatChime } from './StaffChatModal';

export interface AdminTopNavbarProps {
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  onSearchClick?: () => void;
  onNewOrderClick: () => void;
  onWebOrderListClick: () => void;
  onOrderListClick: () => void;
  onSendMessageClick: (channel?: string) => void;
  onExportCsvClick?: () => void;
  onImportCsvClick?: () => void;
  onAiClick: () => void;
  adminLanguage: 'en' | 'bn';
  onLanguageToggle: () => void;
  adminTheme: 'dark' | 'light';
  onThemeToggle: () => void;
  notificationCount: number;
  onNotificationClick: () => void;
  user: any;
  onViewStore: () => void;
  onLogout: () => void;
}

function SmartNavSearchBar({
  adminLanguage,
  query = '',
  onChange,
  onActivate,
}: {
  adminLanguage?: 'en' | 'bn';
  query?: string;
  onChange?: (q: string) => void;
  onActivate?: () => void;
}) {
  const currentLang = useStoreLanguage();
  const isBn = (adminLanguage || currentLang) === 'bn';
  const t = (en: string, bn: string) => (isBn ? bn : en);
  const [expanded, setExpanded] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const isExpanded = expanded || !!query;

  const handleActivate = () => {
    setExpanded(true);
    setTimeout(() => inputRef.current?.focus(), 60);
    onActivate?.();
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleActivate();
      } else if (e.key === 'Escape' && isExpanded) {
        if (!query) {
          setExpanded(false);
          inputRef.current?.blur();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExpanded, query]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        if (!query) {
          setExpanded(false);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [query]);

  return (
    <div
      ref={wrapRef}
      className={`sa-smart-nav-search ${isExpanded ? 'is-expanded' : ''}`}
      onClick={() => {
        if (!isExpanded) handleActivate();
      }}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        height: 34,
        width: isExpanded ? 280 : 96,
        padding: isExpanded ? '0 10px 0 12px' : '0 12px',
        borderRadius: 20,
        background: isExpanded ? 'rgba(20, 16, 34, 0.96)' : 'rgba(139, 92, 246, 0.12)',
        border: isExpanded ? '1px solid rgba(167, 139, 250, 0.65)' : '1px solid rgba(139, 92, 246, 0.28)',
        boxShadow: isExpanded
          ? '0 0 16px rgba(139, 92, 246, 0.35), inset 0 1px 2px rgba(0,0,0,0.5)'
          : 'none',
        transition: 'all 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
        cursor: isExpanded ? 'text' : 'pointer',
        boxSizing: 'border-box',
        flexShrink: 0,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width={15}
        height={15}
        fill="none"
        stroke={isExpanded ? '#c4b5fd' : '#a78bfa'}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ flexShrink: 0, transition: 'stroke 0.2s ease' }}
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>

      {!isExpanded ? (
        <span
          style={{
            marginLeft: 7,
            color: '#c4b5fd',
            fontSize: 13,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            userSelect: 'none',
            letterSpacing: '0.01em',
          }}
        >
          Search
        </span>
      ) : (
        <>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={t("Search orders by ID, customer, phone or product…", "অর্ডার আইডি, কাস্টমার, ফোন বা পণ্য খুঁজুন…")}
            style={{
              flex: 1,
              minWidth: 0,
              marginLeft: 8,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: '#ffffff',
              fontSize: 12.5,
              fontWeight: 500,
            }}
            autoFocus
          />
          {query ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange?.('');
                inputRef.current?.focus();
              }}
              title={t("Clear search", "সার্চ মুছুন")}
              style={{
                background: 'rgba(255, 255, 255, 0.12)',
                border: 'none',
                color: '#cbd5e1',
                borderRadius: '50%',
                width: 18,
                height: 18,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 11,
                lineHeight: 1,
                marginLeft: 4,
                flexShrink: 0,
              }}
            >
              ✕
            </button>
          ) : (
            <span
              style={{
                fontSize: 10,
                color: '#64748b',
                background: 'rgba(255,255,255,0.06)',
                padding: '1px 5px',
                borderRadius: 4,
                marginLeft: 4,
                flexShrink: 0,
                fontFamily: 'monospace',
                userSelect: 'none',
              }}
            >
              ESC
            </span>
          )}
        </>
      )}
    </div>
  );
}

export function AdminTopNavbar({
  searchQuery = '',
  onSearchChange,
  onSearchClick,
  onNewOrderClick,
  onWebOrderListClick,
  onOrderListClick,
  onSendMessageClick,
  onExportCsvClick,
  onImportCsvClick,
  onAiClick,
  adminLanguage,
  onLanguageToggle,
  adminTheme,
  onThemeToggle,
  notificationCount,
  onNotificationClick,
  user,
  onViewStore,
  onLogout,
}: AdminTopNavbarProps) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [messageOpen, setMessageOpen] = useState(false);
  const [staffChatOpen, setStaffChatOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [unreadMentions, setUnreadMentions] = useState(0);
  const [incomingToastMsg, setIncomingToastMsg] = useState<any>(null);
  const lastSeenChatMsgIdRef = useRef<string>('');
  const profileRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  const myUsername = (user?.username || 'owner').toLowerCase();
  const isBn = adminLanguage === 'bn';
  const t = (en: string, bn: string) => (isBn ? bn : en);

  // Request browser notification permission once
  const requestBrowserNotification = () => {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    } catch (_) {}
  };

  useEffect(() => {
    let mounted = true;
    const fetchChatUnread = async () => {
      try {
        const tok = localStorage.getItem('dot_admin') || '';
        if (!tok) return;
        const res = await fetch('/api/staff-chat/messages?limit=1', {
          headers: { 'Authorization': `Bearer ${tok}`, 'x-admin-token': tok },
        });
        if (!res.ok || !mounted) return;
        const data = await res.json();
        const unread = Number(data.unreadCount) || 0;
        const mentions = Number(data.unreadMentions) || 0;
        setUnreadChatCount(unread);
        setUnreadMentions(mentions);

        // Check for new incoming message from another staff member
        if (data.latestMessage && data.latestMessage.id) {
          const isFromOther = data.latestMessage.sender?.username?.toLowerCase() !== myUsername;
          if (lastSeenChatMsgIdRef.current && data.latestMessage.id !== lastSeenChatMsgIdRef.current && isFromOther) {
            const msgMentions = (data.latestMessage.mentions || []).map((m: string) => String(m).toLowerCase());
            const isMention = msgMentions.includes(myUsername) || msgMentions.includes('all') || msgMentions.includes('everyone');

            // 1. Play audio chime
            playTeamChatChime(isMention);

            // 2. Trigger floating in-app toast popup if chat is closed
            if (!staffChatOpen) {
              setIncomingToastMsg(data.latestMessage);
            }

            // 3. Trigger native desktop notification
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
              try {
                const title = isMention
                  ? `🔔 @${data.latestMessage.sender?.name || 'Staff'} mentioned you`
                  : `💬 ${data.latestMessage.sender?.name || 'Staff'} (Team Chat)`;
                new Notification(title, {
                  body: data.latestMessage.text.slice(0, 140),
                  icon: '/logo_metrroma.png',
                });
              } catch (_) {}
            }
          }
          lastSeenChatMsgIdRef.current = data.latestMessage.id;
        }
      } catch (_) {}
    };

    fetchChatUnread();
    const interval = setInterval(fetchChatUnread, staffChatOpen ? 8000 : 4000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [staffChatOpen, myUsername]);

  // Auto-dismiss floating toast after 7 seconds
  useEffect(() => {
    if (!incomingToastMsg) return;
    const t = setTimeout(() => setIncomingToastMsg(null), 7000);
    return () => clearTimeout(t);
  }, [incomingToastMsg]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
      if (noticeRef.current && !noticeRef.current.contains(e.target as Node)) {
        setNoticeOpen(false);
      }
      if (feedbackRef.current && !feedbackRef.current.contains(e.target as Node)) {
        setFeedbackOpen(false);
      }
      if (messageRef.current && !messageRef.current.contains(e.target as Node)) {
        setMessageOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const userName = user?.name || user?.username || 'Owner';
  const userRole = user?.role || 'Admin';
  const initial = userName.charAt(0).toUpperCase();

  return (
    <header className="sa-top-navbar" role="banner">
      {/* Left side: Quick Search + Quick Navigation Links */}
      <div className="sa-top-nav-left">
        {/* Smart Animated Search Bar */}
        <SmartNavSearchBar
          adminLanguage={adminLanguage}
          query={searchQuery}
          onChange={onSearchChange}
          onActivate={onSearchClick}
        />

        {/* New Order */}
        <button
          type="button"
          className="sa-nav-link-btn"
          onClick={onNewOrderClick}
          title={t("Create New Order (Phone / WhatsApp)", "নতুন অর্ডার তৈরি করুন (ফোন / হোয়াটসঅ্যাপ)")}
        >
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="9" cy="21" r="1" />
            <circle cx="20" cy="21" r="1" />
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
          </svg>
          <span>{t("New Order", "নতুন অর্ডার")}</span>
        </button>

        {/* Web Order List */}
        <button
          type="button"
          className="sa-nav-link-btn"
          onClick={onWebOrderListClick}
          title={t("Web Orders (Storefront & Landing Funnels)", "ওয়েব অর্ডার (স্টোর ও ল্যান্ডিং পেজ)")}
        >
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </svg>
          <span>{t("Web Order List", "ওয়েব অর্ডার তালিকা")}</span>
        </button>

        {/* Order List */}
        <button
          type="button"
          className="sa-nav-link-btn"
          onClick={onOrderListClick}
          title={t("All Approved Orders", "সকল অনুমোদিত অর্ডার তালিকা")}
        >
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="8" y1="6" x2="21" y2="6" />
            <line x1="8" y1="12" x2="21" y2="12" />
            <line x1="8" y1="18" x2="21" y2="18" />
            <line x1="3" y1="6" x2="3.01" y2="6" />
            <line x1="3" y1="12" x2="3.01" y2="12" />
            <line x1="3" y1="18" x2="3.01" y2="18" />
          </svg>
          <span>{t("Order List", "অর্ডার তালিকা")}</span>
        </button>

        {/* Send Message with Quick Channels Dropdown */}
        <div className="sa-nav-dropdown-wrap" ref={messageRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="sa-nav-link-btn"
            onClick={() => {
              setMessageOpen((v) => !v);
              onSendMessageClick?.();
            }}
            title={t("Send Message — WhatsApp, SMS Marketing, Webmail", "মেসেজ পাঠান — হোয়াটসঅ্যাপ, এসএমএস মার্কেটিং, ওয়েবমেইল")}
          >
            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <span>{t("Send Message", "মেসেজ পাঠান")}</span>
          </button>
          {messageOpen && (
            <div className="sa-nav-dropdown" style={{ width: 230, left: 0, top: '100%', marginTop: 6, zIndex: 1000 }}>
              <div style={{ padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)', fontWeight: 700, fontSize: 11, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Messaging Channels
              </div>
              <div style={{ padding: 4 }}>
                <button
                  type="button"
                  onClick={() => {
                    setMessageOpen(false);
                    onSendMessageClick?.('omnichannel_inbox' as any);
                  }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 9, padding: '8px 12px', background: 'rgba(232,197,104,0.08)', border: '1px solid rgba(232,197,104,0.22)', color: '#f6dc93', fontSize: 12.5, borderRadius: 6, cursor: 'pointer', textAlign: 'left', marginBottom: 4 }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(232,197,104,0.16)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(232,197,104,0.08)'; }}
                >
                  <span style={{ fontSize: 15 }}>🌐</span>
                  <div>
                    <div style={{ color: '#f6dc93', fontWeight: 700 }}>{t("Total Message Dashboard", "টোটাল মেসেজ ড্যাশবোর্ড")}</div>
                    <div style={{ fontSize: 10.5, color: '#cbd5e1' }}>WhatsApp · Messenger · Instagram · Telegram</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMessageOpen(false);
                    onSendMessageClick?.('whatsapp');
                  }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 9, padding: '8px 12px', background: 'transparent', border: 'none', color: '#cbd5e1', fontSize: 12.5, borderRadius: 6, cursor: 'pointer', textAlign: 'left' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span style={{ fontSize: 15 }}>💬</span>
                  <div>
                    <div style={{ color: '#fff', fontWeight: 600 }}>WhatsApp Automation</div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8' }}>Auto-replies & chat</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMessageOpen(false);
                    onSendMessageClick?.('message_marketing');
                  }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 9, padding: '8px 12px', background: 'transparent', border: 'none', color: '#cbd5e1', fontSize: 12.5, borderRadius: 6, cursor: 'pointer', textAlign: 'left' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span style={{ fontSize: 15 }}>📱</span>
                  <div>
                    <div style={{ color: '#fff', fontWeight: 600 }}>Message Marketing</div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8' }}>Bulk SMS & campaigns</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMessageOpen(false);
                    onSendMessageClick?.('emails');
                  }}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 9, padding: '8px 12px', background: 'transparent', border: 'none', color: '#cbd5e1', fontSize: 12.5, borderRadius: 6, cursor: 'pointer', textAlign: 'left' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span style={{ fontSize: 15 }}>✉️</span>
                  <div>
                    <div style={{ color: '#fff', fontWeight: 600 }}>Business Webmail</div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8' }}>Inboxes & replies</div>
                  </div>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Export CSV */}
        <button
          type="button"
          className="sa-nav-link-btn"
          onClick={onExportCsvClick}
          title={t("Export orders as CSV", "অর্ডারগুলো CSV হিসেবে ডাউনলোড করুন")}
        >
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          <span>{t("Export CSV", "সিএসভি এক্সপোর্ট")}</span>
        </button>

        {/* Import Excel / CSV */}
        <button
          type="button"
          className="sa-nav-link-btn"
          onClick={onImportCsvClick}
          title={t("Import orders from Excel (.xlsx) or CSV", "এক্সেল বা সিএসভি থেকে অর্ডার ইমপোর্ট করুন")}
        >
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          <span>{t("Import Excel / CSV", "এক্সেল / সিএসভি ইমপোর্ট")}</span>
        </button>
      </div>

      {/* Right side: Language, AI, Notifications, Theme, Profile */}
      <div className="sa-top-nav-right">
        {/* Language Switch: Segmented Dual Pill */}
        <div
          className="sa-nav-lang-btn"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: '2px 5px',
            height: 34,
            borderRadius: 20,
            background: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
          }}
        >
          <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ opacity: 0.7, marginLeft: 2, marginRight: 2 }}>
            <path d="m5 8 6 6" />
            <path d="m4 14 6-6 2-3" />
            <path d="M2 5h12" />
            <path d="M7 2h1" />
            <path d="m22 22-5-10-5 10" />
            <path d="M14 18h6" />
          </svg>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setStoreLanguage('en'); }}
            style={{
              padding: '3px 9px',
              borderRadius: 14,
              border: adminLanguage === 'en' ? '1px solid rgba(167, 139, 250, 0.6)' : '1px solid transparent',
              background: adminLanguage === 'en' ? 'linear-gradient(135deg, #8b5cf6, #6366f1)' : 'transparent',
              color: adminLanguage === 'en' ? '#ffffff' : '#94a3b8',
              fontSize: 11.5,
              fontWeight: 800,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              boxShadow: adminLanguage === 'en' ? '0 2px 10px rgba(139, 92, 246, 0.45)' : 'none',
            }}
            title="Switch to English (সম্পূর্ণ ইংরেজি মোড)"
          >
            EN
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setStoreLanguage('bn'); }}
            style={{
              padding: '3px 9px',
              borderRadius: 14,
              border: adminLanguage === 'bn' ? '1px solid rgba(167, 139, 250, 0.6)' : '1px solid transparent',
              background: adminLanguage === 'bn' ? 'linear-gradient(135deg, #8b5cf6, #6366f1)' : 'transparent',
              color: adminLanguage === 'bn' ? '#ffffff' : '#94a3b8',
              fontSize: 11.5,
              fontWeight: 800,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
              boxShadow: adminLanguage === 'bn' ? '0 2px 10px rgba(139, 92, 246, 0.45)' : 'none',
            }}
            title="Switch to Bangla (সম্পূর্ণ বাংলা মোড)"
          >
            বাংলা
          </button>
        </div>

        {/* Ask Saika AI Command Pill */}
        <button
          type="button"
          className="sa-nav-ai-btn"
          onClick={onAiClick}
          title={t("Ask Saika — Personal Voice AI Business Assistant", "সাইকা এআই — আপনার পার্সোনাল বিজনেস ভয়েস অ্যাসিস্ট্যান্ট")}
        >
          <svg viewBox="0 0 24 24" width={15} height={15} fill="none" stroke="#c084fc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3z" />
            <circle cx="19" cy="5" r="1.5" fill="#c084fc" stroke="none" />
          </svg>
          <span>{t("Ask Saika", "সাইকা এআই")}</span>
        </button>

        {/* Announcements / Megaphone */}
        <div className="sa-nav-dropdown-wrap" ref={noticeRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="sa-nav-icon-btn"
            onClick={() => setNoticeOpen((v) => !v)}
            title="System Announcements & Updates"
          >
            <svg viewBox="0 0 24 24" width={17} height={17} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m3 11 18-5v12L3 14v-3z" />
              <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
            </svg>
          </button>
          {noticeOpen && (
            <div className="sa-nav-dropdown" style={{ width: 280, right: 0 }}>
              <div style={{ padding: '8px 12px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)', fontWeight: 700, fontSize: 13, color: '#f1f5f9', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>📢</span>
                <span>Announcements</span>
              </div>
              <div style={{ padding: '12px', fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.5 }}>
                <div style={{ padding: '8px 10px', background: 'rgba(167, 139, 250, 0.08)', borderRadius: 8, border: '1px solid rgba(167, 139, 250, 0.2)', marginBottom: 8 }}>
                  <strong style={{ color: '#c4b5fd', display: 'block', marginBottom: 2 }}>⚡ Fast Courier Sync Active</strong>
                  Pathao, SteadFast ও CarryBee এপিআই সিন্ক্রোনাইজেশন চালু আছে।
                </div>
                <div style={{ padding: '8px 10px', background: 'rgba(34, 197, 94, 0.08)', borderRadius: 8, border: '1px solid rgba(34, 197, 94, 0.2)' }}>
                  <strong style={{ color: '#4ade80', display: 'block', marginBottom: 2 }}>📧 Business Webmail Live</strong>
                  ইনবাউন্ড ইমেইল রিসিভিং এবং রিপ্লাই ১০০% লাইভ।
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Native ShakilEcom Android App Quick Controls (ONLY visible inside ShakilEcom APK) */}
        {typeof window !== 'undefined' && typeof (window as any).ShakilNative?.openStoreSwitcher === 'function' && (
          <>
            {typeof (window as any).ShakilNative?.isBatteryUnrestricted === 'function' && !(window as any).ShakilNative.isBatteryUnrestricted() && (
              <button
                type="button"
                className="sa-nav-icon-btn"
                onClick={() => (window as any).ShakilNative?.requestBatteryUnrestricted?.()}
                title="24/7 ব্যাকগ্রাউন্ড কল রিসিভ চালু করতে Battery Unrestricted অ্যালাউ করুন"
                style={{ width: 'auto', padding: '0 8px', gap: 4, fontSize: 11, fontWeight: 700, color: '#fbbf24', borderColor: 'rgba(245,158,11,0.45)' }}
              >
                <span>🔋</span><span>24/7 Calls</span>
              </button>
            )}
            <button
              type="button"
              className="sa-nav-icon-btn"
              onClick={() => (window as any).ShakilNative?.openStoreSwitcher?.()}
              title="Switch Store / QR Scanner / SMS Ledger"
              style={{ width: 'auto', padding: '0 8px', gap: 4, fontSize: 11, fontWeight: 700, color: '#e6c580', borderColor: 'rgba(180,142,76,0.45)' }}
            >
              <span>🔁</span><span>Store</span>
            </button>
          </>
        )}

        {/* Internal Team Messenger with Live Unread & Mentions */}
        <button
          type="button"
          className="sa-nav-icon-btn"
          onClick={() => {
            requestBrowserNotification();
            setStaffChatOpen(true);
            setUnreadChatCount(0);
            setUnreadMentions(0);
            setIncomingToastMsg(null);
          }}
          title={
            adminLanguage === 'en'
              ? (unreadChatCount > 0 ? `${unreadChatCount} new team messages (${unreadMentions} mentions)` : 'Team Messenger (Staff & Admin Chat)')
              : (unreadChatCount > 0 ? `${unreadChatCount}টি নতুন টিম মেসেজ (${unreadMentions}টি মেনশন)` : 'টিম মেসেঞ্জার (স্টাফ ও এডমিন চ্যাট)')
          }
          style={{ position: 'relative' }}
        >
          <svg viewBox="0 0 24 24" width={17} height={17} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          {unreadChatCount > 0 && (
            <span
              className="sa-nav-badge"
              style={{
                background: unreadMentions > 0 ? 'linear-gradient(135deg, #eab308, #f59e0b)' : 'linear-gradient(135deg, #8b5cf6, #ec4899)',
                color: unreadMentions > 0 ? '#000' : '#fff',
                fontWeight: 800,
                boxShadow: unreadMentions > 0 ? '0 0 8px rgba(234, 179, 8, 0.8)' : '0 0 8px rgba(139, 92, 246, 0.6)',
              }}
            >
              {unreadMentions > 0 ? `@${unreadMentions}` : unreadChatCount > 9 ? '9+' : unreadChatCount}
            </span>
          )}
        </button>

        {/* Notification Bell with Badge */}
        <button
          type="button"
          className="sa-nav-icon-btn"
          onClick={onNotificationClick}
          title={notificationCount > 0 ? `${notificationCount} new alerts` : 'Notifications'}
        >
          <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
          {notificationCount > 0 && (
            <span className="sa-nav-badge">
              {notificationCount > 99 ? '99+' : notificationCount}
            </span>
          )}
        </button>

        {/* Dark / Light Theme Toggle */}
        <button
          type="button"
          className="sa-nav-icon-btn"
          onClick={onThemeToggle}
          title={adminTheme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
        >
          {adminTheme === 'dark' ? (
            <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              <path d="M19 3v4" />
              <path d="M21 5h-4" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          )}
        </button>

        {/* User Avatar & Dropdown */}
        <div className="sa-nav-dropdown-wrap" ref={profileRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="sa-nav-avatar-btn"
            onClick={() => setProfileOpen((v) => !v)}
            title={`${userName} (${userRole})`}
          >
            <div style={{
              width: 30,
              height: 30,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #a78bfa 0%, #6366f1 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: 12.5,
              border: '2px solid rgba(167, 139, 250, 0.45)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
              cursor: 'pointer'
            }}>
              {initial}
            </div>
          </button>

          {profileOpen && (
            <div className="sa-nav-dropdown" style={{ width: 220, right: 0 }}>
              <div style={{ padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#f1f5f9' }}>{userName}</div>
                <div style={{ fontSize: 11, color: '#94a3b8', textTransform: 'capitalize' }}>{userRole}</div>
              </div>
              <div style={{ padding: 4 }}>
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onViewStore();
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    background: 'transparent',
                    border: 'none',
                    color: '#cbd5e1',
                    fontSize: 12.5,
                    borderRadius: 6,
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span style={{ fontSize: 14 }}>↗</span>
                  <span>View Store</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen(false);
                    onLogout();
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    background: 'transparent',
                    border: 'none',
                    color: '#f87171',
                    fontSize: 12.5,
                    borderRadius: 6,
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(239,68,68,0.12)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <span style={{ fontSize: 14 }}>🚪</span>
                  <span>Log out</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Internal Staff & Admin Team Messenger Modal */}
      <StaffChatModal
        isOpen={staffChatOpen}
        onClose={() => setStaffChatOpen(false)}
        currentUser={user}
        adminLanguage={adminLanguage}
        onOrderClick={(orderId) => {
          setStaffChatOpen(false);
          window.dispatchEvent(new CustomEvent('orders-set-search', { detail: orderId }));
        }}
      />

      {/* Floating In-App Chat Toast Popup */}
      {incomingToastMsg && (
        <div
          role="alert"
          onClick={() => {
            setIncomingToastMsg(null);
            setStaffChatOpen(true);
            setUnreadChatCount(0);
            setUnreadMentions(0);
          }}
          style={{
            position: 'fixed',
            top: 64,
            right: 20,
            zIndex: 99998,
            maxWidth: 360,
            background: 'linear-gradient(135deg, #1c1538 0%, #0d0a1a 100%)',
            border: '1.5px solid #8b5cf6',
            boxShadow: '0 12px 35px rgba(0,0,0,0.65), 0 0 20px rgba(139, 92, 246, 0.35)',
            borderRadius: 14,
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            cursor: 'pointer',
            animation: 'slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'linear-gradient(135deg, #8b5cf6, #ec4899)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 16,
              flexShrink: 0,
            }}
          >
            💬
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
              <strong style={{ fontSize: 13, color: '#f8fafc', fontWeight: 700 }}>
                {incomingToastMsg.sender?.name || incomingToastMsg.sender?.username}
              </strong>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIncomingToastMsg(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  fontSize: 14,
                  cursor: 'pointer',
                  padding: 2,
                }}
              >
                ✕
              </button>
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: '#cbd5e1',
                lineHeight: 1.4,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {incomingToastMsg.text}
            </div>
            <div style={{ marginTop: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 10.5, color: '#a78bfa', fontWeight: 600 }}>
                {adminLanguage === 'en' ? 'Click to open & reply →' : 'ক্লিক করে রিপ্লাই দিন →'}
              </span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
