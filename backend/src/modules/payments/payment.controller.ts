import type { RequestHandler } from "express";
import { AppError } from "../../shared/http/app-error.js";
import { attemptPayment } from "./payment.service.js";
import {
  idempotencyKeySchema,
  paymentAttemptBodySchema,
  paymentAttemptParamsSchema,
} from "./payment.schemas.js";

export const paymentAttemptController: RequestHandler = async (
  request,
  response,
) => {
  const params = paymentAttemptParamsSchema.safeParse(request.params);
  const body = paymentAttemptBodySchema.safeParse(request.body);
  const idempotencyKey = idempotencyKeySchema.safeParse(
    request.header("Idempotency-Key"),
  );

  if (!params.success || !body.success || !idempotencyKey.success) {
    const issues = [
      ...(params.success ? [] : params.error.issues),
      ...(body.success ? [] : body.error.issues),
      ...(idempotencyKey.success ? [] : idempotencyKey.error.issues),
    ];

    throw new AppError(400, "VALIDATION_ERROR", "Request validation failed.", {
      details: issues.map((issue) => ({
        field: issue.path.map(String).join(".") || "Idempotency-Key",
        message: issue.message,
      })),
    });
  }

  const result = await attemptPayment(
    params.data.orderId,
    body.data.outcome,
    idempotencyKey.data,
  );

  response.status(result.idempotentReplay ? 200 : 201).json({ data: result });
};
