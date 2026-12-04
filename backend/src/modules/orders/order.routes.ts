import { Router } from "express";
import { createOrderController } from "./order.controller.js";

export const orderRoutes = Router();

orderRoutes.post("/orders", createOrderController);
