import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

mock.module("react-loader-spinner", {
  namedExports: { Audio: () => React.createElement("span") },
});
const { OrdersPage } = await import("../src/features/orders/OrdersPage.tsx");

test("server pagination supports sizes, direct jumps and page boundaries", async () => {
  const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost" });
  const originalFetch = globalThis.fetch;
  const originalFormData = globalThis.FormData;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.FormData = dom.window.FormData;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.getElementById("root");
  const root = createRoot(container);
  const requests = [];
  globalThis.fetch = async (url) => {
    const params = new URL(url, "http://localhost").searchParams;
    const page = Number(params.get("page"));
    const pageSize = Number(params.get("pageSize"));
    requests.push({ page, pageSize });
    const items = Array.from({ length: Math.min(pageSize, Math.max(0, 247 - (page - 1) * pageSize)) }, (_, index) => ({
      id: `order-${(page - 1) * pageSize + index}`,
      customerName: "Example",
      customerEmail: "customer@example.test",
      status: "paid",
      paymentStatus: "succeeded",
      currency: "GBP",
      totalMinor: 100,
      createdAt: "2026-01-01T00:00:00Z",
    }));
    return new Response(JSON.stringify({
      data: { items, page, pageSize, total: 247, hasMore: page * pageSize < 247 },
    }), { headers: { "content-type": "application/json" } });
  };
  const button = (text) => [...container.querySelectorAll("button")].find((item) => item.textContent.trim() === text);
  const click = async (text) => {
    const element = button(text);
    assert.ok(element, `Missing button ${text}`);
    await act(async () => element.click());
  };
  const changeSize = async (value) => {
    const select = container.querySelector('[aria-label="Orders per page"]');
    await act(async () => {
      select.value = String(value);
      select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
  };

  try {
    await act(async () => root.render(React.createElement(OrdersPage, { onCreateOrder() {}, onOpenOrder() {} })));
    assert.ok(container.querySelector('select[aria-label="Orders per page"]'));
    assert.doesNotMatch(container.querySelector(".filters").textContent, /Orders per page/);
    assert.deepEqual(requests.at(-1), { page: 1, pageSize: 5 });
    await changeSize(10);
    assert.deepEqual(requests.at(-1), { page: 1, pageSize: 10 });
    assert.equal(container.querySelectorAll("tbody tr").length, 10);
    assert.match(container.textContent, /Showing 1–10 of 247/);
    assert.equal(button("Previous").disabled, true);
    assert.equal(button("Next").disabled, false);
    assert.match(container.querySelector('[aria-label="Pagination"]').textContent, /…/);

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
    assert.deepEqual(requests.at(-1), { page: 25, pageSize: 10 });
    assert.equal(container.querySelectorAll("tbody tr").length, 7);
    assert.match(container.textContent, /Showing 241–247 of 247/);
    assert.equal(button("Next").disabled, true);

    for (const size of [5, 20, 10]) {
      await changeSize(size);
      assert.deepEqual(requests.at(-1), { page: 1, pageSize: size });
      assert.equal(container.querySelectorAll("tbody tr").length, size);
      await click("2");
    }
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    globalThis.fetch = originalFetch;
    globalThis.FormData = originalFormData;
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});

test("an empty order list has no numbered pages and disabled navigation", async () => {
  const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost" });
  const originalFetch = globalThis.fetch;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.getElementById("root");
  const root = createRoot(container);
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: { items: [], page: 1, pageSize: 10, total: 0, hasMore: false },
  }), { headers: { "content-type": "application/json" } });
  try {
    await act(async () => root.render(React.createElement(OrdersPage, { onCreateOrder() {}, onOpenOrder() {} })));
    assert.match(container.textContent, /No orders found/);
    assert.match(container.textContent, /No pages/);
    assert.ok([...container.querySelectorAll(".pagination button")].every((item) => item.disabled));
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
test("order rows use the returned order status, with a fallback for unknown status", async () => {
  const dom = new JSDOM("<!doctype html><div id='root'></div>", { url: "http://localhost" });
  const originalFetch = globalThis.fetch;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.getElementById("root");
  const root = createRoot(container);
  const statuses = ["paid", "payment_failed", "pending_payment", "expired", "refunded", "unexpected"];
  globalThis.fetch = async () => new Response(JSON.stringify({
    data: {
      items: statuses.map((status, index) => ({
        id: `order-${index}`,
        customerName: "Example customer",
        customerEmail: "customer@example.test",
        status,
        paymentStatus: null,
        currency: "GBP",
        totalMinor: 100,
        createdAt: "2026-01-01T00:00:00Z",
      })),
      page: 1,
      pageSize: 10,
      total: 6,
      hasMore: false,
    },
  }), { headers: { "content-type": "application/json" } });

  try {
    await act(async () => root.render(React.createElement(OrdersPage, { onCreateOrder() {}, onOpenOrder() {} })));
    const rows = [...container.querySelectorAll("tbody tr")];
    assert.deepEqual(rows.map((row) => row.dataset.status), statuses);
    assert.ok(rows.every((row) => row.cells.length === 6));
    assert.match(rows[0].textContent, /customer@example\.test/);
    assert.doesNotMatch(rows[0].textContent, /Example customer/);
    assert.equal([...container.querySelectorAll("th")].some((header) => header.textContent === "PAYMENT"), false);
    assert.match(container.querySelector("thead").textContent, /CUSTOMER EMAIL/);
    assert.match(rows[5].textContent, /Unknown status/);
  } finally {
    await act(async () => root.unmount());
    dom.window.close();
    globalThis.fetch = originalFetch;
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
