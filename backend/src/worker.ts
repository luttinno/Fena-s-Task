import { prisma } from "./db/prisma.js";
import { simulatedEmailSender } from "./modules/notifications/email.adapter.js";
import { processEmailOutboxBatch } from "./modules/notifications/email-outbox.repository.js";
import { recordWorkerHeartbeat } from "./modules/notifications/worker-heartbeat.js";
import { expireDueOrders } from "./modules/orders/order-expiration.service.js";

const POLL_INTERVAL_MS = 5_000;
let isRunning = true;
let isShuttingDown = false;
let activeIteration: Promise<void> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let heartbeatPending: Promise<void> | null = null;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function sendHeartbeat(): void {
  if (heartbeatPending || !isRunning) return;
  heartbeatPending = recordWorkerHeartbeat()
    .catch((error: unknown) => {
      process.stderr.write(
        `${JSON.stringify({
          level: "error",
          message: "Worker heartbeat failed",
          errorName: error instanceof Error ? error.name : "UnknownError",
        })}\n`,
      );
    })
    .finally(() => {
      heartbeatPending = null;
    });
}

async function runWorkerIteration(): Promise<void> {
  const [expiredOrders, emailResult] = await Promise.all([
    expireDueOrders(),
    processEmailOutboxBatch(simulatedEmailSender),
  ]);

  if (expiredOrders > 0 || emailResult.claimed > 0) {
    process.stdout.write(
      `${JSON.stringify({
        level: "info",
        message: "Worker batch completed",
        expiredOrders,
        emailsClaimed: emailResult.claimed,
        emailsSent: emailResult.sent,
        emailsRetried: emailResult.retried,
        emailsFailed: emailResult.failed,
      })}\n`,
    );
  }
}

async function runWorker(): Promise<void> {
  await prisma.$connect();
  if (!isRunning) return;
  process.stdout.write(
    `${JSON.stringify({ level: "info", message: "Background worker started" })}\n`,
  );

  sendHeartbeat();
  heartbeatTimer = setInterval(sendHeartbeat, POLL_INTERVAL_MS);
  while (isRunning) {
    activeIteration = runWorkerIteration().catch((error: unknown) => {
      const errorName = error instanceof Error ? error.name : "UnknownError";
      process.stderr.write(
        `${JSON.stringify({
          level: "error",
          message: "Background worker iteration failed",
          errorName,
        })}\n`,
      );
    });
    await activeIteration;
    activeIteration = null;

    if (isRunning) {
      await wait(POLL_INTERVAL_MS);
    }
  }
}

async function shutdown(): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  isRunning = false;
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  await activeIteration;
  await heartbeatPending;
  await prisma.$disconnect();
  process.stdout.write(
    `${JSON.stringify({ level: "info", message: "Background worker stopped" })}\n`,
  );
}

process.once("SIGINT", () => {
  void shutdown().catch(() => {
    process.exitCode = 1;
  });
});
process.once("SIGTERM", () => {
  void shutdown().catch(() => {
    process.exitCode = 1;
  });
});

void runWorker().catch(async (error: unknown) => {
  const errorName = error instanceof Error ? error.name : "UnknownError";
  process.stderr.write(
    `${JSON.stringify({
      level: "error",
      message: "Background worker failed to start",
      errorName,
    })}\n`,
  );
  process.exitCode = 1;
  await prisma.$disconnect();
});
