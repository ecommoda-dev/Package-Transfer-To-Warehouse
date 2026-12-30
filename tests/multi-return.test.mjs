// اختبار «أكتر من مرتجع في طرد واحد» (v1.19.0 · واقعة #72011) — Worker الحقيقي على شوبيفاي وهمية + SQLite.
// التشغيل:  node --no-warnings tests/multi-return.test.mjs
// ⚠️ اختبار منطق — مش اتصال حقيقي. بيانات #72011 منقولة من شكل الرد الحقيقي (30-12-2026).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-')), 'worker.mjs');
fs.copyFileSync(path.join(here, '..', 'index.js'), tmp);
const worker = (await import(pathToFileURL(tmp).href)).default;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`);

function makeDb() {
  const d = new DatabaseSync(':memory:');
  d.exec(fs.readFileSync(path.join(here, '..', 'schema', 'warehouse_return_items.console.sql'), 'utf8'));
  d.exec(`CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, timestamp TEXT, tool TEXT, type TEXT, employee TEXT, order_id TEXT,
    order_name TEXT, sku TEXT, product_title TEXT, delta INTEGER, value_before TEXT, value_after TEXT, notes TEXT, extra TEXT)`);
  d.exec(`CREATE TABLE log_value_alerts (source_tool TEXT, tool TEXT, type TEXT, first_seen TEXT, last_seen TEXT, hits INTEGER, worker_version TEXT,
    sample_order_name TEXT, sample_employee TEXT, sample_notes TEXT, status TEXT DEFAULT 'open', PRIMARY KEY (source_tool, tool, type))`);
  // `bind` بيرجّع statement **جديد** زي D1 الحقيقي — من غيره `batch` بيكتب آخر bind بس.
  const wrap = sql => { const st = d.prepare(sql);
    const make = args => ({ bind: (...a) => make(a),
      all: async () => ({ results: st.all(...args) }), first: async () => st.get(...args) ?? null,
      run: async () => { const r = st.run(...args); return { meta: { changes: r.changes } }; } });
    return make([]); };
  return { raw: d, prepare: wrap, batch: async stmts => Promise.all(stmts.map(s => s.run())) };
}

const gid = (t, n) => `gid://shopify/${t}/${n}`;
// ١٠ خانات = الـ Worker بيقراه ID مش اسم أوردر.
const ID = n => `90000${n}`;
const mf = v => (v == null ? null : { value: v });
const li = (id, sku, v) => ({ id: gid('LineItem', id), sku, name: sku, quantity: 1, currentQuantity: 0, unfulfilledQuantity: 0,
  image: null, variant: { id: gid('ProductVariant', v), barcode: String(v).slice(-8), image: null } });
const B = li(1, 'FL-ALE-10 / Black / 45', 55968308232514);
const W = li(2, 'FL-ALE-10 / White / 45', 55968307904834);
const N = li(3, 'OLD / Red / 40', 55968300000001);
const ret = (id, name, createdAt, lines, status = 'CLOSED') => ({ id: gid('Return', id), name, status, createdAt,
  returnLineItems: { nodes: lines.map(l => ({ quantity: 1, fulfillmentLineItem: { lineItem: l } })) } });
const refund = (createdAt, lines) => ({ createdAt, refundLineItems: { pageInfo: { hasNextPage: false },
  nodes: lines.map(l => ({ quantity: 1, restockType: 'RETURN', lineItem: l })) } });

const R1 = ret(39004275010, '#72011-R1', '2026-12-28T08:21:06Z', [B, W]);
const R2 = ret(39004307778, '#72011-R2', '2026-12-28T08:23:48Z', [W]);
const RF = [refund('2026-12-28T08:21:09Z', [B, W]), refund('2026-12-28T08:23:51Z', [W])];

function orderNode(n, returns = [R1, R2], refunds = RF) {
  return { id: gid('Order', ID(n)), legacyResourceId: ID(n), name: `#${n}`, cancelledAt: null, displayFulfillmentStatus: 'FULFILLED',
    shippingAddress: null, zone: mf('Cairo+Giza'), courier: mf('Abo Yassin'), s1: mf('Delivered'), s2: mf('Returned'),
    p1: mf('2026-12-26T10:43:22Z'), p2: null, pb1: mf('Ali'), pb2: null, w1: mf('Client'), w2: mf('Office'),
    tags: ['in_OFFICE_S2'], lineItems: { pageInfo: { hasNextPage: false }, nodes: [B, W, N] },
    refunds, returns: { pageInfo: { hasNextPage: false }, nodes: returns } };
}
const ORDERS = {};
const put = (n, ...a) => (ORDERS[ID(n)] = orderNode(n, ...a));

globalThis.fetch = async (url, init) => {
  if (String(url).includes('/oauth/access_token')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
  const body = JSON.parse(init.body), q = body.query;
  let out = { data: {} };
  if (q.includes('OrderWithItems')) out = { data: { order: ORDERS[body.variables.id.split('/').pop()] || null } };
  else if (q.includes('WarehouseQueue')) out = { data: { orders: { nodes: body.variables.q.includes('courier') ? Object.values(ORDERS) : [], pageInfo: { hasNextPage: false, endCursor: null } } } };
  else if (q.includes('OfficePiecesDetail')) out = { data: { nodes: body.variables.ids.map(i => ORDERS[i.split('/').pop()] || null) } };
  else if (q.includes('SetWhereabouts')) { const m = body.variables.mf[0];
    out = { data: { metafieldsSet: { metafields: [{ key: m.key, value: m.value, namespace: 'custom' }], userErrors: [] } } }; }
  else if (q.includes('RemoveOfficeTag')) out = { data: { tagsRemove: { node: { id: body.variables.id }, userErrors: [] } } };
  return new Response(JSON.stringify(out), { status: 200 });
};

let db, env;
const reset = () => { db = makeDb(); env = { SHOP_DOMAIN: 'x.myshopify.com', CLIENT_ID: 'a', CLIENT_SECRET: 'b', WORKER_SECRET: 's3', DB: db };
  for (const k of Object.keys(ORDERS)) delete ORDERS[k]; };
const call = async (action, payload) => {
  const r = await worker.fetch(new Request('https://w.test/?action=' + action, { method: payload ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer s3', Origin: 'https://ecommoda-dev.github.io', 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined }), env);
  return { status: r.status, body: await r.json() };
};
const items = async n => { const b = (await call('order_items', { code: ID(n), employee: 'T' })).body; if (!b.items) console.log('  رد order_items:', JSON.stringify(b).slice(0, 400)); return b; };
const flat = body => body.items.map(i => `${i.sku}×${i.qty}`);
const receiptRow = (n, ts, extra) => db.raw.prepare(`INSERT INTO logs (timestamp, tool, type, order_id, order_name, extra)
  VALUES (?, 'metafields_change', 'update', ?, ?, ?)`).run(ts, ID(n), `#${n}`,
  JSON.stringify({ sourceTool: 'package_transfer_to_warehouse', result: 'success', machine: 'S2', ...extra }));
const unitKeys = body => body.items.flatMap(i => Array.from({ length: i.qty }, (_, u) => ({ key: `${i.lineItemId}#${u + 1}`, mode: 'scan' })));
const ledger = () => db.raw.prepare('SELECT cycle_key, sku, unit_index, status FROM warehouse_return_items ORDER BY id').all()
  .map(r => `${r.cycle_key.split('/').pop()}|${r.sku.split(' / ')[1]}|${r.unit_index}|${r.status}`);

console.log('① #72011 — مرتجعين قبل ما الطرد يرجع');
reset(); put(72011);
let b = await items(72011);
eq(flat(b), ['FL-ALE-10 / Black / 45×1', 'FL-ALE-10 / White / 45×2'], 'التلات قطع ظاهرين');
ok(b.warnings.some(w => /2 مرتجعات/.test(w) && w.includes('#72011-R1') && w.includes('#72011-R2')), 'تنبيه بإن القطع من مرتجعين');
let keys = unitKeys(b);
let r = await call('receive_order', { code: ID(72011), employee: 'T', scanned: keys.slice(0, 2) });
eq([r.status, r.body.code], [409, 'uncovered'], 'قطعتين من تلاتة = مفيش تسجيل');
r = await call('receive_order', { code: ID(72011), employee: 'T', scanned: keys });
eq([r.status, r.body.result], [200, 'success'], 'التلاتة = success (مش warning بسبب تنبيه العرض)');
eq(ledger(), ['39004275010|Black|1|received', '39004275010|White|1|received', '39004307778|White|1|received'], 'سطر دفتر لكل قطعة بمرتجعها');
let x = JSON.parse(db.raw.prepare(`SELECT extra FROM logs WHERE type='update' ORDER BY id DESC LIMIT 1`).get().extra);
eq([x.units, x.cycleKeys?.length], [3, 2], 'السجل: ٣ قطع من دورتين');

console.log('② ناقصة من مرتجع أقدم بتتسجّل ناقصة');
reset(); put(72012);
b = await items(72012); keys = unitKeys(b);
r = await call('receive_order', { code: ID(72012), employee: 'T', scanned: keys.slice(1), missing: [keys[0].key], missingAck: true });
eq(r.body.result, 'warning', 'ناقص بإقرار = warning');
eq(ledger()[0], '39004275010|Black|1|missing', 'Black اتسجّلت ناقصة على R1');

console.log('③ دورة قديمة اتستلمت (صف السجل) مابترجعش تاني');
reset(); put(72013);
receiptRow(72013, '2026-12-28T08:22:00.000Z', { mode: 'returned' });           // بعد R1 وقبل R2
eq(flat(await items(72013)), ['FL-ALE-10 / White / 45×1'], 'R2 بس');
reset(); put(72014);
receiptRow(72014, '2026-12-28T08:22:00.000Z', { itemByItem: true });           // receive_order (من غير mode)
eq(flat(await items(72014)), ['FL-ALE-10 / White / 45×1'], 'receive_order محسوب استلام');

console.log('④ صفوف مش استلام رجوع مابتقفلش المرتجع');
for (const [label, extra] of [['edited (طرد خارج)', { mode: 'edited' }], ['edited_bosta', { mode: 'edited_bosta' }],
  ['قطعة سايبة', { looseItem: true }], ['كتابة فشلت', { result: 'error', mode: 'returned' }], ['S1', { machine: 'S1' }]]) {
  reset(); put(72015);
  receiptRow(72015, '2026-12-29T10:00:00.000Z', extra);
  eq(flat(await items(72015)).length, 2, label);
}

console.log('⑤ الدفتر لوحده بيقفل المرتجع (لو صف السجل ضاع)');
reset(); put(72016);
db.raw.prepare(`INSERT INTO warehouse_return_items (source, cycle_key, order_id, order_name, machine, line_item_id, sku, barcode, title, unit_index, status, created_at)
  VALUES ('order_return', ?, ?, '#72016', 'S2', 'L', 's', 'b', 't', 1, 'received', '2026-12-28T09:00:00Z')`).run(R1.id, ID(72016));
eq(flat(await items(72016)), ['FL-ALE-10 / White / 45×1'], 'R1 مستبعَد');

console.log('⑥ مفيش مرتجع مفتوح ← الأحدث · الملغي مابيتحسبش');
reset(); put(72017);
receiptRow(72017, '2026-12-29T10:00:00.000Z', { mode: 'returned' });
eq(flat(await items(72017)), ['FL-ALE-10 / White / 45×1'], 'إعادة استلام = الأحدث');
reset(); put(72018, [ret(9, '#x-R1', '2026-12-28T08:00:00Z', [N], 'CANCELED'), R1, R2]);
eq(flat(await items(72018)), ['FL-ALE-10 / Black / 45×1', 'FL-ALE-10 / White / 45×2'], 'CANCELED مستبعَد');

console.log('⑦ «قطع في المكتب» (الجرد)');
reset(); put(72019);
let p = (await call('get_office_pieces&refresh=1')).body;
let by = Object.fromEntries(Object.values(p.byVariant).map(v => [v.sku, v.delta]));
eq([by[B.sku], by[W.sku]], [-1, -2], 'المرتجعين محسوبين');
receiptRow(72019, '2026-12-28T08:22:00.000Z', { mode: 'returned' });
p = (await call('get_office_pieces&refresh=1')).body;
by = Object.fromEntries(Object.values(p.byVariant).map(v => [v.sku, v.delta]));
eq([by[B.sku] ?? 0, by[W.sku]], [0, -1], 'المستلَم قبل كده مابيتعدّش');

console.log(`\n${fail ? '❌' : '✅'} ${pass} عدّى · ${fail} فشل`);
process.exit(fail ? 1 : 0);
