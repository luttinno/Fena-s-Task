import { Prisma } from "../../generated/prisma/client.js";
import type { CreateOrderInput } from "./order.schemas.js";
import { prisma } from "../../db/prisma.js";

const MAX_DATABASE_INTEGER = 2_147_483_647;

export type OrderRepositoryErrorCode =
  | "customer_not_found"
  | "customer_currency_mismatch"
  | "product_not_found"
  | "price_unavailable"
  | "insufficient_stock"
  | "inventory_conflict"
  | "total_out_of_range";

export class OrderRepositoryError extends Error {
  constructor(
    readonly code: OrderRepositoryErrorCode,
    readonly productId?: string,
  ) {
    super(code);
    this.name = "OrderRepositoryError";
  }
}

export type CreatedOrderRecord = Prisma.OrderGetPayload<{
  include: { items: true };
}>;

export async function createOrderRecord(
  input: CreateOrderInput,
): Promise<CreatedOrderRecord> {
  try {
    return await prisma.$transaction(
      async (transaction) => {
        const customer = await transaction.customer.findFirst({
          where: {
            email: { equals: input.customerEmail, mode: "insensitive" },
          },
        });

        if (!customer) {
          throw new OrderRepositoryError("customer_not_found");
        }

        if (
          (customer.deliveryCountry === "GB" &&
            customer.orderCurrency !== "GBP") ||
          (customer.deliveryCountry === "IE" &&
            customer.orderCurrency !== "EUR")
        ) {
          throw new OrderRepositoryError("customer_currency_mismatch");
        }

        const products = await transaction.product.findMany({
          where: { id: { in: input.items.map(({ productId }) => productId) } },
        });
        const productsById = new Map(
          products.map((product) => [product.id, product]),
        );

        const orderItems = input.items.map(({ productId, quantity }) => {
          const product = productsById.get(productId);

          if (!product) {
            throw new OrderRepositoryError("product_not_found", productId);
          }

          const unitPriceMinor =
            customer.orderCurrency === "GBP"
              ? product.priceListGbpMinor
              : product.priceListEurMinor;

          if (unitPriceMinor === null) {
            throw new OrderRepositoryError("price_unavailable", productId);
          }

          const lineTotalMinor = unitPriceMinor * quantity;

          if (
            !Number.isSafeInteger(unitPriceMinor) ||
            unitPriceMinor < 0 ||
            !Number.isSafeInteger(lineTotalMinor) ||
            lineTotalMinor > MAX_DATABASE_INTEGER
          ) {
            throw new OrderRepositoryError("total_out_of_range", productId);
          }

          if (
            !product.allowSellingWhenOutOfStock &&
            product.inStock < quantity
          ) {
            throw new OrderRepositoryError("insufficient_stock", productId);
          }

          return {
            product,
            quantity,
            reservedQuantity: product.allowSellingWhenOutOfStock
              ? Math.min(product.inStock, quantity)
              : quantity,
            unitPriceMinor,
            lineTotalMinor,
          };
        });

        const subtotalMinor = orderItems.reduce(
          (subtotal, item) => subtotal + item.lineTotalMinor,
          0,
        );

        if (
          !Number.isSafeInteger(subtotalMinor) ||
          subtotalMinor > MAX_DATABASE_INTEGER
        ) {
          throw new OrderRepositoryError("total_out_of_range");
        }

        for (const item of [...orderItems].sort((left, right) =>
          left.product.id < right.product.id
            ? -1
            : left.product.id > right.product.id
              ? 1
              : 0,
        )) {
          if (item.reservedQuantity === 0) {
            continue;
          }

          const updateResult = await transaction.product.updateMany({
            where: {
              id: item.product.id,
              inStock: { gte: item.reservedQuantity },
            },
            data: { inStock: { decrement: item.reservedQuantity } },
          });

          if (updateResult.count !== 1) {
            throw new OrderRepositoryError(
              "inventory_conflict",
              item.product.id,
            );
          }
        }

        return transaction.order.create({
          data: {
            customerId: customer.id,
            customerName: customer.name,
            customerEmail: customer.email,
            deliveryCountry: customer.deliveryCountry,
            currency: customer.orderCurrency,
            subtotalMinor,
            items: {
              create: orderItems.map((item) => ({
                productId: item.product.id,
                productName: item.product.name,
                productShortDescription: item.product.shortDescription,
                productCategory: item.product.category,
                unitPriceMinor: item.unitPriceMinor,
                quantity: item.quantity,
                reservedQuantity: item.reservedQuantity,
                lineTotalMinor: item.lineTotalMinor,
              })),
            },
          },
          include: { items: true },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof OrderRepositoryError) {
      throw error;
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      throw new OrderRepositoryError("inventory_conflict");
    }

    throw error;
  }
}
