import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../../app.js";
import { prisma } from "../../db/prisma.js";
import type { ConfirmationEmail, EmailSender } from "./email.adapter.js";
import {
  EMAIL_MAX_ATTEMPTS,
  processEmailOutboxBatch,
} from "./email-outbox.repository.js";
import { getWorkerStatus, recordWorkerHeartbeat } from "./worker-heartbeat.js";

interface ApiResponse {
  data?: { id: string };
  error?: { code: string };
}

const suffix = randomUUID().replaceAll("-", "");
const customerId = `email-test-customer-${suffix}`;
const customerEmail = `email-${suffix}@example.test`;
const productId = `email-test-product-${suffix}`;
const secondProductId = `email-test-accessory-${suffix}`;
let server: Server;
let baseUrl: string;
let heartbeatFixtureCreated = false;

async function createPaidOrder(): Promise<string> {
  const orderResponse = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      customerEmail,
      items: [
        { productId, quantity: 2 },
        { productId: secondProductId, quantity: 3 },
      ],
    }),
  });
  const orderBody = (await orderResponse.json()) as ApiResponse;
  assert.equal(orderResponse.status, 201, orderBody.error?.code);
  assert.ok(orderBody.data?.id);

  const paymentIdempotencyKey = randomUUID();
  const paymentResponse = await fetch(
    `${baseUrl}/api/orders/${orderBody.data.id}/payments/attempt`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": paymentIdempotencyKey,
      },
      body: JSON.stringify({ outcome: "succeeded" }),
    },
  );
  const paymentBody = (await paymentResponse.json()) as ApiResponse;
  assert.equal(paymentResponse.status, 201, paymentBody.error?.code);
  const replayResponse = await fetch(
    `${baseUrl}/api/orders/${orderBody.data.id}/payments/attempt`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": paymentIdempotencyKey,
      },
      body: JSON.stringify({ outcome: "succeeded" }),
    },
  );
  assert.equal(replayResponse.status, 200);
  assert.equal(
    await prisma.emailOutbox.count({ where: { orderId: orderBody.data.id } }),
    1,
  );
  return orderBody.data.id;
}

before(async () => {
  await prisma.$connect();
  assert.equal(
    await prisma.workerHeartbeat.count({ where: { id: "background-worker" } }),
    0,
    "Use a disposable test database without a worker heartbeat.",
  );
  await prisma.customer.create({
    data: {
      id: customerId,
      name: "Email Integration Test Customer",
      email: customerEmail,
      deliveryCountry: "GB",
      orderCurrency: "GBP",
    },
  });
  await prisma.product.create({
    data: {
      id: productId,
      name: "Email Integration Test Product",
      shortDescription: "Fictional product for email worker tests.",
      inStock: 50,
      allowSellingWhenOutOfStock: false,
      category: null,
      priceListGbpMinor: 1250,
      priceListEurMinor: 1500,
    },
  });
  await prisma.product.create({
    data: {
      id: secondProductId,
      name: "Email Integration Test Accessory",
      shortDescription: "Another fictional product for email worker tests.",
      inStock: 50,
      allowSellingWhenOutOfStock: false,
      category: null,
      priceListGbpMinor: 500,
      priceListEurMinor: 600,
    },
  });

  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Could not determine the test server address.");
  }

  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  await prisma.$transaction([
    ...(heartbeatFixtureCreated
      ? [
          prisma.workerHeartbeat.deleteMany({
            where: { id: "background-worker" },
          }),
        ]
      : []),
    prisma.order.deleteMany({ where: { customerId } }),
    prisma.product.deleteMany({
      where: { id: { in: [productId, secondProductId] } },
    }),
    prisma.customer.deleteMany({ where: { id: customerId } }),
  ]);
  await prisma.$disconnect();
});

test("email activity returns real jobs, totals and stable newest-first pagination", async () => {
  const first = await createPaidOrder();
  const second = await createPaidOrder();
  const third = await createPaidOrder();
  await Promise.all([
    prisma.emailOutbox.update({
      where: { orderId: first },
      data: {
        createdAt: new Date("2030-01-01T00:00:00Z"),
        status: "sent",
        processedAt: new Date("2030-01-01T00:01:00Z"),
      },
    }),
    prisma.emailOutbox.update({
      where: { orderId: second },
      data: {
        createdAt: new Date("2030-01-02T00:00:00Z"),
        status: "failed",
        lastError: "private diagnostic",
      },
    }),
    prisma.emailOutbox.update({
      where: { orderId: third },
      data: { createdAt: new Date("2030-01-03T00:00:00Z"), status: "pending" },
    }),
  ]);
  const response = await fetch(
    `${baseUrl}/api/email-activity?page=1&pageSize=2`,
  );
  assert.equal(response.status, 200);
  const { data } = (await response.json()) as {
    data: {
      items: Array<{
        id: string;
        orderId: string;
        recipientEmail: string;
        lastError: string | null;
      }>;
      summary: { total: number; sent: number; failed: number; pending: number };
      page: number;
      hasMore: boolean;
    };
  };
  assert.deepEqual(
    data.items.map((item) => item.orderId),
    [third, second],
  );
  assert.equal(data.items[0].recipientEmail, customerEmail);
  assert.equal(data.items[1].lastError, "EMAIL_DELIVERY_FAILED");
  assert.equal(data.hasMore, true);
  assert.equal(data.page, 1);
  assert.ok(data.summary.total >= 3);
  assert.ok(
    data.summary.sent >= 1 &&
      data.summary.failed >= 1 &&
      data.summary.pending >= 1,
  );
  const page2 = await fetch(`${baseUrl}/api/email-activity?page=2&pageSize=2`);
  const body2 = (await page2.json()) as {
    data: { items: Array<{ orderId: string }> };
  };
  assert.equal(body2.data.items[0].orderId, first);
  await prisma.emailOutbox.updateMany({
    where: { orderId: { in: [first, second, third] } },
    data: { createdAt: new Date("2031-01-01T00:00:00Z") },
  });
  const expectedIds = (
    await prisma.emailOutbox.findMany({
      where: { orderId: { in: [first, second, third] } },
      select: { id: true },
    })
  )
    .map((job) => job.id)
    .sort()
    .reverse();
  const tiePage1 = await fetch(
    `${baseUrl}/api/email-activity?page=1&pageSize=2`,
  );
  const tiePage2 = await fetch(
    `${baseUrl}/api/email-activity?page=2&pageSize=2`,
  );
  const tieBody1 = (await tiePage1.json()) as {
    data: {
      items: Array<{ id: string }>;
      summary: { total: number };
      hasMore: boolean;
    };
  };
  const tieBody2 = (await tiePage2.json()) as {
    data: { items: Array<{ id: string }>; hasMore: boolean };
  };
  assert.equal(tieBody1.data.summary.total, 3);
  assert.deepEqual(
    tieBody1.data.items.map((item) => item.id),
    expectedIds.slice(0, 2),
  );
  assert.deepEqual(
    tieBody2.data.items.map((item) => item.id),
    expectedIds.slice(2),
  );
  assert.equal(tieBody1.data.hasMore, true);
  assert.equal(tieBody2.data.hasMore, false);
  const invalid = await fetch(`${baseUrl}/api/email-activity?page=0`);
  assert.equal(invalid.status, 400);
  await prisma.order.deleteMany({
    where: { id: { in: [first, second, third] } },
  });
  const empty = await fetch(`${baseUrl}/api/email-activity?page=1&pageSize=10`);
  const emptyBody = (await empty.json()) as {
    data: {
      items: unknown[];
      page: number;
      hasMore: boolean;
      summary: { total: number };
    };
  };
  assert.equal(emptyBody.data.page, 1);
  assert.equal(emptyBody.data.summary.total, 0);
  assert.deepEqual(emptyBody.data.items, []);
  assert.equal(emptyBody.data.hasMore, false);
});

test("email activity filters recipients and statuses with consistent totals", async () => {
  const ids: string[] = [];
  const statuses = ["pending", "processing", "sent", "failed", "sent"] as const;
  const term = `filter-${suffix}`;
  try {
    for (const [index, status] of statuses.entries()) {
      const orderId = await createPaidOrder();
      ids.push(orderId);
      await prisma.emailOutbox.update({
        where: { orderId },
        data: {
          status,
          recipientEmail:
            index === 4 ? "other@example.test" : `${term}-${index}@example.test`,
        },
      });
    }
    type Activity = {
      items: Array<{ orderId: string; status: string }>;
      summary: { total: number; sent: number; pending: number; failed: number };
      hasMore: boolean;
    };
    async function read(query: string): Promise<Activity> {
      const response = await fetch(`${baseUrl}/api/email-activity?${query}`);
      assert.equal(response.status, 200);
      return ((await response.json()) as { data: Activity }).data;
    }
    const search = encodeURIComponent(` ${term.toUpperCase()} `);
    const first = await read(`search=${search}&pageSize=2&page=1`);
    const second = await read(`search=${search}&pageSize=2&page=2`);
    assert.deepEqual(first.summary, {
      total: 4,
      sent: 1,
      pending: 2,
      failed: 1,
    });
    assert.deepEqual(second.summary, first.summary);
    assert.equal(first.hasMore, true);
    assert.equal(second.hasMore, false);
    assert.deepEqual(
      new Set([...first.items, ...second.items].map((item) => item.orderId)),
      new Set(ids.slice(0, 4)),
    );
    for (const status of ["pending", "processing", "sent", "failed"] as const) {
      const combined = await read(`search=${search}&status=${status}`);
      assert.equal(combined.summary.total, 1);
      assert.equal(combined.items[0].status, status);
      assert.deepEqual(combined.summary, {
        total: 1,
        sent: status === "sent" ? 1 : 0,
        pending: status === "pending" || status === "processing" ? 1 : 0,
        failed: status === "failed" ? 1 : 0,
      });
      const onlyStatus = await read(`status=${status}`);
      assert.equal(onlyStatus.summary.total, status === "sent" ? 2 : 1);
    }
    assert.equal(
      (await read(`search=${search}&status=sent`)).items[0].orderId,
      ids[2],
    );
    assert.equal((await read("search=no-match-xyz")).summary.total, 0);
    assert.equal((await read("search=%20%20")).summary.total, 5);
    for (const query of [
      "status=unknown",
      "status=sent&status=failed",
      `search=${"x".repeat(129)}`,
      "search=a&search=b",
    ]) {
      const response = await fetch(`${baseUrl}/api/email-activity?${query}`);
      assert.equal(response.status, 400);
    }
  } finally {
    await prisma.order.deleteMany({ where: { id: { in: ids } } });
  }
});

test("worker status uses a shared recent heartbeat and becomes inactive when stale", async () => {
  const status = async () => {
    const response = await fetch(`${baseUrl}/api/worker-status`);
    return ((await response.json()) as { data: { status: string } }).data
      .status;
  };
  assert.equal(await status(), "inactive");
  heartbeatFixtureCreated = true;
  await Promise.all([recordWorkerHeartbeat(), recordWorkerHeartbeat()]);
  assert.equal(await status(), "running");
  await prisma.workerHeartbeat.update({
    where: { id: "background-worker" },
    data: { lastSeenAt: new Date(Date.now() - 60_000) },
  });
  assert.equal(await status(), "inactive");
  await recordWorkerHeartbeat();
  assert.equal(await status(), "running");
});

test("worker status is unknown when its heartbeat cannot be queried", async () => {
  const status = await getWorkerStatus(async () => {
    throw new Error("private diagnostic");
  });
  assert.deepEqual(status, { status: "unknown", lastSeenAt: null });
});

test("retries failed email delivery with increasing delay then records sent preview", async () => {
  const orderId = await createPaidOrder();
  const outbox = await prisma.emailOutbox.findUniqueOrThrow({
    where: { orderId },
  });
  const calls: ConfirmationEmail[] = [];
  const idempotencyKeys: string[] = [];
  const sender: EmailSender = {
    async send(email, idempotencyKey) {
      calls.push(email);
      idempotencyKeys.push(idempotencyKey);
      if (calls.length === 1) {
        throw new Error("sensitive provider detail must not be persisted");
      }

      return { deliveryPreview: `Sent preview for ${email.subject}` };
    },
  };

  const first = await processEmailOutboxBatch(sender, new Date(), 10);
  const retryState = await prisma.emailOutbox.findUniqueOrThrow({
    where: { orderId },
  });
  const paidOrder = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { payment: true },
  });

  assert.deepEqual(first, { claimed: 1, sent: 0, retried: 1, failed: 0 });
  assert.equal(paidOrder.status, "paid");
  assert.equal(paidOrder.payment?.status, "succeeded");
  assert.equal(retryState.status, "pending");
  assert.equal(retryState.attempts, 1);
  assert.equal(retryState.lastError, "SIMULATED_DELIVERY_FAILED");
  assert.ok(!retryState.lastError?.includes("sensitive"));
  assert.ok(retryState.nextAttemptAt > outbox.nextAttemptAt);
  assert.equal(calls.length, 1);

  const second = await processEmailOutboxBatch(
    sender,
    retryState.nextAttemptAt,
    10,
  );
  const sentState = await prisma.emailOutbox.findUniqueOrThrow({
    where: { orderId },
  });

  assert.deepEqual(second, { claimed: 1, sent: 1, retried: 0, failed: 0 });
  assert.equal(sentState.status, "sent");
  assert.equal(sentState.attempts, 2);
  assert.ok(sentState.processedAt);
  assert.equal(
    sentState.deliveryPreview,
    `Sent preview for Order ${orderId} confirmation`,
  );
  assert.equal(calls[1].to, customerEmail);
  assert.ok(calls[1].subject.includes(orderId));
  assert.ok(calls[1].body.includes("Email Integration Test Customer"));
  assert.ok(calls[1].body.includes("Email Integration Test Accessory x 3"));
  assert.ok(calls[1].body.includes("Email Integration Test Product x 2"));
  assert.ok(calls[1].body.includes("GBP 48.00"));
  assert.equal(calls[0].body, calls[1].body);
  assert.deepEqual(idempotencyKeys, [outbox.id, outbox.id]);
});

test("recovers a claimed email job after its worker lease expires", async () => {
  const orderId = await createPaidOrder();
  const leaseExpiredAt = new Date(Date.now() - 1_000);
  await prisma.emailOutbox.update({
    where: { orderId },
    data: {
      status: "processing",
      attempts: 1,
      claimToken: randomUUID(),
      lockedUntil: leaseExpiredAt,
    },
  });

  const sender: EmailSender = {
    async send(email) {
      return { deliveryPreview: `Recovered ${email.subject}` };
    },
  };
  const result = await processEmailOutboxBatch(sender, new Date(), 10);
  const recovered = await prisma.emailOutbox.findUniqueOrThrow({
    where: { orderId },
  });

  assert.deepEqual(result, { claimed: 1, sent: 1, retried: 0, failed: 0 });
  assert.equal(recovered.status, "sent");
  assert.equal(recovered.attempts, 2);
  assert.equal(
    recovered.deliveryPreview,
    `Recovered Order ${orderId} confirmation`,
  );
});

test("competing workers claim a confirmation email only once", async () => {
  const orderId = await createPaidOrder();
  let sendCount = 0;
  const sender: EmailSender = {
    async send(email) {
      sendCount += 1;
      return { deliveryPreview: `Sent ${email.subject}` };
    },
  };
  const results = await Promise.all([
    processEmailOutboxBatch(sender, new Date(), 10),
    processEmailOutboxBatch(sender, new Date(), 10),
  ]);

  assert.equal(
    results.reduce((sum, result) => sum + result.claimed, 0),
    1,
  );
  assert.equal(sendCount, 1);
  assert.equal(await prisma.emailOutbox.count({ where: { orderId } }), 1);
  assert.equal(
    (await prisma.emailOutbox.findUniqueOrThrow({ where: { orderId } })).status,
    "sent",
  );
});

test("moves exhausted email retries to a durable failed state", async () => {
  const orderId = await createPaidOrder();
  const sender: EmailSender = {
    async send() {
      throw new Error("temporary simulated transport failure");
    },
  };
  let now = new Date();
  let finalResult:
    | Awaited<ReturnType<typeof processEmailOutboxBatch>>
    | undefined;

  for (let attempt = 0; attempt < EMAIL_MAX_ATTEMPTS; attempt += 1) {
    finalResult = await processEmailOutboxBatch(sender, now, 10);
    const state = await prisma.emailOutbox.findUniqueOrThrow({
      where: { orderId },
    });
    now = state.nextAttemptAt;
  }

  const exhausted = await prisma.emailOutbox.findUniqueOrThrow({
    where: { orderId },
  });
  assert.equal(finalResult?.failed, 1);
  assert.equal(exhausted.status, "failed");
  assert.equal(exhausted.attempts, EMAIL_MAX_ATTEMPTS);
  assert.equal(exhausted.lastError, "SIMULATED_DELIVERY_FAILED");
  const later = await processEmailOutboxBatch(
    sender,
    new Date(now.getTime() + 24 * 60 * 60 * 1000),
    10,
  );
  assert.equal(later.claimed, 0);
});
