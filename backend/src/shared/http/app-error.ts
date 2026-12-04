export interface ApiErrorDetail {
  field: string;
  message: string;
}

interface AppErrorOptions {
  cause?: unknown;
  details?: readonly ApiErrorDetail[];
}

export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "AppError";
    this.details = options.details;
  }

  readonly details: readonly ApiErrorDetail[] | undefined;
}
