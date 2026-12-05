import { Router } from "express";
import { createOrderController } from "./order.controller.js";
import {
  getOrderController,
  listOrdersController,
  listProductsController,
} from "./order-read.controller.js";

export const orderRoutes = Router();

orderRoutes.get("/products", listProductsController);
orderRoutes.get("/orders", listOrdersController);
orderRoutes.get("/orders/:orderId", getOrderController);
orderRoutes.post("/orders", createOrderController);
