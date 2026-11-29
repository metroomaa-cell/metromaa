import React, { useState, useEffect, useRef } from 'react';
import { tr, StoreLanguage } from './language';

export interface ChatUser {
  username: string;
  name: string;
  role: string;
  online?: boolean;
}

export interface ChatMessage {
  id: string;
  channel: string;
  sender: {
    username: string;
    name: string;
    role: string;
  };
  text: string;
  mentions: string[];
  createdAt: string;
  createdAtEpoch: number;
  readBy: string[];
}

export interface StaffChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: any;
  adminLanguage: StoreLanguage;
  onOrderClick?: (orderId: string) => void;
  unreadMentions?: number;
}

// Play notification sound via Web Audio API (zero audio assets required)
export function playTeamChatChime(isMention = false) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (isMention) {
      // Two-tone bell for mentions: D5 -> A5
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.35);
    } else {
      // Subtle friendly chime: E5
      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.22);
    }
  } catch (_) {}
}

const getTok = () => localStorage.getItem('dot_admin') || '';

function getRoleBadge(role: string, isEn: boolean) {
  const r = (role || '').toLowerCase();
  if (r === 'owner') {
    return { label: isEn ? '👑 Owner' : '👑 ওনার', bg: 'rgba(234, 179, 8, 0.15)', border: 'rgba(234, 179, 8, 0.4)', color: '#facc15' };
  }
  if (r === 'manager') {
    return { label: isEn ? '🛡️ Manager' : '🛡️ ম্যানেজার', bg: 'rgba(56, 189, 248, 0.15)', border: 'rgba(56, 189, 248, 0.4)', color: '#38bdf8' };
  }
  return { label: isEn ? '🎧 Staff' : '🎧 স্টাফ', bg: 'rgba(52, 211, 153, 0.15)', border: 'rgba(52, 211, 153, 0.4)', color: '#34d399' };
}

export function StaffChatModal({
  isOpen,
  onClose,
  currentUser,
  adminLanguage,
  onOrderClick,
}: StaffChatModalProps) {
  const isEn = adminLanguage === 'en';
  const myUsername = (currentUser?.username || 'owner').toLowerCase();

  const [activeChannel, setActiveChannel] = useState<'general' | string>('general');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeStaff, setActiveStaff] = useState<ChatUser[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Mention autocomplete state
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastSeenMsgIdRef = useRef<string>('');

  // Fetch messages from backend
  const fetchMessages = async (isBackground = false) => {
    try {
      const tok = getTok();
      const res = await fetch(`/api/staff-chat/messages?channel=${encodeURIComponent(activeChannel)}&limit=100`, {
        headers: {
          'Authorization': `Bearer ${tok}`,
          'x-admin-token': tok,
        },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.messages)) {
        // Check if there are newly arrived messages from other users
        if (isBackground && data.messages.length > 0 && lastSeenMsgIdRef.current) {
          const lastMsg = data.messages[data.messages.length - 1];
          if (lastMsg.id !== lastSeenMsgIdRef.current && lastMsg.sender?.username?.toLowerCase() !== myUsername) {
            const mentions = (lastMsg.mentions || []).map((m: string) => m.toLowerCase());
            const isMention = mentions.includes(myUsername) || mentions.includes('all') || mentions.includes('everyone');
            if (soundEnabled) playTeamChatChime(isMention);
          }
        }

        setMessages(data.messages);
        if (data.messages.length > 0) {
          lastSeenMsgIdRef.current = data.messages[data.messages.length - 1].id;
        }
      }

      if (Array.isArray(data.activeStaff)) {
        setActiveStaff(data.activeStaff);
      }

      // Mark channel read if modal is open
      if (isOpen) {
        fetch('/api/staff-chat/read', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${tok}`,
            'x-admin-token': tok,
          },
          body: JSON.stringify({ channel: activeChannel }),
        }).catch(() => {});
      }
    } catch (_) {}
  };

  // Initial fetch and polling
  useEffect(() => {
    if (!isOpen) return;
    fetchMessages(false);
    const timer = setInterval(() => fetchMessages(true), 3500);
    return () => clearInterval(timer);
  }, [isOpen, activeChannel]);

  // Scroll to bottom on new message
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [messages.length, isOpen]);

  // Focus textarea on modal open
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => textareaRef.current?.focus(), 150);
    }
  }, [isOpen]);

  // Handle Send Message
  const handleSend = async (customText?: string) => {
    const textToSend = String(customText !== undefined ? customText : inputText).trim();
    if (!textToSend || loading) return;

    setLoading(true);
    try {
      const tok = getTok();
      const res = await fetch('/api/staff-chat/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${tok}`,
          'x-admin-token': tok,
        },
        body: JSON.stringify({
          text: textToSend,
          channel: activeChannel,
        }),
      });

      if (res.ok) {
        const result = await res.json();
        if (result.message) {
          setMessages((prev) => [...prev, result.message]);
          lastSeenMsgIdRef.current = result.message.id;
        }
        if (customText === undefined) {
          setInputText('');
          setMentionQuery(null);
        }
      }
    } catch (_) {}
    setLoading(false);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  // Mention parsing on input change
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInputText(val);

    const cursorPos = e.target.selectionEnd || val.length;
    const textBeforeCursor = val.slice(0, cursorPos);
    const atMatch = textBeforeCursor.match(/@([a-zA-Z0-9_\u0980-\u09FF-]*)$/);

    if (atMatch) {
      setMentionQuery(atMatch[1].toLowerCase());
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  };

  // Autocomplete candidates
  const mentionCandidates = React.useMemo(() => {
    if (mentionQuery === null) return [];
    const list: { username: string; name: string; role: string; isSpecial?: boolean }[] = [
      { username: 'all', name: isEn ? 'everyone (Notify all staff)' : 'সকল স্টাফ (Notify everyone)', role: 'all', isSpecial: true },
      ...activeStaff.map((s) => ({ username: s.username, name: s.name, role: s.role })),
    ];

    if (!mentionQuery) return list;
    return list.filter(
      (c) =>
        c.username.toLowerCase().includes(mentionQuery) ||
        c.name.toLowerCase().includes(mentionQuery)
    );
  }, [mentionQuery, activeStaff, isEn]);

  // Insert mention into input
  const insertMention = (username: string) => {
    const cursorPos = textareaRef.current?.selectionEnd || inputText.length;
    const textBeforeCursor = inputText.slice(0, cursorPos);
    const textAfterCursor = inputText.slice(cursorPos);
    const newBefore = textBeforeCursor.replace(/@([a-zA-Z0-9_\u0980-\u09FF-]*)$/, `@${username} `);

    setInputText(newBefore + textAfterCursor);
    setMentionQuery(null);
    setTimeout(() => {
      textareaRef.current?.focus();
      const pos = newBefore.length;
      textareaRef.current?.setSelectionRange(pos, pos);
    }, 50);
  };

  // Handle keyboard navigation in textarea
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery !== null && mentionCandidates.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setMentionIndex((prev) => (prev + 1) % mentionCandidates.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setMentionIndex((prev) => (prev - 1 + mentionCandidates.length) % mentionCandidates.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = mentionCandidates[mentionIndex];
        if (chosen) insertMention(chosen.username);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMentionQuery(null);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!isOpen) return null;

  const onlineMembersCount = activeStaff.filter((s) => s.online).length;

  // Format message text with highlighted @mentions and clickable #Order-IDs
  const renderMessageContent = (text: string) => {
    const parts = text.split(/(@[a-zA-Z0-9_\u0980-\u09FF-]+|#(?:DOT-|U\d+-)[a-zA-Z0-9]+|#\d{4,10})/g);
    return parts.map((part, idx) => {
      if (part.startsWith('@')) {
        const cleanMention = part.slice(1).toLowerCase();
        const isMe = cleanMention === myUsername || cleanMention === 'all' || cleanMention === 'everyone';
        return (
          <span
            key={idx}
            style={{
              display: 'inline-block',
              padding: '1px 6px',
              borderRadius: 4,
              fontSize: '0.9em',
              fontWeight: 700,
              background: isMe ? 'rgba(234, 179, 8, 0.25)' : 'rgba(139, 92, 246, 0.22)',
              color: isMe ? '#fde047' : '#c4b5fd',
              border: isMe ? '1px solid rgba(234, 179, 8, 0.5)' : '1px solid rgba(139, 92, 246, 0.4)',
              margin: '0 2px',
            }}
          >
            {part}
          </span>
        );
      }
      if (part.startsWith('#')) {
        const orderIdClean = part.slice(1);
        return (
          <button
            key={idx}
            type="button"
            onClick={() => {
              if (onOrderClick) {
                onOrderClick(orderIdClean);
              } else {
                window.dispatchEvent(new CustomEvent('orders-set-search', { detail: orderIdClean }));
              }
            }}
            title={isEn ? `Click to inspect order ${part}` : `অর্ডার ${part} দেখতে ক্লিক করুন`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              background: 'rgba(56, 189, 248, 0.16)',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              color: '#38bdf8',
              borderRadius: 4,
              padding: '1px 7px',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: '0.92em',
              textDecoration: 'underline',
              margin: '0 2px',
            }}
          >
            📦 {part}
          </button>
        );
      }
      return part;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(5, 5, 12, 0.72)',
        backdropFilter: 'blur(6px)',
        zIndex: 99999,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'flex-end',
        padding: '60px 20px 20px',
        animation: 'fadeIn 0.2s ease',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          width: 'min(440px, 96vw)',
          height: 'min(680px, 86vh)',
          background: '#0f0c1b',
          borderRadius: 16,
          border: '1px solid rgba(139, 92, 246, 0.35)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65), 0 0 30px rgba(139, 92, 246, 0.15)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          animation: 'slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 18px',
            background: 'linear-gradient(180deg, rgba(30, 24, 54, 0.95) 0%, rgba(18, 14, 34, 0.95) 100%)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #8b5cf6, #ec4899)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 18,
                color: '#fff',
                boxShadow: '0 4px 12px rgba(139, 92, 246, 0.3)',
              }}
            >
              💬
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 15, color: '#f8fafc', letterSpacing: '-0.2px' }}>
                  {isEn ? 'Team Messenger' : 'টিম মেসেঞ্জার'}
                </strong>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: 'rgba(34, 197, 94, 0.15)',
                    color: '#4ade80',
                    border: '1px solid rgba(34, 197, 94, 0.3)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#4ade80' }} />
                  {onlineMembersCount} {isEn ? 'Online' : 'অনলাইন'}
                </span>
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 1 }}>
                {isEn ? 'Live internal chat & @mention for staff' : 'স্টাফ ও এডমিনদের লাইভ চ্যাট ও মেনশন'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {/* Sound Toggle */}
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? (isEn ? 'Sound on' : 'সাউন্ড চালু') : (isEn ? 'Sound muted' : 'মিউট করা')}
              style={{
                background: soundEnabled ? 'rgba(139, 92, 246, 0.15)' : 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                color: soundEnabled ? '#c4b5fd' : '#64748b',
                borderRadius: 8,
                width: 32,
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 14,
              }}
            >
              {soundEnabled ? '🔔' : '🔕'}
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              title={isEn ? 'Close' : 'বন্ধ করুন'}
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                color: '#cbd5e1',
                borderRadius: 8,
                width: 32,
                height: 32,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: 16,
              }}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Channel & Staff Tabs */}
        <div
          style={{
            padding: '8px 12px',
            background: 'rgba(15, 12, 27, 0.8)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
            display: 'flex',
            gap: 6,
            overflowX: 'auto',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveChannel('general')}
            style={{
              padding: '5px 12px',
              borderRadius: 8,
              border: 'none',
              background: activeChannel === 'general' ? 'linear-gradient(135deg, #7c3aed, #6366f1)' : 'rgba(255, 255, 255, 0.06)',
              color: activeChannel === 'general' ? '#fff' : '#94a3b8',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <span>#</span>
            <span>{isEn ? 'General' : 'সকল স্টাফ'}</span>
          </button>

          {activeStaff
            .filter((s) => s.username.toLowerCase() !== myUsername)
            .map((s) => {
              const dmChannel = `dm:${[myUsername, s.username.toLowerCase()].sort().join(':')}`;
              const isActive = activeChannel === dmChannel;
              return (
                <button
                  key={s.username}
                  type="button"
                  onClick={() => setActiveChannel(dmChannel)}
                  style={{
                    padding: '5px 10px',
                    borderRadius: 8,
                    border: 'none',
                    background: isActive ? 'linear-gradient(135deg, #7c3aed, #6366f1)' : 'rgba(255, 255, 255, 0.06)',
                    color: isActive ? '#fff' : '#94a3b8',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: s.online ? '#22c55e' : '#64748b',
                    }}
                  />
                  <span>{s.name || s.username}</span>
                </button>
              );
            })}
        </div>

        {/* Message List */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            background: '#0b0914',
          }}
        >
          {messages.length === 0 ? (
            <div
              style={{
                margin: 'auto',
                textAlign: 'center',
                padding: '40px 20px',
                color: '#64748b',
              }}
            >
              <div style={{ fontSize: 36, marginBottom: 8 }}>💬</div>
              <strong style={{ display: 'block', fontSize: 14, color: '#94a3b8', marginBottom: 4 }}>
                {isEn ? 'No messages yet in this channel' : 'এই চ্যানেলে এখনও কোনো মেসেজ নেই'}
              </strong>
              <p style={{ fontSize: 12, margin: 0 }}>
                {isEn ? 'Start discussing orders or type @ to mention a team member' : 'টিমের সাথে কথা বলতে মেসেজ লিখুন বা @ দিয়ে মেনশন করুন'}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.sender?.username?.toLowerCase() === myUsername;
              const mentions = (msg.mentions || []).map((m) => m.toLowerCase());
              const isMentioned = mentions.includes(myUsername) || mentions.includes('all') || mentions.includes('everyone');
              const badge = getRoleBadge(msg.sender?.role, isEn);
              const timeStr = new Date(msg.createdAtEpoch || msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

              return (
                <div
                  key={msg.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isMe ? 'flex-end' : 'flex-start',
                    maxWidth: '100%',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      marginBottom: 3,
                      padding: '0 2px',
                    }}
                  >
                    <strong style={{ fontSize: 12, color: isMe ? '#c4b5fd' : '#e2e8f0', fontWeight: 700 }}>
                      {msg.sender?.name || msg.sender?.username}
                    </strong>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '1px 5px',
                        borderRadius: 4,
                        background: badge.bg,
                        border: `1px solid ${badge.border}`,
                        color: badge.color,
                      }}
                    >
                      {badge.label}
                    </span>
                    <span style={{ fontSize: 10, color: '#64748b' }}>{timeStr}</span>
                  </div>

                  <div
                    style={{
                      maxWidth: '88%',
                      padding: '9px 13px',
                      borderRadius: isMe ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                      background: isMe
                        ? 'linear-gradient(135deg, #6366f1 0%, #7c3aed 100%)'
                        : isMentioned
                        ? 'rgba(234, 179, 8, 0.12)'
                        : 'rgba(255, 255, 255, 0.05)',
                      color: isMe ? '#fff' : '#f1f5f9',
                      border: isMentioned
                        ? '1.5px solid rgba(234, 179, 8, 0.6)'
                        : isMe
                        ? 'none'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                      boxShadow: isMentioned ? '0 0 15px rgba(234, 179, 8, 0.2)' : '0 2px 6px rgba(0, 0, 0, 0.2)',
                      fontSize: 13,
                      lineHeight: 1.5,
                      wordBreak: 'break-word',
                    }}
                  >
                    {renderMessageContent(msg.text)}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick Reactions Bar */}
        <div
          style={{
            padding: '4px 12px',
            background: 'rgba(15, 12, 27, 0.9)',
            borderTop: '1px solid rgba(255, 255, 255, 0.05)',
            display: 'flex',
            gap: 6,
            alignItems: 'center',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: 11, color: '#64748b', marginRight: 2 }}>
            {isEn ? 'Quick:' : 'দ্রুত:'}
          </span>
          {['👍', '📦', '📞', '⚠️', '✅', '❤️'].map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleSend(emoji)}
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: 6,
                padding: '2px 7px',
                fontSize: 13,
                cursor: 'pointer',
                color: '#fff',
              }}
            >
              {emoji}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setInputText((v) => v + '@');
              setMentionQuery('');
              textareaRef.current?.focus();
            }}
            style={{
              marginLeft: 'auto',
              background: 'rgba(139, 92, 246, 0.15)',
              border: '1px solid rgba(139, 92, 246, 0.35)',
              color: '#c4b5fd',
              borderRadius: 6,
              padding: '2px 8px',
              fontSize: 11.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            @ {isEn ? 'Mention' : 'মেনশন'}
          </button>
        </div>

        {/* Mention Autocomplete Dropdown Popup */}
        {mentionQuery !== null && mentionCandidates.length > 0 && (
          <div
            style={{
              position: 'relative',
              background: '#161226',
              borderTop: '1px solid rgba(139, 92, 246, 0.4)',
              maxHeight: 180,
              overflowY: 'auto',
              boxShadow: '0 -8px 25px rgba(0,0,0,0.5)',
              zIndex: 10,
            }}
          >
            <div style={{ padding: '6px 12px', fontSize: 11, color: '#94a3b8', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              {isEn ? 'Team members to mention:' : 'মেনশন করতে সিলেক্ট করুন:'}
            </div>
            {mentionCandidates.map((cand, idx) => {
              const isSelected = idx === mentionIndex;
              const badge = getRoleBadge(cand.role, isEn);
              return (
                <div
                  key={cand.username}
                  onClick={() => insertMention(cand.username)}
                  style={{
                    padding: '8px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    background: isSelected ? 'rgba(139, 92, 246, 0.25)' : 'transparent',
                    borderLeft: isSelected ? '3px solid #8b5cf6' : '3px solid transparent',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 700, color: '#f8fafc', fontSize: 13 }}>
                      @{cand.username}
                    </span>
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>
                      ({cand.name})
                    </span>
                  </div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '1px 5px',
                      borderRadius: 4,
                      background: badge.bg,
                      color: badge.color,
                      border: `1px solid ${badge.border}`,
                    }}
                  >
                    {badge.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Input Bar */}
        <div
          style={{
            padding: '12px 14px',
            background: '#120e22',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            gap: 10,
            alignItems: 'flex-end',
            flexShrink: 0,
          }}
        >
          <textarea
            ref={textareaRef}
            value={inputText}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder={isEn ? 'Type a message... (use @ to mention, #ID for order)' : 'মেসেজ লিখুন... (@ দিয়ে মেনশন করুন, #ID দিয়ে অর্ডার)'}
            rows={2}
            style={{
              flex: 1,
              background: '#090710',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: 10,
              padding: '8px 12px',
              color: '#f8fafc',
              fontSize: 13,
              lineHeight: 1.4,
              resize: 'none',
              outline: 'none',
              fontFamily: 'inherit',
            }}
          />

          <button
            type="button"
            onClick={() => handleSend()}
            disabled={!inputText.trim() || loading}
            style={{
              height: 42,
              padding: '0 16px',
              borderRadius: 10,
              border: 'none',
              background: inputText.trim() && !loading ? 'linear-gradient(135deg, #7c3aed, #4f46e5)' : 'rgba(255, 255, 255, 0.08)',
              color: inputText.trim() && !loading ? '#fff' : '#64748b',
              fontWeight: 700,
              fontSize: 13,
              cursor: inputText.trim() && !loading ? 'pointer' : 'not-allowed',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              boxShadow: inputText.trim() && !loading ? '0 4px 14px rgba(124, 58, 237, 0.4)' : 'none',
            }}
          >
            <span>{isEn ? 'Send' : 'সেন্ড'}</span>
            <span>➤</span>
          </button>
        </div>
      </div>
    </div>
  );
}
