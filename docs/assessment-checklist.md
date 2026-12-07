# Assessment checklist

This table maps the supplied Fena assessment to the implementation. "Complete
and verified" describes earlier verification, not a guarantee about the
current checkout. Run the checks in the [main README](../README.md) for
current results. Deployment is not required by the assessment.

| Requirement | Status | Evidence or limitation |
| --- | --- | --- |
| Node.js/TypeScript backend, React frontend, chosen database; application runs locally | Implemented | Setup is in [README.md](../README.md). |
| No real third-party integrations | Complete and verified | Payment, refund, and email are simulated. |
| Usability across screen sizes | Implemented but not fully verified | A mobile-width layout has been manually checked; frontend component tests do not calculate layout. |
| Actual deployment or cloud provisioning | Not applicable | The assessment does not require deployment; none was performed. |
| Customer/product data structures and out-of-scope management features | Complete and verified | Prisma models and seeds represent the supplied fields. Customer/product management, registration, authentication, and access management were not added. |
| Browse products, create orders for existing customers, apply eligible coupons, and review tax/discount/totals | Complete and verified | Server validation and calculations are covered by order and calculator tests; the UI presents the server-calculated review. |
| GB/IE delivery and standard VAT | Complete and verified | Country/currency rules, VAT rates, and rounding are tested and documented in [assumptions.md](./assumptions.md). |
| Simulated payment success/failure and ten-minute expiry independent of browser activity | Complete and verified | Payment, idempotency, expiry, stock release, and payment/expiry race tests pass. Expired unpaid orders report payment status `expired` without creating a payment record. |
| Asynchronous order confirmation with order details, retry, and payment isolation | Complete and verified | Transactional outbox and retry tests verify item details, stable retry content, and that delivery failure leaves payment successful. |
| Simulated full refunds only for successfully paid orders | Complete and verified | Refund tests cover eligibility, full amount/currency, duplicates, concurrency, and preserved order totals. |
| List orders, view details/statuses, and perform available actions | Complete and verified | Paginated APIs and dashboard support order, payment, and refund flows. |
| Multiple instances, concurrent customers, separate workloads, restarts, and growth | Implemented but not fully verified | Transactions, worker leases, bounded batches, and concurrency tests exist. No load benchmark or separate-process worker test was run. |
| Source repository and local setup/initial data instructions | Complete and verified | Repository link and setup/seed instructions are in [README.md](../README.md). |
| High-level production architecture, responsibilities, and data flows | Complete and verified | [architecture.md](./architecture.md) distinguishes the local implementation from a proposed production design. |
| Technical decisions, assumptions, and limitations | Complete and verified | Technology rationale is in [architecture.md](./architecture.md); business rules are in [assumptions.md](./assumptions.md). |
| Automated tests for important scenarios | Implemented | Backend integration and frontend component tests cover key flows; see [README.md](../README.md) to run them. |
| Production readiness and AI-assisted development disclosures | Complete and verified | Deployment is not claimed or required. See [production considerations](./production-readiness.md) and [AI-assisted development](./ai-assisted-development.md). |
