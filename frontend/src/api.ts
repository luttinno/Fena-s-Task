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
  priceList: { gbpMinor: number | null; eurMinor: number | null };
};
export type OrderSummary = {
  id: string;
  customerName: string;
  status: OrderStatus;
  paymentStatus: "succeeded" | "failed" | "refunded" | null;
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
  paymentStatus: "succeeded" | "failed" | "refunded" | null;
  refundStatus: "pending" | "succeeded" | "failed" | null;
};
export type Page<T> = { items: T[]; page: number; hasMore: boolean };
type Envelope<T> = { data: T };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error;
    throw new Error("Cannot reach the API. Check that the backend is running.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "object" &&
      body.error !== null &&
      "message" in body.error &&
      typeof body.error.message === "string"
    ) {
      throw new Error(body.error.message);
    }
    throw new Error(`Request failed (${response.status}). Please try again.`);
  }
  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new Error("The API returned an unexpected response.");
  }
  return (body as Envelope<T>).data;
}

export const api = {
  products: (page: number, signal: AbortSignal) =>
    request<Page<Product>>(`/products?page=${page}&pageSize=12`, { signal }),
  orders: (
    page: number,
    search: string,
    status: string,
    signal: AbortSignal,
  ) => {
    const params = new URLSearchParams({ page: String(page), pageSize: "10" });
    if (search.trim()) params.set("search", search.trim());
    if (status) params.set("status", status);
    return request<Page<OrderSummary>>(`/orders?${params}`, { signal });
  },
  order: (id: string, signal?: AbortSignal) =>
    request<Order>(`/orders/${encodeURIComponent(id)}`, { signal }),
  create: (input: {
    customerEmail: string;
    items: Array<{ productId: string; quantity: number }>;
    couponCode?: string;
  }) =>
    request<{ id: string }>("/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    }),
  pay: (id: string, outcome: "succeeded" | "failed", key: string) =>
    request<{ payment: { status: string } }>(
      `/orders/${encodeURIComponent(id)}/payments/attempt`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ outcome }),
      },
    ),
  refund: (id: string) =>
    request(`/orders/${encodeURIComponent(id)}/refunds`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }),
};

export function money(amount: number, currency: Currency): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    amount / 100,
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}
