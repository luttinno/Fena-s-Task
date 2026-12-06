import { app } from "./app.js";
import { prisma } from "./db/prisma.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.RENDER === "true" ? "0.0.0.0" : "127.0.0.1";

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const server = app.listen(port, host, () => {
  process.stdout.write(`${JSON.stringify({ level: "info", message: "Backend listening", port })}\n`);
});

let isShuttingDown = false;

function shutdown(): void {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  server.close((serverError) => {
    if (serverError) {
      process.stderr.write(
        `${JSON.stringify({ level: "error", message: "HTTP server shutdown failed", errorName: serverError.name })}\n`,
      );
      process.exitCode = 1;
    }

    void prisma.$disconnect().catch((error: unknown) => {
      const errorName = error instanceof Error ? error.name : "UnknownError";
      process.stderr.write(
        `${JSON.stringify({ level: "error", message: "Prisma disconnect failed", errorName })}\n`,
      );
      process.exitCode = 1;
    });
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
