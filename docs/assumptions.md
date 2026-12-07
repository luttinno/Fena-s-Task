# Business rules and assumptions

This guide records the decisions used by the demo. The backend applies these
rules; the frontend displays the results. For an overview of the order flow,
see [Architecture](./architecture.md).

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
- A minor unit is one penny or one cent. Rounding half-up means a half minor
  unit rounds up to the next whole unit.
- The order stores the coupon code, percentage, category, subtotal before
  discount, total discount, subtotal after discount, VAT rate, VAT amount, and
  final total. Each item stores its allocated discount and net line amount.
- Coupons are reusable: the assessment does not define a usage limit, and the
  customer coupon data has no redemption state. No single-use behavior is
  inferred.

## Inventory

Available stock is reserved when the order is created. Each line stores the
quantity actually reserved, including when a product permits sales beyond
available stock. Failed payments and expired orders release the recorded
reservation transactionally and exactly once.

## Simulated payment

Each order accepts one terminal payment result, identified by a required
idempotency key (a client-generated identifier for the request). A repeated
request with the same order, outcome, and key returns the stored result;
reusing the key for different input or attempting a second payment under another
key is rejected. Payment amount and currency are copied from the persisted
order total and currency.

Success changes the order to `paid` and leaves reserved stock and order totals
unchanged. Failure changes it to `payment_failed` and restores each
`reservedQuantity` in the same transaction that stores the failed payment.
Because this task requires releasing inventory on failure, a failed order
cannot be retried; the customer must create a new order. No real payment
provider is involved; successful payments queue confirmation through the
simulated email outbox described below.

## Expiration and confirmation email

- Every order persists `paymentExpiresAt` as its creation time plus ten
  minutes. Expiration workers query the database, so schedules survive API and
  worker restarts. A payment request that arrives after the deadline first
  attempts the same atomic expiration and stock release, then rejects payment.
- Only `pending_payment` orders can expire. A paid order cannot be expired;
  failed payment orders already release their reservation and are terminal.
- An unpaid order has no payment-attempt row until a payment is attempted.
  Once the persisted order status becomes `expired`, order read APIs report
  `paymentStatus: "expired"` from that terminal status rather than creating a
  synthetic payment record.
- A successful payment creates an email job in the database in the same
  transaction. The separate worker simulates delivery and saves a safe
  preview and outcome; it sends no real email.
- Email attempts use a two-minute claim lease (a temporary worker claim) and
  retry up to five attempts. Delays grow exponentially from one minute, capped
  at one hour. Failures store a generic error code rather than adapter error
  contents. Exhausted jobs remain in a visible `failed` state.

## Full refunds

- Refunds are synchronous simulations; no real payment provider is called.
- Only an order in `paid` state with a `succeeded` payment is eligible.
- The refund amount and currency are copied from the persisted payment. The
  API accepts no client-supplied amount.
- Each order and payment can have at most one refund, enforced by unique
  database constraints. Concurrent/repeated requests after completion receive
  a conflict response.
- A successful refund changes the order and payment statuses to `refunded`
  and records a `succeeded` refund. Original order totals, payment amount,
  currency, and stock reservations are unchanged.
