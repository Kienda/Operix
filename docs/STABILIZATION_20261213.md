# Operix stabilization evidence — December 13, 2026

Verdict: **NO-GO for commercial or authoritative GHT operations. Work remains blocked on authenticated staging/release access and a working local integration stack.** This is an investigation checkpoint, not completion of the requested stabilization mission. Historical test counts in other reports are not counted as tests executed here.

## Confirmed live failures

Read-only Playwright HTTP probes are recorded in `e2e/evidence/admin-routing/anonymous-probes.json`. Timestamps are UTC; the investigation took place December 13 in America/New_York. No authenticated browser session, business mutation, infrastructure change, publication, migration or deployment was performed.

1. **P0: platform administration requests are rejected by the live edge.** All 13 tested `/api/v1/platform/*` URLs on the application hostname returned an HTML nginx 404. The version endpoint returns JSON 200 and both system endpoints return JSON 401 (`HTTP_401`, bearer token required). The platform failures therefore differ from the normal authentication response. An anonymous 401 confirms only that a request reaches the authentication boundary; it does not prove controller registration or authenticated success.
2. **P0: the supplied API hostname redirects to Tontin.** With redirects disabled, all 16 probes to `operix-api.globalhightech.com` returned 301 to the corresponding path on `https://app.tontin.net`. An earlier redirect-following diagnostic received a Next.js HTML 404. Do not point the frontend at this hostname. Do not modify the shared Tontin proxy to experiment with a fix. DNS, tunnel and host routing inspection is still required to locate the exact rule producing this redirect.
3. **P0: running proxy behavior is inconsistent with the checked-out correction.** Local HEAD is `a35473b37e21d5aae979e9f20e71b968222e13ca`, whose existing change removes nginx's explicit `location ~* ^/api/v1/platform(/|$) { return 404; }`. The corresponding deployment regression passes. The live response matches the historical defect, but the exact running image/configuration is unknown. A stale web release, another proxy layer or a stale mounted configuration cannot be distinguished without host/release evidence. Do not claim that this commit has been deployed.

The production frontend API client is `src/pilot/api.js`: `VITE_API_URL`, otherwise same-origin `/api/v1`; its development default is localhost only. `src/pilot/screens/platform.jsx` initiates the panel requests below. Commercial panels use `src/pilot/commercial-acquisition.jsx`. There is no evidence supporting a prefix rewrite or fabricated frontend fallback.

## Endpoint and permission mapping

All paths below have prefix `/api/v1`, use GET and returned nginx HTML 404 on the application hostname. These are source contract mappings, not authenticated acceptance. No new endpoint correction was needed in this checkpoint; the existing proxy correction remains the candidate fix.

| Panel/request | Path | Expected source controller | Required permission |
|---|---|---|---|
| Companies | `/platform/launch/companies` | LaunchCompaniesController | `platform.organizations.view` |
| Plans | `/platform/plans`, `/platform/plan-presets` | AdminController | Verify individual declarations before role provisioning |
| Company plan choices | `/platform/launch/plan-catalog` | LaunchBillingController | `platform.organizations.create` |
| Payment verification | `/platform/launch/payments` | LaunchBillingController | `platform.billing.view` |
| Cash collections | `/platform/launch/collections` | LaunchBillingController | `platform.collections.view_own` |
| Collection agents | `/platform/launch/agents` | LaunchBillingController | `platform.admins.manage` |
| Global features | `/platform/launch/features` | LaunchBillingController | `platform.feature_flags.manage` |
| Subscription revenue | `/platform/launch/revenue` | LaunchBillingController | `platform.billing.view` |
| Audit | `/platform/launch/audit` | LaunchBillingController | `platform.billing.view` |
| Payment settings | `/platform/launch/settings` | LaunchBillingController | `platform.billing.configure` |
| Commercial policy | `/platform/launch/commercial/policy` | GuineaCommercialController | `platform.billing.configure` |
| Commercial leads | `/platform/launch/commercial/leads` | GuineaCommercialController | `platform.organizations.view` |

System identity/status use SystemController and `platform.health.view`; anonymous probes returned 401. `AppModule` imports `LaunchModule`, which registers the launch, commercial and system controllers in source. Source registration does not establish what the deployed backend contains.

The global AccessGuard checks bearer signature, organization membership, active account, session ownership/revocation/expiry, resolved permissions, subscription restrictions and required MFA enrollment. Launch services additionally apply the GHT control-plane rules. No guards or permissions were changed. The canonical role matrix remains `backend/packages/permissions/src`, documented in `docs/roles-permissions.md`; live stored grants and cross-tenant behavior remain unverified. Platform roles must not be assigned to customer employees to work around routing errors.

## Checks actually executed

| Check | Result |
|---|---|
| API unit tests | 154 passed, 28 files |
| Permission unit tests | 44 passed, 2 files |
| Validation unit tests | 4 passed, 1 file |
| Database package unit tests | 2 passed |
| Release metadata unit tests | 3 passed |
| Deployment contract suite | 10 passed; includes existing platform routing regression |
| Broader Python deployment suite | 45 tests run, 1 skipped, recovery class setup error: working Bash unavailable; not green; overlaps the 10 above |
| Live anonymous Playwright HTTP probes | 32 probes: 3 expected responses, 29 failures; not authenticated E2E tests |
| Launch Playwright suite | Setup failed: PostgreSQL unavailable at localhost:55432; **zero workflow tests executed** |
| Backend aggregate `pnpm test` | Turbo log/cache permission failure; individual suites above executed directly |
| API TypeScript check | Passed |
| Frontend production build | Passed with existing bundler warnings |
| French/English catalog checks | Passed: base 396, Guinea 144, launch 168 keys |
| Public pricing bundle check | Passed |

There are 217 passing unique unit/contract tests in the explicitly listed targeted suites (154 + 44 + 4 + 2 + 3 + 10). Do not add overlapping Python discovery results or diagnostic probes to that total. No image vulnerability scan, registry dependency audit, remote CI run or full security acceptance was completed here.

## Requested acceptance areas still blocked

| Deliverable | Current evidence/status |
|---|---|
| All Administration GHT panels | Anonymous routing failures documented; authenticated UI acceptance blocked |
| Company onboarding, subscription activation/renewal/expiry, payment verification/receipts | Not executed in this checkpoint |
| GHT Guinea/USA synthetic workspace and employees | Not provisioned; no real company information introduced |
| Scenarios A–F, external paying-customer scenario | Not executed; cannot certify financial, cash or inventory workflows |
| Financial/inventory concurrency, immutability and reconciliation | Unit coverage ran, but requested live/database integrity acceptance not executed |
| Tenant/branch isolation and role matrix acceptance | Permission units passed; authenticated HTTP/database/browser checks blocked |
| Documents/PDF/download authorization | Not executed |
| Screenshots/traces | No authenticated artifacts; anonymous HTTP evidence saved without cookies/tokens/raw bodies |
| Migration state | Local source includes migrations through `20261202230000_guinea_commercial_policy`; running migration history unknown; none applied |
| Latest approved main/verified/published release | Local HEAD known; remote approval/CI/publication state unknown |
| S3 manifest, ECR digests, running service images/worker state | Unknown: AWS CLI reports no credentials; no host access established |
| Version indicator and compatibility | Public version is 1.0.0, insufficient to identify a release; local build metadata has null commit/release and is not deployment evidence |
| Production storage encryption, backups/retention, restore drill, monitoring, secrets | Not verified; prior encryption concern remains unresolved until current AWS inspection |
| Tontin health | Not certified; unexpected API-host redirect observed; no Tontin services/configuration modified |
| Publication/deployment | Not requested for a concrete verified candidate; not performed |

## Changes in this checkpoint

- Added `scripts/diagnose-admin-routing.mjs`: anonymous, bounded GET diagnostics using Playwright; checks expected authentication responses, records safe classifications and redirect origin/path, exits nonzero on failures, disables inherited insecure Node TLS override and does not ignore certificate errors.
- Added `e2e/evidence/admin-routing/anonymous-probes.json`: reproducible live observations, without credentials or raw response bodies.
- Added this report. Application implementation and existing proxy fix were preserved.

Rerun diagnostics with `node scripts/diagnose-admin-routing.mjs`; default browser channel is installed Microsoft Edge. The diagnostic deliberately does not follow redirects or authenticate.

## Required continuation and approval sequence

1. Establish the approved AWS/GitHub read-only identity and an authorized synthetic staging administrator sign-in method, including normal MFA/private-access requirements. Do not send passwords in reports or commit authentication state.
2. Restore the local Docker/PostgreSQL/Mailpit test stack. Rerun launch, commercial, system, existing browser, HTTP/database QA and P0 suites using their disposable schemas. Repair actual failures and attach results per role/scenario. Fix the Bash test environment without skipping recovery checks.
3. Inspect remote main approval, verification runs, release catalog/S3 manifest/ECR digests and host `current/release.json`; compare running web/API/worker image identities, active nginx config, trusted system metadata and migration history. Capture bounded redacted logs for each reproduced authenticated failure.
4. Trace the API-host redirect through existing DNS/tunnel/proxy configuration read-only. Prepare an Operix-only routing correction if needed, preserving Tontin. Obtain approval before infrastructure changes.
5. Validate the existing nginx correction in the real Linux image/Compose smoke and retain backend authorization tests. Run required dependency/image security gates on the exact compatible candidate. Do not reuse historical scan results as current proof or rebuild an already verified compatible release needlessly.
6. Present the exact release metadata, verification evidence, image digests and manifest for publication approval; publish only after approval. Present the published release and rollback plan for separate deployment approval. Run any protected migration only after its required approval.
7. Deploy through the existing approved workflow; verify host and public identity, then rerun authenticated live tests for every panel and launch-critical workflow. Record actual database verification and independent financial reconciliation.
8. Inspect encryption/backups, perform an approved isolated restore drill, verify monitoring/recovery and document remaining product/privacy/operational requirements. Prepare production migration details before requesting real-data activation.

## Rollback and first-use gates

Use the existing `deploy/RELEASE.md`, `deploy/README.md` and guarded release scripts with the exact verified previous release and an approved recovery plan. Capture a backup and supporting-image identity before deployment; preserve additive schema, evidence, financial history and immutable records. Do not perform a destructive schema downgrade or replace shared proxy configuration. No rollback is authorized or needed for this read-only investigation.

GHT operations must begin with a synthetic Global High Tech workspace, GHT Guinea and GHT USA establishments, least-privilege existing roles, then scenarios A–F with independent cash/financial/stock reconciliation. Only after production gates and explicit activation approval may real GHT data be onboarded.

The first paying customer must first be rehearsed as a separate synthetic tenant: prospect → demonstration → agreed offer → workspace and subscription → synthetic payment → independent verification → activation and receipt → administrator invitation → employee/customer/invoice/payment workflow → renewal/upgrade/downgrade/expiry → cross-tenant denial checks. Proceed with actual customer information only after verified acceptance and explicit real-data onboarding approval. These are pending acceptance steps, not claims that any workflow passed.
