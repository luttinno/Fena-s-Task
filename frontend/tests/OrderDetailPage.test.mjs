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
const { OrderDetailPage } =
  await import("../src/features/orders/OrderDetailPage.tsx");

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
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const originalFetch = globalThis.fetch;
let dom;
let root;
let container;

beforeEach(() => {
  notifications.length = 0;
  dom = new JSDOM("<!doctype html><div id='root'></div>", {
    url: "http://localhost",
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  dom.window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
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

test("shows each order item image and falls back when missing or broken", async () => {
  const items = [
    {
      productId: "archived",
      productName: "Archived product",
      imageUrl: "/api/products/archived/image",
    },
    {
      productId: "active",
      productName: "Active product",
      imageUrl: "/api/products/active/image",
    },
    { productId: "missing", productName: "No image", imageUrl: null },
  ].map((item) => ({
    ...item,
    unitPriceMinor: 100,
    quantity: 1,
    lineTotalMinor: 100,
  }));
  globalThis.fetch = async () => json({ data: { ...pendingOrder, items } });
  await act(async () =>
    root.render(
      React.createElement(OrderDetailPage, { id: "order-1", onBack() {} }),
    ),
  );

  const rows = [...container.querySelectorAll(".detail-item")];
  assert.equal(rows.length, 3);
  assert.equal(
    rows[0].querySelector("img").getAttribute("src"),
    "/api/products/archived/image",
  );
  assert.equal(
    rows[1].querySelector("img").getAttribute("src"),
    "/api/products/active/image",
  );
  assert.equal(rows[2].querySelector("img"), null);
  assert.equal(rows[2].querySelector(".product-icon").textContent, "▧");

  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (message) => warnings.push(message);
  try {
    const broken = rows[0].querySelector("img");
    await act(async () => broken.dispatchEvent(new dom.window.Event("error")));
    assert.equal(broken.hidden, true);
    assert.equal(rows[0].querySelector(".product-icon span").textContent, "▧");
    assert.equal(rows[1].querySelector("img").hidden, false);
    assert.equal(warnings.length, 1);
  } finally {
    console.warn = originalWarn;
  }
});

async function exercisePayment({
  returnedStatus,
  error,
  button = "Simulate successful payment",
}) {
  let reads = 0;
  let order = pendingOrder;
  globalThis.fetch = async (url, options) => {
    if (options?.method === "POST") {
      if (error === "network") throw new Error("offline");
      if (error === "api")
        return json({ error: { message: "Order cannot be paid." } }, 409);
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
  await act(async () =>
    root.render(
      React.createElement(OrderDetailPage, { id: "order-1", onBack() {} }),
    ),
  );
  await act(async () => {
    const target = [...container.querySelectorAll("button")].find(
      (item) => item.textContent === button,
    );
    assert.ok(target, `Missing button: ${button}`);
    target.click();
  });
  assert.ok(reads >= 2, "order is refreshed after the attempt");
}

test("confirmed successful payment shows success and refreshed paid state", async () => {
  await exercisePayment({ returnedStatus: "succeeded" });
  assert.deepEqual(notifications, [
    { kind: "success", message: "Payment succeeded (simulation)." },
  ]);
  assert.match(container.textContent, /succeeded/);
  assert.match(container.textContent, /Request full refund/);
});

test("confirmed failed payment shows error and refreshed failed state", async () => {
  await exercisePayment({
    returnedStatus: "failed",
    button: "Simulate failed payment",
  });
  assert.deepEqual(notifications, [
    {
      kind: "error",
      message: "Payment failed (simulation). This order cannot be retried.",
    },
  ]);
  assert.match(
    container.textContent,
    /Payment is not available for this order/,
  );
  assert.match(
    container.querySelector('[role="alert"]').textContent,
    /Payment failed/,
  );
});

test("toast follows the returned status rather than the requested simulation", async () => {
  await exercisePayment({ returnedStatus: "failed" });
  assert.equal(notifications[0].kind, "error");
  assert.match(
    container.textContent,
    /Payment is not available for this order/,
  );
});

for (const [error, message] of [
  ["api", "Order cannot be paid."],
  ["network", "Cannot reach the API. Check that the backend is running."],
]) {
  test(`${error} payment error shows an error toast and refreshes the order`, async () => {
    await exercisePayment({ error });
    assert.deepEqual(notifications, [{ kind: "error", message }]);
    assert.match(
      container.querySelector('[role="alert"]').textContent,
      new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    );
  });
}

test("refunded replay never shows a success toast", async () => {
  await exercisePayment({ returnedStatus: "refunded" });
  assert.deepEqual(notifications, [
    { kind: "error", message: "This payment has already been refunded." },
  ]);
});

test("refund requires confirmation and supports retry without duplicate submissions", async () => {
  let order = { ...pendingOrder, status: "paid", paymentStatus: "succeeded" };
  let posts = 0;
  let finishRefund;
  globalThis.fetch = async (_url, options) => {
    if (options?.method === "POST") {
      posts += 1;
      if (posts === 1)
        return json({ error: { message: "Refund failed." } }, 409);
      return new Promise((resolve) => {
        finishRefund = () => {
          order = {
            ...order,
            status: "refunded",
            paymentStatus: "refunded",
            refundStatus: "succeeded",
          };
          resolve(json({ data: {} }));
        };
      });
    }
    return json({ data: order });
  };
  const click = async (label) => {
    const button = [...container.querySelectorAll("button")].find(
      (item) => item.textContent.trim() === label,
    );
    assert.ok(button, `Missing button ${label}`);
    await act(async () => button.click());
  };
  await act(async () =>
    root.render(
      React.createElement(OrderDetailPage, { id: "order-1", onBack() {} }),
    ),
  );
  await click("Request full refund");
  assert.equal(posts, 0);
  assert.match(container.querySelector("dialog").textContent, /Confirm refund/);
  await click("Cancel");
  assert.equal(posts, 0);
  await click("Request full refund");
  await click("Confirm refund");
  assert.equal(posts, 1);
  assert.match(container.querySelector("dialog").textContent, /Refund failed/);
  assert.deepEqual(notifications, []);
  const confirm = [...container.querySelectorAll("dialog button")].find(
    (item) => item.textContent.trim() === "Confirm refund",
  );
  await act(async () => {
    confirm.click();
    confirm.click();
  });
  assert.equal(posts, 2);
  const dialog = container.querySelector("dialog");
  assert.equal(dialog.getAttribute("aria-busy"), "true");
  await act(async () =>
    dialog.dispatchEvent(new dom.window.Event("cancel", { cancelable: true })),
  );
  assert.ok(container.querySelector("dialog"));
  await act(async () => finishRefund());
  assert.equal(container.querySelector("dialog"), null);
  assert.match(container.textContent, /already been refunded/);
  assert.deepEqual(notifications, [
    {
      kind: "success",
      message: "Full refund completed successfully (simulation).",
    },
  ]);
});

test("a refund confirmation cannot carry over to a different order", async () => {
  let posts = 0;
  let resolveNextOrder;
  globalThis.fetch = async (url, options) => {
    if (options?.method === "POST") {
      posts += 1;
      return json({ data: {} });
    }
    if (url.includes("order-2")) {
      return new Promise((resolve) => {
        resolveNextOrder = resolve;
      });
    }
    return json({
      data: { ...pendingOrder, status: "paid", paymentStatus: "succeeded" },
    });
  };
  await act(async () =>
    root.render(
      React.createElement(OrderDetailPage, { id: "order-1", onBack() {} }),
    ),
  );
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "Request full refund")
      .click(),
  );
  assert.ok(container.querySelector("dialog"));
  await act(async () =>
    root.render(
      React.createElement(OrderDetailPage, { id: "order-2", onBack() {} }),
    ),
  );
  assert.equal(container.querySelector("dialog"), null);
  assert.equal(posts, 0);
  await act(async () =>
    resolveNextOrder(
      json({
        data: {
          ...pendingOrder,
          id: "order-2",
          status: "paid",
          paymentStatus: "succeeded",
        },
      }),
    ),
  );
  assert.equal(container.querySelector("dialog"), null);
});
