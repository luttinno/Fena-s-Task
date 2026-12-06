import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { createRoot } from "react-dom/client";

const notifications = [];
mock.module("react-loader-spinner", {
  namedExports: { Audio: () => React.createElement("span") },
});
mock.module("react-toastify", {
  namedExports: {
    toast: {
      success: (message) => notifications.push({ kind: "success", message }),
      error: (message) => notifications.push({ kind: "error", message }),
    },
  },
});
const { OrderDetailPage } = await import("../src/features/orders/OrderDetailPage.tsx");

const pendingOrder = {
  id: "order-1",
  status: "pending_payment",
  customer: { name: "Test", email: "test@example.test" },
  deliveryCountry: "GB",
  currency: "GBP",
  subtotalMinor: 1000,
  discountMinor: 0,
  subtotalAfterDiscountMinor: 1000,
  vatRateBasisPoints: 2000,
  vatMinor: 200,
  totalMinor: 1200,
  coupon: null,
  items: [],
  createdAt: "2026-01-01T00:00:00Z",
  paymentExpiresAt: "2026-01-01T00:10:00Z",
  paymentStatus: null,
  refundStatus: null,
};
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json" },
});
const originalFetch = globalThis.fetch;
let dom;
let root;
let container;

beforeEach(() => {
  notifications.length = 0;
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

async function exercisePayment({ returnedStatus, error, button = "Simulate successful payment" }) {
  let reads = 0;
  let order = pendingOrder;
  globalThis.fetch = async (url, options) => {
    if (options?.method === "POST") {
      if (error === "network") throw new Error("offline");
      if (error === "api") return json({ error: { message: "Order cannot be paid." } }, 409);
      if (returnedStatus === "succeeded") {
        order = { ...order, status: "paid", paymentStatus: "succeeded" };
      } else if (returnedStatus === "failed") {
        order = { ...order, status: "payment_failed", paymentStatus: "failed" };
      }
      return json({ data: { payment: { status: returnedStatus } } }, 201);
    }
    reads += 1;
    return json({ data: order });
  };
  await act(async () => root.render(React.createElement(OrderDetailPage, { id: "order-1", onBack() {} })));
  await act(async () => {
    const target = [...container.querySelectorAll("button")].find((item) => item.textContent === button);
    assert.ok(target, `Missing button: ${button}`);
    target.click();
  });
  assert.ok(reads >= 2, "order is refreshed after the attempt");
}

test("confirmed successful payment shows success and refreshed paid state", async () => {
  await exercisePayment({ returnedStatus: "succeeded" });
  assert.deepEqual(notifications, [{ kind: "success", message: "Payment succeeded (simulation)." }]);
  assert.match(container.textContent, /succeeded/);
  assert.match(container.textContent, /Request full refund/);
});

test("confirmed failed payment shows error and refreshed failed state", async () => {
  await exercisePayment({ returnedStatus: "failed", button: "Simulate failed payment" });
  assert.deepEqual(notifications, [{ kind: "error", message: "Payment failed (simulation). This order cannot be retried." }]);
  assert.match(container.textContent, /Payment is not available for this order/);
  assert.match(container.querySelector('[role="alert"]').textContent, /Payment failed/);
});

test("toast follows the returned status rather than the requested simulation", async () => {
  await exercisePayment({ returnedStatus: "failed" });
  assert.equal(notifications[0].kind, "error");
  assert.match(container.textContent, /Payment is not available for this order/);
});

for (const [error, message] of [
  ["api", "Order cannot be paid."],
  ["network", "Cannot reach the API. Check that the backend is running."],
]) {
  test(`${error} payment error shows an error toast and refreshes the order`, async () => {
    await exercisePayment({ error });
    assert.deepEqual(notifications, [{ kind: "error", message }]);
    assert.match(container.querySelector('[role="alert"]').textContent, new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  });
}

test("refunded replay never shows a success toast", async () => {
  await exercisePayment({ returnedStatus: "refunded" });
  assert.deepEqual(notifications, [{ kind: "error", message: "This payment has already been refunded." }]);
});
