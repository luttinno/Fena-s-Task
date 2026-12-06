import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

function loadConfig(origin) {
  const env = { ...process.env };
  if (origin === undefined) {
    delete env.RENDER_API_ORIGIN;
  } else {
    env.RENDER_API_ORIGIN = origin;
  }
  return spawnSync(
    process.execPath,
    ["--input-type=module", "-e", 'import { config } from "./vercel.mjs"; console.log(JSON.stringify(config));'],
    { cwd: import.meta.dirname, env, encoding: "utf8" },
  );
}

test("rewrites API paths to the configured HTTPS backend", () => {
  const result = loadConfig("https://fena-api.example.com/");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).rewrites, [
    { source: "/api/:path*", destination: "https://fena-api.example.com/api/:path*" },
  ]);
});

test("rejects a missing or unsafe backend origin", () => {
  for (const origin of [undefined, "not a URL", "http://example.com", "https://user:pass@example.com", "https://example.com/api", "https://example.com?x=1"]) {
    const result = loadConfig(origin);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /RENDER_API_ORIGIN must be/);
    assert.doesNotMatch(result.stderr, /user:pass/);
  }
});
