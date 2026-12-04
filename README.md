# Fena Orders Assessment

A TypeScript monorepo scaffold for the Fena Orders Assessment. The frontend and
backend are set up for development; no assessment business features are
implemented yet.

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

Migration scripts are available as `db:migrate:dev`, `db:migrate:deploy`, and
`db:status` in the backend workspace. The initial schema intentionally has no
business models or migrations.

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
