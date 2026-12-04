import type { ProductCategory } from "../../generated/prisma/client.js";

const MAX_DATABASE_INTEGER = 2_147_483_647;

export interface DiscountCouponTerms {
  code: string;
  discountPercentage: number;
  category: ProductCategory | null;
}

export interface OrderCalculationLine {
  category: ProductCategory | null;
  lineTotalMinor: number;
}

export interface CalculatedOrderLine {
  discountMinor: number;
  lineTotalAfterDiscountMinor: number;
}

export interface OrderCalculation {
  subtotalMinor: number;
  discountMinor: number;
  subtotalAfterDiscountMinor: number;
  vatRateBasisPoints: number;
  vatMinor: number;
  totalMinor: number;
  lines: CalculatedOrderLine[];
}

export class OrderCalculationError extends Error {
  constructor() {
    super("Order amount exceeds the supported range.");
    this.name = "OrderCalculationError";
  }
}

function assertDatabaseInteger(value: number): void {
  if (
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_DATABASE_INTEGER
  ) {
    throw new OrderCalculationError();
  }
}

function roundHalfUp(numerator: number, denominator: number): number {
  return Math.floor((numerator + denominator / 2) / denominator);
}

export function calculateOrder(
  lines: OrderCalculationLine[],
  coupon: DiscountCouponTerms | null,
  vatRateBasisPoints: number,
): OrderCalculation {
  const calculatedLines = lines.map((line) => {
    assertDatabaseInteger(line.lineTotalMinor);

    const isEligible =
      coupon !== null &&
      (coupon.category === null || coupon.category === line.category);
    const discountMinor = isEligible
      ? roundHalfUp(line.lineTotalMinor * coupon.discountPercentage, 100)
      : 0;
    const lineTotalAfterDiscountMinor = line.lineTotalMinor - discountMinor;

    assertDatabaseInteger(discountMinor);
    assertDatabaseInteger(lineTotalAfterDiscountMinor);

    return { discountMinor, lineTotalAfterDiscountMinor };
  });

  const subtotalMinor = lines.reduce(
    (subtotal, line) => subtotal + line.lineTotalMinor,
    0,
  );
  const discountMinor = calculatedLines.reduce(
    (discount, line) => discount + line.discountMinor,
    0,
  );
  const subtotalAfterDiscountMinor = subtotalMinor - discountMinor;

  assertDatabaseInteger(subtotalMinor);
  assertDatabaseInteger(discountMinor);
  assertDatabaseInteger(subtotalAfterDiscountMinor);

  const vatMinor = roundHalfUp(
    subtotalAfterDiscountMinor * vatRateBasisPoints,
    10_000,
  );
  const totalMinor = subtotalAfterDiscountMinor + vatMinor;

  assertDatabaseInteger(vatRateBasisPoints);
  assertDatabaseInteger(vatMinor);
  assertDatabaseInteger(totalMinor);

  return {
    subtotalMinor,
    discountMinor,
    subtotalAfterDiscountMinor,
    vatRateBasisPoints,
    vatMinor,
    totalMinor,
    lines: calculatedLines,
  };
}
