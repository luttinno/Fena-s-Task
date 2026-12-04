# Fena Orders Assessment

A TypeScript monorepo for the Fena Orders Assessment. The backend includes the
initial order creation flow; the frontend and later order lifecycle features
remain for subsequent milestones.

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
safe placeholder. Keep the real `.env` local and never replace it with the
example file. Generate and validate the client/schema with:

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
was actually reserved. Failed-payment release is implemented; expiry release
is deferred to the expiration milestone.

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
The simulation does not call a real payment provider.

The endpoint is a demonstration flow, not customer identity verification.
Production use requires authentication, authorization, and order ownership
checks.

Run the backend integration tests against the configured database with:

```powershell
npm run test --workspace @fena/backend
```

The tests create uniquely named temporary database fixtures and remove them
after the run.

## Run in development

Open two terminals in the project root:

```powershell
npm run dev:backend
```

```powershell
npm run dev:frontend
```

The Vite development server prints its local URL when ready. The backend listens
on the port configured by `PORT` in `.env` (default: `3000`).

## Verify

```powershell
npm run typecheck
npm run build
```

See [docs/README.md](./docs/README.md) for the documentation placeholder.
