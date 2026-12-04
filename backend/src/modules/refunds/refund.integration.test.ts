import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../../app.js";
import { prisma } from "../../db/prisma.js";
import { expireDueOrders } from "../orders/order-expiration.service.js";

interface ApiRefundResponse {
  data?: {
    refund: {
      id: string;
      orderId: string;
      paymentId: string;
      amountMinor: number;
      currency: string;
      status: string;
      createdAt: string;
    };
    order: { status: string; totalMinor: number };
    payment: { status: string; amountMinor: number; currency: string };
  };
  error?: { code: string };
}

const suffix = randomUUID().replaceAll("-", "");
const customerId = `refund-test-customer-${suffix}`;
const customerEmail = `refund-${suffix}@example.test`;
const productId = `refund-test-product-${suffix}`;
let server: Server;
let baseUrl: string;

async function postOrder(): Promise<string> {
  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      customerEmail,
      items: [{ productId, quantity: 2 }],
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
  outcome: "succeeded" | "failed",
): Promise<void> {
  const response = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(orderId)}/payments/attempt`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ outcome }),
    },
  );
  assert.equal(response.status, 201);
}

async function postRefund(
  orderId: string,
  body?: unknown,
): Promise<{ status: number; body: ApiRefundResponse }> {
  const response = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(orderId)}/refunds`,
    {
      method: "POST",
      ...(body === undefined
        ? {}
        : {
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
    },
  );
  return {
    status: response.status,
    body: (await response.json()) as ApiRefundResponse,
  };
}

before(async () => {
  await prisma.$connect();
  await prisma.customer.create({
    data: {
      id: customerId,
      name: "Refund Integration Test Customer",
      email: customerEmail,
      deliveryCountry: "GB",
      orderCurrency: "GBP",
    },
  });
  await prisma.product.create({
    data: {
      id: productId,
      name: "Refund Integration Test Product",
      shortDescription: "Fictional product for refund integration tests.",
      inStock: 30,
      allowSellingWhenOutOfStock: false,
      category: "electronics",
      priceListGbpMinor: 400,
      priceListEurMinor: 500,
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
    prisma.product.deleteMany({ where: { id: productId } }),
    prisma.customer.deleteMany({ where: { id: customerId } }),
  ]);
  await prisma.$disconnect();
});

test("successfully refunds full payment without changing order totals or stock", async () => {
  const orderId = await postOrder();
  await postPayment(orderId, "succeeded");
  const orderBefore = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
  });
  const paymentBefore = await prisma.payment.findUniqueOrThrow({
    where: { orderId },
  });
  const stockBefore = (
    await prisma.product.findUniqueOrThrow({ where: { id: productId } })
  ).inStock;

  const result = await postRefund(orderId);
  const orderAfter = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
  });
  const paymentAfter = await prisma.payment.findUniqueOrThrow({
    where: { orderId },
  });
  const refund = await prisma.refund.findUniqueOrThrow({
    where: { orderId },
  });
  const stockAfter = (
    await prisma.product.findUniqueOrThrow({ where: { id: productId } })
  ).inStock;

  assert.equal(result.status, 201);
  assert.equal(result.body.data?.refund.id, refund.id);
  assert.equal(result.body.data?.refund.paymentId, paymentBefore.id);
  assert.equal(result.body.data?.refund.amountMinor, paymentBefore.amountMinor);
  assert.equal(result.body.data?.refund.currency, paymentBefore.currency);
  assert.equal(result.body.data?.refund.status, "succeeded");
  assert.equal(result.body.data?.order.status, "refunded");
  assert.equal(result.body.data?.payment.status, "refunded");
  assert.equal(orderAfter.status, "refunded");
  assert.equal(paymentAfter.status, "refunded");
  assert.equal(refund.status, "succeeded");
  assert.equal(refund.amountMinor, orderBefore.totalMinor);
  assert.equal(refund.currency, orderBefore.currency);
  assert.equal(paymentAfter.amountMinor, paymentBefore.amountMinor);
  assert.equal(paymentAfter.currency, paymentBefore.currency);
  assert.equal(orderAfter.subtotalMinor, orderBefore.subtotalMinor);
  assert.equal(orderAfter.discountMinor, orderBefore.discountMinor);
  assert.equal(
    orderAfter.subtotalAfterDiscountMinor,
    orderBefore.subtotalAfterDiscountMinor,
  );
  assert.equal(orderAfter.vatMinor, orderBefore.vatMinor);
  assert.equal(orderAfter.totalMinor, orderBefore.totalMinor);
  assert.equal(stockAfter, stockBefore);
});

test("rejects refunds for an unpaid order", async () => {
  const orderId = await postOrder();
  const result = await postRefund(orderId);

  assert.equal(result.status, 409);
  assert.equal(result.body.error?.code, "ORDER_NOT_REFUNDABLE");
  assert.equal(await prisma.refund.count({ where: { orderId } }), 0);
});

test("rejects refunds for an expired order", async () => {
  const orderId = await postOrder();
  await prisma.order.update({
    where: { id: orderId },
    data: { paymentExpiresAt: new Date(Date.now() - 1_000) },
  });
  assert.equal(await expireDueOrders(), 1);

  const result = await postRefund(orderId);
  assert.equal(result.status, 409);
  assert.equal(result.body.error?.code, "ORDER_NOT_REFUNDABLE");
  assert.equal(await prisma.refund.count({ where: { orderId } }), 0);
});

test("rejects refunds for an order with a failed payment", async () => {
  const orderId = await postOrder();
  await postPayment(orderId, "failed");
  const result = await postRefund(orderId);

  assert.equal(result.status, 409);
  assert.equal(result.body.error?.code, "ORDER_NOT_REFUNDABLE");
  assert.equal(await prisma.refund.count({ where: { orderId } }), 0);
});

test("rejects duplicate refund requests without creating a second refund", async () => {
  const orderId = await postOrder();
  await postPayment(orderId, "succeeded");
  assert.equal((await postRefund(orderId)).status, 201);

  const duplicate = await postRefund(orderId);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error?.code, "REFUND_ALREADY_PROCESSED");
  assert.equal(await prisma.refund.count({ where: { orderId } }), 1);
});

test("concurrent refund requests create only one full refund", async () => {
  const orderId = await postOrder();
  await postPayment(orderId, "succeeded");
  const results = await Promise.all([postRefund(orderId), postRefund(orderId)]);

  assert.deepEqual(
    results.map(({ status }) => status).sort((left, right) => left - right),
    [201, 409],
  );
  assert.equal(await prisma.refund.count({ where: { orderId } }), 1);
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status,
    "refunded",
  );
  assert.equal(
    (await prisma.payment.findUniqueOrThrow({ where: { orderId } })).status,
    "refunded",
  );
});

test("does not accept a client-supplied partial refund amount", async () => {
  const orderId = await postOrder();
  await postPayment(orderId, "succeeded");

  const result = await postRefund(orderId, { amountMinor: 1 });
  assert.equal(result.status, 400);
  assert.equal(result.body.error?.code, "VALIDATION_ERROR");
  assert.equal(await prisma.refund.count({ where: { orderId } }), 0);
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status,
    "paid",
  );
});
