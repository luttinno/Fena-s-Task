import { Router } from "express";
import { paymentAttemptController } from "./payment.controller.js";

export const paymentRoutes = Router();

paymentRoutes.post(
  "/orders/:orderId/payments/attempt",
  paymentAttemptController,
);
