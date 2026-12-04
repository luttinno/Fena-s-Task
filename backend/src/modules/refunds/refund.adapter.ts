import type { Currency } from "../../generated/prisma/client.js";

export interface SimulatedRefundRequest {
  amountMinor: number;
  currency: Currency;
}

export interface SimulatedRefundResult {
  status: "succeeded";
}

export const simulatedRefundAdapter = {
  async refund(
    _request: SimulatedRefundRequest,
  ): Promise<SimulatedRefundResult> {
    return { status: "succeeded" };
  },
};
