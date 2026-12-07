export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "payment_failed"
  | "expired"
  | "refunded";

export type Currency = "GBP" | "EUR";

export type Product = {
  id: string;
  name: string;
  shortDescription: string;
  category: "furniture" | "electronics" | null;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  imageUrl: string | null;
  priceList: { gbpMinor: number | null; eurMinor: number | null };
};

export type OrderSummary = {
  id: string;
  customerName: string;
  customerEmail: string;
  status: OrderStatus;
  paymentStatus: "succeeded" | "failed" | "refunded" | "expired" | null;
  currency: Currency;
  totalMinor: number;
  createdAt: string;
};

export type Order = {
  id: string;
  status: OrderStatus;
  customer: { name: string; email: string };
  deliveryCountry: "GB" | "IE";
  currency: Currency;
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
  items: Array<{
    productId: string | null;
    imageUrl: string | null;
    productName: string;
    productShortDescription: string;
    productCategory: string | null;
    unitPriceMinor: number;
    quantity: number;
    lineTotalMinor: number;
    discountMinor: number;
    lineTotalAfterDiscountMinor: number;
  }>;
  createdAt: string;
  paymentExpiresAt: string;
  paymentStatus: "succeeded" | "failed" | "refunded" | "expired" | null;
  refundStatus: "pending" | "succeeded" | "failed" | null;
};

export type Page<T> = { items: T[]; page: number; hasMore: boolean };
export type PageWithTotal<T> = Page<T> & {
  pageSize: number;
  total: number;
};
export type OrderPage = PageWithTotal<OrderSummary>;
