import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

mock.module("react-loader-spinner", {
  namedExports: { Audio: () => React.createElement("span") },
});
const { OrdersPage } = await import("../src/features/orders/OrdersPage.tsx");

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
