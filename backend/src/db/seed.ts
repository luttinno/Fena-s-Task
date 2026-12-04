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
    id: "dev-sample-chair",
    name: "Development Sample Chair",
    shortDescription: "Fictional furniture product for development.",
    inStock: 5,
    allowSellingWhenOutOfStock: false,
    category: "furniture",
    priceListGbpMinor: 12999,
    priceListEurMinor: 14999,
  },
  {
    id: "dev-sample-headphones",
    name: "Development Sample Headphones",
    shortDescription: "Fictional electronics product with no available stock.",
    inStock: 0,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    priceListGbpMinor: 7999,
    priceListEurMinor: 8999,
  },
  {
    id: "dev-sample-made-to-order",
    name: "Development Sample Made-to-Order Item",
    shortDescription: "Fictional product that permits selling out of stock.",
    inStock: 0,
    allowSellingWhenOutOfStock: true,
    category: "furniture",
    priceListGbpMinor: 2500,
    priceListEurMinor: 3000,
  },
  {
    id: "dev-sample-uncategorized",
    name: "Development Sample Uncategorized Item",
    shortDescription: "Fictional product without a category.",
    inStock: 2,
    allowSellingWhenOutOfStock: false,
    category: null,
    priceListGbpMinor: 500,
    priceListEurMinor: 600,
  },
  {
    id: "dev-sample-eur-only",
    name: "Development Sample EUR-only Item",
    shortDescription: "Fictional product without a GBP price.",
    inStock: 3,
    allowSellingWhenOutOfStock: false,
    category: "electronics",
    priceListGbpMinor: null,
    priceListEurMinor: 1599,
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
