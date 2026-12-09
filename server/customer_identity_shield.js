import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { getPersistentDataDirectory } from './store.js';

const BN_DIGIT_MAP = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };

function toAscii(str) {
  return String(str || '').replace(/[০-৯]/g, (d) => BN_DIGIT_MAP[d] || d);
}

export function normalizeIdentityPhone(raw) {
  const digits = toAscii(raw).replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length === 13) return '0' + digits.slice(2);
  if (digits.startsWith('01') && digits.length === 11) return digits;
  if (digits.length === 10 && digits.startsWith('1')) return '0' + digits;
  return '';
}

export function buildIdentityKey(channel, externalUserId) {
  const ch = String(channel || '').trim().toLowerCase();
  const id = String(externalUserId || '').trim();
  if (!ch || !id) return '';
  if (ch === 'whatsapp') {
    const digits = id.split('@')[0].split(':')[0].replace(/\D/g, '');
    const bd = normalizeIdentityPhone(digits);
    return bd ? `whatsapp:${bd}` : `whatsapp:${id}`;
  }
  return `${ch}:${id}`;
}

function getProfilesPath() {
  return join(getPersistentDataDirectory(), 'customer_identity_profiles.json');
}

export function loadIdentityStore() {
  try {
    const p = getProfilesPath();
    if (existsSync(p)) {
      const parsed = JSON.parse(readFileSync(p, 'utf8'));
      if (parsed && Array.isArray(parsed.profiles)) return parsed;
    }
  } catch (_) {}
  return { profiles: [] };
}

export function saveIdentityStore(store) {
  try {
    const p = getProfilesPath();
    const dir = dirname(p);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const trimmed = {
      profiles: (Array.isArray(store?.profiles) ? store.profiles : []).slice(0, 5000),
    };
    writeFileSync(p, JSON.stringify(trimmed, null, 2));
  } catch (err) {
    console.error('[CustomerIdentityShield] Save error:', err?.message || err);
  }
}

function findProfileIndex(profiles, { channelKey = '', phone = '' }) {
  if (channelKey) {
    const idx = profiles.findIndex((p) => Array.isArray(p.identities) && p.identities.includes(channelKey));
    if (idx >= 0) return idx;
  }
  const cleanPhone = normalizeIdentityPhone(phone);
  if (cleanPhone) {
    const phoneKey = `phone:${cleanPhone}`;
    const idx = profiles.findIndex((p) =>
      (Array.isArray(p.identities) && p.identities.includes(phoneKey))
      || (Array.isArray(p.phones) && p.phones.includes(cleanPhone))
      || p.primaryPhone === cleanPhone
    );
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * Record/update a customer's cross-channel identity profile whenever they place an order
 * or confirm their delivery details on Messenger, Instagram, TikTok, Telegram, WhatsApp, or Web Chat.
 */
export function recordCustomerIdentity({
  channel = '',
  externalUserId = '',
  businessConnectionId = '',
  name = '',
  phone = '',
  address = '',
  area = '',
  district = '',
  thana = '',
  orderId = '',
} = {}) {
  const channelKey = buildIdentityKey(channel, externalUserId);
  const cleanPhone = normalizeIdentityPhone(phone);
  if (!channelKey && !cleanPhone) return null;

  const store = loadIdentityStore();
  const profiles = store.profiles;
  const nowIso = new Date().toISOString();

  let idx = findProfileIndex(profiles, { channelKey, phone: cleanPhone });
  // If both channelKey and cleanPhone exist on two different profiles, keep the channel profile as primary and merge phones!
  let prof = idx >= 0 ? profiles[idx] : null;
  if (!prof) {
    prof = {
      id: `cid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      identities: [],
      channels: {},
      phones: [],
      name: '',
      primaryPhone: '',
      address: '',
      area: '',
      district: '',
      thana: '',
      blacklisted: false,
      blacklistReason: '',
      trustedOverride: false,
      lastOrderId: '',
      lastOrderAt: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    profiles.unshift(prof);
  } else {
    // Move active profile near top
    profiles.splice(idx, 1);
    profiles.unshift(prof);
  }

  if (!Array.isArray(prof.identities)) prof.identities = [];
  if (!Array.isArray(prof.phones)) prof.phones = [];
  if (!prof.channels || typeof prof.channels !== 'object') prof.channels = {};

  if (channelKey && !prof.identities.includes(channelKey)) {
    prof.identities.push(channelKey);
  }
  if (channel && externalUserId) {
    prof.channels[String(channel).toLowerCase()] = {
      externalUserId: String(externalUserId),
      businessConnectionId: String(businessConnectionId || prof.channels[String(channel).toLowerCase()]?.businessConnectionId || ''),
      lastSeenAt: nowIso,
    };
  }
  if (cleanPhone) {
    const phoneKey = `phone:${cleanPhone}`;
    if (!prof.identities.includes(phoneKey)) prof.identities.push(phoneKey);
    if (!prof.phones.includes(cleanPhone)) prof.phones.push(cleanPhone);
    prof.primaryPhone = cleanPhone;
  }

  const cleanName = String(name || '').trim();
  if (cleanName && cleanName.length >= 2 && !/^(customer|website visitor|messenger user|instagram user|tiktok user|telegram user|unknown)$/i.test(cleanName)) {
    prof.name = cleanName;
  }
  const cleanAddr = String(address || '').trim();
  if (cleanAddr && cleanAddr.length >= 5) {
    prof.address = cleanAddr;
    if (area) prof.area = String(area);
    if (district) prof.district = String(district);
    if (thana) prof.thana = String(thana);
  }
  if (orderId) {
    prof.lastOrderId = String(orderId);
    prof.lastOrderAt = nowIso;
  }
  prof.updatedAt = nowIso;

  saveIdentityStore(store);
  return prof;
}

/**
 * Resolve full Cross-Channel Customer Identity + Anti-Fraud Trust Intelligence.
 * Works across Facebook Messenger, Instagram, TikTok, Telegram, WhatsApp, and Web Chat!
 * Automatically backfills saved Name/Phone/Address & Return History from historical orders.json too.
 */
export function resolveCustomerIdentityIntelligence({
  channel = '',
  externalUserId = '',
  phone = '',
  orders = [],
  deliveryInside = 80,
  deliveryOutside = 130,
  maxOrdersPerDay = 2,
} = {}) {
  const channelKey = buildIdentityKey(channel, externalUserId);
  const cleanInputPhone = normalizeIdentityPhone(phone);
  const store = loadIdentityStore();
  const idx = findProfileIndex(store.profiles, { channelKey, phone: cleanInputPhone });
  const profile = idx >= 0 ? store.profiles[idx] : null;

  // Gather ALL phones ever associated with this Facebook/TikTok/IG/TG/WA identity
  const linkedPhoneSet = new Set();
  if (cleanInputPhone) linkedPhoneSet.add(cleanInputPhone);
  if (profile) {
    if (profile.primaryPhone) linkedPhoneSet.add(normalizeIdentityPhone(profile.primaryPhone));
    for (const ph of (profile.phones || [])) {
      const n = normalizeIdentityPhone(ph);
      if (n) linkedPhoneSet.add(n);
    }
  }
  linkedPhoneSet.delete('');

  const allOrders = Array.isArray(orders) ? orders : [];
  // Match orders by ANY linked phone OR by chatOrigin (channel + externalUserId)
  const matchedOrders = allOrders
    .filter((o) => {
      if (!o) return false;
      if (channel && externalUserId && o.chatOrigin?.channel === channel && String(o.chatOrigin?.externalUserId || '') === String(externalUserId)) {
        return true;
      }
      const op = normalizeIdentityPhone(o.customer?.phone || '');
      if (op && linkedPhoneSet.has(op)) return true;
      return false;
    })
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  // Also absorb any additional phone numbers discovered via chatOrigin orders on the same Facebook/TikTok ID!
  for (const o of matchedOrders) {
    const op = normalizeIdentityPhone(o.customer?.phone || '');
    if (op) linkedPhoneSet.add(op);
  }

  const allPhones = Array.from(linkedPhoneSet);
  const nowMs = Date.now();
  const dayMs = 24 * 3600 * 1000;

  let deliveredCount = 0;
  let returnedCount = 0;
  let cancelledCount = 0;
  let activeTodayCount = 0;
  let lastReturnedOrder = null;
  let latestValidOrder = null;

  for (const o of matchedOrders) {
    const st = String(o.status || '').toLowerCase();
    const oTime = new Date(o.createdAt || 0).getTime();
    if (st === 'delivered') deliveredCount++;
    else if (st === 'returned' || st === 'return' || st === 'failed_delivery') {
      returnedCount++;
      if (!lastReturnedOrder) {
        lastReturnedOrder = {
          id: o.id,
          status: st,
          total: Number(o.total || 0),
          phone: normalizeIdentityPhone(o.customer?.phone || ''),
          createdAt: o.createdAt || '',
          items: (o.items || []).map((i) => i.name).filter(Boolean).join(', '),
        };
      }
    } else if (st === 'cancelled' || st === 'canceled') {
      cancelledCount++;
    }
    if (!['cancelled', 'canceled', 'incomplete', 'awaiting_advance'].includes(st) && !isNaN(oTime) && (nowMs - oTime) < dayMs) {
      activeTodayCount++;
    }
    if (!latestValidOrder && o.customer?.address && String(o.customer.address).trim().length >= 5) {
      latestValidOrder = o;
    }
  }

  // Saved delivery profile (prefer explicit profile record, backfill seamlessly from latest order!)
  const savedName = String(profile?.name || latestValidOrder?.customer?.name || '').trim();
  const savedPhone = normalizeIdentityPhone(profile?.primaryPhone || latestValidOrder?.customer?.phone || cleanInputPhone || '');
  const savedAddress = String(profile?.address || latestValidOrder?.customer?.address || '').trim();
  const savedArea = String(profile?.area || latestValidOrder?.customer?.area || '').trim();
  const hasSavedProfile = Boolean(savedPhone && savedAddress && savedAddress.length >= 5);

  const phoneChangedAfterReturn = Boolean(
    lastReturnedOrder
    && cleanInputPhone
    && lastReturnedOrder.phone
    && cleanInputPhone !== lastReturnedOrder.phone
  );
  const distinctPhonesCount = allPhones.length;
  const multiPhoneSuspicious = distinctPhonesCount >= 3;
  const blacklisted = Boolean(profile?.blacklisted);
  const trustedOverride = Boolean(profile?.trustedOverride);

  let trustTier = 'neutral';
  const riskReasonsBn = [];
  const riskReasonsEn = [];

  if (blacklisted) {
    trustTier = 'blacklisted';
    riskReasonsBn.push(profile?.blacklistReason || 'অ্যাডমিন দ্বারা ব্ল্যাকলিস্টেড আইডি');
    riskReasonsEn.push(profile?.blacklistReason || 'Blacklisted by store admin');
  } else if (trustedOverride) {
    trustTier = 'vip';
  } else if (returnedCount >= 1 || cancelledCount >= 2 || multiPhoneSuspicious || phoneChangedAfterReturn) {
    trustTier = 'high_risk';
    if (returnedCount >= 1) {
      riskReasonsBn.push(`আগের অর্ডার #${lastReturnedOrder?.id || ''} রিসিভ না হয়ে রিটার্ন হয়েছিল (${returnedCount} বার)`);
      riskReasonsEn.push(`Previous order #${lastReturnedOrder?.id || ''} was returned/unreceived (${returnedCount}x)`);
    }
    if (phoneChangedAfterReturn) {
      riskReasonsBn.push(`একই আইডি থেকে রিটার্নের পর নতুন ফোন নম্বর (${cleanInputPhone}) ব্যবহার করা হচ্ছে`);
      riskReasonsEn.push(`Switched phone number after a returned order on the same chat ID`);
    }
    if (multiPhoneSuspicious) {
      riskReasonsBn.push(`একই আইডি থেকে ${distinctPhonesCount}টি আলাদা মোবাইল নম্বর ব্যবহার করা হয়েছে`);
      riskReasonsEn.push(`${distinctPhonesCount} different phone numbers used from this single chat ID`);
    }
    if (cancelledCount >= 2 && returnedCount === 0) {
      riskReasonsBn.push(`আগে ${cancelledCount}টি অর্ডার বাতিল হয়েছে`);
      riskReasonsEn.push(`${cancelledCount} previous cancelled orders`);
    }
  } else if (deliveredCount >= 1) {
    trustTier = 'vip';
  }

  const mustRequireAdvance = !trustedOverride && trustTier === 'high_risk';
  const advSuggestedFee = savedArea === 'inside' ? Number(deliveryInside || 80) : Number(deliveryOutside || 130);
  const isIdDailyLimitReached = !trustedOverride && maxOrdersPerDay > 0 && activeTodayCount >= maxOrdersPerDay;

  let politeReturnReminderBn = '';
  let politeReturnReminderEn = '';
  if (mustRequireAdvance) {
    if (lastReturnedOrder?.id) {
      politeReturnReminderBn = `সম্মানিত কাস্টমার, আমাদের রেকর্ডে দেখা যাচ্ছে আপনার আগের অর্ডার (#${lastReturnedOrder.id}) ডেলিভারির সময় রিসিভ করা সম্ভব হয়নি (রিটার্ন হয়েছিল)। তাই নতুন অর্ডারটি কনফার্ম করতে অনুগ্রহ করে শুধু ডেলিভারি চার্জ (৳${advSuggestedFee}) অগ্রিম পেমেন্ট করে দিন — বাকি সম্পূর্ণ টাকা পণ্য হাতে পেয়ে দেবেন!`;
      politeReturnReminderEn = `Dear customer, our records show your previous order (#${lastReturnedOrder.id}) could not be received at delivery (returned). To confirm this new order, please pay only the delivery charge (৳${advSuggestedFee}) in advance — you can pay the remaining balance Cash on Delivery!`;
    } else if (multiPhoneSuspicious) {
      politeReturnReminderBn = `সম্মানিত কাস্টমার, আপনার আইডি থেকে একাধিক মোবাইল নম্বর ব্যবহার করে অর্ডার রিকোয়েস্ট আসায় নিরাপত্তার জন্য শুধু ডেলিভারি চার্জ (৳${advSuggestedFee}) অগ্রিম পেমেন্ট করে অর্ডারটি কনফার্ম করতে হবে — বাকি টাকা হাতে পেয়ে দেবেন।`;
      politeReturnReminderEn = `For security verification due to multiple phone numbers on this account, please pay only the delivery charge (৳${advSuggestedFee}) in advance to confirm this order.`;
    } else {
      politeReturnReminderBn = `সম্মানিত কাস্টমার, পূর্বের অর্ডার হিস্ট্রি অনুযায়ী এই অর্ডারটি কনফার্ম করতে অনুগ্রহ করে শুধু ডেলিভারি চার্জ (৳${advSuggestedFee}) অগ্রিম পেমেন্ট করে দিন — বাকি টাকা পণ্য হাতে পেয়ে দেবেন।`;
      politeReturnReminderEn = `Based on prior order history, please pay only the delivery charge (৳${advSuggestedFee}) in advance to confirm this order.`;
    }
  }

  // Build concise, high-impact prompt block for Saika AI (shows saved address ONLY when customer wants to order!)
  let aiPromptBlock = '';
  if (blacklisted) {
    aiPromptBlock = `CUSTOMER IDENTITY SHIELD [⛔ BLACKLISTED]: This chat ID is blacklisted by store admin (${riskReasonsBn[0] || 'fraud risk'}). Politely decline placing any new COD order and advise contacting store support directly.`;
  } else {
    const lines = [];
    if (hasSavedProfile) {
      lines.push(`RECOGNIZED REPEAT CUSTOMER PROFILE (Matched via ${channel.toUpperCase()} ID / Order History):`);
      lines.push(`- Saved Name: "${savedName || 'Customer'}" | Saved Phone: "${savedPhone}" | Saved Address: "${savedAddress}" (Area: ${savedArea || 'check'})`);
      lines.push(`- Order History: Total=${matchedOrders.length}, Delivered=${deliveredCount}, Returned=${returnedCount}, Cancelled=${cancelledCount}, TrustTier=${trustTier.toUpperCase()}`);
      lines.push(`- REPEAT-ORDER UX RULE (IMPORTANT!): Do NOT mention their saved phone/address on casual greetings ("hi", "dam koto"). ONLY when they express intent to ORDER a product ("অর্ডার করতে চাই", "নিবো", "পাঠাও") and have NOT given a new address yet, show their Saved Name, Saved Phone & Saved Address cleanly and ask: "এই ঠিকানাতেই কি অর্ডারটি কনফার্ম করে পাঠাবো, নাকি ঠিকানা বা নম্বর পরিবর্তন করবেন?"`);
      lines.push(`- If they reply "জি / হ্যাঁ / এই ঠিকানাতেই পাঠাও / ওকে / তোমার কাছেতো আছেই", IMMEDIATELY create the order using their Saved Name + Saved Phone + Saved Address! If they give a new address/phone, use the NEW address/phone.`);
    }
    if (mustRequireAdvance) {
      lines.push(`ANTI-FRAUD ALERT [🔴 HIGH-RISK / PREVIOUS RETURNER]: ${riskReasonsBn.join('; ')}.`);
      lines.push(`- POLITE REMINDER RULE: When they try to order, NEVER be rude, but politely remind them of their previous unreceived/returned order (${lastReturnedOrder?.id ? `#${lastReturnedOrder.id}` : 'previous history'}) and explain that only the delivery charge (৳${advSuggestedFee}) advance is required to confirm, with the rest Cash on Delivery. NEVER promise 100% zero-advance COD!`);
    } else if (trustTier === 'vip') {
      lines.push(`CUSTOMER TRUST [🟢 VIP REPEAT BUYER]: ${deliveredCount} successful delivery(ies), 0 returns. Treat warmly as a valued repeat buyer!`);
    }
    aiPromptBlock = lines.join('\n');
  }

  return {
    profileId: profile?.id || '',
    channelKey,
    hasSavedProfile,
    savedName,
    savedPhone,
    savedAddress,
    savedArea,
    allPhones,
    phones: allPhones,
    distinctPhonesCount,
    totalOrders: matchedOrders.length,
    deliveredCount,
    returnedCount,
    cancelledCount,
    activeTodayCount,
    lastReturnedOrder,
    phoneChangedAfterReturn,
    multiPhoneSuspicious,
    blacklisted,
    blacklistReason: profile?.blacklistReason || '',
    trustedOverride,
    vipOverride: trustedOverride,
    trustTier,
    riskReasons: riskReasonsBn,
    riskReasonsBn,
    riskReasonsEn,
    mustRequireAdvance,
    advSuggestedFee,
    isIdDailyLimitReached,
    politeReturnReminderBn,
    politeReturnReminderEn,
    aiPromptBlock,
  };
}

/**
 * Admin 1-Click Trust / Blacklist control for any Facebook, Instagram, TikTok, Telegram, WhatsApp, or Web ID.
 */
export function setCustomerIdentityFlag({
  channel = '',
  externalUserId = '',
  phone = '',
  blacklisted = undefined,
  blacklistReason = '',
  trustedOverride = undefined,
  vipOverride = undefined,
} = {}) {
  const effectiveTrusted = typeof trustedOverride === 'boolean' ? trustedOverride : (typeof vipOverride === 'boolean' ? vipOverride : undefined);
  const channelKey = buildIdentityKey(channel, externalUserId);
  const cleanPhone = normalizeIdentityPhone(phone);
  if (!channelKey && !cleanPhone) return null;

  const store = loadIdentityStore();
  let idx = findProfileIndex(store.profiles, { channelKey, phone: cleanPhone });
  if (idx < 0) {
    recordCustomerIdentity({ channel, externalUserId, phone: cleanPhone });
    const fresh = loadIdentityStore();
    idx = findProfileIndex(fresh.profiles, { channelKey, phone: cleanPhone });
    if (idx < 0) return null;
    store.profiles = fresh.profiles;
  }

  const prof = store.profiles[idx];
  if (typeof blacklisted === 'boolean') {
    prof.blacklisted = blacklisted;
    prof.blacklistReason = blacklisted ? String(blacklistReason || 'Blocked by admin').trim() : '';
    if (blacklisted) prof.trustedOverride = false;
  }
  if (typeof effectiveTrusted === 'boolean') {
    prof.trustedOverride = effectiveTrusted;
    if (effectiveTrusted) {
      prof.blacklisted = false;
      prof.blacklistReason = '';
    }
  }
  prof.updatedAt = new Date().toISOString();
  saveIdentityStore(store);
  return prof;
}
