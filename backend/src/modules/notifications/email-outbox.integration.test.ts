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
      inStock: 20,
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
      inStock: 20,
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
    prisma.order.deleteMany({ where: { customerId } }),
    prisma.product.deleteMany({
      where: { id: { in: [productId, secondProductId] } },
    }),
    prisma.customer.deleteMany({ where: { id: customerId } }),
  ]);
  await prisma.$disconnect();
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
