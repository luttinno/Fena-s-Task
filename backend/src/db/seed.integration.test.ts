import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

const databaseUrl = process.env.CATALOGUE_TEST_DATABASE_URL;
const run = promisify(execFile);
const expectedImages = new Map([
  ["demo-catalogue-chair", "chair.jpg"],
  ["demo-catalogue-headphones", "headphone.jpg"],
  ["demo-catalogue-microphone", "microphone.jpg"],
  ["demo-catalogue-usb-hub", "hub.jpg"],
  ["demo-catalogue-mouse", "mouse.jpg"],
  ["demo-catalogue-webcam", "camera.jpg"],
  ["demo-catalogue-pc-case", "case.jpg"],
  ["demo-catalogue-cpu-cooler", "cooler.jpg"],
  ["demo-catalogue-processor", "CPU.jpg"],
  ["demo-catalogue-keyboard", "keyboard.jpg"],
  ["demo-catalogue-monitor", "monitor.jpg"],
  ["demo-catalogue-motherboard", "motherboard.jpg"],
  ["demo-catalogue-memory", "RAM.jpg"],
  ["demo-catalogue-graphics-card", "video-card.jpg"],
]);

test(
  "seeds fourteen distinct images without overwriting existing data",
  {
    skip: databaseUrl
      ? false
      : "Set CATALOGUE_TEST_DATABASE_URL for a dedicated local test database.",
  },
  async () => {
    assert.ok(databaseUrl);
    const url = new URL(databaseUrl);
    assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
    assert.equal(url.pathname, "/catalogue_fixture_test");
    process.env.DATABASE_URL = databaseUrl;
    const { prisma } = await import("./prisma.js");
    const { app } = await import("../app.js");
    let server: Server | undefined;
    let cleanup = false;
    try {
      assert.deepEqual(
        await Promise.all([
          prisma.product.count(),
          prisma.customer.count(),
          prisma.order.count(),
        ]),
        [0, 0, 0],
        "Catalogue test database must be empty.",
      );
      cleanup = true;
      const seed = () =>
        run(
          process.execPath,
          [
            "--import",
            "tsx",
            fileURLToPath(new URL("./seed.ts", import.meta.url)),
          ],
          {
            env: { ...process.env, DATABASE_URL: databaseUrl },
          },
        );
      await seed();
      const products = await prisma.product.findMany();
      assert.equal(products.length, 14);
      assert.ok(products.every((product) => product.isActive));
      assert.equal(new Set(products.map((product) => product.id)).size, 14);
      assert.equal(
        new Set(products.map((product) => product.imageFilename)).size,
        14,
      );
      for (const product of products) {
        assert.equal(product.imageFilename, expectedImages.get(product.id));
      }

      server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const base = `http://127.0.0.1:${address.port}`;
      const list = await fetch(`${base}/api/products?page=1&pageSize=20`);
      assert.equal(list.status, 200);
      const body = (await list.json()) as {
        data: {
          total: number;
          items: Array<{ id: string; imageUrl: string | null }>;
        };
      };
      assert.equal(body.data.total, 14);
      assert.equal(body.data.items.length, 14);
      for (const item of body.data.items) {
        const filename = expectedImages.get(item.id);
        assert.ok(filename);
        assert.equal(
          item.imageUrl,
          `/api/products/${encodeURIComponent(item.id)}/image`,
        );
        const image = await fetch(`${base}${item.imageUrl}`);
        assert.equal(image.status, 200, item.id);
        assert.equal(
          image.headers.get("content-type"),
          filename === "chair.jpg" ? "image/png" : "image/jpeg",
        );
        assert.deepEqual(
          Buffer.from(await image.arrayBuffer()),
          await readFile(
            new URL(`../../assets/products/${filename}`, import.meta.url),
          ),
        );
      }

      await prisma.product.update({
        where: { id: "demo-catalogue-chair" },
        data: {
          inStock: 2,
          priceListGbpMinor: 12500,
          imageFilename: "custom.jpg",
          name: "Custom chair",
          isActive: false,
        },
      });
      await prisma.customer.update({
        where: { id: "dev-sample-customer-gb" },
        data: { name: "Custom customer" },
      });
      await prisma.product.create({
        data: {
          id: "dev-sample-made-to-order",
          name: "Historical Gaming Chair",
          shortDescription: "A historical chair.",
          inStock: 0,
          allowSellingWhenOutOfStock: true,
          category: "furniture",
          priceListGbpMinor: 2500,
          isActive: false,
        },
      });
      await prisma.order.create({
        data: {
          id: "catalogue-test-order",
          customerId: "dev-sample-customer-gb",
          customerName: "Historical customer",
          customerEmail: "gb.sample@example.test",
          deliveryCountry: "GB",
          currency: "GBP",
          subtotalMinor: 12500,
          subtotalAfterDiscountMinor: 12500,
          vatRateBasisPoints: 2000,
          vatMinor: 2500,
          totalMinor: 15000,
          items: {
            create: {
              id: "catalogue-test-item",
              productId: "dev-sample-made-to-order",
              productName: "Historical chair",
              productShortDescription: "Historical description",
              productCategory: "furniture",
              unitPriceMinor: 12500,
              quantity: 1,
              reservedQuantity: 1,
              lineTotalMinor: 12500,
              lineTotalAfterDiscountMinor: 12500,
            },
          },
        },
      });
      const beforeProducts = await prisma.product.findMany({
        orderBy: { id: "asc" },
      });
      const beforeCustomer = await prisma.customer.findUniqueOrThrow({
        where: { id: "dev-sample-customer-gb" },
      });
      const beforeOrder = await prisma.order.findUniqueOrThrow({
        where: { id: "catalogue-test-order" },
        include: { items: true },
      });
      await seed();
      assert.deepEqual(
        await prisma.product.findMany({ orderBy: { id: "asc" } }),
        beforeProducts,
      );
      assert.deepEqual(
        await prisma.customer.findUniqueOrThrow({
          where: { id: beforeCustomer.id },
        }),
        beforeCustomer,
      );
      assert.deepEqual(
        await prisma.order.findUniqueOrThrow({
          where: { id: beforeOrder.id },
          include: { items: true },
        }),
        beforeOrder,
      );
    } finally {
      const runningServer = server;
      if (runningServer) {
        await new Promise<void>((resolve, reject) =>
          runningServer.close((error) => (error ? reject(error) : resolve())),
        );
      }
      if (cleanup) {
        await prisma.order.deleteMany({
          where: { id: "catalogue-test-order" },
        });
        await prisma.product.deleteMany({
          where: {
            id: { in: [...expectedImages.keys(), "dev-sample-made-to-order"] },
          },
        });
        await prisma.customer.deleteMany({
          where: {
            id: { in: ["dev-sample-customer-gb", "dev-sample-customer-ie"] },
          },
        });
      }
      await prisma.$disconnect();
    }
  },
);
