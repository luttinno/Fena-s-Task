import { apiRequest } from "../../services/api/apiClient";
import type { PageWithTotal, Product } from "../../types/orders";

export function listProducts(
  page: number,
  pageSize: number,
  search: string,
  signal?: AbortSignal,
): Promise<PageWithTotal<Product>> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (search.trim()) params.set("search", search.trim());
  return apiRequest(`/products?${params}`, { signal });
}
