// اختبار `get_office_pieces` (§PIECES · v1.15.0) — Worker الحقيقي على شوبيفاي وهمية + D1 حقيقي (SQLite).
// التشغيل:  node --no-warnings tests/office-pieces.test.mjs
// ⚠️ ما اتجرّبش على شوبيفاي/D1 الحقيقيين — ده اختبار منطق على بيانات مصنوعة بنفس أشكال الرد الحقيقية
//    (استعلام التفاصيل نفسه اتفحص قراءة على #67195 و#68399).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pieces-')), 'worker.mjs');
fs.copyFileSync(path.join(here, '..', 'index.js'), tmp);
const worker = (await import(pathToFileURL(tmp).href)).default;

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — got ${JSON.stringify(a)} expected ${JSON.stringify(b)}`);

// ─── D1 وهمي فوق SQLite ───
function makeDb() {
  const d = new DatabaseSync(':memory:');
  d.exec(fs.readFileSync(path.join(here, '..', 'schema', 'warehouse_return_items.console.sql'), 'utf8'));
  d.exec(`CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, timestamp TEXT, tool TEXT, type TEXT, employee TEXT, order_id TEXT,
    order_name TEXT, sku TEXT, product_title TEXT, delta INTEGER, value_before TEXT, value_after TEXT, notes TEXT, extra TEXT)`);
  d.exec(`CREATE TABLE log_value_alerts (source_tool TEXT, tool TEXT, type TEXT, first_seen TEXT, last_seen TEXT, hits INTEGER, worker_version TEXT,
    sample_order_name TEXT, sample_employee TEXT, sample_notes TEXT, status TEXT DEFAULT 'open', PRIMARY KEY (source_tool, tool, type))`);
  const wrap = sql => { const st = d.prepare(sql); let args = [];
    const o = { bind: (...a) => { args = a; return o; },
      all: async () => ({ results: st.all(...args) }), first: async () => st.get(...args) ?? null, run: async () => { const r = st.run(...args); return { meta: { changes: r.changes } }; } };
    return o; };
  return { raw: d, prepare: wrap };
}

// ─── بيانات وهمية ───
const T0 = '2026-12-04T10:00:00Z';
const gid = (t, n) => `gid://shopify/${t}/${n}`;
const mf = v => (v == null ? null : { value: v });
function order(n, o) {
  return { id: gid('Order', n), legacyResourceId: String(n), name: `#${n}`, cancelledAt: null, tags: [],
    s1: mf(o.s1), s2: mf(o.s2), w1: mf(o.w1), w2: mf(o.w2), p1: mf(o.p1), p2: mf(o.p2), ...o.base };
}
const li = (id, sku, v, o = {}) => ({ id: gid('LineItem', id), sku, quantity: 1, currentQuantity: 1, unfulfilledQuantity: 0, variant: v ? { id: gid('ProductVariant', v) } : null, ...o });
const refund = (createdAt, lines) => ({ createdAt, refundLineItems: { pageInfo: { hasNextPage: false }, nodes: lines.map(([id, sku, quantity, restockType]) => ({ quantity, restockType, lineItem: { id: gid('LineItem', id), sku } })) } });

const QUEUE = { returned: [], edited: [] };
const DETAIL = new Map();   // gid → detail node | null
let detailCalls = 0, queueCalls = 0;

// ① ملغي S1 — A رجعت CANCEL (في الصندوق) · B رجعت بـ refund أقدم (تسليم جزئي — مستبعَد) · X اترجعت بس مش في الصندوق
QUEUE.returned.push(order(1001, { s1: 'Cancelled', w1: 'Office', p1: 'Ali', base: { cancelledAt: '2026-12-04T16:43:23Z', tags: ['in_OFFICE_S1'] } }));
DETAIL.set(gid('Order', 1001), { id: gid('Order', 1001), legacyResourceId: '1001', name: '#1001',
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [li(1, 'AA / Black / 42', 11, { currentQuantity: 0 }), li(2, 'BB / Grey / 43', 12, { currentQuantity: 0 }), li(3, 'XX / White / 44', 13, { currentQuantity: 0 })] },
  refunds: [refund('2026-12-04T16:43:22Z', [[1, 'AA / Black / 42', 1, 'CANCEL'], [3, 'XX / White / 44', 1, 'CANCEL']]), refund('2026-12-01T09:00:00Z', [[2, 'BB / Grey / 43', 1, 'CANCEL']])] });

// ② مرتجع S2 — سطر RETURN بعد إنشاء الـ Return · سطر قبله (مستبعَد) · سطر NO_RESTOCK (مستبعَد)
QUEUE.returned.push(order(1002, { s1: 'Delivered', s2: 'Returned', w2: 'Office', p1: 'Ali', base: { tags: ['in_OFFICE_S2'] } }));
DETAIL.set(gid('Order', 1002), { id: gid('Order', 1002), legacyResourceId: '1002', name: '#1002',
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [li(4, 'CC / Green / 45', 21, { currentQuantity: 0 }), li(5, 'DD / Red / 44', 22, { currentQuantity: 0 }), li(6, 'EE / Blue / 41', 23, { currentQuantity: 0 })] },
  refunds: [refund('2026-11-20T08:00:00Z', [[5, 'DD / Red / 44', 1, 'RETURN']]), refund('2026-11-26T12:45:53Z', [[4, 'CC / Green / 45', 1, 'RETURN'], [6, 'EE / Blue / 41', 1, 'NO_RESTOCK']])],
  returns: { pageInfo: { hasNextPage: false }, nodes: [{ id: gid('Return', 1), status: 'CLOSED', createdAt: '2026-11-26T12:45:50Z', returnLineItems: { nodes: [] } }] } });

// ③ معدّل S1 — D: صندوق ٢ والحالي ١ (CS شالت) · F: اتضافت · E: زي ما هي
QUEUE.edited.push(order(1003, { s1: 'Confirmed + Edit', w1: 'Office', p1: 'Ali', base: { tags: ['in_OFFICE_S1'] } }));
DETAIL.set(gid('Order', 1003), { id: gid('Order', 1003), legacyResourceId: '1003', name: '#1003',
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [li(7, 'DD1 / Black / 42', 31, { unfulfilledQuantity: 1 }), li(8, 'EE1 / Black / 43', 32, { unfulfilledQuantity: 1 }), li(9, 'FF1 / Black / 44', 33, { unfulfilledQuantity: 1 })] } });
// ④ معدّل — القطعة اتشالت بأداة الحذف (restock:false) → مفيش تصحيح
QUEUE.edited.push(order(1004, { s1: 'Confirmed', w1: 'Office', p1: 'Ali', base: { tags: ['in_OFFICE_S1'] } }));
DETAIL.set(gid('Order', 1004), { id: gid('Order', 1004), legacyResourceId: '1004', name: '#1004',
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [li(10, 'GG1 / Black / 42', 41, { unfulfilledQuantity: 0, currentQuantity: 0 }), li(11, 'HH1 / Black / 43', 42, { unfulfilledQuantity: 1 })] } });
// ⑤ معدّل بلا لقطة صندوق → تنبيه بس
QUEUE.edited.push(order(1005, { s1: 'Confirmed', w1: 'Office', p1: 'Ali', base: { tags: ['in_OFFICE_S1'] } }));
DETAIL.set(gid('Order', 1005), { id: gid('Order', 1005), legacyResourceId: '1005', name: '#1005',
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [li(12, 'II1 / Black / 42', 51, { unfulfilledQuantity: 2 })] } });
// ⑥ تاج موجود والعهدة Warehouse → mismatch ومش بيتحسب
QUEUE.returned.push(order(1006, { s1: 'Returned', w1: 'Warehouse', p1: 'Ali', base: { cancelledAt: '2026-12-02T10:00:00Z', tags: ['in_OFFICE_S1'] } }));
// ⑦ فشل جلب التفاصيل
QUEUE.returned.push(order(1007, { s1: 'Cancelled', w1: 'Office', p1: 'Ali', base: { cancelledAt: '2026-12-03T10:00:00Z', tags: ['in_OFFICE_S1'] } }));
DETAIL.set(gid('Order', 1007), null);
// ⑧ معدّل — مفيش بنود زيادة والصندوق مطابق → معلومة بلا تصحيح
QUEUE.edited.push(order(1008, { s1: 'Confirmed', w1: 'Office', p1: 'Ali', base: { tags: ['in_OFFICE_S1'] } }));
DETAIL.set(gid('Order', 1008), { id: gid('Order', 1008), legacyResourceId: '1008', name: '#1008',
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [li(13, 'JJ1 / Black / 42', 61, { unfulfilledQuantity: 1 })] } });

function shopify(body) {
  const q = body.query;
  if (q.includes('WarehouseQueue')) { queueCalls++; const returned = body.variables.q.includes('courier'); return { data: { orders: { nodes: returned ? QUEUE.returned : QUEUE.edited, pageInfo: { hasNextPage: false, endCursor: null } } } }; }
  if (q.includes('OfficePiecesDetail')) { detailCalls++; return { data: { nodes: body.variables.ids.map(i => (DETAIL.has(i) ? DETAIL.get(i) : null)) } }; }
  return { data: {} };
}
globalThis.fetch = async (url, init) => {
  if (String(url).includes('/oauth/access_token')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
  return new Response(JSON.stringify(shopify(JSON.parse(init.body))), { status: 200 });
};

const db = makeDb();
const packed = (name, stage, fp, ts) => db.raw.prepare(`INSERT INTO logs (timestamp, tool, type, order_name, extra) VALUES (?, 'pack_checker', 'packed', ?, ?)`)
  .run(ts, name, JSON.stringify({ stage, fingerprint: JSON.stringify(fp) }));
packed('#1001', 'S1', ['aa / black / 42:1', 'bb / grey / 43:1'], '2026-12-03T09:00:00Z');                    // XX مش في الصندوق
packed('#1003', 'S1', ['dd1 / black / 42:2', 'ee1 / black / 43:1'], '2026-12-03T09:00:00Z');
packed('#1003', 'S1', ['dd1 / black / 42:2', 'ee1 / black / 43:1'], '2026-12-02T09:00:00Z');                 // أقدم — يتجاهَل
packed('#1004', 'S1', ['gg1 / black / 42:1', 'hh1 / black / 43:1'], '2026-12-03T09:00:00Z');
packed('#1008', 'S1', ['jj1 / black / 42:1'], '2026-12-03T09:00:00Z');
db.raw.prepare(`INSERT INTO logs (timestamp, tool, type, order_name, sku, delta, extra) VALUES (?, 'order_item_remover', 'remove_item', '#1004', 'GG1 / Black / 42', -1, ?)`)
  .run('2026-12-03T12:00:00Z', JSON.stringify({ result: 'success', restock: false }));
db.raw.prepare(`INSERT INTO logs (timestamp, tool, type, order_name, sku, delta, extra) VALUES (?, 'order_item_remover', 'remove_item', '#1004', 'OLD / Black / 40', -1, ?)`)
  .run('2026-12-01T12:00:00Z', JSON.stringify({ result: 'success' }));   // قبل التغليف — مش بيتحسب
const led = (src, order, name, line, v, sku, bc, status, unit) => db.raw.prepare(`INSERT INTO warehouse_return_items
  (source, cycle_key, order_id, order_name, machine, line_item_id, variant_id, sku, barcode, title, unit_index, status, created_at)
  VALUES (?, 'partial', ?, ?, 'S1', ?, ?, ?, ?, 't', ?, ?, '2026-12-03T13:19:09Z')`).run(src, order, name, line, v, sku, bc, unit, status);
led('partial_delivery', '2001', '#2001', 'L1', gid('ProductVariant', 71), 'PP1 / Grey / 43', '111', 'pending', 1);
led('partial_delivery', '2001', '#2001', 'L1', gid('ProductVariant', 71), 'PP1 / Grey / 43', '111', 'pending', 2);
led('order_return', '2002', '#2002', 'L2', gid('ProductVariant', 72), 'QQ1 / Grey / 44', '222', 'missing', 1);
led('partial_delivery', '2003', '#2003', 'L3', gid('ProductVariant', 73), 'RR1 / Grey / 45', '333', 'received', 1);   // اتسلّمت — مش بتتحسب

const env = { SHOP_DOMAIN: 'x.myshopify.com', CLIENT_ID: 'a', CLIENT_SECRET: 'b', WORKER_SECRET: 's3', DB: db };
const call = async (path) => {
  const r = await worker.fetch(new Request('https://w.test/?action=' + path, { headers: { Authorization: 'Bearer s3', Origin: 'https://ecommoda-dev.github.io' } }), env);
  return { status: r.status, body: await r.json() };
};
const V = n => gid('ProductVariant', n);

console.log('① الاستجابة الأساسية');
let { status, body } = await call('get_office_pieces');
ok(status === 200 && body.ok, `status 200/ok — ${status} ${JSON.stringify(body).slice(0, 200)}`);
eq(body.cached, false, 'أول نداء مش من الكاش');
eq(body.counts.orders, 7, 'عدد الأوردرات المختارة (بدون الـ mismatch)');
eq(body.counts.mismatches, 1, 'mismatch واحد (تاج والعهدة Warehouse)');
eq(body.failedOrders, ['#1007'], 'الأوردر اللي فشل جلبه');
ok(body.partial === true, 'partial بسبب الفشل');

console.log('② ملغي S1 (refund لكل سطر + نافذة ١٠ دقايق + min مع الصندوق)');
const a = body.byVariant[V(11)];
eq([a?.delta, a?.inOffice], [-1, 1], 'A (في الصندوق) متخصمة 1');
ok(!body.byVariant[V(12)], 'B (refund أقدم من النافذة = تسليم جزئي) مش بتتحسب هنا');
const x = body.byVariant[V(13)];
eq([x?.delta ?? 0, x?.inOffice ?? 0], [0, 0], 'X اتضافت بعد التغليف (مش في الصندوق) → ما تتخصمش');

console.log('③ مرتجع S2');
eq(body.byVariant[V(21)]?.delta, -1, 'C (RETURN بعد إنشاء الـ Return) متخصمة');
ok(!body.byVariant[V(22)], 'refund قبل الـ Return مستبعَد');
ok(!body.byVariant[V(23)], 'NO_RESTOCK مستبعَد');

console.log('④ معدّل = C − B');
eq(body.byVariant[V(31)]?.delta, -1, 'D: الصندوق ٢ والحالي ١ → −1');
ok(!body.byVariant[V(32)], 'E: مطابق → مفيش تصحيح');
eq(body.byVariant[V(33)]?.delta, 1, 'F: اتضافت → +1');
eq(body.byVariant[V(33)]?.addBack, 1, 'F addBack = 1');
const g = body.byVariant[V(41)];
eq(g?.delta ?? 0, 0, 'G اتشالت بأداة الحذف (restock:false) → صفر');
ok(/أداة الحذف/.test(g?.lines?.[0]?.note || ''), 'ملاحظة أداة الحذف');
const i = body.byVariant[V(51)];
eq([i?.delta, i?.unknownQty, i?.lines?.[0]?.unknown], [0, 2, true], 'بلا لقطة صندوق = تنبيه بس (unknown) بلا رقم');
const j = body.byVariant[V(61)];
eq(j?.delta ?? 0, 0, 'الصندوق مطابق → بلا تصحيح');

console.log('⑤ الدفتر');
eq(body.byVariant[V(71)]?.delta, -2, 'تسليم جزئي pending = −2');
const q2 = body.byVariant[V(72)];
eq([q2?.delta, q2?.missing], [0, 1], 'missing: معلومة بلا خصم');
ok(!body.byVariant[V(73)], 'received مش بتتحسب');

console.log('⑥ الكاش');
const calls0 = queueCalls;
({ body } = await call('get_office_pieces'));
eq([body.cached, queueCalls], [true, calls0], 'النداء التاني من الكاش بلا نداءات شوبيفاي');
({ body } = await call('get_office_pieces&refresh=1'));
eq(body.cached, false, 'refresh=1 يتخطّى الكاش');

console.log('⑦ حدود التجميع');
// أوردر ملغي واحد بدون cancelledAt → تنبيه بلا رقم
QUEUE.returned.push(order(1009, { s1: 'Returned', w1: 'Office', p1: 'Ali', base: { tags: ['in_OFFICE_S1'] } }));
DETAIL.set(gid('Order', 1009), { id: gid('Order', 1009), legacyResourceId: '1009', name: '#1009', lineItems: { pageInfo: { hasNextPage: false }, nodes: [] }, refunds: [] });
({ body } = await call('get_office_pieces&refresh=1'));
ok(body.unmatched.some(l => l.orderName === '#1009' && l.unknown), 'مرتجع بلا إلغاء = تنبيه بلا رقم');
// refund truncated
DETAIL.get(gid('Order', 1001)).refunds[0].refundLineItems.pageInfo.hasNextPage = true;
({ body } = await call('get_office_pieces&refresh=1'));
ok(!body.byVariant[V(11)] || body.byVariant[V(11)].delta === 0, 'refund مقصوص → مش بنخصم');
ok(body.unmatched.concat(Object.values(body.byVariant).flatMap(v => v.lines)).some(l => l.orderName === '#1001' && l.unknown), 'refund مقصوص = تنبيه unknown');

console.log('⑧ الأمان');
const r401 = await worker.fetch(new Request('https://w.test/?action=get_office_pieces'), env);
eq(r401.status, 401, 'بلا سر = 401');
db.raw.exec('DROP TABLE warehouse_return_items');
({ body } = await call('get_office_pieces&refresh=1'));
ok(body.ok && body.partial && body.warnings.some(w => /دفتر القطع/.test(w)), 'غياب جدول الدفتر = تحذير ورد جزئي مش 500');

console.log(`\n${fail ? '❌' : '✅'} ${pass} عدّى · ${fail} فشل`);
process.exit(fail ? 1 : 0);
