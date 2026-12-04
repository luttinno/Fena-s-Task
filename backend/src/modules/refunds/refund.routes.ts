import { Router } from "express";
import { refundController } from "./refund.controller.js";

export const refundRoutes = Router();

refundRoutes.post("/orders/:orderId/refunds", refundController);
