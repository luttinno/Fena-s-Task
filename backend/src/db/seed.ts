import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "./prisma.js";

const customers: Prisma.CustomerCreateInput[] = [
  {
    id: "dev-sample-customer-gb",
    name: "Development Sample Customer GB",
    email: "gb.sample@example.test",
    deliveryCountry: "GB",
    orderCurrency: "GBP",
    completedOrdersCount: 0,
    abandonedOrdersCount: 0,
    discountCoupons: [
      {
        code: "DEV-GB-10",
        expired: false,
        discountPercentage: 10,
        category: null,
      },
      {
        code: "DEV-FURNITURE-15",
        expired: false,
        discountPercentage: 15,
        category: "furniture",
      },
      {
        code: "DEV-EXPIRED-5",
        expired: true,
        discountPercentage: 5,
        category: null,
      },
    ],
  },
  {
    id: "dev-sample-customer-ie",
    name: "Development Sample Customer IE",
    email: "ie.sample@example.test",
    deliveryCountry: "IE",
    orderCurrency: "EUR",
    completedOrdersCount: 0,
    abandonedOrdersCount: 0,
    discountCoupons: [
      {
        code: "DEV-IE-10",
        expired: false,
        discountPercentage: 10,
        category: null,
      },
    ],
  },
];

const products: Prisma.ProductCreateInput[] = [
  {
    id: "demo-catalogue-chair",
    name: "Ergonomic Gaming Chair",
    shortDescription: "High-back chair with padded armrests.",
    inStock: 5,
    allowSellingWhenOutOfStock: false,
    category: "furniture",
    imageFilename: "chair.jpg",
    priceListGbpMinor: 12999,
    priceListEurMinor: 14999,
  },
  {
    id: "demo-catalogue-headphones",
    name: "Over-Ear Headphones",
    shortDescription: "Over-ear headphones with cushioned ear cups.",
    inStock: 0,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "headphone.jpg",
    priceListGbpMinor: 7999,
    priceListEurMinor: 8999,
  },
  {
    id: "demo-catalogue-microphone",
    name: "USB Desktop Microphone",
    shortDescription: "Desktop microphone with a stand and USB cable.",
    inStock: 0,
    allowSellingWhenOutOfStock: true,
    category: "electronics",
    imageFilename: "microphone.jpg",
    priceListGbpMinor: 2500,
    priceListEurMinor: 3000,
  },
  {
    id: "demo-catalogue-usb-hub",
    name: "Four-Port USB Hub",
    shortDescription: "Compact USB hub with four ports.",
    inStock: 2,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "hub.jpg",
    priceListGbpMinor: 500,
    priceListEurMinor: 600,
  },
  {
    id: "demo-catalogue-mouse",
    name: "Wired Gaming Mouse",
    shortDescription: "Wired mouse with side buttons.",
    inStock: 3,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "mouse.jpg",
    priceListGbpMinor: 1399,
    priceListEurMinor: 1599,
  },
  {
    id: "demo-catalogue-webcam",
    name: "Desktop Webcam",
    shortDescription: "Webcam with an adjustable monitor clip.",
    inStock: 12,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "camera.jpg",
    priceListGbpMinor: 2999,
    priceListEurMinor: 3499,
  },
  {
    id: "demo-catalogue-pc-case",
    name: "RGB Mid-Tower PC Case",
    shortDescription: "Tower computer case with illuminated fans.",
    inStock: 6,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "case.jpg",
    priceListGbpMinor: 7999,
    priceListEurMinor: 8999,
  },
  {
    id: "demo-catalogue-cpu-cooler",
    name: "Triple-Fan Liquid CPU Cooler",
    shortDescription: "Liquid processor cooler with a three-fan radiator.",
    inStock: 5,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "cooler.jpg",
    priceListGbpMinor: 9999,
    priceListEurMinor: 11499,
  },
  {
    id: "demo-catalogue-processor",
    name: "High-Performance Desktop Processor",
    shortDescription: "Desktop processor for a compatible motherboard.",
    inStock: 4,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "CPU.jpg",
    priceListGbpMinor: 34999,
    priceListEurMinor: 39999,
  },
  {
    id: "demo-catalogue-keyboard",
    name: "RGB Gaming Keyboard",
    shortDescription: "Wired compact keyboard with illuminated keys.",
    inStock: 10,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "keyboard.jpg",
    priceListGbpMinor: 4999,
    priceListEurMinor: 5799,
  },
  {
    id: "demo-catalogue-monitor",
    name: "Curved Desktop Monitor",
    shortDescription: "Curved widescreen monitor with a desktop stand.",
    inStock: 7,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "monitor.jpg",
    priceListGbpMinor: 19999,
    priceListEurMinor: 22999,
  },
  {
    id: "demo-catalogue-motherboard",
    name: "Desktop Motherboard",
    shortDescription: "Motherboard for building a compatible desktop PC.",
    inStock: 5,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "motherboard.jpg",
    priceListGbpMinor: 11999,
    priceListEurMinor: 13999,
  },
  {
    id: "demo-catalogue-memory",
    name: "RGB Desktop Memory Kit",
    shortDescription: "Two illuminated memory modules for a desktop PC.",
    inStock: 9,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "RAM.jpg",
    priceListGbpMinor: 6999,
    priceListEurMinor: 7999,
  },
  {
    id: "demo-catalogue-graphics-card",
    name: "Triple-Fan Graphics Card",
    shortDescription: "Desktop graphics card with triple-fan cooling.",
    inStock: 3,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    imageFilename: "video-card.jpg",
    priceListGbpMinor: 49999,
    priceListEurMinor: 57999,
  },
];

async function seed(): Promise<void> {
  for (const customer of customers) {
    await prisma.customer.upsert({
      where: { id: customer.id },
      create: customer,
      update: {},
    });
  }

  for (const product of products) {
    await prisma.product.upsert({
      where: { id: product.id },
      create: product,
      update: {},
    });
  }

  process.stdout.write(
    `Seed complete. Ensured ${customers.length} development customers and ${products.length} development products exist.\n`,
  );
}

try {
  await seed();
} finally {
  await prisma.$disconnect();
}
