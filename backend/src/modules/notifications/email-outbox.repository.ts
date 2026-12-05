import { randomUUID } from "node:crypto";
import { prisma } from "../../db/prisma.js";
import { createConfirmationEmail, type EmailSender } from "./email.adapter.js";

export const EMAIL_MAX_ATTEMPTS = 5;
export const EMAIL_INITIAL_RETRY_DELAY_MS = 60_000;
export const EMAIL_MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
const EMAIL_CLAIM_LEASE_MS = 2 * 60 * 1000;
const EMAIL_BATCH_SIZE = 25;

export interface EmailBatchResult {
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
}

export function emailRetryDelayMs(attempt: number): number {
  return Math.min(
    EMAIL_INITIAL_RETRY_DELAY_MS * 2 ** Math.max(0, attempt - 1),
    EMAIL_MAX_RETRY_DELAY_MS,
  );
}

export async function processEmailOutboxBatch(
  sender: EmailSender,
  now: Date = new Date(),
  batchSize: number = EMAIL_BATCH_SIZE,
): Promise<EmailBatchResult> {
  const candidates = await prisma.emailOutbox.findMany({
    where: {
      OR: [
        { status: "pending", nextAttemptAt: { lte: now } },
        { status: "processing", lockedUntil: { lte: now } },
      ],
    },
    select: { id: true },
    orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }],
    take: batchSize,
  });

  const result: EmailBatchResult = {
    claimed: 0,
    sent: 0,
    retried: 0,
    failed: 0,
  };

  for (const candidate of candidates) {
    const claimToken = randomUUID();
    const claim = await prisma.emailOutbox.updateMany({
      where: {
        id: candidate.id,
        OR: [
          { status: "pending", nextAttemptAt: { lte: now } },
          { status: "processing", lockedUntil: { lte: now } },
        ],
      },
      data: {
        status: "processing",
        attempts: { increment: 1 },
        lockedUntil: new Date(now.getTime() + EMAIL_CLAIM_LEASE_MS),
        claimToken,
      },
    });

    if (claim.count !== 1) {
      continue;
    }

    result.claimed += 1;
    const outbox = await prisma.emailOutbox.findUnique({
      where: { claimToken },
      include: {
        order: {
          include: {
            items: {
              orderBy: [{ productName: "asc" }, { id: "asc" }],
              select: { productName: true, quantity: true },
            },
          },
        },
      },
    });

    if (!outbox) {
      throw new Error("Claimed confirmation email could not be reloaded.");
    }

    const email = createConfirmationEmail({
      orderId: outbox.orderId,
      recipientEmail: outbox.recipientEmail,
      customerName: outbox.customerName,
      totalMinor: outbox.orderTotalMinor,
      currency: outbox.currency,
      items: outbox.order.items,
    });

    let deliveryPreview: string;
    try {
      const delivery = await sender.send(email, outbox.id);
      deliveryPreview = delivery.deliveryPreview;
    } catch (_error) {
      const isExhausted = outbox.attempts >= EMAIL_MAX_ATTEMPTS;
      const update = await prisma.emailOutbox.updateMany({
        where: {
          id: outbox.id,
          status: "processing",
          claimToken,
        },
        data: {
          status: isExhausted ? "failed" : "pending",
          nextAttemptAt: isExhausted
            ? now
            : new Date(now.getTime() + emailRetryDelayMs(outbox.attempts)),
          lastError: "SIMULATED_DELIVERY_FAILED",
          processedAt: isExhausted ? now : null,
          lockedUntil: null,
          claimToken: null,
        },
      });

      if (update.count === 1) {
        if (isExhausted) {
          result.failed += 1;
        } else {
          result.retried += 1;
        }
      }
      continue;
    }

    const completed = await prisma.emailOutbox.updateMany({
      where: {
        id: outbox.id,
        status: "processing",
        claimToken,
      },
      data: {
        status: "sent",
        processedAt: now,
        deliveryPreview: deliveryPreview,
        lockedUntil: null,
        claimToken: null,
        lastError: null,
      },
    });

    if (completed.count !== 1) {
      throw new Error("Could not persist confirmation email delivery.");
    }

    result.sent += 1;
  }

  return result;
}
