# Fena Orders

Fena Orders is a demo shop's order dashboard. You can browse products, create
and review orders, simulate payments and full refunds, and see order and email
activity. It uses React and TypeScript for the frontend, Node.js and Express
for the API, and PostgreSQL with Prisma for data. A separate background worker
expires unpaid orders and processes queued confirmation emails.

Payments, refunds and emails are **simulated**: no money is moved and no
emails are sent. There is no login or customer access control. Use fictional
data and do not expose this demo publicly without protection.

## 1. Requirements

Install [Git](https://git-scm.com/downloads),
[Node.js](https://nodejs.org/) 22.12 or newer (npm is included), and have a
dedicated PostgreSQL database available. npm 10 or newer is recommended. You
can install [PostgreSQL](https://www.postgresql.org/download/) locally or create
a database on [Neon](https://neon.com/).

Check your tools in a terminal:

```sh
git --version
node --version
npm --version
```

The commands below are run from the project root unless stated otherwise.

## 2. Clone the project

```sh
git clone https://github.com/luttinno/Fena-s-Task.git
cd Fena-s-Task
```

## 3. Configure the environment

Copy the example file to a new file named `.env` in the project root.
Do not replace an existing `.env`.

Windows PowerShell:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

macOS or Linux:

```sh
if [ ! -e .env ]; then cp .env.example .env; fi
```

Open `.env` in a text editor. It has these settings:

```text
PORT=3000
VITE_API_URL=http://localhost:3000
DATABASE_URL="postgresql://USER:PASSWORD@ep-example-123456.us-east-1.aws.neon.tech/neondb?sslmode=verify-full"
```

- `PORT`: port for the API, normally `3000`.
- `VITE_API_URL`: where the local frontend development proxy finds the API.
  If you change `PORT`, change this URL to match.
- `DATABASE_URL`: replace the placeholder with your own PostgreSQL connection
  string. For Neon, copy it from the database's **Connect** dialog and use
  `sslmode=verify-full`; see [TLS guidance](./docs/production-readiness.md#migrations).
  For local PostgreSQL, use your own details, for example
  `postgresql://USER:PASSWORD@localhost:5432/fena_orders_dev`. URL-encode
  special characters in the user name or password.

Use a **dedicated development database**, not a production database. The
connection string contains credentials: keep it private, and never commit
`.env` to GitHub. `.env.example` is only a template.

## 4. Install and prepare the database

Run this once from the project root. npm installs dependencies for both
workspaces, the frontend and backend:

```sh
npm install
```

Create or obtain an empty PostgreSQL database. For example, in pgAdmin,
connect to your local server, right-click **Databases**, select **Create >
Database**, name it `fena_orders_dev` and save. In Neon, create a database
and copy its connection string from **Connect**. Put the appropriate
connection string in `.env`, then run:

```sh
npm run db:generate --workspace @fena/backend
npm run db:migrate:deploy --workspace @fena/backend
npm run db:seed --workspace @fena/backend
```

Generating creates the Prisma client used by the backend. Migrations create
the database tables and are required on a fresh database. Seeding adds the
fictional customers, coupons and products listed below. The seed can be run
again: it creates missing fixture IDs but does not overwrite existing
customers, products, prices or stock, and does not delete orders.

Existing databases may contain customized fixtures or older products, so they
may differ from the tables below. Do not run a reset on a database with data
you want to keep. There is no project reset script; for a fresh start, create
a separate empty disposable database and run the three commands above against
it. For the older five-product demo database, review the
[catalogue refresh guide](./docs/catalogue-refresh.md) before making changes.

## 5. Start the application

Open three separate terminals in the project root:

**Terminal 1 — API**: receives requests from the frontend.

```sh
npm run dev:backend
```

**Terminal 2 — worker**: expires unpaid orders and processes email jobs.
Keep this terminal running for background processing; the worker catches up
on overdue jobs after a restart.

```sh
npm run dev:worker --workspace @fena/backend
```

**Terminal 3 — frontend**:

```sh
npm run dev:frontend
```

Open the address printed by Vite, normally
[http://localhost:5173](http://localhost:5173). If that port is in use, Vite
prints another address. Press **Ctrl+C** in each terminal to stop it.

## 6. Sample customers and coupons

Enter one of these fictional emails when creating an order. Leave the coupon
field empty to place an order without a coupon.

| Customer | Email | Delivery | Currency | Available coupons |
| --- | --- | --- | --- | --- |
| Development Sample Customer GB | `gb.sample@example.test` | GB | GBP | `DEV-GB-10`: 10%, all categories, active; `DEV-FURNITURE-15`: 15%, furniture only, active; `DEV-EXPIRED-5`: 5%, all categories, expired |
| Development Sample Customer IE | `ie.sample@example.test` | IE | EUR | `DEV-IE-10`: 10%, all categories, active |

Use a furniture product such as Ergonomic Gaming Chair with
`DEV-FURNITURE-15`. An expired coupon is rejected. Coupons belong to the
listed customer; the backend checks them when creating the order.

## 7. Example products

These are the initial values on a freshly seeded database. Stock changes as
orders are placed; rerunning the seed does not reset it. Prices shown below
exclude VAT. They are stored as integer minor units (for example, 500 means
GBP 5.00); the server calculates VAT in the order summary.

| Product | Category | GBP | EUR | Initial stock | Sell out of stock? |
| --- | --- | ---: | ---: | ---: | --- |
| Ergonomic Gaming Chair | furniture | £129.99 | €149.99 | 5 | No |
| Over-Ear Headphones | electronics | £79.99 | €89.99 | 0 | No |
| USB Desktop Microphone | electronics | £25.00 | €30.00 | 0 | Yes |
| Four-Port USB Hub | electronics | £5.00 | €6.00 | 2 | No |
| Wired Gaming Mouse | electronics | £13.99 | €15.99 | 3 | No |
| Desktop Webcam | electronics | £29.99 | €34.99 | 12 | No |
| RGB Mid-Tower PC Case | electronics | £79.99 | €89.99 | 6 | No |
| Triple-Fan Liquid CPU Cooler | electronics | £99.99 | €114.99 | 5 | No |
| High-Performance Desktop Processor | electronics | £349.99 | €399.99 | 4 | No |
| RGB Gaming Keyboard | electronics | £49.99 | €57.99 | 10 | No |
| Curved Desktop Monitor | electronics | £199.99 | €229.99 | 7 | No |
| Desktop Motherboard | electronics | £119.99 | €139.99 | 5 | No |
| RGB Desktop Memory Kit | electronics | £69.99 | €79.99 | 9 | No |
| Triple-Fan Graphics Card | electronics | £499.99 | €579.99 | 3 | No |

Try the chair for an in-stock order. Headphones start out unavailable, while
the microphone can be ordered despite zero stock. Use the GB and IE customer
emails to see GBP and EUR prices respectively.

## 8. Try the application

1. Open **Products**, search by name or description, and add products with
   quantities. Enter a sample customer email and optionally a matching coupon.
2. Select **Create and review order** and confirm. Creation reserves stock and
   starts the ten-minute payment window. The following order details page shows
   the server-calculated subtotal, discount, VAT and total before payment.
3. Use **Orders** to search by order ID, customer name or email, filter by
   status, and open an order. Lists offer 5, 10 or 20 items per page.
4. On an unpaid order, simulate a successful or failed payment. A failure is
   final and releases reserved stock; create a new order to try again.
5. To see expiration, create another order and leave it unpaid for ten
   minutes with the worker running. Expiration does not require the browser
   to remain open.
6. Successful payment queues a simulated confirmation email. **Email Activity**
   displays jobs, their status, attempts and worker heartbeat. It refreshes
   about every eight seconds. A heartbeat means the worker is alive, not that
   every job succeeded.
7. The normal simulated email sender succeeds. Retry behavior is exercised by
   the automated backend tests using a failing sender; there is no UI switch
   for forcing an email failure. Retries are persisted and limited to five
   attempts; exhausted jobs remain visible as failed.
8. For a paid order, select **Request full refund** and confirm. Refunds are
   full only and simulated; refunded stock is not automatically restored.

## 9. Automated checks

Run these from the project root:

```sh
npm run typecheck
npm run test --workspace @fena/frontend
npm run build
node --test frontend/vercel.test.mjs
```

Backend tests need **two separate, empty, local test databases**, not your
development or production database. Stop workers connected to them. Name the
second database exactly `catalogue_fixture_test`: the seed integration test
checks this name and requires localhost. Apply migrations to both databases,
then run the suite. Replace `USER` and `PASSWORD` with your own local
PostgreSQL credentials; keep those values private.

For example, in **PowerShell**:

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/fena_orders_test"
npm run db:migrate:deploy --workspace @fena/backend
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/catalogue_fixture_test"
npm run db:migrate:deploy --workspace @fena/backend
$env:CATALOGUE_TEST_DATABASE_URL = $env:DATABASE_URL
$env:DATABASE_URL = "postgresql://USER:PASSWORD@localhost:5432/fena_orders_test"
npm run test --workspace @fena/backend
Remove-Item Env:DATABASE_URL, Env:CATALOGUE_TEST_DATABASE_URL
```

On **macOS or Linux**, use:

```sh
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/fena_orders_test"
npm run db:migrate:deploy --workspace @fena/backend
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/catalogue_fixture_test"
npm run db:migrate:deploy --workspace @fena/backend
export CATALOGUE_TEST_DATABASE_URL="$DATABASE_URL"
export DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/fena_orders_test"
npm run test --workspace @fena/backend
unset DATABASE_URL CATALOGUE_TEST_DATABASE_URL
```

Environment variables set in the test terminal override values in `.env`.
The catalogue test is skipped if its URL is not set. Tests create and remove
test fixtures; if interrupted, inspect the test databases for leftovers. Do
not run them against shared data.

For a schema check without applying a migration, run
`npm run db:validate --workspace @fena/backend`. The optional
`npm run db:status --workspace @fena/backend` connects to the configured
database to report migration status.

## 10. Troubleshooting

- **Cannot connect to database:** check that PostgreSQL is running, the
  database exists, and `DATABASE_URL` in the root `.env` is correct. For Neon,
  check the connection string and TLS settings; do not share the URL.
- **Migration error:** check the target database and permissions, then run
  `npm run db:status --workspace @fena/backend`. Read the error before taking
  action; do not reset an existing database.
- **Port already in use:** stop the other process or change `PORT` and the
  matching `VITE_API_URL` in `.env`, then restart the API and frontend.
- **Frontend cannot reach API:** ensure Terminal 1 is running and the proxy
  URL matches its port. Open the Vite address, not the API address.
- **Images missing:** keep `backend/assets/products` in the checkout, make
  sure the API is running, and check the product's image reference. A missing
  or broken image falls back to an icon.
- **Worker inactive:** start Terminal 2 and check its output and database
  connection. The heartbeat may take up to 30 seconds to become inactive
  after the last worker stops.
- **Customer not found:** use an email from the table above and run the seed
  against the intended database. Check for typos.
- **Coupon rejected:** check the customer, code, expiry and category in the
  table above. A furniture coupon needs a furniture item.

## 11. Deployment and more information

Deployment is optional. The existing setup uses a Render API and separate
worker, a Vercel frontend rewrite and Neon PostgreSQL. Read
[deployment and safety guidance](./docs/production-readiness.md) before
exposing either service; the demo has no authentication.

For the architecture diagram, decisions, assumptions, API, test approach and
AI-assisted development notes, see the [documentation index](./docs/README.md).
