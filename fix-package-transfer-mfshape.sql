-- تصحيح مرة واحدة (بلاغ PACKAGE-TRANSFER-WRITER-CONTRACT-ISSUE §4، قرار أحمد 15-12-2026) —
-- صفوف metafields_change/update القديمة بتاعة package_transfer_to_warehouse اللي من غير
-- metafieldKey / newValue / workerTimestamp (عقد الكاتب — ecommoda-order-lifecycle Rule 9، G-23).
-- الترتيب: ١) انشر Package-Transfer-To-Warehouse v1.16.0 (وتأكد إن الكود المنشور فيه metafieldKey)
--          ٢) npx wrangler d1 time-travel info ecommoda-dev-logs  (سجّل الـ bookmark)
--          ٣) (أ)  ٤) (ب)  ٥) (ج) لازم 0.   idempotent (شرط metafieldKey IS NULL).
-- صفوف looseItem مستبعدة (استثناء صريح — مابتكتبش metafield). نفس الملف موجود في Package-Transfer-To-Office بـ sourceTool بتاعها.
-- المتوقع قبل التصحيح: 2,287 صف (2,514 − 227 قطعة سايبة) لحد 14-12-2026 21:35 UTC + أي صفوف لحد وقت النشر.

-- (أ) عدّ المرشّحين
SELECT COUNT(*) AS candidates,
       SUM(json_extract(extra,'$.machine') NOT IN ('S1','S2') OR json_extract(extra,'$.machine') IS NULL) AS bad_machine,
       SUM(value_after IS NULL)                         AS no_value_after,
       SUM(json_extract(extra,'$.result') <> 'success') AS not_success
FROM logs
WHERE tool = 'metafields_change' AND type = 'update'
  AND json_extract(extra,'$.sourceTool') = 'package_transfer_to_warehouse'
  AND json_extract(extra,'$.metafieldKey') IS NULL
  AND json_extract(extra,'$.looseItem') IS NULL;

-- (ب) التصحيح
UPDATE logs
SET extra = json_set(extra,
      '$.metafieldKey',    CASE json_extract(extra,'$.machine')
                             WHEN 'S1' THEN 'package_whereabouts_s1'
                             WHEN 'S2' THEN 'package_whereabouts_s2' END,
      '$.newValue',        value_after,
      '$.workerTimestamp', timestamp)
WHERE tool = 'metafields_change' AND type = 'update'
  AND json_extract(extra,'$.sourceTool') = 'package_transfer_to_warehouse'
  AND json_extract(extra,'$.metafieldKey') IS NULL
  AND json_extract(extra,'$.looseItem') IS NULL
  AND json_extract(extra,'$.machine') IN ('S1','S2')
  AND value_after IS NOT NULL;

-- (ج) تحقق — لازم 0
SELECT COUNT(*) AS still_unfixed FROM logs
WHERE tool = 'metafields_change' AND type = 'update'
  AND json_extract(extra,'$.sourceTool') = 'package_transfer_to_warehouse'
  AND json_extract(extra,'$.metafieldKey') IS NULL
  AND json_extract(extra,'$.looseItem') IS NULL;
