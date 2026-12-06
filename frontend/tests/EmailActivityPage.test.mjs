import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
mock.module("react-loader-spinner", {
  namedExports: { Audio: () => React.createElement("span") },
});
const { EmailActivityPage } = await import("../src/features/email-activity/EmailActivityPage.tsx");

let dom;
let root;
let container;
const originalFetch = globalThis.fetch;

const emptyActivity = {
  items: [],
  summary: { total: 0, sent: 0, pending: 0, failed: 0 },
  page: 1,
  hasMore: false,
};
const running = { status: "running", lastSeenAt: null };
const response = (data) => new Response(JSON.stringify({ data }), {
  headers: { "content-type": "application/json" },
});

beforeEach(() => {
  dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.getElementById("root");
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  globalThis.fetch = originalFetch;
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

test("shows loading, then an empty activity list", async () => {
  let resolveJobs;
  globalThis.fetch = (url) => url.includes("email-activity")
    ? new Promise((resolve) => { resolveJobs = resolve; })
    : Promise.resolve(response(running));

  await act(async () => root.render(React.createElement(EmailActivityPage)));
  assert.ok(container.querySelector('[aria-label="Loading email activity"]'));
  await act(async () => resolveJobs(response(emptyActivity)));
  assert.match(container.textContent, /No email jobs found/);
  assert.match(container.textContent, /Worker: Running/);
});

test("shows a recoverable activity error and unknown worker status", async () => {
  globalThis.fetch = async () => { throw new Error("offline"); };
  await act(async () => root.render(React.createElement(EmailActivityPage)));
  assert.match(container.textContent, /Cannot reach the API/);
  assert.match(container.textContent, /Worker: Unknown/);
  globalThis.fetch = async (url) => response(url.includes("email-activity") ? emptyActivity : running);
  await act(async () => {
    [...container.querySelectorAll("button")].find((button) => button.textContent === "Try again").click();
  });
  assert.match(container.textContent, /No email jobs found/);
  assert.doesNotMatch(container.textContent, /Cannot reach the API/);
});

test("keeps activity visible when worker status cannot be fetched", async () => {
  globalThis.fetch = async (url) => {
    if (url.includes("worker-status")) throw new Error("offline");
    return response(emptyActivity);
  };
  await act(async () => root.render(React.createElement(EmailActivityPage)));
  assert.match(container.textContent, /No email jobs found/);
  assert.match(container.textContent, /Worker: Unknown/);
});

test("aborts pending requests when the page unmounts", async () => {
  const signals = [];
  globalThis.fetch = (_url, options) => {
    signals.push(options.signal);
    return new Promise(() => {});
  };
  await act(async () => root.render(React.createElement(EmailActivityPage)));
  await act(async () => root.unmount());
  assert.equal(signals.length, 2);
  assert.ok(signals.every((signal) => signal.aborted));
});

test("shows job details and refreshes without overlap or polling after unmount", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const job = {
    id: "job-1", orderId: "order-1", recipientEmail: "demo@example.test",
    status: "failed", attempts: 5, createdAt: "2026-01-01T00:00:00Z",
    processedAt: "2026-01-01T00:01:00Z", lastError: "SIMULATED_DELIVERY_FAILED",
  };
  let calls = 0;
  let resolveRefresh;
  globalThis.fetch = (url) => {
    calls += 1;
    if (calls === 3) return new Promise((resolve) => { resolveRefresh = resolve; });
    return Promise.resolve(response(url.includes("email-activity")
      ? { ...emptyActivity, items: [job], summary: { total: 1, sent: 0, pending: 0, failed: 1 } }
      : { status: "inactive", lastSeenAt: null }));
  };

  await act(async () => root.render(React.createElement(EmailActivityPage)));
  assert.match(container.textContent, /demo@example.test/);
  assert.match(container.textContent, /Failed 1/);
  assert.match(container.textContent, /Worker: Not currently running/);
  await act(async () => container.querySelector('[aria-label="View email job job-1"]').click());
  assert.match(container.textContent, /SIMULATED_DELIVERY_FAILED/);

  await act(async () => t.mock.timers.tick(8_000));
  assert.equal(calls, 4);
  await act(async () => t.mock.timers.tick(16_000));
  assert.equal(calls, 4);
  await act(async () => resolveRefresh(response(emptyActivity)));
  assert.match(container.textContent, /No email jobs found/);
  await act(async () => root.unmount());
  await act(async () => t.mock.timers.tick(16_000));
  assert.equal(calls, 4);
});
