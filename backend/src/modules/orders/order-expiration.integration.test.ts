import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../../app.js";
import { prisma } from "../../db/prisma.js";
import { expireDueOrders } from "./order-expiration.service.js";

interface ApiResponse {
  data?: { id: string; createdAt: string };
  error?: { code: string };
}

const suffix = randomUUID().replaceAll("-", "");
const customerId = `expiry-test-customer-${suffix}`;
const customerEmail = `expiry-${suffix}@example.test`;
const productId = `expiry-test-product-${suffix}`;
let server: Server;
let baseUrl: string;

async function createOrder(quantity: number = 2): Promise<string> {
  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      customerEmail,
      items: [{ productId, quantity }],
    }),
  });
  const body = (await response.json()) as ApiResponse;
  assert.equal(response.status, 201, body.error?.code);
  assert.ok(body.data?.id);
  return body.data.id;
}

async function postPayment(orderId: string): Promise<{
  status: number;
  body: { error?: { code: string } };
}> {
  const response = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(orderId)}/payments/attempt`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ outcome: "succeeded" }),
    },
  );
  return {
    status: response.status,
    body: (await response.json()) as { error?: { code: string } },
  };
}

async function setExpiredAt(orderId: string): Promise<void> {
  await prisma.order.update({
    where: { id: orderId },
    data: { paymentExpiresAt: new Date(Date.now() - 1_000) },
  });
}

async function stock(): Promise<number> {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
  });
  return product.inStock;
}

before(async () => {
  await prisma.$connect();
  await prisma.customer.create({
    data: {
      id: customerId,
      name: "Expiration Integration Test Customer",
      email: customerEmail,
      deliveryCountry: "GB",
      orderCurrency: "GBP",
    },
  });
  await prisma.product.create({
    data: {
      id: productId,
      name: "Expiration Integration Test Product",
      shortDescription: "Fictional product for expiration tests.",
      inStock: 50,
      allowSellingWhenOutOfStock: false,
      category: "furniture",
      priceListGbpMinor: 1000,
      priceListEurMinor: 1200,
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

test("orders are not expired before their persisted ten-minute deadline", async () => {
  const orderId = await createOrder();
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
  });
  const createdAt = order.createdAt.getTime();

  assert.equal(order.paymentExpiresAt.getTime() - createdAt, 10 * 60 * 1000);
  assert.equal(
    await expireDueOrders(new Date(order.paymentExpiresAt.getTime() - 1)),
    0,
  );
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status,
    "pending_payment",
  );
});

test("due orders expire and release reserved stock once, including after worker restart", async () => {
  const initialStock = await stock();
  const orderId = await createOrder(3);
  const reservedStock = await stock();
  assert.equal(reservedStock, initialStock - 3);
  await setExpiredAt(orderId);
  const now = new Date();

  const [firstWorker, competingWorker] = await Promise.all([
    expireDueOrders(now),
    expireDueOrders(now),
  ]);
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
  });

  assert.equal(firstWorker + competingWorker, 1);
  assert.equal(order.status, "expired");
  assert.ok(order.stockReleasedAt);
  assert.equal(await stock(), initialStock);
  assert.equal(await expireDueOrders(new Date(now.getTime() + 1_000)), 0);
  assert.equal(await stock(), initialStock);
});

test("expiration releases reserved stock for an archived product", async () => {
  const initialStock = await stock();
  const orderId = await createOrder(2);
  try {
    await prisma.product.update({
      where: { id: productId },
      data: { isActive: false },
    });
    await setExpiredAt(orderId);
    assert.equal(await expireDueOrders(new Date()), 1);
    const product = await prisma.product.findUniqueOrThrow({
      where: { id: productId },
    });
    assert.equal(product.inStock, initialStock);
    assert.equal(product.isActive, false);
  } finally {
    await prisma.product.update({
      where: { id: productId },
      data: { isActive: true },
    });
  }
});

test("successfully paid orders never expire or release stock", async () => {
  const initialStock = await stock();
  const orderId = await createOrder(2);
  const reservedStock = await stock();
  const response = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(orderId)}/payments/attempt`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify({ outcome: "succeeded" }),
    },
  );
  assert.equal(response.status, 201);

  await setExpiredAt(orderId);
  assert.equal(await expireDueOrders(new Date()), 0);
  assert.equal(
    (await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status,
    "paid",
  );
  assert.equal(await stock(), reservedStock);
  assert.equal(await stock(), initialStock - 2);
});

test("expired orders reject payment and release stock", async () => {
  const initialStock = await stock();
  const orderId = await createOrder(4);
  await setExpiredAt(orderId);
  assert.equal(await expireDueOrders(new Date()), 1);

  const payment = await postPayment(orderId);
  assert.equal(payment.status, 409);
  assert.equal(payment.body.error?.code, "ORDER_EXPIRED");
  assert.equal(await prisma.payment.count({ where: { orderId } }), 0);
  assert.equal(await stock(), initialStock);

  const detailResponse = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(orderId)}`,
  );
  const detail = (await detailResponse.json()) as {
    data: { status: string; paymentStatus: string | null };
  };
  assert.equal(detailResponse.status, 200);
  assert.equal(detail.data.status, "expired");
  assert.equal(detail.data.paymentStatus, "expired");

  const listResponse = await fetch(
    `${baseUrl}/api/orders?search=${encodeURIComponent(orderId)}&status=expired`,
  );
  const list = (await listResponse.json()) as {
    data: { items: Array<{ paymentStatus: string | null }> };
  };
  assert.equal(listResponse.status, 200);
  assert.equal(list.data.items[0].paymentStatus, "expired");
});

test("payment and expiration racing cannot both win", async () => {
  const initialStock = await stock();
  const orderId = await createOrder(5);
  await setExpiredAt(orderId);
  const now = new Date();

  const [expiredCount, payment] = await Promise.all([
    expireDueOrders(now),
    postPayment(orderId),
  ]);
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
  });

  assert.ok(expiredCount === 0 || expiredCount === 1);
  assert.equal(order.status, "expired");
  assert.equal(payment.status, 409);
  assert.equal(payment.body.error?.code, "ORDER_EXPIRED");
  assert.equal(await prisma.payment.count({ where: { orderId } }), 0);
  assert.equal(await stock(), initialStock);
});
