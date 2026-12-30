// ══════════════════════════════════════════════════════════════
// §HEADER
// Worker: package-transfer-to-warehouse-worker — EcomModa
// Tool:   قسم استلام المرتجعات (Package Transfer To Warehouse)
//
// skills: worker-builder v4.7.0 · constants v6.5.0 · order-lifecycle v1.19.1
//         · shopify-graphql-helper v3.4.0 · html-builder v6.6.0 — 30-12-2026
//         (v1.19.0 — 30-12-2026: بند `LOG_PAGE_MAX` بتاع worker-builder v4.7.0 (🟡) ما اتطبّقش — مش من نطاق الإصلاح)
//         (v1.18.0 — 28-12-2026: اللحاق بـ worker-builder v4.6.1 — `OAUTH_MAX_ATTEMPTS` + سطري «تطبيق شوبيفاي» و«API version» في diag)
//         (v1.16.0 — 15-12-2026: بصمة order-lifecycle اتحدّثت لسطر عقد الكاتب بس؛ باقي البصمة ماتراجعتش)
//
// 🔴 **v1.19.0 (30-12-2026 · بلاغ أحمد · #72011) — قطع S2 من **كل** مرتجعات الطرد مش الأحدث بس:**
//    مرتجعين اتعملوا قبل ما الطرد يرجع → لوحة الاستلام عرضت قطعة من تلاتة، والعهدة اتكتبت `Warehouse`
//    فالقطعتين اختفوا من غير أي رسالة. المرتجعات المحسوبة دلوقتي: كل مرتجع فعّال **اتعمل بعد آخر استلام
//    رجوع S2** لنفس الأوردر ومش مسجّل في الدفتر (`§RECEIVE::S2-RETURNS`) — في `order_items` و`receive_order`
//    و`get_office_pieces`. العقد مع الواجهة ما اتغيّرش.
//
// 🔴 **v1.15.0 (05-12-2026 · طلب أحمد) — `get_office_pieces` (قراءة بحتة · §PIECES):** «قطع في المكتب» لصفحة الجرد.
//    الجرد بيحسب «المتوقع على الرف» بافتراض إن أي قطعة رجعت لـ Available على الرف؛ الواقع إن القطعة من أوردر ملغي/مرتجع/
//    تسليم جزئي لسه في المكتب. الـ endpoint بيرجّع وقائع خام لكل variant + `delta` (تصحيح المتوقع)، والواجهة بتعرضه كتنبيه
//    ورقم تاني — **الرقم الرسمي ما بيتغيّرش**. مصادره: refund (`restockType` لكل سطر) · الدفتر (`pending` تسليم جزئي) ·
//    معدّل = C − B (لقطة الصندوق من D1 `pack_checker` مقابل الحالي لايف، واللي اتشال بأداة الحذف `restock:false` مستثنى).
//    كاش ٦٠ ث + `?refresh=1`. ⚠️ `returnedMachineOf`/`editedMachineOf` اتفصلوا من `split*Queue` (مصدر واحد للماكينة).
//    ⚠️ ما اتجرّبش على شوبيفاي/D1 الحقيقيين (الاختبار harness وهمي + استعلام التفاصيل اتفحص قراءة على #67195 و#68399).
//
// 🔴 **v1.13.0 (03-12-2026 · طلب أحمد) — الطابور بقى بالتاج: `in_OFFICE_S1` / `in_OFFICE_S2`:**
//    الاستعلام القديم كان بيمسح ~١٨٬٥٠٠ أوردر (آخر ٢٥٠ يوم · أطول سلسلة ٤٩ صفحة ورا بعض) عشان يطلّع ~٥٠ —
//    لأن `package_whereabouts` مش Admin filterable (٥ سلوتات للأوردرات ومشغولة). دلوقتي كل طرد عهدته `Office`
//    عليه تاج على ماكينته، والطابور استعلام **واحد** بالتاج وبكل الحقول (`get_ready_to_warehouse` و`get_ready_edited`).
//    · المرتجعات بتستبعد المندوب بوسطة في الاستعلام نفسه (`-courier:'Bosta'`)؛ الزون لسه في `ecoWarehouseGate`.
//    · فلتر الأمان: العهدة لازم `Office` فعلاً، واللي عليه التاج والعهدة غير كده بيرجع في `mismatches` (الواجهة بتنبّه).
//    · النافذة المتحرّكة (٢٥٠ يوم) والتمريرتين (`STEP1`/`STEP2`) اتشالوا. `ordersSince` بقى `null`.
//    · `writeWhereabouts` الجديدة بتشيل تاج الماكينة بعد ما `Warehouse` تنجح (`removeOfficeTag`) — في `scan`
//      (التلات modes) و`receive_order`. فشل الشيل = `warning` ظاهر + `extra.officeTag` في D1.
//    · endpoint جديد `?action=check_office_tags` (قراءة بحتة) — فحص تطابق التاج بالعهدة بالطريقة القديمة.
//    ⚠️ **ترتيب النشر:** أداة المكتب (بتضيف التاج) + الـ Backfill **قبل** الـ Promote لده — وإلا الطابور بيفتح فاضي.
//    🔴 ورفع `warehouse.min` في الهب → `1.13.0`.
//
// 🔴 **v1.12.0 (09-11-2026 · طلب أحمد) — ملاحظة على صف نجاح `scan` في تابَي «أوردرات معدّلة» و«تحويل بوسطة»:**
//    `edited` → «تعديل الأوردر قبل الشحن - يجب إعادة التغليف» · `edited_bosta` → «تم التحويل لبوسطة» (`MODE_NOTE`).
//    بتتحط قبل التحذيرات (لو فيه) بفاصل « · ». المرتجعات من غير ملاحظة. لوج بس: صفر تغيير في الرد أو الكتابة.
//
// 🔴 **v1.11.2 (08-11-2026 · طلب أحمد) — صيغة ملاحظة صف `receive_item` بقت «تسليم جزئي — SKU»** (كانت «استلام جزئي — SKU» في `1.11.1`). لوج بس.
//
// 🔴 **v1.11.1 (08-11-2026 · طلب أحمد) — صيغة ملاحظة صف `receive_item`:** «استلام جزئي — SKU» بدل «استلام قطعة سايبة (سكان/يدوي) — SKU».
//    لوج بس: صفر تغيير في الرد أو الكتابة. طريقة الاستلام لسه في `extra.receiveMode`.
//
// 🔴 **v1.11.0 (08-11-2026 · طلب أحمد) — `receive_item` بقى بيسيب صف في السجل**
//    (`§RECEIVE::handleReceiveItem`): قبل كده استلام القطعة السايبة كان في الدفتر بس ومش
//    بيظهر في تاب «سجل العمليات» (واقعة #64511). دلوقتي كل نداء = صف واحد (`update` على
//    النجاح · `rejected` على already/not_found/تعارض)، وصفر قيمة `type` جديدة. عقد الرد
//    ما اتغيّرش (اتضاف `logged` بس).
//
// 🔴 **v1.10.0 (25-10-2026 · طلب أحمد) — تابين جداد: «أوردرات معدّلة» و«تحويل بوسطة»**
//    (`§EDITED` تحت): endpoint جديد `get_ready_edited` (استعلام **مشترك** للتابين) و`mode`
//    في `scan` (`returned` | `edited` | `edited_bosta`). ⚠️ `get_ready_to_warehouse` و
//    `order_items`/`receive_order` (mode = returned بس) **ما اتغيّروش**.
//
// 🔴 **v1.5.0 (22-10-2026 · طلب أحمد) — الاستلام قطعة قطعة + دفتر القطع
//    الراجعة** (`§RECEIVE` تحت): أربع endpoints جداد (`order_items` ·
//    `receive_order` · `get_return_items` · `receive_item`) وجدول D1 جديد
//    `warehouse_return_items` (`schema/warehouse_return_items.sql`).
//    ⚠️ `scan` و`get_ready_to_warehouse` **ما اتغيّروش ولا حرف**. وصفر قيمة
//    `type` جديدة في `logs` (نفس `update`/`rejected`).
//
// 🔴 **الحارس الديناميكي لقيم اللوج (الطبقة ٥ · worker-builder Step 7-ج)**
//    اتضاف في `1.4.1` — `writeLog` بتكتب الصف عادي حتى لو `(tool, type)`
//    مش مسجّل في `LOG_REGISTRY` (§LOG-REG تحت)، وبتعلّمه `extra._unregistered`
//    + صف UPSERT في `log_value_alerts`. **مفيش رفض كتابة أبدًا.**
//
// 🔴 الأداة دي **مالهاش واجهة مستقلة** — الواجهة الوحيدة هي
//    `warehouse-return.html` جوّه `Warehouse-Operations-Center`. الريبو ده
//    Worker وبس (نفس قرار `Package-Transfer-To-Office` بالحرف).
//
// 🔴 **بتكتب `custom.package_whereabouts_s1`/`_s2` = 'Warehouse'** — عهدة
//    الطرد الفعلية، مش حالة الأوردر. القاعدة الكاملة في
//    `ecommoda-order-lifecycle` قاعدة ١٧ و`references/package-whereabouts.md`.
//
// 🔴 **دي «شبكة الأمان» — الاتجاه العكسي لأداة المكتب.** أداة المكتب بتكتب
//    `Office` على طرد **خارج** للتسليم؛ الأداة دي بتكتب `Warehouse` على طرد
//    **راجع** (مرتجع أو ملغي) وصل المخزن تاني. الاتنين على **نفس الحقل**،
//    والفرق كله في شرط الأهلية وفي القيمة المكتوبة.
//    ⚠️ ونتيجة مباشرة: البند اللي كان مفتوح في `Package-Transfer-To-Office`
//       («الطرد المنسي في المكتب لسه بند مفتوح في الواقع» · `known-gaps.md`
//       G-17) **الأداة دي هي اللي بتقفله** — قيمة `Office` من غير طريق رجوع
//       كانت بتعلّق الطرد على المكتب للأبد.
// ══════════════════════════════════════════════════════════════
// 🔴 **السجل مشترك** — الأداة بتكتب تحت `metafields_change` زي سكانرَي بوسطة
//    وأداة المكتب بالظبط، والفصل بين الكُتّاب بمفتاح **`extra.sourceTool`**.
// ⚠️ **ونتيجة مباشرة:** أي استعلام خط أساس على `metafields_change` **لازم
//    يفلتر على `extra.sourceTool`** — من غيره بيعدّ صفوف **أربع** أدوات مع
//    بعض. ودي بالظبط اللي التلات endpoints بتاعة السجل بتعملها تحت
//    (`logParamsFrom`).
// ⚠️ و`type` بيفضل **من القيم المسجّلة أصلاً** للصف ده (`update` · `rejected`)
//    — صفر قيمة `type` جديدة، فـRule 7 مالهاش نطاق جديد هنا.
const TOOL_NAME      = 'metafields_change';
const SOURCE_TOOL    = 'package_transfer_to_warehouse';
const WORKER_VERSION = '1.19.0';

// ══════════════════════════════════════════════════════════════
// §CONSTANTS
// ══════════════════════════════════════════════════════════════

// ─── §CONSTANTS::status — تُنسخ حرفيًا (worker-builder Step 5B) ───
// فرق حرف واحد = فلتر بيرجّع صفر صف **من غير أي خطأ**.
const S1_STATUS = {
  NEW_ORDER: 'New Order', CONFIRMED: 'Confirmed',
  WA_CONFIRMED: 'WhatsApp-Confirmed', WA_CANCELLED: 'WhatsApp-CANCELLED',
  CONFIRMED_EDIT: 'Confirmed + Edit', PENDING_EDIT: 'Pending Edit',
  READY: 'Ready', SHIPPED: 'Shipped', IN_RETURN: 'In-Return',
  DELIVERED: 'Delivered', RETURNED: 'Returned', CANCELLED: 'Cancelled',
};
const S2_STATUS = {
  CONFIRMED_RETURN: 'Confirmed + RETURN', CONFIRMED_EXCHANGE: 'Confirmed + EXCHANGE',
  READY: 'Ready', SHIPPED: 'Shipped', IN_RETURN: 'In-Return', RETURNED: 'Returned',
};

// 🔴 **الحالات المؤهلة — ودي الفرق الجوهري عن أداة المكتب.**
//    هناك `Ready` (الطرد خارج)، وهنا `Returned` أو `Cancelled` (الطرد راجع).
//    ⛔ **والإلغاء هنا مش رافض — هو شرط أهلية.** في أداة المكتب الأوردر
//       الملغي بيترفض برسالة «قطع الشحنة ورجّع المنتجات على الرف»؛ هنا ده
//       **بالظبط** الطرد اللي الأداة اتعملت عشانه. أي نسخ لحارس الإلغاء من
//       هناك بيقفل الأداة دي بالكامل **من غير أي خطأ**.
const S1_ELIGIBLE = new Set([S1_STATUS.RETURNED, S1_STATUS.CANCELLED]);
const S2_ELIGIBLE = new Set([S2_STATUS.RETURNED]);

// ─── §EDITED::constants — تابين «أوردرات معدّلة» و«تحويل بوسطة» (v1.10.0 · طلب أحمد 25-10-2026) ───
// 🔴 **الطرد هنا خارج مش راجع**: أوردر اتطبع واتغلّف وراح المكتب، وبعدين اتعدّل (`Confirmed + Edit`)
//    أو رجع `Confirmed` / S2 `Confirmed + EXCHANGE` — فالطرد اللي في المكتب بمحتوى قديم ولازم يرجع
//    المخزن يتغلّف من جديد. ولسه الفعل واحد: يكتب `Warehouse`.
// ⚠️ **وشرط التغليف بميتافيلد الماكينة بتاعتها** (`s1_…` لـS1 و`s2_…` لـS2) — عكس تاب المرتجعات:
//    طرد S2 الخارج (الاستبدال) هو اللي اتغلّف في دورة S2. ⛔ ممنوع نسخ `packedAtS1` على الماكينتين.
// ⚠️ **تحويل بوسطة** = نفس الشروط ماعدا: المندوب `Bosta` والزون `Other_Regions` (الأوردر اتغلّف لمندوب
//    وراح المكتب وبعدين اتحوّل لبوسطة). بوسطة بره نطاق تاب المرتجعات والأوردرات المعدّلة.
const S1_EDITED = new Set([S1_STATUS.CONFIRMED, S1_STATUS.CONFIRMED_EDIT]);
const S2_EDITED = new Set([S2_STATUS.CONFIRMED_EXCHANGE]);
const MODE = { RETURNED: 'returned', EDITED: 'edited', EDITED_BOSTA: 'edited_bosta' };

// v1.12.0 — ملاحظة صف النجاح في `scan` حسب التاب (طلب أحمد 09-11-2026).
// المرتجعات (`returned`) من غير ملاحظة — زي ما كانت.
const MODE_NOTE = {
  [MODE.EDITED]:       'تعديل الأوردر قبل الشحن - يجب إعادة التغليف',
  [MODE.EDITED_BOSTA]: 'تم التحويل لبوسطة',
};
const BOSTA_ZONE = 'Other_Regions';
// mode مجهول = `returned` (سلوك الصفحات القديمة بالحرف) — مش رفض.
function parseMode(body) {
  const m = String(body?.mode || '').trim();
  return (m === MODE.EDITED || m === MODE.EDITED_BOSTA) ? m : MODE.RETURNED;
}

// ─── §CONSTANTS::whereabouts ───
// 🔴 الشكل `single_line_text_field` (Choice list) — و`metafieldsSet` بترفض
//    الكتابة كلها لو النوع مش مطابق بالحرف. `?action=diag` بيقرا التعريف
//    الحيّ ويقارنه، فتغيير التعريف من الأدمن بيبان في ٥ ثواني بدل ما يطلع
//    كفشل كتابة غامض على أول سكانة.
const WA_KEY      = { s1: 'package_whereabouts_s1', s2: 'package_whereabouts_s2' };
const WA_VALUES   = { WAREHOUSE: 'Warehouse', OFFICE: 'Office', COURIER: 'Courier', CLIENT: 'Client' };
// 🔴 v1.14.0 (Rule 17): `Client` قيمة حقيقية على `_s1` **بس** (تسليم S1 بيكتبها — `Order-Status-Updater` v4.9.1+
//    وwebhook بوسطة). `_s2` مالوش `Client`. قبلها أوردر مسلَّم ثم مرتجع كان بيطلع «قيمة غير معروفة» إنذار كاذب.
function isKnownWhereabouts(machine, v) {
  if (v === WA_VALUES.WAREHOUSE || v === WA_VALUES.OFFICE || v === WA_VALUES.COURIER) return true;
  return machine === 's1' && v === WA_VALUES.CLIENT;
}
// 🔴 v1.14.0 (Rule 13/16): سبب حجب الزون بالاسم — `zone_missing` (فاضي/BLANK = لسه ما اتقررش) مش `zone_unknown`
//    (قيمة بره القايمة). الاتنين حجب زي ما كان؛ التمييز تشخيصي بس. ⛔ مفيش استنتاج زون من العنوان.
const ZONE_KNOWN = new Set(['Cairo+Giza', 'Other_Regions', 'Show_Room']);
function zoneBlockCode(zone) {
  const z = String(zone || '').trim();
  if (!z || z === 'BLANK') return 'zone_missing';
  return ZONE_KNOWN.has(z) ? 'zone' : 'zone_unknown';
}
const WA_TYPE     = 'single_line_text_field';

// 🔴 **القيمة المكتوبة** — `Warehouse` مش `Office`. ثابت مسمّى عشان مايتكتبش
//    حرفيًا في مكانين (الكتابة والتحقق بعدها).
const WA_TARGET   = WA_VALUES.WAREHOUSE;

// ─── §CONSTANTS::zone ───
// 🔴 الزون **قناة شحن مش جغرافيا** (`ecommoda-order-lifecycle` قاعدة ١٦).
//    و`package_whereabouts` **خارج نطاق `Other_Regions` بالكامل** (قاعدة ١٧ ·
//    §2 في `package-whereabouts.md`) — نفس نطاق أداة المكتب بالحرف.
// ⚠️ **والقرار ده لازم يتقال صريح، لأنه أضعف بند في الأداة دي:** مرتجع
//    بوسطة **بيرجع المخزن فعلاً** فيزيائيًا، بخلاف طرد بوسطة الخارج اللي
//    عمره ما بيعدّي على المكتب. اللي بيبرّر استبعاده هنا حاجتان:
//    ① `package_whereabouts` **مش بيتتبع لطرود بوسطة أصلاً** في المهارة —
//       تتبّعها بييجي من بوسطة، فكتابة عهدة عليها بتخلق محور تتبّع تاني
//       **مالوش كاتب في أول الرحلة** (مفيش حد بيكتب `Courier` عليها).
//    ② ومرتجع بوسطة ليه **أداة قايمة**: `bosta-returned.html` (سكانر مرتجعات
//       بوسطة) — وهي بتلغي الأوردر وبترجّع المخزون فعلاً.
//    ⛔ لو اتقرر يومًا إن بوسطة تدخل النطاق، التعديل **سطر واحد هنا**
//       و**سطر واحد في `WOC_WAREHOUSE_ZONES` في الـ shell** — في نفس
//       التمريرة (درس R1)، ومعاه بند في `docs/warehouse-check.mjs`.
const ZONE_IN_SCOPE = new Set(['Cairo+Giza', 'Show_Room']);
const COURIER_BOSTA = 'Bosta';

// ─── §CONSTANTS::office-tag — تاج المكتب (v1.13.0 · قرار أحمد 03-12-2026) ───
// 🔴 **الفكرة:** `package_whereabouts_s1`/`_s2` مش Admin filterable (٥ سلوتات بس للأوردرات، ومشغولة)،
//    فالطابور كان بيمسح تاريخ `Returned`/`Cancelled` كله (~١٨٬٥٠٠ أوردر · ٤٩ صفحة ورا بعض) عشان يطلّع
//    ~٥٠. **تاجات الأوردر قابلة للفلترة من غير أي حد** — فكل طرد عهدته `Office` بيتعلّم بتاج على الماكينة
//    بتاعته، والاستعلام بيدوّر بالتاج.
//      `in_OFFICE_S1` ⟺ `package_whereabouts_s1 = Office`
//      `in_OFFICE_S2` ⟺ `package_whereabouts_s2 = Office`
// 🔴 **القاعدة الملزمة لأي أداة بتكتب العهدة:** التاج بيتضاف مع `Office` وبيتشال مع أي قيمة تانية، **في نفس
//    العملية**. أداة المكتب بتضيفه، والأداة دي بتشيله (`removeOfficeTag` تحت — بعد ما `Warehouse` تنجح)،
//    وأي أداة هتكتب العهدة بعدين (التغليف · التسليم) لازم تلتزم بنفس الكلام.
// 🔴 **التاج مسرّع للبحث بس — الميتافيلد هو الحقيقة.** الفلتر الاحتياطي في `splitReturnedQueue`/
//    `splitEditedQueue` بيتأكد إن العهدة على الماكينة الصح = `Office`، وأي اختلاف بيرجع في `mismatches`
//    والواجهة بتنبّه بيه. ⚠️ **الاتجاه الخطير:** عهدة `Office` والتاج **ناقص** = الطرد يختفي من الطابور في
//    صمت — الاستعلام نفسه مايقدرش يلقطه (بيدوّر بالتاج)، فالفحص الوحيد هو `?action=check_office_tags`
//    (بيمسح بالحالة القديمة بضغطة يدوية من تاب «فحص التاج» في الواجهة).
// ⚠️ بحث التاج مش حساس لحالة الحروف، بس الكتابة بتفضل ثابتة بالحرف: `in_OFFICE_S1` · `in_OFFICE_S2`.
const OFFICE_TAG = { s1: 'in_OFFICE_S1', s2: 'in_OFFICE_S2' };

// ─── §CONSTANTS::caps — سلسلة السقوف التلاتة (worker-builder ⑪) ───
// ① الواجهة    CHUNK                = —    ← مفيش دفعة: السكان **فوري**، أوردر لكل نداء
// ② الـ Worker  MAX_BATCH            = —    ← مفيش endpoint بياخد مصفوفة
// ③ شوبيفاي     QUEUE_PAGE_SIZE=50 · CHECK_PAGE_SIZE=250
//
// 🔴 **v1.13.0: الطابور استعلام واحد بالتاج بكل الحقول** (التمريرتين `STEP1`/`STEP2` اتشالوا — كانوا موجودين
//    عشان التمريرة الأولى بتمسح آلاف بحقول قليلة؛ مع التاج النتيجة نفسها عشرات فالتمريرة الأولى بقت
//    رحلة شبكة زيادة من غير ما تقلّل حاجة). والنافذة المتحرّكة (٢٥٠ يوم) اتشالت: النتيجة محصورة في الطرود
//    اللي في المكتب فمش بتكبر مع عمر المتجر — وده بيقفل بند «الطرد المنسي أكتر من ٢٥٠ يوم» من غير تقرير دوري.
// ⚠️ التكلفة لكل أوردر زي ما كانت (نفس `ORDER_FIELDS` على صفحة ٥٠ — نفس حجم تمريرة ٢ القديمة المقاس آمن).
//    شوبيفاي بتحجز التكلفة **المطلوبة** من الرصيد المشترك مقدّمًا، فـ`queryCost.requestedTotal` بيتسجّل —
//    لو طلع عالي نزّل `QUEUE_PAGE_SIZE` لـ٢٥.
const QUEUE_PAGE_SIZE = 50;    // صفحة الطابور — كل `ORDER_FIELDS`
const QUEUE_MAX_PAGES = 20;    // حارس حلقة — ٥٠×٢٠ = ١٬٠٠٠ أوردر (المتوقع عشرات)؛ لو اتضرب `truncated`
const CHECK_PAGE_SIZE = 250;   // فحص التطابق — حقول خفيفة (`CHECK_QUERY`)
const CHECK_MAX_PAGES = 100;   // ٢٥٬٠٠٠ لكل سلسلة — حارس حلقة، والاقتطاع بيتعلن
const SHOPIFY_API_VERSION = '2026-10';   // مصدر واحد لـ shopifyGQL ولـ diag (diagShopifyApp)
// ══════════════════════════════════════════════════════════════
// §CORS — Option B (الأداة بتكتب على شوبيفاي)
// ══════════════════════════════════════════════════════════════
const ALLOWED_ORIGINS = ['https://ecommoda-dev.github.io'];
function getCORS(request) {
  const origin  = request.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin':  allowed,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
  };
}

// ══════════════════════════════════════════════════════════════
// §HELPERS
// ══════════════════════════════════════════════════════════════
function json(data, status = 200, request = null) {
  const headers = { 'Content-Type': 'application/json' };
  Object.assign(headers, request ? getCORS(request) : { 'Access-Control-Allow-Origin': '*' });
  return new Response(JSON.stringify(data), { status, headers });
}

// ─── §HELPERS::time — توقيت القاهرة **يتحسب** مايتكتبش ثابت ───
// (`ecommoda-constants` §13 — نفس الدوال بالحرف في الـ Worker وفي الواجهة)
const CAIRO_TZ = 'Africa/Cairo';
const _cairoFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO_TZ, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});
function cairoParts(d) {
  const o = {};
  for (const p of _cairoFmt.formatToParts(d)) if (p.type !== 'literal') o[p.type] = p.value;
  if (o.hour === '24') o.hour = '00';
  return o;
}
function cairoDate() { const p = cairoParts(new Date()); return `${p.year}-${p.month}-${p.day}`; }

// ════════════════════════════════════════════════════════════
// §LOG-REG — الحارس الديناميكي لقيم اللوج (الطبقة ٥ · worker-builder Step 7-ج)
// ════════════════════════════════════════════════════════════
// قطعة الأداة دي بس من log-values.json اللي جنبها — بتتحدّث معاه في نفس
// الـ commit. ممنوع شحن سجل الـ٣٢ أداة هنا.
const LOG_REGISTRY = {
  metafields_change: new Set(['update', 'rejected']),
};

const isRegisteredLogValue = (tool, type) => !!LOG_REGISTRY[tool]?.has(type);

// UPSERT على (source_tool, tool, type) — صف واحد لكل قيمة، hits بيعدّ.
const LOG_ALERT_SQL = `
  INSERT INTO log_value_alerts
    (source_tool, tool, type, first_seen, last_seen, hits,
     worker_version, sample_order_name, sample_employee, sample_notes)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(source_tool, tool, type) DO UPDATE SET
    last_seen         = excluded.last_seen,
    hits              = log_value_alerts.hits + excluded.hits,
    worker_version    = excluded.worker_version,
    sample_order_name = excluded.sample_order_name,
    sample_employee   = excluded.sample_employee,
    sample_notes      = excluded.sample_notes,
    status            = CASE WHEN log_value_alerts.status = 'ignored'
                             THEN 'ignored' ELSE 'open' END
`;

// فشل التنبيه ممنوع يأثر على أي حاجة — try/catch صامت. بتجمّع التكرار جوّه
// نفس الدفعة في صف واحد (hits) قبل ما تكتب.
async function noteUnregisteredLogValues(db, entries) {
  const byPair = new Map();
  for (const e of entries) {
    const key = `${e.tool}\u0000${e.type}`;
    const acc = byPair.get(key);
    if (acc) { acc.hits++; continue; }
    byPair.set(key, { entry: e, hits: 1 });
  }
  const now = new Date().toISOString();
  for (const { entry, hits } of byPair.values()) {
    try {
      await db.prepare(LOG_ALERT_SQL).bind(
        SOURCE_TOOL, entry.tool ?? '(بدون tool)', entry.type ?? '(بدون type)',
        now, now, hits, WORKER_VERSION ?? null,
        entry.orderName ?? null, entry.employee ?? null,
        entry.notes ? String(entry.notes).slice(0, 200) : null,
      ).run();
    } catch (e) { /* متعمّد: التنبيه فهرس، وفشله أهون من تعطيل الأداة */ }
  }
}

// ══════════════════════════════════════════════════════════════
// §SHARED — copy verbatim from references/shared-functions.md — never modify
// ══════════════════════════════════════════════════════════════

async function writeLog(db, entry) {
  const unregistered = !isRegisteredLogValue(entry.tool, entry.type);
  const extra = unregistered
    ? { ...(entry.extra || {}), _unregistered: true }
    : entry.extra;

  await db.prepare(`
    INSERT INTO logs
      (timestamp, tool, type, employee, order_id, order_name,
       sku, product_title, delta, value_before, value_after, notes, extra)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    entry.timestamp    ?? new Date().toISOString(),
    entry.tool,
    entry.type,
    entry.employee     ?? null,
    entry.orderId      ?? null,
    entry.orderName    ?? null,
    entry.sku          ?? null,
    entry.productTitle ?? null,
    entry.delta        ?? null,
    entry.valueBefore  ?? null,
    entry.valueAfter   ?? null,
    entry.notes        ?? null,
    extra ? JSON.stringify(extra) : null
  ).run();

  // بعد الكتابة، مش قبلها — ومفيش رفض كتابة أبدًا على قيمة غير مسجّلة.
  if (unregistered) await noteUnregisteredLogValues(db, [entry]);
}

const LOG_EXPORT_MAX = 2000;

// ⚠️ **امتداد موثّق على §SHARED** — `results` و`machines` مش في نسخة المهارة،
//    وهما مضافين هنا بنفس الشكل اللي في سكانرَي بوسطة بالحرف. السبب إن
//    الواجهة بتعرض الفلترين دول، و**Worker بيتجاهل فلتر في صمت** معناه إن
//    الجدول بيقول إنه مفلتر وهو مش مفلتر — وده أسوأ من فلتر مش موجود.
//    ⛔ أي نسخ من المهارة فوق الكتلة دي بيشيل الفلترين من غير أي خطأ.
function buildLogFilterSQL(select, {
  tool      = null, sourceTool = null,
  employee  = null, employees = null,
  type      = null, types     = null,
  results   = null, machines  = null,
  search    = null,
  dateFrom  = null, dateTo    = null,
} = {}) {
  let sql = `${select} FROM logs WHERE type NOT IN ('login','logout')`;
  const b = [];

  const emps = Array.isArray(employees) && employees.length ? employees : (employee ? [employee] : []);
  const typs = Array.isArray(types)     && types.length     ? types     : (type     ? [type]     : []);

  if (tool) { sql += ' AND tool = ?'; b.push(tool); }
  // 🔴 **الفلتر ده مش اختياري** — `metafields_change` سجل مشترك بين تلات أدوات،
  //    ومن غيره تاب السجل بتاع الأداة دي بيعرض صفوف سكانرَي بوسطة كمان.
  //    ⚠️ والقيمة **مش من العميل** — `logParamsFrom` بتحطها ثابتة.
  if (sourceTool) {
    sql += ` AND json_extract(extra, '$.sourceTool') = ?`; b.push(sourceTool);
  }
  if (emps.length) {
    sql += ` AND employee IN (${emps.map(() => '?').join(',')})`; b.push(...emps);
  }
  if (typs.length) {
    sql += ` AND type IN (${typs.map(() => '?').join(',')})`; b.push(...typs);
  }
  const ress = Array.isArray(results)  && results.length  ? results  : [];
  const machs = Array.isArray(machines) && machines.length ? machines : [];
  if (ress.length) {
    sql += ` AND json_extract(extra, '$.result') IN (${ress.map(() => '?').join(',')})`; b.push(...ress);
  }
  if (machs.length) {
    sql += ` AND json_extract(extra, '$.machine') IN (${machs.map(() => '?').join(',')})`; b.push(...machs);
  }
  if (search) {
    sql += ' AND (order_name LIKE ? OR notes LIKE ?)';
    b.push(`%${search}%`, `%${search}%`);
  }
  if (dateFrom) { sql += ' AND substr(timestamp, 1, 10) >= ?'; b.push(dateFrom); }
  if (dateTo)   { sql += ' AND substr(timestamp, 1, 10) <= ?'; b.push(dateTo); }

  return { sql, b };
}

const LOG_SORT_COLUMNS = {
  date: 'timestamp', time: 'timestamp', employee: 'employee', orderName: 'order_name',
  machine: `json_extract(extra, '$.machine')`, result: `json_extract(extra, '$.result')`,
};

function orderByClause(sortBy, sortDir) {
  const col = LOG_SORT_COLUMNS[String(sortBy || '')] || 'timestamp';
  const dir = String(sortDir || '').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  // 🔴 كاسر تعادل إلزامي: من غيره صفوف نفس القيمة بترتيب عشوائي بين الصفحات.
  return col === 'timestamp' ? ` ORDER BY timestamp ${dir}`
                             : ` ORDER BY ${col} ${dir}, timestamp DESC`;
}

async function getLogs(db, { limit = 100, offset = 0, sortBy, sortDir, ...filters } = {}) {
  const { sql, b } = buildLogFilterSQL('SELECT *', filters);
  const q = sql + orderByClause(sortBy, sortDir) + ' LIMIT ? OFFSET ?';
  return (await db.prepare(q)
    .bind(...b, Math.min(limit, 100), Math.max(offset, 0)).all()).results;
}

async function getLogsCount(db, filters = {}) {
  const { sql, b } = buildLogFilterSQL('SELECT COUNT(*) as total', filters);
  const row = await db.prepare(sql).bind(...b).first();
  return row?.total ?? 0;
}

async function getLogsExport(db, filters = {}) {
  const { sql, b } = buildLogFilterSQL('SELECT *', filters);
  const q = sql + ' ORDER BY timestamp DESC LIMIT ?';
  return (await db.prepare(q).bind(...b, LOG_EXPORT_MAX).all()).results;
}

function logParamsFrom(url, tool, sourceTool) {
  const csv = (k) => (url.searchParams.get(k) || '')
    .split(',').map(s => s.trim()).filter(Boolean);
  const employees = csv('employees'), types = csv('types');
  const results = csv('results'), machines = csv('machines');
  return {
    tool,
    // ⚠️ ثابتة من الكود — ممنوع تيجي من الـ query string، وإلا أي طلب معاه
    //    السر يقدر يقرا سجل أداة تانية على نفس الـ `tool`.
    sourceTool,
    employees: employees.length ? employees : null,
    employee:  url.searchParams.get('employee') || null,
    types:     types.length ? types : null,
    type:      url.searchParams.get('type')     || null,
    results:   results.length  ? results  : null,
    machines:  machines.length ? machines : null,
    search:    url.searchParams.get('search')   || null,
    dateFrom:  url.searchParams.get('dateFrom') || null,
    dateTo:    url.searchParams.get('dateTo')   || null,
  };
}

// ══════════════════════════════════════════════════════════════
// §SHOPIFY
// ══════════════════════════════════════════════════════════════
// 🔴 **retry/backoff — نفس انضباط `shopifyGQL` بالحرف (قرار أحمد 19-09-2026 ·
//    §٨② في `docs/query-cost-experiment.md` بريبو الهب).** كانت محاولة واحدة
//    بس (`if (!resp.ok) throw`)، بينما `shopifyGQL` عندها ٣ محاولات وbackoff.
//    السبب: الخمس Workers (الطابعة · التغليف · تسليمات بوسطة · تسليمات
//    المكتب · استلام المرتجعات) بتشارك **نفس الـ Custom App** — قرار ثابت
//    (تكلفة إدارة Custom App لكل Worker مش عملية). لما الشاشة الرئيسية بتحمّل
//    الخمس طوابير بالتوازي، الخمسة بيطلبوا توكن OAuth **متزامن** على نفس الـ
//    App، وفشل ٤٢٩ لحظي عابر (زحمة) كان بيتحوّل فورًا لفشل كامل بدل ما يتعافى.
//    ⚠️ **مش بديل عن §٨① (تفريق التوقيت في `index.html`)** — ده تصحيح عام
//    للستاك كله، والاتنين مع بعض هما اللي بيقللوا التزامن الفعلي.
// كاش قصير للتوكن في ذاكرة الـ isolate — بدل نداء OAuth لكل أوردر (مهم في «إضافة الكل»).
// التوكن بيعيش ٢٤ ساعة عند شوبيفاي، والكاش ١٠ دقايق بس. لو شوبيفاي رجّعت 401 بيتمسح (شوف shopifyGQL).
const TOKEN_TTL_MS = 10 * 60 * 1000;
let _tokenCache = null;   // { token, at }
async function getAccessToken(env) {
  if (_tokenCache && Date.now() - _tokenCache.at < TOKEN_TTL_MS) return _tokenCache.token;
  const token = await fetchAccessToken(env);
  _tokenCache = { token, at: Date.now() };
  return token;
}
// ⚠️ اسم الثابت مقصود (⑯ ②) — وصفة الجرد W-oauth-no-retry بتدوّر عليه بالاسم، لأن
//    MAX_ATTEMPTS بتاعة shopifyGQL في نفس الملف. القيمة والسلوك زي ما هما.
const OAUTH_MAX_ATTEMPTS = 3;
async function fetchAccessToken(env) {
  let lastErr = null;

  for (let attempt = 1; attempt <= OAUTH_MAX_ATTEMPTS; attempt++) {
    let resp, text;
    try {
      resp = await fetch(
        `https://${env.SHOP_DOMAIN}/admin/oauth/access_token`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id:     env.CLIENT_ID,
            client_secret: env.CLIENT_SECRET,
            grant_type:    'client_credentials',
          }),
        }
      );
      text = await resp.text();
    } catch (e) {
      lastErr = new Error(`OAuth: فشل الاتصال بشوبيفاي — ${e.message}`);
      if (attempt < OAUTH_MAX_ATTEMPTS) { await new Promise(r => setTimeout(r, 400 * attempt)); continue; }
      throw lastErr;
    }

    if (!resp.ok) {
      // 🔴 نفس التصنيف اللي في `shopifyGQL`: ٤٢٩ (زحمة على الـ Custom App)
      //    و٥xx (عطل مؤقت من شوبيفاي) بيتعاد المحاولة عليهم، غير كده رمي فوري.
      const retriable = resp.status === 429 || resp.status >= 500;
      lastErr = new Error(`OAuth failed: ${resp.status} — ${text.slice(0, 180)}`);
      if (retriable && attempt < OAUTH_MAX_ATTEMPTS) { await new Promise(r => setTimeout(r, 700 * attempt)); continue; }
      throw lastErr;
    }

    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error(`OAuth: رد شوبيفاي مش JSON صالح — ${text.slice(0, 180)}`); }
    if (!data.access_token) throw new Error('No access_token in response');
    return data.access_token;
  }
  throw lastErr || new Error('OAuth: فشل غير معروف');
}

// ─── §SHOPIFY::shopifyGQL — العقد الإلزامي، منسوخة كما هي ───
// أي فشل بيترمي: ① شبكة ② HTTP status ③ رد مش JSON ④ data.errors ⑤ data فاضية.
// ⚠️ ④ هو الخطير: ميوتيشن بتترفض على مستوى الحقل بترجّع {"errors":[…],"data":null}
//    و`userErrors` بتبقى `[]` — كود بيفحص `userErrors` بس بيقرا ده **نجاح**.
// 🔴 **`_lastThrottle`/`_lastQueryCost` بيتحدّثوا من آخر نداء بس — مش من نداء
//    `diag` نفسه.** لو `diag` اتنادى قبل أي استعلام تاني في نفس الـ isolate،
//    القيمة بتفضل `null`. مش عطل — الـ isolate ممكن يتصفّر في أي وقت
//    (Cloudflare)، فمفيش ضمان إن أي نداءين متتاليين واقعين على نفس الـ isolate.
let _lastThrottle = null;    // بيتعرض في diag — الاقتراب من السقف مابيبانش غير بانفجار دفعة
// 🟡 **إضافة v1.3.0 — قياس تكلفة الاستعلام الحقيقية لتجربة إعادة هيكلة §QUEUE.**
//    `throttleStatus` بيقول الرصيد المتبقي، **مش** تكلفة النداء نفسه.
//    `actualQueryCost` هو اللي بيتاكل من الرصيد فعليًا لكل نداء — وهو الرقم
//    اللي المقارنة قبل/بعد التجربة مبنية عليه. التفاصيل الكاملة في
//    `docs/query-cost-experiment.md` بريبو `Warehouse-Operations-Center`.
let _lastQueryCost = null;   // { op, requested, actual } — آخر نداء بس، نفس تحفّظ _lastThrottle فوق
async function shopifyGQL(env, token, query, variables = {}, opName = 'shopify', costLog = null) {
  const MAX_ATTEMPTS = 3;
  let lastErr = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let resp, text;
    try {
      resp = await fetch(`https://${env.SHOP_DOMAIN}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
        body:    JSON.stringify({ query, variables }),
      });
      text = await resp.text();
    } catch (e) {
      lastErr = new Error(`${opName}: فشل الاتصال بشوبيفاي — ${e.message}`);
      if (attempt < MAX_ATTEMPTS) { await new Promise(r => setTimeout(r, 400 * attempt)); continue; }
      throw lastErr;
    }

    if (!resp.ok) {
      if (resp.status === 401) _tokenCache = null;   // التوكن اتبطل — الطلب الجاي ياخد توكن جديد
      const retriable = resp.status === 429 || resp.status >= 500;
      lastErr = new Error(`${opName}: شوبيفاي ردّت HTTP ${resp.status} — ${text.slice(0, 180)}`);
      if (retriable && attempt < MAX_ATTEMPTS) { await new Promise(r => setTimeout(r, 700 * attempt)); continue; }
      throw lastErr;
    }

    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error(`${opName}: رد شوبيفاي مش JSON صالح — ${text.slice(0, 180)}`); }

    if (Array.isArray(data.errors) && data.errors.length) {
      const codes = data.errors.map(e => e?.extensions?.code).filter(Boolean);
      lastErr = new Error(
        `${opName}: ${data.errors.map(e => e.message).join(' | ')}` +
        (codes.length ? ` [${codes.join(',')}]` : '')
      );
      if (codes.includes('THROTTLED') && attempt < MAX_ATTEMPTS) {
        await new Promise(r => setTimeout(r, 1200 * attempt)); continue;
      }
      throw lastErr;
    }

    if (!data.data) throw new Error(`${opName}: رد شوبيفاي بدون data — ${text.slice(0, 180)}`);
    // 🔴 **تلات قيم منفصلة في `extensions.cost` — مش رقم واحد:**
    //    `requestedQueryCost` = السقف النظري قبل التنفيذ · `actualQueryCost` =
    //    اللي اتاكل فعليًا من الرصيد بعد أي تقليم · `throttleStatus` = الرصيد
    //    المتبقي بعده. أي قياس أو مقارنة لازم يكون على `actualQueryCost` —
    //    هو الرقم الحقيقي، مش سقف نظري ومش رصيد متبقي.
    if (data.extensions?.cost) {
      const c = data.extensions.cost;
      if (c.throttleStatus) _lastThrottle = c.throttleStatus;
      _lastQueryCost = { op: opName, requested: c.requestedQueryCost ?? null, actual: c.actualQueryCost ?? null };
      if (costLog) costLog.push({ op: opName, requested: c.requestedQueryCost ?? null, actual: c.actualQueryCost ?? null });
    }
    return data;
  }
  throw lastErr || new Error(`${opName}: فشل غير معروف`);
}

// ─── §DIAG::shopifyApp — سطرين إلزاميين في `?action=diag` (Step 5A ⑨) ───
// ① أنهي Custom App الـ Worker واخد منه صلاحياته ② الإصدار المطلوب ↔ اللي شوبيفاي نفّذت بيه فعلًا.
// مستقلة بنداءها: مابتحتاجش تعديل في `shopifyGQL`، ومابترميش — الفشل سطر أحمر لوحده.
async function diagShopifyApp(env, token, apiVersion) {
  const A = 'تطبيق شوبيفاي (Custom App)', V = 'شوبيفاي API version';
  try {
    const resp = await fetch(`https://${env.SHOP_DOMAIN}/admin/api/${apiVersion}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query: '{ currentAppInstallation { app { title apiKey } } }' }),
    });
    const served = resp.headers.get('X-Shopify-API-Version');
    const version = {
      ok: served === apiVersion, label: V,
      detail: served
        ? `المطلوب ${apiVersion} · الفعلي ${served}` + (served === apiVersion ? '' : ' — الأداة شغّالة على إصدار غير المكتوب في الكود')
        : `المطلوب ${apiVersion} · شوبيفاي ما رجّعتش الهيدر X-Shopify-API-Version`,
    };
    const data = await resp.json().catch(() => null);
    const app = data?.data?.currentAppInstallation?.app;
    const why = data?.errors?.map?.(e => e.message).join(' | ') || `HTTP ${resp.status}`;
    return [
      { ok: !!app?.title, label: A, detail: app?.title ? `${app.title} · Client ID ${app.apiKey}` : `تعذّر — ${why}` },
      version,
    ];
  } catch (e) {
    return [{ ok: false, label: A, detail: e.message }, { ok: false, label: V, detail: `المطلوب ${apiVersion} · ${e.message}` }];
  }
}

// ─── §HELPERS::assertEnv ───
const ENV_REQUIRED = { shopify: ['SHOP_DOMAIN', 'CLIENT_ID', 'CLIENT_SECRET'] };
function assertEnv(env, ...groups) {
  const missing = [];
  for (const g of groups) {
    for (const key of (ENV_REQUIRED[g] || [])) {
      if (env[key] === undefined || env[key] === null || String(env[key]).trim() === '') missing.push(key);
    }
  }
  if (!env.DB) missing.push('DB (D1 binding)');
  if (missing.length) {
    throw new Error(
      `متغيرات ناقصة في الـ Worker: ${missing.join('، ')} — ضِفها من ` +
      `Dashboard → Settings → Variables ثم Promote النسخة. (شغّل ?action=diag)`
    );
  }
}


// ══════════════════════════════════════════════════════════════
// §QUEUE — طابور «جاهز للرجوع للمخزن»
// ══════════════════════════════════════════════════════════════
//
// 🔴 **`package_whereabouts_s1`/`_s2` لسه مش قابلين للفلترة في `query`** —
//    مقاس (١٠٬٠٠٠ صف — 15-09-2026)، والفلتر عليهم بيتجاهَل في صمت ويرجّع
//    المتجر كله (ومن API `2026-10` بيرجّع **خطأ** بدل ما يتجاهل). وتفعيل Filtering على التعريف
//    مقفول (٥ تعريفات بس للأوردرات). **الحل من v1.13.0: تاج `in_OFFICE_S1`/`in_OFFICE_S2`** — تاجات الأوردر
//    قابلة للفلترة بلا حد (§CONSTANTS::office-tag). قبله كان الطابور بيمسح تاريخ `Returned`/`Cancelled` كله
//    على تمريرتين (راجع `docs/query-cost-experiment.md` بريبو الهب — تاريخي).
//
// 🔴 **التاج مسرّع للبحث بس — الميتافيلد هو الحقيقة:** الفلتر الاحتياطي (`splitReturnedQueue`/`splitEditedQueue`)
//    بيتأكد إن العهدة على الماكينة الصح = `Office` فعلاً، وأي اختلاف بيرجع في `mismatches`.
// ⚠️ **والرد للواجهة نفس عقد `shapeOrder`** — `ecoWarehouseGate`/`ecoWarehouseQueue` في `shared/gates.js`
//    لسه **المصدر الوحيد** للأهلية في الواجهة (الزون · المندوب · الحالة · التغليف · العهدة) وبتتطبّق على الرد.
//    الـ Worker بيفلتر: التاج (في الاستعلام) + المندوب مش بوسطة (المرتجعات بس) + العهدة `Office` (احتياطي).
//
// 🔴 **بس الحارس الحقيقي على الكتابة في `?action=scan` تحت** — حارس في الواجهة
//    بس **مش حارس** (`ecommoda-order-lifecycle` §1.5): تاب مفتوح من ساعة
//    والأوردر اتغيّرت حالته في الوقت ده كان هيعدّي. `scan` بيقرا الأوردر
//    **حيًا** وقت الضغطة، بغض النظر عن أي فلترة حصلت في الطابور.

// 🔴 **جزء الحقول واحد** — الطابور والسكان بيقروا **نفس** المجموعة بالحرف.
//    بناء الاستعلام التاني بـ`.replace()` على نص الأول كان بيفشل **في صمت**
//    لو مسافة اتغيّرت، فالحقول بتتعرّف مرة واحدة هنا وبتتركّب في التلاتة.
// 🔴 **`updatedAt` مش موجود هنا عن قصد — واتشال بقرار أحمد 19-09-2026.**
//    كان بيتجاب وبيتعرض في عمودين («آخر تحديث» · «الوقت منذ آخر تحديث»)،
//    و**كان تقريب مش تسجيل**: شوبيفاي مالهاش حقل بيقول «الطرد رجع إمتى»،
//    و`updatedAt` بيتحرّك مع **أي** تعديل — تاج · تعديل بند · وحتى كتابة
//    الميتافيلد بتاعتنا إحنا. النتيجة الواقعية إن عملية جماعية واحدة كانت
//    بتخلّي صفوف كتير تقول نفس التاريخ بالظبط، فالعمود بيتقري **سجل رجوع**
//    وهو مش كده.
//    ⛔ ممنوع يترجع كحقل ولا كعمود إلا لما يبقى فيه **تسجيل حقيقي** لوقت
//       الرجوع (ميتافيلد بتكتبه الأداة دي نفسها وقت السكانة مثلاً).
// 🔴 **v1.6.0 (قرار أحمد 22-10-2026): الطابور بقى بعمود «العنوان» بدل «العميل»
//    و«تاريخ الأوردر».** فـ`shippingAddress` بقى بيجيب أجزاء العنوان
//    (`address1`/`address2`/`city`/`province`) بدل اسم العميل، و`createdAt`
//    اتشال من الاستعلام ومن `shapeOrder` (مفيش مستهلك ليه).
const ORDER_FIELDS = `
  id
  legacyResourceId
  name
  cancelledAt
  displayFulfillmentStatus
  currentSubtotalLineItemsQuantity
  currentTotalPriceSet { shopMoney { amount } }
  shippingAddress { address1 address2 city province }
  zone:    metafield(namespace: "custom", key: "zone") { value }
  courier: metafield(namespace: "custom", key: "courier") { value }
  s1:      metafield(namespace: "custom", key: "manual_status") { value }
  s2:      metafield(namespace: "custom", key: "status_2_r_e") { value }
  p1:      metafield(namespace: "custom", key: "s1_packing_date_time") { value }
  p2:      metafield(namespace: "custom", key: "s2_packing_date_time") { value }
  pb1:     metafield(namespace: "custom", key: "s1_packed_by") { value }
  pb2:     metafield(namespace: "custom", key: "s2_packed_by") { value }
  w1:      metafield(namespace: "custom", key: "package_whereabouts_s1") { value }
  w2:      metafield(namespace: "custom", key: "package_whereabouts_s2") { value }
`;

// ─── §QUEUE::QUEUE_QUERY — استعلام الطابور الواحد: كل `ORDER_FIELDS` + `tags` ───
// `tags` هنا (مش في `ORDER_FIELDS`) عشان فلتر الأمان يعرف **من الداتا الطازة** لو تاج المكتب لسه على
// الأوردر — فهرس بحث شوبيفاي بيتأخر ثواني، لكن `tags` المرجّعة طازة.
const QUEUE_QUERY = `
query WarehouseQueue($q: String!, $after: String, $n: Int!) {
  orders(first: $n, query: $q, sortKey: CREATED_AT, reverse: true, after: $after) {
    nodes { ${ORDER_FIELDS} tags }
    pageInfo { hasNextPage endCursor }
  }
}`;

// 🔴 **استعلامين بالتاج — ده كل اللي الطابور بيسأل عنه** (التاج بيقفل نطاق الاستعلام، والحالة بتحدد التاب):
//    · المرتجعات: S1 `Returned`/`Cancelled` · S2 `Returned`، **والمندوب مش بوسطة** (قرار أحمد 03-12-2026 —
//      `-courier:'Bosta'` بيشمل الأوردرات اللي مالهاش مندوب مسجّل، ومقيس حيًا). ⛔ الزون **مش** في الاستعلام:
//      `ecoWarehouseGate` هي المصدر الوحيد للزون في الواجهة.
//    · المعدّلة: S1 `Confirmed`/`Confirmed + Edit` · S2 `Confirmed + EXCHANGE` — **من غير مندوب**: الاستعلام
//      مشترك لتابَي «أوردرات معدّلة» و«تحويل بوسطة» (التاني مندوبه بوسطة)، والتقسيم في `ecoEditedGate`.
// ⚠️ `status:cancelled` (الملغي على شوبيفاي من غير `manual_status`) **مش** داخل الطابور بقرار أحمد.
const QUEUE_Q_RETURNED =
  `((tag:${OFFICE_TAG.s1} AND (metafields.custom.manual_status:'${S1_STATUS.RETURNED}' OR metafields.custom.manual_status:'${S1_STATUS.CANCELLED}'))` +
  ` OR (tag:${OFFICE_TAG.s2} AND metafields.custom.status_2_r_e:'${S2_STATUS.RETURNED}'))` +
  ` AND -metafields.custom.courier:'${COURIER_BOSTA}'`;
const QUEUE_Q_EDITED =
  `(tag:${OFFICE_TAG.s1} AND (metafields.custom.manual_status:'${S1_STATUS.CONFIRMED}' OR metafields.custom.manual_status:'${S1_STATUS.CONFIRMED_EDIT}'))` +
  ` OR (tag:${OFFICE_TAG.s2} AND metafields.custom.status_2_r_e:'${S2_STATUS.CONFIRMED_EXCHANGE}')`;

// ─── §QUEUE::tag helpers + mismatch row ───
function hasOfficeTag(node, machine) {
  const want = OFFICE_TAG[machine].toLowerCase();
  return (node.tags || []).some(t => String(t).toLowerCase() === want);
}
// 🔴 صف «عليه تاج المكتب والعهدة مش Office» — بيرجع في `mismatches` والواجهة بتنبّه بيه بالاسم.
function mismatchRow(node, machine, wa) {
  return {
    orderId: node.legacyResourceId || (node.id ? String(node.id).split('/').pop() : null),
    orderName: node.name,
    machine: machineLabel(machine),
    tag: OFFICE_TAG[machine],
    whereabouts: wa || null,
    reason: 'tag_without_office',
    message: `عليه تاج ${OFFICE_TAG[machine]} والعهدة ${wa ? `«${wa}»` : 'مش مسجّلة'} مش ${WA_VALUES.OFFICE}`,
  };
}

// ─── §QUEUE::shapeOrder — شكل واحد للطابور وللسكان ───
// ⚠️ الشكل ده **عقد مع الواجهة**: `wocWarehouseGate` في الـ shell بتقرا
//    المفاتيح دي بالاسم. تغيير اسم مفتاح هنا = الطابور يرجع فاضي **بلا أي
//    خطأ**.
// 🔴 «العنوان» في الطابور: سطر واحد — الشارع ثم المدينة ثم المحافظة. الفاضي `null`
//    (الواجهة بتعرض `—`) مش نص فاضي.
function formatAddress(a) {
  if (!a) return null;
  const txt = [a.address1, a.address2, a.city, a.province]
    .map(x => String(x || '').trim()).filter(Boolean).join('، ');
  return txt || null;
}

function shapeOrder(o) {
  return {
    orderId:   o.legacyResourceId || (o.id ? String(o.id).split('/').pop() : null),
    orderGid:  o.id,
    orderName: o.name,
    cancelledAt: o.cancelledAt || null,
    fulfillment: o.displayFulfillmentStatus || null,
    address:   formatAddress(o.shippingAddress),
    itemsQty:  o.currentSubtotalLineItemsQuantity ?? null,
    total:     o.currentTotalPriceSet?.shopMoney?.amount ?? null,
    zone:      o.zone?.value    || null,
    courier:   o.courier?.value || null,
    s1:        o.s1?.value      || null,
    s2:        o.s2?.value      || null,
    packedAtS1: o.p1?.value     || null,
    packedAtS2: o.p2?.value     || null,
    packedByS1: o.pb1?.value    || null,
    packedByS2: o.pb2?.value    || null,
    whereaboutsS1: o.w1?.value  || null,
    whereaboutsS2: o.w2?.value  || null,
  };
}

async function fetchStep1Page(env, token, q, opName, costLog, query, pageSize, maxPages) {
  const out = [];
  let after = null, pages = 0, truncated = false;
  while (pages < maxPages) {
    const data = await shopifyGQL(env, token, query,
      { q, after, n: pageSize }, opName, costLog);
    const conn = data.data?.orders;
    if (!conn) throw new Error(`${opName}: رد شوبيفاي بلا \`orders\``);
    out.push(...(conn.nodes || []));
    pages++;
    if (!conn.pageInfo?.hasNextPage) { after = null; break; }
    after = conn.pageInfo.endCursor;
    if (pages >= maxPages) truncated = true;
  }
  return { nodes: out, truncated, pages, op: opName };
}

// ─── §QUEUE::S2-CYCLE — اتشال (v1.14.2 · قرار أحمد 05-12-2026) ───
// نوع دورة S2 («استبدال» ولا «استرجاع») ما بقاش بيتقرا من شوبيفاي: كان استعلام منفصل تقيل
// (`agreements` ≈ 129 للأوردر) لعمود عرض بس. الواجهة بتكتب «استبدال/استرجاع» بدون تمييز.
// ⚠️ **استثناء مقصود** من `ecommoda-order-lifecycle` قاعدة ٨ (مصدر النوع = دفتر المبيعات) — القرار لأحمد.
// ⛔ ممنوع نرجّعه بتخمين من `exchangeLineItems`: «غير معروف» أصدق من «استرجاع» تخمين.
const gidNum = gid => Number(String(gid).split('/').pop());
const byTimeThenId = (ta, tb, a, b) => String(ta).localeCompare(String(tb)) || (gidNum(a.id) - gidNum(b.id));

// ─── §QUEUE::splitReturnedQueue — الفلتر الاحتياطي + الفرز، من غير أي نداء ───
// 🔴 **الماكينة بنفس أولوية `ecoWarehouseGate` بالحرف:** S1 لو الحالة `Returned`/`Cancelled` أو الأوردر ملغي
//    (`cancelledAt`)، وإلا S2 لو `Returned`. أي اختلاف هنا بيخلّي أوردر يتفحص بعهدة غلط **بلا أي خطأ**.
// 🔴 **فلتر الأمان (قرار أحمد 03-12-2026):** العهدة على الماكينة دي لازم تكون `Office` فعلاً — التاج مسرّع
//    للبحث بس. أوردر ماكينته عليها تاج المكتب والعهدة مش `Office` بيتشال من الطابور ويرجع في `mismatches`.
//    ⚠️ لو تاج الماكينة **مش** موجود (الأوردر جه من تاج الماكينة التانية) بيتسيب بلا إنذار — نفس سلوك
//    `mergeStep1` القديم.
// 🔴 مصدر واحد لاختيار الماكينة — الطابور و`get_office_pieces` (§PIECES) بيعدّوا منه (درس R1).
function returnedMachineOf(n) {
  const s1 = n.s1?.value || '', s2 = n.s2?.value || '';
  return (S1_ELIGIBLE.has(s1) || n.cancelledAt) ? 's1' : (S2_ELIGIBLE.has(s2) ? 's2' : null);
}
function editedMachineOf(n) {
  const s1 = n.s1?.value || '', s2 = n.s2?.value || '';
  return S1_EDITED.has(s1) ? 's1' : (S2_EDITED.has(s2) ? 's2' : null);
}
function splitReturnedQueue(nodes) {
  const seen = new Set(), rows = [], mismatches = [];
  for (const n of nodes) {
    const id = n.legacyResourceId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const machine = returnedMachineOf(n);
    if (!machine) continue;
    const wa = machine === 's1' ? n.w1?.value : n.w2?.value;
    if (wa === WA_VALUES.OFFICE) { rows.push(shapeOrder(n)); continue; }
    if (hasOfficeTag(n, machine)) mismatches.push(mismatchRow(n, machine, wa));
  }
  return { rows, mismatches };
}

function queueCostOf(costLog, prefix, detail) {
  const mine = costLog.filter(c => c.op.startsWith(prefix));
  const sum = k => mine.reduce((s, c) => s + (c[k] || 0), 0);
  return { calls: mine.length, pageSize: QUEUE_PAGE_SIZE, requestedTotal: sum('requested'), actualTotal: sum('actual'),
           detail: detail.map(r => ({ op: r.op, pages: r.pages, truncated: r.truncated })) };
}

// ─── §QUEUE::handleReadyQueue ───
// 🔴 **v1.13.0: استعلام واحد بالتاج بكل الحقول** (`QUEUE_Q_RETURNED`) — الشرح الكامل في §CONSTANTS::office-tag.
//    قبل كده: ٣ استعلامات بالحالة على ~١٨٬٥٠٠ أوردر في آخر ٢٥٠ يوم + تمريرة تفاصيل (أطول سلسلة ٤٩ صفحة).
// ⚠️ **الرد للواجهة زي ما هو** (نفس `shapeOrder`) + `mismatches` + `queryMode: 'tag'`. و`ordersSince` بقى
//    `null` (النافذة اتشالت) — الواجهة بتعرضه من الرد، فالسطر بيختفي لوحده.
// ⚠️ مفيش استعلام لنوع دورة S2 (اتشال v1.14.2) — صفوف S2 بتنزل بلا `s2Cycle` والواجهة بتكتب «استبدال/استرجاع».
async function handleReadyQueue(env, request) {
  assertEnv(env, 'shopify');
  const token = await getAccessToken(env);
  const costLog = [];

  const page = await fetchStep1Page(env, token, QUEUE_Q_RETURNED, 'warehouseQueue', costLog,
                                    QUEUE_QUERY, QUEUE_PAGE_SIZE, QUEUE_MAX_PAGES);
  const { rows, mismatches } = splitReturnedQueue(page.nodes);

  return json({
    ok: true,
    orders: rows,
    mismatches,
    truncated: page.truncated,
    ordersSince: null,
    queryMode: 'tag',
    fetchedAt: new Date().toISOString(),
    queryCost: { ...queueCostOf(costLog, 'warehouseQueue', [page]), candidates: rows.length, mismatches: mismatches.length },
  }, 200, request);
}

// ══════════════════════════════════════════════════════════════
// §EDITED — طابور «أوردرات معدّلة» + «تحويل بوسطة» (v1.10.0 · طلب أحمد 25-10-2026 · بالتاج من v1.13.0)
// ══════════════════════════════════════════════════════════════
// 🔴 **استعلام واحد مشترك للتابين** — المصدر واحد (حالات عابرة: `Confirmed` · `Confirmed + Edit` ·
//    S2 `Confirmed + EXCHANGE`)، والفرق (المندوب/الزون) فلتر عرض في `ecoEditedGate` بالهب. استعلامين
//    كانوا هيضاعفوا تكلفة شوبيفاي لنفس الرد. ⛔ ومنفصل عن `get_ready_to_warehouse` بقرار: دمجهم بيربط فشلهم
//    وبيخلط `truncated`.
// ⚠️ **من v1.13.0 الاستعلام بالتاج** (`QUEUE_Q_EDITED`) وبكل الحقول من أول نداء — من غير مندوب (التابين
//    مختلفين فيه، والتقسيم في الواجهة).
// ⚠️ **فلتر `query` على الميتافيلد ممكن يلقط أكتر من المطلوب** (مثلاً `WhatsApp-Confirmed`) — فبنفلتر
//    بالقيمة الحرفية في الكود (`S1_EDITED`/`S2_EDITED`)، والاستعلام بس بيضيّق النطاق.
// ⚠️ **والعهدة `Office` بس في الطابور** (نفس قرار المرتجعات) — فلتر عرض، `evaluateEdited` بيقبل الباقي.

// أولوية الماكينة زي `evaluateEdited`: S1 الأول، وإلا S2. الملغي/المرتجع مستبعَد (شغل تاب المرتجعات).
// 🔴 فلتر الأمان زي `splitReturnedQueue`: العهدة لازم `Office` فعلاً، واللي عليه التاج والعهدة غير كده
//    بيرجع في `mismatches`.
function splitEditedQueue(nodes) {
  const seen = new Set(), rows = [], mismatches = [];
  for (const n of nodes) {
    const id = n.legacyResourceId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (n.cancelledAt) continue;
    const machine = editedMachineOf(n);
    if (!machine) continue;
    const wa = machine === 's1' ? n.w1?.value : n.w2?.value;
    if (wa !== WA_VALUES.OFFICE) {
      if (hasOfficeTag(n, machine)) mismatches.push(mismatchRow(n, machine, wa));
      continue;
    }
    const packed = machine === 's1' ? n.p1?.value : n.p2?.value;
    if (!packed) continue;
    rows.push(shapeOrder(n));
  }
  return { rows, mismatches };
}

async function handleEditedQueue(env, request) {
  assertEnv(env, 'shopify');
  const token = await getAccessToken(env);
  const costLog = [];

  const page = await fetchStep1Page(env, token, QUEUE_Q_EDITED, 'editedQueue', costLog,
                                    QUEUE_QUERY, QUEUE_PAGE_SIZE, QUEUE_MAX_PAGES);
  const { rows, mismatches } = splitEditedQueue(page.nodes);

  return json({
    ok: true,
    orders: rows,
    mismatches,
    truncated: page.truncated,
    ordersSince: null,
    queryMode: 'tag',
    fetchedAt: new Date().toISOString(),
    queryCost: { ...queueCostOf(costLog, 'editedQueue', [page]), candidates: rows.length, mismatches: mismatches.length },
  }, 200, request);
}

// ══════════════════════════════════════════════════════════════
// §CHECK — «فحص تطابق تاج المكتب» (v1.13.0 · طلب أحمد 03-12-2026) — قراءة بحتة
// ══════════════════════════════════════════════════════════════
// 🔴 **ليه موجود:** الاستعلام بالتاج مايقدرش يلقط الاتجاه الخطير — عهدة `Office` والتاج **ناقص** (الطرد
//    بيختفي من الطابور في صمت). الفحص ده بيمسح **بالطريقة القديمة** (الحالة) ويقارن العهدة بالتاج:
//    · `missingTag` 🔴 عهدة `Office` على الماكينة والتاج ناقص — اللي مختفي من الطابور.
//    · `staleTag`   🟡 تاج موجود والعهدة مش `Office` — تاج بقى زيادة (مثلًا تعديل يدوي من الأدمن).
//    وبيلقط كمان أي تعديل يدوي على الميتافيلد أو التاج.
// ⚠️ **تقيل عن قصد** (ثواني طويلة — نفس بطء الاستعلام القديم) وبيشتغل **بضغطة يدوية بس**، مش مع فتح
//    الصفحة. قراءة بحتة: صفر كتابة على شوبيفاي وصفر صف في D1، والتصليح بإيد الموظف من الأدمن.
// ⚠️ سلاسل بتتجاب مع بعض (٦ بالحالة + ٢ بالتاج). لو ظهر `THROTTLED` أعد المحاولة بعد دقيقة.
const CHECK_QUERY = `
query OfficeTagCheck($q: String!, $after: String, $n: Int!) {
  orders(first: $n, query: $q, sortKey: CREATED_AT, reverse: true, after: $after) {
    nodes {
      id legacyResourceId name cancelledAt tags
      s1: metafield(namespace: "custom", key: "manual_status") { value }
      s2: metafield(namespace: "custom", key: "status_2_r_e") { value }
      w1: metafield(namespace: "custom", key: "package_whereabouts_s1") { value }
      w2: metafield(namespace: "custom", key: "package_whereabouts_s2") { value }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;
const CHECK_LIST_MAX = 1000;   // حارس حجم الرد — الاقتطاع بيتعلن

async function handleCheckOfficeTags(env, request, url) {
  assertEnv(env, 'shopify');
  const token = await getAccessToken(env);
  const costLog = [];

  // `since=YYYY-MM-DD` اختياري يضيّق سلاسل الحالة — الافتراضي بلا أرضية (الفحص لازم يشوف كل حاجة).
  const sinceRaw = String(url.searchParams.get('since') || '').trim();
  const since = /^\d{4}-\d{2}-\d{2}$/.test(sinceRaw) ? sinceRaw : null;
  const floor = since ? ` AND created_at:>=${since}` : '';
  const ms = (k, v) => `metafields.custom.${k}:'${v}'${floor}`;

  // kind: returned | edited — بيحدد أولوية الماكينة (نفس البوابتين بالحرف)
  const statusChains = [
    { op: 'check_s1Returned',  kind: 'returned', q: ms('manual_status', S1_STATUS.RETURNED) },
    { op: 'check_s1Cancelled', kind: 'returned', q: ms('manual_status', S1_STATUS.CANCELLED) },
    { op: 'check_s2Returned',  kind: 'returned', q: ms('status_2_r_e', S2_STATUS.RETURNED) },
    { op: 'check_s1Confirmed', kind: 'edited',   q: ms('manual_status', S1_STATUS.CONFIRMED) },
    { op: 'check_s1Edit',      kind: 'edited',   q: ms('manual_status', S1_STATUS.CONFIRMED_EDIT) },
    { op: 'check_s2Exchange',  kind: 'edited',   q: ms('status_2_r_e', S2_STATUS.CONFIRMED_EXCHANGE) },
  ];
  const tagChains = [
    { op: 'check_tagS1', machine: 's1', q: `tag:${OFFICE_TAG.s1}` },
    { op: 'check_tagS2', machine: 's2', q: `tag:${OFFICE_TAG.s2}` },
  ];
  const run = c => fetchStep1Page(env, token, c.q, c.op, costLog, CHECK_QUERY, CHECK_PAGE_SIZE, CHECK_MAX_PAGES);
  const results = await Promise.all([...statusChains, ...tagChains].map(run));
  const statusRes = results.slice(0, statusChains.length);
  const tagRes    = results.slice(statusChains.length);

  const missingTag = [], staleTag = [];
  const seenMissing = new Set(), seenStale = new Set();
  const row = (n, machine, wa, why) => ({
    orderId: n.legacyResourceId || String(n.id || '').split('/').pop(), orderName: n.name,
    machine: machineLabel(machine), tag: OFFICE_TAG[machine], whereabouts: wa || null,
    s1: n.s1?.value || null, s2: n.s2?.value || null, why,
  });

  // 🔴 ① عهدة Office والتاج ناقص — بنفس أولوية البوابتين
  statusChains.forEach((c, i) => {
    for (const n of statusRes[i].nodes) {
      const s1 = n.s1?.value || '', s2 = n.s2?.value || '';
      let machine = null;
      if (c.kind === 'returned') {
        machine = (S1_ELIGIBLE.has(s1) || n.cancelledAt) ? 's1' : (S2_ELIGIBLE.has(s2) ? 's2' : null);
      } else {
        if (n.cancelledAt || S1_ELIGIBLE.has(s1)) continue;   // شغل تاب المرتجعات
        machine = S1_EDITED.has(s1) ? 's1' : (S2_EDITED.has(s2) ? 's2' : null);
      }
      if (!machine) continue;
      const wa = machine === 's1' ? n.w1?.value : n.w2?.value;
      if (wa !== WA_VALUES.OFFICE || hasOfficeTag(n, machine)) continue;
      const key = `${n.legacyResourceId}:${machine}`;
      if (seenMissing.has(key)) continue;
      seenMissing.add(key);
      missingTag.push(row(n, machine, wa, 'عهدة Office والتاج ناقص — الطرد مش هيظهر في الطابور'));
    }
  });

  // 🟡 ② تاج موجود والعهدة مش Office
  tagChains.forEach((c, i) => {
    for (const n of tagRes[i].nodes) {
      const wa = c.machine === 's1' ? n.w1?.value : n.w2?.value;
      if (wa === WA_VALUES.OFFICE) continue;
      const key = `${n.legacyResourceId}:${c.machine}`;
      if (seenStale.has(key)) continue;
      seenStale.add(key);
      staleTag.push(row(n, c.machine, wa, wa === WA_VALUES.WAREHOUSE
        ? 'العهدة «Warehouse» والتاج لسه موجود — شيله'
        : `التاج موجود والعهدة ${wa ? `«${wa}»` : 'مش مسجّلة'} مش Office`));
    }
  });

  const all = [...statusRes, ...tagRes];
  const sum = k => costLog.reduce((s, c) => s + (c[k] || 0), 0);
  const truncated = all.some(r => r.truncated);
  return json({
    ok: true,
    checkedAt: new Date().toISOString(),
    since,
    summary: {
      missingTag: missingTag.length, staleTag: staleTag.length,
      ordersScanned: all.reduce((s, r) => s + r.nodes.length, 0),
      taggedS1: tagRes[0].nodes.length, taggedS2: tagRes[1].nodes.length,
    },
    missingTag: missingTag.slice(0, CHECK_LIST_MAX),
    staleTag:   staleTag.slice(0, CHECK_LIST_MAX),
    listTruncated: missingTag.length > CHECK_LIST_MAX || staleTag.length > CHECK_LIST_MAX,
    truncated,
    queryCost: { calls: costLog.length, pageSize: CHECK_PAGE_SIZE, requestedTotal: sum('requested'), actualTotal: sum('actual'),
                 detail: all.map(r => ({ op: r.op, pages: r.pages, truncated: r.truncated })) },
  }, 200, request);
}

// ══════════════════════════════════════════════════════════════
// §SCAN — سكان باركود الأوردر → كتابة `Warehouse`
// ══════════════════════════════════════════════════════════════

// ─── §SCAN::queries — مبنية من نفس `ORDER_FIELDS` ───
const ORDER_BY_ID_QUERY   = `query OrderById($id: ID!) { order(id: $id) { ${ORDER_FIELDS} } }`;
const ORDER_BY_NAME_QUERY = `query OrderByName($q: String!) { orders(first: 5, query: $q) { nodes { ${ORDER_FIELDS} } } }`;

// ─── §SCAN::resolveOrder ───
// 🔴 **باركود الفاتورة بيشفّر الـ ID الرقمي** (١٠ خانات فأكتر)، واسم الأوردر
//    ٥ خانات. الرقم الطويل بيتقرا **قراءة بمفتاح**، والقصير **بحث**.
// ⚠️ والبحث بالاسم **بحث مش قراءة** (`shopify-graphql-helper`): `name:#5362`
//    بيطابق `#53621` كمان. المطابقة التامة على الاسم الراجع **إلزامية** —
//    من غيرها الأداة بتكتب `Warehouse` على **أوردر تاني**.
// withItems=true: بيجيب قطع الطرد في نفس القراءة (بيرجّع `node` الخام جنب `order`).
async function resolveOrder(env, token, code, costLog = null, withItems = false) {
  const raw    = String(code || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!digits) return { order: null, reason: 'الباركود ما فيهوش أرقام — اسكنه تاني' };

  if (digits.length >= 10) {
    const data = await shopifyGQL(env, token, withItems ? ORDER_WITH_ITEMS_QUERY : ORDER_BY_ID_QUERY,
      { id: `gid://shopify/Order/${digits}` }, withItems ? 'orderWithItems' : 'orderById', costLog);
    const node = data.data?.order;
    if (!node) return { order: null, reason: `مفيش أوردر على شوبيفاي بالرقم ${digits}` };
    return { order: shapeOrder(node), node };
  }

  const wanted = `#${digits}`;
  const data   = await shopifyGQL(env, token, ORDER_BY_NAME_QUERY,
    { q: `name:${wanted}` }, 'orderByName', costLog);
  const nodes  = data.data?.orders?.nodes || [];
  const hit    = nodes.find(n => n.name === wanted);
  if (!hit) {
    return { order: null, reason: nodes.length
      ? `الأوردر ${wanted} مش موجود — البحث رجّع ${nodes.length} أوردر تاني، ومحدش منهم مطابق`
      : `الأوردر ${wanted} مش موجود على شوبيفاي` };
  }
  if (withItems) {   // البحث بالاسم خفيف، وبعد ما نلاقي الأوردر نقراه بالـ ID ومعاه القطع
    const full = await shopifyGQL(env, token, ORDER_WITH_ITEMS_QUERY, { id: hit.id }, 'orderWithItems', costLog);
    const node = full.data?.order;
    if (!node) return { order: null, reason: `الأوردر ${wanted} مارجعش من شوبيفاي` };
    return { order: shapeOrder(node), node };
  }
  return { order: shapeOrder(hit), node: hit };
}

// ─── §SCAN::evaluate — الحكم، وهو **المرجع** ───
// بيرجّع { level, machine, code, message, warnings[] }:
//   blocked  → مفيش كتابة خالص · الشاشة حمرا بالسبب
//   already  → العهدة **هي المستهدفة أصلاً** — مفيش حاجة كانت مطلوبة
//              (`ecommoda-constants` §12: ⛔ ممنوع تتعدّ فشل وممنوع تاخد لون تحذير)
//   warn     → فيه شغل بس محتاج مراجعة — بيكمّل **بإقرار** (`ack`)
//   ok       → يتكتب على طول
//
// 🔴 **الترتيب هنا مقلوب عن أداة المكتب عن قصد.** هناك الإلغاء أول حارس
//    بيرفض؛ هنا الإلغاء **شرط أهلية**، فالترتيب بيبدأ بالنطاق (بوسطة/زون)
//    وبعده الحالة. ⛔ أي نسخ لحارس الإلغاء من هناك بيقفل الأداة دي بالكامل.
function evaluate(o, mode = MODE.RETURNED) {
  if (mode !== MODE.RETURNED) return evaluateEdited(o, mode);
  const warnings = [];

  // ① خارج النطاق — بوسطة
  // ⚠️ الفحص على المندوب **والزون** مع بعض: المندوب حقيقة متسجّلة عن الشحن،
  //    والزون قرار توجيه.
  if (o.courier === COURIER_BOSTA || o.zone === 'Other_Regions') {
    return { level: 'blocked', code: 'bosta', machine: null,
      message: 'الأوردر ده بيتشحن مع بوسطة — مرتجعات بوسطة ليها أداتها '
             + '(«قسم مرتجعات بوسطة»)، وعهدة الطرد مابتتسجّلش على شحنات بوسطة' };
  }
  if (!ZONE_IN_SCOPE.has(o.zone || '')) {
    return { level: 'blocked', code: zoneBlockCode(o.zone), machine: null,
      message: `الزون «${o.zone || 'فاضي'}» مش من نطاق الأداة — النطاق: قاهرة+جيزة أو شو روم` };
  }

  // ② الماكينة — الحالة المؤهلة هي `Returned` أو `Cancelled`
  // 🔴 S1 الأول (زي أداة المكتب بالحرف)، و S2 بعده. الأوردر اللي الاتنين
  //    فيه مؤهلين حالة شاذة — بيتسجّل على S1 **بإقرار**، مش بيترفض.
  // ⚠️ و`cancelledAt` (الإلغاء على شوبيفاي نفسها) **مؤهل زي `Cancelled`
  //    بالظبط** — الطرد راجع سواء الإلغاء اتكتب في الميتافيلد ولا لأ.
  //    ودي الحالة اللي **مش في الطابور** (فوق في §QUEUE)، فلو اترفضت هنا
  //    كمان بقى مالهاش أي طريق خالص.
  const s1Eligible = S1_ELIGIBLE.has(o.s1 || '') || !!o.cancelledAt;
  const s2Eligible = S2_ELIGIBLE.has(o.s2 || '');

  let machine = null;
  if (s1Eligible)      machine = 's1';
  else if (s2Eligible) machine = 's2';

  if (!machine) {
    return { level: 'blocked', code: 'status', machine: null,
      message: `الأوردر ده لا مرتجع ولا ملغي (S1 = ${o.s1 || '—'} · S2 = ${o.s2 || '—'}) — `
             + 'الطرد ده مش راجع للمخزن' };
  }

  // ③ متغلّف فعلاً — **وقت تغليف الشحنة الأصلية (S1)** على الماكينتين
  // 🔴 **v1.6.0 — قرار أحمد 22-10-2026:** الشرط كان بيفحص `s2_packing_date_time`
  //    على صف S2، فكل **استرجاع خالص** (`#53764`) كان بيترفض بـ«مفيش طرد يرجع»
  //    — مع إن الطرد الراجع هو الشحنة الأصلية اللي اتغلّفت وخرجت، ومفيش طرد S2
  //    اتغلّف أصلاً. فحص `s2_…` صح في أداة المكتب (الطرد الخارج)، **غلط هنا**
  //    (الطرد الراجع). التفاصيل في `packedAtOf` فوق.
  // ⚠️ **ومعنى الشرط هنا أقوى من هناك:** أوردر اتلغى قبل ما يتغلّف **مفيهوش طرد
  //    أصلاً** — مفيش حاجة ترجع على الرف، والمنتجات ما خرجتش من مكانها.
  // ⚠️ وتسلسل S2 راجع والشحنة الأصلية مش `Delivered` لسه بيطلع تحذير تحت (⑤).
  if (!packedAtOf(o)) {
    return { level: 'blocked', code: 'not_packed', machine,
      message: machine === 's1'
        ? 'الأوردر ده ما اتغلّفش أصلاً — مفيش طرد يرجع، والمنتجات ما خرجتش من مكانها'
        : 'الشحنة الأصلية ما اتغلّفتش — مفيش وقت تغليف (S1) مسجّل، فمفيش طرد يرجع' };
  }

  // ④ العهدة الحالية
  // 🔴 **مقلوبة عن أداة المكتب.** هناك `Office` = خلاص متعمل و`Courier` = رفض؛
  //    هنا `Warehouse` = خلاص متعمل، و**`Office` و`Courier` هما الحالتان
  //    الطبيعيتان** — الطرد راجع من المكتب أو من إيد المندوب.
  const cur = machine === 's1' ? o.whereaboutsS1 : o.whereaboutsS2;
  if (cur === WA_VALUES.WAREHOUSE) {
    return { level: 'already', code: 'already_warehouse', machine,
      message: 'الطرد ده مسجّل في المخزن خلاص — مفيش حاجة كانت مطلوبة' };
  }
  if (cur && !isKnownWhereabouts(machine, cur)) {
    // Rule 13 — قيمة بره قايمة الاختيار: **بلّغ عنها، متحركهاش في صمت**
    warnings.push(`عهدة الطرد فيها قيمة غير معروفة: «${cur}»`);
  }

  // ⑤ الحالات الشاذة — بتتسكن، بس **بإقرار**
  if (s1Eligible && s2Eligible) {
    warnings.push('الشحنة الأصلية ودورة الاستبدال/الاسترجاع **الاتنين** مرتجعين/ملغيين — '
                + 'هنسجّل على الشحنة الأصلية (S1). لو الطرد اللي في إيدك بتاع الاستبدال، اسأل الأول.');
  }
  // ⚠️ طرد S2 راجع والشحنة الأصلية لسه مش `Delivered` = تسلسل غير متوقّع.
  //    مش رفض — الطرد في إيد الموظف فعلاً — بس لازم يتقال.
  if (machine === 's2' && o.s1 !== S1_STATUS.DELIVERED) {
    warnings.push(`دورة الاستبدال/الاسترجاع مرتجعة بينما الشحنة الأصلية `
                + `(S1 = ${o.s1 || '—'}) لسه مش Delivered — راجع حالة الأوردر`);
  }
  const S1_KNOWN = new Set(Object.values(S1_STATUS));
  const S2_KNOWN = new Set(Object.values(S2_STATUS));
  if (o.s1 && !S1_KNOWN.has(o.s1)) warnings.push(`حالة S1 «${o.s1}» مش من القايمة المعتمدة`);
  if (o.s2 && !S2_KNOWN.has(o.s2)) warnings.push(`حالة S2 «${o.s2}» مش من القايمة المعتمدة`);

  if (warnings.length) {
    return { level: 'warn', code: 'anomaly', machine, warnings,
      message: 'الأوردر مؤهل، بس فيه حاجة محتاجة مراجعة قبل التسجيل' };
  }
  return { level: 'ok', code: 'ok', machine, warnings: [] };
}

// ─── §EDITED::evaluate — الحكم في تابَي «أوردرات معدّلة» و«تحويل بوسطة» (v1.10.0) ───
// 🔴 نفس هيكل `evaluate` بالظبط، بس الحالة المؤهلة `Confirmed`/`Confirmed + Edit` (S1) و
//    `Confirmed + EXCHANGE` (S2)، **والملغي مرفوض** (ده شغل تاب المرتجعات)، والتغليف بميتافيلد
//    الماكينة. ⛔ نفس الشروط في `ecoEditedGate` (`shared/gates.js` بالهب) في نفس التمريرة (درس R1).
function evaluateEdited(o, mode) {
  const warnings = [];
  const bostaTab = mode === MODE.EDITED_BOSTA;
  const isBosta  = o.courier === COURIER_BOSTA;

  // ① النطاق — بوسطة / الزون
  if (bostaTab) {
    if (!isBosta)
      return { level: 'blocked', code: 'not_bosta', machine: null, mode,
        message: `المندوب «${o.courier || 'فاضي'}» مش Bosta — الأوردر ده مكانه تاب «أوردرات معدّلة»` };
    if (o.zone !== BOSTA_ZONE)
      return { level: 'blocked', code: 'zone', machine: null, mode,
        message: `الزون «${o.zone || 'فاضي'}» مش ${BOSTA_ZONE} — تاب «تحويل بوسطة» للأوردرات اللي زونها اتحوّل لبوسطة` };
  } else {
    if (isBosta || o.zone === BOSTA_ZONE)
      return { level: 'blocked', code: 'bosta', machine: null, mode,
        message: 'الأوردر ده بوسطة — مكانه تاب «تحويل بوسطة»' };
    if (!ZONE_IN_SCOPE.has(o.zone || ''))
      return { level: 'blocked', code: zoneBlockCode(o.zone), machine: null, mode,
        message: `الزون «${o.zone || 'فاضي'}» مش من نطاق الأداة — النطاق: قاهرة+جيزة أو شو روم` };
  }

  // ② الملغي — شغل تاب «مرتجعات + لواغي»
  if (o.cancelledAt || S1_ELIGIBLE.has(o.s1 || ''))
    return { level: 'blocked', code: 'cancelled', machine: null, mode,
      message: 'الأوردر ده ملغي أو مرتجع — مكانه تاب «مرتجعات + لواغي»' };

  // ③ الماكينة — S1 الأول
  const s1Eligible = S1_EDITED.has(o.s1 || '');
  const s2Eligible = S2_EDITED.has(o.s2 || '');
  const machine = s1Eligible ? 's1' : (s2Eligible ? 's2' : null);
  if (!machine)
    return { level: 'blocked', code: 'status', machine: null, mode,
      message: `الأوردر ده مش معدّل (S1 = ${o.s1 || '—'} · S2 = ${o.s2 || '—'}) — `
             + 'المطلوب Confirmed / Confirmed + Edit (S1) أو Confirmed + EXCHANGE (S2)' };

  // ④ متغلّف فعلاً — بميتافيلد الماكينة بتاعتها (الطرد الخارج)
  if (!(machine === 's1' ? o.packedAtS1 : o.packedAtS2))
    return { level: 'blocked', code: 'not_packed', machine, mode,
      message: 'الأوردر ده ما اتغلّفش — مفيش طرد في المكتب يرجع' };

  // ⑤ العهدة الحالية
  const cur = machine === 's1' ? o.whereaboutsS1 : o.whereaboutsS2;
  if (cur === WA_VALUES.WAREHOUSE)
    return { level: 'already', code: 'already_warehouse', machine, mode,
      message: 'الطرد ده مسجّل في المخزن خلاص — مفيش حاجة كانت مطلوبة' };
  if (cur && !isKnownWhereabouts(machine, cur))
    warnings.push(`عهدة الطرد فيها قيمة غير معروفة: «${cur}»`);

  // ⑥ الحالات الشاذة — بإقرار
  if (s1Eligible && s2Eligible)
    warnings.push('الشحنة الأصلية ودورة الاستبدال **الاتنين** معدّلين — هنسجّل على الشحنة الأصلية (S1). '
                + 'لو الطرد اللي في إيدك بتاع الاستبدال، اسأل الأول.');
  const S1_KNOWN = new Set(Object.values(S1_STATUS));
  const S2_KNOWN = new Set(Object.values(S2_STATUS));
  if (o.s1 && !S1_KNOWN.has(o.s1)) warnings.push(`حالة S1 «${o.s1}» مش من القايمة المعتمدة`);
  if (o.s2 && !S2_KNOWN.has(o.s2)) warnings.push(`حالة S2 «${o.s2}» مش من القايمة المعتمدة`);

  if (warnings.length)
    return { level: 'warn', code: 'anomaly', machine, mode, warnings,
      message: 'الأوردر مؤهل، بس فيه حاجة محتاجة مراجعة قبل التسجيل' };
  return { level: 'ok', code: 'ok', machine, mode, warnings: [] };
}

// ─── §SCAN::writeWhereabouts ───
// التلات فحوصات (worker-builder Step 5A ②): top-level (جوّه `shopifyGQL`) →
// `userErrors` → **تأكيد الـ payload**. الفحص التالت هو اللي بيتنسى:
// `userErrors: []` معناها «مفيش اعتراض»، مش «اتنفّذت».
const SET_MF = `
mutation SetWhereabouts($mf: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $mf) {
    metafields { key value namespace }
    userErrors { field message code }
  }
}`;

async function writeWhereabouts(env, token, orderGid, machine) {
  const key  = WA_KEY[machine];
  const data = await shopifyGQL(env, token, SET_MF, {
    mf: [{ ownerId: orderGid, namespace: 'custom', key, type: WA_TYPE, value: WA_TARGET }],
  }, 'metafieldsSet');

  const res  = data.data?.metafieldsSet;
  const errs = res?.userErrors || [];
  if (errs.length) throw new Error('metafieldsSet: ' + errs.map(e => e.message).join(' | '));

  const wrote = (res?.metafields || []).find(m => m.key === key);
  if (!wrote) throw new Error('metafieldsSet: شوبيفاي ما أكدتش الكتابة (مفيش ميتافيلد راجع)');
  if (wrote.value !== WA_TARGET)
    throw new Error(`metafieldsSet: القيمة الراجعة «${wrote.value}» مش «${WA_TARGET}»`);
  return wrote.value;
}

// ─── §SCAN::removeOfficeTag — شيل تاج المكتب بعد ما `Warehouse` تنجح (v1.13.0 · قرار أحمد 03-12-2026) ───
// 🔴 **القاعدة:** `in_OFFICE_Sx` ⟺ `package_whereabouts_sx = Office` — الأداة دي هي اللي بتشيل التاج لما
//    بتكتب `Warehouse`، **بعد** ما الكتابة تنجح (مش قبلها: التاج اللي اتشال والعهدة لسه `Office` = الطرد
//    يختفي من الطابور في صمت، وهو الاتجاه الخطير). ⛔ `writeWhereabouts` هي **الدالة الوحيدة** اللي بتكتب
//    `Warehouse` — فمفيش مسار بيكتب من غير ما يمرّ بالشيل.
// ⚠️ بتشيل تاج **الماكينة دي بس** — لو الأوردر عليه التاجين، تاج الماكينة التانية بيفضل.
// ⚠️ `tagsRemove` على تاج مش موجود **مابترميش** — فمفيش حاجة تتفحص قبل.
// ⚠️ **مابترميش أبدًا** — العهدة اتكتبت فعلاً، فالفشل `warning` ظاهر (`untagWarning`) مش `error`، ومسجّل في
//    D1 (`extra.officeTag`). ومفيش شيل على مسار `already` (الأوردر أصلاً `Warehouse`، مفيش كتابة).
const TAGS_REMOVE = `
mutation RemoveOfficeTag($id: ID!, $tags: [String!]!) {
  tagsRemove(id: $id, tags: $tags) {
    node { id }
    userErrors { field message }
  }
}`;

const TAG_ATTEMPTS = 2;   // v1.14.0 — نفس `Order-Status-Updater` (package-whereabouts §8.1)
async function removeOfficeTag(env, token, orderGid, machine) {
  const tag = OFFICE_TAG[machine];
  let lastErr = null;
  for (let attempt = 1; attempt <= TAG_ATTEMPTS; attempt++) {
    try {
      const data = await shopifyGQL(env, token, TAGS_REMOVE, { id: orderGid, tags: [tag] }, 'tagsRemove');
      const res  = data.data?.tagsRemove;
      const errs = res?.userErrors || [];
      if (errs.length) throw new Error(errs.map(e => e.message).join(' | '));
      if (!res?.node?.id) throw new Error('شوبيفاي ما أكدتش الشيل (مفيش node راجع)');
      return { ok: true, tag, attempts: attempt };
    } catch (e) { lastErr = String(e?.message || e).slice(0, 200); }
  }
  return { ok: false, tag, attempts: TAG_ATTEMPTS, error: lastErr };
}
function untagWarning(u) {
  return `العهدة اتكتبت «في المخزن» لكن تاج ${u.tag} ما اتشالش (${u.error}) — شيله من الأدمن، وإلا هيظهر في «فحص التاج»`;
}
function officeTagExtra(u) {
  return u ? { tag: u.tag, removed: u.ok, attempts: u.attempts, ...(u.ok ? {} : { error: u.error }) } : undefined;
}

// ─── §SCAN::handleScan ───
// 🔴 **قاعدة عدم الضياع (worker-builder ⑭): كل سكانة بتسيب صف واحد بالظبط** —
//    يا `update` يا `rejected`. صفر صفوف = سؤال «الأوردر ده اتسكن ولا لأ؟»
//    مالوش إجابة بعد ما الشاشة تتقفل.
//    ⚠️ **الاستثناء الوحيد:** حالة `needs_ack` — مفيش قرار اتاخد لسه، والسكانة
//       **هتكمّل** بصف كامل بعد الإقرار. صف هنا كان هيبقى صفّين لسكانة واحدة.
async function handleScan(env, request) {
  const body = await request.json().catch(() => ({}));
  const code     = String(body.code || '').trim();
  const employee = body.employee ? String(body.employee) : null;
  const ack      = body.ack === true;
  const mode     = parseMode(body);

  if (!code) return json({ ok: false, error: 'مفيش باركود في الطلب' }, 400, request);

  assertEnv(env, 'shopify');
  const token = await getAccessToken(env);

  const { order, reason } = await resolveOrder(env, token, code);

  // ① الأوردر نفسه مش موجود — صف رفض باسم اللي اتسكن (مفيش orderName)
  if (!order) {
    const logged = await safeLog(env, {
      tool: TOOL_NAME, type: 'rejected', employee,
      notes: reason,
      extra: { sourceTool: SOURCE_TOOL, result: 'rejected', stage: 'lookup',
               code: 'not_found', scanned: code, mode },
    });
    return json({ ok: true, result: 'rejected', code: 'not_found',
      message: reason, scanned: code, ...logged }, 200, request);
  }

  const v = evaluate(order, mode);

  // ② محتاج إقرار ولسه ما اقرّش — مفيش كتابة ومفيش صف
  if (v.level === 'warn' && !ack) {
    return json({ ok: true, result: 'needs_ack', code: v.code,
      message: v.message, warnings: v.warnings || [], machine: v.machine,
      order }, 200, request);
  }

  // ③ مرفوض / خلاص متعمل — صف بلا أي لمسة على شوبيفاي
  if (v.level === 'blocked' || v.level === 'already') {
    const result = v.level === 'already' ? 'already' : 'rejected';
    // 🔴 v1.14.0 (Rule 17 · §8.1): `already` = العهدة `Warehouse` أصلاً، فأي تاج `in_OFFICE_Sx` باقي = زيادة
    //    (أداة تانية كتبت `Warehouse` وسابته). الشيل idempotent وآمن (تاج زيادة هو الاتجاه الآمن) — فبنشيله.
    //    مفيش كتابة ميتافيلد هنا، فالنتيجة تفضل `already`، وفشل الشيل أثر في D1 + `officeTag` في الرد.
    const officeTag = v.level === 'already' ? await removeOfficeTag(env, token, order.orderGid, v.machine) : null;
    const logged = await safeLog(env, {
      tool: TOOL_NAME, type: 'rejected', employee,
      orderId: order.orderId, orderName: order.orderName,
      valueBefore: currentWhereabouts(order, v.machine), valueAfter: null,
      notes: v.message,
      extra: { sourceTool: SOURCE_TOOL, result, stage: 'lookup', code: v.code,
               machine: machineLabel(v.machine), mode,
               zone: order.zone, courier: order.courier, s1: order.s1, s2: order.s2,
               officeTag: officeTagExtra(officeTag) },
    });
    return json({ ok: true, result, code: v.code, message: v.message,
      order, machine: v.machine, officeTag: officeTagExtra(officeTag), ...logged }, 200, request);
  }

  // ④ الكتابة
  const before = currentWhereabouts(order, v.machine);
  let wrote = null, error = null;
  try {
    wrote = await writeWhereabouts(env, token, order.orderGid, v.machine);
  } catch (e) { error = e.message; }
  invalidatePiecesCache();   // v1.15.0 — قطع المكتب اتغيّرت (§PIECES)

  // 🔴 v1.13.0 — شيل تاج المكتب بعد نجاح الكتابة (§SCAN::removeOfficeTag). فشله warning مش error.
  const warnings = [...(v.warnings || [])];
  const officeTag = error ? null : await removeOfficeTag(env, token, order.orderGid, v.machine);
  if (officeTag && !officeTag.ok) warnings.push(untagWarning(officeTag));

  const result = error ? 'error' : (warnings.length ? 'warning' : 'success');
  // 🔴 عقد الكاتب (`ecommoda-order-lifecycle` Rule 9 / G-23): صف `update` كتب metafield لازم يشيل
  //    `metafieldKey` + `newValue` + `workerTimestamp` (= عمود `timestamp`). `newValue` = null لو الكتابة فشلت.
  const ts = new Date().toISOString();
  const logged = await safeLog(env, {
    // ⚠️ `update` — القيمة دي **مسجّلة أصلاً** لصف `metafields_change` في
    //    `ecommoda-constants` §7، والفصل بيحصل بـ`extra.sourceTool`. قيمة
    //    `type` جديدة كانت هتفتح بند Rule 7 بلا داعي.
    tool: TOOL_NAME, type: 'update', employee, timestamp: ts,
    orderId: order.orderId, orderName: order.orderName,
    valueBefore: before, valueAfter: error ? null : WA_TARGET,
    notes: error || [MODE_NOTE[mode]].concat(warnings).filter(Boolean).join(' · ') || null,
    extra: {
      sourceTool: SOURCE_TOOL,
      metafieldKey:    WA_KEY[v.machine],
      newValue:        error ? null : WA_TARGET,
      workerTimestamp: ts,
      result, stage: 'write', machine: machineLabel(v.machine), mode,
      zone: order.zone, courier: order.courier, s1: order.s1, s2: order.s2,
      cancelledAt: order.cancelledAt || undefined,
      packedAt: packedAtOf(order, v),
      packedBy: packedByOf(order, v),
      acknowledged: ack || undefined,
      warnings: warnings.length ? warnings : undefined,
      officeTag: officeTagExtra(officeTag),
      cairoDate: cairoDate(),
    },
  });

  return json({
    ok: !error, result, code: error ? 'write_failed' : 'written',
    message: error || null, order, machine: v.machine,
    warnings, valueBefore: before, valueAfter: wrote, ...logged,
  }, 200, request);
}

// 🔴 **وقت التغليف ومين غلّف بيتقروا من S1 على الماكينتين** (v1.6.0 — قرار أحمد
//    22-10-2026). الطرد اللي بيرجع المخزن هو **الشحنة الأصلية** اللي اتغلّفت
//    وخرجت في S1: في دورة S2 (استرجاع/استبدال) القطعة الراجعة هي القديمة، و**في
//    الاسترجاع الخالص مفيش طرد S2 اتغلّف أصلاً** (`s2_packing_date_time` فاضي
//    طبيعي). فحص `s2_…` هنا كان بيرفض كل استرجاع بـ«مفيش طرد يرجع».
// ⚠️ **ده عكس أداة المكتب بالحرف** — هناك الطرد S2 خارج، فهو طرد الاستبدال
//    (`s2_…` صح). ⛔ ممنوع الرجوع لـ`machine === 's1' ? …S1 : …S2` هنا.
// ⚠️ ومش بنفرّق بين استرجاع واستبدال: `exchangeLineItems` الفاضي مش دليل
//    إنها استرجاع (`ecommoda-order-lifecycle` قاعدة ٨).
// ⚠️ **v1.10.0:** في تابَي المعدّلة (`v.mode !== returned`) الطرد **خارج** فالتغليف بميتافيلد
//    الماكينة (`s2_…` لـS2) — عكس المرتجعات. بدون `v` = سلوك المرتجعات بالحرف.
function packedAtOf(o, v)  {
  if (v && v.mode && v.mode !== MODE.RETURNED && v.machine === 's2') return o.packedAtS2 || null;
  return o.packedAtS1 || null;
}
function packedByOf(o, v)  {
  if (v && v.mode && v.mode !== MODE.RETURNED && v.machine === 's2') return o.packedByS2 || null;
  return o.packedByS1 || null;
}

function currentWhereabouts(o, machine) {
  if (!machine) return null;
  return (machine === 's1' ? o.whereaboutsS1 : o.whereaboutsS2) || null;
}
function machineLabel(machine) {
  return machine === 's1' ? 'S1' : machine === 's2' ? 'S2' : null;
}

// ⚠️ فشل D1 **بيبان** — مفيش `.catch(() => {})`. العملية على شوبيفاي حصلت
//    فعلاً، والواجهة لازم تحذّر إن مفيش أثر في السجل.
async function safeLog(env, entry) {
  try { await writeLog(env.DB, entry); return { logged: true }; }
  catch (e) { return { logged: false, logError: e.message }; }
}

// ══════════════════════════════════════════════════════════════
// §RECEIVE — الاستلام قطعة قطعة + دفتر القطع الراجعة (v1.5.0 · طلب أحمد 22-10-2026)
// ══════════════════════════════════════════════════════════════
// 🔴 **الدفتر** = جدول D1 `warehouse_return_items` (التعريف في
//    `schema/warehouse_return_items.sql` في الريبو ده — بيتعمل مرة واحدة من
//    D1 Console). سطر لكل **قطعة** (`unit_index`)، بتلات حالات:
//    `pending` (مستنية الاستلام) · `received` (اتسلّمت للمخزن) · `missing` (ناقصة).
//
// 🔴 **مين بيكتب فيه (عقد — يتعدّل في الريبوهين مع بعض):**
//    ① `partial-delivery-worker` → `pending` لكل قطعة اتشالت (source = partial_delivery).
//       الأوردر بيفضل `Shipped` فعمره ما بيظهر في طابور المحطة — السطر ده هو
//       الأثر الوحيد إن القطعة في المكتب.
//    ② الـ Worker ده → بيقفل سطور ① (`receive_item`)، وبيكتب قطع الأوردرات
//       الكاملة **وقت الاستلام** (`receive_order` · source = order_return).
//       الأوردر الكامل موجود أصلاً في الطابور (§QUEUE)، وقطعه بتتقرا من شوبيفاي.
//
// ⚠️ **`scan` و`get_ready_to_warehouse` ما اتلمسوش** — الصفحة الجديدة بتنادي
//    `order_items` + `receive_order` بدل `scan`، و`scan` فاضل لأي تاب مفتوح على
//    نسخة الصفحة القديمة. الطابور نفس العقد بالحرف.
//
// 🔴 **قطع الطرد مش في `currentQuantity`** — الإلغاء/المرتجع بيصفّرها (مقيس حي
//    22-10-2026 على #61251 · #61404). المصادر الحقيقية (مقيسة كمان):
//    · S1 (ملغي / مرتجع قبل التسليم): `refunds.refundLineItems` بتاع سجل الإلغاء
//      — اللي اتعمل في نفس لحظة `cancelledAt`. القطع اللي اتشالت قبلها بالتسليم
//      الجزئي **مش فيه** (اتشالت قبل الإلغاء)، فمفيش عدّ مرتين.
//    · S2 (مرتجع دورة استرجاع/استبدال): `returnLineItems` في **كل** مرتجعات الطرد
//      (`§RECEIVE::S2-RETURNS` — v1.19.0 · #72011) = **القطع القديمة** الراجعة من
//      العميل (مش قطعة الاستبدال — #60513).
const LEDGER_TABLE        = 'warehouse_return_items';
const LEDGER_SRC_PARTIAL  = 'partial_delivery';
const LEDGER_SRC_ORDER    = 'order_return';
const LEDGER_LIST_MAX     = 2000;                 // حارس — القايمة المستنية عشرات مش آلاف
const CANCEL_REFUND_WINDOW_MS = 10 * 60 * 1000;   // سجل الإلغاء بيتعمل قبل cancelledAt بثانية-اتنين (مقيس)

// استعلام واحد بيجيب الأوردر وقطعه مع بعض (S1 و S2 في نفس الطلب).
// لو صلاحية `read_returns` ناقصة الاستعلام هيفشل بخطأ واضح — `?action=diag` بيقول، وبنصلّح الصلاحية.
const ORDER_ITEMS_FIELDS = `
  lineItems(first: 50) { nodes { id sku name currentQuantity image { url } variant { id barcode image { url } } } }
  refunds {
    createdAt
    refundLineItems(first: 50) { nodes { quantity lineItem { id sku name image { url } variant { id barcode image { url } } } } }
  }
  returns(first: 10) {
    pageInfo { hasNextPage }
    nodes {
      id name status createdAt
      returnLineItems(first: 50) {
        nodes { quantity ... on ReturnLineItem { fulfillmentLineItem { lineItem { id sku name image { url } variant { id barcode image { url } } } } } }
      }
    }
  }
`;
const ORDER_WITH_ITEMS_QUERY = `query OrderWithItems($id: ID!) { order(id: $id) { ${ORDER_FIELDS} ${ORDER_ITEMS_FIELDS} } }`;

// `cycle` = الـ Return اللي القطعة جاية منه (S2 بس) — `cycleKeys` فيها عنصر لكل **وحدة** بترتيب الإضافة.
function addItem(map, li, qty, cycle = null) {
  if (!li?.id || !(qty > 0)) return;
  let cur = map.get(li.id);
  if (!cur) {
    cur = { lineItemId: li.id, sku: li.sku || null, title: li.name || null,
            variantId: li.variant?.id || null, barcode: li.variant?.barcode || null,
            imageUrl: li.image?.url || li.variant?.image?.url || null, qty: 0 };
    map.set(li.id, cur);
  }
  cur.qty += qty;
  if (cycle) for (let i = 0; i < qty; i++) (cur.cycleKeys ||= []).push(cycle);
}

// ─── §RECEIVE::S2-RETURNS — مرتجعات الطرد اللي لسه ما اتستلمتش (v1.19.0 · واقعة #72011) ───
// 🔴 **الطرد الواحد ممكن يشيل أكتر من مرتجع** — `#72011`: مرتجعين بفرق دقيقتين قبل ما الطرد يرجع،
//    والاختيار القديم («الأحدث بس») سجّل قطعة من تلاتة والباقي اختفى من غير أي رسالة.
//    قاعدة ١٥ (`order-lifecycle`: «الأحدث») بتخص **نوع ومرحلة** الدورة، **مش محتوى الطرد**.
// **المحسوب:** كل مرتجع فعّال اتعمل **بعد** آخر استلام رجوع S2 لنفس الأوردر ومش مسجّل في الدفتر.
//    مفيش ولا واحد (إعادة استلام) ← الأحدث زي الأول.
// ⚠️ **اتجاه الخطأ مقصود:** قطعة زيادة (مرتجع قديم ما عدّاش على الأداة) بتبان على الشاشة والموظف
//    بيعلّمها «ناقصة» · قطعة ناقصة من القايمة محدش بيشوفها.
// `live` = المرتجعات الفعّالة مرتّبة بـ(createdAt, id) · `settled` = { since, cycles } من `readS2Settled`.
function pendingS2Returns(live, settled) {
  const since = Date.parse(settled?.since || '');
  const open = live.filter(r => !settled?.cycles?.has(r.id)
    && !(Number.isFinite(since) && Date.parse(r.createdAt) <= since));
  return open.length ? open : live.slice(-1);
}

// «استلام رجوع» = صف كتابة ناجحة من الأداة دي على S2 بـ`mode = returned` (أو من غير mode = `receive_order`).
//    ⛔ مش `edited`/`edited_bosta` (طرد خارج) ولا القطعة السايبة (`looseItem`) — الاتنين مش استلام لمرتجعات الدورة.
// ⚠️ `+tool` / `+type` بيجبروا SQLite على فهرس `order_id` — فهرس `tool` كان هيمسح مئات آلاف الصفوف.
const S2_RECEIPT_WHERE = `+tool = ? AND +type = 'update' AND json_valid(extra)
  AND json_extract(extra,'$.sourceTool') = ? AND json_extract(extra,'$.machine') = 'S2'
  AND json_extract(extra,'$.looseItem') IS NULL AND COALESCE(json_extract(extra,'$.mode'),'returned') = 'returned'
  AND json_extract(extra,'$.result') IN ('success','warning')`;

// بيرجّع Map<orderId, { since, cycles:Set }>. فشل قراءة السجل **بيرمي** — من غيره القايمة ممكن تطلع غلط.
async function readS2Settled(db, orderIds) {
  const ids = orderIds.map(String);
  const out = new Map(ids.map(id => [id, { since: null, cycles: new Set() }]));
  if (!ids.length) return out;
  const receipts = await d1InChunks(db, ph => `SELECT order_id, MAX(timestamp) AS ts FROM logs
    WHERE ${S2_RECEIPT_WHERE} AND order_id IN (${ph}) GROUP BY order_id`, ids, [TOOL_NAME, SOURCE_TOOL]);
  for (const r of receipts) if (out.has(String(r.order_id))) out.get(String(r.order_id)).since = r.ts;
  try {
    const rows = await d1InChunks(db, ph => `SELECT order_id, cycle_key FROM ${LEDGER_TABLE}
      WHERE source = ? AND order_id IN (${ph})`, ids, [LEDGER_SRC_ORDER]);
    for (const r of rows) out.get(String(r.order_id))?.cycles.add(r.cycle_key);
  } catch (e) { if (!/no such table/i.test(String(e?.message || ''))) throw e; }   // الدفتر لسه ما اتعملش
  return out;
}

// ─── §RECEIVE::itemsFromNode — قطع الطرد الفعلية حسب الماكينة (من الأوردر اللي اتقرا خلاص) ───
// بيرجّع { items, cycleKey, itemsSource } — و`items = []` معناه «ما قدرناش
// نحدد القطع» (مش «الطرد فاضي»)، والواجهة بتطلب إقرار صريح قبل الإكمال.
function itemsFromNode(o, machine, settled = null) {
  if (!o) throw new Error('orderItems: الأوردر مارجعش من شوبيفاي');
  const map = new Map();

  if (machine === 's2') {
    // 🔴 v1.14.0: `returns(first: 10)` بيقطع بعد ١٠ دورات من غير خطأ (والترتيب الأقدم أولًا فالأحدث هي الضايعة) —
    //    القطع من دورة غلط أسوأ من «ما قدرناش نحدد»، فالاقتطاع = fail-closed (`items = []` ← تأكيد يدوي).
    if (o.returns?.pageInfo?.hasNextPage) return { items: [], cycleKey: null, itemsSource: 'truncated' };
    const live = (o.returns?.nodes || [])
      .filter(r => r.status !== 'CANCELED' && r.status !== 'DECLINED')
      .sort((a, b) => byTimeThenId(a.createdAt, b.createdAt, a, b));
    if (!live.length) return { items: [], cycleKey: null, itemsSource: 'none' };
    const rets = pendingS2Returns(live, settled);
    for (const r of rets)
      for (const n of (r.returnLineItems?.nodes || []))
        addItem(map, n.fulfillmentLineItem?.lineItem, n.quantity, r.id);
    return { items: [...map.values()], cycleKey: rets[rets.length - 1].id, itemsSource: 'return',
             returns: rets.map(r => ({ id: r.id, name: r.name || null })) };
  }

  // S1
  if (o.cancelledAt) {
    const at = Date.parse(o.cancelledAt);
    for (const rf of (o.refunds || [])) {
      const t = Date.parse(rf.createdAt);
      if (!Number.isFinite(t) || Math.abs(t - at) > CANCEL_REFUND_WINDOW_MS) continue;
      for (const n of (rf.refundLineItems?.nodes || [])) addItem(map, n.lineItem, n.quantity);
    }
    return { items: [...map.values()], cycleKey: 'S1', itemsSource: 'cancel_refund' };
  }
  // الحالة متسجّلة Returned/Cancelled والأوردر مش ملغي على شوبيفاي — القطع لسه
  // في `currentQuantity`.
  for (const li of (o.lineItems?.nodes || [])) addItem(map, li, li.currentQuantity);
  return { items: [...map.values()], cycleKey: 'S1', itemsSource: 'current' };
}

function unitKey(lineItemId, unitIndex) { return `${lineItemId}#${unitIndex}`; }
function expandUnits(items) {
  const out = [];
  for (const it of items) {
    const seen = new Map();   // ترقيم الدفتر **جوه كل مرتجع** (نفس اللي كان هيتكتب لو المرتجع لوحده)
    for (let u = 1; u <= it.qty; u++) {
      const cycleKey = it.cycleKeys?.[u - 1] || null;
      const ledgerIndex = (seen.get(cycleKey) || 0) + 1;
      seen.set(cycleKey, ledgerIndex);
      out.push({ ...it, unitIndex: u, key: unitKey(it.lineItemId, u), cycleKey, ledgerIndex });
    }
  }
  return out;
}

function ledgerMissingMsg(e) {
  return /no such table/i.test(String(e?.message || ''))
    ? `جدول ${LEDGER_TABLE} مش موجود في D1 — شغّل schema/${LEDGER_TABLE}.sql مرة واحدة من D1 Console`
    : String(e?.message || e);
}

// ─── §RECEIVE::handleOrderItems — الخطوة ① بعد سكان باركود الأوردر ───
// 🔴 نفس أحكام `scan` بالحرف (resolveOrder + evaluate)، ونفس صف السجل على
//    الرفض/«خلاص متعمل» — عشان «كل سكانة بتسيب صف» تفضل صحيحة. الفرق إن
//    الحالة السليمة **مابتكتبش** — بترجّع قايمة القطع، والكتابة في `receive_order`.
async function handleOrderItems(env, request) {
  const body = await request.json().catch(() => ({}));
  const code     = String(body.code || '').trim();
  const employee = body.employee ? String(body.employee) : null;
  const ack      = body.ack === true;
  if (parseMode(body) !== MODE.RETURNED)
    return json({ ok: false, error: 'الاستلام قطعة قطعة لتاب المرتجعات بس — التابين التانيين بيستخدموا scan' }, 400, request);
  if (!code) return json({ ok: false, error: 'مفيش باركود في الطلب' }, 400, request);

  assertEnv(env, 'shopify');
  const token = await getAccessToken(env);
  const costLog = [];   // قياس التكلفة الفعلية (actualQueryCost) لكل استعلام — للقياس بس
  const { order, node, reason } = await resolveOrder(env, token, code, costLog, true);

  if (!order) {
    const logged = await safeLog(env, {
      tool: TOOL_NAME, type: 'rejected', employee, notes: reason,
      extra: { sourceTool: SOURCE_TOOL, result: 'rejected', stage: 'lookup', code: 'not_found', scanned: code },
    });
    return json({ ok: true, result: 'rejected', code: 'not_found', message: reason, scanned: code, ...logged }, 200, request);
  }

  const v = evaluate(order);
  if (v.level === 'warn' && !ack) {
    return json({ ok: true, result: 'needs_ack', code: v.code, message: v.message,
      warnings: v.warnings || [], machine: v.machine, order }, 200, request);
  }
  if (v.level === 'blocked' || v.level === 'already') {
    const result = v.level === 'already' ? 'already' : 'rejected';
    const logged = await safeLog(env, {
      tool: TOOL_NAME, type: 'rejected', employee,
      orderId: order.orderId, orderName: order.orderName,
      valueBefore: currentWhereabouts(order, v.machine), valueAfter: null, notes: v.message,
      extra: { sourceTool: SOURCE_TOOL, result, stage: 'lookup', code: v.code, machine: machineLabel(v.machine),
               zone: order.zone, courier: order.courier, s1: order.s1, s2: order.s2 },
    });
    return json({ ok: true, result, code: v.code, message: v.message, order, machine: v.machine, ...logged }, 200, request);
  }

  const settled = v.machine === 's2' ? (await readS2Settled(env.DB, [order.orderId])).get(String(order.orderId)) : null;
  const { items, cycleKey, itemsSource, returns } = itemsFromNode(node, v.machine, settled);
  // تنبيه عرض بس — مابيدخلش `receive_order` (استلام سليم مايتسجّلش `warning`).
  const warnings = [...(v.warnings || [])];
  if ((returns?.length || 0) > 1)
    warnings.push(`الطرد ده عليه ${returns.length} مرتجعات (${returns.map(r => r.name).filter(Boolean).join('، ')}) — القطع تحت مجمّعة منهم كلهم`);
  return json({ ok: true, result: 'items', order, machine: v.machine, warnings,
    items, cycleKey, itemsSource, itemsUnknown: items.length === 0,
    queryCost: { calls: costLog.length, requested: costLog.reduce((t, c) => t + (c.requested || 0), 0),
      actual: costLog.reduce((t, c) => t + (c.actual || 0), 0), detail: costLog } }, 200, request);
}

// 409 = «مفيش كتابة حصلت — راجع وأعد». `error` بيتملّى من `message` عشان أي مستهلك
// بيقرا `error` بس (زي `ecoApi`) يعرض الجملة نفسها مش «HTTP 409».
function conflict409(request, obj) {
  return json({ ...obj, error: obj.error || obj.message }, 409, request);
}

// ─── §RECEIVE::handleReceiveOrder — الخطوة ② بعد سكان كل القطع ───
// الطلب: { code, employee, ack, scanned: [{ key, mode }], missing: [key],
//          missingAck, itemsUnknownAck }
// 🔴 **كل حاجة بتتعاد على قراءة طازجة** (worker-builder ⑩④): الحكم والقطع.
//    أي مفتاح قطعة مش في القايمة الحيّة، أو قطعة مش مغطّية (لا اتسكنت ولا
//    اتعلّمت ناقصة) = 409 **قبل** أي كتابة.
// 🔴 **الترتيب:** عهدة الطرد الأول (الفعل الأساسي — زي `scan` بالحرف)، وبعدها
//    الدفتر (تكميلي — فشله `warning` مش `error`).
async function handleReceiveOrder(env, request) {
  const body = await request.json().catch(() => ({}));
  const code     = String(body.code || '').trim();
  const employee = body.employee ? String(body.employee) : null;
  const ack      = body.ack === true;
  const scanned  = Array.isArray(body.scanned) ? body.scanned : [];
  const missing  = Array.isArray(body.missing) ? body.missing.map(String) : [];
  if (parseMode(body) !== MODE.RETURNED)
    return json({ ok: false, error: 'الاستلام قطعة قطعة لتاب المرتجعات بس — التابين التانيين بيستخدموا scan' }, 400, request);
  if (!code) return json({ ok: false, error: 'مفيش باركود في الطلب' }, 400, request);

  assertEnv(env, 'shopify');
  const token = await getAccessToken(env);
  const { order, node, reason } = await resolveOrder(env, token, code, null, true);
  if (!order) return conflict409(request, { ok: false, result: 'rejected', code: 'not_found', message: reason });

  const v = evaluate(order);
  if (v.level === 'blocked' || v.level === 'already') {
    // الحالة اتغيّرت بين السكانة والإكمال — مفيش كتابة، والواجهة بتعيد السكان.
    // 🔴 v1.14.0: `already` ← شيل أي تاج مكتب زيادة (نفس مبرّر `scan`).
    if (v.level === 'already') await removeOfficeTag(env, token, order.orderGid, v.machine);
    return conflict409(request, { ok: false, result: v.level === 'already' ? 'already' : 'rejected', code: v.code,
      message: v.message, order });
  }
  if (v.level === 'warn' && !ack)
    return conflict409(request, { ok: false, result: 'needs_ack', code: v.code, message: v.message, warnings: v.warnings || [] });

  const settled = v.machine === 's2' ? (await readS2Settled(env.DB, [order.orderId])).get(String(order.orderId)) : null;
  const { items, cycleKey, itemsSource, returns } = itemsFromNode(node, v.machine, settled);
  const units = expandUnits(items);
  const scannedMap = new Map();
  for (const s of scanned) {
    const k = String(s?.key || '');
    scannedMap.set(k, s?.mode === 'manual' ? 'manual' : 'scan');
  }

  if (!units.length) {
    if (body.itemsUnknownAck !== true)
      return conflict409(request, { ok: false, result: 'needs_ack', code: 'items_unknown',
        message: 'ما قدرناش نحدد قطع الطرد من شوبيفاي — أكّد الاستلام يدويًا' });
  } else {
    const valid = new Set(units.map(u => u.key));
    const unknown = [...scannedMap.keys(), ...missing].filter(k => !valid.has(k));
    if (unknown.length)
      return conflict409(request, { ok: false, result: 'stale', code: 'items_changed',
        message: 'قطع الأوردر اتغيّرت على شوبيفاي من وقت السكان — اسكن الأوردر تاني', items });
    const both = missing.filter(k => scannedMap.has(k));
    if (both.length)
      return json({ ok: false, error: 'نفس القطعة اتعلّمت «اتسكنت» و«ناقصة» مع بعض' }, 400, request);
    const uncovered = units.filter(u => !scannedMap.has(u.key) && !missing.includes(u.key));
    if (uncovered.length)
      return conflict409(request, { ok: false, result: 'incomplete', code: 'uncovered',
        message: `فاضل ${uncovered.length} قطعة لا اتسكنت ولا اتعلّمت ناقصة` });
    if (missing.length && body.missingAck !== true)
      return conflict409(request, { ok: false, result: 'needs_ack', code: 'missing_ack',
        message: 'فيه قطع ناقصة — لازم إقرار صريح' });
  }

  // ① الفعل الأساسي — نفس `scan` بالحرف
  const before = currentWhereabouts(order, v.machine);
  let wrote = null, error = null;
  try { wrote = await writeWhereabouts(env, token, order.orderGid, v.machine); }
  catch (e) { error = e.message; }
  invalidatePiecesCache();   // v1.15.0 (§PIECES)

  // ② الدفتر — بعد نجاح الكتابة بس
  const warnings = [...(v.warnings || [])];
  // 🔴 v1.13.0 — شيل تاج المكتب بعد نجاح الكتابة (§SCAN::removeOfficeTag). فشله warning مش error.
  const officeTag = error ? null : await removeOfficeTag(env, token, order.orderGid, v.machine);
  if (officeTag && !officeTag.ok) warnings.push(untagWarning(officeTag));
  let ledger = null;
  const missingUnits = units.filter(u => missing.includes(u.key));
  if (!error && units.length) {
    try {
      const now = new Date().toISOString();
      const stmt = env.DB.prepare(`
        INSERT OR IGNORE INTO ${LEDGER_TABLE}
          (source, cycle_key, order_id, order_name, machine, line_item_id, variant_id, sku, barcode, title,
           unit_index, status, created_at, created_by, received_at, received_by, receive_mode)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      const res = await env.DB.batch(units.map(u => {
        const isMissing = missing.includes(u.key);
        return stmt.bind(LEDGER_SRC_ORDER, u.cycleKey || cycleKey, String(order.orderId), order.orderName,
          machineLabel(v.machine), u.lineItemId, u.variantId, u.sku, u.barcode, u.title, u.ledgerIndex,
          isMissing ? 'missing' : 'received', now, employee,
          isMissing ? null : now, isMissing ? null : employee, isMissing ? null : scannedMap.get(u.key));
      }));
      ledger = { units: units.length, inserted: res.reduce((s, r) => s + (r?.meta?.changes || 0), 0),
                 missing: missingUnits.length };
    } catch (e) {
      ledger = { error: ledgerMissingMsg(e) };
      warnings.push(`عهدة الطرد اتسجّلت «في المخزن»، لكن القطع ما اتسجّلتش في دفتر الرجوع (${ledger.error})`);
    }
  }
  if (!error && missingUnits.length)
    warnings.push(`${missingUnits.length} قطعة ناقصة: ${missingUnits.map(u => u.sku || u.title).join('، ')} — اتسجّلت «ناقصة» ومستنية مراجعة`);
  if (!error && !units.length)
    warnings.push('قطع الطرد ما اتحددتش من شوبيفاي — الاستلام اتأكد يدويًا من غير سكان القطع');

  const result = error ? 'error' : (warnings.length ? 'warning' : 'success');
  const ts = new Date().toISOString();   // عقد الكاتب (G-23) — نفس `timestamp` الصف و`workerTimestamp`
  const logged = await safeLog(env, {
    tool: TOOL_NAME, type: 'update', employee, timestamp: ts,
    orderId: order.orderId, orderName: order.orderName,
    valueBefore: before, valueAfter: error ? null : WA_TARGET,
    notes: error || warnings.join(' · ') || null,
    extra: {
      sourceTool: SOURCE_TOOL,
      metafieldKey:    WA_KEY[v.machine],
      newValue:        error ? null : WA_TARGET,
      workerTimestamp: ts,
      result, stage: 'write', machine: machineLabel(v.machine),
      zone: order.zone, courier: order.courier, s1: order.s1, s2: order.s2,
      cancelledAt: order.cancelledAt || undefined,
      packedAt: packedAtOf(order),
      packedBy: packedByOf(order),
      acknowledged: ack || undefined,
      warnings: warnings.length ? warnings : undefined,
      officeTag: officeTagExtra(officeTag),
      itemByItem: true, itemsSource, cycleKey: cycleKey || undefined,
      cycleKeys: (returns?.length || 0) > 1 ? returns.map(r => r.id) : undefined,
      units: units.length, unitsMissing: missingUnits.length || undefined,
      // 1.9.0: تفاصيل المنتجات في السجل — SKU وعدد القطع (وعدد الناقص) لكل صنف. الواجهة بتعرضها في تاب «سجل العمليات».
      items: unitsSummary(units, missing),
      ledger: ledger || undefined,
      cairoDate: cairoDate(),
    },
  });

  return json({ ok: !error, result, code: error ? 'write_failed' : 'written', message: error || null,
    order, machine: v.machine, warnings, valueBefore: before, valueAfter: wrote,
    units: units.length, missing: missingUnits.length, ledger, ...logged }, 200, request);
}

// 1.9.0 — تجميع قطع الاستلام حسب الـ SKU للسجل: [{ sku, qty, missing? }]
function unitsSummary(units, missing) {
  const m = new Map();
  for (const u of units) {
    const k = u.sku || u.title || '—';
    const e = m.get(k) || { sku: k, qty: 0, missing: 0 };
    e.qty++;
    if (missing.includes(u.key)) e.missing++;
    m.set(k, e);
  }
  return [...m.values()].map(e => e.missing ? e : { sku: e.sku, qty: e.qty });
}

// ─── §RECEIVE::handleReturnItems — القطع المستنية + الناقصة ───
// القايمة بتاعة تبويب «قطع التسليم الجزئي» وصف الشاشة الرئيسية.
async function handleReturnItems(env, request) {
  try {
    const rows = await env.DB.prepare(`
      SELECT id, source, order_id, order_name, machine, line_item_id, sku, barcode, title,
             unit_index, status, created_at, created_by
      FROM ${LEDGER_TABLE}
      WHERE status IN ('pending', 'missing')
      ORDER BY created_at ASC, id ASC
      LIMIT ?`).bind(LEDGER_LIST_MAX + 1).all();
    const list = (rows.results || []);
    const truncated = list.length > LEDGER_LIST_MAX;
    const items = list.slice(0, LEDGER_LIST_MAX).map(r => ({
      id: r.id, source: r.source, orderId: r.order_id, orderName: r.order_name, machine: r.machine,
      lineItemId: r.line_item_id, sku: r.sku, barcode: r.barcode, title: r.title,
      unitIndex: r.unit_index, status: r.status, createdAt: r.created_at, createdBy: r.created_by,
    }));
    const counts = { pending: 0, missing: 0 };
    for (const it of items) counts[it.status] = (counts[it.status] || 0) + 1;
    return json({ ok: true, items, counts, truncated, fetchedAt: new Date().toISOString() }, 200, request);
  } catch (e) {
    return json({ ok: false, error: ledgerMissingMsg(e) }, 500, request);
  }
}

// ─── §RECEIVE::handleReceiveItem — سكان قطعة سايبة (أو استلام يدوي بالـ id) ───
// 🔴 **بالباركود: الأقدم أولاً** (قرار أحمد 22-10-2026) — `pending` قبل `missing`،
//    وبعدها الأقدم تسجيلاً. والـ UPDATE مشروط بالحالة (`status IN (…)`) فقطعة
//    اتقفلت من جهاز تاني في نفس اللحظة مابتتقفلش مرتين.
// 🔴 **(1.11.0 · طلب أحمد 08-11-2026) كل نداء بيسيب صف واحد في السجل** — قبل كده
//    الاستلام السايب كان بيتكتب في الدفتر بس، فتاب «سجل العمليات» ماكانش بيبيّنه
//    (واقعة #64511: القطعة اتسلّمت بسكان ومالهاش أي أثر في السجل). نفس قاعدة
//    «كل سكانة بتسيب صف» بتاعة `scan`/`receive_order`:
//      · نجاح          → `update` / `success`
//      · already · not_found · تعارض → `rejected` (مع `extra.result` بالتفصيل)
//    ⚠️ صفر قيمة `type` جديدة (`update`/`rejected` مسجّلتين). وفشل الكتابة في
//    السجل **مايكسرش** الاستلام — القطعة اتقفلت فعلاً، فبيرجع `logged:false`.
async function handleReceiveItem(env, request) {
  const body = await request.json().catch(() => ({}));
  const employee = body.employee ? String(body.employee) : null;
  const barcode  = String(body.barcode || '').replace(/\D/g, '');
  const id       = Number.isInteger(body.id) ? body.id : null;
  if (!barcode && !id) return json({ ok: false, error: 'مفيش باركود ولا id في الطلب' }, 400, request);

  // صف السجل لنداء ما اتقفلش فيه قطعة (already / not_found / تعارض)
  const logRejected = (result, code, message, row) => safeLog(env, {
    tool: TOOL_NAME, type: 'rejected', employee,
    orderId: row?.order_id || null, orderName: row?.order_name || null,
    notes: message + (barcode ? ` — باركود ${barcode}` : ''),
    extra: {
      sourceTool: SOURCE_TOOL, result, stage: 'lookup', code,
      machine: row?.machine || undefined,
      looseItem: true, receiveMode: id ? 'manual' : 'scan',
      scanned: barcode || undefined, ledgerId: row?.id || id || undefined,
      items: row?.sku ? [{ sku: row.sku, qty: 1 }] : undefined,
      cairoDate: cairoDate(),
    },
  });

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = id
        ? await env.DB.prepare(`SELECT * FROM ${LEDGER_TABLE} WHERE id = ?`).bind(id).first()
        : await env.DB.prepare(`
            SELECT * FROM ${LEDGER_TABLE}
            WHERE barcode = ? AND status IN ('pending', 'missing')
            ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at ASC, id ASC
            LIMIT 1`).bind(barcode).first();

      if (!row || (id && row.status === 'received')) {
        if (id && row) {
          const message = 'القطعة دي اتسلّمت خلاص';
          const logged = await logRejected('already', 'already', message, row);
          return json({ ok: true, result: 'already', message,
            item: { id: row.id, orderName: row.order_name, sku: row.sku }, ...logged }, 200, request);
        }
        if (id) {
          const message = 'السطر ده مش موجود';
          const logged = await logRejected('rejected', 'not_found', message, null);
          return json({ ok: false, result: 'not_found', message, ...logged }, 404, request);
        }
        const done = await env.DB.prepare(`
          SELECT order_name, sku, received_at, received_by FROM ${LEDGER_TABLE}
          WHERE barcode = ? AND status = 'received' ORDER BY received_at DESC LIMIT 1`).bind(barcode).first();
        const message = done
          ? `مفيش قطعة مستنية بالباركود ده — آخر قطعة بيه اتسلّمت خلاص (${done.order_name || '—'})`
          : 'مفيش قطعة مستنية الاستلام بالباركود ده — لو ده طرد أوردر كامل، اسكن باركود الأوردر';
        const logged = await logRejected(done ? 'already' : 'rejected', done ? 'already' : 'not_found', message,
          done ? { order_name: done.order_name, sku: done.sku } : null);   // آخر أوردر اتسلّمت قطعته — عشان البحث بالأوردر يلاقي الصف
        return json({ ok: true, result: done ? 'already' : 'not_found', barcode, message, ...logged }, 200, request);
      }

      const now = new Date().toISOString();
      const mode = id ? 'manual' : 'scan';
      const up = await env.DB.prepare(`
        UPDATE ${LEDGER_TABLE}
        SET status = 'received', received_at = ?, received_by = ?, receive_mode = ?
        WHERE id = ? AND status IN ('pending', 'missing')`)
        .bind(now, employee, mode, row.id).run();
      if ((up?.meta?.changes || 0) === 1) {
        invalidatePiecesCache();   // v1.15.0 (§PIECES)
        // ✅ الأثر في السجل — بعد القفل الفعلي بس. `value_before/after` فاضيين
        //    عن قصد: القطعة السايبة **مابتكتبش عهدة الطرد** (دي في `receive_order`).
        // ⚠️ استثناء صريح من عقد الكاتب (قرار أحمد 15-12-2026 · G-23): الصف ده من غير
        //    `metafieldKey`/`newValue`/`workerTimestamp` **عن قصد** — مفيش metafield اتكتب. ممنوع تضيفهم.
        const logged = await safeLog(env, {
          tool: TOOL_NAME, type: 'update', employee,
          orderId: row.order_id, orderName: row.order_name,
          notes: `تسليم جزئي — ${row.sku || row.title || '—'}`   // 1.11.2: الصيغة المعتمدة. طريقة الاستلام (سكان/يدوي) في extra.receiveMode
            + (row.status === 'missing' ? ' · كانت ناقصة' : ''),
          extra: {
            sourceTool: SOURCE_TOOL, result: 'success', stage: 'write',
            machine: row.machine || undefined,
            looseItem: true, receiveMode: mode, ledgerId: row.id,
            ledgerSource: row.source, wasStatus: row.status,
            scanned: barcode || row.barcode || undefined,
            units: 1, items: [{ sku: row.sku || row.title || '—', qty: 1 }],
            cairoDate: cairoDate(),
          },
        });
        return json({ ok: true, result: 'success', barcode: barcode || row.barcode,
          item: { id: row.id, source: row.source, orderId: row.order_id, orderName: row.order_name,
                  sku: row.sku, title: row.title, unitIndex: row.unit_index, wasStatus: row.status,
                  receivedAt: now, receivedBy: employee }, ...logged }, 200, request);
      }
      // جهاز تاني قفل نفس السطر — جرّب السطر اللي بعده
    }
    const message = 'تعارض مع جهاز تاني — اسكن القطعة تاني';
    const logged = await logRejected('rejected', 'conflict', message, null);
    return json({ ok: false, error: message, ...logged }, 409, request);
  } catch (e) {
    return json({ ok: false, error: ledgerMissingMsg(e) }, 500, request);
  }
}

// ══════════════════════════════════════════════════════════════
// §PIECES — «قطع في المكتب» لصفحة الجرد (v1.15.0 · قرار أحمد 05-12-2026) — قراءة بحتة
// ══════════════════════════════════════════════════════════════
// 🔴 **الغرض:** «المتوقع على الرف» في الجرد (`available + committed − packed`) بيفترض إن أي قطعة رجعت لـ Available
//    موجودة على الرف. الواقع: لما أوردر يتلغي/يترجّع شوبيفاي بترجّع القطعة فورًا (refund `restockType`) والطرد لسه
//    في المكتب — فالرقم الرسمي بيطلع أعلى من الرف، والموظف يشوف «عجز» وهمي ويعدّل المخزون غلط.
//    الـ endpoint ده بيرجّع **وقائع خام** لكل variant: كام قطعة في المكتب ومين السبب، و`delta` = تصحيح «المتوقع».
//    الواجهة (`Inventory-Audit-Updater.html`) بتعرض التنبيه ورقم تاني «بعد استبعاد المكتب» — **الرقم الرسمي ما بيتغيّرش**.
//
// 🔴 **المصادر (كلها قراءة):**
//    ① ملغي/مرتجع (S1 `Cancelled`/`Returned`+إلغاء · S2 `Returned`) + تاج المكتب + عهدة `Office`:
//       الكمية = سطور الـ refund اللي `restockType` بتاعها CANCEL/RETURN/LEGACY_RESTOCK (**لكل سطر**، مش للأوردر كله —
//       مقيس حيًا `#67195`: ٢ من ٥ سطور). S1: refund في حدود ١٠ دقايق من `cancelledAt` (نفس `itemsFromNode` — بيستبعد
//       refund التسليم الجزئي الأقدم). S2: refund بعد إنشاء أقدم مرتجع لسه ما اتستلمش (§RECEIVE::S2-RETURNS).
//       الخصم = `min(refund, كمية الصندوق)` لو لقطة التغليف موجودة (قطعة اتضافت بعد التغليف مش في الصندوق = على الرف).
//    ② تسليم جزئي: سطور الدفتر `warehouse_return_items` بحالة `pending` ومصدر `partial_delivery` (refund CANCEL اتعمل وقت
//       الإزالة — مقيس `#68273`). الخصم = عدد السطور.
//    ③ معدّل (Confirmed · Confirmed + Edit · Confirmed + EXCHANGE) + تاج المكتب + مغلّف: **التصحيح = C − B** لكل صنف
//       (B كمية الصندوق من آخر صف `packed` في D1 · C الكمية الحالية `unfulfilledQuantity`). C<B (قطعة اتشالت): القطعة في
//       الصندوق ورجعت Available → خصم، **إلا** اللي اتشال بأداة الحذف (`restock:false` — صف `remove_item` في D1 بعد وقت
//       التغليف). C>B (قطعة اتضافت): على الرف بس المعادلة بتحسبها «مغلّفة» → إضافة. (خدمة العملاء `restock:true` دايمًا — أحمد.)
//    ④ قطعة ناقصة (`missing` في الدفتر): **مابتتخصمش** (عجز حقيقي) — معلومة بس عشان العجز مايبقاش لغز.
//
// ⚠️ **أي حاجة مش معروفة = تنبيه بس بلا رقم** (`delta: 0` + `unknown: true`): مفيش لقطة صندوق (قبل 18-05-2026) ·
//    SKU مش مطابق · قطعة غير مربوطة بـ variant · أوردر فشل جلبه. ⛔ ممنوع «رقم دقيق شكلاً» على داتا ناقصة.
// ⚠️ **التاج مسرّع للبحث بس**: طرد عهدته `Office` والتاج ناقص مش هيظهر هنا (الفحص الوحيد `check_office_tags`).
// ⚠️ كاش ٦٠ ثانية في ذاكرة الـ isolate + `?refresh=1` يتخطّاه، والكتابات (`scan`/`receive_order`/`receive_item`) بتمسحه.
const PIECES_CACHE_TTL_MS       = 60 * 1000;
const PIECES_DETAIL_CHUNK       = 3;    // أوردرات لكل `nodes(ids:)` — lineItems+refunds+returns تقيلة (سقف التكلفة ١٠٠٠)
const PIECES_DETAIL_CONCURRENCY = 2;
const PIECES_IN_CHUNK           = 40;   // حد مُدخلات D1 (٢٠٠ كحد أقصى) — بنقسّم قوايم IN
const RESTOCK_TYPES = new Set(['CANCEL', 'RETURN', 'LEGACY_RESTOCK']);
const S2_RETURN_DEAD = new Set(['CANCELED', 'DECLINED']);
let _piecesCache = null;   // { at, data }
function invalidatePiecesCache() { _piecesCache = null; }

const PIECES_DETAIL_QUERY = `
query OfficePiecesDetail($ids: [ID!]!, $wr: Boolean!, $wret: Boolean!) {
  nodes(ids: $ids) {
    ... on Order {
      id legacyResourceId name
      lineItems(first: 30) {
        pageInfo { hasNextPage }
        nodes { id sku quantity currentQuantity unfulfilledQuantity variant { id } }
      }
      refunds @include(if: $wr) {
        createdAt
        refundLineItems(first: 30) {
          pageInfo { hasNextPage }
          nodes { quantity restockType lineItem { id sku } }
        }
      }
      returns(first: 3) @include(if: $wret) {
        pageInfo { hasNextPage }
        nodes {
          id status createdAt
          returnLineItems(first: 10) {
            nodes { ... on ReturnLineItem { quantity fulfillmentLineItem { lineItem { id } } } }
          }
        }
      }
    }
  }
}`;

const normSku = s => String(s || '').trim().toLowerCase();

// ─── §PIECES::box — محتوى الصندوق من آخر صف `packed` (بصمة `sku:qty`) ───
// الصف بيتكتب في `Orders-Packing-Checker` (`extra.fingerprint` = JSON نصّي لمصفوفة «sku:qty» lowercase).
function parseFingerprint(extra) {
  let e = extra;
  if (typeof e === 'string') { try { e = JSON.parse(e); } catch { return null; } }
  const fp = e?.fingerprint;
  if (typeof fp !== 'string' || !fp) return null;
  let arr; try { arr = JSON.parse(fp); } catch { return null; }
  if (!Array.isArray(arr)) return null;
  const map = new Map();
  for (const it of arr) {
    const str = String(it); const i = str.lastIndexOf(':');
    if (i <= 0) return null;                              // شكل مش مفهوم → «معرفناش» مش بصمة كاذبة
    const sku = normSku(str.slice(0, i)), qty = parseInt(str.slice(i + 1), 10);
    if (!sku || !Number.isFinite(qty)) return null;
    map.set(sku, (map.get(sku) || 0) + qty);
  }
  return map;
}
// rows مرتّبة بالأحدث أولًا. المفتاح (اسم الأوردر + المرحلة) — الصف اللي مالوش `stage` (قبل v2.0.0) = S1.
function latestBoxes(rows) {
  const out = new Map();
  for (const r of rows || []) {
    let e = r.extra; if (typeof e === 'string') { try { e = JSON.parse(e); } catch { e = null; } }
    const stage = e?.stage === 'S2' ? 'S2' : 'S1';
    const key = `${r.order_name}|${stage}`;
    if (out.has(key)) continue;
    out.set(key, { box: parseFingerprint(e), at: r.timestamp || null });
  }
  return out;
}

// ─── §PIECES::lines — حساب سطور الأوردر الواحد (دوال صافية — الاختبار عليها مباشرة) ───
function pieceLine(node, machine, extra) {
  return {
    orderId: node.legacyResourceId || String(node.id || '').split('/').pop(), orderName: node.name,
    machine: machineLabel(machine), whereabouts: WA_VALUES.OFFICE,
    sku: null, variantId: null, qty: 0, delta: 0, since: null, unknown: false, note: null, ...extra,
  };
}
function lineIndex(node) {
  const byId = new Map(), bySku = new Map();
  for (const li of (node.lineItems?.nodes || [])) {
    byId.set(li.id, li);
    const k = normSku(li.sku); if (k && !bySku.has(k)) bySku.set(k, li);
  }
  return { byId, bySku };
}
const unknownLine = (node, machine, kind, note) => pieceLine(node, machine, { kind, unknown: true, note });

// ① ملغي/مرتجع — S1 (إلغاء + refund في حدود ١٠ دقايق)
function returnedLinesS1(node, box) {
  if (!node.cancelledAt) return [unknownLine(node, 's1', 'cancelled', 'الأوردر مرتجع بدون إلغاء على شوبيفاي — مش بنحسب قطعه')];
  const at = Date.parse(node.cancelledAt);
  const { byId } = lineIndex(node);
  const restocked = new Map(), sinceBy = new Map();
  let truncated = false;
  for (const rf of (node.refunds || [])) {
    const t = Date.parse(rf.createdAt);
    if (!Number.isFinite(t) || Math.abs(t - at) > CANCEL_REFUND_WINDOW_MS) continue;
    if (rf.refundLineItems?.pageInfo?.hasNextPage) truncated = true;
    for (const n of (rf.refundLineItems?.nodes || [])) {
      if (!RESTOCK_TYPES.has(n.restockType) || !(n.quantity > 0) || !n.lineItem?.id) continue;
      restocked.set(n.lineItem.id, (restocked.get(n.lineItem.id) || 0) + n.quantity);
      if (!sinceBy.has(n.lineItem.id)) sinceBy.set(n.lineItem.id, rf.createdAt);
    }
  }
  if (truncated) return [unknownLine(node, 's1', 'cancelled', 'سطور الـ refund أكتر من المعروض — الرقم مش مؤكد')];
  const out = [];
  for (const [lineId, r] of restocked) {
    const li = byId.get(lineId);
    const sku = li?.sku || null;
    if (!li || !li.variant?.id) { out.push(pieceLine(node, 's1', { kind: 'cancelled', sku, qty: r, unknown: true, note: 'سطر مش مربوط بـ variant' })); continue; }
    const inBox = box ? (box.get(normSku(li.sku)) || 0) : null;
    const qty = inBox == null ? r : Math.min(r, inBox);
    const note = inBox == null ? 'مفيش لقطة تغليف — الكمية من الـ refund' : (qty < r ? 'جزء من الـ refund مش في الصندوق (اتضاف بعد التغليف)' : null);
    out.push(pieceLine(node, 's1', { kind: 'cancelled', sku, variantId: li.variant.id, qty, delta: -qty, since: sinceBy.get(lineId) || null, note }));
  }
  return out;
}
// ① مرتجع S2 — مرتجعات الطرد اللي لسه ما اتستلمتش (§RECEIVE::S2-RETURNS) + refund بعد أقدمها بنوع restock
function returnedLinesS2(node, settled = null) {
  const rets = node.returns;
  if (!rets) return [unknownLine(node, 's2', 'returned', 'بيانات المرتجع ناقصة')];
  if (rets.pageInfo?.hasNextPage) return [unknownLine(node, 's2', 'returned', 'دورات المرتجع أكتر من المعروض — الرقم مش مؤكد')];
  const live = (rets.nodes || []).filter(r => !S2_RETURN_DEAD.has(r.status))
    .sort((a, b) => byTimeThenId(a.createdAt, b.createdAt, a, b));
  if (!live.length) return [unknownLine(node, 's2', 'returned', 'مفيش مرتجع فعّال على الأوردر')];
  const from = Date.parse(pendingS2Returns(live, settled)[0].createdAt);
  const { byId } = lineIndex(node);
  const restocked = new Map(), sinceBy = new Map();
  let truncated = false;
  for (const rf of (node.refunds || [])) {
    const t = Date.parse(rf.createdAt);
    if (!Number.isFinite(t) || !Number.isFinite(from) || t < from) continue;
    if (rf.refundLineItems?.pageInfo?.hasNextPage) truncated = true;
    for (const n of (rf.refundLineItems?.nodes || [])) {
      if (!RESTOCK_TYPES.has(n.restockType) || !(n.quantity > 0) || !n.lineItem?.id) continue;
      restocked.set(n.lineItem.id, (restocked.get(n.lineItem.id) || 0) + n.quantity);
      if (!sinceBy.has(n.lineItem.id)) sinceBy.set(n.lineItem.id, rf.createdAt);
    }
  }
  if (truncated) return [unknownLine(node, 's2', 'returned', 'سطور الـ refund أكتر من المعروض — الرقم مش مؤكد')];
  const out = [];
  for (const [lineId, qty] of restocked) {
    const li = byId.get(lineId);
    if (!li || !li.variant?.id) { out.push(pieceLine(node, 's2', { kind: 'returned', sku: li?.sku || null, qty, unknown: true, note: 'سطر مش مربوط بـ variant' })); continue; }
    out.push(pieceLine(node, 's2', { kind: 'returned', sku: li.sku || null, variantId: li.variant.id, qty, delta: -qty, since: sinceBy.get(lineId) || null }));
  }
  return out;
}

// ③ معدّل — التصحيح = C − B
// removedBy: Map<sku, qty> — اللي اتشال بأداة الحذف بعد وقت التغليف (restock:false → مابيتخصمش)
function editedLines(node, machine, boxRec, removedBy) {
  const { bySku } = lineIndex(node);
  const retIds = new Set();   // سطور المرتجع بتتستبعد من «الحالي» زي ما مسح الجرد بيعمل (S2)
  for (const r of (node.returns?.nodes || []))
    for (const rli of (r.returnLineItems?.nodes || []))
      if (rli?.fulfillmentLineItem?.lineItem?.id && (rli.quantity || 0) > 0) retIds.add(rli.fulfillmentLineItem.lineItem.id);
  const cur = new Map();
  for (const li of (node.lineItems?.nodes || [])) {
    if (retIds.has(li.id)) continue;
    const k = normSku(li.sku); if (!k) continue;
    cur.set(k, (cur.get(k) || 0) + (li.unfulfilledQuantity || 0));
  }
  const box = boxRec?.box || null;
  if (!box) {   // مفيش لقطة صندوق → تنبيه بس (رقم من غير أساس = رقم كاذب)
    return [...cur].filter(([, c]) => c > 0).map(([k, c]) => pieceLine(node, machine, {
      kind: 'edited', sku: bySku.get(k)?.sku || k, variantId: bySku.get(k)?.variant?.id || null, qty: c, unknown: true,
      note: 'الأوردر معدّل ومغلّف في المكتب — مفيش لقطة تغليف تقارن بيها' }));
  }
  if (node.lineItems?.pageInfo?.hasNextPage)
    return [unknownLine(node, machine, 'edited', 'بنود الأوردر أكتر من المعروض — الرقم مش مؤكد')];
  const out = [];
  for (const k of new Set([...cur.keys(), ...box.keys()])) {
    const B = box.get(k) || 0, C = cur.get(k) || 0;
    if (B === C) continue;
    const li = bySku.get(k);
    const base = { sku: li?.sku || k, variantId: li?.variant?.id || null, since: boxRec.at || null };
    if (!base.variantId) { out.push(pieceLine(node, machine, { ...base, kind: 'edited', qty: Math.abs(C - B), unknown: true, note: 'SKU مش مطابق لأي سطر في الأوردر' })); continue; }
    if (C < B) {                                   // قطعة اتشالت والصندوق لسه فيه
      const removed = B - C;
      const viaTool = Math.min(removed, removedBy?.get(k) || 0);   // restock:false → ما رجعتش Available
      const restocked = removed - viaTool;
      if (restocked > 0) out.push(pieceLine(node, machine, { ...base, kind: 'edited_removed', qty: restocked, delta: -restocked,
        note: viaTool ? `${viaTool} اتشالت بأداة الحذف (بدون استرجاع)` : null }));
      else out.push(pieceLine(node, machine, { ...base, kind: 'edited_removed', qty: 0, delta: 0, note: 'اتشالت بأداة الحذف (بدون استرجاع) — الرقم مظبوط' }));
    } else {                                       // قطعة اتضافت بعد التغليف — على الرف
      out.push(pieceLine(node, machine, { ...base, kind: 'edited_added', qty: C - B, delta: C - B }));
    }
  }
  if (!out.length) {   // الأوردر معدّل شكلاً بس الصندوق مطابق — معلومة بدون تصحيح
    for (const [k, c] of cur) if (c > 0) out.push(pieceLine(node, machine, { kind: 'edited', sku: bySku.get(k)?.sku || k,
      variantId: bySku.get(k)?.variant?.id || null, qty: c, delta: 0, note: 'الصندوق مطابق للأوردر الحالي' }));
  }
  return out;
}

// ─── §PIECES::aggregate — خريطة لكل variant ───
function aggregatePieces(lines) {
  const byVariant = {}, unmatched = [];
  for (const l of lines) {
    if (!l.variantId) { unmatched.push(l); continue; }
    const v = byVariant[l.variantId] ||= { sku: l.sku, delta: 0, inOffice: 0, addBack: 0, missing: 0, unknownQty: 0, lines: [] };
    if (l.sku && !v.sku) v.sku = l.sku;
    if (l.delta < 0) v.inOffice += -l.delta;
    if (l.delta > 0) v.addBack += l.delta;
    v.delta += l.delta;
    if (l.kind === 'missing') v.missing += l.qty;
    if (l.unknown) v.unknownQty += l.qty;
    v.lines.push(l);
  }
  return { byVariant, unmatched };
}

// ─── §PIECES::D1 ───
async function d1InChunks(db, makeSql, values, extraBinds = []) {
  const out = [];
  for (let i = 0; i < values.length; i += PIECES_IN_CHUNK) {
    const part = values.slice(i, i + PIECES_IN_CHUNK);
    const res = await db.prepare(makeSql(part.map(() => '?').join(','))).bind(...extraBinds, ...part).all();
    out.push(...(res.results || []));
  }
  return out;
}
async function readBoxes(db, orderNames) {
  if (!orderNames.length) return new Map();
  const rows = await d1InChunks(db, ph => `SELECT order_name, extra, timestamp FROM logs
    WHERE tool = 'pack_checker' AND type = 'packed' AND order_name IN (${ph}) ORDER BY timestamp DESC`, orderNames);
  rows.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
  return latestBoxes(rows);
}
// أداة الحذف: `delta` = −(الكمية اللي اتشالت)، والنتيجة success/warning بس هي اللي اتنفّذت فعلاً.
async function readRemovals(db, orderNames) {
  const out = new Map();   // orderName → [{ sku, qty, at }]
  if (!orderNames.length) return out;
  const rows = await d1InChunks(db, ph => `SELECT order_name, sku, delta, extra, timestamp FROM logs
    WHERE tool = 'order_item_remover' AND type = 'remove_item' AND order_name IN (${ph})`, orderNames);
  for (const r of rows) {
    let e = r.extra; if (typeof e === 'string') { try { e = JSON.parse(e); } catch { e = null; } }
    const res = e?.result; if (res && res !== 'success' && res !== 'warning') continue;
    const qty = Math.abs(Number(r.delta) || 0); if (!qty || !r.sku) continue;
    (out.get(r.order_name) || out.set(r.order_name, []).get(r.order_name)).push({ sku: normSku(r.sku), qty, at: r.timestamp });
  }
  return out;
}
async function readLedgerPieces(db) {
  const rows = await db.prepare(`SELECT id, source, order_id, order_name, machine, variant_id, sku, barcode, status, created_at
    FROM ${LEDGER_TABLE} WHERE status IN ('pending', 'missing') ORDER BY created_at ASC, id ASC LIMIT ?`)
    .bind(LEDGER_LIST_MAX + 1).all();
  return rows.results || [];
}
function ledgerLines(rows) {
  const out = [], grouped = new Map();
  for (const r of rows) {
    const pending = r.status === 'pending' && r.source === LEDGER_SRC_PARTIAL;
    const missing = r.status === 'missing';
    if (!pending && !missing) continue;
    const key = `${pending ? 'p' : 'm'}|${r.order_id}|${r.variant_id || r.barcode || r.sku}`;
    const g = grouped.get(key) || { r, n: 0, since: r.created_at };
    g.n++; grouped.set(key, g);
  }
  for (const [key, g] of grouped) {
    const pending = key.startsWith('p|');
    out.push({
      kind: pending ? 'partial' : 'missing', orderId: g.r.order_id, orderName: g.r.order_name, machine: g.r.machine || null,
      whereabouts: pending ? WA_VALUES.OFFICE : null, sku: g.r.sku || null, variantId: g.r.variant_id || null,
      qty: g.n, delta: pending ? -g.n : 0, since: g.since, unknown: false,
      note: pending ? 'تسليم جزئي — القطعة مستنية الرجوع للمخزن' : 'قطعة ناقصة مسجّلة — عجز حقيقي لحد المراجعة',
    });
  }
  return out;
}

// ─── §PIECES::fetch details (دفعات صغيرة + تزامن محدود) ───
async function fetchPieceDetails(env, token, ids, flags, costLog) {
  const byId = new Map(), failed = [];
  const chunks = [];
  for (let i = 0; i < ids.length; i += PIECES_DETAIL_CHUNK) chunks.push(ids.slice(i, i + PIECES_DETAIL_CHUNK));
  let next = 0;
  const worker = async () => {
    while (next < chunks.length) {
      const chunk = chunks[next++];
      try {
        const data = await shopifyGQL(env, token, PIECES_DETAIL_QUERY,
          { ids: chunk.map(c => c.gid), wr: !!flags.wr, wret: chunk.some(c => c.s2) }, 'officePiecesDetail', costLog);
        for (const n of (data.data?.nodes || [])) if (n?.id) byId.set(n.id, n);
        for (const c of chunk) if (!byId.has(c.gid)) failed.push(c.name);
      } catch (e) { for (const c of chunk) failed.push(c.name); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PIECES_DETAIL_CONCURRENCY, chunks.length) }, worker));
  return { byId, failed };
}

// ─── §PIECES::handler ───
async function handleOfficePieces(env, request, url) {
  assertEnv(env, 'shopify');
  const refresh = url.searchParams.get('refresh') === '1';
  if (!refresh && _piecesCache && Date.now() - _piecesCache.at < PIECES_CACHE_TTL_MS)
    return json({ ..._piecesCache.data, cached: true }, 200, request);

  const token = await getAccessToken(env);
  const costLog = [];
  const [retPage, edPage] = await Promise.all([
    fetchStep1Page(env, token, QUEUE_Q_RETURNED, 'piecesReturned', costLog, QUEUE_QUERY, QUEUE_PAGE_SIZE, QUEUE_MAX_PAGES),
    fetchStep1Page(env, token, QUEUE_Q_EDITED,   'piecesEdited',   costLog, QUEUE_QUERY, QUEUE_PAGE_SIZE, QUEUE_MAX_PAGES),
  ]);

  // اختيار الأوردرات: ماكينتها بنفس أولوية البوابتين + العهدة `Office` فعلاً (الميتافيلد هو الحقيقة)
  const seen = new Set(), picked = [];
  let mismatches = 0;
  for (const n of retPage.nodes) {
    const id = n.legacyResourceId; if (!id || seen.has(id)) continue;
    const machine = returnedMachineOf(n); if (!machine) continue;
    const wa = machine === 's1' ? n.w1?.value : n.w2?.value;
    if (wa !== WA_VALUES.OFFICE) { if (hasOfficeTag(n, machine)) mismatches++; continue; }
    seen.add(id); picked.push({ node: n, machine, kind: 'returned' });
  }
  for (const n of edPage.nodes) {
    const id = n.legacyResourceId; if (!id || seen.has(id) || n.cancelledAt) continue;
    const machine = editedMachineOf(n); if (!machine) continue;
    const wa = machine === 's1' ? n.w1?.value : n.w2?.value;
    if (wa !== WA_VALUES.OFFICE) { if (hasOfficeTag(n, machine)) mismatches++; continue; }
    if (!(machine === 's1' ? n.p1?.value : n.p2?.value)) continue;     // مش مغلّف = مفيش صندوق
    seen.add(id); picked.push({ node: n, machine, kind: 'edited' });
  }

  // تفاصيل البنود من شوبيفاي (لايف) — مرتجعة محتاجة refunds، والكل محتاج البنود
  const warnings = [];
  const retItems = picked.filter(p => p.kind === 'returned').map(p => ({ gid: p.node.id, name: p.node.name, s2: p.machine === 's2' }));
  const edItems  = picked.filter(p => p.kind === 'edited').map(p => ({ gid: p.node.id, name: p.node.name, s2: p.machine === 's2' }));
  const [retDet, edDet] = [await fetchPieceDetails(env, token, retItems, { wr: true }, costLog),
                           await fetchPieceDetails(env, token, edItems, { wr: false }, costLog)];
  const failedOrders = [...retDet.failed, ...edDet.failed];

  // لقطات الصندوق + سجل أداة الحذف من D1
  let boxes = new Map(), removals = new Map();
  try {
    const boxNames = picked.filter(p => p.kind === 'edited' || p.machine === 's1').map(p => p.node.name);
    boxes = await readBoxes(env.DB, boxNames);
    removals = await readRemovals(env.DB, picked.filter(p => p.kind === 'edited').map(p => p.node.name));
  } catch (e) { warnings.push(`قراءة سجل التغليف/الحذف فشلت (${e.message}) — الأوردرات المعدّلة تنبيه بس`); }

  // مرتجعات S2 اللي اتستلمت قبل كده مابتتعدّش تاني. فشل القراءة = تنبيه بلا رقم (مش تخمين).
  let s2Settled = null;
  try {
    s2Settled = await readS2Settled(env.DB, picked.filter(p => p.kind === 'returned' && p.machine === 's2').map(p => p.node.legacyResourceId));
  } catch (e) { warnings.push(`قراءة سجل الاستلام فشلت (${e.message}) — مرتجعات S2 تنبيه بس`); }

  const lines = [];
  for (const p of picked) {
    const det = (p.kind === 'returned' ? retDet : edDet).byId.get(p.node.id);
    if (!det) continue;   // فشل جلبه — في failedOrders
    const node = { ...p.node, ...det };
    const stage = p.machine === 's1' ? 'S1' : 'S2';
    const boxRec = boxes.get(`${p.node.name}|${stage}`) || null;
    if (p.kind === 'returned') {
      if (p.machine === 's1') lines.push(...returnedLinesS1(node, boxRec?.box || null));
      else if (s2Settled) lines.push(...returnedLinesS2(node, s2Settled.get(String(p.node.legacyResourceId))));
      else lines.push(unknownLine(node, 's2', 'returned', 'قراءة سجل الاستلام فشلت — مش بنحسب قطعه'));
    } else {
      const rm = new Map();
      for (const r of (removals.get(p.node.name) || []))
        if (!boxRec?.at || String(r.at) > String(boxRec.at)) rm.set(r.sku, (rm.get(r.sku) || 0) + r.qty);
      lines.push(...editedLines(node, p.machine, boxRec, rm));
    }
  }

  // الدفتر (التسليم الجزئي + الناقص)
  let ledgerError = null;
  try { lines.push(...ledgerLines(await readLedgerPieces(env.DB))); }
  catch (e) { ledgerError = ledgerMissingMsg(e); warnings.push(`دفتر القطع الراجعة: ${ledgerError} — التسليم الجزئي مش محسوب`); }

  const { byVariant, unmatched } = aggregatePieces(lines);
  const sum = k => costLog.reduce((s, c) => s + (c[k] || 0), 0);
  const data = {
    ok: true, at: new Date().toISOString(),
    byVariant, unmatched,
    counts: { orders: picked.length, returned: retItems.length, edited: edItems.length, variants: Object.keys(byVariant).length, mismatches },
    partial: failedOrders.length > 0 || !!ledgerError || retPage.truncated || edPage.truncated,
    failedOrders, truncated: retPage.truncated || edPage.truncated, warnings,
    queryCost: { calls: costLog.length, requestedTotal: sum('requested'), actualTotal: sum('actual') },
  };
  _piecesCache = { at: Date.now(), data };
  return json({ ...data, cached: false }, 200, request);
}

// ══════════════════════════════════════════════════════════════
// §DIAG
// ══════════════════════════════════════════════════════════════
// الشكل المعتمد للجديد: **مصفوفة** `[{ ok, label, detail }]` — `ok` صريحة.
// ⛔ ممنوع يرجّع قيمة أي سر — الأسماء والأطوال بس.
const DEF_QUERY = `
query Defs {
  currentAppInstallation { accessScopes { handle } }
  metafieldDefinitions(ownerType: ORDER, namespace: "custom", first: 100) {
    nodes { key type { name } validations { name value } }
  }
}`;

async function handleDiag(env, request) {
  const checks = [];
  const push = (ok, label, detail, hint) => checks.push({ ok, label, detail, hint });

  // ① المتغيرات — أسماء وأطوال بس
  const names = ['SHOP_DOMAIN', 'CLIENT_ID', 'CLIENT_SECRET', 'WORKER_SECRET'];
  const envDetail = names.map(k => {
    const v = env[k];
    return `${k}=${v === undefined || v === null || String(v).trim() === '' ? '❌ ناقص' : String(v).length + ' حرف'}`;
  }).join(' · ');
  const envOk = names.every(k => env[k] !== undefined && String(env[k] ?? '').trim() !== '');
  push(envOk, 'متغيرات وأسرار الـ Worker', envDetail,
       'Dashboard → Settings → Variables، وبعدها **Promote** للنسخة — من غير Promote القيمة بتفضل undefined');

  // ② D1
  try {
    // ⚠️ العدّ بـ`sourceTool` كمان — من غيره الرقم بيشمل صفوف سكانرَي بوسطة
    //    وأداة المكتب، وبيقول «فيه صفوف» على أداة لسه ما كتبتش ولا صف.
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM logs WHERE tool = ? AND json_extract(extra, '$.sourceTool') = ?`
    ).bind(TOOL_NAME, SOURCE_TOOL).first();
    push(true, 'D1 (DB)', `متصلة — ${row?.n ?? 0} صف للأداة دي (من سجل ${TOOL_NAME} المشترك)`);
  } catch (e) {
    push(false, 'D1 (DB)', `FAILED: ${e.message}`,
         'binding اسمه `DB` في `wrangler.toml` — أي اسم تاني = كتابة فاشلة بصمت');
  }

  // ②-ب دفتر القطع الراجعة (v1.5.0)
  try {
    const r = await env.DB.prepare(
      `SELECT SUM(status = 'pending') AS p, SUM(status = 'missing') AS m, COUNT(*) AS n FROM ${LEDGER_TABLE}`
    ).first();
    push(true, `دفتر القطع الراجعة (${LEDGER_TABLE})`,
         `موجود — ${r?.p ?? 0} مستنية · ${r?.m ?? 0} ناقصة · ${r?.n ?? 0} سطر إجمالي`);
  } catch (e) {
    push(false, `دفتر القطع الراجعة (${LEDGER_TABLE})`, `FAILED: ${ledgerMissingMsg(e)}`,
         `شغّل schema/${LEDGER_TABLE}.sql مرة واحدة من D1 Console (ecommoda-dev-logs)`);
  }

  // ③ شوبيفاي + الصلاحيات + **تعريف الميتافيلد الحيّ**
  try {
    assertEnv(env, 'shopify');
    const token = await getAccessToken(env);
    const data  = await shopifyGQL(env, token, DEF_QUERY, {}, 'diag');
    push(true, 'OAuth شوبيفاي', 'التوكن اتجاب بنجاح');

    const scopes = (data.data?.currentAppInstallation?.accessScopes || []).map(s => s.handle);
    push(scopes.includes('write_orders'), 'صلاحية write_orders',
         scopes.includes('write_orders') ? 'موجودة' : 'ناقصة — الكتابة على الميتافيلد هتفشل',
         'Custom App → Configuration → Admin API access scopes');

    // ⚠️ **بند موروث من الأداتين الشقيقتين** — الأداة دي بتقرا أوردرات
    //    مرتجعة وملغية، وهي **أقدم** من الأوردرات الجاهزة للشحن بطبيعتها.
    //    شوبيفاي بتخفي أي أوردر أقدم من ٦٠ يوم عن تطبيق مالوش
    //    `read_all_orders`، والرسالة اللي بتطلع وقتها «الأوردر مش موجود» —
    //    وهي **كاذبة تمامًا**.
    // 🔴 v1.5.0 — قطع مرتجع S2 بتتقرا من `returns` (محتاجة read_returns).
    //    من غيرها `order_items` بيرمي على كل مرتجع S2 والطرد مايتسلّمش.
    push(scopes.includes('read_returns'), 'صلاحية read_returns',
         scopes.includes('read_returns') ? 'موجودة — قطع مرتجعات S2 مقروءة'
           : 'ناقصة — قطع مرتجعات S2 (returnLineItems) مش هتتقرا والاستلام هيفشل',
         'Custom App → Configuration → Admin API access scopes → read_returns');

    push(scopes.includes('read_all_orders'), 'صلاحية read_all_orders',
         scopes.includes('read_all_orders')
           ? 'موجودة — الأوردرات الأقدم من ٦٠ يوم مقروءة'
           : 'ناقصة — أي أوردر أقدم من ٦٠ يوم هيقول «مش موجود على شوبيفاي» وهي رسالة كاذبة',
         'Custom App → Configuration → Admin API access scopes → read_all_orders');

    // 🔴 الفحص ده هو اللي بيمسك «التعريف اتغيّر من الأدمن» في ٥ ثواني بدل ما
    //    يطلع كفشل كتابة غامض على أول سكانة من الموظف.
    const defs = data.data?.metafieldDefinitions?.nodes || [];
    for (const m of ['s1', 's2']) {
      const key = WA_KEY[m];
      const d   = defs.find(x => x.key === key);
      if (!d) { push(false, `تعريف ${key}`, 'مش موجود على شوبيفاي',
                     'Settings → Custom data → Orders — لازم Choice list بقيم Warehouse · Office · Courier'); continue; }
      const typeOk = d.type?.name === WA_TYPE;
      const choices = (() => {
        try { return JSON.parse(d.validations?.find(v => v.name === 'choices')?.value || '[]'); }
        catch { return []; }
      })();
      const choiceOk = choices.includes(WA_TARGET);
      push(typeOk && choiceOk, `تعريف ${key}`,
           `type=${d.type?.name} · choices=[${choices.join(', ')}]`,
           !typeOk ? `النوع لازم يبقى ${WA_TYPE} بالحرف — غير كده metafieldsSet بترفض الكتابة كلها`
                   : `قيمة «${WA_TARGET}» مش في قايمة الاختيار`);
    }

    // التطبيق والإصدار (Step 5A ⑨) — نفس ثابت SHOPIFY_API_VERSION اللي shopifyGQL بيستخدمه.
    // diagShopifyApp مابترميش — الفشل سطر أحمر لوحده.
    for (const r of await diagShopifyApp(env, token, SHOPIFY_API_VERSION)) push(r.ok, r.label, r.detail);
  } catch (e) {
    push(false, 'شوبيفاي', `FAILED: ${e.message}`);
  }

  // ④ تكلفة الاستعلام — الاقتراب من السقف مابيبانش غير بانفجار دفعة كاملة
  // ⚠️ القيمتان دول من **آخر نداء GraphQL حصل في الـ isolate ده** — ممكن
  //    يكونوا من `diag` نفسه (لو نادى شوبيفاي) أو من نداء سابق. مش لقطة
  //    لحظية دقيقة، بس بتدّي إحساس عام بالوضع.
  push(true, 'رصيد تكلفة الاستعلام (throttleStatus)', _lastThrottle
    ? `currentlyAvailable=${_lastThrottle.currentlyAvailable} / ${_lastThrottle.maximumAvailable} · restoreRate=${_lastThrottle.restoreRate}/s`
    : 'لسه مفيش استعلام في الاستدعاء ده');
  // 🟡 تجريبي (v1.3.0) — `actualQueryCost` تكلفة آخر نداء فعليًا، مش الرصيد
  //    المتبقي. للقياس بتاع docs/query-cost-experiment.md بريبو الهب.
  push(true, 'تكلفة آخر نداء (actualQueryCost)', _lastQueryCost
    ? `${_lastQueryCost.op}: requested=${_lastQueryCost.requested} · actual=${_lastQueryCost.actual}`
    : 'لسه مفيش استعلام في الاستدعاء ده');

  // ⑤ طريقة استعلام الطابور (v1.13.0) — معلومة: بالتاج، من غير نافذة تاريخ
  push(true, 'استعلام الطابور (تاج المكتب)',
    `استعلام واحد بالتاج لكل تاب · صفحة ${QUEUE_PAGE_SIZE} · سقف ${QUEUE_PAGE_SIZE * QUEUE_MAX_PAGES} أوردر (حارس حلقة) · `
    + `التاجات: ${OFFICE_TAG.s1} / ${OFFICE_TAG.s2}`,
    'التاج مسرّع للبحث بس — الميتافيلد هو الحقيقة، والفلتر الاحتياطي بيرجّع mismatches. '
    + 'القاعدة: in_OFFICE_Sx موجود ⟺ package_whereabouts_sx = Office — راجع CLAUDE.md');

  // ⑤-ب عدد الطرود اللي عليها تاج المكتب فعلاً (قراءة رخيصة) — صفر معناه إن الـ Backfill ما اتعملش لسه
  try {
    assertEnv(env, 'shopify');
    const token = await getAccessToken(env);
    const tc = await shopifyGQL(env, token,
      `query { s1: ordersCount(query: "tag:${OFFICE_TAG.s1}", limit: null) { count } s2: ordersCount(query: "tag:${OFFICE_TAG.s2}", limit: null) { count } }`,
      {}, 'diagOfficeTags');
    const n1 = tc.data?.s1?.count ?? 0, n2 = tc.data?.s2?.count ?? 0;
    push(true, 'تاجات المكتب على شوبيفاي', `${OFFICE_TAG.s1}: ${n1} طرد · ${OFFICE_TAG.s2}: ${n2} طرد`,
         (n1 + n2) === 0 ? 'صفر طرد — الطابور هيفتح فاضي لحد ما أداة المكتب تبدأ تضيف التاج والـ Backfill يتعمل' : undefined);
  } catch (e) {
    push(false, 'تاجات المكتب على شوبيفاي', `FAILED: ${e.message}`);
  }

  // ⑥ الأصل
  const origin = request.headers.get('Origin') || '(بلا Origin)';
  push(ALLOWED_ORIGINS.includes(origin), 'الـ Origin', `${origin} · المسموح: ${ALLOWED_ORIGINS.join(', ')}`);

  return json({ ok: checks.every(c => c.ok), version: WORKER_VERSION,
                tool: TOOL_NAME, sourceTool: SOURCE_TOOL, checks }, 200, request);
}

// ══════════════════════════════════════════════════════════════
// §HANDLER
// ══════════════════════════════════════════════════════════════
export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS')
      return new Response(null, { status: 204, headers: getCORS(request) });

    // 🔴 حارس السر الغايب **قبل** فحص الـ auth — من غيره القالب بينتج السلسلة
    //    الحرفية "Bearer undefined"، يعني أي طلب معاه الهيدر ده **بيعدّي**،
    //    والحالة اللي المفروض تبقى «كل حاجة 401» بتتحوّل لـ«الحماية اتشالت».
    if (typeof env.WORKER_SECRET !== 'string' || !env.WORKER_SECRET.trim())
      return json({ ok: false, error: 'WORKER_SECRET غير مضبوط على الـ Worker', step: 'env' }, 500, request);

    const auth = request.headers.get('Authorization');
    if (!auth || auth !== `Bearer ${env.WORKER_SECRET}`)
      return json({ error: 'Unauthorized' }, 401, request);

    const url    = new URL(request.url);
    const action = url.searchParams.get('action') || '';

    try {
      // ─── §CONFIG ──────────────────────────────────────────────
      if (action === 'get_config')
        return json({ ok: true, version: WORKER_VERSION, WORKER_VERSION,
                      tool: TOOL_NAME, sourceTool: SOURCE_TOOL }, 200, request);

      if (action === 'diag') return await handleDiag(env, request);

      // ─── §AUTH ────────────────────────────────────────────────
      // 🔴 **انحراف مقصود:** مفيش `check_employee`/`register_pin`/
      //    `verify_employee`/`log_logout` هنا. الأداة **مالهاش واجهة مستقلة**،
      //    والدخول بيحصل **مرة واحدة** في `index.html` بتاع الهب عبر Worker
      //    التغليف، والهوية بتوصل من `sessionStorage`. نقطة دخول تانية هنا =
      //    سطح هجوم بلا مستهلك (نفس قرار أداة المكتب).
      //    ⚠️ و`get_employees` **موجود** لأنه مستهلَك فعلاً — فلتر الموظف في
      //       تاب السجل. من غيره الفلتر بيفضل فاضي **بلا أي خطأ**.
      if (action === 'get_employees') {
        const rows = await env.DB.prepare(
          'SELECT username, display_name FROM employees WHERE is_active = 1 ORDER BY display_name'
        ).all();
        return json({ ok: true, employees: rows.results || [] }, 200, request);
      }

      // ─── §QUEUE ───────────────────────────────────────────────
      if (action === 'get_ready_to_warehouse') return await handleReadyQueue(env, request);
      if (action === 'get_ready_edited')       return await handleEditedQueue(env, request);   // v1.10.0 — مشترك لتابَي المعدّلة وتحويل بوسطة
      if (action === 'check_office_tags')      return await handleCheckOfficeTags(env, request, url);   // v1.13.0 — قراءة بحتة، ضغطة يدوية
      if (action === 'get_office_pieces')      return await handleOfficePieces(env, request, url);      // v1.15.0 — قراءة بحتة، لصفحة الجرد (§PIECES)

      // ─── §SCAN ────────────────────────────────────────────────
      if (action === 'scan') {
        if (request.method !== 'POST') return json({ error: 'POST required' }, 405, request);
        return await handleScan(env, request);
      }

      // ─── §RECEIVE (v1.5.0) — الاستلام قطعة قطعة + دفتر القطع الراجعة ───
      if (action === 'get_return_items') return await handleReturnItems(env, request);
      if (action === 'order_items' || action === 'receive_order' || action === 'receive_item') {
        if (request.method !== 'POST') return json({ error: 'POST required' }, 405, request);
        if (action === 'order_items')   return await handleOrderItems(env, request);
        if (action === 'receive_order') return await handleReceiveOrder(env, request);
        return await handleReceiveItem(env, request);
      }

      // ─── §LOG-ENDPOINTS ───────────────────────────────────────
      if (action === 'get_logs') {
        const p = logParamsFrom(url, TOOL_NAME, SOURCE_TOOL);
        // 🔴 parseInt('abc') → NaN → بيوصل لـ D1 كـ bind ويرجّع خطأ غامض.
        const limitRaw  = parseInt(url.searchParams.get('limit')  || '100', 10);
        const offsetRaw = parseInt(url.searchParams.get('offset') || '0',   10);
        const limit  = Number.isFinite(limitRaw)  ? Math.min(Math.max(limitRaw, 1), 100) : 100;
        const offset = Number.isFinite(offsetRaw) ? Math.max(offsetRaw, 0) : 0;
        const entries = await getLogs(env.DB, {
          ...p, limit, offset,
          sortBy:  url.searchParams.get('sortBy'),
          sortDir: url.searchParams.get('sortDir'),
        });
        return json({ ok: true, entries }, 200, request);
      }

      if (action === 'get_logs_count') {
        const total = await getLogsCount(env.DB, logParamsFrom(url, TOOL_NAME, SOURCE_TOOL));
        return json({ ok: true, total }, 200, request);
      }

      if (action === 'get_logs_export') {
        const p = logParamsFrom(url, TOOL_NAME, SOURCE_TOOL);
        const [entries, total] = await Promise.all([
          getLogsExport(env.DB, p),
          getLogsCount(env.DB, p),
        ]);
        return json({ ok: true, entries, cap: LOG_EXPORT_MAX, total,
                      truncated: total > LOG_EXPORT_MAX }, 200, request);
      }

      return json({ error: `Unknown action: ${action}` }, 404, request);
    } catch (e) {
      return json({ ok: false, error: e.message }, 500, request);
    }
  },
};
