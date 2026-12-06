import { prisma } from "../../db/prisma.js";

export async function recordWorkerHeartbeat(): Promise<void> {
  await prisma.$executeRaw`
    INSERT INTO "WorkerHeartbeat" ("id", "lastSeenAt")
    VALUES ('background-worker', CURRENT_TIMESTAMP)
    ON CONFLICT ("id") DO UPDATE
    SET "lastSeenAt" = GREATEST("WorkerHeartbeat"."lastSeenAt", EXCLUDED."lastSeenAt")
  `;
}

async function readHeartbeat(): Promise<
  Array<{ lastSeenAt: Date; running: boolean }>
> {
  return prisma.$queryRaw`
    SELECT "lastSeenAt",
      "lastSeenAt" >= CURRENT_TIMESTAMP - INTERVAL '30 seconds' AS "running"
    FROM "WorkerHeartbeat" WHERE "id" = 'background-worker'
  `;
}

export async function getWorkerStatus(
  read: typeof readHeartbeat = readHeartbeat,
): Promise<{
  status: "running" | "inactive" | "unknown";
  lastSeenAt: string | null;
}> {
  try {
    const rows = await read();
    const heartbeat = rows[0];
    return {
      status: heartbeat?.running ? "running" : "inactive",
      lastSeenAt: heartbeat?.lastSeenAt.toISOString() ?? null,
    };
  } catch (error) {
    process.stderr.write(
      `${JSON.stringify({
        level: "error",
        message: "Worker status could not be determined",
        errorName: error instanceof Error ? error.name : "UnknownError",
      })}\n`,
    );
    return { status: "unknown", lastSeenAt: null };
  }
}
