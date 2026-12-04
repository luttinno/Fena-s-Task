import { z } from "zod";

export const paymentAttemptParamsSchema = z
  .object({
    orderId: z.string().trim().min(1).max(128),
  })
  .strict();

export const paymentAttemptBodySchema = z
  .object({
    outcome: z.enum(["succeeded", "failed"]),
  })
  .strict();

export const idempotencyKeySchema = z.string().trim().min(1).max(128);

export type PaymentOutcome = z.infer<
  typeof paymentAttemptBodySchema
>["outcome"];
