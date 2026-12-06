import { prisma } from "../../db/prisma.js";

export async function listEmailActivity(page: number, pageSize: number) {
  const [jobs, total, sent, pending, failed] = await prisma.$transaction(
    [
      prisma.emailOutbox.findMany({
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
      prisma.emailOutbox.count(),
      prisma.emailOutbox.count({ where: { status: "sent" } }),
      prisma.emailOutbox.count({
        where: { status: { in: ["pending", "processing"] } },
      }),
      prisma.emailOutbox.count({ where: { status: "failed" } }),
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
