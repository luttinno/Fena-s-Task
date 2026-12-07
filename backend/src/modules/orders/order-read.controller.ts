import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../../shared/http/app-error.js";
import {
  findOrder,
  getOrderPaymentStatus,
  listOrders,
  listProducts,
} from "./order-read.repository.js";
import { toResponse } from "./order.service.js";

const pageFields = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};
const productsQuery = z
  .object({
    ...pageFields,
    search: z.string().trim().max(128).optional(),
  })
  .strict();
const ordersQuery = z
  .object({
    ...pageFields,
    search: z.string().trim().max(128).optional(),
    status: z
      .enum([
        "pending_payment",
        "paid",
        "payment_failed",
        "expired",
        "refunded",
      ])
      .optional(),
  })
  .strict();
const orderParams = z
  .object({ orderId: z.string().trim().min(1).max(128) })
  .strict();

export const listProductsController: RequestHandler = async (
  request,
  response,
) => {
  const result = productsQuery.safeParse(request.query);
  if (!result.success)
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Invalid product list parameters.",
    );
  const { page, pageSize, search } = result.data;
  response.json({ data: await listProducts(page, pageSize, search) });
};

export const listOrdersController: RequestHandler = async (
  request,
  response,
) => {
  const result = ordersQuery.safeParse(request.query);
  if (!result.success)
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Invalid order list parameters.",
    );
  const { page, pageSize, search, status } = result.data;
  response.json({ data: await listOrders(page, pageSize, search, status) });
};

export const getOrderController: RequestHandler = async (request, response) => {
  const result = orderParams.safeParse(request.params);
  if (!result.success)
    throw new AppError(400, "VALIDATION_ERROR", "Invalid order ID.");
  const order = await findOrder(result.data.orderId);
  if (!order)
    throw new AppError(404, "ORDER_NOT_FOUND", "Order was not found.");
  response.json({
    data: {
      ...toResponse(order),
      paymentExpiresAt: order.paymentExpiresAt.toISOString(),
      paymentStatus: getOrderPaymentStatus(
        order.status,
        order.payment?.status ?? null,
      ),
      refundStatus: order.refund?.status ?? null,
    },
  });
};
