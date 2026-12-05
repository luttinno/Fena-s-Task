import { AppError } from "../../shared/http/app-error.js";
import {
  createOrderRecord,
  OrderRepositoryError,
  type CreatedOrderRecord,
} from "./order.repository.js";
import type { CreateOrderInput } from "./order.schemas.js";

export interface CreatedOrder {
  id: string;
  status: string;
  customer: {
    name: string;
    email: string;
  };
  deliveryCountry: string;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  subtotalAfterDiscountMinor: number;
  vatRateBasisPoints: number;
  vatMinor: number;
  totalMinor: number;
  coupon: {
    code: string;
    discountPercentage: number;
    category: string | null;
  } | null;
  items: Array<{
    productId: string | null;
    productName: string;
    productShortDescription: string;
    productCategory: string | null;
    unitPriceMinor: number;
    quantity: number;
    lineTotalMinor: number;
    discountMinor: number;
    lineTotalAfterDiscountMinor: number;
  }>;
  createdAt: string;
}

export function toResponse(order: CreatedOrderRecord): CreatedOrder {
  let coupon: CreatedOrder["coupon"] = null;

  if (order.couponCode !== null) {
    if (order.couponDiscountPercentage === null) {
      throw new Error("Stored order coupon snapshot is incomplete.");
    }

    coupon = {
      code: order.couponCode,
      discountPercentage: order.couponDiscountPercentage,
      category: order.couponCategory,
    };
  }

  return {
    id: order.id,
    status: order.status,
    customer: {
      name: order.customerName,
      email: order.customerEmail,
    },
    deliveryCountry: order.deliveryCountry,
    currency: order.currency,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    subtotalAfterDiscountMinor: order.subtotalAfterDiscountMinor,
    vatRateBasisPoints: order.vatRateBasisPoints,
    vatMinor: order.vatMinor,
    totalMinor: order.totalMinor,
    coupon,
    items: order.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      productShortDescription: item.productShortDescription,
      productCategory: item.productCategory,
      unitPriceMinor: item.unitPriceMinor,
      quantity: item.quantity,
      lineTotalMinor: item.lineTotalMinor,
      discountMinor: item.discountMinor,
      lineTotalAfterDiscountMinor: item.lineTotalAfterDiscountMinor,
    })),
    createdAt: order.createdAt.toISOString(),
  };
}

function toApplicationError(error: OrderRepositoryError): AppError {
  switch (error.code) {
    case "customer_not_found":
      return new AppError(404, "CUSTOMER_NOT_FOUND", "Customer was not found.");
    case "customer_currency_mismatch":
      return new AppError(
        422,
        "CUSTOMER_CURRENCY_MISMATCH",
        "Customer delivery country and order currency are inconsistent.",
      );
    case "product_not_found":
      return new AppError(
        404,
        "PRODUCT_NOT_FOUND",
        "A requested product was not found.",
        {
          details: [
            {
              field: "items",
              message: `Product ${error.productId} was not found.`,
            },
          ],
        },
      );
    case "price_unavailable":
      return new AppError(
        422,
        "PRODUCT_PRICE_UNAVAILABLE",
        "A requested product has no price in the customer's order currency.",
      );
    case "insufficient_stock":
      return new AppError(
        409,
        "INSUFFICIENT_STOCK",
        "A requested quantity exceeds available stock.",
      );
    case "inventory_conflict":
      return new AppError(
        409,
        "INVENTORY_CONFLICT",
        "Inventory changed during order creation. Retry the request.",
      );
    case "total_out_of_range":
      return new AppError(
        422,
        "ORDER_TOTAL_OUT_OF_RANGE",
        "The order amount exceeds the supported range.",
      );
    case "coupon_invalid":
      return new AppError(
        422,
        "COUPON_INVALID",
        "Coupon code is invalid or does not belong to this customer.",
      );
    case "coupon_expired":
      return new AppError(422, "COUPON_EXPIRED", "This coupon has expired.");
    case "coupon_not_applicable":
      return new AppError(
        422,
        "COUPON_NOT_APPLICABLE",
        "This coupon does not apply to any products in the order.",
      );
  }
}

export async function createOrder(
  input: CreateOrderInput,
): Promise<CreatedOrder> {
  try {
    const order = await createOrderRecord(input);
    return toResponse(order);
  } catch (error) {
    if (error instanceof OrderRepositoryError) {
      throw toApplicationError(error);
    }

    throw error;
  }
}
