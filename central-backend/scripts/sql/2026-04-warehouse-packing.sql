-- Warehouse packing: product kinds + packing orders
-- Safe to re-run (IF NOT EXISTS).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'products_productkind_enum') THEN
    CREATE TYPE products_productkind_enum AS ENUM ('STANDARD', 'BULK', 'PACK');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'packing_orders_status_enum') THEN
    CREATE TYPE packing_orders_status_enum AS ENUM ('COMPLETED', 'CANCELLED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'packing_order_lines_direction_enum') THEN
    CREATE TYPE packing_order_lines_direction_enum AS ENUM ('IN', 'OUT');
  END IF;
END $$;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS "productKind" products_productkind_enum NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN IF NOT EXISTS "packInputProductId" uuid NULL,
  ADD COLUMN IF NOT EXISTS "packInputQtyPerOutput" numeric(12,4) NULL,
  ADD COLUMN IF NOT EXISTS "packWastagePercent" numeric(5,2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_products_product_kind ON products ("productKind");

CREATE TABLE IF NOT EXISTS packing_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL,
  "facilityId" uuid NOT NULL,
  "bulkProductId" uuid NOT NULL,
  status packing_orders_status_enum NOT NULL DEFAULT 'COMPLETED',
  "totalBulkConsumed" numeric(14,4) NOT NULL DEFAULT 0,
  remark varchar(512) NULL,
  "createdBy" varchar(128) NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_packing_orders_tenant_id ON packing_orders ("tenantId");
CREATE INDEX IF NOT EXISTS idx_packing_orders_facility_id ON packing_orders ("facilityId");

CREATE TABLE IF NOT EXISTS packing_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "packingOrderId" uuid NOT NULL REFERENCES packing_orders(id) ON DELETE CASCADE,
  direction packing_order_lines_direction_enum NOT NULL,
  "productId" uuid NOT NULL,
  "lotId" uuid NOT NULL,
  quantity numeric(14,4) NOT NULL,
  "unitCost" numeric(12,4) NOT NULL DEFAULT 0,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_packing_order_lines_order_id ON packing_order_lines ("packingOrderId");
