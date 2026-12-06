import { apiRequest } from "../../services/api/apiClient";
import type { Page } from "../../types/orders";

export type EmailJob = {
  id: string;
  orderId: string;
  recipientEmail: string;
  status: "pending" | "processing" | "sent" | "failed";
  attempts: number;
  createdAt: string;
  processedAt: string | null;
  lastError: string | null;
};

export type EmailActivity = Page<EmailJob> & {
  summary: { total: number; sent: number; pending: number; failed: number };
};

export type WorkerStatus = {
  status: "running" | "inactive" | "unknown";
  lastSeenAt: string | null;
};

export function listEmailActivity(
  page: number,
  pageSize: number,
  signal: AbortSignal,
): Promise<EmailActivity> {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  return apiRequest(`/email-activity?${params}`, { signal });
}

export function getWorkerStatus(signal: AbortSignal): Promise<WorkerStatus> {
  return apiRequest("/worker-status", { signal });
}
