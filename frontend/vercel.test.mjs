import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("rewrites API requests to the Render API without dropping the prefix", async () => {
  const config = JSON.parse(await readFile(new URL("./vercel.json", import.meta.url), "utf8"));
  assert.deepEqual(config.rewrites, [
    {
      source: "/api/:path*",
      destination: "https://fena-orders-api.onrender.com/api/:path*",
    },
  ]);
});
