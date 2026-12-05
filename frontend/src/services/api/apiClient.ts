export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiEnvelope<T> = { data: T };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError(
      "Cannot reach the API. Check that the backend is running.",
      0,
      "NETWORK_ERROR",
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const error = isRecord(body) && isRecord(body.error) ? body.error : null;
    const message =
      error && typeof error.message === "string"
        ? error.message
        : `Request failed (${response.status}). Please try again.`;
    const code =
      error && typeof error.code === "string" ? error.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  if (!isRecord(body) || !("data" in body)) {
    throw new ApiError(
      "The API returned an unexpected response.",
      response.status,
      "INVALID_RESPONSE",
    );
  }

  return (body as ApiEnvelope<T>).data;
}
