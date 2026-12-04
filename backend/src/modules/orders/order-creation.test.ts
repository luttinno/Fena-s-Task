import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../../app.js";
import { prisma } from "../../db/prisma.js";

interface ApiOrderItem {
  productId: string | null;
  productName: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
}

interface ApiOrder {
  id: string;
  status: string;
  customer: { name: string; email: string };
  deliveryCountry: string;
  currency: string;
  subtotalMinor: number;
  items: ApiOrderItem[];
}

interface ApiResponse {
  data?: ApiOrder;
  error?: { code: string; message: string };
}

const suffix = randomUUID().replaceAll("-", "");
const customerId = `test-customer-${suffix}`;
const customerEmail = `${suffix}@example.test`;
const ieCustomerId = `test-ie-customer-${suffix}`;
const ieCustomerEmail = `ie-${suffix}@example.test`;
const productIds = {
  stocked: `test-stocked-${suffix}`,
  limited: `test-limited-${suffix}`,
  backorder: `test-backorder-${suffix}`,
  eurOnly: `test-eur-only-${suffix}`,
  concurrent: `test-concurrent-${suffix}`,
};

let server: Server;
let baseUrl: string;

async function postOrder(payload: unknown): Promise<{
  status: number;
  body: ApiResponse;
}> {
  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

  return {
    status: response.status,
    body: (await response.json()) as ApiResponse,
  };
}

async function expectError(
  payload: unknown,
  expectedStatus: number,
  expectedCode: string,
): Promise<void> {
  const result = await postOrder(payload);
  assert.equal(result.status, expectedStatus);
  assert.equal(result.body.error?.code, expectedCode);
}

before(async () => {
  await prisma.$connect();
  await prisma.customer.create({
    data: {
      id: customerId,
      name: "Integration Test Customer",
      email: customerEmail.toUpperCase(),
      deliveryCountry: "GB",
      orderCurrency: "GBP",
    },
  });
  await prisma.customer.create({
    data: {
      id: ieCustomerId,
      name: "Integration Test Customer IE",
      email: ieCustomerEmail,
      deliveryCountry: "IE",
      orderCurrency: "EUR",
    },
  });
  await prisma.product.createMany({
    data: [
      {
        id: productIds.stocked,
        name: "Integration Test Stocked Product",
        shortDescription: "Stocked test product.",
        inStock: 5,
        allowSellingWhenOutOfStock: false,
        category: "furniture",
        priceListGbpMinor: 1250,
        priceListEurMinor: 1500,
      },
      {
        id: productIds.limited,
        name: "Integration Test Limited Product",
        shortDescription: "Limited-stock test product.",
        inStock: 1,
        allowSellingWhenOutOfStock: false,
        category: "electronics",
        priceListGbpMinor: 500,
        priceListEurMinor: 600,
      },
      {
        id: productIds.backorder,
        name: "Integration Test Backorder Product",
        shortDescription: "Backorder test product.",
        inStock: 1,
        allowSellingWhenOutOfStock: true,
        category: "furniture",
        priceListGbpMinor: 250,
        priceListEurMinor: 300,
      },
      {
        id: productIds.eurOnly,
        name: "Integration Test EUR-only Product",
        shortDescription: "Product without a GBP price.",
        inStock: 3,
        allowSellingWhenOutOfStock: false,
        category: "electronics",
        priceListGbpMinor: null,
        priceListEurMinor: 700,
      },
      {
        id: productIds.concurrent,
        name: "Integration Test Concurrent Product",
        shortDescription: "Product for stock concurrency test.",
        inStock: 5,
        allowSellingWhenOutOfStock: false,
        category: null,
        priceListGbpMinor: 100,
        priceListEurMinor: 120,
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
    prisma.order.deleteMany({
      where: { customerId: { in: [customerId, ieCustomerId] } },
    }),
    prisma.product.deleteMany({
      where: { id: { in: Object.values(productIds) } },
    }),
    prisma.customer.deleteMany({
      where: { id: { in: [customerId, ieCustomerId] } },
    }),
  ]);
  await prisma.$disconnect();
});

test("creates an order with integer totals and product snapshots", async () => {
  const result = await postOrder({
    customerEmail,
    items: [{ productId: productIds.stocked, quantity: 2 }],
  });

  assert.equal(result.status, 201);
  assert.ok(result.body.data);
  assert.equal(result.body.data.status, "pending_payment");
  assert.equal(result.body.data.customer.email, customerEmail.toUpperCase());
  assert.equal(result.body.data.currency, "GBP");
  assert.equal(result.body.data.deliveryCountry, "GB");
  assert.equal(result.body.data.subtotalMinor, 2500);
  assert.equal(
    result.body.data.items[0].productName,
    "Integration Test Stocked Product",
  );
  assert.equal(result.body.data.items[0].unitPriceMinor, 1250);
  assert.equal(result.body.data.items[0].lineTotalMinor, 2500);

  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productIds.stocked },
  });
  assert.equal(product.inStock, 3);
});

test("uses the existing IE customer's EUR currency and product price", async () => {
  const result = await postOrder({
    customerEmail: ieCustomerEmail,
    items: [{ productId: productIds.stocked, quantity: 1 }],
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.data?.currency, "EUR");
  assert.equal(result.body.data?.deliveryCountry, "IE");
  assert.equal(result.body.data?.subtotalMinor, 1500);
});

test("rejects an unknown customer", async () => {
  await expectError(
    {
      customerEmail: `unknown-${suffix}@example.test`,
      items: [{ productId: productIds.stocked, quantity: 1 }],
    },
    404,
    "CUSTOMER_NOT_FOUND",
  );
});

test("rejects invalid quantities before database writes", async () => {
  await expectError(
    { customerEmail, items: [{ productId: productIds.stocked, quantity: 0 }] },
    400,
    "VALIDATION_ERROR",
  );
  await expectError(
    {
      customerEmail,
      items: [{ productId: productIds.stocked, quantity: 1.5 }],
    },
    400,
    "VALIDATION_ERROR",
  );
  await expectError(
    {
      customerEmail,
      items: [{ productId: productIds.stocked, quantity: 1 }],
      totalMinor: 1,
    },
    400,
    "VALIDATION_ERROR",
  );
});

test("rejects unknown products and products without a customer-currency price", async () => {
  await expectError(
    { customerEmail, items: [{ productId: `missing-${suffix}`, quantity: 1 }] },
    404,
    "PRODUCT_NOT_FOUND",
  );
  await expectError(
    { customerEmail, items: [{ productId: productIds.eurOnly, quantity: 1 }] },
    422,
    "PRODUCT_PRICE_UNAVAILABLE",
  );
});

test("rejects unavailable stock and permits configured out-of-stock sales", async () => {
  await expectError(
    { customerEmail, items: [{ productId: productIds.limited, quantity: 2 }] },
    409,
    "INSUFFICIENT_STOCK",
  );

  const result = await postOrder({
    customerEmail,
    items: [{ productId: productIds.backorder, quantity: 3 }],
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.data?.items[0].quantity, 3);

  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productIds.backorder },
  });
  const orderItem = await prisma.orderItem.findFirstOrThrow({
    where: { productId: productIds.backorder },
  });
  assert.equal(product.inStock, 0);
  assert.equal(orderItem.reservedQuantity, 1);
});

test("prevents concurrent orders from reserving the same stock", async () => {
  const payload = {
    customerEmail,
    items: [{ productId: productIds.concurrent, quantity: 4 }],
  };
  const results = await Promise.all([postOrder(payload), postOrder(payload)]);

  assert.deepEqual(
    results.map(({ status }) => status).sort((left, right) => left - right),
    [201, 409],
  );

  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productIds.concurrent },
  });
  assert.equal(product.inStock, 1);
});
