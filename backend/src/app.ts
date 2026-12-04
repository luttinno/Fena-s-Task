import express from "express";
import { healthRoutes } from "./modules/health/health.routes.js";
import { errorHandler, notFoundHandler } from "./shared/http/error-handler.js";

export const app = express();

app.disable("x-powered-by");
app.use("/api", healthRoutes);
app.use(notFoundHandler);
app.use(errorHandler);
