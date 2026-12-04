import { AppError } from "../../shared/http/app-error.js";
import {
  PaymentRepositoryError,
  processPayment,
} from "./payment.repository.js";
import type { PaymentOutcome } from "./payment.schemas.js";

export interface PaymentAttemptResponse {
  payment: {
    id: string;
    orderId: string;
    status: PaymentOutcome | "refunded";
    amountMinor: number;
    currency: string;
    createdAt: string;
  };
  order: {
    status: string;
    subtotalMinor: number;
    discountMinor: number;
    subtotalAfterDiscountMinor: number;
    vatMinor: number;
    totalMinor: number;
  };
  idempotentReplay: boolean;
}

function toApplicationError(error: PaymentRepositoryError): AppError {
  switch (error.code) {
    case "order_not_found":
      return new AppError(404, "ORDER_NOT_FOUND", "Order was not found.");
    case "order_not_payable":
      return new AppError(
        409,
        "ORDER_NOT_PAYABLE",
        "Order cannot be paid in its current state.",
      );
    case "order_expired":
      return new AppError(
        409,
        "ORDER_EXPIRED",
        "Order payment window has expired.",
      );
    case "idempotency_conflict":
      return new AppError(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "Idempotency key was already used for a different payment request.",
      );
    case "payment_already_processed":
      return new AppError(
        409,
        "PAYMENT_ALREADY_PROCESSED",
        "A payment has already been processed for this order.",
      );
    case "payment_conflict":
      return new AppError(
        409,
        "PAYMENT_CONFLICT",
        "Another payment request changed this order. Retry with a new idempotency key.",
      );
    case "inventory_release_failed":
      return new AppError(
        409,
        "INVENTORY_RELEASE_FAILED",
        "Reserved inventory could not be safely released.",
      );
  }
}

export async function attemptPayment(
  orderId: string,
  outcome: PaymentOutcome,
  idempotencyKey: string,
): Promise<PaymentAttemptResponse> {
  try {
    const result = await processPayment(orderId, outcome, idempotencyKey);
    const { payment } = result;

    return {
      payment: {
        id: payment.id,
        orderId: payment.orderId,
        status: payment.status,
        amountMinor: payment.amountMinor,
        currency: payment.currency,
        createdAt: payment.createdAt.toISOString(),
      },
      order: {
        status: payment.order.status,
        subtotalMinor: payment.order.subtotalMinor,
        discountMinor: payment.order.discountMinor,
        subtotalAfterDiscountMinor: payment.order.subtotalAfterDiscountMinor,
        vatMinor: payment.order.vatMinor,
        totalMinor: payment.order.totalMinor,
      },
      idempotentReplay: result.replayed,
    };
  } catch (error) {
    if (error instanceof PaymentRepositoryError) {
      throw toApplicationError(error);
    }

    throw error;
  }
}
