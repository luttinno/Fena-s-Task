import { Router } from "express";
import { z } from "zod";
import { EmailOutboxStatus } from "../../generated/prisma/enums.js";
import { AppError } from "../../shared/http/app-error.js";
import { listEmailActivity } from "./email-activity.repository.js";
import { getWorkerStatus } from "./worker-heartbeat.js";

const listQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(128).optional(),
    status: z.enum(EmailOutboxStatus).optional(),
  })
  .strict();

export const emailActivityRoutes = Router();

emailActivityRoutes.get("/email-activity", async (request, response) => {
  const result = listQuery.safeParse(request.query);
  if (!result.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Invalid email activity parameters.",
    );
  }
  const { page, pageSize, search, status } = result.data;
  response.json({
    data: await listEmailActivity(page, pageSize, search, status),
  });
});

emailActivityRoutes.get("/worker-status", async (_request, response) => {
  response.json({ data: await getWorkerStatus() });
});
