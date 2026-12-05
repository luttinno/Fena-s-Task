# API reference

All endpoints are under `/api`. Business success responses use a `data`
envelope; health endpoints return a status object. Errors use `error.code` and
a user-safe `error.message`. Request bodies, parameters, and filters are
validated by the backend. The README contains example payloads and local usage
instructions.

| Method and path | Purpose |
| --- | --- |
| `GET /api/products` | Paginated catalog; `page` defaults to 1 and `pageSize` to 20 (maximum 100). |
| `POST /api/orders` | Create an order using an existing customer's email, product IDs, positive integer quantities, and optional coupon code. Returns `201`. |
| `GET /api/orders` | Paginated orders; supports `page`, `pageSize`, `search`, and `status` filters. |
| `GET /api/orders/:orderId` | Order snapshot, payment deadline, and payment/refund statuses. |
| `POST /api/orders/:orderId/payments/attempt` | Simulate a payment outcome; requires an `Idempotency-Key` header. |
| `POST /api/orders/:orderId/refunds` | Request a simulated full refund; clients cannot provide a refund amount. |
| `GET /api/health` | Process health. |
| `GET /api/ready` | Database readiness. |

## Contract notes

- Product prices, customer currency/country, coupons, VAT, and totals are
  loaded or calculated by the backend. Clients cannot submit trusted prices
  or totals.
- Paginated list responses contain `data.items`, `data.page`, and
  `data.hasMore`. Order statuses accepted by the list filter are
  `pending_payment`, `paid`, `payment_failed`, `expired`, and `refunded`.
- Payment outcomes are `succeeded` or `failed`. A failed attempt is terminal;
  a successful attempt queues confirmation email work without waiting for its
  processing. Replaying a matching idempotency key returns the stored result.
- An unpaid expired order reports `paymentStatus: "expired"` in list and
  detail responses. This is derived from the persisted order status; an
  expired unpaid order has no payment-attempt record.
- Refunds are permitted only for paid orders with a successful payment. Only
  one full refund is allowed per order.

These are unauthenticated assessment endpoints. Email lookup is not identity
verification, and order IDs do not authorize ownership. See
[production considerations](./production-readiness.md).
