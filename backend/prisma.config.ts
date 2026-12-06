/// <reference types="node" />

import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, env } from "prisma/config";
import { prismaDatasourceUrl } from "./prisma-url.js";

const backendDirectory = fileURLToPath(new URL(".", import.meta.url));
const rootEnvPath = resolve(backendDirectory, "../.env");

if (existsSync(rootEnvPath)) {
  loadEnvFile(rootEnvPath);
}

export default defineConfig({
  schema: resolve(backendDirectory, "prisma/schema.prisma"),
  migrations: {
    path: resolve(backendDirectory, "prisma/migrations"),
    seed: "tsx src/db/seed.ts",
  },
  datasource: {
    url: prismaDatasourceUrl(env("DATABASE_URL")),
  },
});
