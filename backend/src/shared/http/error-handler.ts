import type { ErrorRequestHandler, RequestHandler } from "express";
import { AppError } from "./app-error.js";

export const notFoundHandler: RequestHandler = (_request, _response, next) => {
  next(new AppError(404, "NOT_FOUND", "Route not found."));
};

export const errorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  next,
) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const isAppError = error instanceof AppError;
  const isInvalidJson =
    error instanceof SyntaxError &&
    "type" in error &&
    error.type === "entity.parse.failed";
  const statusCode = isAppError ? error.statusCode : isInvalidJson ? 400 : 500;
  const code = isAppError
    ? error.code
    : isInvalidJson
      ? "INVALID_JSON"
      : "INTERNAL_SERVER_ERROR";
  const message = isAppError
    ? error.message
    : isInvalidJson
      ? "Request body must contain valid JSON."
      : "An unexpected error occurred.";

  if (statusCode >= 500) {
    const cause = isAppError && error.cause ? error.cause : error;
    const errorName = cause instanceof Error ? cause.name : "UnknownError";
    process.stderr.write(
      `${JSON.stringify({ level: "error", message: "API request failed", code, errorName })}\n`,
    );
  }

  const details = isAppError && error.details ? { details: error.details } : {};
  response.status(statusCode).json({ error: { code, message, ...details } });
};
