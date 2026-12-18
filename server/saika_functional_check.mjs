import { pathToFileURL, fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const root = process.argv[2] || fileURLToPath(new URL('..', import.meta.url));
const load = (file) => import(pathToFileURL(join(root, 'server', file)).href);
const { conversationReply, metaAdContext, whatsappAdContext, recentAdContext, adProductMatch } = await load('conversation_context.js');
const { sanitizeAiSalesReply, extractLandingAsProduct, resolvePreferredProductUrl } = await load('landing_product_extractor.js');
const { shouldSendAutoVoice, cleanTextForSpeech } = await load('voice_engine.js');
const { normalizeBDAddress } = await load('saika_order_verifier.js');
const { createCommentAutomationEngine } = await load('comment_automation_engine.js');
const products = [
  { id: 'p1', name: 'Saffron Love Forever', slug: 'saffron-love-forever', price: 990, stock: 3 },
  { id: 'p2', name: 'Unavailable Cream', slug: 'unavailable-cream', price: 500, stock: 0 },
];
let passed = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log(`PASS ${name}`); }
  catch (e) { failed++; console.log(`FAIL ${name} — ${String(e.message).split('\n')[0]}`); }
}
await check('Bengali and Romanized salam', () => {
  for (const q of ['সালাম', 'আসসালামু আলাইকুম', 'Assalamu alaikum', 'Salam']) assert.match(conversationReply(q), /সালাম/);
});
await check('Greeting does not pitch a product', () => assert.doesNotMatch(conversationReply('hello', { products }), /Saffron|order/i));
await check('Question after salam reaches normal conversation flow', () => assert.equal(conversationReply('আসসালামু আলাইকুম, দাম কত?'), null));
const ad = metaAdContext({ source: 'ADS', ad_id: '42', ads_context_data: { title: 'Saffron Love Forever' } });
await check('Meta ad title matches catalog product', () => assert.equal(adProductMatch(ad, products).product.id, 'p1'));
await check('Ad follow-up uses catalog price', () => assert.match(conversationReply('দাম কত?', { ad, products }), /990/));
await check('Unavailable product gets a polite reply', () => assert.match(conversationReply('Unavailable Cream আছে?', { products }), /পাওয়া যাচ্ছে না/));
await check('Unknown ad does not invent a product', () => assert.match(conversationReply('price?', { ad: { adId: 'none', title: 'unknown' }, products }), /product name/i));
await check('WhatsApp ad metadata is recognized', () => assert.equal(whatsappAdContext({ message: { extendedTextMessage: { contextInfo: { externalAdReply: { title: 'Saffron Love Forever' } } } } }).title, products[0].name));
await check('Expired ad context is ignored', () => assert.equal(recentAdContext({ at: Date.now() - 25 * 3600000 }), null));
await check('Named price uses catalog rather than model amount', () => assert.match(sanitizeAiSalesReply('৳500', { userText: 'Saffron Love Forever দাম কত?', allProducts: products }), /990/));
await check('Unknown product price is not presented as verified', () => {
  const reply = sanitizeAiSalesReply('Unknown Cream costs ৳999.', { userText: 'Unknown Cream price?', allProducts: products });
  assert.doesNotMatch(reply, /৳999/);
});
await check('Composite Meta post IDs resolve pinned products', () => {
  const match = adProductMatch({ postId: 'page_123' }, products, [{ postId: '123', productIds: ['p1'] }]);
  assert.equal(match.product?.id, 'p1');
});
await check('Landing link prefers live page', () => assert.match(resolvePreferredProductUrl(products[0], [{ slug: 'saffron-love-forever', status: 'live' }], 'example.com'), /\/page\/saffron-love-forever$/));
await check('Landing offer is parsed', () => assert.equal(extractLandingAsProduct({ slug: 'sample', title: 'Sample', price: 700, status: 'live' }).price, 700));
const cfg = { autoVoiceMode: 'smart', enableWebChat: true, enableWhatsApp: true, enableOmnichannel: true, maxChars: 380, style: 'natural' };
await check('Voice off respects setting', () => assert.equal(shouldSendAutoVoice({ cfg: { ...cfg, autoVoiceMode: 'off' }, aiText: 'Hello' }).send, false));
await check('Voice mirror recognizes incoming voice', () => assert.equal(shouldSendAutoVoice({ cfg: { ...cfg, autoVoiceMode: 'mirror' }, customerSentVoice: true, aiText: 'Hello' }).send, true));
await check('Voice mirror skips text input', () => assert.equal(shouldSendAutoVoice({ cfg: { ...cfg, autoVoiceMode: 'mirror' }, aiText: 'Hello' }).send, false));
await check('Disabled voice channel is respected', () => assert.equal(shouldSendAutoVoice({ cfg: { ...cfg, enableWhatsApp: false }, channel: 'whatsapp', aiText: 'Hello there', isFirstMessage: true }).send, false));
await check('Speech cleanup removes links and markup', () => assert.doesNotMatch(cleanTextForSpeech('**দাম** ৳৯৯০ https://example.com'), /\*|https:/));
await check('Address normalization returns a result', () => assert.ok(normalizeBDAddress('মিরপুর, ঢাকা', 'inside')));
const temp = mkdtempSync(join(tmpdir(), 'saika-functional-'));
const engine = createCommentAutomationEngine({
  getPersistentDataDirectory: () => temp,
  getIntegrations: () => ({ omnichannel: { commentAutomation: { enabled: true, autoHidePhoneComments: false, autoHideSpamAbuse: false } } }),
  getSettings: () => ({ storeName: 'Test' }), getCatalog: () => ({ products }), getLandings: () => [],
  resolveStoreBrand: () => ({ name: 'Test', domain: 'example.com' }), resolveOmniGeminiKey: () => '',
  addStaffNotification: () => {},
});
await check('Comment simulator avoids unrelated product when no product is identified', async () => {
  const out = await engine.handleIncomingMetaComment({ channel: 'messenger', postId: 'unknown', commentId: 'sim-1', commentText: 'price?', simulate: true });
  assert.doesNotMatch(`${out.publicReply || ''} ${out.privateDm || ''}`, /Saffron Love Forever/);
});
console.log(`RESULT ${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
