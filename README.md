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
- Your own PostgreSQL database, such as a dedicated Neon database

## Setup

From the project root in PowerShell, create a local environment file if one
does not already exist and install dependencies:

```powershell
if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
}
npm install
```

On macOS or Linux, use `if [ ! -e .env ]; then cp .env.example .env; fi`
instead of the PowerShell copy command, then run `npm install`.

## Database

Open the root `.env` in a text editor and replace the example `DATABASE_URL`
with your own database connection string. For Neon, copy the connection string
from your database's **Connect** dialog and use `sslmode=verify-full` in its
query parameters. Keep any other required connection parameters. See
[TLS configuration](./docs/production-readiness.md#migrations) for details.
The example URL is only a placeholder; keep your `.env` private and never commit
it. The API, worker, and Prisma commands use this same root file.

Generate and validate the client/schema with:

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

The seed creates 14 active demo products with new IDs on an empty database.
Existing records are not updated or archived on reseeding. For an existing
demo database, review [the manual catalogue refresh](./docs/catalogue-refresh.md)
before archiving the five old products and inserting the new catalogue.

## Run locally

After database setup, open **three separate terminals**, each in the project
root, and leave all three running:

1. Backend API:
   ```powershell
   npm run dev:backend
   ```
2. Background worker:
   ```powershell
   npm run dev:worker --workspace @fena/backend
   ```
3. Frontend:
   ```powershell
   npm run dev:frontend
   ```

Open the local URL printed by Vite in your browser. The API uses `PORT` from
`.env` (default `3000`); the frontend development proxy uses `VITE_API_URL`
(default `http://localhost:3000`). If you change the API port, update the
proxy URL to match. The worker prints `Background worker started` after it
connects to the database. Press Ctrl+C in each terminal to stop its process.

**Keep the worker running** for automatic expiration and confirmation email
processing. It expires unpaid orders after their ten-minute deadline, releases
their reserved stock, and processes queued confirmation emails. Emails are
simulated, not sent externally; failures retry with increasing delays, up to
five attempts in total. The worker catches up on due work after a restart. A
late payment request also checks expiration if the worker has not run yet.
See [architecture](./docs/architecture.md) for details.

### Email Activity

Open **Email Activity** in the navigation to see real confirmation-email jobs,
their counts, status, attempts, timestamps, and any safe error code. Select
**View** for details. The page refreshes about every eight seconds. Email
delivery is simulated: no actual emails are sent.

To check processing locally, create an order and simulate a successful payment.
With the worker running, its email job should appear and change to `sent`.
The worker status shows **Running** when a recent database heartbeat exists,
**Not currently running** when none is recent, and **Unknown** if the status
cannot be checked. Stopping the last worker can take up to 30 seconds to show
as inactive. A heartbeat indicates process liveness, not successful job
processing. A hosted demo may show an inactive worker if its separate worker
service is not running; existing jobs remain visible.

Email Activity exposes recipient addresses through an unauthenticated API.
Use fictional data and protect both the frontend and direct API URL as described
in [deployment guidance](./docs/production-readiness.md#temporary-demo-safety).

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

## Orders dashboard and read API

The dashboard lists and searches orders, browses products, creates an order
for an existing customer, and displays the server-calculated summary before a
simulated payment. The list shows the order status and customer email; payment
status remains visible in order details, which refresh while payment is pending.
A paid order can be fully refunded after confirmation. A failed payment is terminal.
Before creating an order, confirm the selected products, quantities and customer.
Creation reserves stock and starts its ten-minute payment window; the
server-calculated totals are available for review after creation.

The dashboard uses `GET /api/products` and `GET /api/orders` with `page` and
`pageSize` (maximum 100). Both return `data.items`, `data.page`, and
`data.hasMore`. Orders also accept `search` (order ID, customer name or email)
and `status` (`pending_payment`, `paid`, `payment_failed`, `expired`, or
`refunded`). `GET /api/orders/:orderId` returns the order snapshot, payment
deadline, and current payment/refund statuses. These read endpoints, like the
write endpoints, are unauthenticated demonstration APIs and expose order data;
do not deploy them publicly without access control.

The Products, Orders and Email Activity lists use server-side pagination,
default to 10 items per page, and offer 5, 10, or 20 per page. Use the
numbered controls or **Go to page** to navigate directly. See
[the API reference](./docs/api.md) for limits and response details.
Product image files live in `backend/assets/products`; the backend serves
them through same-origin `/api/products/:productId/image` URLs. A missing
image uses the existing category icon.

Run the backend integration tests against the configured database with:

```powershell
npm run test --workspace @fena/backend
```

Use a disposable test database, never a production or active development
database. Tests create and remove temporary fixtures and exercise the shared
worker heartbeat; stop any workers and start with no heartbeat in that database.
If the test process is interrupted, check for leftover fixtures before running
the suite again.

The catalogue seed integration test also needs a separate, empty, migrated
local database named `catalogue_fixture_test`. Set
`CATALOGUE_TEST_DATABASE_URL` to that database to enable it; otherwise it is
skipped. It runs the seed twice and removes only its own fixtures. Never point
it at a shared or real database.

Run the frontend Email Activity and payment feedback tests with:

```powershell
npm run test --workspace @fena/frontend
```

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
