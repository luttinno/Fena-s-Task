import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateOrder, OrderCalculationError } from "./order-calculator.js";

test("rounds discounts half-up per eligible line and leaves other categories unchanged", () => {
  const result = calculateOrder(
    [
      { category: "furniture", lineTotalMinor: 1 },
      { category: "furniture", lineTotalMinor: 1 },
      { category: "electronics", lineTotalMinor: 1 },
    ],
    { code: "HALF", discountPercentage: 50, category: "furniture" },
    2_000,
  );

  assert.equal(result.subtotalMinor, 3);
  assert.equal(result.discountMinor, 2);
  assert.equal(result.subtotalAfterDiscountMinor, 1);
  assert.equal(result.vatMinor, 0);
  assert.equal(result.totalMinor, 1);
  assert.deepEqual(result.lines, [
    { discountMinor: 1, lineTotalAfterDiscountMinor: 0 },
    { discountMinor: 1, lineTotalAfterDiscountMinor: 0 },
    { discountMinor: 0, lineTotalAfterDiscountMinor: 1 },
  ]);
});

test("applies an unrestricted coupon to uncategorized products and rounds VAT once", () => {
  const result = calculateOrder(
    [
      { category: "furniture", lineTotalMinor: 1_250 },
      { category: "electronics", lineTotalMinor: 799 },
      { category: null, lineTotalMinor: 500 },
    ],
    { code: "ALL", discountPercentage: 10, category: null },
    2_000,
  );

  assert.deepEqual(
    {
      subtotalMinor: result.subtotalMinor,
      discountMinor: result.discountMinor,
      subtotalAfterDiscountMinor: result.subtotalAfterDiscountMinor,
      vatMinor: result.vatMinor,
      totalMinor: result.totalMinor,
    },
    {
      subtotalMinor: 2_549,
      discountMinor: 255,
      subtotalAfterDiscountMinor: 2_294,
      vatMinor: 459,
      totalMinor: 2_753,
    },
  );
});

test("allows a full discount without producing a negative amount", () => {
  const result = calculateOrder(
    [{ category: "furniture", lineTotalMinor: 100 }],
    { code: "FULL", discountPercentage: 100, category: null },
    2_300,
  );

  assert.equal(result.discountMinor, 100);
  assert.equal(result.subtotalAfterDiscountMinor, 0);
  assert.equal(result.vatMinor, 0);
  assert.equal(result.totalMinor, 0);
});

test("rejects totals that exceed the database integer range after VAT", () => {
  assert.throws(
    () =>
      calculateOrder(
        [{ category: null, lineTotalMinor: 2_147_483_647 }],
        null,
        2_000,
      ),
    OrderCalculationError,
  );
});
