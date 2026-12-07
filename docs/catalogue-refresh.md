# Replacing the demo catalogue safely

Use this guide only for the older five-product demo database. For a fresh
database, follow the seed instructions in the [main README](../README.md)
instead. This is a manual procedure; reading the guide does not change data.

This procedure is for the intended **demo database**, not production. The
five existing products remain in PostgreSQL and retain their IDs, stock,
prices and order references; only their `isActive` flag changes. The 14 new
products use different IDs. Existing orders, order items, customers, coupons,
payments and refunds are not modified.

Review and execute these steps yourself only after making a backup and
verifying the target database. Stop the API, worker and any other writers for
the entire maintenance window.
Keep the API stopped until the application version that filters inactive
products is installed. Do not run the seed against this database before
reviewing this procedure.

## 1. Inspect migration status and products

In an interactive PostgreSQL connection, inspect the current products and
order references. Confirm the five IDs below are the intended old products.
References are expected and do not prevent archival.

```sql
SELECT current_database(), current_user;
SELECT p."id", p."name", p."inStock", p."allowSellingWhenOutOfStock",
       p."priceListGbpMinor", p."priceListEurMinor", p."imageFilename",
       count(i."id") AS order_item_references
FROM "Product" p LEFT JOIN "OrderItem" i ON i."productId" = p."id"
GROUP BY p."id"
ORDER BY p."id";
```

For the intended demo database, migration `20261207020000_product_is_active`
has already been applied, and Prisma reported all eight migrations up to date.
This is not a guarantee about another database or its current state. Back up
the database and verify that the configured connection points to the intended
demo database.
If needed, check the migration status; stop if it differs:

```powershell
npm run db:status --workspace @fena/backend
```

The migration adds a non-null `isActive` boolean defaulting to `true`; it does
not archive anything. It is separate from the transaction below.

## 2. Archive and insert in one transaction

Use one interactive connection. Review the rows and names below first. This
transaction locks product writes, checks the five old IDs exist, and refuses
unexpected active products or conflicting new IDs. Existing new-product
rows must match all expected fields, including stock and prices; a mismatch
aborts before archival. `ON CONFLICT DO NOTHING` never overwrites an existing
row or reactivates an inactive one. Existing unrelated inactive products are
left alone.

Run the complete block on the same connection. It begins a transaction but
does not commit it; the final review and commit/rollback steps follow below.

```sql
BEGIN;
LOCK TABLE "Product" IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE new_catalogue (
  id text PRIMARY KEY, name text NOT NULL, description text NOT NULL,
  stock integer NOT NULL, backorder boolean NOT NULL, category text NOT NULL,
  filename text NOT NULL, gbp integer NOT NULL, eur integer NOT NULL
) ON COMMIT DROP;

INSERT INTO new_catalogue VALUES
  ('demo-catalogue-chair', 'Ergonomic Gaming Chair', 'High-back chair with padded armrests.', 5, false, 'furniture', 'chair.jpg', 12999, 14999),
  ('demo-catalogue-headphones', 'Over-Ear Headphones', 'Over-ear headphones with cushioned ear cups.', 0, false, 'electronics', 'headphone.jpg', 7999, 8999),
  ('demo-catalogue-microphone', 'USB Desktop Microphone', 'Desktop microphone with a stand and USB cable.', 0, true, 'electronics', 'microphone.jpg', 2500, 3000),
  ('demo-catalogue-usb-hub', 'Four-Port USB Hub', 'Compact USB hub with four ports.', 2, false, 'electronics', 'hub.jpg', 500, 600),
  ('demo-catalogue-mouse', 'Wired Gaming Mouse', 'Wired mouse with side buttons.', 3, false, 'electronics', 'mouse.jpg', 1399, 1599),
  ('demo-catalogue-webcam', 'Desktop Webcam', 'Webcam with an adjustable monitor clip.', 12, false, 'electronics', 'camera.jpg', 2999, 3499),
  ('demo-catalogue-pc-case', 'RGB Mid-Tower PC Case', 'Tower computer case with illuminated fans.', 6, false, 'electronics', 'case.jpg', 7999, 8999),
  ('demo-catalogue-cpu-cooler', 'Triple-Fan Liquid CPU Cooler', 'Liquid processor cooler with a three-fan radiator.', 5, false, 'electronics', 'cooler.jpg', 9999, 11499),
  ('demo-catalogue-processor', 'High-Performance Desktop Processor', 'Desktop processor for a compatible motherboard.', 4, false, 'electronics', 'CPU.jpg', 34999, 39999),
  ('demo-catalogue-keyboard', 'RGB Gaming Keyboard', 'Wired compact keyboard with illuminated keys.', 10, false, 'electronics', 'keyboard.jpg', 4999, 5799),
  ('demo-catalogue-monitor', 'Curved Desktop Monitor', 'Curved widescreen monitor with a desktop stand.', 7, false, 'electronics', 'monitor.jpg', 19999, 22999),
  ('demo-catalogue-motherboard', 'Desktop Motherboard', 'Motherboard for building a compatible desktop PC.', 5, false, 'electronics', 'motherboard.jpg', 11999, 13999),
  ('demo-catalogue-memory', 'RGB Desktop Memory Kit', 'Two illuminated memory modules for a desktop PC.', 9, false, 'electronics', 'RAM.jpg', 6999, 7999),
  ('demo-catalogue-graphics-card', 'Triple-Fan Graphics Card', 'Desktop graphics card with triple-fan cooling.', 3, false, 'electronics', 'video-card.jpg', 49999, 57999);

DO $$
BEGIN
  IF (SELECT count(*) FROM "Product" WHERE "id" IN
      ('dev-sample-chair', 'dev-sample-headphones', 'dev-sample-made-to-order',
       'dev-sample-uncategorized', 'dev-sample-eur-only')) <> 5 THEN
    RAISE EXCEPTION 'Expected five old fixture IDs; inspect before proceeding';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "Product" p
    WHERE p."isActive"
      AND p."id" NOT IN ('dev-sample-chair', 'dev-sample-headphones',
        'dev-sample-made-to-order', 'dev-sample-uncategorized', 'dev-sample-eur-only')
      AND NOT EXISTS (SELECT 1 FROM new_catalogue n WHERE n.id = p."id")
  ) THEN
    RAISE EXCEPTION 'Unexpected active products; inspect before proceeding';
  END IF;
  IF EXISTS (
    SELECT 1 FROM "Product" p JOIN new_catalogue n ON n.id = p."id"
    WHERE p."name" IS DISTINCT FROM n.name
       OR p."shortDescription" IS DISTINCT FROM n.description
       OR p."inStock" IS DISTINCT FROM n.stock
       OR p."allowSellingWhenOutOfStock" IS DISTINCT FROM n.backorder
       OR p."category"::text IS DISTINCT FROM n.category
       OR p."imageFilename" IS DISTINCT FROM n.filename
       OR p."priceListGbpMinor" IS DISTINCT FROM n.gbp
       OR p."priceListEurMinor" IS DISTINCT FROM n.eur
       OR NOT p."isActive"
  ) THEN
    RAISE EXCEPTION 'Conflicting or inactive new fixture; inspect before proceeding';
  END IF;
END $$;

UPDATE "Product" SET "isActive" = false
WHERE "id" IN ('dev-sample-chair', 'dev-sample-headphones',
  'dev-sample-made-to-order', 'dev-sample-uncategorized', 'dev-sample-eur-only')
  AND "isActive" = true
RETURNING "id", "name", "isActive";

INSERT INTO "Product"
  ("id", "name", "shortDescription", "inStock", "allowSellingWhenOutOfStock",
   "category", "imageFilename", "priceListGbpMinor", "priceListEurMinor", "isActive", "updatedAt")
SELECT id, name, description, stock, backorder, category::"ProductCategory",
       filename, gbp, eur, true, now()
FROM new_catalogue
ON CONFLICT ("id") DO NOTHING
RETURNING "id", "name", "imageFilename";

DO $$
BEGIN
  IF (SELECT count(*) FROM "Product" WHERE "isActive") <> 14
     OR (SELECT count(DISTINCT "imageFilename") FROM "Product" WHERE "isActive") <> 14
     OR (SELECT count(*) FROM "Product" p JOIN new_catalogue n ON n.id = p."id"
         WHERE p."isActive" AND p."imageFilename" = n.filename) <> 14 THEN
    RAISE EXCEPTION 'Active catalogue verification failed';
  END IF;
END $$;

SELECT "id", "name", "isActive", "imageFilename", "inStock",
       "priceListGbpMinor", "priceListEurMinor"
FROM "Product" ORDER BY "isActive", "id";
SELECT count(*) AS active_products,
       count(DISTINCT "imageFilename") AS unique_active_images
FROM "Product" WHERE "isActive";
```

Review the results: five old rows must be inactive, the 14 new rows active,
and both counts must be 14. Compare old stock and prices with the inspection
results. If correct, execute `COMMIT;` on the same connection. Otherwise, or
if any statement fails, execute `ROLLBACK;` and investigate. Disconnecting
without committing rolls back the transaction. Repeating the transaction
stops if an existing new fixture's stock, price or other expected field has
changed; it never reactivates or overwrites that fixture.
