/*
  Warnings:

  - Added the required column `subtotalAfterDiscountMinor` to the `Order` table without a default value. This is not possible if the table is not empty.
  - Added the required column `totalMinor` to the `Order` table without a default value. This is not possible if the table is not empty.
  - Added the required column `vatMinor` to the `Order` table without a default value. This is not possible if the table is not empty.
  - Added the required column `vatRateBasisPoints` to the `Order` table without a default value. This is not possible if the table is not empty.
  - Added the required column `lineTotalAfterDiscountMinor` to the `OrderItem` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "couponCategory" "ProductCategory",
ADD COLUMN     "couponCode" TEXT,
ADD COLUMN     "couponDiscountPercentage" INTEGER,
ADD COLUMN     "discountMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "subtotalAfterDiscountMinor" INTEGER,
ADD COLUMN     "totalMinor" INTEGER,
ADD COLUMN     "vatMinor" INTEGER,
ADD COLUMN     "vatRateBasisPoints" INTEGER;

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "discountMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lineTotalAfterDiscountMinor" INTEGER;

-- Backfill pre-feature orders as undiscounted orders using their country VAT.
UPDATE "Order"
SET
    "subtotalAfterDiscountMinor" = "subtotalMinor",
    "vatRateBasisPoints" = CASE "deliveryCountry"
        WHEN 'GB' THEN 2000
        WHEN 'IE' THEN 2300
    END,
    "vatMinor" = (
        ("subtotalMinor"::BIGINT * CASE "deliveryCountry"
            WHEN 'GB' THEN 2000
            WHEN 'IE' THEN 2300
        END + 5000) / 10000
    )::INTEGER,
    "totalMinor" = (
        "subtotalMinor"::BIGINT +
        ("subtotalMinor"::BIGINT * CASE "deliveryCountry"
            WHEN 'GB' THEN 2000
            WHEN 'IE' THEN 2300
        END + 5000) / 10000
    )::INTEGER;

UPDATE "OrderItem"
SET "lineTotalAfterDiscountMinor" = "lineTotalMinor";

ALTER TABLE "Order"
ALTER COLUMN "subtotalAfterDiscountMinor" SET NOT NULL,
ALTER COLUMN "totalMinor" SET NOT NULL,
ALTER COLUMN "vatMinor" SET NOT NULL,
ALTER COLUMN "vatRateBasisPoints" SET NOT NULL;

ALTER TABLE "OrderItem"
ALTER COLUMN "lineTotalAfterDiscountMinor" SET NOT NULL;
