import express from "express";
import { healthRoutes } from "./modules/health/health.routes.js";
import { orderRoutes } from "./modules/orders/order.routes.js";
import { paymentRoutes } from "./modules/payments/payment.routes.js";
import { refundRoutes } from "./modules/refunds/refund.routes.js";
import { emailActivityRoutes } from "./modules/notifications/email-activity.routes.js";
import { errorHandler, notFoundHandler } from "./shared/http/error-handler.js";

export const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use(
  "/api",
  healthRoutes,
  orderRoutes,
  paymentRoutes,
  refundRoutes,
  emailActivityRoutes,
);
app.use(notFoundHandler);
app.use(errorHandler);
