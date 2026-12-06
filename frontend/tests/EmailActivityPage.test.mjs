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
const originalFormData = globalThis.FormData;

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
  globalThis.FormData = dom.window.FormData;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.getElementById("root");
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  globalThis.fetch = originalFetch;
  globalThis.FormData = originalFormData;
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

test("paginates email jobs on the server and resets the page when size changes", async () => {
  const requests = [];
  let total = 247;
  globalThis.fetch = async (url) => {
    if (url.includes("worker-status")) return response(running);
    const params = new URL(url, "http://localhost").searchParams;
    const page = Number(params.get("page"));
    const pageSize = Number(params.get("pageSize"));
    requests.push({ page, pageSize });
    const items = Array.from({ length: Math.min(pageSize, Math.max(0, total - (page - 1) * pageSize)) }, (_, index) => ({
      id: `job-${(page - 1) * pageSize + index}`,
      orderId: `order-${index}`,
      recipientEmail: "demo@example.test",
      status: "sent", attempts: 1, createdAt: "2026-01-01T00:00:00Z",
      processedAt: null, lastError: null,
    }));
    return response({
      items, page, hasMore: page * pageSize < total,
      summary: { total, sent: total, pending: 0, failed: 0 },
    });
  };
  const button = (text) => [...container.querySelectorAll("button")].find((item) => item.textContent.trim() === text);
  const click = async (text) => {
    const element = button(text);
    assert.ok(element, `Missing button ${text}`);
    await act(async () => element.click());
  };
  const changeSize = async (size) => {
    const select = container.querySelector('[aria-label="Email jobs per page"]');
    await act(async () => {
      select.value = String(size);
      select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
  };
  await act(async () => root.render(React.createElement(EmailActivityPage)));
  assert.deepEqual(requests.at(-1), { page: 1, pageSize: 10 });
  assert.equal(button("Previous").disabled, true);
  assert.match(container.textContent, /Showing 1–10 of 247/);
  assert.match(container.querySelector('[aria-label="Pagination"]').textContent, /…/);
  assert.equal(
    container.querySelector(".pagination-jump label").htmlFor,
    container.querySelector(".pagination-jump input").id,
  );
  await click("2");
  assert.deepEqual(requests.at(-1), { page: 2, pageSize: 10 });
  await click("Previous");
  await click("Next");
  assert.deepEqual(requests.at(-1), { page: 2, pageSize: 10 });
  await act(async () => {
    const input = container.querySelector('.pagination-jump input[name="page"]');
    input.value = "10";
    input.form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true }));
  });
  assert.deepEqual(requests.at(-1), { page: 10, pageSize: 10 });
  assert.equal(container.querySelector('[aria-current="page"]').textContent, "10");
  await click("25");
  assert.equal(container.querySelectorAll("tbody tr").length, 7);
  assert.match(container.textContent, /Showing 241–247 of 247/);
  assert.equal(button("Next").disabled, true);
  for (const size of [5, 20, 10]) {
    await changeSize(size);
    assert.deepEqual(requests.at(-1), { page: 1, pageSize: size });
    assert.equal(container.querySelectorAll("tbody tr").length, size);
    await click("2");
  }
  total = 13;
  await click("Next");
  assert.deepEqual(requests.slice(-2), [{ page: 3, pageSize: 10 }, { page: 2, pageSize: 10 }]);
  assert.equal(container.querySelectorAll("tbody tr").length, 3);
  assert.match(container.textContent, /Showing 11–13 of 13/);
  assert.equal(button("Next").disabled, true);
  total = 0;
  await click("Previous");
  assert.deepEqual(requests.at(-1), { page: 1, pageSize: 10 });
  assert.match(container.textContent, /No email jobs found/);
  assert.match(container.textContent, /Showing 0 of 0/);
  assert.equal(button("Previous").disabled, true);
  assert.equal(button("Next").disabled, true);
});

test("ignores an obsolete activity response after a page-size change", async () => {
  let resolveFirst;
  globalThis.fetch = (url) => {
    if (url.includes("worker-status")) return Promise.resolve(response(running));
    const size = new URL(url, "http://localhost").searchParams.get("pageSize");
    if (size === "10") return new Promise((resolve) => { resolveFirst = resolve; });
    return Promise.resolve(response(emptyActivity));
  };
  await act(async () => root.render(React.createElement(EmailActivityPage)));
  const select = container.querySelector('[aria-label="Email jobs per page"]');
  await act(async () => {
    select.value = "5";
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  assert.match(container.textContent, /No email jobs found/);
  await act(async () => resolveFirst(response({
    ...emptyActivity,
    summary: { total: 99, sent: 99, pending: 0, failed: 0 },
  })));
  assert.match(container.textContent, /Showing 0 of 0/);
  assert.doesNotMatch(container.textContent, /Showing 1–5 of 99/);
});
