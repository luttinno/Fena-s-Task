# Documentation

Start with the [main README](../README.md) to set up and run the application.
The guides below explain how it works and where to find more detail.

## Understanding the application

| Guide | What it covers |
| --- | --- |
| [Architecture](./architecture.md) | The frontend, API, database and worker, with diagrams and data flows. |
| [API reference](./api.md) | Available endpoints, request examples, filters and response conventions. |
| [Business rules and assumptions](./assumptions.md) | VAT, coupons, money, stock, payments, expiry, email and refunds. |
| [Assessment checklist](./assessment-checklist.md) | How the application addresses the assessment and what remains unverified. |
| [AI-assisted development](./ai-assisted-development.md) | How AI tools were used, with examples of prompts. |

## Deployment and database guides

| Guide | When to use it |
| --- | --- |
| [Deployment preparation and limitations](./production-readiness.md) | Before deploying or exposing the demo. |
| [14-product catalogue refresh](./catalogue-refresh.md) | When reviewing the manual refresh for the older five-product demo database. |
| [Historical five-product update](./demo-catalogue-update.md) | For historical reference only; it is superseded by the catalogue refresh. |

The database guides contain manual SQL. Read their safety instructions and
back up the intended demo database before making changes.
