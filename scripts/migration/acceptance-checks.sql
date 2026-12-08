-- Migration acceptance totals (run via migrate:accept)
-- Compare against legacy export control totals.

SELECT 'products_active' AS metric, COUNT(*)::text AS value
FROM products
WHERE "isActive" = true AND "discardedAt" IS NULL
UNION ALL
SELECT 'lots_active', COUNT(*)::text
FROM product_lots
WHERE "isActive" = true
UNION ALL
SELECT 'qty_on_hand', COALESCE(SUM("quantityOnHand"), 0)::text
FROM lot_inventory_stock
UNION ALL
SELECT 'products_sale_below_mrp', COUNT(*)::text
FROM products
WHERE "isActive" = true
  AND "discardedAt" IS NULL
  AND mrp > "saleRate"
  AND "saleRate" > 0
UNION ALL
SELECT 'customers', COUNT(*)::text
FROM customers
UNION ALL
SELECT 'invoices', COUNT(*)::text
FROM order_invoices
UNION ALL
SELECT 'schemes_active', COUNT(*)::text
FROM schemes
WHERE "isActive" = true
ORDER BY 1;
