import { AppError } from "../../shared/http/app-error.js";
import { simulatedRefundAdapter } from "./refund.adapter.js";
import {
  completeFullRefund,
  getRefundablePayment,
  RefundRepositoryError,
} from "./refund.repository.js";

export interface FullRefundResponse {
  refund: {
    id: string;
    orderId: string;
    paymentId: string;
    amountMinor: number;
    currency: string;
    status: string;
    createdAt: string;
  };
  order: {
    status: string;
    totalMinor: number;
  };
  payment: {
    status: string;
    amountMinor: number;
    currency: string;
  };
}

function toApplicationError(error: RefundRepositoryError): AppError {
  switch (error.code) {
    case "order_not_found":
      return new AppError(404, "ORDER_NOT_FOUND", "Order was not found.");
    case "order_not_refundable":
      return new AppError(
        409,
        "ORDER_NOT_REFUNDABLE",
        "Only an order with a successful payment can be refunded.",
      );
    case "refund_already_processed":
      return new AppError(
        409,
        "REFUND_ALREADY_PROCESSED",
        "A refund has already been processed for this order.",
      );
    case "refund_conflict":
      return new AppError(
        409,
        "REFUND_CONFLICT",
        "Another request changed this order. Retry the refund request.",
      );
  }
}

export async function refundPaidOrder(
  orderId: string,
): Promise<FullRefundResponse> {
  try {
    const payment = await getRefundablePayment(orderId);
    const simulation = await simulatedRefundAdapter.refund({
      amountMinor: payment.amountMinor,
      currency: payment.currency,
    });

    if (simulation.status !== "succeeded") {
      throw new AppError(
        502,
        "REFUND_SIMULATION_FAILED",
        "The simulated refund could not be completed.",
      );
    }

    const refund = await completeFullRefund(orderId);

    return {
      refund: {
        id: refund.id,
        orderId: refund.orderId,
        paymentId: refund.paymentId,
        amountMinor: refund.amountMinor,
        currency: refund.currency,
        status: refund.status,
        createdAt: refund.createdAt.toISOString(),
      },
      order: {
        status: refund.order.status,
        totalMinor: refund.order.totalMinor,
      },
      payment: {
        status: refund.payment.status,
        amountMinor: refund.payment.amountMinor,
        currency: refund.payment.currency,
      },
    };
  } catch (error) {
    if (error instanceof RefundRepositoryError) {
      throw toApplicationError(error);
    }
    throw error;
  }
}
