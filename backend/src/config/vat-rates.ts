import type { DeliveryCountry } from "../generated/prisma/client.js";

export interface VatRate {
  basisPoints: number;
  effectiveFrom: string;
  source: string;
}

export const VAT_RATES: Record<DeliveryCountry, VatRate> = {
  GB: {
    basisPoints: 2_000,
    effectiveFrom: "2011-01-04",
    source: "https://www.gov.uk/vat-rates",
  },
  IE: {
    basisPoints: 2_300,
    effectiveFrom: "2026-01-01",
    source:
      "https://www.revenue.ie/en/vat/vat-rates/search-vat-rates/current-vat-rates.aspx",
  },
};
