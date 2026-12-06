# Fena Orders Assessment

A TypeScript monorepo for the Fena Orders Assessment. It includes a React
dashboard, an Express API, PostgreSQL persistence through Prisma, and a
separately runnable background worker. Payments, refunds, and email delivery
are simulations; no external payment or email provider is connected.

Source repository: [luttinno/Fena-s-Task](https://github.com/luttinno/Fena-s-Task).

See [docs/README.md](./docs/README.md) for the architecture, API reference,
assessment checklist, assumptions, AI-assisted development note, and
production-readiness guidance.

## Prerequisites

- Node.js 22.12 or newer
- npm 10 or newer

## Setup

From the project root:

```powershell
if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
}
npm install
```

## Database

Set `DATABASE_URL` in the root `.env` to your Neon PostgreSQL connection string.
The Prisma configuration loads this root file; `.env.example` contains only a
safe placeholder. Use `sslmode=verify-full` for Neon, as described in
[deployment preparation](./docs/production-readiness.md#migrations). Keep the
real `.env` local and never replace it with the example file. Generate and
validate the client/schema with:

```powershell
npm run db:generate --workspace @fena/backend
npm run db:validate --workspace @fena/backend
```

Apply the initial schema and create the fictional development fixtures with:

```powershell
npm run db:migrate:deploy --workspace @fena/backend
npm run db:seed --workspace @fena/backend
```

The seed uses deterministic `example.test` customer records and development
products. It is safe to rerun: existing fixture records and their stock are not
overwritten. Use `db:migrate:dev` to create future development migrations;
`db:status` checks the migration state.

## Order creation API

`POST /api/orders` accepts an existing customer's email and one or more
product IDs with positive integer quantities:

```json
{
  "customerEmail": "gb.sample@example.test",
  "items": [{ "productId": "dev-sample-chair", "quantity": 1 }],
  "couponCode": "DEV-GB-10"
}
```

`couponCode` is optional. The backend derives the country, currency, and
current product price from the database, validates coupon eligibility, and
returns the product subtotal, discount, post-discount subtotal, VAT, and total
as integer minor units. It stores customer, product, coupon, and tax snapshots,
and reserves available stock atomically. Products that allow out-of-stock
sales may be ordered beyond inventory; each order item records how much stock
was actually reserved. Failed payments and expired orders release reserved
stock transactionally and only once.

Coupon and VAT rules, verified rates, and rounding assumptions are documented
in [docs/assumptions.md](./docs/assumptions.md).

Authentication remains outside this task's scope.

## Simulated payment API

`POST /api/orders/:orderId/payments/attempt` accepts an explicit simulation
outcome (`succeeded` or `failed`) and requires an `Idempotency-Key` header.
Payment amount and currency always come from the persisted order total; the
client cannot supply them. A payment record is created once per order.
Repeating the same order, outcome, and idempotency key returns the original
result; conflicting retries are rejected.

A successful attempt marks the payment `succeeded` and order `paid` without
changing order totals or reserved stock. A failed attempt marks the payment
`failed` and order `payment_failed`, restoring only the quantity reserved on
each line in the same transaction. Since this task requires failed attempts to
release stock, failed orders are terminal; retry requires creating a new order.
Successful payment also inserts one durable confirmation-email outbox record
within that transaction. The simulation does not call a real payment provider.

## Simulated full refunds

`POST /api/orders/:orderId/refunds` requests a simulated full refund. It accepts
no amount; the refund amount and currency come from the persisted successful
payment. A successful refund marks the order and payment `refunded`, records a
single refund, and preserves the original order and payment amounts. Repeated
or concurrent refund requests are rejected, and refunded stock is not restored.
The simulation does not call a real payment provider.

## Background worker

Run the API and worker in separate terminals:

```powershell
npm run dev:backend
```

```powershell
npm run dev:worker --workspace @fena/backend
```

The worker polls Neon for due pending orders and email outbox jobs. Orders
persist a payment deadline ten minutes after creation; the worker marks overdue
orders `expired` and restores their reserved stock transactionally. A late
payment request also triggers expiration if the worker has not run yet.
Confirmation emails are simulated and recorded in the database; transient
delivery failures retry up to five times with increasing delays. A worker
lease allows abandoned processing jobs to be reclaimed after a restart.

The endpoint is a demonstration flow, not customer identity verification.
Production use requires authentication, authorization, and order ownership
checks.

## Orders dashboard and read API

The dashboard lists and searches orders, browses products, creates an order
for an existing customer, and displays the server-calculated summary before a
simulated payment. Order details refresh while payment is pending. A paid
order can be fully refunded after confirmation. A failed payment is terminal.
Creating an order reserves stock and starts its ten-minute payment window.

The dashboard uses `GET /api/products` and `GET /api/orders` with `page` and
`pageSize` (maximum 100). Both return `data.items`, `data.page`, and
`data.hasMore`. Orders also accept `search` (order ID, customer name or email)
and `status` (`pending_payment`, `paid`, `payment_failed`, `expired`, or
`refunded`). `GET /api/orders/:orderId` returns the order snapshot, payment
deadline, and current payment/refund statuses. These read endpoints, like the
write endpoints, are unauthenticated demonstration APIs and expose order data;
do not deploy them publicly without access control.

Run the backend integration tests against the configured database with:

```powershell
npm run test --workspace @fena/backend
```

The tests write uniquely named temporary fixtures and remove only those
fixtures after the run. Use a disposable or dedicated test database, never a
production database. If the test process is interrupted, check for leftover
fixtures before running the suite again.

## Run in development

Open terminals in the project root:

```powershell
npm run dev:backend
```

```powershell
npm run dev:frontend
```

The Vite development server prints its local URL when ready. The backend listens
on the port configured by `PORT` in `.env` (default: `3000`).
Vite reads `VITE_API_URL` from the root `.env` and proxies `/api` requests to
that backend URL in development and preview; no browser CORS configuration is
needed for that local workflow. For Render and Vercel preparation, including the
configurable `/api` rewrite, see
[deployment preparation](./docs/production-readiness.md). Run the worker in a
separate terminal as shown above to process expiration and confirmation emails.

## Verify

```powershell
npm run typecheck
npm run build
npm run db:validate --workspace @fena/backend
npm run db:status --workspace @fena/backend
node --test frontend/vercel.test.mjs
```

The migration-status command connects to the configured database and reports
its migration state. It does not apply migrations.
