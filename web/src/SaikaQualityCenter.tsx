import React, { useEffect, useState } from 'react';

const tabs = ['পর্যালোচনা', 'সংশোধন', 'পরীক্ষা', 'তুলনা', 'রেটিং', 'পণ্য নির্বাচন'];
const flagNames: Record<string, string> = {
  empty_reply: 'খালি উত্তর', greeting_sales_pitch: 'শুভেচ্ছায় বিক্রির চাপ',
  price_mismatch: 'দামের অমিল', needs_review: 'পর্যালোচনা প্রয়োজন',
};
export async function qualityRequest(path: string, body?: unknown) {
  const res = await fetch('/api/admin/saika/quality' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': localStorage.getItem('dot_admin') || '' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) throw new Error(data.error || 'অনুরোধ ব্যর্থ হয়েছে।');
  return data;
}
const field = { width: '100%', padding: 9, borderRadius: 8, border: '1px solid #475569', background: '#111827', color: '#e2e8f0', boxSizing: 'border-box' as const };
const button = { padding: '8px 13px', borderRadius: 8, border: '1px solid #64748b', background: '#243247', color: '#e2e8f0', cursor: 'pointer' };
const labels = (flags: string[] = []) => flags.map(f => flagNames[f] || f).join(' · ') || 'কোনো নিয়মভিত্তিক সতর্কতা নেই';

export function SaikaQualityCenter() {
  const [tab, setTab] = useState(0), [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [q, setQ] = useState(''), [answer, setAnswer] = useState(''), [expected, setExpected] = useState('');
  const [before, setBefore] = useState(''), [after, setAfter] = useState(''), [result, setResult] = useState<any>(null);
  const [score, setScore] = useState(5), [note, setNote] = useState('');
  const [productId, setProduct] = useState(''), [variant, setVariant] = useState(''), [qty, setQty] = useState(1);
  const reload = async () => setData(await qualityRequest(''));
  useEffect(() => { reload().catch(e => setNotice(e.message)); }, []);
  const action = async (fn: () => Promise<void>) => {
    setBusy(true); setNotice('');
    try { await fn(); } catch (e: any) { setNotice(e.message || 'ব্যর্থ হয়েছে।'); } finally { setBusy(false); }
  };
  const product = data?.products?.find((p: any) => String(p.id) === productId);
  return <section className="fin-form-card" style={{ margin: 0, color: '#e2e8f0' }}>
    <h2 style={{ margin: '0 0 6px' }}>Saika Quality Center</h2>
    <p style={{ color: '#94a3b8', marginTop: 0 }}>এই স্টোরের উত্তর, তথ্য ও পরীক্ষার ফল এখানে দেখুন।</p>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
      {tabs.map((t, i) => <button key={t} type="button" style={{ ...button, background: tab === i ? '#4338ca' : button.background }} onClick={() => { setTab(i); setResult(null); }}>{t}</button>)}
    </div>
    {notice && <p role="status" style={{ color: '#fbbf24' }}>{notice}</p>}
    {!data && <p>তথ্য লোড হচ্ছে।</p>}
    {data && <div style={{ display: 'grid', gap: 9 }}>
      {tab === 0 && <>
        <div>{data.events.length} উত্তর · {data.events.filter((e: any) => e.flags?.length).length} সতর্কতা · {data.ratings.length} রেটিং
          {data.ratings.length > 0 && ' · গড় ' + (data.ratings.reduce((s: number, r: any) => s + r.score, 0) / data.ratings.length).toFixed(1) + '/5'}</div>
        <button type="button" style={button} disabled={busy} onClick={() => action(async () => { await reload(); setNotice('রিপোর্ট আপডেট হয়েছে।'); })}>রিফ্রেশ</button>
        {data.freshness.length > 0 && <details><summary>পণ্য ও FAQ পর্যালোচনা প্রয়োজন · {data.freshness.length}</summary>
          {data.freshness.map((p: any) => <div key={p.id || p.name}>{p.name} · {p.issues.join(', ')}</div>)}</details>}
        {!data.events.length && <p>নতুন AI উত্তর সংরক্ষিত হলে এখানে দেখা যাবে।</p>}
        {data.events.slice(0, 40).map((e: any) => <details key={e.id} style={{ border: '1px solid #334155', padding: 9, borderRadius: 8 }}>
          <summary>{new Date(e.at).toLocaleString()} · {labels(e.flags)}</summary>
          <p>প্রশ্ন · {e.question || '—'}</p><p>উত্তর · {e.reply}</p>
          <p>মিলে যাওয়া ক্যাটালগ তথ্য · {e.sources.map((s: any) => s.name + ' ৳' + s.price).join(', ') || 'নেই'}</p>
          <button type="button" style={button} onClick={() => { setQ(e.question); setAnswer(e.reply); setTab(1); }}>সংশোধন লিখুন</button>
        </details>)}
      </>}
      {tab === 1 && <>
        <label>প্রশ্ন<input style={field} value={q} onChange={e => setQ(e.target.value)} /></label>
        <label>সংশোধিত উত্তর<textarea style={field} rows={4} value={answer} onChange={e => setAnswer(e.target.value)} /></label>
        <div style={{ display: 'flex', gap: 8 }}>{(['save', 'approve'] as const).map(a => <button type="button" key={a} style={button} disabled={busy} onClick={() => action(async () => {
          await qualityRequest('/review', { action: a, question: q, answer }); await reload(); setNotice(a === 'approve' ? 'FAQ অনুমোদিত হয়েছে।' : 'খসড়া সংরক্ষিত হয়েছে।');
        })}>{a === 'approve' ? 'FAQ অনুমোদন করুন' : 'খসড়া রাখুন'}</button>)}</div>
        {data.reviews.slice(0, 15).map((r: any) => <div key={r.id}>{r.status} · {r.question} <button type="button" style={button} onClick={() => { setQ(r.question); setAnswer(r.answer); }}>খুলুন</button></div>)}
      </>}
      {tab === 2 && <>
        <label>পরীক্ষার প্রশ্ন<input style={field} value={q} onChange={e => setQ(e.target.value)} /></label>
        <label>প্রত্যাশিত শব্দ<input style={field} value={expected} onChange={e => setExpected(e.target.value)} /></label>
        <label>পরীক্ষার জন্য নমুনা উত্তর<textarea style={field} value={answer} onChange={e => setAnswer(e.target.value)} /></label>
        <button type="button" style={button} disabled={busy} onClick={() => action(async () => { await qualityRequest('/tests', { question: q, expected, candidate: answer }); await reload(); setNotice('টেস্ট যোগ হয়েছে।'); })}>টেস্ট যোগ করুন</button>
        <button type="button" style={button} disabled={busy} onClick={() => action(async () => setResult((await qualityRequest('/run', {})).results))}>নিয়মভিত্তিক টেস্ট চালান</button>
        <p>এই পরীক্ষা স্থানীয় নিয়ম ও নমুনা উত্তর যাচাই করে। লাইভ মডেল কল করে না।</p>
        {data.tests.map((t: any) => <div key={t.id}>{t.question} · {t.expected}</div>)}
        {Array.isArray(result) && result.map((r: any) => <div key={r.id}>{r.pass ? 'পাস' : 'ফেল'} · {r.question} · {r.reply || 'উত্তর নেই'}</div>)}
      </>}
      {tab === 3 && <>
        <label>প্রশ্ন<input style={field} value={q} onChange={e => setQ(e.target.value)} /></label>
        <label>আগের উত্তর<textarea style={field} value={before} onChange={e => setBefore(e.target.value)} /></label>
        <label>নতুন উত্তর<textarea style={field} value={after} onChange={e => setAfter(e.target.value)} /></label>
        <button type="button" style={button} disabled={busy} onClick={() => action(async () => setResult(await qualityRequest('/compare', { question: q, before, after })))}>তুলনা করুন</button>
        {result && <><div>আগেরটি · {labels(result.beforeFlags)}</div><div>নতুনটি · {labels(result.afterFlags)}</div></>}
      </>}
      {tab === 4 && <>
        <label>কাস্টমারের দেওয়া স্কোর<select style={field} value={score} onChange={e => setScore(Number(e.target.value))}>{[1,2,3,4,5].map(n => <option key={n}>{n}</option>)}</select></label>
        <label>মতামত<input style={field} value={note} onChange={e => setNote(e.target.value)} /></label>
        <button type="button" style={button} disabled={busy} onClick={() => action(async () => { await qualityRequest('/rating', { score, note }); await reload(); setNotice('রেটিং সংরক্ষিত হয়েছে।'); })}>রেটিং লিখুন</button>
        {data.ratings.slice(0, 25).map((r: any) => <div key={r.id}>{r.score}/5 · {r.note} · {new Date(r.at).toLocaleDateString()}</div>)}
      </>}
      {tab === 5 && <>
        <label>পণ্য<select style={field} value={productId} onChange={e => { setProduct(e.target.value); setVariant(''); }}>
          <option value="">পণ্য বেছে নিন</option>{data.products.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {product?.variants?.length > 0 && <label>ভ্যারিয়েন্ট<select style={field} value={variant} onChange={e => setVariant(e.target.value)}><option value="">বেছে নিন</option>{product.variants.map((v: string) => <option key={v}>{v}</option>)}</select></label>}
        <label>পরিমাণ<input type="number" min={1} max={99} style={field} value={qty} onChange={e => setQty(Number(e.target.value))} /></label>
        <button type="button" style={button} disabled={busy} onClick={() => action(async () => setResult((await qualityRequest('/draft', { productId, variant, quantity: qty })).draft))}>খসড়া তৈরি করুন</button>
        {typeof result === 'string' && <p>{result}</p>}
      </>}
    </div>}
  </section>;
}
