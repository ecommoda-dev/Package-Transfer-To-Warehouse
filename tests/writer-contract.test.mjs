// اختبار «عقد الكاتب» (v1.16.0 · ecommoda-order-lifecycle Rule 9 / G-23) — صف `metafields_change/update`
// لازم يشيل `metafieldKey` + `newValue` + `workerTimestamp` في مساري الكتابة (`scan` و`receive_order`)،
// وصف القطعة السايبة (`receive_item`) **مستثنى عن قصد** (مابيكتبش metafield).
// التشغيل:  node --no-warnings tests/writer-contract.test.mjs
// ⚠️ شوبيفاي وهمية + D1 على SQLite — اختبار منطق، مش اتصال حقيقي.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wc-')), 'worker.mjs');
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
  const wrap = sql => { const st = d.prepare(sql); let args = [];
    const o = { bind: (...a) => { args = a; return o; },
      all: async () => ({ results: st.all(...args) }), first: async () => st.get(...args) ?? null,
      run: async () => { const r = st.run(...args); return { meta: { changes: r.changes } }; } };
    return o; };
  return { raw: d, prepare: wrap, batch: async stmts => Promise.all(stmts.map(s => s.run())) };
}

const mf = v => (v == null ? null : { value: v });
const gid = n => `gid://shopify/Order/${n}`;
function orderNode(n, o) {
  return { id: gid(n), legacyResourceId: String(n), name: `#${n}`, cancelledAt: null, displayFulfillmentStatus: 'FULFILLED',
    currentSubtotalLineItemsQuantity: 1, currentTotalPriceSet: { shopMoney: { amount: '100' } }, shippingAddress: null,
    zone: mf('Cairo+Giza'), courier: mf('Aramex'), s1: mf(o.s1), s2: mf(o.s2), p1: mf('2026-12-01T10:00:00Z'), p2: mf(null),
    pb1: mf('Ali'), pb2: null, w1: mf(o.w1), w2: mf(o.w2), tags: [], lineItems: { nodes: [], pageInfo: { hasNextPage: false } }, ...o.extra };
}
const ORDERS = {
  70001: orderNode(70001, { s1: 'Returned', w1: 'Office' }),                        // S1 مرتجع
  70002: orderNode(70002, { s1: 'Delivered', s2: 'Returned', w2: 'Office' }),       // S2 مرتجع
  70003: orderNode(70003, { s1: 'Returned', w1: 'Office' }),                        // كتابة هتفشل
  70004: orderNode(70004, { s1: 'Returned', w1: 'Office' }),                        // receive_order
};
let failWrite = new Set();
globalThis.fetch = async (url, init) => {
  if (String(url).includes('/oauth/access_token')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
  const body = JSON.parse(init.body), q = body.query;
  let out = { data: {} };
  if (q.includes('OrderByName')) {
    const n = body.variables.q.replace(/\D/g, '');
    out = { data: { orders: { nodes: ORDERS[n] ? [ORDERS[n]] : [] } } };
  } else if (q.includes('OrderWithItems')) {
    const n = body.variables.id.split('/').pop();
    out = { data: { order: ORDERS[n] || null } };
  } else if (q.includes('SetWhereabouts')) {
    const m = body.variables.mf[0], n = m.ownerId.split('/').pop();
    out = failWrite.has(n)
      ? { data: { metafieldsSet: { metafields: [], userErrors: [{ field: ['x'], message: 'boom', code: 'X' }] } } }
      : { data: { metafieldsSet: { metafields: [{ key: m.key, value: m.value, namespace: 'custom' }], userErrors: [] } } };
  } else if (q.includes('RemoveOfficeTag')) {
    out = { data: { tagsRemove: { node: { id: body.variables.id }, userErrors: [] } } };
  }
  return new Response(JSON.stringify(out), { status: 200 });
};

const db = makeDb();
const env = { SHOP_DOMAIN: 'x.myshopify.com', CLIENT_ID: 'a', CLIENT_SECRET: 'b', WORKER_SECRET: 's3', DB: db };
const post = async (action, payload) => {
  const r = await worker.fetch(new Request('https://w.test/?action=' + action, { method: 'POST',
    headers: { Authorization: 'Bearer s3', Origin: 'https://ecommoda-dev.github.io', 'Content-Type': 'application/json' },
    body: JSON.stringify(payload) }), env);
  return { status: r.status, body: await r.json() };
};
const lastRow = () => { const r = db.raw.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT 1').get(); return { ...r, x: JSON.parse(r.extra) }; };

console.log('① scan — S1 نجاح');
let res = await post('scan', { code: '70001', employee: 'Tester' });
ok(res.status === 200 && res.body.ok && res.body.logged, `scan S1 — ${JSON.stringify(res.body).slice(0, 200)}`);
let row = lastRow();
eq([row.tool, row.type, row.value_before, row.value_after], ['metafields_change', 'update', 'Office', 'Warehouse'], 'S1 العمود');
eq(row.x.metafieldKey, 'package_whereabouts_s1', 'S1 metafieldKey');
eq(row.x.newValue, 'Warehouse', 'S1 newValue');
eq(row.x.workerTimestamp, row.timestamp, 'S1 workerTimestamp = timestamp الصف');
eq(row.x.sourceTool, 'package_transfer_to_warehouse', 'S1 sourceTool');
eq(row.x.machine, 'S1', 'S1 machine (محفوظ)');
ok(!('_unregistered' in row.x), 'مفيش _unregistered');

console.log('② scan — S2 نجاح');
res = await post('scan', { code: '70002', employee: 'Tester' });
row = lastRow();
eq([row.x.metafieldKey, row.x.newValue, row.x.machine], ['package_whereabouts_s2', 'Warehouse', 'S2'], 'S2 المفتاح/القيمة/الماكينة');
eq(row.x.workerTimestamp, row.timestamp, 'S2 workerTimestamp = timestamp');

console.log('③ scan — الكتابة فشلت');
failWrite.add('70003');
res = await post('scan', { code: '70003', employee: 'Tester' });
row = lastRow();
eq([row.type, row.x.result, row.value_after], ['update', 'error', null], 'صف الخطأ');
eq([row.x.metafieldKey, row.x.newValue], ['package_whereabouts_s1', null], 'الخطأ: المفتاح موجود و newValue = null');
eq(row.x.workerTimestamp, row.timestamp, 'الخطأ: workerTimestamp');

console.log('④ receive_order (استلام قطعة قطعة — من غير قطع محدّدة)');
res = await post('receive_order', { code: '70004', employee: 'Tester', itemsUnknownAck: true });
ok(res.body.ok, `receive_order — ${res.status} ${JSON.stringify(res.body).slice(0, 250)}`);
row = lastRow();
eq([row.type, row.x.itemByItem], ['update', true], 'صف receive_order');
eq([row.x.metafieldKey, row.x.newValue], ['package_whereabouts_s1', 'Warehouse'], 'receive_order المفتاح/القيمة');
eq(row.x.workerTimestamp, row.timestamp, 'receive_order workerTimestamp');

console.log('⑤ القطعة السايبة — مستثناة عن قصد');
db.raw.prepare(`INSERT INTO warehouse_return_items
  (source, cycle_key, order_id, order_name, machine, line_item_id, variant_id, sku, barcode, title, unit_index, status, created_at)
  VALUES ('partial_delivery','partial','2001','#2001','S1','L1','gid://shopify/ProductVariant/71','PP1 / Grey / 43','111','t',1,'pending','2026-12-03T13:19:09Z')`).run();
res = await post('receive_item', { barcode: '111', employee: 'Tester' });
ok(res.body.ok && res.body.result === 'success', `receive_item — ${JSON.stringify(res.body).slice(0, 200)}`);
row = lastRow();
eq([row.type, row.x.looseItem, row.value_before, row.value_after], ['update', true, null, null], 'صف السايبة بلا قيم');
ok(!('metafieldKey' in row.x) && !('newValue' in row.x) && !('workerTimestamp' in row.x), 'السايبة: مفيش metafieldKey/newValue/workerTimestamp');

console.log(`\n${fail ? '❌' : '✅'} ${pass} عدّى · ${fail} فشل`);
process.exit(fail ? 1 : 0);
