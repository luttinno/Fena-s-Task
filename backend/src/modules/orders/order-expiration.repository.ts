import { Prisma } from "../../generated/prisma/client.js";

const MAX_DATABASE_INTEGER = 2_147_483_647;

export async function expireOrderInTransaction(
  transaction: Prisma.TransactionClient,
  orderId: string,
  now: Date,
): Promise<boolean> {
  const order = await transaction.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (
    !order ||
    order.status !== "pending_payment" ||
    order.paymentExpiresAt > now ||
    order.stockReleasedAt !== null
  ) {
    return false;
  }

  const transition = await transaction.order.updateMany({
    where: {
      id: order.id,
      status: "pending_payment",
      paymentExpiresAt: { lte: now },
      stockReleasedAt: null,
    },
    data: { status: "expired", stockReleasedAt: now },
  });

  if (transition.count !== 1) {
    return false;
  }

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
      throw new Error("Could not safely restore stock for an expired order.");
    }
  }

  return true;
}
