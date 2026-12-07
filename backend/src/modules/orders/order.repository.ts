import { Prisma } from "../../generated/prisma/client.js";
import { z } from "zod";
import { VAT_RATES } from "../../config/vat-rates.js";
import type { CreateOrderInput } from "./order.schemas.js";
import { prisma } from "../../db/prisma.js";
import {
  calculateOrder,
  OrderCalculationError,
  type DiscountCouponTerms,
  type OrderCalculation,
} from "./order-calculator.js";

const MAX_DATABASE_INTEGER = 2_147_483_647;
export const PAYMENT_EXPIRATION_DELAY_MS = 10 * 60 * 1000;

const couponSchema = z
  .object({
    code: z.string().trim().min(1),
    expired: z.boolean(),
    discountPercentage: z.number().int().min(1).max(100),
    category: z.enum(["furniture", "electronics"]).nullable(),
  })
  .strict();

export type OrderRepositoryErrorCode =
  | "customer_not_found"
  | "customer_currency_mismatch"
  | "product_not_found"
  | "price_unavailable"
  | "insufficient_stock"
  | "inventory_conflict"
  | "total_out_of_range"
  | "coupon_invalid"
  | "coupon_expired"
  | "coupon_not_applicable";

export class OrderRepositoryError extends Error {
  constructor(
    readonly code: OrderRepositoryErrorCode,
    readonly productId?: string,
  ) {
    super(code);
    this.name = "OrderRepositoryError";
  }
}

function isTransactionConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === "P2034") return true;
  if (error.code !== "P2010") return false;
  const adapterError = error.meta?.driverAdapterError;
  if (
    typeof adapterError !== "object" ||
    adapterError === null ||
    !("cause" in adapterError)
  ) {
    return false;
  }
  const cause = adapterError.cause;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "originalCode" in cause &&
    cause.originalCode === "40001"
  );
}

export type CreatedOrderRecord = Prisma.OrderGetPayload<{
  include: { items: true };
}>;

function couponHasCode(value: Prisma.JsonValue, code: string): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    "code" in value &&
    typeof value.code === "string" &&
    value.code === code
  );
}

function getCoupon(
  customerCoupons: Prisma.JsonValue,
  requestedCode: string | undefined,
): DiscountCouponTerms | null {
  if (requestedCode === undefined) {
    return null;
  }

  if (!Array.isArray(customerCoupons)) {
    throw new OrderRepositoryError("coupon_invalid");
  }

  const matches = customerCoupons.filter((entry) =>
    couponHasCode(entry, requestedCode),
  );

  if (matches.length !== 1) {
    throw new OrderRepositoryError("coupon_invalid");
  }

  const result = couponSchema.safeParse(matches[0]);

  if (!result.success) {
    throw new OrderRepositoryError("coupon_invalid");
  }

  if (result.data.expired) {
    throw new OrderRepositoryError("coupon_expired");
  }

  return {
    code: result.data.code,
    discountPercentage: result.data.discountPercentage,
    category: result.data.category,
  };
}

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

        const coupon = getCoupon(customer.discountCoupons, input.couponCode);
        // Lock even zero-stock backorder products against concurrent archival.
        await transaction.$queryRaw`
          SELECT "id" FROM "Product"
          WHERE "id" IN (${Prisma.join(
            input.items.map(({ productId }) => productId),
          )})
          ORDER BY "id"
          FOR UPDATE
        `;
        const products = await transaction.product.findMany({
          where: {
            id: { in: input.items.map(({ productId }) => productId) },
            isActive: true,
          },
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

        if (
          coupon !== null &&
          !orderItems.some(
            (item) =>
              coupon.category === null ||
              item.product.category === coupon.category,
          )
        ) {
          throw new OrderRepositoryError("coupon_not_applicable");
        }

        const vatRate = VAT_RATES[customer.deliveryCountry];
        let calculation: OrderCalculation;
        const createdAt = new Date();

        try {
          calculation = calculateOrder(
            orderItems.map((item) => ({
              category: item.product.category,
              lineTotalMinor: item.lineTotalMinor,
            })),
            coupon,
            vatRate.basisPoints,
          );
        } catch (error) {
          if (error instanceof OrderCalculationError) {
            throw new OrderRepositoryError("total_out_of_range");
          }

          throw error;
        }

        const orderLines = orderItems.map((item, index) => ({
          ...item,
          ...calculation.lines[index],
        }));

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
            subtotalMinor: calculation.subtotalMinor,
            discountMinor: calculation.discountMinor,
            subtotalAfterDiscountMinor: calculation.subtotalAfterDiscountMinor,
            vatRateBasisPoints: calculation.vatRateBasisPoints,
            vatMinor: calculation.vatMinor,
            totalMinor: calculation.totalMinor,
            couponCode: coupon?.code ?? null,
            couponDiscountPercentage: coupon?.discountPercentage ?? null,
            couponCategory: coupon?.category ?? null,
            createdAt,
            paymentExpiresAt: new Date(
              createdAt.getTime() + PAYMENT_EXPIRATION_DELAY_MS,
            ),
            items: {
              create: orderLines.map((item) => ({
                productId: item.product.id,
                productName: item.product.name,
                productShortDescription: item.product.shortDescription,
                productCategory: item.product.category,
                unitPriceMinor: item.unitPriceMinor,
                quantity: item.quantity,
                reservedQuantity: item.reservedQuantity,
                lineTotalMinor: item.lineTotalMinor,
                discountMinor: item.discountMinor,
                lineTotalAfterDiscountMinor: item.lineTotalAfterDiscountMinor,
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

    if (error instanceof OrderCalculationError) {
      throw new OrderRepositoryError("total_out_of_range");
    }

    if (isTransactionConflict(error)) {
      throw new OrderRepositoryError("inventory_conflict");
    }

    throw error;
  }
}
