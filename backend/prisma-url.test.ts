import assert from "node:assert/strict";
import test from "node:test";
import { prismaDatasourceUrl } from "./prisma-url.js";

test("translates verified TLS for Prisma without changing connection details", () => {
  const input =
    "postgresql://user:password@db.example.test:5432/orders?sslmode=verify-full&channel_binding=require";
  const url = new URL(prismaDatasourceUrl(input));

  assert.equal(url.host, "db.example.test:5432");
  assert.equal(url.username, "user");
  assert.equal(url.password, "password");
  assert.equal(url.pathname, "/orders");
  assert.equal(url.searchParams.get("channel_binding"), "require");
  assert.equal(url.searchParams.get("sslmode"), "require");
  assert.equal(url.searchParams.get("sslaccept"), "strict");
  assert.equal(new URL(input).searchParams.get("sslmode"), "verify-full");
});

test("preserves other existing database URL modes", () => {
  for (const input of [
    "postgresql://localhost/orders",
    "postgresql://localhost/orders?sslmode=disable",
    "postgresql://localhost/orders?sslmode=require",
  ]) {
    assert.equal(prismaDatasourceUrl(input), input);
  }
});

test("accepts an existing strict Prisma TLS setting", () => {
  const url = new URL(
    prismaDatasourceUrl(
      "postgresql://db.example.test/orders?sslmode=verify-full&sslaccept=strict",
    ),
  );
  assert.deepEqual(url.searchParams.getAll("sslaccept"), ["strict"]);
});

test("rejects ambiguous or incompatible TLS options without exposing credentials", () => {
  for (const option of [
    "sslmode=require",
    "sslaccept=accept_invalid_certs",
    "sslaccept=strict&sslaccept=strict",
    "sslrootcert=ca.pem",
    "sslcert=cert.pem",
    "sslkey=key.pem",
    "sslidentity=identity.p12",
    "sslpassword=secret",
    "ssl=0",
    "uselibpqcompat=true",
    "sslnegotiation=direct",
    "host=one&host=two",
  ]) {
    assert.throws(
      () =>
        prismaDatasourceUrl(
          `postgresql://user:secret@db.example.test/orders?sslmode=verify-full&${option}`,
        ),
      (error: Error) =>
        error.message.includes("conflicting TLS options") &&
        !error.message.includes("secret"),
    );
  }
});
