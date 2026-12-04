import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../db/prisma.js";
import { expireOrderInTransaction } from "../orders/order-expiration.repository.js";
import type { PaymentOutcome } from "./payment.schemas.js";

const MAX_DATABASE_INTEGER = 2_147_483_647;

export type PaymentRepositoryErrorCode =
  | "order_not_found"
  | "order_not_payable"
  | "order_expired"
  | "idempotency_conflict"
  | "payment_already_processed"
  | "payment_conflict"
  | "inventory_release_failed";

export class PaymentRepositoryError extends Error {
  constructor(readonly code: PaymentRepositoryErrorCode) {
    super(code);
    this.name = "PaymentRepositoryError";
  }
}

export type PaymentRecord = Prisma.PaymentGetPayload<{
  include: { order: true };
}>;

export interface ProcessedPayment {
  payment: PaymentRecord;
  replayed: boolean;
}

function isMatchingIdempotentRequest(
  payment: PaymentRecord,
  orderId: string,
  outcome: PaymentOutcome,
): boolean {
  return payment.orderId === orderId && payment.status === outcome;
}

async function resolveTransactionConflict(
  orderId: string,
  outcome: PaymentOutcome,
  idempotencyKey: string,
): Promise<ProcessedPayment> {
  const paymentByKey = await prisma.payment.findUnique({
    where: { idempotencyKey },
    include: { order: true },
  });

  if (paymentByKey) {
    if (!isMatchingIdempotentRequest(paymentByKey, orderId, outcome)) {
      throw new PaymentRepositoryError("idempotency_conflict");
    }

    return { payment: paymentByKey, replayed: true };
  }

  const paymentForOrder = await prisma.payment.findUnique({
    where: { orderId },
    include: { order: true },
  });

  if (paymentForOrder) {
    throw new PaymentRepositoryError("payment_already_processed");
  }

  const order = await prisma.order.findUnique({ where: { id: orderId } });

  if (!order) {
    throw new PaymentRepositoryError("order_not_found");
  }

  if (order.status !== "pending_payment") {
    if (order.status === "expired") {
      throw new PaymentRepositoryError("order_expired");
    }

    throw new PaymentRepositoryError("order_not_payable");
  }

  if (order.paymentExpiresAt <= new Date()) {
    throw new PaymentRepositoryError("order_expired");
  }

  throw new PaymentRepositoryError("payment_conflict");
}

export async function processPayment(
  orderId: string,
  outcome: PaymentOutcome,
  idempotencyKey: string,
): Promise<ProcessedPayment> {
  const existingPayment = await prisma.payment.findUnique({
    where: { idempotencyKey },
    include: { order: true },
  });

  if (existingPayment) {
    if (!isMatchingIdempotentRequest(existingPayment, orderId, outcome)) {
      throw new PaymentRepositoryError("idempotency_conflict");
    }

    return { payment: existingPayment, replayed: true };
  }

  try {
    const result = await prisma.$transaction(
      async (transaction) => {
        const order = await transaction.order.findUnique({
          where: { id: orderId },
          include: { items: true },
        });

        if (!order) {
          throw new PaymentRepositoryError("order_not_found");
        }

        if (order.status === "expired") {
          throw new PaymentRepositoryError("order_expired");
        }

        if (order.status !== "pending_payment") {
          throw new PaymentRepositoryError("order_not_payable");
        }

        const now = new Date();
        if (order.paymentExpiresAt <= now) {
          const expired = await expireOrderInTransaction(
            transaction,
            order.id,
            now,
          );
          if (expired) {
            return { kind: "expired" as const };
          }

          throw new PaymentRepositoryError("order_not_payable");
        }

        const updatedOrder = await transaction.order.updateMany({
          where: {
            id: order.id,
            status: "pending_payment",
            paymentExpiresAt: { gt: now },
          },
          data: {
            status: outcome === "succeeded" ? "paid" : "payment_failed",
            ...(outcome === "failed" ? { stockReleasedAt: new Date() } : {}),
          },
        });

        if (updatedOrder.count !== 1) {
          const expired = await expireOrderInTransaction(
            transaction,
            order.id,
            new Date(),
          );
          if (expired) {
            return { kind: "expired" as const };
          }

          throw new PaymentRepositoryError("order_not_payable");
        }

        if (outcome === "failed") {
          const itemsToRelease = order.items
            .filter(
              (item): item is typeof item & { productId: string } =>
                item.productId !== null && item.reservedQuantity > 0,
            )
            .sort((left, right) =>
              left.productId < right.productId
                ? -1
                : left.productId > right.productId
                  ? 1
                  : 0,
            );

          for (const item of itemsToRelease) {
            const restored = await transaction.product.updateMany({
              where: {
                id: item.productId,
                inStock: { lte: MAX_DATABASE_INTEGER - item.reservedQuantity },
              },
              data: { inStock: { increment: item.reservedQuantity } },
            });

            if (restored.count !== 1) {
              throw new PaymentRepositoryError("inventory_release_failed");
            }
          }
        }

        const payment = await transaction.payment.create({
          data: {
            orderId: order.id,
            idempotencyKey,
            status: outcome,
            amountMinor: order.totalMinor,
            currency: order.currency,
          },
          include: { order: true },
        });
        if (outcome === "succeeded") {
          await transaction.emailOutbox.create({
            data: {
              orderId: order.id,
              recipientEmail: order.customerEmail,
              customerName: order.customerName,
              orderTotalMinor: order.totalMinor,
              currency: order.currency,
            },
          });
        }

        return { kind: "payment" as const, payment };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    if (result.kind === "expired") {
      throw new PaymentRepositoryError("order_expired");
    }

    return { payment: result.payment, replayed: false };
  } catch (error) {
    if (error instanceof PaymentRepositoryError) {
      if (error.code === "order_not_payable") {
        return resolveTransactionConflict(orderId, outcome, idempotencyKey);
      }

      throw error;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2002" || error.code === "P2034")
    ) {
      return resolveTransactionConflict(orderId, outcome, idempotencyKey);
    }

    throw error;
  }
}
