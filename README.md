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
Copy-Item .env.example .env
npm install
```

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
