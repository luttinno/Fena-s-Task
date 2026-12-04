import { z } from "zod";

export const refundParamsSchema = z
  .object({
    orderId: z.string().trim().min(1).max(128),
  })
  .strict();

export const refundRequestBodySchema = z.object({}).strict().optional();
