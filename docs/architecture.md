# Architecture

This guide explains the parts of the application and how an order moves
between them. For setup instructions, see the [main README](../README.md).

## Current local architecture

```mermaid
flowchart LR
  Browser[React + Vite frontend] -->|/api requests| Proxy[Vite development proxy]
  Proxy --> API[Express + TypeScript API]
  API --> Domain[Orders, payments, refunds, catalog modules]
  Domain --> Prisma[Prisma Client + PostgreSQL adapter]
  API --> Images[Backend product image files]
  Prisma --> DB[(PostgreSQL: local or Neon)]
  Worker[Separate TypeScript worker] --> Expiry[Order expiration processor]
  Worker --> Outbox[Email outbox processor]
  Worker -->|heartbeat| DB
  Expiry --> DB
  Outbox --> DB
  Outbox --> Email[Simulated email adapter]
  Domain --> Payment[Simulated payment and refund operations]
```

The API is one application organized into modules. Routes handle incoming
requests, services apply business rules, and repositories read and write
data. The worker is a separate process using the same database and backend
modules. The browser talks to the API, not directly to PostgreSQL.

## Proposed production architecture

Deployment is not required by the assessment. This diagram describes a
reasonable next step, not infrastructure that has already been provisioned:

```mermaid
flowchart LR
  Browser[Customer browser] --> Web[Vercel: React static frontend]
  Web -->|HTTPS /api reverse proxy| API[Render: API replicas]
  API --> DB[(Neon PostgreSQL)]
  API -. real payment integration required .-> Pay[Payment provider]
  Worker[Render: worker replicas] -->|poll and claim durable jobs| DB
  Worker -. real email integration required .-> Email[Email provider]
  API --> Obs[Platform logs, metrics, and alerts]
  Worker --> Obs
  Secrets[Platform secret stores] --> API
  Secrets --> Worker
```

| Component | Responsibility | Assessment status |
| --- | --- | --- |
| React frontend and `/api` routing | Customer order flows; route API traffic over HTTPS | Frontend and static Vercel rewrite are implemented |
| API service replicas | Validate requests and enforce transactional business rules | API is implemented; replica deployment and operation require platform configuration |
| Neon PostgreSQL | Persist catalog, orders, financial snapshots, payments, refunds, and jobs | PostgreSQL persistence and migrations are implemented |
| Worker replicas | Expire due orders and claim/retry outbox messages independently of requests | Local worker is implemented; production operation is not deployed |
| Payment and email providers | Process real payment and email delivery | Simulated locally; real integrations are not required for this assessment |
| Secrets and observability | Protect credentials; monitor API, worker, database, and failed jobs | Platform configuration is not implemented |

The outbox is a database table of email jobs. A worker temporarily claims a
job using a lease, which helps prevent another worker from claiming it while
the lease is valid. Because jobs are stored in the database, they can be
retried after a restart.
A managed queue could replace or supplement polling if production workload
justifies it.
The production payment adapter would also need provider idempotency and
verified webhook handling before real payment outcomes could be trusted.

## Technical decisions

- **Node.js, TypeScript, Express, and React:** match the requested stack and
  keep the API and UI in one strongly typed JavaScript/TypeScript ecosystem.
- **PostgreSQL with Prisma:** relational transactions and constraints protect
  inventory and financial state; migrations make the schema reproducible.
  Neon provides the assessment database without requiring local database
  installation.
- **Modular monolith plus a separate worker:** keeps business logic cohesive
  while allowing expiration and email work to run independently of HTTP
  requests, without introducing unnecessary services or queue infrastructure.
- **Database-backed outbox and persisted deadlines:** make email retries and
  expiry recoverable after process restarts. A lease/conditional claim allows
  competing workers to coordinate through PostgreSQL.
- **Integer minor-unit money and immutable order snapshots:** avoid
  floating-point financial arithmetic and preserve historical order values
  when catalog data changes.
- **Simulated payment, refund, and email adapters:** satisfy the assessment
  without external credentials or third-party integrations. Real providers
  remain production work.

## Data flows

### Browse and create an order

1. The frontend loads product pages from `GET /api/products`.
   Product image URLs point to the same-origin API; the API looks up a
   filename in PostgreSQL and serves the matching backend asset. Missing
   images fall back to a category icon. Only active products are listed or
   accepted in new orders; archived products remain available to historical
   order snapshots.
2. The customer submits an existing customer's email, product IDs, quantities,
   and optionally a coupon code.
3. The backend normalizes and looks up the customer, reloads product and coupon
   data, verifies currency/price/stock, and calculates totals in integer minor
   units (for example, 100 pence is GBP 1.00). The client cannot set trusted
   prices or totals.
4. A serializable database transaction reserves eligible stock and creates the
   order with immutable customer, product, coupon, tax, and money snapshots.
   These snapshots preserve the order values even if catalog data changes.
   The order also receives a saved ten-minute payment deadline.
5. The frontend displays server-calculated order values and retrieves the
   order snapshot through the read API.

### Payment and confirmation

1. The client requests a simulated `succeeded` or `failed` result with an
   idempotency key, which lets a repeated request return the same result
   without creating another payment.
2. A database transaction checks the pending order state, records the payment,
   and performs the matching order/stock transition. A successful payment
   inserts a unique confirmation-email outbox row in the same transaction.
3. The API returns without waiting for email processing.
4. The worker claims due outbox rows using a persisted lease, calls the
   simulated email adapter, and records the preview. Failed deliveries retry
   with bounded exponential backoff; exhausted jobs remain visible as failed.
5. Email Activity reads these existing outbox records and aggregate counts.
   The page polls the API approximately every eight seconds; it does not
   trigger delivery or retries.

### Worker visibility

Each running worker updates a shared database heartbeat every five seconds,
independently of job processing. The API uses the database clock and reports
running if the last heartbeat is within 30 seconds, inactive if it is missing
or stale, and unknown if the check fails. Multiple workers update the same
heartbeat; one stopping does not erase another's signal. Once the last worker
stops, the display can remain running for up to 30 seconds. This is a liveness
signal only, not proof that job processing is healthy; monitor worker logs and
failed jobs separately.

### Expiration and refund

- The worker queries persisted unpaid-order deadlines and expires due orders
  independently of browser activity. The expiration transaction competes
  safely with payment completion and releases recorded stock reservations at
  most once. A late payment request also checks the deadline. Since an expired
  order has no payment-attempt record, read APIs expose `paymentStatus:
  "expired"` from the persisted terminal order status.
- Refund requests are synchronous simulations. A serializable transaction
  requires a paid order and succeeded payment, updates both statuses, and
  creates one full-refund record using the original payment amount/currency.
  Unique database constraints prevent a second refund. Original order totals
  and payment history remain unchanged; refunded inventory is not restored.

## Reliability and limitations

PostgreSQL is the source of truth for orders, payment state, refund records,
expiration deadlines, inventory reservations, and outbox jobs. The worker can
resume due work after a restart because its schedule and leases are persisted.
The local email and payment/refund adapters are simulations, not external
providers.

Authentication and ownership checks are intentionally out of scope. See
[production readiness](./production-readiness.md) before exposing the API to
public traffic.
