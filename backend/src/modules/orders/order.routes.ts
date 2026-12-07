import { Router } from "express";
import { createOrderController } from "./order.controller.js";
import {
  getOrderController,
  listOrdersController,
  listProductsController,
} from "./order-read.controller.js";
import { getProductImageController } from "../products/product-image.controller.js";

export const orderRoutes = Router();

orderRoutes.get("/products", listProductsController);
orderRoutes.get("/products/:productId/image", getProductImageController);
orderRoutes.get("/orders", listOrdersController);
orderRoutes.get("/orders/:orderId", getOrderController);
orderRoutes.post("/orders", createOrderController);
