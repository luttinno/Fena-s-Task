import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";

mock.module("react-loader-spinner", {
  namedExports: { Audio: () => React.createElement("span") },
});
mock.module("react-toastify", {
  namedExports: { toast: { success() {}, error() {} } },
});
const { ProductsPage } =
  await import("../src/features/products/ProductsPage.tsx");

const originalFetch = globalThis.fetch;
const originalFormData = globalThis.FormData;
let dom;
let root;
let container;

const response = (data) =>
  new Response(JSON.stringify({ data }), {
    headers: { "content-type": "application/json" },
  });

function product(index) {
  return {
    id: `product-${index}`,
    name: `Product ${index}`,
    shortDescription: "Fictional product",
    category: "electronics",
    inStock: index === 1 ? 0 : 5,
    allowSellingWhenOutOfStock: false,
    imageUrl: null,
    priceList: { gbpMinor: 100, eurMinor: 120 },
  };
}

function productPage(page, pageSize, total) {
  const start = (page - 1) * pageSize;
  return {
    page,
    pageSize,
    total,
    hasMore: page * pageSize < total,
    items: Array.from(
      { length: Math.min(pageSize, Math.max(0, total - start)) },
      (_, index) => product(start + index),
    ),
  };
}

beforeEach(async () => {
  dom = new JSDOM("<!doctype html><div id='root'></div>", {
    url: "http://localhost",
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.FormData = dom.window.FormData;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  dom.window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  dom.window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  container = document.getElementById("root");
  const { createRoot } = await import("react-dom/client");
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

test("paginates products and preserves selection and order creation across pages", async () => {
  const requests = [];
  let orderPayload;
  let createdId;
  globalThis.fetch = async (url, options) => {
    if (options?.method === "POST") {
      orderPayload = JSON.parse(options.body);
      return response({ id: "created-order" });
    }
    const params = new URL(url, "http://localhost").searchParams;
    const page = Number(params.get("page"));
    const pageSize = Number(params.get("pageSize"));
    requests.push({ page, pageSize });
    return response(productPage(page, pageSize, 247));
  };
  const button = (text) =>
    [...container.querySelectorAll("button")].find(
      (item) => item.textContent.trim() === text,
    );
  const click = async (text) => {
    const element = button(text);
    assert.ok(element, `Missing button ${text}`);
    await act(async () => element.click());
  };
  const changeSize = async (value) => {
    const select = container.querySelector('[aria-label="Products per page"]');
    await act(async () => {
      select.value = String(value);
      select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
  };
  await act(async () =>
    root.render(
      React.createElement(ProductsPage, {
        onBack() {},
        onOrderCreated(id) {
          createdId = id;
        },
      }),
    ),
  );
  await changeSize(10);
  assert.deepEqual(requests.at(-1), { page: 1, pageSize: 10 });
  assert.deepEqual(
    [
      ...container.querySelector('[aria-label="Products per page"]').options,
    ].map((option) => option.value),
    ["5", "10", "20"],
  );
  assert.match(container.textContent, /Showing 1–10 of 247/);
  assert.equal(button("Previous").disabled, true);
  assert.equal(button("Unavailable").disabled, true);
  await click("+ Add");
  await click("2");
  assert.deepEqual(requests.at(-1), { page: 2, pageSize: 10 });
  await click("+ Add");
  assert.match(
    container.querySelector(".builder-form").textContent,
    /Product 0/,
  );
  assert.match(
    container.querySelector(".builder-form").textContent,
    /Product 10/,
  );
  await click("Previous");
  await click("Next");
  assert.deepEqual(requests.at(-1), { page: 2, pageSize: 10 });
  await act(async () => {
    const input = container.querySelector(
      '.pagination-jump input[name="page"]',
    );
    input.value = "10";
    input.form.dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  assert.deepEqual(requests.at(-1), { page: 10, pageSize: 10 });
  assert.equal(
    container.querySelector('[aria-current="page"]').textContent,
    "10",
  );
  assert.match(
    container.querySelector('[aria-label="Pagination"]').textContent,
    /…/,
  );
  await click("25");
  assert.equal(container.querySelectorAll(".product-row").length, 7);
  assert.match(container.textContent, /Showing 241–247 of 247/);
  assert.equal(button("Next").disabled, true);
  for (const size of [5, 20, 10]) {
    await changeSize(size);
    assert.deepEqual(requests.at(-1), { page: 1, pageSize: size });
    assert.equal(container.querySelectorAll(".product-row").length, size);
    await click("2");
  }
  const email = container.querySelector('input[type="email"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      dom.window.HTMLInputElement.prototype,
      "value",
    ).set.call(email, "DEMO@example.test");
    email.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await act(async () =>
    container
      .querySelector(".builder-form")
      .dispatchEvent(
        new dom.window.Event("submit", { bubbles: true, cancelable: true }),
      ),
  );
  assert.equal(orderPayload, undefined);
  assert.match(container.querySelector("dialog").textContent, /Create this order\?/);
  await click("Cancel");
  assert.equal(orderPayload, undefined);
  await act(async () =>
    container.querySelector(".builder-form").dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true }),
    ),
  );
  await click("Confirm");
  assert.deepEqual(orderPayload, {
    customerEmail: "demo@example.test",
    items: [
      { productId: "product-0", quantity: 1 },
      { productId: "product-10", quantity: 1 },
    ],
  });
  assert.equal(createdId, "created-order");
});

test("order confirmation submits the reviewed snapshot once and allows retry", async () => {
  let requests = 0;
  let payload;
  let resolveOrder;
  let createdId;
  globalThis.fetch = async (_url, options) => {
    if (options?.method === "POST") {
      requests += 1;
      payload = JSON.parse(options.body);
      if (requests === 1) {
        return new Response(JSON.stringify({ error: { message: "Order failed." } }), {
          status: 400,
          headers: { "content-type": "application/json" },
        });
      }
      return new Promise((resolve) => { resolveOrder = resolve; });
    }
    return response(productPage(1, 5, 5));
  };
  await act(async () => root.render(React.createElement(ProductsPage, {
    onBack() {},
    onOrderCreated(id) { createdId = id; },
  })));
  await act(async () => [...container.querySelectorAll("button")]
    .find((button) => button.textContent.trim() === "+ Add").click());
  const setInput = async (input, value) => act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await setInput(container.querySelector('input[type="email"]'), "demo@example.test");
  await setInput(container.querySelector('input[type="number"]'), "3");
  const form = container.querySelector(".builder-form");
  await act(async () => form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
  assert.equal(requests, 0);
  const dialog = container.querySelector("dialog");
  assert.match(dialog.textContent, /Product 0 × 3/);
  assert.match(dialog.textContent, /demo@example.test/);
  await setInput(container.querySelector('input[type="number"]'), "4");
  const confirm = [...dialog.querySelectorAll("button")]
    .find((button) => button.textContent.trim() === "Confirm");
  await act(async () => confirm.click());
  assert.equal(requests, 1);
  assert.match(dialog.textContent, /Order failed/);
  assert.deepEqual(payload, {
    customerEmail: "demo@example.test",
    items: [{ productId: "product-0", quantity: 3 }],
  });
  await act(async () => { confirm.click(); confirm.click(); });
  assert.equal(requests, 2);
  assert.equal(dialog.getAttribute("aria-busy"), "true");
  await act(async () => resolveOrder(response({ id: "created-order" })));
  assert.equal(createdId, "created-order");
  assert.equal(container.querySelector("dialog"), null);
});

test("handles empty catalogue, errors and retry", async () => {
  globalThis.fetch = async () => {
    throw new Error("offline");
  };
  await act(async () =>
    root.render(
      React.createElement(ProductsPage, { onBack() {}, onOrderCreated() {} }),
    ),
  );
  assert.match(container.textContent, /Cannot reach the API/);
  globalThis.fetch = async () => response(productPage(1, 10, 0));
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "Try again")
      .click(),
  );
  assert.match(container.textContent, /No products available/);
  assert.match(container.textContent, /Showing 0 of 0/);
  assert.ok(
    [...container.querySelectorAll(".pagination button")].every(
      (button) => button.disabled,
    ),
  );
});

test("shows backend-provided images and falls back when absent or broken", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  const fixtures = [
    ["product-a", "Product A", "/api/products/product-a/image"],
    ["product-b", "Product B", null],
  ];
  const items = fixtures.map(([id, name, imageUrl], index) => ({
    ...product(index),
    id,
    name,
    imageUrl,
  }));
  globalThis.fetch = async () =>
    response({
      page: 1,
      pageSize: 10,
      total: items.length,
      hasMore: false,
      items,
    });
  await act(async () =>
    root.render(
      React.createElement(ProductsPage, { onBack() {}, onOrderCreated() {} }),
    ),
  );
  const rows = [...container.querySelectorAll(".product-row")];
  for (const [index, [, , expected]] of fixtures.entries()) {
    const image = rows[index].querySelector(".product-icon img");
    assert.equal(image?.getAttribute("src") ?? null, expected);
    if (expected) {
      assert.equal(image.getAttribute("loading"), "lazy");
      assert.equal(image.getAttribute("alt"), "");
    } else {
      assert.ok(rows[index].querySelector(".product-icon span").textContent);
    }
  }
  const image = rows[0].querySelector(".product-icon img");
  await act(async () => image.dispatchEvent(new dom.window.Event("error")));
  assert.equal(image.hidden, true);
  assert.ok(rows[0].querySelector(".product-icon span").textContent);
  assert.equal(warn.mock.calls.length, 1);
});

test("displays all fourteen API-provided product images across pages", async () => {
  const requests = [];
  globalThis.fetch = async (url) => {
    const params = new URL(url, "http://localhost").searchParams;
    const page = Number(params.get("page"));
    const pageSize = Number(params.get("pageSize"));
    requests.push({ page, pageSize });
    const result = productPage(page, pageSize, 14);
    result.items = result.items.map((item) => ({
      ...item,
      imageUrl: `/api/products/${item.id}/image`,
    }));
    return response(result);
  };
  await act(async () =>
    root.render(
      React.createElement(ProductsPage, { onBack() {}, onOrderCreated() {} }),
    ),
  );
  assert.deepEqual(requests.at(-1), { page: 1, pageSize: 5 });
  const pageSize = container.querySelector('[aria-label="Products per page"]');
  await act(async () => {
    pageSize.value = "10";
    pageSize.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  const imageUrls = () =>
    [...container.querySelectorAll(".product-icon img")].map((image) =>
      image.getAttribute("src"),
    );
  assert.deepEqual(
    imageUrls(),
    Array.from(
      { length: 10 },
      (_, index) => `/api/products/product-${index}/image`,
    ),
  );
  await act(async () =>
    [...container.querySelectorAll(".pagination button")]
      .find((button) => button.textContent.trim() === "2")
      .click(),
  );
  assert.deepEqual(requests.at(-1), { page: 2, pageSize: 10 });
  assert.deepEqual(
    imageUrls(),
    Array.from(
      { length: 4 },
      (_, index) => `/api/products/product-${index + 10}/image`,
    ),
  );
});

test("ignores stale requests and returns to a valid page when the catalogue shrinks", async () => {
  let total = 247;
  let resolveFirst;
  globalThis.fetch = (url) => {
    const params = new URL(url, "http://localhost").searchParams;
    const page = Number(params.get("page"));
    const size = Number(params.get("pageSize"));
    if (page === 1 && size === 5 && !resolveFirst) {
      return new Promise((resolve) => {
        resolveFirst = resolve;
      });
    }
    return Promise.resolve(response(productPage(page, size, total)));
  };
  await act(async () =>
    root.render(
      React.createElement(ProductsPage, { onBack() {}, onOrderCreated() {} }),
    ),
  );
  assert.ok(container.querySelector('[aria-label="Loading products"]'));
  const select = container.querySelector('[aria-label="Products per page"]');
  await act(async () => {
    select.value = "10";
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  await act(async () => resolveFirst(response(productPage(1, 5, 1))));
  assert.match(container.textContent, /Showing 1–10 of 247/);
  await act(async () => {
    select.value = "5";
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  assert.match(container.textContent, /Showing 1–5 of 247/);
  await act(async () => {
    const input = container.querySelector(
      '.pagination-jump input[name="page"]',
    );
    input.value = "10";
    input.form.dispatchEvent(
      new dom.window.Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  total = 7;
  await act(async () =>
    [...container.querySelectorAll(".pagination button")]
      .find((button) => button.textContent.trim() === "Next")
      .click(),
  );
  assert.match(container.textContent, /Showing 6–7 of 7/);
  assert.equal(container.querySelectorAll(".product-row").length, 2);
  assert.equal(
    container.querySelector('[aria-current="page"]').textContent,
    "2",
  );
});

test("debounces product search, resets pagination, preserves selection and clears filters", async () => {
  const requests = [];
  let resolveStale;
  globalThis.fetch = (url) => {
    const params = new URL(url, "http://localhost").searchParams;
    const page = Number(params.get("page"));
    const pageSize = Number(params.get("pageSize"));
    const search = params.get("search");
    requests.push({ page, pageSize, search });
    if (page === 2 && !search) {
      return new Promise((resolve) => {
        resolveStale = resolve;
      });
    }
    return Promise.resolve(
      response(productPage(page, pageSize, search ? 6 : 25)),
    );
  };
  await act(async () =>
    root.render(
      React.createElement(ProductsPage, { onBack() {}, onOrderCreated() {} }),
    ),
  );
  const initialPageSize = container.querySelector('[aria-label="Products per page"]');
  await act(async () => {
    initialPageSize.value = "10";
    initialPageSize.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  requests.splice(0, 1);
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent.trim() === "+ Add")
      .click(),
  );
  await act(async () =>
    [...container.querySelectorAll(".pagination button")]
      .find((button) => button.textContent.trim() === "2")
      .click(),
  );
  const search = container.querySelector('input[type="search"]');
  assert.equal(search.maxLength, 128);
  const change = async (value) => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        dom.window.HTMLInputElement.prototype,
        "value",
      ).set.call(search, value);
      search.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
  };
  const wait = async (ms) =>
    act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
  await change("chair");
  await act(async () => resolveStale(response(productPage(2, 10, 25))));
  assert.equal(requests.length, 2);
  assert.doesNotMatch(container.textContent, /Showing 11/);
  await wait(100);
  await change("chair desk");
  await wait(200);
  assert.equal(requests.length, 2);
  await wait(150);
  assert.deepEqual(requests.at(-1), {
    page: 1,
    pageSize: 10,
    search: "chair desk",
  });
  assert.match(container.textContent, /Showing 1–6 of 6/);
  assert.match(
    container.querySelector(".builder-form").textContent,
    /Product 0/,
  );
  const select = container.querySelector('[aria-label="Products per page"]');
  await act(async () => {
    select.value = "5";
    select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  assert.deepEqual(requests.at(-1), {
    page: 1,
    pageSize: 5,
    search: "chair desk",
  });
  assert.match(container.textContent, /Showing 1–5 of 6/);
  await act(async () =>
    [...container.querySelectorAll(".pagination button")]
      .find((button) => button.textContent.trim() === "2")
      .click(),
  );
  assert.deepEqual(requests.at(-1), {
    page: 2,
    pageSize: 5,
    search: "chair desk",
  });
  await change("");
  await wait(350);
  assert.deepEqual(requests.at(-1), { page: 1, pageSize: 5, search: null });
  assert.match(container.textContent, /Showing 1–5 of 25/);
  assert.match(
    container.querySelector(".builder-form").textContent,
    /Product 0/,
  );
});
