import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../db/prisma.js";

export type RefundRepositoryErrorCode =
  | "order_not_found"
  | "order_not_refundable"
  | "refund_already_processed"
  | "refund_conflict";

export class RefundRepositoryError extends Error {
  constructor(readonly code: RefundRepositoryErrorCode) {
    super(code);
    this.name = "RefundRepositoryError";
  }
}

export type RefundRecord = Prisma.RefundGetPayload<{
  include: { order: true; payment: true };
}>;

export async function getRefundablePayment(
  orderId: string,
): Promise<Prisma.PaymentGetPayload<object>> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payment: true, refund: true },
  });

  if (!order) {
    throw new RefundRepositoryError("order_not_found");
  }
  if (order.refund || order.status === "refunded") {
    throw new RefundRepositoryError("refund_already_processed");
  }
  if (order.status !== "paid" || order.payment?.status !== "succeeded") {
    throw new RefundRepositoryError("order_not_refundable");
  }

  return order.payment;
}

async function resolveTransactionConflict(orderId: string): Promise<never> {
  const refund = await prisma.refund.findUnique({ where: { orderId } });
  if (refund) {
    throw new RefundRepositoryError("refund_already_processed");
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true },
  });
  if (!order) {
    throw new RefundRepositoryError("order_not_found");
  }

  throw new RefundRepositoryError("refund_conflict");
}

export async function completeFullRefund(
  orderId: string,
): Promise<RefundRecord> {
  try {
    return await prisma.$transaction(
      async (transaction) => {
        const order = await transaction.order.findUnique({
          where: { id: orderId },
          include: { payment: true, refund: true },
        });

        if (!order) {
          throw new RefundRepositoryError("order_not_found");
        }
        if (order.refund || order.status === "refunded") {
          throw new RefundRepositoryError("refund_already_processed");
        }
        if (order.status !== "paid" || order.payment?.status !== "succeeded") {
          throw new RefundRepositoryError("order_not_refundable");
        }

        const now = new Date();
        const orderUpdate = await transaction.order.updateMany({
          where: { id: order.id, status: "paid" },
          data: { status: "refunded" },
        });
        const paymentUpdate = await transaction.payment.updateMany({
          where: {
            id: order.payment.id,
            orderId: order.id,
            status: "succeeded",
          },
          data: { status: "refunded" },
        });

        if (orderUpdate.count !== 1 || paymentUpdate.count !== 1) {
          throw new RefundRepositoryError("refund_conflict");
        }

        return transaction.refund.create({
          data: {
            orderId: order.id,
            paymentId: order.payment.id,
            amountMinor: order.payment.amountMinor,
            currency: order.payment.currency,
            status: "succeeded",
            createdAt: now,
          },
          include: { order: true, payment: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof RefundRepositoryError) {
      if (error.code === "refund_conflict") {
        return resolveTransactionConflict(orderId);
      }
      throw error;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2002" || error.code === "P2034")
    ) {
      return resolveTransactionConflict(orderId);
    }

    throw error;
  }
}
