import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { getMailboxes, saveMailboxes, getMailItems, saveMailItems } from './store.js';

const FREE_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com', 'hotmail.com',
  'live.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'zoho.com',
]);

function getGravatarUrl(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@')) return '';
  const hash = createHash('md5').update(clean).digest('hex');
  return `https://www.gravatar.com/avatar/${hash}?d=404&s=96`;
}

function getBrandDomainLogoUrl(email, ownDomain) {
  const clean = String(email || '').trim().toLowerCase();
  const dom = clean.split('@')[1] || '';
  if (!dom || !dom.includes('.') || FREE_MAIL_DOMAINS.has(dom) || dom === ownDomain) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=128`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function renderBrandedEmailTemplate({
  contentHtml = '',
  subject = '',
  storeName = 'SECRATE',
  siteUrl = 'https://secrate.shop',
  phone = '',
  whatsapp = '',
  logoUrl = 'cid:store_logo',
  emblemUrl = 'cid:store_emblem',
}) {
  const brandName = escapeHtml(storeName || 'SECRATE');
  const cleanSubject = escapeHtml(subject || brandName);
  const cleanUrl = escapeHtml(siteUrl || 'https://secrate.shop');
  const cleanPhone = phone ? escapeHtml(String(phone).trim()) : '';
  let rawWa = whatsapp ? String(whatsapp).replace(/[^0-9]/g, '') : '';
  if (rawWa.length === 11 && rawWa.startsWith('01')) rawWa = '88' + rawWa;
  const cleanWa = escapeHtml(rawWa);
  const currentYear = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${cleanSubject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b; -webkit-font-smoothing: antialiased;">
  <div style="display: none; max-height: 0px; overflow: hidden; mso-hide: all; font-size: 1px; line-height: 1px; color: #fff; opacity: 0;">
    ${cleanSubject} — ${brandName}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f1f5f9; width: 100%; margin: 0; padding: 24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; width: 100%; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.06); border: 1px solid #e2e8f0;">
          <tr>
            <td align="center" style="background: linear-gradient(135deg, #09090b 0%, #18181b 100%); padding: 26px 20px; border-bottom: 3px solid #d97706; text-align: center;">
              <a href="${cleanUrl}" target="_blank" style="text-decoration: none; display: inline-block;">
                <img src="${logoUrl}" alt="${brandName}" width="190" border="0" style="display: block; margin: 0 auto; width: 190px; max-width: 100%; height: auto; border: 0; outline: none; text-decoration: none;" />
              </a>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 28px; line-height: 1.65; font-size: 15px; color: #334155;">
              ${contentHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color: #f8fafc; padding: 24px 24px; border-top: 1px solid #e2e8f0; text-align: center;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding-bottom: 10px;">
                    <a href="${cleanUrl}" target="_blank" style="text-decoration: none; display: inline-block;">
                      <img src="${emblemUrl}" alt="${brandName} Icon" width="42" height="42" border="0" style="display: block; margin: 0 auto; width: 42px; height: 42px; border-radius: 50%; border: 0; outline: none;" />
                    </a>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size: 13.5px; font-weight: 700; color: #0f172a; padding-bottom: 6px;">
                    ${brandName} — Premium Customer Experience
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size: 12px; color: #64748b; padding-bottom: 14px; line-height: 1.6;">
                    Official Store: <a href="${cleanUrl}" target="_blank" style="color: #4f46e5; text-decoration: underline; font-weight: 600;">${cleanUrl.replace(/^https?:\/\//, '')}</a>
                    ${cleanPhone ? ` &bull; Helpline: <a href="tel:${cleanPhone}" style="color: #475569; text-decoration: none; font-weight: 600;">${cleanPhone}</a>` : ''}
                    ${cleanWa ? ` &bull; WhatsApp: <a href="https://wa.me/${cleanWa}" style="color: #16a34a; text-decoration: none; font-weight: 600;">+${cleanWa}</a>` : ''}
                  </td>
                </tr>
                <tr>
                  <td align="center" style="font-size: 11px; color: #94a3b8; padding-top: 10px; border-top: 1px dashed #e2e8f0; line-height: 1.5;">
                    &copy; ${currentYear} ${brandName}. All Rights Reserved.<br/>
                    Designed &amp; Developed BY <a href="https://shakil.metrroma.com" target="_blank" style="color: #d97706; text-decoration: none; font-weight: 700;">Shakil [ shakil.metrroma.com ]</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

let activeBulkCampaign = null;
let bulkStopRequested = false;

function extractBareEmail(raw) {
  const s = String(raw || '').trim();
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).trim().toLowerCase();
}

export function recordSentMailItem({
  from,
  fromName,
  to,
  subject,
  text,
  html,
  category = 'primary',
  cc = null,
  bcc = null,
  attachments = [],
  deliveryStatus = 'sent',
  deliveryVia = 'smtp',
  deliveryError = '',
}) {
  try {
    const allMails = getMailItems();
    const cleanText = String(text || '').trim() || String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const fromAddr = String(from || 'hr@secrate.shop').trim();
    const senderLabel = String(fromName || fromAddr.split('@')[0] || 'HR').trim();
    const toAddr = String(to || '').trim();
    const nowIso = new Date().toISOString();
    const item = {
      id: 'mail_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      folder: 'sent',
      category,
      from: `"${senderLabel}" <${fromAddr}>`,
      fromName: senderLabel,
      fromEmail: fromAddr,
      to: toAddr,
      toName: toAddr.split('@')[0] || toAddr,
      toEmail: extractBareEmail(toAddr),
      cc,
      bcc,
      subject: String(subject || '(No Subject)'),
      snippet: cleanText.slice(0, 140),
      body: cleanText,
      bodyText: cleanText,
      bodyHtml: html || `<pre>${escapeHtml(cleanText)}</pre>`,
      html: html || `<pre>${escapeHtml(cleanText)}</pre>`,
      text: cleanText,
      date: nowIso,
      createdAt: nowIso,
      isRead: true,
      isStarred: false,
      attachments: Array.isArray(attachments) ? attachments : [],
      deliveryStatus,
      deliveryVia,
      deliveryError,
    };
    allMails.unshift(item);
    saveMailItems(allMails);
    return item;
  } catch (_) {
    return null;
  }
}

export function registerMailRoutes(app, {
  adminAuth,
  sendEmail,
  getCustomers,
  getOrders,
  getUsers,
  getSettings,
  getPersistentDataDirectory,
  getGeminiApiKey,
  uploadsDir,
  resolveStoreBrand,
  onInboundMail,
}) {
  const getBrandInfo = (req = null) => {
    const br = typeof resolveStoreBrand === 'function' ? (resolveStoreBrand(req) || {}) : {};
    const st = typeof getSettings === 'function' ? (getSettings(req) || {}) : {};
    const domain = String(br.domain || 'secrate.shop').replace(/^www\./i, '').trim().toLowerCase() || 'secrate.shop';
    const storeName = (st.storeName && st.storeName !== 'dot.' && st.storeName !== 'Dot Store')
      ? st.storeName
      : (br.name || domain.split('.')[0].toUpperCase());
    return {
      storeName,
      domain,
      url: br.url || `https://${domain}`,
      mailHost: `mail.${domain}`,
      hrEmail: `hr@${domain}`,
      supportEmail: `support@${domain}`,
      phone: st.phone || st.supportPhone || '',
      whatsapp: st.whatsapp || st.whatsappPhone || '',
      logo: st.logo || '/uploads/logo_secrate_emblem.png',
    };
  };

  // Auto-ensure dedicated hr@<domain> mailbox exists for Staff HR & Saika AI
  const ensureDedicatedHrMailbox = (req = null) => {
    try {
      const { domain } = getBrandInfo(req);
      if (!domain || !domain.includes('.')) return;
      const hrAddr = `hr@${domain}`;
      const list = getMailboxes();
      if (!list.some((m) => String(m.email || '').toLowerCase() === hrAddr)) {
        list.push({ email: hrAddr, label: 'HR & Saika AI', isDefault: list.length === 0 });
        saveMailboxes(list);
      }
    } catch (_) {}
  };
  ensureDedicatedHrMailbox();

  // Signature storage (per-store persistent JSON)
  const getSignaturePath = () => {
    const dir = typeof getPersistentDataDirectory === 'function' ? getPersistentDataDirectory() : uploadsDir;
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    return join(dir, 'mail_signature.json');
  };

  const loadSignature = (req = null) => {
    try {
      const fp = getSignaturePath();
      if (existsSync(fp)) {
        const parsed = JSON.parse(readFileSync(fp, 'utf8'));
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    const b = getBrandInfo(req);
    return {
      enabled: true,
      name: `${b.storeName} Team`,
      title: 'Official Business Support',
      phone: b.phone || '',
      website: b.domain,
      customNote: '',
    };
  };

  const saveSignature = (sig) => {
    const fp = getSignaturePath();
    writeFileSync(fp, JSON.stringify(sig, null, 2), 'utf8');
    return sig;
  };

  // Custom Contact Avatars storage (per-store persistent JSON)
  const getContactsPath = () => {
    const dir = typeof getPersistentDataDirectory === 'function' ? getPersistentDataDirectory() : uploadsDir;
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    return join(dir, 'mail_contacts.json');
  };

  const loadContactsMap = () => {
    try {
      const fp = getContactsPath();
      if (existsSync(fp)) {
        const parsed = JSON.parse(readFileSync(fp, 'utf8'));
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  };

  const saveContactsMap = (map) => {
    const fp = getContactsPath();
    writeFileSync(fp, JSON.stringify(map, null, 2), 'utf8');
    return map;
  };

  // Helper: compute complete counts across all folders & mailboxes
  const computeCounts = (allMails, mailboxes = []) => {
    const mailboxCounts = {};
    for (const mb of mailboxes) {
      const em = String(mb.email || '').toLowerCase();
      if (!em) continue;
      let total = 0;
      let unread = 0;
      for (const m of allMails) {
        if (m.folder === 'trash') continue;
        const fromE = extractBareEmail(m.fromEmail || m.from);
        const toE = extractBareEmail(m.toEmail || m.to);
        if (fromE === em || toE === em) {
          total++;
          if (m.folder === 'inbox' && !m.isRead) unread++;
        }
      }
      mailboxCounts[em] = { total, unread };
    }
    return {
      inbox: allMails.filter((m) => m.folder === 'inbox').length,
      unread: allMails.filter((m) => m.folder === 'inbox' && !m.isRead).length,
      sent: allMails.filter((m) => m.folder === 'sent').length,
      starred: allMails.filter((m) => !!m.isStarred && m.folder !== 'trash').length,
      draft: allMails.filter((m) => m.folder === 'draft').length,
      trash: allMails.filter((m) => m.folder === 'trash').length,
      mailboxCounts,
    };
  };

  // Helper: enrich emails with live Customer Order Profile, Staff HR Profile, Sender Avatar & Metadata
  const enrichEmailsWithProfiles = (emailsList, allMailsRef = null, req = null) => {
    const orders = (typeof getOrders === 'function' ? getOrders() : []) || [];
    const users = (typeof getUsers === 'function' ? getUsers() : []) || [];
    const contactsMap = loadContactsMap();
    const brand = getBrandInfo(req);
    const allMails = allMailsRef || getMailItems();

    // Count total messages exchanged per email address
    const countByEmail = new Map();
    for (const item of allMails) {
      if (item.folder === 'trash') continue;
      const fe = extractBareEmail(item.fromEmail || item.from);
      const te = extractBareEmail(item.toEmail || item.to);
      if (fe) countByEmail.set(fe, (countByEmail.get(fe) || 0) + 1);
      if (te && te !== fe) countByEmail.set(te, (countByEmail.get(te) || 0) + 1);
    }

    const orderByEmail = new Map();
    for (const o of orders) {
      const em = String(o?.customer?.email || '').trim().toLowerCase();
      if (!em || !em.includes('@')) continue;
      const prev = orderByEmail.get(em);
      const oTime = new Date(o.createdAt || o.date || 0).getTime();
      const prevTime = prev ? new Date(prev.latestAt || 0).getTime() : -1;
      const totalAmt = Number(o.total || o.grandTotal || 0);
      if (!prev) {
        orderByEmail.set(em, {
          id: o.orderNumber || o.id || '',
          customerName: o.customer?.name || em.split('@')[0],
          phone: o.customer?.phone || '',
          status: o.status || 'pending',
          total: totalAmt,
          totalOrders: 1,
          totalSpent: totalAmt,
          latestAt: o.createdAt || o.date || '',
        });
      } else {
        prev.totalOrders += 1;
        prev.totalSpent += totalAmt;
        if (oTime >= prevTime) {
          prev.id = o.orderNumber || o.id || prev.id;
          prev.status = o.status || prev.status;
          prev.total = totalAmt;
          prev.phone = o.customer?.phone || prev.phone;
          prev.latestAt = o.createdAt || o.date || prev.latestAt;
        }
      }
    }

    const staffByEmail = new Map();
    for (const u of users) {
      const em = String(u?.email || '').trim().toLowerCase();
      if (!em || !em.includes('@')) continue;
      staffByEmail.set(em, {
        name: u.name || u.username,
        username: u.username || '',
        employeeId: u.employeeId || '',
        designation: u.designation || u.role || 'Staff',
        department: u.department || '',
        role: u.role || 'staff',
        phone: u.phone || '',
        avatar: u.avatar || u.photo || '',
      });
    }

    return emailsList.map((m) => {
      const fromE = extractBareEmail(m.fromEmail || m.from);
      const toE = extractBareEmail(m.toEmail || m.to);
      const lookupEmail = m.folder === 'sent' ? toE : fromE;
      const orderInfo = orderByEmail.get(lookupEmail) || m.orderInfo || null;
      const staffInfo = staffByEmail.get(lookupEmail) || null;
      const customAvatar = contactsMap[lookupEmail]?.avatar || '';
      const senderDomain = (fromE.split('@')[1] || '').toLowerCase();
      const lookupDomain = (lookupEmail.split('@')[1] || '').toLowerCase();
      const isOwnBrand = lookupDomain === brand.domain;

      return {
        ...m,
        fromEmail: fromE,
        toEmail: toE,
        createdAt: m.createdAt || m.date || new Date().toISOString(),
        date: m.date || m.createdAt || new Date().toISOString(),
        bodyText: m.bodyText || m.text || m.body || '',
        bodyHtml: m.bodyHtml || m.html || '',
        orderInfo,
        staffInfo,
        senderAvatar: customAvatar || staffInfo?.avatar || (isOwnBrand ? brand.logo : ''),
        gravatarUrl: isOwnBrand ? '' : getGravatarUrl(lookupEmail),
        brandLogoUrl: getBrandDomainLogoUrl(lookupEmail, brand.domain),
        senderStats: {
          email: lookupEmail,
          domain: senderDomain || lookupDomain,
          totalMessages: countByEmail.get(lookupEmail) || 1,
          isFreeProvider: FREE_MAIL_DOMAINS.has(senderDomain),
        },
        securityInfo: {
          mailedBy: senderDomain || brand.domain,
          signedBy: senderDomain || brand.domain,
          encryption: 'Standard encryption (TLS)',
        },
      };
    });
  };

  // Helper: gather segmented recipients accurately for both preview and bulk-send
  const gatherSegmentedRecipients = (segment, manualRaw) => {
    const seg = String(segment || 'all').toLowerCase();
    const customers = (typeof getCustomers === 'function' ? getCustomers() : []) || [];
    const orders = (typeof getOrders === 'function' ? getOrders() : []) || [];

    if (seg === 'manual') {
      const parts = String(manualRaw || '')
        .split(/[\n,;]+/)
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.includes('@'));
      return Array.from(new Set(parts)).map((email) => ({ email, name: email.split('@')[0] }));
    }

    const emailMap = new Map();
    for (const c of customers) {
      const em = String(c?.email || '').trim().toLowerCase();
      if (!em || !em.includes('@')) continue;
      emailMap.set(em, {
        email: em,
        name: c.name || em.split('@')[0],
        ordersCount: Number(c.ordersCount || 0),
        totalSpent: Number(c.totalSpent || 0),
        hasDelivered: false,
        hasPending: false,
      });
    }
    for (const o of orders) {
      const em = String(o?.customer?.email || '').trim().toLowerCase();
      if (!em || !em.includes('@')) continue;
      const st = String(o.status || '').toLowerCase();
      const entry = emailMap.get(em) || {
        email: em,
        name: o.customer?.name || em.split('@')[0],
        ordersCount: 0,
        totalSpent: 0,
        hasDelivered: false,
        hasPending: false,
      };
      entry.ordersCount = Math.max(entry.ordersCount, 1);
      entry.totalSpent += Number(o.total || 0);
      if (st === 'delivered' || st === 'completed') entry.hasDelivered = true;
      if (['pending', 'processing', 'confirmed', 'on_hold', 'hold', 'shipped', 'in_transit'].includes(st)) entry.hasPending = true;
      emailMap.set(em, entry);
    }

    const allList = Array.from(emailMap.values());
    if (seg === 'delivered') return allList.filter((c) => c.hasDelivered);
    if (seg === 'pending') return allList.filter((c) => c.hasPending);
    if (seg === 'orders') return allList.filter((c) => c.ordersCount > 0);
    if (seg === 'vip') return allList.filter((c) => c.totalSpent >= 3000 || c.ordersCount >= 2);
    return allList;
  };

  // ==================== INBOUND WEBHOOK ====================
  app.post('/api/mail/inbound', (req, res, next) => {
    const secret = String(process.env.MAIL_INBOUND_TOKEN || '');
    const signature = String(req.get('x-mail-inbound-signature') || '');
    if (secret.length < 32 || !req.rawBody || !signature) {
      return res.status(503).json({ ok: false, error: 'Authenticated inbound mail is not configured' });
    }
    const expected = createHmac('sha256', secret).update(req.rawBody).digest();
    let received;
    try { received = Buffer.from(signature, 'hex'); } catch { received = Buffer.alloc(0); }
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
      return res.status(401).json({ ok: false, error: 'Invalid inbound mail signature' });
    }
    next();
  }, async (req, res) => {
    try {
      const b = req.body || {};
      const cleanHeader = (value, max = 180) => String(value || '').replace(/[\r\n\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
      const isEmail = (value) => value.length <= 254 && /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(value);
      let from = cleanHeader(b.from || b.sender || '');
      let fromName = cleanHeader(b.fromName || (from.includes('<') ? from.split('<')[0].replace(/"/g, '').trim() : (from.split('@')[0] || 'Unknown')), 120);
      let fromEmail = cleanHeader(b.fromEmail || extractBareEmail(from), 254).toLowerCase();
      const { supportEmail } = getBrandInfo(req);
      let to = cleanHeader(b.to || b.recipient || supportEmail);
      let toName = cleanHeader(b.toName || (to.includes('<') ? to.split('<')[0].replace(/"/g, '').trim() : (to.split('@')[0] || 'Support')), 120);
      let toEmail = cleanHeader(b.toEmail || extractBareEmail(to), 254).toLowerCase();
      if (!isEmail(fromEmail) || !isEmail(toEmail)) {
        return res.status(400).json({ ok: false, error: 'A valid sender and recipient email are required' });
      }
      let subject = cleanHeader(b.subject || '(No Subject)', 500);
      let text = String(b.text || b.body || '').slice(0, 1_000_000);
      let html = String(b.html || (text ? `<pre>${escapeHtml(text)}</pre>` : '')).slice(0, 1_000_000);
      let attachments = Array.isArray(b.attachments) ? b.attachments.slice(0, 25) : [];

      // Filter out foreign local user bounces (e.g. nextimee@secrate.shop MAILER-DAEMON bounces)
      const lowerTo = String(toEmail || to || '').toLowerCase();
      const lowerFrom = String(fromEmail || from || '').toLowerCase();
      if (
        lowerTo.includes('nextimee@') ||
        (lowerFrom.includes('mailer-daemon') && (text.includes('nextimee@') || text.includes('sakilroky@gmail.com')))
      ) {
        return res.json({ ok: true, ignored: true });
      }

      let category = 'primary';
      if (/order|invoice|receipt|ডেলিভারি|অর্ডার/i.test(subject) || /order|invoice/i.test(text.slice(0, 300))) {
        category = 'orders';
      } else if (/mailer-daemon|undelivered|cron|notification|alert|report|রিপোর্ট/i.test(subject) || lowerFrom.includes('mailer-daemon')) {
        category = 'updates';
      }

      const allMails = getMailItems();
      const submittedDate = new Date(b.date || b.createdAt || '');
      const nowIso = Number.isNaN(submittedDate.getTime()) ? new Date().toISOString() : submittedDate.toISOString();
      const newMail = {
        id: 'mail_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        folder: 'inbox',
        category,
        from: `"${fromName}" <${fromEmail}>`,
        fromName,
        fromEmail,
        to: `"${toName}" <${toEmail}>`,
        toName,
        toEmail,
        cc: cleanHeader(b.cc || '', 500) || null,
        bcc: null,
        subject,
        snippet: text.trim().slice(0, 140).replace(/\s+/g, ' '),
        body: text,
        bodyText: text,
        bodyHtml: html,
        html,
        text,
        date: nowIso,
        createdAt: nowIso,
        isRead: false,
        isStarred: false,
        attachments,
        senderAuthenticated: false,
      };

      allMails.unshift(newMail);
      saveMailItems(allMails);

      console.log(`[Webmail Inbound API] Received email from ${fromEmail} (Subject: "${subject}")`);
      if (typeof onInboundMail === 'function') {
        setImmediate(() => {
          Promise.resolve().then(() => onInboundMail(newMail)).catch((err) => {
            console.warn('[Webmail Inbound API] Post-delivery handler failed:', err?.message || err);
          });
        });
      }
      res.json({ ok: true, id: newMail.id });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ==================== META, MAILBOXES & SIGNATURE ====================
  app.get('/api/mail/meta', adminAuth, (req, res) => {
    try {
      ensureDedicatedHrMailbox(req);
      const brand = getBrandInfo(req);
      const signature = loadSignature(req);
      res.json({ ok: true, brand, signature });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.get('/api/mail/signature', adminAuth, (req, res) => {
    try {
      res.json({ ok: true, signature: loadSignature(req) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  app.post('/api/mail/signature', adminAuth, (req, res) => {
    try {
      const b = req.body || {};
      const next = {
        enabled: b.enabled !== false,
        name: String(b.name || '').trim(),
        title: String(b.title || '').trim(),
        phone: String(b.phone || '').trim(),
        website: String(b.website || '').trim(),
        customNote: String(b.customNote || '').trim(),
      };
      saveSignature(next);
      res.json({ ok: true, signature: next });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // Save or remove custom profile picture for any contact email
  app.post('/api/mail/contact-avatar', adminAuth, (req, res) => {
    try {
      const email = extractBareEmail(req.body?.email || '');
      const avatar = String(req.body?.avatar || '').trim();
      const name = String(req.body?.name || '').trim();
      if (!email || !email.includes('@')) {
        return res.status(400).json({ ok: false, error: 'Valid contact email required' });
      }
      const map = loadContactsMap();
      if (avatar) {
        map[email] = { ...(map[email] || {}), avatar, name: name || map[email]?.name || '', updatedAt: new Date().toISOString() };
      } else {
        delete map[email];
      }
      saveContactsMap(map);
      res.json({ ok: true, email, avatar });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 1. Get custom mailboxes / addresses
  app.get('/api/mail/addresses', adminAuth, (req, res) => {
    try {
      ensureDedicatedHrMailbox(req);
      const addresses = getMailboxes();
      const brand = getBrandInfo(req);
      res.json({ ok: true, addresses, list: addresses, brand });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 2. Create or update custom address
  app.post('/api/mail/addresses', adminAuth, (req, res) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const label = String(req.body?.label || '').trim() || email.split('@')[0];
      if (!email || !email.includes('@')) {
        return res.status(400).json({ ok: false, error: 'Please enter a valid email address' });
      }
      const list = getMailboxes();
      const existingIdx = list.findIndex((a) => String(a.email || '').toLowerCase() === email);
      if (existingIdx >= 0) {
        list[existingIdx].label = label;
      } else {
        list.push({ email, label, isDefault: list.length === 0, addedAt: new Date().toISOString() });
      }
      saveMailboxes(list);
      res.json({ ok: true, list, addresses: list });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 3. Delete custom address
  app.delete('/api/mail/addresses/:email', adminAuth, (req, res) => {
    try {
      const target = decodeURIComponent(req.params.email || '').trim().toLowerCase();
      let list = getMailboxes();
      list = list.filter((a) => String(a.email || '').toLowerCase() !== target);
      if (list.length > 0 && !list.some((a) => a.isDefault)) {
        list[0].isDefault = true;
      }
      saveMailboxes(list);
      res.json({ ok: true, list, addresses: list });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ==================== 4. LIST EMAILS (FIXED STARRED, DRAFTS, MAILBOX FILTER & PROFILES) ====================
  app.get('/api/mail/list', adminAuth, (req, res) => {
    try {
      ensureDedicatedHrMailbox(req);
      const rawFolder = String(req.query.folder || 'inbox').toLowerCase();
      const folder = rawFolder === 'drafts' ? 'draft' : rawFolder;
      const mailbox = String(req.query.mailbox || '').trim().toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();
      const allMails = getMailItems();
      const mailboxes = getMailboxes();
      const counts = computeCounts(allMails, mailboxes);

      let filtered;
      if (folder === 'starred') {
        filtered = allMails.filter((m) => !!m.isStarred && m.folder !== 'trash');
      } else if (folder === 'all') {
        filtered = allMails.filter((m) => m.folder !== 'trash');
      } else {
        filtered = allMails.filter((m) => m.folder === folder);
      }

      if (mailbox) {
        filtered = filtered.filter((m) => {
          const fromE = extractBareEmail(m.fromEmail || m.from);
          const toE = extractBareEmail(m.toEmail || m.to);
          return fromE === mailbox || toE === mailbox;
        });
      }

      if (q) {
        filtered = filtered.filter((m) =>
          (m.subject && m.subject.toLowerCase().includes(q)) ||
          (m.from && m.from.toLowerCase().includes(q)) ||
          (m.fromName && m.fromName.toLowerCase().includes(q)) ||
          (m.fromEmail && m.fromEmail.toLowerCase().includes(q)) ||
          (m.to && m.to.toLowerCase().includes(q)) ||
          (m.toEmail && m.toEmail.toLowerCase().includes(q)) ||
          (m.snippet && m.snippet.toLowerCase().includes(q)) ||
          (m.body && m.body.toLowerCase().includes(q))
        );
      }

      filtered.sort((a, b) => new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime());
      const enriched = enrichEmailsWithProfiles(filtered, allMails, req);
      res.json({ ok: true, emails: enriched, counts });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ==================== 4B. REAL DRAFTS SAVE / UPDATE ====================
  app.post('/api/mail/draft', adminAuth, (req, res) => {
    try {
      const b = req.body || {};
      const brand = getBrandInfo(req);
      const from = String(b.from || '').trim() || brand.supportEmail;
      const fromName = String(b.fromName || `${brand.storeName} Support`).trim();
      const to = String(b.to || '').trim();
      const cc = b.cc ? String(b.cc).trim() : null;
      const bcc = b.bcc ? String(b.bcc).trim() : null;
      const subject = String(b.subject || '').trim() || '(No Subject)';
      const html = String(b.html || '');
      const text = String(b.text || html.replace(/<[^>]+>/g, ' ')).trim();
      const attachments = Array.isArray(b.attachments) ? b.attachments : [];
      const draftId = String(b.id || '').trim();

      const allMails = getMailItems();
      const nowIso = new Date().toISOString();
      let existing = draftId ? allMails.find((m) => m.id === draftId && m.folder === 'draft') : null;

      if (existing) {
        existing.from = `"${fromName}" <${from}>`;
        existing.fromName = fromName;
        existing.fromEmail = extractBareEmail(from);
        existing.to = to;
        existing.toName = to ? to.split('@')[0] : '(No recipient)';
        existing.toEmail = extractBareEmail(to);
        existing.cc = cc;
        existing.bcc = bcc;
        existing.subject = subject;
        existing.snippet = text.slice(0, 140);
        existing.body = text;
        existing.bodyText = text;
        existing.bodyHtml = html;
        existing.html = html;
        existing.text = text;
        existing.attachments = attachments;
        existing.date = nowIso;
        existing.createdAt = nowIso;
      } else {
        existing = {
          id: 'draft_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          folder: 'draft',
          category: 'primary',
          from: `"${fromName}" <${from}>`,
          fromName,
          fromEmail: extractBareEmail(from),
          to,
          toName: to ? to.split('@')[0] : '(No recipient)',
          toEmail: extractBareEmail(to),
          cc,
          bcc,
          subject,
          snippet: text.slice(0, 140),
          body: text,
          bodyText: text,
          bodyHtml: html,
          html,
          text,
          date: nowIso,
          createdAt: nowIso,
          isRead: true,
          isStarred: false,
          attachments,
        };
        allMails.unshift(existing);
      }

      saveMailItems(allMails);
      res.json({ ok: true, draft: existing, counts: computeCounts(allMails, getMailboxes()) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // ==================== 4C. SAIKA AI EMAIL ASSISTANT (WRITE / POLISH / SMART REPLY / SUMMARIZE) ====================
  app.post('/api/mail/ai-assist', adminAuth, async (req, res) => {
    try {
      const b = req.body || {};
      const mode = String(b.mode || 'write').toLowerCase(); // write | polish | smart_reply | summarize
      const tone = String(b.tone || 'professional').toLowerCase();
      const inputText = String(b.prompt || b.text || '').trim();
      const originalEmail = b.email || null;
      const brand = getBrandInfo(req);

      const apiKey = typeof getGeminiApiKey === 'function' ? String(getGeminiApiKey() || '').trim() : '';

      let systemInstruction = '';
      if (mode === 'smart_reply' && originalEmail) {
        systemInstruction = `You are Saika AI, the executive email assistant for "${brand.storeName}" (${brand.domain}).
Write a polite, crisp, realistic reply to this incoming email. Match the sender's language (Bengali or English; default polite Bengali if unclear).
Incoming From: ${originalEmail.fromName || originalEmail.fromEmail || 'Sender'}
Subject: ${originalEmail.subject || ''}
Body: "${String(originalEmail.bodyText || '').slice(0, 900)}"
${originalEmail.orderInfo ? `Customer Order Context: Order #${originalEmail.orderInfo.id}, Status: ${originalEmail.orderInfo.status}, Total: ৳${originalEmail.orderInfo.total}` : ''}
${originalEmail.staffInfo ? `Staff Context: ${originalEmail.staffInfo.name} (${originalEmail.staffInfo.designation}, ID: ${originalEmail.staffInfo.employeeId})` : ''}
User hint: "${inputText || 'Polite helpful acknowledgement & next step'}"
Tone: ${tone}.
Return ONLY valid JSON: { "subject": "Re: ...", "body": "plain text reply with clean line breaks" }`;
      } else if (mode === 'summarize' && originalEmail) {
        systemInstruction = `Summarize this email in 2 short bullet points in natural Bengali for the Store Owner of ${brand.storeName}.
From: ${originalEmail.fromName || originalEmail.fromEmail}
Subject: ${originalEmail.subject || ''}
Body: "${String(originalEmail.bodyText || '').slice(0, 1500)}"
Return ONLY valid JSON: { "summary": "2 crisp Bengali bullet lines" }`;
      } else {
        systemInstruction = `You are Saika AI, the executive email writer for "${brand.storeName}" (${brand.domain}).
Turn the user's brief idea or rough draft into a polished, realistic, executive-grade email.
Match the user's language (if they write in Bengali or Banglish, write clean natural Bengali; if English, write crisp English).
User's idea/draft: "${inputText}"
Desired tone: ${tone}.
Return ONLY valid JSON: { "subject": "crisp professional subject line", "body": "clean formatted email body with proper greeting and closing (do not include signature block)" }`;
      }

      if (apiKey) {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 9000);
          const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: systemInstruction }] }],
              generationConfig: { temperature: 0.4, maxOutputTokens: 520, responseMimeType: 'application/json' },
            }),
          });
          clearTimeout(t);
          if (r.ok) {
            const j = await r.json();
            const raw = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
            if (raw) {
              const parsed = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, '').trim());
              return res.json({ ok: true, ai: true, ...parsed });
            }
          }
        } catch (_) {}
      }

      // Intelligent fallback if Gemini key missing or slow
      if (mode === 'summarize') {
        const snip = String(originalEmail?.bodyText || '').replace(/\s+/g, ' ').trim().slice(0, 180);
        return res.json({
          ok: true,
          ai: false,
          summary: `• প্রেরক: ${originalEmail?.fromName || originalEmail?.fromEmail || 'Unknown'}\n• মূল কথা: ${snip || '(খালি মেসেজ)'}`,
        });
      }
      if (mode === 'smart_reply') {
        const who = originalEmail?.fromName || 'স্যার/ম্যাম';
        return res.json({
          ok: true,
          ai: false,
          subject: /^re:/i.test(originalEmail?.subject || '') ? originalEmail.subject : `Re: ${originalEmail?.subject || ''}`,
          body: `আসসালামু আলাইকুম ${who},\n\nআপনার ইমেইলটি পেয়েছি। বিষয়টি গুরুত্বসহকারে দেখা হচ্ছে এবং খুব দ্রুত আপনাকে আপডেট জানানো হবে।\n\nধন্যবাদান্তে,\n${brand.storeName} টিম`,
        });
      }
      return res.json({
        ok: true,
        ai: false,
        subject: b.subject || `${brand.storeName} — অফিশিয়াল আপডেট`,
        body: `আসসালামু আলাইকুম,\n\n${inputText || 'আপনার সাথে যোগাযোগ করার জন্য ধন্যবাদ।'}\n\nযেকোনো প্রয়োজনে আমাদের সাথে যোগাযোগ করুন।\n\nশুভেচ্ছান্তে,\n${brand.storeName} টিম`,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 5. Bulk send status
  app.get('/api/mail/bulk-status', adminAuth, (_req, res) => {
    res.json({ ok: true, campaign: activeBulkCampaign });
  });

  // 6. Recipients preview for bulk campaign (FIXED segment matching!)
  app.get('/api/mail/recipients-preview', adminAuth, (req, res) => {
    try {
      const list = gatherSegmentedRecipients(req.query.segment, req.query.manual);
      res.json({ ok: true, count: list.length, preview: list.slice(0, 10) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message, count: 0 });
    }
  });

  // 7. Purge demo / sample emails (FIXED: never wipes real emails!)
  app.post('/api/mail/purge-demo', adminAuth, (_req, res) => {
    try {
      const allMails = getMailItems();
      const filtered = allMails.filter((m) => !String(m.id || '').includes('demo'));
      const removed = allMails.length - filtered.length;
      saveMailItems(filtered);
      res.json({ ok: true, removed, counts: computeCounts(filtered, getMailboxes()) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 8. Upload email attachment (FIXED: reads filename OR name!)
  app.post('/api/mail/upload-attachment', adminAuth, (req, res) => {
    try {
      const dataUrl = String(req.body?.dataUrl || '');
      const originalName = String(req.body?.filename || req.body?.name || 'attachment.bin').trim();
      if (!dataUrl) return res.status(400).json({ ok: false, error: 'No data provided' });

      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) return res.status(400).json({ ok: false, error: 'Invalid base64 data' });

      const type = req.body?.mimeType || match[1];
      const buf = Buffer.from(match[2], 'base64');
      const safeFilename = `attach_${Date.now()}_${originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const savePath = join(uploadsDir, safeFilename);

      mkdirSync(uploadsDir, { recursive: true });
      writeFileSync(savePath, buf);

      res.json({
        ok: true,
        url: `/uploads/${safeFilename}`,
        name: originalName,
        filename: originalName,
        size: buf.length,
        type,
        mimeType: type,
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 9. Batch delete emails
  app.post('/api/mail/batch-delete', adminAuth, (req, res) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const permanent = !!req.body?.permanent;
      let allMails = getMailItems();

      if (permanent) {
        allMails = allMails.filter((m) => !ids.includes(m.id));
      } else {
        allMails.forEach((m) => {
          if (ids.includes(m.id)) m.folder = 'trash';
        });
      }
      saveMailItems(allMails);
      res.json({ ok: true, counts: computeCounts(allMails, getMailboxes()) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 10. Empty trash
  app.post('/api/mail/empty-trash', adminAuth, (_req, res) => {
    try {
      let allMails = getMailItems();
      allMails = allMails.filter((m) => m.folder !== 'trash');
      saveMailItems(allMails);
      res.json({ ok: true, counts: computeCounts(allMails, getMailboxes()) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 11. Send single email (FIXED delivery tracking, draft promotion & multi-store sender)
  app.post('/api/mail/send', adminAuth, async (req, res) => {
    try {
      const b = req.body || {};
      const brand = getBrandInfo(req);
      const to = String(b.to || '').trim();
      const subject = String(b.subject || '').trim();
      const html = b.html || (b.text ? `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14.5px;line-height:1.65;">${escapeHtml(b.text).replace(/\n/g, '<br/>')}</div>` : '');
      const text = String(b.text || html.replace(/<[^>]+>/g, ' ')).trim();
      const from = String(b.from || '').trim() || brand.supportEmail;
      const fromName = String(b.fromName || `${brand.storeName} Support`).trim();
      const cc = b.cc ? String(b.cc).trim() : null;
      const bcc = b.bcc ? String(b.bcc).trim() : null;
      const attachments = Array.isArray(b.attachments) ? b.attachments : [];
      const draftId = String(b.draftId || '').trim();

      if (!to || !to.includes('@')) {
        return res.status(400).json({ ok: false, error: 'Valid recipient email required' });
      }
      if (!subject) {
        return res.status(400).json({ ok: false, error: 'Subject cannot be empty' });
      }

      let deliveryRes = { ok: true, via: 'smtp' };
      if (typeof sendEmail === 'function') {
        deliveryRes = await sendEmail(to, subject, html, {
          from,
          replyTo: from,
          fromName,
          text,
          cc,
          bcc,
          attachments,
          req,
          forceSmtp: true,
        });
      }

      // Remove draft if sent from a draft
      let allMails = getMailItems();
      if (draftId) {
        allMails = allMails.filter((m) => m.id !== draftId);
      }

      const nowIso = new Date().toISOString();
      const newMail = {
        id: 'mail_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        folder: 'sent',
        category: 'primary',
        from: `"${fromName}" <${from}>`,
        fromName,
        fromEmail: extractBareEmail(from),
        to,
        toName: to.split('@')[0],
        toEmail: extractBareEmail(to),
        cc,
        bcc,
        subject,
        snippet: text.slice(0, 140),
        body: text,
        bodyText: text,
        bodyHtml: html,
        html,
        text,
        date: nowIso,
        createdAt: nowIso,
        isRead: true,
        isStarred: false,
        attachments,
        deliveryStatus: deliveryRes?.ok ? 'sent' : 'failed',
        deliveryVia: deliveryRes?.via || 'smtp',
        deliveryError: deliveryRes?.ok ? '' : String(deliveryRes?.error || 'Delivery failed'),
      };

      allMails.unshift(newMail);
      saveMailItems(allMails);

      res.json({
        ok: true,
        id: newMail.id,
        email: newMail,
        delivery: deliveryRes,
        counts: computeCounts(allMails, getMailboxes()),
      });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 12. Bulk send campaign (FIXED segment filter + status: 'running' polling sync!)
  app.post('/api/mail/bulk-send', adminAuth, async (req, res) => {
    try {
      const b = req.body || {};
      const brand = getBrandInfo(req);
      const segment = String(b.segment || 'all').toLowerCase();
      const manualEmails = String(b.manualEmails || '');
      const subject = String(b.subject || '').trim();
      const htmlTpl = b.html || b.text || '';
      const textTpl = b.text || htmlTpl.replace(/<[^>]+>/g, '');
      const from = String(b.from || '').trim() || brand.supportEmail;
      const fromName = String(b.fromName || `${brand.storeName} Official`).trim();

      if (!subject) return res.status(400).json({ ok: false, error: 'Subject is required' });

      const recipients = gatherSegmentedRecipients(segment, manualEmails);
      if (recipients.length === 0) return res.status(400).json({ ok: false, error: 'No recipients found for this segment' });

      bulkStopRequested = false;
      activeBulkCampaign = {
        id: 'camp_' + Date.now(),
        subject,
        segment,
        from,
        fromName,
        total: recipients.length,
        sent: 0,
        failed: 0,
        status: 'running',
        startedAt: new Date().toISOString(),
      };

      res.json({ ok: true, count: recipients.length, campaignId: activeBulkCampaign.id, campaign: activeBulkCampaign });

      (async () => {
        for (let i = 0; i < recipients.length; i++) {
          if (bulkStopRequested) {
            if (activeBulkCampaign) activeBulkCampaign.status = 'stopped';
            break;
          }
          const rc = recipients[i];
          const personalizedHtml = htmlTpl.replace(/\{name\}/gi, rc.name || 'Valued Customer');
          const personalizedText = textTpl.replace(/\{name\}/gi, rc.name || 'Valued Customer');

          try {
            if (typeof sendEmail === 'function') {
              const r = await sendEmail(rc.email, subject, personalizedHtml, {
                from,
                replyTo: from,
                fromName,
                text: personalizedText,
                forceSmtp: true,
              });
              if (r?.ok) {
                if (activeBulkCampaign) activeBulkCampaign.sent++;
              } else {
                if (activeBulkCampaign) activeBulkCampaign.failed++;
              }
            } else if (activeBulkCampaign) {
              activeBulkCampaign.sent++;
            }
          } catch (_) {
            if (activeBulkCampaign) activeBulkCampaign.failed++;
          }

          await new Promise((r) => setTimeout(r, 400));
        }

        const allMails = getMailItems();
        allMails.unshift({
          id: 'mail_bulk_' + Date.now(),
          folder: 'sent',
          category: 'updates',
          from: `"${fromName}" <${from}>`,
          fromName,
          fromEmail: extractBareEmail(from),
          to: `Bulk Campaign (${recipients.length} recipients · ${segment})`,
          toName: 'Bulk Recipients',
          toEmail: `${recipients.length} recipients`,
          subject,
          snippet: `[Bulk Campaign · ${segment}] ${textTpl.slice(0, 100)}`,
          body: textTpl,
          bodyText: textTpl,
          bodyHtml: htmlTpl,
          html: htmlTpl,
          text: textTpl,
          date: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          isRead: true,
          isStarred: false,
          attachments: [],
          deliveryStatus: 'sent',
          deliveryVia: 'smtp',
        });
        saveMailItems(allMails);

        if (activeBulkCampaign && activeBulkCampaign.status !== 'stopped') {
          activeBulkCampaign.status = 'completed';
          activeBulkCampaign.completedAt = new Date().toISOString();
        }
      })();
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 13. Stop bulk campaign
  app.post('/api/mail/bulk-stop', adminAuth, (_req, res) => {
    bulkStopRequested = true;
    if (activeBulkCampaign) activeBulkCampaign.status = 'stopped';
    res.json({ ok: true });
  });

  // 14. Single email detail
  app.get('/api/mail/:id', adminAuth, (req, res) => {
    try {
      const allMails = getMailItems();
      const item = allMails.find((m) => m.id === req.params.id);
      if (!item) return res.status(404).json({ ok: false, error: 'Email not found' });
      item.isRead = true;
      saveMailItems(allMails);
      const [enriched] = enrichEmailsWithProfiles([item], allMails, req);
      res.json({ ok: true, email: enriched });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 15. Single email update (star, read, move folder)
  app.patch('/api/mail/:id', adminAuth, (req, res) => {
    try {
      const allMails = getMailItems();
      const item = allMails.find((m) => m.id === req.params.id);
      if (!item) return res.status(404).json({ ok: false, error: 'Email not found' });
      if (req.body.isStarred !== undefined) item.isStarred = !!req.body.isStarred;
      if (req.body.isRead !== undefined) item.isRead = !!req.body.isRead;
      if (req.body.folder !== undefined) item.folder = req.body.folder;
      if (req.body.category !== undefined) item.category = req.body.category;
      saveMailItems(allMails);
      res.json({ ok: true, email: item, counts: computeCounts(allMails, getMailboxes()) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  // 16. Single email delete
  app.delete('/api/mail/:id', adminAuth, (req, res) => {
    try {
      const id = req.params.id;
      const permanent = req.query.permanent === 'true';
      let allMails = getMailItems();
      const item = allMails.find((m) => m.id === id);
      if (!item) return res.json({ ok: true, counts: computeCounts(allMails, getMailboxes()) });

      if (permanent || item.folder === 'trash' || item.folder === 'draft') {
        allMails = allMails.filter((m) => m.id !== id);
      } else {
        item.folder = 'trash';
      }
      saveMailItems(allMails);
      res.json({ ok: true, counts: computeCounts(allMails, getMailboxes()) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });
}
