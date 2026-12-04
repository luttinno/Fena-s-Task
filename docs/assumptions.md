# Coupon and VAT assumptions

## VAT rates

The assessment applies the standard VAT rate to all products, regardless of
category. The backend stores the applied rate in basis points, where 10,000
basis points equal 100%.

| Delivery country | Standard rate | Effective from | Source |
| --- | ---: | --- | --- |
| GB | 20% (2,000 basis points) | 2011-01-04 | [GOV.UK VAT rates](https://www.gov.uk/vat-rates) |
| IE | 23% (2,300 basis points) | 2026-01-01 | [Irish Revenue current VAT rates](https://www.revenue.ie/en/vat/vat-rates/search-vat-rates/current-vat-rates.aspx) |

Rates were checked on 2026-12-04. Re-verify official sources before release;
the application intentionally does not implement reduced rates.

## Coupons and rounding

- A code must match one of the customer's coupon records. Matching is exact
  after trimming the request value.
- Expired, malformed, unknown, and inapplicable coupons are rejected.
- Coupon percentages must be whole numbers from 1 through 100.
- A `null` coupon category is unrestricted and includes uncategorized products.
  A restricted coupon discounts only lines in its category; it is rejected if
  the order has no eligible lines.
- Discounts apply before VAT. Each eligible line's discount is rounded
  half-up to the nearest minor currency unit, then line discounts are summed.
- VAT is calculated once on the post-discount order subtotal and rounded
  half-up to the nearest minor unit. All arithmetic uses integer minor units.
- The order stores the coupon code, percentage, category, subtotal before
  discount, total discount, subtotal after discount, VAT rate, VAT amount, and
  final total. Each item stores its allocated discount and net line amount.
- Coupons are reusable: the assessment does not define a usage limit, and the
  customer coupon data has no redemption state. No single-use behavior is
  inferred.

## Inventory

Available stock is reserved when the order is created. Each line stores the
quantity actually reserved, including when a product permits sales beyond
available stock. Releasing reservations when payment fails or an order expires
is deferred to the payment/expiration milestone.
