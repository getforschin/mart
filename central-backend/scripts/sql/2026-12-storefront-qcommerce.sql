-- CNP Mart Q-commerce: storefront meta + ecommerce fulfillment / line items
-- Safe to re-run (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ecommerce_orders_fulfillmenttype_enum') THEN
    CREATE TYPE ecommerce_orders_fulfillmenttype_enum AS ENUM ('DELIVERY', 'PICKUP');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'storefront_product_meta_imagesource_enum') THEN
    CREATE TYPE storefront_product_meta_imagesource_enum AS ENUM (
      'PRODUCT', 'OPEN_FOOD_FACTS', 'UPCITEMDB', 'WEB_SEARCH', 'MANUAL'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'storefront_product_meta_imagestatus_enum') THEN
    CREATE TYPE storefront_product_meta_imagestatus_enum AS ENUM (
      'PENDING', 'RESOLVED', 'EMPTY'
    );
  END IF;
END $$;

ALTER TABLE ecommerce_orders
  ADD COLUMN IF NOT EXISTS "facilityId" uuid NULL;

ALTER TABLE ecommerce_orders
  ADD COLUMN IF NOT EXISTS "fulfillmentType" ecommerce_orders_fulfillmenttype_enum NOT NULL DEFAULT 'DELIVERY';

ALTER TABLE ecommerce_orders
  ADD COLUMN IF NOT EXISTS "orderInvoiceId" uuid NULL;

CREATE INDEX IF NOT EXISTS idx_ecommerce_orders_facility_status
  ON ecommerce_orders ("tenantId", "facilityId", status);

CREATE TABLE IF NOT EXISTS ecommerce_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "orderId" uuid NOT NULL REFERENCES ecommerce_orders(id) ON DELETE CASCADE,
  "productId" uuid NOT NULL,
  "lotId" uuid NOT NULL,
  name varchar(512) NOT NULL,
  quantity numeric(12, 3) NOT NULL,
  "unitPrice" numeric(12, 2) NOT NULL,
  "lineTotal" numeric(12, 2) NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ecommerce_order_items_order ON ecommerce_order_items ("orderId");
CREATE INDEX IF NOT EXISTS idx_ecommerce_order_items_product ON ecommerce_order_items ("productId");
CREATE INDEX IF NOT EXISTS idx_ecommerce_order_items_lot ON ecommerce_order_items ("lotId");

CREATE TABLE IF NOT EXISTS storefront_product_meta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" uuid NOT NULL,
  "productId" uuid NOT NULL,
  "imageUrl" varchar(512) NULL,
  "imageSource" storefront_product_meta_imagesource_enum NULL,
  "imageStatus" storefront_product_meta_imagestatus_enum NOT NULL DEFAULT 'PENDING',
  "categorySlug" varchar(128) NULL,
  "isVisible" boolean NOT NULL DEFAULT true,
  "searchAliases" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "enrichedAt" timestamptz NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_storefront_product_meta_product UNIQUE ("productId")
);

CREATE INDEX IF NOT EXISTS idx_storefront_product_meta_tenant ON storefront_product_meta ("tenantId");
CREATE INDEX IF NOT EXISTS idx_storefront_product_meta_visible
  ON storefront_product_meta ("tenantId", "isVisible");
