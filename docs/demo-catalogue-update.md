# Updating existing demo product names

> Historical five-product procedure: this is superseded by the
> [14-product catalogue refresh](./catalogue-refresh.md). Do not use the
> steps below to prepare the refreshed catalogue. This page is retained for
> historical reference, not as the current setup guide.

The former five-product seed created revised names only when those fixture
IDs did not already exist. Rerunning it did not rename existing products or
change their stock. The instructions below describe that older catalogue,
not the current 14-product seed.

To update an existing **demo** database, first take a backup and connect to
the intended database with an interactive PostgreSQL client. Verify the
connection's host and database name, and keep credentials private. Run the
following statements in order on the **same connection**. Do not run them
against a production database.

First inspect the existing products:

```sql
SELECT current_database(), current_user;

BEGIN;

SELECT "id", "name", "shortDescription", "category", "inStock",
       "allowSellingWhenOutOfStock", "priceListGbpMinor", "priceListEurMinor"
FROM "Product"
WHERE "id" IN (
  'dev-sample-chair', 'dev-sample-headphones',
  'dev-sample-made-to-order', 'dev-sample-uncategorized',
  'dev-sample-eur-only'
)
ORDER BY "id";
```

Confirm these are the intended demo fixtures. Then run the update below. It
changes only names and descriptions, and skips any fixture whose original
name or description has been changed. It does not insert missing products.

```sql
UPDATE "Product" AS product
SET "name" = fixture.new_name,
    "shortDescription" = fixture.new_description
FROM (VALUES
  ('dev-sample-chair', 'Development Sample Chair',
   'Fictional furniture product for development.',
   'Ergonomic Gaming Chair', 'High-back chair with padded armrests.'),
  ('dev-sample-headphones', 'Development Sample Headphones',
   'Fictional electronics product with no available stock.',
   'Over-Ear Headphones', 'Over-ear headphones with cushioned ear cups.'),
  ('dev-sample-made-to-order', 'Development Sample Made-to-Order Item',
   'Fictional product that permits selling out of stock.',
   'Made-to-Order Gaming Chair', 'High-back gaming chair available to order.'),
  ('dev-sample-uncategorized', 'Development Sample Uncategorized Item',
   'Fictional product without a category.',
   'Universal Desk Accessory', 'A general-purpose desk accessory.'),
  ('dev-sample-eur-only', 'Development Sample EUR-only Item',
   'Fictional product without a GBP price.',
   'Wired Gaming Mouse', 'Wired mouse with side buttons.')
) AS fixture(id, old_name, old_description, new_name, new_description)
WHERE product."id" = fixture.id
  AND product."name" = fixture.old_name
  AND product."shortDescription" = fixture.old_description
RETURNING product."id", product."name", product."shortDescription";
```

Review the returned rows. If they are correct, run `COMMIT;` in the same
connection; otherwise run `ROLLBACK;`. A missing row may already have been
updated, may have been customized, or may not exist: inspect it before taking
further action. Disconnecting without committing rolls back the transaction.
IDs, categories, prices, stock, customers and historical order snapshots are
not changed.

## Adding image references to existing fixtures

The image filename column is an additive migration. After reviewing and
applying migrations to the intended demo database using the documented
deployment procedure, existing products have a `NULL` image filename. The
seed does not update existing rows. Back up the database, verify its host and
name, and use the same interactive PostgreSQL connection for these steps.

The following only assigns a filename when the known fixture still has the
expected revised name and description and no image reference. It skips
renamed, customized, missing, or already configured products. If necessary,
complete the name update above first.

```sql
SELECT current_database(), current_user;
BEGIN;

SELECT "id", "name", "shortDescription", "imageFilename"
FROM "Product"
WHERE "id" IN ('dev-sample-chair', 'dev-sample-headphones',
               'dev-sample-made-to-order', 'dev-sample-eur-only')
ORDER BY "id";
```

Confirm the fixtures, then run:

```sql
UPDATE "Product" AS product
SET "imageFilename" = fixture.filename
FROM (VALUES
  ('dev-sample-chair', 'Ergonomic Gaming Chair',
   'High-back chair with padded armrests.', 'chair.jpg'),
  ('dev-sample-headphones', 'Over-Ear Headphones',
   'Over-ear headphones with cushioned ear cups.', 'headphone.jpg'),
  ('dev-sample-made-to-order', 'Made-to-Order Gaming Chair',
   'High-back gaming chair available to order.', 'chair.jpg'),
  ('dev-sample-eur-only', 'Wired Gaming Mouse',
   'Wired mouse with side buttons.', 'mouse.jpg')
) AS fixture(id, expected_name, expected_description, filename)
WHERE product."id" = fixture.id
  AND product."name" = fixture.expected_name
  AND product."shortDescription" = fixture.expected_description
  AND product."imageFilename" IS NULL
RETURNING product."id", product."imageFilename";
```

Review the returned rows, then explicitly `COMMIT;` or `ROLLBACK;` on the same
connection. Disconnecting without committing rolls back. The uncategorized
accessory has no suitable photo and remains unchanged. This update does not
change stock, prices, customers, or historical order snapshots.
