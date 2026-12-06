import { apiRequest } from "../../services/api/apiClient";
import type { Order, OrderPage } from "../../types/orders";

export function listOrders(
  page: number,
  pageSize: number,
  search: string,
  status: string,
  signal?: AbortSignal,
): Promise<OrderPage> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (search.trim()) params.set("search", search.trim());
  if (status) params.set("status", status);
  return apiRequest(`/orders?${params}`, { signal });
}

export function getOrder(id: string, signal?: AbortSignal): Promise<Order> {
  return apiRequest(`/orders/${encodeURIComponent(id)}`, { signal });
}

export function createOrder(input: {
  customerEmail: string;
  items: Array<{ productId: string; quantity: number }>;
  couponCode?: string;
}): Promise<{ id: string }> {
  return apiRequest("/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function attemptPayment(
  id: string,
  outcome: "succeeded" | "failed",
  key: string,
): Promise<{ payment: { status: "succeeded" | "failed" | "refunded" } }> {
  return apiRequest(`/orders/${encodeURIComponent(id)}/payments/attempt`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify({ outcome }),
  });
}

export function requestRefund(id: string): Promise<void> {
  return apiRequest(`/orders/${encodeURIComponent(id)}/refunds`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
}
