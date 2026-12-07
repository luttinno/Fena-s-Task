# API reference

All endpoints start with `/api`. Successful business responses contain a
`data` property; health endpoints return a status object. Errors contain
`error.code` and a user-safe `error.message`. The backend validates request
bodies, parameters and filters.

See the [main README](../README.md) for setup and sample customers. The API
has no authentication; use fictional data and do not expose it publicly
without protection.

| Method and path                              | Purpose                                                                                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/products`                          | Paginated active products; supports `page`, `pageSize`, and `search`.                                                                |
| `GET /api/products/:productId/image`         | Serve the product's image, or return 404 if unavailable.                                                                               |
| `POST /api/orders`                           | Create an order using an existing customer's email, product IDs, positive integer quantities, and optional coupon code. Returns `201`. |
| `GET /api/orders`                            | Paginated orders; supports `page`, `pageSize`, `search`, and `status` filters.                                                         |
| `GET /api/orders/:orderId`                   | Order snapshot, payment deadline, and payment/refund statuses.                                                                         |
| `POST /api/orders/:orderId/payments/attempt` | Simulate a payment outcome; requires an `Idempotency-Key` header.                                                                      |
| `POST /api/orders/:orderId/refunds`          | Request a simulated full refund; clients cannot provide a refund amount.                                                               |
| `GET /api/email-activity`                    | Read email jobs and summary counts; supports `page`, `pageSize`, `search`, and `status`.                                               |
| `GET /api/worker-status`                     | Read the worker heartbeat status.                                                                                                      |
| `GET /api/health`                            | Process health.                                                                                                                        |
| `GET /api/ready`                             | Database readiness.                                                                                                                    |

## Example requests

These examples assume the API is running at `http://localhost:3000` and the
development seed is installed. Replace the product ID or order ID when using
different data. Do not send real customer data to this unauthenticated demo.

Browse products or search by name or description:

```text
GET /api/products?page=1&pageSize=10&search=chair
```

Create an order with `POST /api/orders` and a JSON body:

```json
{
  "customerEmail": "gb.sample@example.test",
  "items": [{ "productId": "demo-catalogue-chair", "quantity": 1 }],
  "couponCode": "DEV-FURNITURE-15"
}
```

The coupon is optional. The API calculates prices, discounts and VAT; do not
send totals in the request.

To simulate a payment, send `POST /api/orders/:orderId/payments/attempt` with a
unique `Idempotency-Key` header and a JSON body:

```json
{ "outcome": "succeeded" }
```

Use `"failed"` to simulate failure. Reuse the same key only when retrying the
same request. To request a full refund, send
`POST /api/orders/:orderId/refunds` without an amount.

Filter email activity by recipient and status:

```text
GET /api/email-activity?page=1&pageSize=10&search=example.test&status=sent
```

## Contract notes

- Product prices, customer currency/country, coupons, VAT, and totals are
  loaded or calculated by the backend. Clients cannot submit trusted prices
  or totals.
- Paginated list responses contain `data.items`, `data.page`, and
  `data.hasMore`. Order statuses accepted by the list filter are
  `pending_payment`, `paid`, `payment_failed`, `expired`, and `refunded`.
- Product lists also return `data.pageSize` and `data.total`. Products are
  ordered by name and ID, and rows and total come from the same database
  snapshot. Pages default to 1 and are limited to 10,000; page sizes default
  to 20 and are limited to 100.
  The optional `search` parameter (maximum 128 characters after trimming)
  matches product names or short descriptions case-insensitively; an empty
  search lists all active products. Total and pagination use the same filter.
- Only active products appear in product lists or can be used in new orders.
  An inactive product ID is rejected as `PRODUCT_NOT_FOUND`; historical
  order details continue to use their saved product snapshots.
- Each product has an `imageUrl`: a same-origin `/api/products/:productId/image`
  path, or `null` when no valid filename is configured. The image endpoint
  serves JPEG, PNG, or WebP files from the backend's product assets with a
  one-hour public cache, detecting the content type from file contents.
  Missing files and invalid references return 404.
- Order detail items also include `imageUrl`, resolved from the current product
  record, including archived products, or `null` when the product or a valid
  filename is missing. Product images are not order snapshots and may change
  independently of order details.
- Order lists also return `data.pageSize` and `data.total`, the total matching
  the same search and status filters. Order pages are limited to 10,000 and
  page sizes to 100. Rows and count are read from the same database snapshot.
- Order list items include `customerName` and `customerEmail` from the saved
  order snapshot, as well as `status` and `paymentStatus`.
- Payment outcomes are `succeeded` or `failed`. A failed attempt is terminal;
  a successful attempt queues confirmation email work without waiting for its
  processing. Replaying a matching idempotency key returns the stored result.
- An unpaid expired order reports `paymentStatus: "expired"` in list and
  detail responses. This is derived from the persisted order status; an
  expired unpaid order has no payment-attempt record.
- Refunds are permitted only for paid orders with a successful payment. Only
  one full refund is allowed per order.
- Email activity returns `data.items`, `data.page`, `data.hasMore`, and
  `data.summary` with `total`, `sent`, `pending`, and `failed` counts.
  Pages default to 1 and are limited to 10,000; page sizes default to 20
  and are limited to 100.
  Jobs and summary counts come from the same database snapshot, ordered by
  creation time and ID descending.
  Optional `search` (trimmed, maximum 128 characters) matches recipient email
  case-insensitively; optional `status` accepts `pending`, `processing`,
  `sent`, or `failed`. Both filters apply to the jobs and all summary counts.
  Subjects are generated during delivery and are not stored or searchable.
  `pending` includes pending and processing jobs. Each item contains `id`,
  `orderId`, `recipientEmail`, `status`, `attempts`, `createdAt`,
  `processedAt`, and a sanitized `lastError`. There is no last-attempt timestamp.
- Worker status returns `data.status` (`running`, `inactive`, or `unknown`)
  and `data.lastSeenAt` (timestamp or null). A heartbeat within 30 seconds is
  running; a missing or stale heartbeat is inactive; a failed check is unknown.

These are unauthenticated assessment endpoints, including order lists and
email activity with their email addresses. Email lookup is not identity
verification, and order IDs do not authorize ownership. See
[production considerations](./production-readiness.md).
