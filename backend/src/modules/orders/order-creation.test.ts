import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { app } from "../../app.js";
import { prisma } from "../../db/prisma.js";

interface ApiOrderItem {
  productId: string | null;
  imageUrl?: string | null;
  productName: string;
  unitPriceMinor: number;
  quantity: number;
  lineTotalMinor: number;
  discountMinor: number;
  lineTotalAfterDiscountMinor: number;
}

interface ApiOrder {
  id: string;
  status: string;
  customer: { name: string; email: string };
  deliveryCountry: string;
  currency: string;
  subtotalMinor: number;
  discountMinor: number;
  subtotalAfterDiscountMinor: number;
  vatRateBasisPoints: number;
  vatMinor: number;
  totalMinor: number;
  coupon: {
    code: string;
    discountPercentage: number;
    category: string | null;
  } | null;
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
  electronics: `test-electronics-${suffix}`,
  uncategorized: `test-uncategorized-${suffix}`,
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
      discountCoupons: [
        {
          code: "VALID-10",
          expired: false,
          discountPercentage: 10,
          category: null,
        },
        {
          code: "FURNITURE-15",
          expired: false,
          discountPercentage: 15,
          category: "furniture",
        },
        {
          code: "EXPIRED-5",
          expired: true,
          discountPercentage: 5,
          category: null,
        },
        {
          code: "REUSABLE-5",
          expired: false,
          discountPercentage: 5,
          category: null,
        },
        {
          code: "INVALID-150",
          expired: false,
          discountPercentage: 150,
          category: null,
        },
      ],
    },
  });
  await prisma.customer.create({
    data: {
      id: ieCustomerId,
      name: "Integration Test Customer IE",
      email: ieCustomerEmail,
      deliveryCountry: "IE",
      orderCurrency: "EUR",
      discountCoupons: [
        {
          code: "IE-ONLY-10",
          expired: false,
          discountPercentage: 10,
          category: null,
        },
      ],
    },
  });
  await prisma.product.createMany({
    data: [
      {
        id: productIds.stocked,
        name: "Integration Test Stocked Product",
        shortDescription: "Stocked test product.",
        inStock: 20,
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
      {
        id: productIds.uncategorized,
        name: "Integration Test Uncategorized Product",
        shortDescription: "Product without a category.",
        inStock: 20,
        allowSellingWhenOutOfStock: false,
        category: null,
        priceListGbpMinor: 1_000,
        priceListEurMinor: 1_200,
      },
      {
        id: productIds.electronics,
        name: "Integration Test Electronics Product",
        shortDescription: "Product in the electronics category.",
        inStock: 20,
        allowSellingWhenOutOfStock: false,
        category: "electronics",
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
  assert.equal(result.body.data.discountMinor, 0);
  assert.equal(result.body.data.subtotalAfterDiscountMinor, 2500);
  assert.equal(result.body.data.vatRateBasisPoints, 2_000);
  assert.equal(result.body.data.vatMinor, 500);
  assert.equal(result.body.data.totalMinor, 3000);
  assert.equal(result.body.data.coupon, null);
  assert.equal(
    result.body.data.items[0].productName,
    "Integration Test Stocked Product",
  );
  assert.equal(result.body.data.items[0].unitPriceMinor, 1250);
  assert.equal(result.body.data.items[0].lineTotalMinor, 2500);
  assert.equal(result.body.data.items[0].discountMinor, 0);
  assert.equal(result.body.data.items[0].lineTotalAfterDiscountMinor, 2500);

  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productIds.stocked },
  });
  assert.equal(product.inStock, 18);
});

test("archived products disappear from the catalogue and cannot be ordered, but historical details remain", async () => {
  const productId = `test-archived-${suffix}`;
  await prisma.product.create({
    data: {
      id: productId,
      name: "Historical Test Product",
      shortDescription: "A historical product.",
      inStock: 0,
      allowSellingWhenOutOfStock: true,
      priceListGbpMinor: 500,
      imageFilename: "chair.jpg",
    },
  });
  try {
    const created = await postOrder({
      customerEmail,
      items: [{ productId, quantity: 1 }],
    });
    assert.equal(created.status, 201);
    assert.ok(created.body.data);
    const orderId = created.body.data.id;
    const before = await fetch(`${baseUrl}/api/products?pageSize=100`);
    const beforeBody = (await before.json()) as {
      data: { total: number; items: Array<{ id: string }> };
    };
    assert.ok(beforeBody.data.items.some((item) => item.id === productId));

    await prisma.product.update({
      where: { id: productId },
      data: { isActive: false },
    });
    const after = await fetch(`${baseUrl}/api/products?pageSize=100`);
    const afterBody = (await after.json()) as {
      data: { total: number; items: Array<{ id: string }> };
    };
    assert.equal(afterBody.data.total, beforeBody.data.total - 1);
    assert.ok(!afterBody.data.items.some((item) => item.id === productId));
    await expectError(
      { customerEmail, items: [{ productId, quantity: 1 }] },
      404,
      "PRODUCT_NOT_FOUND",
    );
    const detail = await fetch(`${baseUrl}/api/orders/${orderId}`);
    const detailBody = (await detail.json()) as ApiResponse;
    assert.equal(detail.status, 200);
    assert.equal(detailBody.data?.items[0].productId, productId);
    assert.equal(
      detailBody.data?.items[0].productName,
      "Historical Test Product",
    );
    assert.equal(detailBody.data?.items[0].unitPriceMinor, 500);
    const imageUrl = `/api/products/${encodeURIComponent(productId)}/image`;
    assert.equal(detailBody.data?.items[0].imageUrl, imageUrl);
    const image = await fetch(`${baseUrl}${imageUrl}`);
    assert.equal(image.status, 200);
    assert.match(image.headers.get("content-type") ?? "", /^image\/png/);
  } finally {
    await prisma.order.deleteMany({
      where: { items: { some: { productId } } },
    });
    await prisma.product.delete({ where: { id: productId } });
  }
});

test("order detail returns distinct image URLs and handles missing product images", async () => {
  const ids = ["first", "second", "missing"].map(
    (name) => `test-detail-${name}-${suffix}`,
  );
  await prisma.product.createMany({
    data: ids.map((id, index) => ({
      id,
      name: `Detail image ${index}`,
      shortDescription: "Detail image test product.",
      inStock: 1,
      allowSellingWhenOutOfStock: false,
      priceListGbpMinor: 500,
      imageFilename: ["chair.jpg", "headphone.jpg", null][index],
    })),
  });
  let orderId: string | undefined;
  try {
    const created = await postOrder({
      customerEmail,
      items: ids.map((productId) => ({ productId, quantity: 1 })),
    });
    assert.equal(created.status, 201);
    assert.ok(created.body.data);
    orderId = created.body.data.id;
    const detail = await fetch(`${baseUrl}/api/orders/${orderId}`);
    assert.equal(detail.status, 200);
    const body = (await detail.json()) as ApiResponse;
    const items = body.data?.items;
    assert.equal(items?.length, 3);
    for (const id of ids.slice(0, 2)) {
      assert.equal(
        items?.find((item) => item.productId === id)?.imageUrl,
        `/api/products/${encodeURIComponent(id)}/image`,
      );
    }
    assert.equal(
      items?.find((item) => item.productId === ids[2])?.imageUrl,
      null,
    );

    await prisma.product.delete({ where: { id: ids[2] } });
    const deletedDetail = await fetch(`${baseUrl}/api/orders/${orderId}`);
    const deletedBody = (await deletedDetail.json()) as ApiResponse;
    const deletedItem = deletedBody.data?.items.find(
      (item) => item.productName === "Detail image 2",
    );
    assert.equal(deletedItem?.productId, null);
    assert.equal(deletedItem?.imageUrl, null);
  } finally {
    if (orderId) await prisma.order.delete({ where: { id: orderId } });
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
  }
});

test("archival cannot race a zero-stock backorder into a new order", async () => {
  const productId = `test-archive-race-${suffix}`;
  await prisma.product.create({
    data: {
      id: productId,
      name: "Archival Race Product",
      shortDescription: "Backorder product.",
      inStock: 0,
      allowSellingWhenOutOfStock: true,
      priceListGbpMinor: 500,
    },
  });
  let release = () => {};
  let signalLocked = () => {};
  const locked = new Promise<void>((resolve) => {
    signalLocked = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const archive = prisma.$transaction(
    async (transaction) => {
      await transaction.product.update({
        where: { id: productId },
        data: { isActive: false },
      });
      signalLocked();
      await gate;
    },
    { timeout: 10_000 },
  );
  let request: ReturnType<typeof postOrder> | undefined;
  try {
    await Promise.race([locked, archive]);
    request = postOrder({ customerEmail, items: [{ productId, quantity: 1 }] });
    let waiting = false;
    for (let attempt = 0; attempt < 60 && !waiting; attempt++) {
      const result = await prisma.$queryRaw<Array<{ waiting: boolean }>>`
        SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FOR UPDATE%'
        ) AS waiting
      `;
      waiting = result[0].waiting;
      if (!waiting) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.ok(waiting, "Order must wait for the product archival lock");
    release();
    await archive;
    const result = await request;
    assert.ok([404, 409].includes(result.status));
    assert.equal(await prisma.orderItem.count({ where: { productId } }), 0);
  } finally {
    release();
    await archive;
    if (request) await request;
    await prisma.product.delete({ where: { id: productId } });
  }
});

test("serves only valid product image references with safe caching", async () => {
  const productId = productIds.stocked;
  const imagePath = `/api/products/${encodeURIComponent(productId)}/image`;
  try {
    await prisma.product.update({
      where: { id: productId },
      data: { imageFilename: "chair.jpg" },
    });
    const listResponse = await fetch(`${baseUrl}/api/products?pageSize=100`);
    const list = (await listResponse.json()) as {
      data: { items: Array<{ id: string; imageUrl: string | null }> };
    };
    assert.equal(
      list.data.items.find((item) => item.id === productId)?.imageUrl,
      imagePath,
    );
    assert.equal(
      list.data.items.find((item) => item.id === productIds.limited)?.imageUrl,
      null,
    );

    const imageResponse = await fetch(`${baseUrl}${imagePath}`);
    assert.equal(imageResponse.status, 200);
    assert.match(
      imageResponse.headers.get("content-type") ?? "",
      /^image\/png/,
    );
    assert.match(
      imageResponse.headers.get("cache-control") ?? "",
      /max-age=3600/,
    );
    const expected = await readFile(
      new URL("../../../assets/products/chair.jpg", import.meta.url),
    );
    assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), expected);

    for (const filename of [
      "missing.jpg",
      "../chair.jpg",
      "C:\\chair.jpg",
      "chair.jpg/../chair.jpg",
      "chair.svg",
    ]) {
      await prisma.product.update({
        where: { id: productId },
        data: { imageFilename: filename },
      });
      const missing = await fetch(`${baseUrl}${imagePath}`);
      assert.equal(missing.status, 404, filename);
      assert.equal(
        (await missing.json()).error.code,
        "PRODUCT_IMAGE_NOT_FOUND",
      );
      if (filename !== "missing.jpg") {
        const invalidList = await fetch(`${baseUrl}/api/products?pageSize=100`);
        const invalidBody = (await invalidList.json()) as {
          data: { items: Array<{ id: string; imageUrl: string | null }> };
        };
        assert.equal(
          invalidBody.data.items.find((item) => item.id === productId)
            ?.imageUrl,
          null,
        );
      }
    }
    const unknown = await fetch(`${baseUrl}/api/products/does-not-exist/image`);
    assert.equal(unknown.status, 404);
    const traversal = await fetch(
      `${baseUrl}/api/products/${encodeURIComponent("../../chair.jpg")}/image`,
    );
    assert.equal(traversal.status, 404);
  } finally {
    await prisma.product.update({
      where: { id: productId },
      data: { imageFilename: null },
    });
  }
});

test("reads products and an order with server-side search, filtering, and pagination", async () => {
  const created = await postOrder({
    customerEmail,
    items: [{ productId: productIds.stocked, quantity: 1 }],
  });
  assert.ok(created.body.data);
  const id = created.body.data.id;

  const productsResponse = await fetch(
    `${baseUrl}/api/products?page=1&pageSize=1`,
  );
  assert.equal(productsResponse.status, 200);
  const products = (await productsResponse.json()) as {
    data: {
      items: Array<{
        priceList: { gbpMinor: number | null; eurMinor: number | null };
      }>;
      hasMore: boolean;
    };
  };
  assert.equal(products.data.items.length, 1);
  assert.equal(products.data.hasMore, true);
  assert.ok("gbpMinor" in products.data.items[0].priceList);
  assert.ok("eurMinor" in products.data.items[0].priceList);

  const listResponse = await fetch(
    `${baseUrl}/api/orders?search=${encodeURIComponent(id)}&status=pending_payment&pageSize=1`,
  );
  const list = (await listResponse.json()) as {
    data: {
      items: Array<{
        id: string;
        customerName: string;
        customerEmail: string;
        paymentStatus: string | null;
      }>;
      hasMore: boolean;
    };
  };
  assert.equal(listResponse.status, 200);
  assert.equal(list.data.items.length, 1);
  assert.equal(list.data.items[0].id, id);
  assert.equal(list.data.items[0].customerName, "Integration Test Customer");
  assert.equal(list.data.items[0].customerEmail, customerEmail.toUpperCase());
  assert.equal(list.data.items[0].paymentStatus, null);
  assert.equal(list.data.hasMore, false);

  const detailResponse = await fetch(
    `${baseUrl}/api/orders/${encodeURIComponent(id)}`,
  );
  const detail = (await detailResponse.json()) as {
    data: {
      id: string;
      paymentExpiresAt: string;
      paymentStatus: string | null;
      items: Array<{ productName: string }>;
    };
  };
  assert.equal(detailResponse.status, 200);
  assert.equal(detail.data.id, id);
  assert.ok(Number.isFinite(Date.parse(detail.data.paymentExpiresAt)));
  assert.equal(detail.data.paymentStatus, null);
  assert.equal(
    detail.data.items[0].productName,
    "Integration Test Stocked Product",
  );
  assert.equal(
    (await fetch(`${baseUrl}/api/orders?status=invalid`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${baseUrl}/api/products?pageSize=101`)).status,
    400,
  );
  assert.equal(
    (await fetch(`${baseUrl}/api/orders/not-a-real-order`)).status,
    404,
  );
});

test("product pagination reports totals and stable pages without loading the catalogue", async () => {
  const ids = Array.from(
    { length: 96 },
    (_, index) =>
      `pagination-product-${suffix}-${String(index).padStart(3, "0")}`,
  );
  await prisma.product.createMany({
    data: ids.map((id) => ({
      id,
      name: "A Pagination Test Product",
      shortDescription: "Fictional pagination fixture.",
      inStock: 1,
      allowSellingWhenOutOfStock: false,
      category: null,
      priceListGbpMinor: 100,
      priceListEurMinor: 120,
    })),
  });
  try {
    type ProductPage = {
      data: {
        items: Array<{ id: string; name: string }>;
        page: number;
        pageSize: number;
        total: number;
        hasMore: boolean;
      };
    };
    async function read(query: string): Promise<ProductPage["data"]> {
      const response = await fetch(`${baseUrl}/api/products${query}`);
      assert.equal(response.status, 200);
      return ((await response.json()) as ProductPage).data;
    }

    const defaultPage = await read("");
    assert.equal(defaultPage.page, 1);
    assert.equal(defaultPage.pageSize, 20);
    assert.equal(defaultPage.total, 103);
    for (const size of [5, 10, 20]) {
      const first = await read(`?page=1&pageSize=${size}`);
      assert.equal(first.pageSize, size);
      assert.equal(first.total, 103);
      assert.equal(first.hasMore, true);
      assert.deepEqual(
        first.items.map((item) => item.id),
        ids.slice(0, size),
      );
    }
    const distant = await read("?page=10&pageSize=10");
    assert.equal(distant.page, 10);
    assert.equal(distant.items.length, 10);
    assert.deepEqual(
      distant.items.slice(0, 6).map((item) => item.id),
      ids.slice(90),
    );
    const last = await read("?page=11&pageSize=10");
    assert.equal(last.items.length, 3);
    assert.equal(last.hasMore, false);
    const beyond = await read("?page=12&pageSize=10");
    assert.deepEqual(beyond.items, []);
    assert.equal(beyond.total, 103);
    assert.equal(beyond.hasMore, false);
    assert.equal((await fetch(`${baseUrl}/api/products?page=0`)).status, 400);
    assert.equal(
      (await fetch(`${baseUrl}/api/products?page=10001`)).status,
      400,
    );
  } finally {
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
  }
});

test("searches active product names and descriptions with filtered pagination", async () => {
  const ids = Array.from(
    { length: 4 },
    (_, index) => `search-${suffix}-${index}`,
  );
  const term = `needle${suffix}`;
  await prisma.product.createMany({
    data: ids.map((id, index) => ({
      id,
      name: index === 1 ? "Description match" : `${term} ${index}`,
      shortDescription: index === 1 ? `Contains ${term}` : "Other description",
      isActive: index !== 3,
      inStock: 1,
      allowSellingWhenOutOfStock: false,
      priceListGbpMinor: 100,
      priceListEurMinor: 120,
    })),
  });
  try {
    async function read(query: string) {
      const response = await fetch(`${baseUrl}/api/products${query}`);
      assert.equal(response.status, 200);
      return (await response.json()) as {
        data: { items: Array<{ id: string }>; total: number; hasMore: boolean };
      };
    }
    const query = encodeURIComponent(` ${term.toUpperCase()} `);
    const first = (await read(`?search=${query}&pageSize=2&page=1`)).data;
    const second = (await read(`?search=${query}&pageSize=2&page=2`)).data;
    assert.equal(first.total, 3);
    assert.equal(second.total, 3);
    assert.equal(first.hasMore, true);
    assert.equal(second.hasMore, false);
    assert.deepEqual(
      new Set([...first.items, ...second.items].map((item) => item.id)),
      new Set(ids.slice(0, 3)),
    );
    const all = (await read("?pageSize=100")).data;
    const whitespace = (await read("?search=%20%20&pageSize=100")).data;
    assert.equal(whitespace.total, all.total);
    assert.equal((await read("?search=no-such-product-xyz")).data.total, 0);
    assert.equal(
      (await fetch(`${baseUrl}/api/products?search=${"x".repeat(129)}`)).status,
      400,
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/products?search=a&search=b`)).status,
      400,
    );
  } finally {
    await prisma.product.deleteMany({ where: { id: { in: ids } } });
  }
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
  assert.equal(result.body.data?.vatRateBasisPoints, 2_300);
  assert.equal(result.body.data?.vatMinor, 345);
  assert.equal(result.body.data?.totalMinor, 1845);
});

test("applies a valid percentage coupon and snapshots its terms", async () => {
  const result = await postOrder({
    customerEmail,
    couponCode: "VALID-10",
    items: [{ productId: productIds.stocked, quantity: 1 }],
  });

  assert.equal(result.status, 201);
  assert.deepEqual(result.body.data?.coupon, {
    code: "VALID-10",
    discountPercentage: 10,
    category: null,
  });
  assert.equal(result.body.data?.subtotalMinor, 1250);
  assert.equal(result.body.data?.discountMinor, 125);
  assert.equal(result.body.data?.subtotalAfterDiscountMinor, 1125);
  assert.equal(result.body.data?.vatMinor, 225);
  assert.equal(result.body.data?.totalMinor, 1350);
});

test("rejects expired, unknown, and malformed coupons", async () => {
  await expectError(
    {
      customerEmail,
      couponCode: "EXPIRED-5",
      items: [{ productId: productIds.stocked, quantity: 1 }],
    },
    422,
    "COUPON_EXPIRED",
  );
  await expectError(
    {
      customerEmail,
      couponCode: "NOT-OWNED",
      items: [{ productId: productIds.stocked, quantity: 1 }],
    },
    422,
    "COUPON_INVALID",
  );
  await expectError(
    {
      customerEmail,
      couponCode: "IE-ONLY-10",
      items: [{ productId: productIds.stocked, quantity: 1 }],
    },
    422,
    "COUPON_INVALID",
  );
  await expectError(
    {
      customerEmail,
      couponCode: "INVALID-150",
      items: [{ productId: productIds.stocked, quantity: 1 }],
    },
    422,
    "COUPON_INVALID",
  );
});

test("applies category-restricted coupons only to matching lines", async () => {
  const result = await postOrder({
    customerEmail,
    couponCode: "FURNITURE-15",
    items: [
      { productId: productIds.stocked, quantity: 1 },
      { productId: productIds.electronics, quantity: 1 },
      { productId: productIds.uncategorized, quantity: 1 },
    ],
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.data?.subtotalMinor, 2750);
  assert.equal(result.body.data?.discountMinor, 188);
  assert.equal(result.body.data?.subtotalAfterDiscountMinor, 2562);
  assert.equal(result.body.data?.vatMinor, 512);
  assert.equal(result.body.data?.totalMinor, 3074);

  const discountsByProductId = new Map(
    result.body.data?.items.map((item) => [item.productId, item.discountMinor]),
  );
  assert.equal(discountsByProductId.get(productIds.stocked), 188);
  assert.equal(discountsByProductId.get(productIds.electronics), 0);
  assert.equal(discountsByProductId.get(productIds.uncategorized), 0);
});

test("rejects a restricted coupon when no order line matches its category", async () => {
  await expectError(
    {
      customerEmail,
      couponCode: "FURNITURE-15",
      items: [{ productId: productIds.electronics, quantity: 1 }],
    },
    422,
    "COUPON_NOT_APPLICABLE",
  );
});

test("applies an unrestricted coupon to mixed and uncategorized products", async () => {
  const result = await postOrder({
    customerEmail,
    couponCode: "VALID-10",
    items: [
      { productId: productIds.stocked, quantity: 1 },
      { productId: productIds.electronics, quantity: 1 },
      { productId: productIds.uncategorized, quantity: 1 },
    ],
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.data?.subtotalMinor, 2750);
  assert.equal(result.body.data?.discountMinor, 275);
  assert.equal(result.body.data?.subtotalAfterDiscountMinor, 2475);
  assert.equal(result.body.data?.vatMinor, 495);
  assert.equal(result.body.data?.totalMinor, 2970);
  const discountsByProductId = new Map(
    result.body.data?.items.map((item) => [item.productId, item.discountMinor]),
  );
  assert.equal(discountsByProductId.get(productIds.stocked), 125);
  assert.equal(discountsByProductId.get(productIds.electronics), 50);
  assert.equal(discountsByProductId.get(productIds.uncategorized), 100);
});

test("does not prevent reuse of coupons when the assessment sets no use limit", async () => {
  const request = {
    customerEmail,
    couponCode: "REUSABLE-5",
    items: [{ productId: productIds.uncategorized, quantity: 1 }],
  };
  const first = await postOrder(request);
  const second = await postOrder(request);

  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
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

test("order pagination returns filtered totals, requested sizes and stable pages", async () => {
  const ids: string[] = [];
  for (let index = 0; index < 11; index += 1) {
    const result = await postOrder({
      customerEmail,
      items: [{ productId: productIds.backorder, quantity: 1 }],
    });
    assert.equal(result.status, 201);
    assert.ok(result.body.data);
    ids.push(result.body.data.id);
  }
  const paginationEmail = `pagination-${suffix}@example.test`;
  await prisma.order.updateMany({
    where: { id: { in: ids } },
    data: {
      customerEmail: paginationEmail,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    },
  });
  const expected = [...ids].sort().reverse();
  for (const [page, pageSize, length, hasMore] of [
    [1, 5, 5, true],
    [3, 5, 1, false],
    [1, 10, 10, true],
    [2, 10, 1, false],
    [1, 20, 11, false],
    [10, 1, 1, true],
  ] as const) {
    const response = await fetch(
      `${baseUrl}/api/orders?search=${encodeURIComponent(paginationEmail)}&status=pending_payment&page=${page}&pageSize=${pageSize}`,
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      data: {
        items: Array<{ id: string }>;
        total: number;
        page: number;
        pageSize: number;
        hasMore: boolean;
      };
    };
    assert.equal(body.data.total, 11);
    assert.equal(body.data.page, page);
    assert.equal(body.data.pageSize, pageSize);
    assert.equal(body.data.hasMore, hasMore);
    assert.equal(body.data.items.length, length);
    assert.deepEqual(
      body.data.items.map((item) => item.id),
      expected.slice((page - 1) * pageSize, page * pageSize),
    );
  }
  const empty = await fetch(
    `${baseUrl}/api/orders?search=${encodeURIComponent(paginationEmail)}&status=paid`,
  );
  const emptyBody = (await empty.json()) as {
    data: { items: unknown[]; total: number; hasMore: boolean };
  };
  assert.equal(emptyBody.data.total, 0);
  assert.deepEqual(emptyBody.data.items, []);
  assert.equal(emptyBody.data.hasMore, false);
  const distant = await fetch(
    `${baseUrl}/api/orders?search=${encodeURIComponent(paginationEmail)}&page=10001&pageSize=5`,
  );
  assert.equal(distant.status, 400);
});
