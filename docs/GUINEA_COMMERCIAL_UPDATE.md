# Operix — Guinea subscription and acquisition update

This implementation extends the existing NestJS/Prisma/PostgreSQL API and React/Vite application. It does not introduce a second billing, payment, tenant, entitlement or lead database. It supplements [the original audit](OPERIX_SYSTEM_AUDIT.md), [the commercial document baseline](COMMERCIAL_PLATFORM_20261202.md) and [the controlled-launch report](CONTROLLED_LAUNCH_20261202.md). Those reports describe earlier snapshots; the changes and verification below are incremental.

## Architecture audit and resulting behavior

The baseline already supplied GHT onboarding, invitations, independent subscription payment verification, a separate subscription ledger, invoice/receipt snapshots, evidence encryption, scoped operational records, dated feature overrides and platform administration. The public page described the restricted pilot and had no commercial comparison or acquisition workflow. Billing durations were limited to 1/6/12/24 months. Customer billing omitted agreed terms, usage, upgrade requests and history. Editing a shared plan could change existing customer entitlements because authorization read the live plan.

The update preserves existing company records, employee roles, branch scoping, operational finance and stock posting. Assigned agreements now carry a snapshot of their price, base and purchased entitlements, capacity, discounts, add-on rates, fees and billing duration. Authorization and quota checks use that assignment. Default-plan edits apply to future assignments; they do not rewrite existing customer terms. Paid changes still require the existing independently verified invoice workflow.

The GHT portal now includes commercial policy, lead management, configurable agreement fields, draft assignments, expiry controls and safe cancellation of unpaid subscription invoices. The public form creates only GHT lead/notification records. It never creates a user, company, subscription or payment. Lead stages are New, Contacted, Demonstration scheduled, Offer submitted, Negotiation, Converted and Lost. A converted lead does not silently create a company; controlled GHT onboarding remains a separate action.

## Private proposed plan defaults and entitlement matrix

These are internal, configurable starting values, not finalized policy. The authorized **Initialize Guinea plans** action creates missing defaults and preserves any existing plan with the same key. Existing plans must be reviewed/configured by GHT rather than silently overwritten. Old Essential/Commerce API presets remain compatibility aliases; the commercial comparison uses the four requested names.

| Plan         | Private proposed monthly base | Default users / establishments | Verified capabilities included, subject to deployment activation                                                                                                                             | Not automatically offered                                                        |
| ------------ | ----------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Starter      | 100,000 GNF                   | 2 / 1                          | Customers, quotations, issued invoices, pro forma stationery and reusable document templates, verified receipts, PDF/printing, manual payment and balance tracking, dashboard, notifications | Complete expense/cash-register workflows                                         |
| Professional | 250,000 GNF                   | 5 / 1                          | Starter plus product/stock management, stock movements, stock-linked invoicing, available procurement/reporting operations                                                                   | Advanced accounting/cash-register acceptance, merchant payment integrations      |
| Business     | 500,000 GNF                   | 15 / 3                         | Professional plus projects/tasks, scoped team permissions, multiple establishments and available operational reporting                                                                       | Complete HR/department/production workflows and certified consolidated reporting |
| Enterprise   | From 1,000,000 GNF            | Configurable                   | Implemented Business functionality, custom configuration, agreements and assistance arranged with GHT                                                                                        | Unbuilt custom workflows, integrations and unlimited AI                          |

Plan entitlements are intersected with code readiness, global release availability, dated company overrides, subscription status, employee permissions and tenant/establishment scope. Security, tenant isolation and access controls remain common to every plan. Planned modules cannot be made operational merely by checking an administrative entitlement. An independently approved company add-on survives a base-plan downgrade until its own expiry/revocation; it does not bypass roles or global safety controls.

Public comparison cards use **Pricing on request / Tarif sur demande**, and Enterprise **Custom quote / Sur devis**. Professional is recommended. The public catalog reads only public limits while pricing is disabled; it never returns internal defaults or payment instructions. A separately audited, GHT-only setting can intentionally publish configured GNF prices later. It defaults to false. The build check scans HTML/JavaScript/JSON/source-map outputs for confidential price literals and the unconfirmed merchant number. No internal price constants are imported into the web bundle.

## Flexible agreements and lifecycle

- Integer terms from 1–120 months support monthly, quarterly, semiannual, annual and custom durations. The existing six-month storage field is reused; authorized APIs also accept monthly base-price input and calculate the equivalent exactly on the server.
- Percentage and fixed discounts, promotional labels and customer-specific monthly pricing are stored in the assigned invoice/agreement. Proposed defaults are a 10% annual discount, 14-day trial, additional user 25,000 GNF/month, establishment 100,000 GNF/month and additional implemented module from 50,000 GNF/month. Administrators can change these values. Grace defaults to zero, preserving the prior policy until GHT explicitly configures it.
- Setup, onboarding, training and custom service fees have descriptions, exact amounts and a recurring/one-time flag. One-time charges are omitted on later renewals unless GHT explicitly includes them again. Already-included modules cannot be charged again as add-ons. Guinea default add-on rates are not applied to legacy USD/EUR subscriptions.
- Draft assignments remain read-only and have no issued invoice. Issuing the approved offer moves them to awaiting payment. Payment submission, pending verification, verified activation, renewal, suspension, reactivation, cancellation, expiry and grace behavior reuse the existing workflow. Expiring/grace/expired display states are derived from authoritative dates; time passing does not require deleting or rewriting historical records.
- Plan upgrades/downgrades take effect after verified payment of their approved invoice. There is no automatic proration or immediate customer self-service activation. GHT can make an audited complimentary expiry adjustment with a reason. Pricing changes never silently alter an existing paid agreement.
- Unpaid invoices with no pending or verified funds can be marked VOID, with audit/history retained. Paid invoices and invoices with pending funds cannot be voided through this action. No refund, chargeback or cash-reversal system is claimed.
- Downgrades retain existing users, establishments and historical documents even when usage exceeds a new limit. New invitations/reactivations/establishments must satisfy capacity. Entitlement revocation is checked on the API, including with an already issued session token.

## Customer dashboard and acquisition

Authorized company administrators see their assigned agreement/price, subscription state, activation/expiry/renewal dates, enabled modules, current user/establishment usage and limits, open invoice balance, invoices, receipts, payment history, subscription history, GHT support contact and notification preferences. Available plan names are shown without exposing unassigned prices. An upgrade request goes to GHT as a lead linked to the authenticated company; it grants no pricing or feature change.

Outstanding subscription balances are calculated in a repeatable-read snapshot and grouped by currency. Retained USD/EUR history is never added to GNF or displayed as if an exchange conversion had occurred. Payment history exposes server-recorded submission and independent finance-confirmation dates; evidence alone remains insufficient for approval.

The landing retains the existing logo, hero/dashboard illustration, layout direction and navigation. Added sections explain the four offers, intended audiences, limits, optional modules, onboarding, local support and the GN/USA responsibilities. French is the first-visit default; English remains selectable and persisted. Oxanium is self-hosted with its OFL license. New sections use the requested teal/gold/white palette without restyling unrelated application screens. Demo figures remain explicitly labeled as demonstration data.

The quote/demo form collects company/contact, telephone, email, industry, size, employee and establishment counts, plan interest, required functionality and message. It validates on both client and server, is rate-limited, has an idempotent request ID, stores an audited GHT inquiry and creates a commercial notification. The UI reports success only after the API commits. The GHT lead screen supports the requested stages and records the actor and reason for changes. Sensitive lead data is not returned by public APIs.

## Notifications and payment boundaries

Existing account activation, password/security email and SMTP infrastructure are retained. New subscription notices reuse tenant-scoped notification records. Verified funds, activation/plan changes and configurable expiry milestones generate deduplicated in-app notices for authorized recipients. Delivery checks active membership, assigned roles and explicit permission denies. Preferences are scoped to the current user and company.

The API runs the reminder job hourly outside tests, unless `OPERIX_COMMERCIAL_REMINDERS=false`. GHT can run it manually. Commercial email defaults off and requires both a GHT policy enablement and recipient opt-in. The existing SMTP provider is used; no Google account settings or credentials were changed. A pass processes at most 1,000 eligible subscriptions, 100 pending notices and 10 email attempts. Provider acceptance is recorded before marking email SENT; failures retry at most three times. A process crash after claiming delivery leaves SENDING for operator review, avoiding blind duplicate delivery. Larger-volume scheduling/pagination and provider-specific quotas require operational review.

Firebase/web/mobile push is planned, not implemented or reported as delivered. No FCM, SMS, Stripe, Djomy, Orange Money API or paid AI dependency was added. The supplied Orange Money number was not put into public HTML, JS, metadata, configuration defaults or payment instructions. Merchant payment approval remains outstanding. Subscription payments to GHT and operational/manual invoice payments remain separate ledgers. Direct business-invoice settlement, payment QR codes and merchant reconciliation remain unavailable and are labeled planned.

## Implementation classification

| Capability                                                                          | Status                                                                                 |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Public bilingual comparison, privacy-safe catalog and lead form                     | Implemented and tested locally; publication not performed                              |
| Private GHT defaults/policy, assigned prices, discounts, fees and 1–120 month terms | Implemented; proposed values require commercial confirmation                           |
| Backend agreement/entitlement freezing, quotas and verified plan changes            | Implemented and exercised with synthetic financial data                                |
| Customer usage/limits, agreement, history, support and upgrade requests             | Implemented; support contact must be configured                                        |
| Manual bank/Orange Money verification and authorized cash collection                | Existing implementation retained and regression-tested                                 |
| Draft assignment, controlled expiry/grace and unpaid-invoice voiding                | Implemented; no paid-history deletion or unverified paid activation                    |
| In-app and opt-in SMTP subscription notices                                         | Implemented with bounded batches; production provider/monitoring acceptance required   |
| Core finance/inventory/projects/team                                                | Existing/repaired capabilities retained; restricted by module release policy           |
| Full expense/cash-register/HR/production/specialist workflows                       | Partial/unavailable as documented in the baseline; not silently advertised as complete |
| Automatic merchant payments, FCM push, custom integrations, AI runtime              | Planned/unavailable                                                                    |

## Migration and deployment

`20261202230000_guinea_commercial_policy` adds nullable `Subscription.agreement`, the DRAFT enum value and GHT commercial/public-pricing settings. It backfills existing agreements from their assigned price, currency, term, plan name and entitlements before future plan edits. It replaces only the invoice term/state check to allow 1–120 months, retaining positive amounts, supported currency/GNF precision, grace bounds and the PAID/activation invariant. Existing immutable financial-history triggers remain in place.

Only isolated local test schemas received the migration. No production database, infrastructure, DNS, payment credentials, Tontin resource or shared-host application was modified. No site publication, deployment, release or commit was performed by this agent.

Before deployment, verify a backup/restore, rehearse the migration on sanitized existing data, verify agreement backfills and balances, regenerate Prisma, run CI/security gates, and configure the existing GHT home, official issuer/instructions, reviewed plans, SMTP and support contact. Keep public pricing disabled unless GHT intentionally authorizes publication. Review reminder throughput, email quotas/preferences, failure monitoring and SENDING/FAILED recovery. Existing release approvals and module ceilings remain in force. Roll back application/feature enablement before considering schema recovery; an older Prisma client may not understand DRAFT rows. Retain all agreement, invoice, receipt, evidence and audit history.

## Modified implementation areas

- Database: `schema.prisma` and `20261202230000_guinea_commercial_policy/migration.sql`.
- API: existing subscription pricing/controllers, billing service, entitlements, authorization, company onboarding, commercial configuration and recovery annotation; new `commercial-policy.ts`, `guinea-commercial.controller.ts`, `commercial-notifications.ts`, `subscription-notice.ts` and pricing tests.
- Web: existing landing/styles/language default, platform and subscription screens; new bilingual Guinea catalogs, acquisition/policy/lead components, agreement fields/invoices, expiry controls and subscription summary; self-hosted Oxanium font/license and public metadata.
- Verification: launch API/browser cases, explicit English fixtures for legacy browser tests, public-bundle scan, translation parity check and the existing CI verification workflow. Existing production approval/security gates were not removed.

## Executed evidence and remaining gates

Executed results:

- API unit tests: **142 passed** across 26 files, including exact discounts/fees, private agreement preservation, draft/grace policy and notification permission denies.
- Existing HTTP/PostgreSQL authorization and workflow QA: **159 passed** across 12 files.
- Existing P0/security/migration regressions: **27 passed** across 2 files.
- Expanded commercial launch API suite: **23 passed**. This includes quarterly/custom terms, fees, default-price preservation, public-price authorization, inquiry deduplication and GHT-only access, actual local SMTP acceptance, draft/expiry controls, safe invoice voiding, verified upgrades/downgrades, retained over-limit users, quota enforcement, add-on revocation and separate GNF/USD balances. Existing payment, cash, stock, expiry, sharing and tenant-denial cases remain included.
- Existing real-browser suite: **32 passed** in the complete rerun, including activation/MFA, multi-role isolation, password visibility, the pilot business workflow and mobile layout.
- Bilingual launch/acquisition browser suite: **4 passed** in the final run. Real HTTP/database assertions cover onboarding, independent finance, cash reconciliation, public pricing hidden, lead/stage persistence, private monthly-price editing and customer dashboard state. Loaded desktop/mobile screenshots were inspected.
- Existing bilingual commercial document/sharing browser suite: **2 passed**. These are additional to the 32 and 4 above: **38 distinct browser cases** were executed successfully.
- API build/typecheck/lint, production frontend build, translation parity (**403 root, 168 launch and 144 Guinea keys per language**), public-price/merchant-number bundle scan and patch whitespace checks passed. The self-hosted font license is included under public font licenses.

Earlier diagnostic browser runs exposed stale locale assumptions, a fixture reload race, intentional cancelled GET requests and screenshots taken before loading finished. Those checks were corrected without weakening authorization or financial assertions. A stale pending-payment banner was repaired to use refreshed server state. The mixed-currency balance issue found during review was fixed with a dedicated HTTP/PostgreSQL regression. Failed attempts are not counted as successful tests. Existing nonblocking Vite/lucide directive and Vitest config-loader warnings remain.

Deployment readiness: **ready for code/commercial review; not production acceptance**. Required operational gates remain official GHT configuration and prices, merchant/provider confirmation before automated payment features, SMTP quota/monitoring approval, sanitized-data migration and restore rehearsal, CI security checks and the normal publication/deployment approval. Specialist features classified partial/planned above must not be sold as completed functionality. No live domain or production environment was updated.

Screenshots are synthetic local fixtures:

- [French landing desktop](../e2e/evidence/guinea/fr-landing-desktop.png) and [mobile](../e2e/evidence/guinea/fr-landing-mobile.png).
- [English landing desktop](../e2e/evidence/guinea/en-landing-desktop.png) and [mobile](../e2e/evidence/guinea/en-landing-mobile.png).
- [French GHT inquiries](../e2e/evidence/guinea/fr-ght-inquiries.png) and [commercial policy](../e2e/evidence/guinea/fr-ght-policy.png).
- [English GHT inquiries](../e2e/evidence/guinea/en-ght-inquiries.png) and [commercial policy](../e2e/evidence/guinea/en-ght-policy.png).
- [French private plan administration](../e2e/evidence/guinea/fr-ght-plans.png) and [English private plan administration](../e2e/evidence/guinea/en-ght-plans.png).
- [French customer subscription dashboard](../e2e/evidence/guinea/fr-subscription-dashboard.png) and [English dashboard](../e2e/evidence/guinea/en-subscription-dashboard.png).
