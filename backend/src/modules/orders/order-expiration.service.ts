import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../db/prisma.js";
import { expireOrderInTransaction } from "./order-expiration.repository.js";

const EXPIRATION_BATCH_SIZE = 50;

export async function expireDueOrders(
  now: Date = new Date(),
  batchSize: number = EXPIRATION_BATCH_SIZE,
): Promise<number> {
  const dueOrders = await prisma.order.findMany({
    where: {
      status: "pending_payment",
      paymentExpiresAt: { lte: now },
      stockReleasedAt: null,
    },
    select: { id: true },
    orderBy: [{ paymentExpiresAt: "asc" }, { id: "asc" }],
    take: batchSize,
  });

  let expiredCount = 0;
  for (const order of dueOrders) {
    const expired = await prisma.$transaction(
      (transaction) => expireOrderInTransaction(transaction, order.id, now),
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (expired) {
      expiredCount += 1;
    }
  }

  return expiredCount;
}
