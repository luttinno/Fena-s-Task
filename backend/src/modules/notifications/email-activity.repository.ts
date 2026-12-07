import { prisma } from "../../db/prisma.js";
import type {
  EmailOutboxStatus,
  Prisma,
} from "../../generated/prisma/client.js";

export async function listEmailActivity(
  page: number,
  pageSize: number,
  search?: string,
  status?: EmailOutboxStatus,
) {
  const where: Prisma.EmailOutboxWhereInput = {
    ...(search
      ? { recipientEmail: { contains: search, mode: "insensitive" } }
      : {}),
    ...(status ? { status } : {}),
  };
  const [jobs, total, sent, pending, failed] = await prisma.$transaction(
    [
      prisma.emailOutbox.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          orderId: true,
          recipientEmail: true,
          status: true,
          attempts: true,
          createdAt: true,
          processedAt: true,
          lastError: true,
        },
      }),
      prisma.emailOutbox.count({ where }),
      prisma.emailOutbox.count({ where: { AND: [where, { status: "sent" }] } }),
      prisma.emailOutbox.count({
        where: { AND: [where, { status: { in: ["pending", "processing"] } }] },
      }),
      prisma.emailOutbox.count({
        where: { AND: [where, { status: "failed" }] },
      }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return {
    items: jobs.map((job) => ({
      ...job,
      createdAt: job.createdAt.toISOString(),
      processedAt: job.processedAt?.toISOString() ?? null,
      lastError:
        job.lastError === "SIMULATED_DELIVERY_FAILED"
          ? job.lastError
          : job.lastError
            ? "EMAIL_DELIVERY_FAILED"
            : null,
    })),
    summary: { total, sent, pending, failed },
    page,
    hasMore: page * pageSize < total,
  };
}
