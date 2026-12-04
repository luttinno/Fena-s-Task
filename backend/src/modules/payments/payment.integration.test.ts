import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../../app.js";
import { prisma } from "../../db/prisma.js";

interface ApiPaymentResponse {
  data?: {
    payment: {
      id: string;
      orderId: string;
      status: "succeeded" | "failed";
      amountMinor: number;
      currency: string;
    };
    order: {
      status: string;
      subtotalMinor: number;
      discountMinor: number;
      subtotalAfterDiscountMinor: number;
      vatMinor: number;
      totalMinor: number;
    };
    idempotentReplay: boolean;
  };
  error?: { code: string; message: string };
}

const suffix = randomUUID().replaceAll("-", "");
const customerId = `payment-test-customer-${suffix}`;
const customerEmail = `payment-${suffix}@example.test`;
const productId = `payment-test-product-${suffix}`;
const backorderProductId = `payment-test-backorder-${suffix}`;
let server: Server;
let baseUrl: string;

async function postOrder(
  itemProductId: string,
  quantity: number,
): Promise<string> {
  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      customerEmail,
      items: [{ productId: itemProductId, quantity }],
    }),
  });
  const body = (await response.json()) as {
    data?: { id: string };
    error?: { code: string };
  };

  assert.equal(response.status, 201, body.error?.code);
  assert.ok(body.data?.id);
  return body.data.id;
}

async function postPayment(
  orderId: string,
  outcome: unknown,
  idempotencyKey: string,
): Promise<{ status: number; body: ApiPaymentResponse }> {
  const response = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(orderId)}/payments/attempt`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({ outcome }),
    },
  );

  return {
    status: response.status,
    body: (await response.json()) as ApiPaymentResponse,
  };
}

async function getStock(id: string): Promise<number> {
  const product = await prisma.product.findUniqueOrThrow({ where: { id } });
  return product.inStock;
}

before(async () => {
  await prisma.$connect();
  await prisma.customer.create({
    data: {
      id: customerId,
      name: "Payment Integration Test Customer",
      email: customerEmail,
      deliveryCountry: "GB",
      orderCurrency: "GBP",
    },
  });
  await prisma.product.createMany({
    data: [
      {
        id: productId,
        name: "Payment Integration Test Product",
        shortDescription: "Fictional product for payment integration tests.",
        inStock: 30,
        allowSellingWhenOutOfStock: false,
        category: "electronics",
        priceListGbpMinor: 1250,
        priceListEurMinor: 1500,
      },
      {
        id: backorderProductId,
        name: "Payment Integration Test Backorder Product",
        shortDescription: "Fictional product with limited reserved stock.",
        inStock: 1,
        allowSellingWhenOutOfStock: true,
        category: "furniture",
        priceListGbpMinor: 500,
        priceListEurMinor: 600,
      },
    ],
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
      where: { id: { in: [productId, backorderProductId] } },
    }),
    prisma.customer.deleteMany({ where: { id: customerId } }),
  ]);
  await prisma.$disconnect();
});

test("records successful payment and preserves order totals and reserved stock", async () => {
  const orderId = await postOrder(productId, 2);
  const before = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
  });
  const stockAfterReservation = await getStock(productId);
  const result = await postPayment(orderId, "succeeded", randomUUID());

  assert.equal(result.status, 201);
  assert.equal(result.body.data?.payment.status, "succeeded");
  assert.equal(result.body.data?.payment.amountMinor, before.totalMinor);
  assert.equal(result.body.data?.payment.currency, before.currency);
  assert.equal(result.body.data?.order.status, "paid");
  assert.equal(result.body.data?.order.subtotalMinor, before.subtotalMinor);
  assert.equal(result.body.data?.order.discountMinor, before.discountMinor);
  assert.equal(
    result.body.data?.order.subtotalAfterDiscountMinor,
    before.subtotalAfterDiscountMinor,
  );
  assert.equal(result.body.data?.order.vatMinor, before.vatMinor);
  assert.equal(result.body.data?.order.totalMinor, before.totalMinor);
  assert.equal(await getStock(productId), stockAfterReservation);

  const payment = await prisma.payment.findUniqueOrThrow({
    where: { orderId },
  });
  assert.equal(payment.amountMinor, before.totalMinor);
  assert.equal(payment.currency, "GBP");
  assert.equal(payment.status, "succeeded");
  const email = await prisma.emailOutbox.findUniqueOrThrow({
    where: { orderId },
  });
  assert.equal(email.status, "pending");
  assert.equal(email.recipientEmail, customerEmail);
  assert.equal(email.orderTotalMinor, before.totalMinor);
});

test("failed payment marks the order failed and releases only reserved inventory", async () => {
  const orderId = await postOrder(backorderProductId, 4);
  assert.equal(await getStock(backorderProductId), 0);

  const result = await postPayment(orderId, "failed", randomUUID());

  assert.equal(result.status, 201);
  assert.equal(result.body.data?.payment.status, "failed");
  assert.equal(result.body.data?.order.status, "payment_failed");
  assert.equal(await getStock(backorderProductId), 1);
  assert.ok(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } }))
      .stockReleasedAt,
  );
});

test("rejects payment attempts for a nonexistent order", async () => {
  const result = await postPayment(
    `missing-order-${suffix}`,
    "succeeded",
    randomUUID(),
  );

  assert.equal(result.status, 404);
  assert.equal(result.body.error?.code, "ORDER_NOT_FOUND");
});

test("returns the original result for an idempotent replay", async () => {
  const orderId = await postOrder(productId, 1);
  const idempotencyKey = randomUUID();
  const first = await postPayment(orderId, "succeeded", idempotencyKey);
  const replay = await postPayment(orderId, "succeeded", idempotencyKey);

  assert.equal(first.status, 201);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.data?.idempotentReplay, true);
  assert.equal(replay.body.data?.payment.id, first.body.data?.payment.id);
  const mismatchedReplay = await postPayment(orderId, "failed", idempotencyKey);
  assert.equal(mismatchedReplay.status, 409);
  assert.equal(mismatchedReplay.body.error?.code, "IDEMPOTENCY_KEY_REUSED");
  const secondPayment = await postPayment(orderId, "succeeded", randomUUID());
  assert.equal(secondPayment.status, 409);
  assert.equal(secondPayment.body.error?.code, "PAYMENT_ALREADY_PROCESSED");
  assert.equal(await prisma.payment.count({ where: { orderId } }), 1);
});

test("rejects reuse of an idempotency key for a different payment request", async () => {
  const firstOrderId = await postOrder(productId, 1);
  const secondOrderId = await postOrder(productId, 1);
  const idempotencyKey = randomUUID();

  assert.equal(
    (await postPayment(firstOrderId, "succeeded", idempotencyKey)).status,
    201,
  );
  const result = await postPayment(secondOrderId, "succeeded", idempotencyKey);

  assert.equal(result.status, 409);
  assert.equal(result.body.error?.code, "IDEMPOTENCY_KEY_REUSED");
});

test("repeated failed payment does not release stock twice", async () => {
  const orderId = await postOrder(productId, 3);
  const stockBeforeFailure = await getStock(productId);
  const idempotencyKey = randomUUID();

  const first = await postPayment(orderId, "failed", idempotencyKey);
  const stockAfterFailure = await getStock(productId);
  const replay = await postPayment(orderId, "failed", idempotencyKey);

  assert.equal(first.status, 201);
  assert.equal(stockAfterFailure, stockBeforeFailure + 3);
  assert.equal(replay.status, 200);
  assert.equal(await getStock(productId), stockAfterFailure);
  assert.equal(await prisma.payment.count({ where: { orderId } }), 1);
});

test("concurrent payment requests process an order and release its stock once", async () => {
  const orderId = await postOrder(productId, 4);
  const stockBeforeOrder = (await getStock(productId)) + 4;
  const results = await Promise.all([
    postPayment(orderId, "failed", randomUUID()),
    postPayment(orderId, "failed", randomUUID()),
  ]);

  assert.deepEqual(
    results.map(({ status }) => status).sort((left, right) => left - right),
    [201, 409],
  );
  assert.equal(await prisma.payment.count({ where: { orderId } }), 1);
  assert.equal(await getStock(productId), stockBeforeOrder);
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status,
    "payment_failed",
  );
});

test("validates payment outcome and requires an idempotency key", async () => {
  const orderId = await postOrder(productId, 1);
  const missingKeyResponse = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(orderId)}/payments/attempt`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ outcome: "succeeded" }),
    },
  );
  const invalidOutcome = await postPayment(orderId, "invalid", randomUUID());

  assert.equal(missingKeyResponse.status, 400);
  assert.equal(invalidOutcome.status, 400);
  assert.equal(await prisma.payment.count({ where: { orderId } }), 0);
});

test("concurrent replays with the same idempotency key create one payment", async () => {
  const orderId = await postOrder(productId, 1);
  const idempotencyKey = randomUUID();
  const results = await Promise.all([
    postPayment(orderId, "succeeded", idempotencyKey),
    postPayment(orderId, "succeeded", idempotencyKey),
  ]);

  assert.deepEqual(
    results.map(({ status }) => status).sort((left, right) => left - right),
    [200, 201],
  );
  assert.equal(
    results[0].body.data?.payment.id,
    results[1].body.data?.payment.id,
  );
  assert.equal(await prisma.payment.count({ where: { orderId } }), 1);
});
