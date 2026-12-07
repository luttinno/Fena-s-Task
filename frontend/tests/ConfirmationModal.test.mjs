import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";

mock.module("react-loader-spinner", {
  namedExports: { Audio: () => React.createElement("span") },
});
const { ConfirmationModal } = await import("../src/components/ui/ConfirmationModal.tsx");

let dom;
let root;
let container;

beforeEach(async () => {
  dom = new JSDOM("<!doctype html><button id='trigger'>Open</button><div id='root'></div>", {
    url: "http://localhost",
  });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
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
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.IS_REACT_ACT_ENVIRONMENT;
});

test("dialog names, focuses, cancels and restores focus", async () => {
  let cancelled = 0;
  let confirmed = 0;
  const props = {
    isOpen: true,
    title: "Confirm action",
    message: "Please review this action.",
    confirmLabel: "Confirm",
    cancelLabel: "Cancel",
    onConfirm: () => { confirmed += 1; },
    onCancel: () => { cancelled += 1; },
  };
  const trigger = document.getElementById("trigger");
  trigger.focus();
  await act(async () => root.render(React.createElement(ConfirmationModal, props)));
  const dialog = container.querySelector("dialog");
  assert.equal(document.getElementById(dialog.getAttribute("aria-labelledby")).textContent, props.title);
  assert.equal(document.getElementById(dialog.getAttribute("aria-describedby")).textContent, props.message);
  assert.equal(document.activeElement.textContent, "Cancel");
  await act(async () => dialog.querySelector("button").click());
  assert.equal(cancelled, 1);
  assert.equal(confirmed, 0);
  await act(async () => root.render(React.createElement(ConfirmationModal, { ...props, isOpen: false })));
  assert.equal(document.activeElement, trigger);
});

test("Escape and backdrop cancel only when not loading; confirmation is disabled during loading", async () => {
  let cancelled = 0;
  let confirmed = 0;
  const props = {
    isOpen: true,
    title: "Confirm action",
    message: "Please review this action.",
    confirmLabel: "Confirm",
    cancelLabel: "Cancel",
    onConfirm: () => { confirmed += 1; },
    onCancel: () => { cancelled += 1; },
  };
  await act(async () => root.render(React.createElement(ConfirmationModal, props)));
  const dialog = container.querySelector("dialog");
  dialog.getBoundingClientRect = () => ({ left: 100, right: 300, top: 100, bottom: 300 });
  const cancel = () => dialog.dispatchEvent(new dom.window.Event("cancel", { bubbles: false, cancelable: true }));
  const escape = () => dialog.dispatchEvent(new dom.window.KeyboardEvent("keydown", {
    bubbles: true, cancelable: true, key: "Escape",
  }));
  const backdrop = () => dialog.dispatchEvent(new dom.window.MouseEvent("click", {
    bubbles: true, clientX: 20, clientY: 20,
  }));
  await act(async () => {
    dialog.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, clientX: 150, clientY: 150 }));
    escape();
    backdrop();
    dialog.querySelectorAll("button")[1].click();
  });
  assert.equal(cancelled, 2);
  assert.equal(confirmed, 1);
  await act(async () => root.render(React.createElement(ConfirmationModal, { ...props, loading: true })));
  assert.equal(dialog.getAttribute("aria-busy"), "true");
  assert.equal(document.activeElement, dialog);
  await act(async () => {
    cancel();
    escape();
    backdrop();
    dialog.querySelectorAll("button")[0].click();
    dialog.querySelectorAll("button")[1].click();
  });
  assert.equal(cancelled, 2);
  assert.equal(confirmed, 1);
});
