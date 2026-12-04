import type { RequestHandler } from "express";
import { AppError } from "../../shared/http/app-error.js";
import { refundPaidOrder } from "./refund.service.js";
import {
  refundParamsSchema,
  refundRequestBodySchema,
} from "./refund.schemas.js";

export const refundController: RequestHandler = async (request, response) => {
  const params = refundParamsSchema.safeParse(request.params);
  const body = refundRequestBodySchema.safeParse(request.body);

  if (!params.success || !body.success) {
    const issues = [
      ...(params.success ? [] : params.error.issues),
      ...(body.success ? [] : body.error.issues),
    ];

    throw new AppError(400, "VALIDATION_ERROR", "Request validation failed.", {
      details: issues.map((issue) => ({
        field: issue.path.map(String).join(".") || "body",
        message: issue.message,
      })),
    });
  }

  const result = await refundPaidOrder(params.data.orderId);
  response.status(201).json({ data: result });
};
