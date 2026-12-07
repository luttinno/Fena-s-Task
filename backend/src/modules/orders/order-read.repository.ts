import { prisma } from "../../db/prisma.js";
import { productImageUrl } from "../products/product-image.js";
import type {
  OrderStatus,
  PaymentStatus,
  Prisma,
} from "../../generated/prisma/client.js";

export function getOrderPaymentStatus(
  orderStatus: OrderStatus,
  paymentStatus: PaymentStatus | null,
): PaymentStatus | "expired" | null {
  return paymentStatus ?? (orderStatus === "expired" ? "expired" : null);
}

export async function listProducts(
  page: number,
  pageSize: number,
  search?: string,
) {
  const where: Prisma.ProductWhereInput = {
    isActive: true,
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { shortDescription: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [products, total] = await prisma.$transaction(
    [
      prisma.product.findMany({
        where,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          name: true,
          shortDescription: true,
          category: true,
          inStock: true,
          allowSellingWhenOutOfStock: true,
          imageFilename: true,
          priceListGbpMinor: true,
          priceListEurMinor: true,
        },
      }),
      prisma.product.count({ where }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return {
    items: products.map((product) => ({
      id: product.id,
      name: product.name,
      shortDescription: product.shortDescription,
      category: product.category,
      inStock: product.inStock,
      allowSellingWhenOutOfStock: product.allowSellingWhenOutOfStock,
      imageUrl: productImageUrl(product.id, product.imageFilename),
      priceList: {
        gbpMinor: product.priceListGbpMinor,
        eurMinor: product.priceListEurMinor,
      },
    })),
    page,
    pageSize,
    total,
    hasMore: page * pageSize < total,
  };
}

export function findProductImage(id: string) {
  return prisma.product.findUnique({
    where: { id },
    select: { imageFilename: true },
  });
}

export async function listOrders(
  page: number,
  pageSize: number,
  search: string | undefined,
  status: OrderStatus | undefined,
) {
  const where: Prisma.OrderWhereInput = {
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { id: { contains: search, mode: "insensitive" } },
            { customerName: { contains: search, mode: "insensitive" } },
            { customerEmail: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [orders, total] = await prisma.$transaction(
    [
      prisma.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          customerName: true,
          customerEmail: true,
          status: true,
          currency: true,
          totalMinor: true,
          createdAt: true,
          payment: { select: { status: true } },
        },
      }),
      prisma.order.count({ where }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return {
    items: orders.map((order) => ({
      id: order.id,
      customerName: order.customerName,
      customerEmail: order.customerEmail,
      status: order.status,
      paymentStatus: getOrderPaymentStatus(
        order.status,
        order.payment?.status ?? null,
      ),
      currency: order.currency,
      totalMinor: order.totalMinor,
      createdAt: order.createdAt.toISOString(),
    })),
    page,
    pageSize,
    total,
    hasMore: page * pageSize < total,
  };
}

export function findOrder(id: string) {
  return prisma.order.findUnique({
    where: { id },
    include: {
      items: {
        include: { product: { select: { id: true, imageFilename: true } } },
      },
      payment: { select: { status: true } },
      refund: { select: { status: true } },
    },
  });
}
