/**
 * GROWTH & CONVERSION ENGINE (100% Per-Store Isolated)
 * 1. Auto Post-Delivery "Verified Buyer" Review Collector (24h after Delivered)
 *    + Public 1-Click Photo Review Form (/review?order=DOT-XXXX)
 *    + Instant Auto-Generated ৳100 Repeat Discount Coupon
 * 2. Thank-You Page 1-Click "Add to Same Parcel" Post-Purchase Upsell (৳0 Extra Delivery)
 */

import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  getOrders,
  updateOrder,
  getCatalog,
  getSettings,
  getReviews,
  saveReviews,
  getCoupons,
  saveCoupons,
} from './store.js';

function resolveStoreBaseDomain(order = null) {
  const st = getSettings() || {};
  const hint = String(
    order?.siteDomain ||
    st.siteDomain ||
    st.domain ||
    process.env.STORE_BRAND ||
    st.storeName ||
    ''
  ).toLowerCase();
  if (hint.includes('minmoy')) return 'minmoy.shop';
  if (hint.includes('secrate')) return 'secrate.shop';
  if (hint.includes('metrroma') || hint.includes('metromaa')) return 'metrroma.com';
  return 'timingboost.xyz';
}

function getStoreName() {
  const st = getSettings() || {};
  return String(st.storeName || process.env.STORE_BRAND || 'Store').trim();
}

function cleanPhone(p) {
  const d = String(p || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('01')) return `88${d}`;
  if (d.length === 10 && d.startsWith('1')) return `880${d}`;
  return d;
}

function findOrderById(id) {
  const q = String(id || '').trim();
  if (!q) return null;
  return (getOrders() || []).find((o) =>
    o.id === q || o.id === `DOT-${q}` || `DOT-${o.id}` === q
  ) || null;
}

function saveReviewImageDataUrl(dataUrl, uploadsDir) {
  try {
    const m = String(dataUrl || '').match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/i);
    if (!m) return '';
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 4 * 1024 * 1024) return ''; // 4MB cap
    const dir = join(uploadsDir, 'reviews');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const fname = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    writeFileSync(join(dir, fname), buf);
    return `/uploads/reviews/${fname}`;
  } catch (_) {
    return '';
  }
}

export function registerGrowthConversionRoutes(app, { uploadsDir, sendWhatsAppMessage }) {
  /* ================================================================
   * 1. PUBLIC VERIFIED REVIEW COLLECTOR + INSTANT ৳100 REPEAT COUPON
   * ================================================================ */
  app.get('/api/public/review-order/:id', (req, res) => {
    const o = findOrderById(req.params.id);
    if (!o) return res.status(404).json({ ok: false, error: 'Order not found' });
    const firstItem = (o.items || [])[0] || {};
    const st = getSettings() || {};
    res.json({
      ok: true,
      storeName: getStoreName(),
      storeLogo: st.logo || '',
      orderId: o.id,
      customerFirstName: String(o.customer?.name || 'Customer').split(/\s+/)[0],
      productId: firstItem.id || firstItem.productId || '',
      productName: firstItem.name || 'Your Order',
      productImage: firstItem.image || '',
      alreadyReviewed: Boolean(o.reviewSubmittedAt),
      couponCode: o.reviewCouponCode || '',
    });
  });

  app.post('/api/public/review-order/:id', async (req, res) => {
    try {
      const o = findOrderById(req.params.id);
      if (!o) return res.status(404).json({ ok: false, error: 'Order not found' });
      if (o.reviewSubmittedAt) {
        return res.json({
          ok: true,
          alreadyReviewed: true,
          couponCode: o.reviewCouponCode || '',
          discount: 100,
        });
      }

      const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.rating) || 5)));
      const text = String(req.body?.text || '').trim().slice(0, 800);
      if (!text) return res.status(400).json({ ok: false, error: 'Please write a short review' });

      const photoUrl = req.body?.photoDataUrl && uploadsDir
        ? saveReviewImageDataUrl(req.body.photoDataUrl, uploadsDir)
        : '';

      const firstItem = (o.items || [])[0] || {};
      const reviewObj = {
        id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        orderId: o.id,
        productId: String(firstItem.id || firstItem.productId || ''),
        productName: String(firstItem.name || 'Product'),
        name: String(o.customer?.name || 'Verified Customer').trim(),
        phone: String(o.customer?.phone || '').trim(),
        rating,
        text,
        comment: text,
        image: photoUrl,
        images: photoUrl ? [photoUrl] : [],
        verified: true,
        status: rating >= 4 ? 'approved' : 'pending',
        approved: rating >= 4,
        createdAt: new Date().toISOString(),
      };

      const reviews = getReviews() || [];
      reviews.unshift(reviewObj);
      saveReviews(reviews);

      // Generate instant personal ৳100 Repeat Customer Coupon (valid 30 days)
      const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
      const couponCode = `VIP100-${suffix}`;
      const coupons = getCoupons() || [];
      coupons.unshift({
        id: `cpn_${Date.now()}`,
        code: couponCode,
        type: 'fixed',
        value: 100,
        minOrder: 500,
        maxUses: 1,
        used: 0,
        active: true,
        expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
        note: `Auto-issued for verified review on #${o.id}`,
        createdAt: new Date().toISOString(),
      });
      saveCoupons(coupons);

      updateOrder(o.id, {
        reviewSubmittedAt: new Date().toISOString(),
        reviewRating: rating,
        reviewCouponCode: couponCode,
      });

      // Send thank-you coupon on WhatsApp
      const phone = cleanPhone(o.customer?.phone);
      if (phone && sendWhatsAppMessage) {
        const domain = resolveStoreBaseDomain(o);
        const msg =
          `🎁 *ধন্যবাদ ${String(o.customer?.name || '').split(/\s+/)[0] || 'স্যার/ম্যাম'}!*\n\n` +
          `আপনার মূল্যবান রিভিউয়ের জন্য *${getStoreName()}*-এর পক্ষ থেকে আপনার জন্য থাকছে *৳১০০ ডিসকাউন্ট কুপন*!\n\n` +
          `🎟️ কুপন কোড: *${couponCode}*\n` +
          `🌐 শপ করুন: https://${domain}\n` +
          `*(আগামী ৩০ দিনের মধ্যে ৳৫০০+ যেকোনো অর্ডারে ব্যবহার করতে পারবেন)*`;
        sendWhatsAppMessage(phone, msg, 'review_coupon').catch(() => {});
      }

      res.json({
        ok: true,
        review: reviewObj,
        couponCode,
        discount: 100,
      });
    } catch (e) {
      res.status(500).json({ ok: false, error: e?.message || 'Failed to submit review' });
    }
  });

  /* ================================================================
   * 2. THANK-YOU PAGE 1-CLICK "ADD TO SAME PARCEL" UPSELL
   * ================================================================ */
  app.get('/api/orders/public/:id/upsell-offers', (req, res) => {
    const o = findOrderById(req.params.id);
    if (!o) return res.status(404).json({ ok: false, error: 'Order not found' });

    const st = String(o.status || '').toLowerCase();
    const ageMins = (Date.now() - new Date(o.createdAt || Date.now()).getTime()) / 60000;
    const eligible = ['pending', 'approved', 'confirmed'].includes(st) && ageMins <= 30 && !o.courier?.consignment;
    if (!eligible) {
      return res.json({ ok: true, eligible: false, offers: [] });
    }

    const catalog = (getCatalog()?.products || []).filter((p) => p && p.active !== false && Number(p.price) > 0);
    const orderedIds = new Set((o.items || []).map((i) => String(i.id || i.productId || '')));
    const firstItem = (o.items || [])[0] || {};
    const offers = [];

    // Offer 1: 2nd piece of the SAME product at 15% Same-Parcel discount (৳0 extra delivery!)
    const sameProd = catalog.find((p) => orderedIds.has(String(p.id)));
    if (sameProd && !o.upsellAddedIds?.includes(`same_${sameProd.id}`)) {
      const origPrice = Number(sameProd.price || firstItem.price || 0);
      const specialPrice = Math.max(99, Math.round((origPrice * 0.85) / 10) * 10);
      offers.push({
        offerId: `same_${sameProd.id}`,
        productId: String(sameProd.id),
        title: `আরেকটি ${sameProd.name} যোগ করুন`,
        badge: 'একই পার্সেলে ১৫% ছাড় + ডেলিভারি ফ্রি',
        image: sameProd.image || (Array.isArray(sameProd.images) ? sameProd.images[0] : '') || firstItem.image || '',
        originalPrice: origPrice,
        specialPrice,
        savings: Math.max(0, origPrice - specialPrice),
      });
    }

    // Offer 2: Another live catalog product at 10% Same-Parcel discount
    const otherProd = catalog.find((p) => !orderedIds.has(String(p.id)) && !o.upsellAddedIds?.includes(`other_${p.id}`));
    if (otherProd) {
      const origPrice = Number(otherProd.price || 0);
      const specialPrice = Math.max(99, Math.round((origPrice * 0.90) / 10) * 10);
      offers.push({
        offerId: `other_${otherProd.id}`,
        productId: String(otherProd.id),
        title: otherProd.name,
        badge: 'Same Parcel স্পেশাল অফার · ৳০ ডেলিভারি',
        image: otherProd.image || (Array.isArray(otherProd.images) ? otherProd.images[0] : '') || '',
        originalPrice: origPrice,
        specialPrice,
        savings: Math.max(0, origPrice - specialPrice),
      });
    }

    res.json({
      ok: true,
      eligible: offers.length > 0,
      expiresInSeconds: Math.max(60, Math.round((30 - ageMins) * 60)),
      offers: offers.slice(0, 2),
    });
  });

  app.post('/api/orders/public/:id/upsell', (req, res) => {
    try {
      const o = findOrderById(req.params.id);
      if (!o) return res.status(404).json({ ok: false, error: 'Order not found' });

      const st = String(o.status || '').toLowerCase();
      const ageMins = (Date.now() - new Date(o.createdAt || Date.now()).getTime()) / 60000;
      if (!['pending', 'approved', 'confirmed'].includes(st) || ageMins > 30 || o.courier?.consignment) {
        return res.status(400).json({ ok: false, error: 'Same-parcel upsell window has closed' });
      }

      const { offerId, productId } = req.body || {};
      const catalog = getCatalog()?.products || [];
      const prod = catalog.find((p) => String(p.id) === String(productId));
      if (!prod) return res.status(404).json({ ok: false, error: 'Product not found' });

      const prevAdded = Array.isArray(o.upsellAddedIds) ? o.upsellAddedIds : [];
      if (offerId && prevAdded.includes(offerId)) {
        return res.json({ ok: true, alreadyAdded: true, order: o });
      }

      const origPrice = Number(prod.price || 0);
      const isSame = String(offerId || '').startsWith('same_');
      const specialPrice = Math.max(99, Math.round((origPrice * (isSame ? 0.85 : 0.90)) / 10) * 10);

      const newItems = [
        ...(Array.isArray(o.items) ? o.items : []),
        {
          id: String(prod.id),
          name: `${prod.name} (Same-Parcel Offer)`,
          price: specialPrice,
          qty: 1,
          subtotal: specialPrice,
          image: prod.image || (Array.isArray(prod.images) ? prod.images[0] : '') || '',
          isUpsell: true,
        },
      ];
      const newItemsTotal = newItems.reduce((s, it) => s + (Number(it.subtotal ?? (Number(it.price || 0) * (Number(it.qty) || 1)))), 0);
      const delivery = Number(o.delivery || 0);
      const discount = Number(o.discount || 0);
      const newTotal = Math.max(0, newItemsTotal + delivery - discount);

      const history = Array.isArray(o.history) ? [...o.history] : [];
      history.push({
        status: o.status,
        at: new Date().toISOString(),
        note: `1-Click Thank-You Upsell added: ${prod.name} (+৳${specialPrice}, ৳0 extra delivery)`,
      });

      const updated = updateOrder(o.id, {
        items: newItems,
        itemsTotal: newItemsTotal,
        total: newTotal,
        upsellAddedIds: [...prevAdded, offerId || String(prod.id)],
        history,
      });

      res.json({ ok: true, order: updated, addedPrice: specialPrice });
    } catch (e) {
      res.status(500).json({ ok: false, error: e?.message || 'Failed to add upsell item' });
    }
  });

  /* ================================================================
   * 3. BACKGROUND SCHEDULER: AUTO POST-DELIVERY REVIEW INVITE (24H)
   * ================================================================ */
  async function runReviewInviteSweep() {
    if (!sendWhatsAppMessage) return;
    const now = Date.now();
    const HOUR = 3600 * 1000;
    const orders = getOrders() || [];
    let sentThisRun = 0;

    for (const o of orders) {
      if (sentThisRun >= 5) break;
      if (String(o.status || '').toLowerCase() !== 'delivered') continue;
      if (o.reviewInviteSentAt || o.reviewSubmittedAt) continue;

      const delAt = new Date(o.deliveredAt || o.courier?.courierUpdatedAt || o.createdAt || 0).getTime();
      if (!delAt) continue;
      const elapsedHrs = (now - delAt) / HOUR;
      if (elapsedHrs < 24 || elapsedHrs > 120) continue; // 24h to 5 days after delivery

      const phone = cleanPhone(o.customer?.phone);
      if (!phone || phone.length < 10) continue;

      const domain = resolveStoreBaseDomain(o);
      const reviewUrl = `https://${domain}/review?order=${encodeURIComponent(o.id)}`;
      const firstName = String(o.customer?.name || '').split(/\s+/)[0] || 'স্যার/ম্যাম';
      const prodName = (o.items || [])[0]?.name || 'পণ্যটি';

      const msg =
        `🌸 আসসালামু আলাইকুম ${firstName}!\n\n` +
        `*${getStoreName()}* থেকে আপনার অর্ডারকৃত *${prodName}* আশা করি ভালোভাবে হাতে পেয়েছেন।\n\n` +
        `⭐ প্রোডাক্টটি কেমন লেগেছে? নিচের লিংকে মাত্র ৩০ সেকেন্ডে ১টা রিভিউ (ও চাইলে ছবি) দিলেই সাথে সাথেই পরের অর্ডারের জন্য *৳১০০ ডিসকাউন্ট কুপন* পেয়ে যাবেন!\n\n` +
        `👉 ${reviewUrl}`;

      try {
        await sendWhatsAppMessage(phone, msg, 'post_delivery_review');
        updateOrder(o.id, { reviewInviteSentAt: new Date().toISOString() });
        sentThisRun++;
      } catch (_) {}
    }
  }

  setTimeout(() => { runReviewInviteSweep().catch(() => {}); }, 90 * 1000);
  setInterval(() => { runReviewInviteSweep().catch(() => {}); }, 30 * 60 * 1000);
}
