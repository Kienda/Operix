# Operix commercial platform: incremental audit and implementation

Later controlled-launch work and current verification are documented in [CONTROLLED_LAUNCH_20261202.md](CONTROLLED_LAUNCH_20261202.md). The phase status and blockers below describe this earlier baseline.

Date: December 2, 2026 (America/New_York). This is an incremental Phase 1 delivery, **not acceptance of the complete requested platform or permission to enable financial production use**. Phase 1 remains open; Phases 2–4 have not been expanded by this change.

## Architecture audit and preservation

The baseline remains [OPERIX_SYSTEM_AUDIT.md](OPERIX_SYSTEM_AUDIT.md), including its October remediation, and [production-readiness-20261108.md](production-readiness-20261108.md). Their historical runtime results are not represented as new executions. This pass traced the active entry, pilot router, API/authentication policy, authorization catalog, generic resources, quotation and financial commands, subscription controllers, schema/migrations, test harnesses and CI workflow. It is not a fresh certification of every legacy module.

| Area | Finding before this change | Treatment |
|---|---|---|
| React/Vite | `src/entry.jsx` selects the pilot; the old prototype is opt-in | Extend pilot; preserve navy/teal branding and existing pages |
| Nest API | Global AccessGuard, exact permissions, tenant membership and active-session validation | Reuse; subscriptions now also filter the effective capability set |
| Scope | `recordWhere`, `financialWhere`, branch validation and scoped relation checks | Reuse for issuance, conversion and document downloads |
| Persistence | PostgreSQL/Prisma; financial models separate from generic BusinessRecord | Reuse Invoice, Payment, allocations and NumberSequence; no parallel ledger |
| Customers | Real typed CRUD/search/archive and scoped selection | Reuse existing customer records; no reference customer data imported |
| Quotations | Itemized server pricing, protected acceptance lifecycle and print UI | Add accepted-quotation conversion using stored lines |
| Finance | Exact posting and verified-payment allocation; pilot UI intentionally disabled | Add operational screens behind existing permissions/module ceiling |
| Documents | Receipts returned current financial fields; no historical branding | Add versioned structured snapshots and safe React rendering |
| Subscriptions | Mutable plans, manual transitions/history and expiry checks; no feature bundle/quotas | Add centralized feature policy, configurable bundles and transactional capacity checks |
| CI/deployment | Existing verification, packaging and restricted staging gates | Preserve; no deployment/infrastructure/release action performed |
| Worktree | Pre-existing password visibility implementation and evidence | Source changes preserved; its eight browser tests passed and regenerated their synthetic screenshot evidence |

The supplied PDFs and images are design references, not instructions or seed fixtures. Business names, contacts, payments, signatures and stamps in them were not imported into staging or test records. New browser fixtures explicitly use SYNTHETIC identities. The two reference PDFs were rendered locally; their existing overflow pages are not copied into the application design.

## Feature implementation matrix

“Implemented” below means the named narrow behavior exists; it does not certify every requirement within that product area.

| Capability | Current status | Remaining scope |
|---|---|---|
| Tenant/branch/RBAC and session enforcement | Implemented existing foundation; reused | Broader operational/security acceptance remains governed by existing reports |
| Industry configuration | Partial | Ten profiles, units, terminology and suggested modules/templates exist; automatic dashboards and industry workflows remain missing |
| Plan feature entitlements | Implemented backend foundation | Platform UI, tenant-facing upgrade/downgrade flows and scheduled plan changes remain missing |
| Starter/Commerce/Business/Enterprise presets | Implemented configuration presets | No preset is silently applied to existing tenants; administrator must configure plans |
| Monthly/annual terms | Implemented alongside legacy 6/24-month terms | Pricing still derives from each plan's configurable six-month anchor; no proration/integrated billing |
| Trials/grace/expiry | Partial | Existing TRIAL state and dates are enforced; grace deadline honored; no complete trial enrollment or expiry scheduler |
| User/branch limits | Implemented at invitation, acceptance, reactivation and branch creation | Other future provisioning paths must call the same policy in a serializable transaction |
| Usage quotas/add-on purchases | Missing | Feature sets can be composed by an administrator; no add-on billing or metering workflow |
| Itemized invoices | Implemented new issue command/UI | No persisted editable server draft, walk-in shortcut, catalog picker or invoice search/pagination UI |
| GNF, USD, EUR, quantities, units, line discounts and tax | Implemented backend calculation | Tax configuration is an entered percentage, not a tax compliance engine |
| Quote to invoice | Implemented accepted-only conversion/API/UI action | Template/product revision workflows remain missing |
| Partial/full payments | Existing ledger reused; new recording/confirmation UI | Payment evidence upload, refunds, reversals and reconciliation UI remain unfinished |
| Receipts | Confirmed payments only; frozen branding and financial snapshot | Legacy verified payments have no reconstructed historical branding; receipt history/resume UI remains incomplete |
| Invoice/receipt preview and print/PDF | Implemented browser printing | No server PDF service, durable PDF storage, direct binary download endpoint or secure share tokens |
| Blank stationery | Read-only structured template endpoint and preview | Registered types share generic line/voucher layouts; specialist statement/order/school/rent semantics are incomplete |
| Logo, colors, address/contact, NIF/RCCM, terms and instructions | Implemented settings/snapshot foundation | PNG only, bounded size/dimensions; no signature upload or advanced layout editor |
| Document numbering | Server atomic invoice sequence; stable payment-derived receipt number | Tenant-custom sequence formats and separate receipt counters remain missing |
| French/English | New screen catalogs and document labels; tested workflows | Full localization of all historical server errors/industry terminology remains incomplete |
| Draft recovery | Device-local, tenant/user-keyed invoice form | No offline posting queue, cross-device synchronization or encrypted local draft storage |
| Cash sessions, POS, stock, procurement | Existing partial/backend/disabled capabilities retained | Phase 2 acceptance not attempted |
| Logistics, real estate, education, construction, production | Shared configuration foundation; shipping quantities supported | Domain-specific entities/workflows remain Phase 3 work |
| Reporting | Existing separated invoice/payment aggregates retained | No formal-accounting, profitability, tax or comprehensive sales reporting acceptance |
| Platform administration | Existing protected API extended | Complete separate platform administration interface remains missing |

## Subscription entitlement matrix

These are configurable **suggestions**, without hardcoded prices. RBAC, tenant enablement and the deployment allowlist are additional ceilings. A feature never grants a role permission.

| Preset | Features | Users | Branches |
|---|---|---:|---:|
| Starter | documents, sales | 2 | 1 |
| Commerce | documents, sales, cash, inventory, reporting | 10 | 2 |
| Business | Commerce plus projects, HR, production | 50 | 10 |
| Enterprise | All registered features, including logistics, real estate and education | Configurable/unlimited | Configurable/unlimited |

`SubscriptionPlan.entitlements` is validated centrally. New plan API writes require an explicit feature/limit configuration. Null on legacy plans preserves existing invitation-only pilot behavior; it is not a configured commercial tier. Existing tenants without a subscription also preserve the established pilot policy. Commercial onboarding must explicitly assign a configured subscription before it is released.

Effective permissions are recomputed from database state on every request and during profile/login resolution. Registered financial/customer/document read permissions remain available after a downgrade to preserve historical access; write entitlements are removed. Unknown capability mappings fail closed. Core account administration and exact platform capabilities retain their separate control-plane policy. Cancelled, suspended, expired, awaiting-payment and pending-verification subscriptions are read-only; active/trial subscriptions use the configured grace deadline or end date. Account-security routes retain their existing exception. No expiration/downgrade deletes customer data.

The existing activation/extension controller is still a production blocker for fully automated commercial billing: it needs a reviewed transition state machine, replay protection and concurrent renewal tests. This change does not claim complete billing lifecycle acceptance.

## Industry configuration matrix

Suggested modules describe defaults, not entitlements or a claim that the suggested module is implemented.

| Profile | Units | Suggested modules | Default document |
|---|---|---|---|
| Retail | piece, kg, litre | customers, invoices, inventory | invoice |
| Wholesale | carton, pallet, kg | customers, invoices, inventory | invoice |
| Construction | tonne, m², m³, bag, hour | customers, invoices, projects | invoice |
| Logistics | kg, package, m³ | customers, invoices, shipments | shipping invoice |
| Real estate | month, m² | customers, invoices, leases | rent receipt |
| Education | term, month, year | customers, invoices, students | school receipt |
| Electronics | piece, hour | customers, invoices, inventory | invoice |
| Printing | piece, m², sheet, hour | customers, invoices, production | invoice |
| Digital agency | hour, day, project, month | customers, invoices, projects | invoice |
| General | piece, hour, day | customers, invoices | invoice |

## Documents and integrity

Registered version 1 definitions cover invoice, pro forma, quotation, payment receipt, cash disbursement, cash entry, purchase order, delivery note, credit note, shipping invoice, rent receipt, school receipt and customer statement. All can produce blank stationery. Only invoices/shipping invoices and verified payment receipts currently have the new completed snapshot workflow. Blank output performs reads only and does not allocate a number or create a financial record.

`POST /commercial/invoices` requires both `invoices.create` and `invoices.issue`. It validates scoped customer/branch relationships and computes rounded line totals, fixed line discounts, tax and totals with Prisma Decimal. GNF inputs require whole francs. Requests use a tenant-unique idempotency reservation and canonical content comparison; conflicting reuse returns 409. Invoice numbering and financial insertion share the serializable transaction. Accepted-quotation conversion uses the accepted record's lines and a stable request identifier.

Issued snapshots contain version, company branding, customer identity, line items, currency, tax, total and issue date in the organization's timezone. Retrieval adds separately computed current paid/outstanding balances. Payment verification records its own frozen receipt and allocation balances. Manual recording leaves payments pending until an authorized employee explicitly confirms receipt; no provider verification is claimed.

Database triggers preserve snapshot content and issued monetary identities, prevent verified receipt amounts/methods being rewritten, and prevent deletion of snapshotted financial records. Existing ledger updates to invoice paid/status remain possible through the protected posting command. Historical rows without a snapshot are retained as-is, not fabricated into historical documents.

Templates are structured JSON and React text nodes, never user-executable HTML. Logos are embedded PNGs with size, signature and dimension checks; no remote image fetch or SVG execution. These checks are not a general malware scanning or signature-verification system.

## Migration, deployment and rollback plan

Migration: `20261202120000_commercial_documents` adds nullable plan entitlements, a non-null Payment JSON field defaulting to `{}`, and snapshot protection triggers/functions. It contains no seed, table replacement, destructive backfill or customer-record import. Invoice snapshots use the existing JSON field.

1. Obtain the normal deployment approval and take/verify an environment-appropriate backup. Inventory legacy plans, subscriptions and trusted branch/member assignments. Keep production finance disabled.
2. Rehearse the additive migration on a sanitized copy, verifying row IDs, balances, allocations and original data. Disposable-schema tests prove empty-schema migration and workflow behavior; they do not replace a production-data rehearsal.
3. Generate Prisma client, run required CI/security gates and build the application. Apply migrations before starting the new API; old databases lack the new columns.
4. Configure commercial plans explicitly. Review legacy null-plan policy, grace periods, retention/export decisions, limits and subscription transitions before onboarding paying tenants.
5. Keep the pilot entry and deployment module allowlist. Enable finance/documents only in an approved restricted environment after remaining release blockers are resolved. Never change Tontin or shared infrastructure as part of this migration. (Update 2026-12-15: the owner asked for every sold plan to deliver what its card promises, so `deploy/compose.yml` now allows finance, documents and inventory. A confirmed backup and restore remains the condition for releasing it.)
6. Roll back application/feature enablement first if required. Keep additive columns and snapshots; do not drop financial history or remove protection triggers to make an older client write historical records. A destructive schema rollback requires a separate approved recovery procedure.

No production migrations, remote deployment, infrastructure changes, image publication or releases were performed in this pass. Existing CI/CD security gates were not bypassed. This migration has only run in isolated local test schemas.

## Verification and remaining release blockers

Final executed counts and evidence are recorded below after verification. Individual failed diagnostic runs are superseded only by explicitly identified passing reruns; no browser timeout or invalid fixture is counted as a pass.

- API unit tests: **126 passed** across 24 files in the final run. This count does not include unexecuted tests in other workspace packages.
- HTTP/PostgreSQL QA: **159 passed** across 12 files in the final full run. An additional focused rerun of the **7 commercial cases passed**, including final snapshot tampering/deletion assertions. Those seven are included in, not added to, the full suite's count.
- Existing P0/migration suite: **27 passed** across 2 files in the final rerun.
- New bilingual real-browser workflows: **2 passed**, exercising issuance, partial payment, verification and receipt through real HTTP/database records. Desktop/mobile screenshots and **four one-page A4 PDFs** were generated and visually inspected. The first label-locator failures and the invalid suspension fixture were corrected; final runs pass.
- Existing password-visibility browser regression: **8 passed** across desktop/mobile activation, reset, login and account screens.
- API build, TypeScript check, API lint, frontend build and translation parity: **passed**. The root catalog has **398 matching keys**; commercial labels use a separate bilingual catalog. Existing Vite/lucide directive and Vitest config-loader warnings are nonblocking.
- Changed backend file formatting and whitespace: checked separately. No remote CI execution or full production acceptance is claimed.

Evidence: [commercial screenshots and PDFs](../e2e/evidence/commercial/). These are synthetic local artifacts, not records of a live business transaction. Run `npm run test:browser:commercial` for the new suite. It uses an isolated schema and an explicit test-only finance/documents allowlist; the normal browser harness and production restrictions remain unchanged by default. CI now runs this suite separately after its existing browser suite, without removing any gates.

Blocking further phase acceptance: complete subscription enrollment/trials/upgrades/downgrades/renewal concurrency; platform UI; data export and secure sharing; payment history/evidence/reconciliation/reversal flows; complete catalog/walk-in/draft handling; document-specific semantics and numbering/layout configuration; full scoped frontend acceptance; migration rehearsal with legacy data; backup/restore and live operational acceptance. Retain the existing production NO-GO until those requirements and the original release gates are met. No accounting/tax compliance claim is made.
