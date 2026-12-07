import { apiRequest } from "../../services/api/apiClient";
import type { PageWithTotal, Product } from "../../types/orders";

export function listProducts(
  page: number,
  pageSize: number,
  signal?: AbortSignal,
): Promise<PageWithTotal<Product>> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  return apiRequest(`/products?${params}`, { signal });
}
