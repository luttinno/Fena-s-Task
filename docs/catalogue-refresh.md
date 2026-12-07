# Refreshing the demo catalogue

This is a manual procedure for a **dedicated demo database**. Do not run it
against production. Back up the database, verify the connection host and
database name, and review the queries before executing them. No SQL is run
automatically by this project.

The existing `dev-sample-made-to-order` fixture would become a USB desktop
microphone; `dev-sample-uncategorized` would become a four-port USB hub.
Their IDs and existing stock, prices and selling rules stay unchanged. These
are changes to product identity, so neither fixture may be repurposed if it
has any order-item references, even historical ones. The other three fixtures
keep their existing product identities. The mouse gains a GBP price only if
it currently has none.

First inspect the whole catalogue and the old fixtures' order references.
The agent has not inspected Neon, so these counts are unknown until you run
the queries yourself.

```sql
SELECT current_database(), current_user;
SELECT "id", "name", "shortDescription", "category", "inStock",
       "allowSellingWhenOutOfStock", "priceListGbpMinor", "priceListEurMinor",
       "imageFilename"
FROM "Product"
ORDER BY "id";

SELECT p."id", p."name", count(i."id") AS order_item_references
FROM "Product" p
LEFT JOIN "OrderItem" i ON i."productId" = p."id"
WHERE p."id" IN ('dev-sample-chair', 'dev-sample-headphones',
                 'dev-sample-made-to-order', 'dev-sample-uncategorized',
                 'dev-sample-eur-only')
GROUP BY p."id", p."name"
ORDER BY p."id";
```

If either product to be repurposed has references, **stop**. Keep the product
and its order history; do not delete or repurpose it. Achieving exactly 14
visible products then requires a separately agreed archival or catalogue
filtering strategy. Likewise, stop if there are extra products, missing old
fixtures, or customized records that you do not want changed.

Stop the API and worker and prevent other writers during the maintenance
window. On one interactive connection, begin a transaction, lock product and
order-item writes, and recheck references:

```sql
BEGIN;
LOCK TABLE "Product", "OrderItem" IN SHARE ROW EXCLUSIVE MODE;
SELECT p."id", p."name", count(i."id") AS order_item_references
FROM "Product" p
LEFT JOIN "OrderItem" i ON i."productId" = p."id"
WHERE p."id" IN ('dev-sample-made-to-order', 'dev-sample-uncategorized')
GROUP BY p."id", p."name"
ORDER BY p."id";
```

If either count is nonzero or either row is missing, run `ROLLBACK;` and stop.
Otherwise, run the statements below. Updates use exact fixture guards and
never overwrite customized filenames, stock or prices. The two identity
changes also require no order references and the original stock, price and
selling-rule values. Conflicting new IDs are left untouched.

```sql
UPDATE "Product" AS p
SET "name" = f.new_name, "shortDescription" = f.new_description,
    "imageFilename" = COALESCE(p."imageFilename", f.filename)
FROM (VALUES
  ('dev-sample-chair', 'Development Sample Chair',
   'Fictional furniture product for development.',
   'Ergonomic Gaming Chair', 'High-back chair with padded armrests.', 'chair.jpg'),
  ('dev-sample-headphones', 'Development Sample Headphones',
   'Fictional electronics product with no available stock.',
   'Over-Ear Headphones', 'Over-ear headphones with cushioned ear cups.', 'headphone.jpg'),
  ('dev-sample-eur-only', 'Development Sample EUR-only Item',
   'Fictional product without a GBP price.',
   'Wired Gaming Mouse', 'Wired mouse with side buttons.', 'mouse.jpg')
) AS f(id, old_name, old_description, new_name, new_description, filename)
WHERE p."id" = f.id
  AND ((p."name" = f.old_name AND p."shortDescription" = f.old_description)
       OR (p."name" = f.new_name AND p."shortDescription" = f.new_description))
  AND ((f.id = 'dev-sample-chair' AND p."category" = 'furniture')
       OR (f.id <> 'dev-sample-chair' AND p."category" = 'electronics'))
  AND (p."imageFilename" IS NULL OR p."imageFilename" = f.filename)
RETURNING p."id", p."name", p."imageFilename";

UPDATE "Product" AS p
SET "priceListGbpMinor" = 1399
WHERE p."id" = 'dev-sample-eur-only'
  AND p."name" = 'Wired Gaming Mouse'
  AND p."shortDescription" = 'Wired mouse with side buttons.'
  AND p."priceListGbpMinor" IS NULL
RETURNING p."id", p."priceListGbpMinor";

UPDATE "Product" AS p
SET "name" = 'USB Desktop Microphone',
    "shortDescription" = 'Desktop microphone with a stand and USB cable.',
    "category" = 'electronics', "imageFilename" = 'microphone.jpg'
WHERE p."id" = 'dev-sample-made-to-order'
  AND ((p."name", p."shortDescription") IN (
    ('Development Sample Made-to-Order Item', 'Fictional product that permits selling out of stock.'),
    ('Made-to-Order Gaming Chair', 'High-back gaming chair available to order.')))
  AND p."category" = 'furniture' AND p."inStock" = 0
  AND p."allowSellingWhenOutOfStock" = true
  AND p."priceListGbpMinor" = 2500 AND p."priceListEurMinor" = 3000
  AND (p."imageFilename" IS NULL OR p."imageFilename" = 'chair.jpg')
  AND NOT EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."productId" = p."id")
RETURNING p."id", p."name", p."imageFilename";

UPDATE "Product" AS p
SET "name" = 'Four-Port USB Hub',
    "shortDescription" = 'Compact USB hub with four ports.',
    "category" = 'electronics', "imageFilename" = 'hub.jpg'
WHERE p."id" = 'dev-sample-uncategorized'
  AND ((p."name", p."shortDescription") IN (
    ('Development Sample Uncategorized Item', 'Fictional product without a category.'),
    ('Universal Desk Accessory', 'A general-purpose desk accessory.')))
  AND p."category" IS NULL AND p."inStock" = 2
  AND p."allowSellingWhenOutOfStock" = false
  AND p."priceListGbpMinor" = 500 AND p."priceListEurMinor" = 600
  AND p."imageFilename" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."productId" = p."id")
RETURNING p."id", p."name", p."imageFilename";

INSERT INTO "Product"
  ("id", "name", "shortDescription", "inStock", "allowSellingWhenOutOfStock",
   "category", "imageFilename", "priceListGbpMinor", "priceListEurMinor", "updatedAt")
VALUES
  ('dev-sample-webcam', 'Desktop Webcam', 'Webcam with an adjustable monitor clip.', 12, false, 'electronics', 'camera.jpg', 2999, 3499, now()),
  ('dev-sample-pc-case', 'RGB Mid-Tower PC Case', 'Tower computer case with illuminated fans.', 6, false, 'electronics', 'case.jpg', 7999, 8999, now()),
  ('dev-sample-cpu-cooler', 'Triple-Fan Liquid CPU Cooler', 'Liquid processor cooler with a three-fan radiator.', 5, false, 'electronics', 'cooler.jpg', 9999, 11499, now()),
  ('dev-sample-processor', 'High-Performance Desktop Processor', 'Desktop processor for a compatible motherboard.', 4, false, 'electronics', 'CPU.jpg', 34999, 39999, now()),
  ('dev-sample-keyboard', 'RGB Gaming Keyboard', 'Wired compact keyboard with illuminated keys.', 10, false, 'electronics', 'keyboard.jpg', 4999, 5799, now()),
  ('dev-sample-monitor', 'Curved Desktop Monitor', 'Curved widescreen monitor with a desktop stand.', 7, false, 'electronics', 'monitor.jpg', 19999, 22999, now()),
  ('dev-sample-motherboard', 'Desktop Motherboard', 'Motherboard for building a compatible desktop PC.', 5, false, 'electronics', 'motherboard.jpg', 11999, 13999, now()),
  ('dev-sample-memory', 'RGB Desktop Memory Kit', 'Two illuminated memory modules for a desktop PC.', 9, false, 'electronics', 'RAM.jpg', 6999, 7999, now()),
  ('dev-sample-graphics-card', 'Triple-Fan Graphics Card', 'Desktop graphics card with triple-fan cooling.', 3, false, 'electronics', 'video-card.jpg', 49999, 57999, now())
ON CONFLICT ("id") DO NOTHING
RETURNING "id", "name", "imageFilename";
```

Review all 14 expected fixtures and the total. Before committing, confirm
that every `matches_expected` value is true, all 14 rows exist, their image
filenames are unique, and the total product count is exactly 14. Existing
non-null prices are retained; verify they remain suitable. A skipped
customized, referenced, missing, or conflicting row requires investigation;
do not force the update.

```sql
WITH expected(id, name, description, category, filename) AS (VALUES
  ('dev-sample-chair', 'Ergonomic Gaming Chair', 'High-back chair with padded armrests.', 'furniture', 'chair.jpg'),
  ('dev-sample-headphones', 'Over-Ear Headphones', 'Over-ear headphones with cushioned ear cups.', 'electronics', 'headphone.jpg'),
  ('dev-sample-made-to-order', 'USB Desktop Microphone', 'Desktop microphone with a stand and USB cable.', 'electronics', 'microphone.jpg'),
  ('dev-sample-uncategorized', 'Four-Port USB Hub', 'Compact USB hub with four ports.', 'electronics', 'hub.jpg'),
  ('dev-sample-eur-only', 'Wired Gaming Mouse', 'Wired mouse with side buttons.', 'electronics', 'mouse.jpg'),
  ('dev-sample-webcam', 'Desktop Webcam', 'Webcam with an adjustable monitor clip.', 'electronics', 'camera.jpg'),
  ('dev-sample-pc-case', 'RGB Mid-Tower PC Case', 'Tower computer case with illuminated fans.', 'electronics', 'case.jpg'),
  ('dev-sample-cpu-cooler', 'Triple-Fan Liquid CPU Cooler', 'Liquid processor cooler with a three-fan radiator.', 'electronics', 'cooler.jpg'),
  ('dev-sample-processor', 'High-Performance Desktop Processor', 'Desktop processor for a compatible motherboard.', 'electronics', 'CPU.jpg'),
  ('dev-sample-keyboard', 'RGB Gaming Keyboard', 'Wired compact keyboard with illuminated keys.', 'electronics', 'keyboard.jpg'),
  ('dev-sample-monitor', 'Curved Desktop Monitor', 'Curved widescreen monitor with a desktop stand.', 'electronics', 'monitor.jpg'),
  ('dev-sample-motherboard', 'Desktop Motherboard', 'Motherboard for building a compatible desktop PC.', 'electronics', 'motherboard.jpg'),
  ('dev-sample-memory', 'RGB Desktop Memory Kit', 'Two illuminated memory modules for a desktop PC.', 'electronics', 'RAM.jpg'),
  ('dev-sample-graphics-card', 'Triple-Fan Graphics Card', 'Desktop graphics card with triple-fan cooling.', 'electronics', 'video-card.jpg')
)
SELECT e.id, p."name", p."imageFilename", p."category",
       p."priceListGbpMinor", p."priceListEurMinor",
       COALESCE(p."name" = e.name AND p."shortDescription" = e.description
                AND p."category"::text = e.category AND p."imageFilename" = e.filename
                AND p."priceListGbpMinor" IS NOT NULL AND p."priceListEurMinor" IS NOT NULL,
                false) AS matches_expected
FROM expected e LEFT JOIN "Product" p ON p."id" = e.id
ORDER BY e.id;

SELECT count(*) AS total_products,
       count(DISTINCT "imageFilename") AS distinct_image_filenames
FROM "Product";
```

If everything is correct, run `COMMIT;` in the same connection. Otherwise run
`ROLLBACK;`; disconnecting without a commit also rolls back. Restart the API
and worker only after finishing. No customers, coupons, orders or order
snapshots are changed. Re-running the seed only inserts missing fixtures; it
does not update existing rows.
