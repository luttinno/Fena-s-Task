# Deployment preparation and limitations

Deployment is optional for the assessment. Payments, refunds and email delivery
are simulations. The application has no login or customer ownership checks.
Do not expose it publicly without protection; read
[Temporary demo safety](#temporary-demo-safety) before deploying.

The sections below describe how the existing Render, Vercel and PostgreSQL
configuration can be used, and what still needs attention. They do not imply
that a deployment has been completed.

## Render API and worker

Product image files in `backend/assets/products` must be included in the
deployed repository. The compiled API resolves that directory relative to
its module location; it does not depend on the process working directory.
The Vercel `/api` rewrite forwards product-image requests to the same API.

Create separate Node web service and background worker from this repository,
both with the repository root as the root directory. Select Node 22.12 or
newer (for example, set `NODE_VERSION` to `22.22.0`) on both services. Set
`DATABASE_URL` as a secret environment variable on each service, pointing to
the same dedicated PostgreSQL database. The build needs this variable for
Prisma configuration; client generation does not apply migrations.

Use the following build command on both services:

```sh
npm ci --include=dev && npm run db:generate --workspace @fena/backend && npm run build --workspace @fena/backend
```

| Service | Start command | Other configuration |
| --- | --- | --- |
| API web service | `node backend/dist/server.js` | Health check path `/api/health`; Render supplies `PORT` and `RENDER=true`. |
| Background worker | `node backend/dist/worker.js` | No port is needed. Keep this service running for expiry and email processing. |

Starting Node directly lets it receive shutdown signals without an npm wrapper.
The equivalent `start:render` and `worker:render` workspace scripts are also
available. These commands use injected environment variables, not a local `.env` file.
On Render, the API binds to `0.0.0.0` and the assigned port; outside Render it
continues to bind to `127.0.0.1`. Existing local commands are unchanged.
`/api/health` checks whether the API process is alive; `/api/ready` also checks
the database connection. Monitor worker failures, retries and failed outbox
jobs. Render may run old and new
instances concurrently during deployments; ensure database capacity and
backwards-compatible migrations.

Email Activity reads existing outbox jobs even when the worker is stopped.
Its worker status uses a shared heartbeat (updated every five seconds, stale
after 30 seconds); it can show inactive when no separate worker is running.
The heartbeat does not confirm that jobs are processing successfully.

## Vercel frontend

Import the same repository with project root directory `frontend`, allow build
access to files outside that directory for the root workspace lockfile, and
select the Vite framework preset and Node 22 or newer. Use the workspace-aware install
command `npm ci --include=dev --workspace @fena/frontend`, build command
`npm run build`, and output directory `dist`. The static rewrite in
`frontend/vercel.json` targets `https://fena-orders-api.onrender.com`.
Change that destination and redeploy if the backend origin changes;
`RENDER_API_ORIGIN` is no longer used.

The Vercel rewrite forwards `/api/*` to that origin with `/api` preserved.
The browser continues using same-origin relative URLs; Vite's local proxy and
`VITE_API_URL` are unchanged. `VITE_API_URL` is only used by the local Vite
proxy, not this production rewrite. No database URL or other server secret
belongs in Vercel or a `VITE_` variable. The rewrite avoids browser CORS for
the intended frontend path; it does not protect the directly reachable API.
Direct cross-origin browser clients are not configured with CORS.

## Migrations

For Neon, configure `DATABASE_URL` with `sslmode=verify-full` for both the API
and worker. Node's PostgreSQL driver verifies the certificate and hostname.
Prisma's migration engine interprets SSL modes differently, so the Prisma
configuration translates that mode to `sslmode=require&sslaccept=strict` for
CLI commands only. Do not combine `verify-full` with custom TLS URL parameters;
the configuration rejects them because the two drivers interpret them
differently. Existing URLs using `sslmode=require` are not translated: Prisma's
migration engine accepts invalid certificates by default for that mode. Update
each existing environment explicitly rather than relying on the example.
Ensure the host trusts Neon's certificate authority; Node and Prisma may use
different trust stores. Never disable Node's TLS certificate verification. See
[Neon's TLS guidance](https://neon.com/docs/connect/connect-securely).

Use a dedicated database, back it up, review migrations for compatibility with
running versions and test them on a separate database first. Set `DATABASE_URL`
securely in the migration environment to the intended database (use a direct
Neon connection if required for migrations), then run once from the repository
root:

```sh
npm run db:migrate:deploy --workspace @fena/backend
```

Use the API service's pre-deploy command if its Render plan supports it, or
run the command from a controlled deployment environment before starting the
new API and worker. Do not run it simultaneously from both services or on
every application startup. `db:migrate:deploy` applies pending migrations;
it does not seed. Only run `npm run db:seed --workspace @fena/backend` for an
explicitly chosen isolated demo database, never on a real customer database.
Apply the worker-heartbeat migration before starting the new API or worker.
If migration fails, stop and investigate; do not reset the database. Plan
backups and recovery before any production migration.

## Temporary demo safety

**Do not expose this application unrestricted to the public.** There is no
authentication, authorization or order ownership enforcement; knowing an
email is not proof of identity. Direct Render API requests bypass any access
protection on Vercel. Email Activity also exposes recipient email addresses.
Use only a separate disposable database with fictional
seed data and no real customer information. Restrict both the Vercel frontend
and direct Render API with independently verified platform/edge access
controls (for example, a suitable IP allowlist or access gateway); ensure the
Vercel-to-Render proxy is also allowed. These controls may require additional
platform configuration or a paid plan and are not implemented here. If both
entry points cannot be restricted, do not publish the demo.

Limit the demo's lifetime, monitor access and costs, and remove access when it
ends. Avoid logging sensitive data. Full production use also requires proper
identity and ownership checks, rate limits, secure headers, real providers,
provider idempotency and reconciliation, secret rotation, monitoring, backups
and an operational recovery plan. Recheck TLS behavior when upgrading Prisma or
the PostgreSQL driver.
