# Production considerations

The assessment requires a locally runnable application, not a deployment. The
architecture diagram describes a possible production direction; no production
infrastructure has been provisioned.

## Current limitations

- The demo has no authentication, authorization, or order-ownership checks.
  Email lookup is not identity verification, so do not expose customer data or
  order actions to unrestricted public traffic.
- The API binds to loopback and its production scripts expect a local `.env`.
  Hosting would require platform-compatible listening and injected environment
  variables.
- The frontend uses relative `/api` requests. A production reverse proxy or
  explicit CORS policy is not configured; rate limiting and security headers
  also need review.
- Payment, refund, and email delivery are simulated. Real providers, provider
  idempotency, and operational reconciliation are not implemented.

## Before public deployment

Implement identity and ownership authorization; configure secure routing,
secrets, TLS, migrations, backups, logs, monitoring, and worker operations.
Review the PostgreSQL SSL-mode compatibility warning before upgrading its
driver. A managed queue may be considered if measured workload exceeds the
current database-backed worker design.
