import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { catalogSources, evaluateReply, freshnessIssues, selectionDraft, runQualityCase, recordQualityReply, registerSaikaQualityRoutes } from './saika_quality.js';

const product = { id: 'p1', name: 'Test Cream', price: 990, variations: [{ name: 'Small', price: 500 }] };
test('catalog snapshots and price checks', () => {
  const sources = catalogSources([product]);
  assert.equal(sources[0].price, 990);
  assert.ok(evaluateReply('Test Cream price?', '৳500', sources).includes('price_mismatch'));
  assert.deepEqual(evaluateReply('Test Cream price?', '৳990', sources), []);
  assert.ok(evaluateReply('hello', 'Order now ৳990').includes('greeting_sales_pitch'));
});
test('freshness and variant drafts', () => {
  assert.equal(freshnessIssues([{ id: 'x', name: 'X', price: 0 }]).length, 1);
  assert.equal(selectionDraft(product, 'Missing', 1), '');
  assert.match(selectionDraft(product, 'Small', 2), /500/);
});
test('rule and candidate checks', () => {
  assert.equal(runQualityCase({ question: 'hello', expected: 'Hello' }, [product]).pass, true);
  assert.equal(runQualityCase({ question: 'Unknown price?', candidate: '৳999', expected: 'verify' }, [product]).pass, true);
});
test('store reports and approvals remain separate', () => {
  const dir = mkdtempSync(join(tmpdir(), 'saika-quality-test-'));
  recordQualityReply(dir, 'secrate.shop', { question: 'hello', reply: 'Hello' });
  const routes = new Map(), app = {
    get: (p, ...handlers) => routes.set('GET ' + p, handlers.at(-1)),
    post: (p, ...handlers) => routes.set('POST ' + p, handlers.at(-1))
  };
  let training = { faqEntries: [] };
  registerSaikaQualityRoutes(app, { adminAuth() {}, requireSaikaPermission() {}, requireRole: () => () => {},
    getPersistentDataDirectory: () => dir, resolveStoreBrand: req => ({ domain: req.domain }),
    getCatalog: () => ({ products: [product] }), getSaikaStorefrontTraining: () => training,
    saveSaikaStorefrontTraining: patch => { training = patch; }, loadWebChats: () => [] });
  const call = (route, domain, body = {}) => {
    let out; const res = { json: x => { out = x; }, status: () => res };
    routes.get(route)({ domain, body }, res); return out;
  };
  assert.equal(call('GET /api/admin/saika/quality', 'secrate.shop').events.length, 1);
  assert.equal(call('GET /api/admin/saika/quality', 'metrroma.com').events.length, 0);
  assert.equal(call('POST /api/admin/saika/quality/review', 'secrate.shop', { action: 'approve', question: 'Q', answer: 'A' }).ok, true);
  assert.equal(training.faqEntries[0].answer, 'A');
  assert.equal(call('POST /api/admin/saika/quality/run', 'secrate.shop').results.every(r => r.pass), true);
});
