import type { RequestHandler } from "express";
import { AppError } from "../../shared/http/app-error.js";
import { createOrder } from "./order.service.js";
import { createOrderRequestSchema } from "./order.schemas.js";

export const createOrderController: RequestHandler = async (
  request,
  response,
) => {
  const result = createOrderRequestSchema.safeParse(request.body);

  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.map(String).join(".") || "body",
      message: issue.message,
    }));

    throw new AppError(400, "VALIDATION_ERROR", "Request validation failed.", {
      details,
    });
  }

  const order = await createOrder(result.data);
  response.status(201).json({ data: order });
};
