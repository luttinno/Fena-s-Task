import { Router } from "express";
import { prisma } from "../../db/prisma.js";
import { AppError } from "../../shared/http/app-error.js";

export const healthRoutes = Router();

healthRoutes.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

healthRoutes.get("/ready", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    throw new AppError(
      503,
      "DATABASE_UNAVAILABLE",
      "Database connection failed.",
      { cause: error },
    );
  }

  response.status(200).json({ status: "ok", database: "connected" });
});
