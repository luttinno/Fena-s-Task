-- CreateEnum
CREATE TYPE "EmailOutboxStatus" AS ENUM ('pending', 'processing', 'sent', 'failed');

-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'expired';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "paymentExpiresAt" TIMESTAMP(3);

UPDATE "Order"
SET "paymentExpiresAt" = "createdAt" + INTERVAL '10 minutes';

ALTER TABLE "Order"
ALTER COLUMN "paymentExpiresAt"
SET DEFAULT (CURRENT_TIMESTAMP + INTERVAL '10 minutes'),
ALTER COLUMN "paymentExpiresAt" SET NOT NULL;

-- CreateTable
CREATE TABLE "EmailOutbox" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "orderTotalMinor" INTEGER NOT NULL,
    "currency" "Currency" NOT NULL,
    "status" "EmailOutboxStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "claimToken" TEXT,
    "lastError" TEXT,
    "deliveryPreview" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailOutbox_orderId_key" ON "EmailOutbox"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "EmailOutbox_claimToken_key" ON "EmailOutbox"("claimToken");

-- CreateIndex
CREATE INDEX "EmailOutbox_status_nextAttemptAt_idx" ON "EmailOutbox"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "EmailOutbox_status_lockedUntil_idx" ON "EmailOutbox"("status", "lockedUntil");

-- CreateIndex
CREATE INDEX "Order_status_paymentExpiresAt_idx" ON "Order"("status", "paymentExpiresAt");

-- AddForeignKey
ALTER TABLE "EmailOutbox" ADD CONSTRAINT "EmailOutbox_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
