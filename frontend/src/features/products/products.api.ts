import { apiRequest } from "../../services/api/apiClient";
import type { Page, Product } from "../../types/orders";

export function listProducts(
  page: number,
  signal?: AbortSignal,
): Promise<Page<Product>> {
  return apiRequest(`/products?page=${page}&pageSize=12`, { signal });
}
