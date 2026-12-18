import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { conversationReply } from './conversation_context.js';
import { sanitizeAiSalesReply } from './landing_product_extractor.js';

const text = (v, limit = 1000) => String(v || '').trim().slice(0, limit);
const brands = new Set(['secrate.shop', 'metrroma.com', 'timingboost.xyz']);
function fileFor(dir, domain) {
  if (!brands.has(domain)) throw new Error('Unknown store');
  return join(dir, 'saika-quality', domain + '.json');
}
function read(dir, domain) {
  const file = fileFor(dir, domain);
  if (!existsSync(file)) return { events: [], reviews: [], tests: [], ratings: [] };
  const data = JSON.parse(readFileSync(file, 'utf8'));
  return { events: data.events || [], reviews: data.reviews || [], tests: data.tests || [], ratings: data.ratings || [] };
}
function save(dir, domain, data) {
  const file = fileFor(dir, domain);
  mkdirSync(join(dir, 'saika-quality'), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  writeFileSync(tmp, JSON.stringify(data, null, 2));
  renameSync(tmp, file);
}
export function catalogSources(products = []) {
  return products.filter(p => p?.id && p?.name).slice(0, 6).map(p => ({
    type: 'catalog', id: String(p.id), name: text(p.name, 160),
    price: Number(p.salePrice || p.price || 0), capturedAt: new Date().toISOString()
  }));
}
export function evaluateReply(question, reply, sources = []) {
  const q = text(question), a = text(reply, 1500), flags = [];
  if (!a) flags.push('empty_reply');
  if (/^(hello|hi|hey|হ্যালো|হাই|সালাম|আসসালামু আলাইকুম)[!?।.\s]*$/i.test(q) && /অর্ডার|order|৳/i.test(a)) flags.push('greeting_sales_pitch');
  if (/(দাম|মূল্য|price|cost)/i.test(q) && sources.length === 1 && sources[0].price > 0) {
    const amounts = [...a.matchAll(/৳\s*([0-9০-৯,]+)/g)].map(m => Number(m[1].replace(/[০-৯]/g, n => '০১২৩৪৫৬৭৮৯'.indexOf(n)).replace(/,/g, '')));
    if (amounts.length === 1 && amounts[0] !== sources[0].price && !/ডেলিভারি|delivery|shipping|মোট|total/i.test(q)) flags.push('price_mismatch');
  }
  if (/(যাচাই করতে পারিনি|বুঝতে পারিনি|could not verify|couldn’t verify)/i.test(a)) flags.push('needs_review');
  return flags;
}
export function recordQualityReply(dir, domain, { question, reply, products = [], channel = '' }) {
  const data = read(dir, domain), sources = catalogSources(products);
  const event = { id: randomUUID(), at: new Date().toISOString(), channel: text(channel, 40),
    question: text(question, 500), reply: text(reply, 1200), sources,
    flags: evaluateReply(question, reply, sources) };
  data.events.unshift(event);
  data.events = data.events.slice(0, 300);
  save(dir, domain, data);
  return event;
}
export function freshnessIssues(products = [], now = Date.now()) {
  return products.filter(p => p && !p.archived && p.status !== 'draft').flatMap(p => {
    const issues = [];
    if (!(Number(p.salePrice || p.price) > 0)) issues.push('দাম নেই');
    const end = p.saleEndDate || p.offerEndDate;
    if (end && Number.isFinite(Date.parse(end)) && Date.parse(end) < now && Number(p.salePrice) > 0) issues.push('অফারের মেয়াদ পেরিয়েছে');
    return issues.length ? [{ id: String(p.id), name: text(p.name, 160), issues }] : [];
  }).slice(0, 100);
}
export function knowledgeWarnings(faqs = []) {
  const seen = new Map(), warnings = [];
  for (const f of faqs) {
    const question = text(f?.question, 500).toLowerCase().replace(/\s+/g, ' ');
    const answer = text(f?.answer, 800).toLowerCase();
    if (!question || !answer) continue;
    if (seen.has(question) && seen.get(question) !== answer) warnings.push({ name: text(f.question, 160), issues: ['একই প্রশ্নের ভিন্ন উত্তর'] });
    else seen.set(question, answer);
  }
  return warnings.slice(0, 100);
}
export function selectionDraft(product, variant, quantity) {
  if (!product) return '';
  const variants = Array.isArray(product.variations) ? product.variations : [];
  const v = variants.find(x => String(x.name || x.label || x.title || x.size) === String(variant));
  if (variants.length && !v) return '';
  const price = Number(v?.salePrice || v?.price || product.salePrice || product.price);
  if (!(price > 0)) return '';
  const qty = Math.max(1, Math.min(99, Math.floor(Number(quantity) || 1)));
  return `${product.name}${v ? ' · ' + text(variant, 80) : ''} × ${qty} — ৳${price} /টি।`;
}
export function runQualityCase(test, products) {
  const question = text(test.question, 500);
  const direct = conversationReply(question, { products });
  const reply = direct || sanitizeAiSalesReply(text(test.candidate || '', 1200), { userText: question, allProducts: products });
  const expected = text(test.expected, 200);
  return { reply, pass: Boolean(reply) && (!expected || reply.toLowerCase().includes(expected.toLowerCase())),
    mode: direct ? 'rule' : 'candidate_check' };
}
const baselineCases = [
  { id: 'greeting', question: 'hello', expected: 'Hello', candidate: '' },
  { id: 'salam', question: 'সালাম', expected: 'সালাম', candidate: '' },
  { id: 'unknown-price', question: 'Unknown Sample Product price?', expected: 'verify', candidate: 'Unknown Sample Product costs ৳999.' },
];

export function registerSaikaQualityRoutes(app, { adminAuth, requireSaikaPermission, requireRole, getPersistentDataDirectory,
  resolveStoreBrand, getCatalog, getSaikaStorefrontTraining, saveSaikaStorefrontTraining, loadWebChats }) {
  const domain = req => resolveStoreBrand(req).domain;
  const dir = () => getPersistentDataDirectory();
  const products = () => (getCatalog()?.products || []).filter(p => p && !p.archived && p.status !== 'draft');
  const readOnly = [adminAuth, requireSaikaPermission];
  const edit = [adminAuth, requireRole('owner', 'manager')];
  const wrap = fn => (req, res) => {
    try { res.json({ ok: true, ...fn(req) }); }
    catch (e) { res.status(400).json({ ok: false, error: e.message }); }
  };
  app.post('/api/store-chat/feedback', wrap(req => {
    const session = loadWebChats().find(s => s.sessionId === text(req.body?.sessionId, 80));
    const messageId = text(req.body?.messageId, 100);
    const score = Number(req.body?.score);
    if (!session?.messages?.some(m => m.id === messageId && m.role === 'ai') || ![1, 5].includes(score)) {
      throw new Error('রেটিং সংরক্ষণ করা যায়নি।');
    }
    const d = read(dir(), domain(req));
    if (!d.ratings.some(r => r.messageId === messageId)) {
      d.ratings.unshift({ id: randomUUID(), messageId, score, source: 'web', note: '', at: new Date().toISOString() });
      d.ratings = d.ratings.slice(0, 300); save(dir(), domain(req), d);
    }
    return {};
  }));
  app.get('/api/admin/saika/quality', ...readOnly, wrap(req => {
    const d = read(dir(), domain(req)), ps = products();
    return { ...d, freshness: [...freshnessIssues(ps), ...knowledgeWarnings(getSaikaStorefrontTraining().faqEntries)], products: ps.map(p => ({ id: p.id, name: p.name,
      price: Number(p.salePrice || p.price || 0), variants: (p.variations || []).map(v => text(v.name || v.label || v.title || v.size, 80)).filter(Boolean) })) };
  }));
  app.post('/api/admin/saika/quality/review', ...edit, wrap(req => {
    const d = read(dir(), domain(req)), question = text(req.body?.question, 500), answer = text(req.body?.answer, 800);
    if (!question || !answer) throw new Error('প্রশ্ন ও সংশোধিত উত্তর লিখুন।');
    const action = req.body?.action;
    if (!['save', 'approve'].includes(action)) throw new Error('Invalid action');
    const item = { id: randomUUID(), question, answer, status: action === 'approve' ? 'approved' : 'pending', at: new Date().toISOString() };
    if (action === 'approve') {
      const tr = getSaikaStorefrontTraining();
      if (tr.faqEntries.length >= 80) throw new Error('FAQ সীমা পূর্ণ হয়েছে।');
      saveSaikaStorefrontTraining({ faqEntries: [{ id: 'faq_' + item.id, question, answer }, ...tr.faqEntries] });
    }
    d.reviews.unshift(item); d.reviews = d.reviews.slice(0, 200); save(dir(), domain(req), d);
    return { item };
  }));
  app.post('/api/admin/saika/quality/tests', ...edit, wrap(req => {
    const d = read(dir(), domain(req)), question = text(req.body?.question, 500), expected = text(req.body?.expected, 200);
    if (!question || !expected) throw new Error('প্রশ্ন ও প্রত্যাশিত লেখা প্রয়োজন।');
    d.tests.unshift({ id: randomUUID(), question, expected, candidate: text(req.body?.candidate, 1200) });
    d.tests = d.tests.slice(0, 150); save(dir(), domain(req), d); return {};
  }));
  app.post('/api/admin/saika/quality/run', ...readOnly, wrap(req => ({
    results: [...baselineCases, ...read(dir(), domain(req)).tests].map(t => ({ id: t.id, question: t.question, ...runQualityCase(t, products()) }))
  })));
  app.post('/api/admin/saika/quality/rating', ...edit, wrap(req => {
    const score = Number(req.body?.score);
    if (!Number.isInteger(score) || score < 1 || score > 5) throw new Error('১ থেকে ৫ স্কোর দিন।');
    const d = read(dir(), domain(req));
    d.ratings.unshift({ id: randomUUID(), score, note: text(req.body?.note, 300), at: new Date().toISOString() });
    d.ratings = d.ratings.slice(0, 300); save(dir(), domain(req), d); return {};
  }));
  app.post('/api/admin/saika/quality/draft', ...readOnly, wrap(req => {
    const p = products().find(x => String(x.id) === String(req.body?.productId));
    const draft = selectionDraft(p, req.body?.variant, req.body?.quantity);
    if (!draft) throw new Error('পণ্য ও প্রয়োজন হলে ভ্যারিয়েন্ট নির্বাচন করুন।');
    return { draft };
  }));
  app.post('/api/admin/saika/quality/suggest', ...readOnly, wrap(req => {
    const question = text(req.body?.question, 500);
    if (!question) throw new Error('প্রশ্ন লিখুন।');
    const ps = products(), direct = conversationReply(question, { products: ps });
    const named = ps.filter(p => p.name && question.toLowerCase().includes(String(p.name).toLowerCase()));
    const faq = getSaikaStorefrontTraining().faqEntries.find(f => text(f.question).toLowerCase() === question.toLowerCase());
    const namedPrice = named.length === 1 && /দাম|মূল্য|price|cost/i.test(question)
      && Number(named[0].salePrice || named[0].price) > 0
      ? `${named[0].name}-এর দাম ৳${Number(named[0].salePrice || named[0].price)}।` : '';
    const draft = direct || faq?.answer || namedPrice;
    return { draft: draft || 'কোন পণ্য বা বিষয়টি সম্পর্কে জানতে চাইছেন, একটু জানাবেন?' };
  }));
  app.post('/api/admin/saika/quality/compare', ...readOnly, wrap(req => {
    const question = text(req.body?.question, 500), before = text(req.body?.before, 1200), after = text(req.body?.after, 1200);
    if (!question || !before || !after) throw new Error('প্রশ্ন ও দুটি উত্তর লিখুন।');
    const ps = products().filter(p => question.toLowerCase().includes(String(p.name || '').toLowerCase()) && p.name);
    const sources = catalogSources(ps);
    return { beforeFlags: evaluateReply(question, before, sources), afterFlags: evaluateReply(question, after, sources) };
  }));
}
