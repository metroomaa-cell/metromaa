export function validateSchedule(config) {
  const times = config.scheduleTimesDhaka || [];
  if (!Array.isArray(times) || times.some(t => !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(t)))) {
    throw new Error('সময় HH:mm ফরম্যাটে দিন, যেমন 09:30।');
  }
  if (new Set(times).size !== times.length) throw new Error('একই সময় একাধিকবার দেওয়া যাবে না।');
  const total = Number(config.dailyPostsTarget), videos = Number(config.dailyVideoTarget), reviews = Number(config.dailyReviewTarget);
  if (![total, videos, reviews].every(Number.isInteger) || total < 1 || videos < 0 || reviews < 0 || videos + reviews > total) {
    throw new Error('ভিডিও ও রিভিউয়ের যোগফল মোট পোস্টের বেশি হতে পারবে না।');
  }
  if (times.length < total) throw new Error('প্রতিটি পোস্টের জন্য আলাদা সময় দিন।');
  return true;
}
export function planContentSlots(config) {
  const times = [...new Set(config.scheduleTimesDhaka || [])].sort().slice(0, config.dailyPostsTarget);
  const slots = times.map(time => ({ time, type: 'poster' }));
  const requested = [...Array(Math.min(config.dailyVideoTarget || 0, slots.length)).fill('video'),
    ...Array(Math.min(config.dailyReviewTarget || 0, slots.length)).fill('review_card')];
  for (let i = 0; i < requested.length; i++) {
    const preferred = Math.floor((i + 1) * slots.length / (requested.length + 1));
    const index = slots.findIndex((s, n) => n >= preferred && s.type === 'poster');
    const fallback = slots.findIndex(s => s.type === 'poster');
    if (index < 0 && fallback < 0) break;
    slots[index < 0 ? fallback : index].type = requested[i];
  }
  return slots;
}
export function parseDhakaSchedule(value) {
  const m = String(value || '').match(/^(\d{4}-\d{2}-\d{2})[ T]((?:[01]\d|2[0-3]):[0-5]\d)$/);
  if (!m) return NaN;
  const stamp = Date.parse(m[1] + 'T' + m[2] + ':00+06:00');
  if (!Number.isFinite(stamp)) return NaN;
  const local = new Date(stamp + 6 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  return local === m[1] + ' ' + m[2] ? stamp : NaN;
}
export function platformResults(item, enabled) {
  const previous = item.platformResults || {};
  const ids = { facebook: item.fbPostId, instagram: item.igMediaId, tiktok: item.tiktokPublishId };
  return Object.fromEntries(enabled.map(p => [p, previous[p] || (ids[p]
    ? { state: p === 'tiktok' && item.tiktokPostMode === 'inbox_draft' ? 'submitted' : 'published', id: ids[p] }
    : { state: 'pending' })]));
}
export function completedPlatform(result) {
  return result?.state === 'published' || result?.state === 'submitted';
}
export function publishSummary(results) {
  const all = Object.values(results), done = all.filter(completedPlatform).length;
  return { ok: all.length > 0 && done === all.length, status: done === all.length && done > 0 ? 'published' : done ? 'partial' : 'failed' };
}
