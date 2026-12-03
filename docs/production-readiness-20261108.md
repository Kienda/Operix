# Operix production acceptance — November 8, 2026

## Recommendation: NO-GO for authoritative production use

The restricted local operational core passes the checks below. This is not acceptance of the entire platform or of the deployed application. No images were published, deployment performed, DNS changed, production migration executed, real employee access changed, or real GHT/HSPT business record modified during this mission. No Tontin service was operated on.

Release scope remains `core,crm,sales,projects`. Keep the default pilot entry, the API deployment ceiling, tenant module restrictions, and the disabled worker profile. Do not enable the old prototype as an operational fallback. The existing navy/teal/gold identity is preserved.

Baseline: local HEAD `70b7e5f`; pre-existing uncommitted password-visibility work was preserved and included in browser verification. Historical reports are context, not current runtime proof. October 30 reports contain different deployment snapshots; neither is asserted to describe today's server.

## Feature inventory and implementation matrix

Statuses: **1** fully implemented and verified for the precisely named subset in the local test environment; **2** implemented but defective; **3** partial; **4** UI-only/mocked; **5** backend-only; **6** missing; **7** intentionally disabled. A row with several statuses distinguishes its implemented subset from its remaining requirements. No status 1 is a live-production sign-off.

| Feature | Status | Current boundary / evidence |
|---|---|---|
| Customer CRUD/search/filter/archive | 1 | Pilot API, QA branch/assignment tests and browser workflow; archival preserves rows |
| Company/individual, contacts/address, branch and owner | 1 | Typed customer schema, editor and scoped relationship checks |
| Customer duplicate prevention | 6 | No customer identity uniqueness rule/constraint established; do not claim concurrent duplicate protection |
| Customer website, unified relationship/history view | 3 | Customer schema has no website field; audit exists separately; no complete CRM history timeline |
| Lead qualification/conversion | 5,7 | QA workflow passes; dedicated pilot lead UI unavailable |
| Itemized quotation create/edit/pricing | 1 | Decimal quantities, USD/EUR/GNF precision and server-derived totals; unit/API/browser checks |
| Quotation locking and decisions | 1 | Draft → sent/PENDING → accepted/APPROVED or declined/CANCELLED; editing after send rejected; audit and replay checks |
| Quotation validity | 1,3 | Invalid calendar dates now rejected; expired acceptance denied; no automatic expiry state or revision workflow |
| Quotation review/approval-before-send | 6 | Existing lifecycle uses send permission and manager acceptance; no separate review state implemented |
| Quotation PDF and email delivery to customer | 6 | No production document generation/delivery workflow; “sent” records a workflow transition, not customer email delivery |
| Quotation → project | 1 | Accepted quotation and same-branch customer relationships; browser and QA flow |
| Quotation → invoice UI | 5,7 | Finance service exists; pilot accounting UI disabled |
| Projects: internal/customer, service, manager/team, dates/budget | 1 | Typed contracts and scoped assignments; API/browser coverage |
| One identity per directory entry | 1 | Unique organization/user membership; directory maps memberships, not role grants; multi-role tests |
| Project lifecycle | 1 | Start/hold/resume/complete/cancel and contract gate checks in API/QA |
| Project progress, archive, detailed timeline | 3 | Status and archive API exist; no complete percent-progress/timeline/archive UI workflow acceptance |
| Milestones | 5,7 | QA persistence case; no complete pilot scheduling experience |
| Tasks: create/assign/edit/status/priority/due date/project | 1 | Pilot API and actual employee/browser workflow; own-task scope enforced |
| Task dependencies/comments/activity UI | 6 | Not supplied by enabled typed task contract/screens |
| Own tasks and overdue filtering | 1,3 | Assigned-task dashboard and task filters; no complete weekly review/workload report |
| Eight roles, multiple grants, active-role selection | 1 | Owner, Administrator, Finance, Sales Rep/Manager, Project Manager, Production, Employee; pilot/API and desktop/mobile switching tests |
| Delegation/revocation/branch/tenant enforcement | 1 | Global guard, DB authorization on requests, scoped resource queries, assignment audits and negative tests |
| Invitations/activation/password reset/login/logout | 1 | Real local SMTP capture, single-use/expiry/revocation tests and activation browser cases |
| Password visibility | 1 | Existing work verified across desktop/mobile activation/reset/login/account screens |
| MFA and disabled accounts | 1,3 | Required privileged-role enrollment and session denial covered; self-service recovery codes/reset remain unavailable |
| Public self-registration | 7 | Invitation-only; browser verifies no registration control |
| Invoice/read/balance/receipt services | 5,7 | QA finance workflow passes; no staff accounting UI acceptance |
| Manual payment posting/verification | 5,7 | P0/QA decimal, currency, concurrency, duplicate processing and audit tests pass; not enabled for real accounting |
| Expenses and approval | 5,7 | QA/domain-command tests; no accepted pilot expense UI |
| Profitability/revenue/accounting reports | 3,7 | Currency-grouped backend summaries; no complete reconciliation/reversal/tax/profitability operational workflow |
| Stock items/movements/stock card | 5,7 | QA ledger/idempotency/concurrent overdraw tests; stock deduction remains disabled in pilot |
| Reservations/transfers | 6,7 | Explicitly refused until complete paired workflows exist |
| Procurement/goods receiving | 5,7 | QA synthetic purchase/receipt workflow passes; unavailable in pilot UI |
| Production planning/consumption/costing | 3,7 | Generic records/catalog are not a verified production workflow |
| Equipment availability and machine tracking | 3,7 | Asset concepts exist; no verified GHT equipment registry. No printer/CNC/DTF/UV/paper-bag capability is assumed operational |
| Live scoped dashboard/customer/project/task metrics | 1 | Backend counts and assigned-task data; browser flow and role tests; no fallback demo records |
| Branch performance/workload/weekly review | 3,7 | No fully verified operational report UI |
| Notifications/exports/document worker | 3,7 | Placeholder jobs remain; worker profile disabled; delivery/retry/export acceptance incomplete |
| HR/payroll/attendance/field operations/portal | 3,5,7 | Some dedicated services and QA cases exist; broader staff workflows not enabled or accepted |
| Legacy prototype modules/statistics | 4,7 | Available only through explicit prototype build mode; never use as live business data |
| English/French and phone layout | 1,3 | 396-key parity, desktop/mobile browser cases and screenshots; not a complete WCAG or all-device certification |
| Backups/recovery/monitoring/deployment | 3 | Guarded scripts and 44 contract/fault tests pass; fresh live restore/alarms/rollback still unverified |

## Changes made in this mission

1. Reject impossible quotation validity dates at the server DTO boundary on create and edit. Date-only format remains required. Added ten focused unit cases and one HTTP/database test that verifies rejected requests do not add quotations or change draft validity. The 8,000,000 GNF unit reference is entirely synthetic; HSPT records were never read or overwritten.
2. Fix two ambiguous Playwright password locators introduced by the existing visibility-button work. Exact accessible-label matching targets the password input. No application permission or assertion was weakened.
3. Apply the repository formatter to seven committed backend files that failed the required formatting gate. These are formatting changes only.
4. Add the legacy multi-role migration preservation rehearsal to the existing CI verification job. Existing security, image, publication and staging approval gates remain unchanged. Local rehearsal passes; the modified workflow has not run remotely.

## Current verification evidence

All database tests use generated local schemas and synthetic identities. No seeds or destructive tests were run against business records. Docker Desktop was started locally; existing local Operix development containers resumed. No remote host command was sent.

| Check | Result on November 8 |
|---|---|
| Workspace unit tests, forced uncached baseline | 150 pass: API 100, permissions 44, validation 4, database package 2; config/worker contain no tests |
| API unit tests after quotation fix | 110 pass in 23 files; unchanged other packages add 50, giving 160 verified unit cases across those runs |
| Backend workspace build/typecheck/lint | Pass; forced runs, no cache hits; seven lint packages actually executed |
| API build/typecheck/lint after final backend changes | Pass |
| Frontend build | Pass; two upstream lucide `use client` bundler warnings |
| English/French parity | Pass, 396 keys |
| P0 HTTP/database and migration regressions | 27 pass, 2 files |
| Pilot API/SMTP final run | 53 pass, 2 files, includes new invalid-calendar persistence case |
| Full QA authorization/workflow suite | 152 pass, 11 files; no skipped/expected-failure cases reported |
| Multi-role legacy migration rehearsal | Pass: legacy IDs, role, branches, overrides/session preserved; backfill; foreign/duplicate grants rejected |
| Playwright final full run | 32 pass; 0 failed, 0 skipped; desktop plus explicit mobile cases |
| Deployment contracts and Bash fault tests | 44 pass; first sandbox run could not start Bash; unrestricted authorized local rerun passed |
| Backend formatting | Pass after repairing seven baseline files |
| Fresh frontend registry audit | 0 advisories |
| Fresh backend registry audit | 3 low, 10 moderate, 0 high, 0 critical; findings retained, not suppressed |
| Exact candidate container builds/scans | Not run in this mission; historical CI image results are not current candidate evidence |
| Real production SMTP/TLS/storage/restore/monitoring | Not verified in this mission |
| Approved deployment and live authenticated smoke | Not performed |

Initial failures are retained here: first browser run had 23 pass, 1 selector failure and 8 unrun serial steps; correction produced 32/32. First pilot run had 51 pass and one reset-email lookup timeout. The message was subsequently found in Mailpit; the independent rerun passed 52/52 and the final run with the new regression passed 53/53. The cause of the initial mail lookup timeout is not proven. Do not describe the complete sequence as failure-free. Initial dependency queries inherited a host TLS-verification override; both audits were repeated after removing it from the subprocess environment. Saved audit files are from that repeat.

Evidence: [frontend audit](readiness-evidence-20261108/frontend-audit.json), [backend audit](readiness-evidence-20261108/backend-audit.json), [browser HTML report](../e2e/report/index.html), [desktop project](../e2e/evidence/05-project-with-task.png), [mobile assigned task](../e2e/evidence/10-mobile-task-cards.png), [multi-role screenshots](../e2e/evidence/multi-role/), [password screenshots](../e2e/evidence/password-visibility/). Desktop project and mobile task screenshots were visually inspected. The report and screenshots contain disposable synthetic identities, not real staff acceptance.

## End-to-end and role acceptance

| Workflow | Local result | Production result |
|---|---|---|
| Customer → quotation → manager decision → project → assigned task | Browser/API pass | Unverified |
| Invite → activate → MFA where required → role switch → authorized task → logout | API/browser pass | Unverified |
| Invoice → synthetic payment → verified balance → receipt | QA/P0 backend pass; pilot disabled | Unavailable |
| Printing order → reserve → consume → complete → production costs | Incomplete; reservation/production costing unavailable | Disabled |
| GHT Guinea / U.S. and tenant isolation | Synthetic pilot/QA/API/browser negative cases pass | Unverified |

| Role | Tested local capability | Remaining acceptance boundary |
|---|---|---|
| Owner/director | MFA, overview, invitations, managerial decisions, access management | No accepted real revenue/production report |
| Administrator | Delegated multi-role assignment, branch restrictions and denied escalation | Live tester sign-off needed |
| Sales Representative | Scoped customers, quotation drafting/sending; approval denied | No live customer communication/PDF |
| Sales Manager | Branch scope and customer acceptance permission | Live sign-off needed |
| Project Manager | Assigned project/team/task permissions and switching | No dependency/comment workflow |
| Employee/designer/developer | Own tasks and status; other records restricted | Deliverable upload/comment workflow incomplete |
| Finance | Read access within enabled operational subset; forbidden writes tested | Accounting workflows disabled; no finance-role accounting acceptance |
| Production | Assigned operational work and role switching | Production order/material workflow disabled |

## Security and database review

Source and tests cover database-backed session validation, active membership/role selection, privileged MFA, invitation/reset single-use claims, revoked access, tenant/branch/assignment scope, field restrictions, validated JSON payloads, decimal money, serializable posting/idempotency, sanitized errors, rate limits and deployment secret validation. An independent penetration test and full live configuration review were not performed. Local dependency thresholds pass; moderate/low findings need tracked disposition. No critical/high *dependency* finding is equivalent to no critical/high security defect anywhere.

Six migrations exist, ending in `20261103120000_multi_role_access`. Disposable-schema suites apply current migrations; standalone legacy rehearsal validates the additive role backfill. This mission adds no migration. Today's production migration history/data constraints/counts have not been queried. In particular, older five-migration and same-schema rollback statements must not be reused for this candidate.

Browser tokens remain within synthetic test sessions. Existing localStorage bearer-token storage is a residual XSS exposure; HttpOnly-cookie migration remains future work. No security control was disabled to pass tests. Production worker remains unavailable. Backup encryption, database least privilege and host isolation require current deployed evidence in addition to local contract assertions.

## Release checklist and genuine blockers

- [x] Restricted local operational workflows, negative authorization tests, builds, lint and translations pass.
- [x] Current additive migration rehearsed with legacy synthetic records.
- [x] Unfinished accounting/stock/production/worker modules remain disabled by the existing deployment configuration.
- [ ] Resolve customer identity/duplicate policy and implement concurrent duplicate protection before claiming full CRM acceptance.
- [ ] Review residual low/moderate advisories and intermittent initial mail-test failure.
- [ ] Commit/review the exact candidate, including the separately existing password component changes; run CI and all exact-image builds/scans. No image/publication approval is requested for an unverified candidate.
- [ ] Obtain an authorized authenticated live session for synthetic tenant/branch/role acceptance; do not reset or bypass a real account to gain access.
- [ ] Read current Operix-only host/release/migration/backup/SMTP/TLS/monitoring state; establish Tontin health/resource baseline without operating on its services.
- [ ] Perform an approved fresh backup and restore into separate storage; reconcile real restored record counts and document recovery time.
- [ ] Rehearse this six-migration candidate and compatible rollback on approved staging; no production migration until explicitly approved.
- [ ] Verify current monitoring alarms, worker-disabled status, HTTPS, mail delivery, deployment secret validation, and rollback ownership.
- [ ] Prepare immutable image digests, source identity, artifact checksum/version, maintenance window and verified backup for a concrete publication/deployment approval request.
- [ ] After approval only: deploy Operix in isolation, run live authenticated workflows/denials, verify actual assets and health, record each GHT role/branch tester's sign-off.

Read-only AWS APIs were available and checked: account `471112967488`, known instance `i-0ea991afd785b72e0` running with EC2 system/instance checks `ok`, SSM `Online`, and `operix-staging` stack `UPDATE_COMPLETE`. Latest scheduled backup object was `operix-staging/scheduled/20261108T063905Z-scheduled.dump`, 84,330 bytes, modified November 8 at 06:39:08 UTC (01:39:08 Eastern). Bucket default encryption is AES256. These facts establish instance/control-plane health and backup existence, not application health, archive validity or restore proof. No remote host command was sent. GitHub CLI is not installed in the current shell; remote CI was not inspected.

Minimum next access needed is an authorized live test session; current host-level application/storage/monitoring evidence is also still required. Actual publication, migrations, restore rehearsal and deployment remain separately approved operations. The November 9 date does not override these gates. The complete requested platform cannot honestly be certified from the local green subset.

## Rollback and recovery instructions

Use the guarded procedures in [pilot runbook](pilot/RUNBOOK.md), [deployment README](../deploy/README.md) and [multi-role migration plan](MULTI_ROLE_ACCESS.md). Revalidate every target identity and checksum; old release IDs/fingerprints in historical reports are not approval for this candidate.

Before release, preserve an encrypted, checksummed pre-migration backup and prove restore into an isolated database. Pause Operix writes during migration. Apply only the approved additive migration and compare default-role/backfill counts and tenant constraints. Never run demo seeds. Keep Tontin containers, proxy configuration, volumes and networks untouched.

Prefer a compatible forward correction. For an approved application rollback, restore the matched previous API/web images by immutable digest, leave additive role schema/data in place, revoke affected Operix sessions, and freeze role administration until legacy and multiple grants are reconciled. A schema downgrade or database restore can lose newer writes and requires its own reviewed recovery plan. Verify restored data, login/MFA, default and secondary-role behavior, cross-tenant/branch denial and monitoring before reopening access.

## Staff quick start

See [GHT quick start](ght-quick-start-20261108.md). Staff onboarding remains conditional on live acceptance. A tested local workflow is not permission to place authoritative records into an unaccepted deployment.
