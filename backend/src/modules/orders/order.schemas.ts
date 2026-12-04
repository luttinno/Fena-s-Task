import { z } from "zod";

const orderItemSchema = z
  .object({
    productId: z.string().trim().min(1).max(128),
    quantity: z.number().int().positive().max(2_147_483_647),
  })
  .strict();

export const createOrderRequestSchema = z
  .object({
    customerEmail: z.string().trim().toLowerCase().email().max(254),
    items: z.array(orderItemSchema).min(1).max(50),
    couponCode: z.string().trim().min(1).optional(),
  })
  .strict()
  .superRefine(({ items }, context) => {
    const seenProductIds = new Set<string>();

    items.forEach((item, index) => {
      if (seenProductIds.has(item.productId)) {
        context.addIssue({
          code: "custom",
          path: ["items", index, "productId"],
          message: "A product may only appear once in an order.",
        });
      }

      seenProductIds.add(item.productId);
    });
  });

export type CreateOrderInput = z.infer<typeof createOrderRequestSchema>;
