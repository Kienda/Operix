# Same-day Operix stabilization — December 13, 2026

Decision: **NO GO for real operations pending release deployment, authenticated live acceptance, API-host routing correction and production acceptance.** Local synthetic acceptance is substantially improved; it does not establish production approval. The user retains final business acceptance.

## Proven causes and release consistency

- Current main: `7722ea375d0ac0efd404fe7b3f19309fd5d4b434`, merge of the existing platform proxy correction. Its tree matches local `a35473b37e21d5aae979e9f20e71b968222e13ca`; no redundant implementation fix was introduced.
- Current deployed/published release: `02ab34594ed018a0dbf984152b902660eb1fcb3f-48394863783-1`, build time `2026-12-09T20:26:41.800Z`. Host `current/release.json` and S3 bundle identify the same older release. Thus this is a missed release promotion, not proof of an incompatible frontend/backend pair.
- The **actual running web configuration** contains `location ~* ^/api/v1/platform(/|$) { return 404; }`. Host-loopback requests reproduce 404. Inside the running API container the same path returns JSON 401, bearer token required. This identifies the web nginx rule as the cause of the administration request block without weakening authentication.
- The API hostname returns 301 to `https://app.tontin.net` with the same path. The shared Tontin nginx configuration has no Operix API hostname and includes the observed redirect target. These findings support a wrong ingress/default-vhost route; the exact Cloudflare DNS/tunnel/origin rule remains unverified without management access. Do not claim a specific Cloudflare record was inspected or corrected.
- The application uses same-origin `/api/v1`. Do not change it to the misrouted API hostname. The existing corrected web config forwards platform routes through the normal API proxy.
- No running service/configuration was changed. Only bounded read-only SSM commands inspected release metadata, web configuration, direct responses and container identities. Tontin containers were inspected read-only.

The S3 manifest's selected web/API/PostgreSQL/Redis/tunnel digest strings match the respective running container image content IDs observed on the host. A fresh ECR manifest/config-digest resolution and full release-label verification are still required before release acceptance; Docker config IDs and registry manifest digests must not be assumed interchangeable. Worker is not running; it remains intentionally disabled. Migration history on the host was not yet queried.

## Tests actually completed in this continuation

| Suite/check | Actual result |
|---|---|
| Backend unit cases | 204 passed: API 154, permissions 44, validation 4, database 2 |
| Controlled launch HTTP/PostgreSQL | 24 passed |
| Workflow/authorization HTTP/PostgreSQL | 159 passed |
| P0 integrity/migration HTTP/PostgreSQL | 27 passed |
| Playwright launch | 4 passed |
| Playwright invoices/payments/receipts | 2 passed |
| Playwright trusted system diagnostics | 3 passed |
| Existing application Playwright | 32 passed |
| Deployment/recovery Python suite | 54 passed, 1 skipped (55 discovered) |
| Release metadata cases | 3 passed |
| **Unique automated passing cases above** | **512**, no final test-case failures in these completed suites |
| Additional real public-page browser checks | 4 passed: live landing/login, desktop/mobile; screenshots saved |
| Anonymous routing diagnostics | 32 probes: 3 expected responses, 29 failures; intentionally still fails |
| Frontend build, translations, public pricing bundle scan | Passed |
| Backend workspace type checks | Passed |
| Frontend dependency audit | 0 vulnerabilities |
| Backend dependency audit | 0 HIGH/CRITICAL; 14 moderate and 2 low remain |

Config and worker test commands contain zero cases; they are not counted as test passes. Initial attempts failed on incorrect local workspace/test environment setup and concurrent compilation. They were corrected and the relevant suites rerun; setup failures are not counted as successful cases. PostgreSQL and Mailpit now run in the existing disposable `operix-deploy-tests` Compose stack. Each completed HTTP/browser suite used isolated schemas and synthetic identities. No real GHT/customer information was entered. The complete persistent synthetic GHT Guinea/USA workspace has not been provisioned.

## Evidence and product scope

Fresh local screenshots/PDFs were generated under `e2e/evidence/launch`, `commercial`, `guinea`, `system`, and the existing application evidence directories. They demonstrate local synthetic workflows, not a deployed correction. Live signed-out screenshots and results are in `e2e/evidence/stabilization-live`; anonymous network observations are in `e2e/evidence/admin-routing/anonymous-probes.json`.

| Workflow subset | Classification and limit |
|---|---|
| Invitation activation, required MFA, roles, own-task restrictions, mobile account UI | PASS locally within the executed cases; authenticated live checks pending |
| Company onboarding, subscription invoice, bank reference/evidence, independent approval/activation, agent collection/remittance | PASS locally within launch cases; no live payment acceptance |
| Customer, GNF quotation, recorded acceptance, project/task assignment and employee progress | PASS locally within existing application cases |
| Invoice issuance, partial payment, verified receipt, document print/PDF | PASS locally in English/French; live acceptance pending |
| Subscription lifecycle, tenant access, stock/payment concurrency and immutable history protections | PASS for the specific executed API regression cases; not blanket acceptance of all financial operations |
| Every live GHT administration panel | FAIL: deployed proxy rejects platform calls |
| Separate API hostname | FAIL: redirects to Tontin |
| Notification/export/document worker processing | RESTRICTED: worker intentionally disabled; no background delivery claim |
| AI and automatic mobile-money integration | RESTRICTED: keep disabled |
| Full printing production/delivery, daily cash opening/voucher/closing, monthly marketing renewal | Pending/unverified end-to-end; do not classify as PASS |
| Full supplier → purchase → allocation → production consumption chain | API purchasing/receiving tests pass, complete user workflow pending |
| Full external customer 18-step live scenario and all renewal/upgrade/downgrade controls | Pending; local component cases do not certify the entire live scenario |
| Persistent GHT Guinea/USA establishments and requested employee-role setup | Pending; temporary test tenants are not a reusable business workspace |

No module is marked MISSING solely because testing is pending. Roles must reuse the existing permission catalog; an employee role must not acquire platform permissions. Every required operation not demonstrated remains a launch acceptance gap.

## Current infrastructure protection evidence

- AWS account access and SSM are available through the existing authorized identity outside the restricted shell. The earlier no-credentials result was a shell-access limitation.
- Attached EC2 volume `vol-090e9647d02981b15` reports **Encrypted=true**. The previously reported unencrypted-volume issue does not describe this currently attached volume. This does not certify all historical snapshots or a future production database.
- Backup bucket default encryption is AES256. Latest scheduled dump observed: `operix-staging/scheduled/20261213T063602Z-scheduled.dump`, 139,408 bytes, actual object encryption AES256. Backup timer is active.
- Production database/environment isolation, historical snapshot encryption, retention policy acceptance, production secrets, monitoring alerts and a current remote restore drill remain unverified. Synthetic local regression/restore-contract tests do not replace an actual production recovery rehearsal.
- Tontin web/API containers report healthy. Public authenticated Tontin acceptance was not performed. No Tontin service was modified or restarted.

## Publication and approval state

The existing main workflow [48643029116](https://github.com/Kienda/Operix/actions/runs/48643029116) passed verify/security/images, with publication/deployment skipped. The user's explicit **publication-only** approval authorized a new dispatch for main `7722ea3`, with `publish=true`, `deploy=false`.

Approved publication run: [49211607874](https://github.com/Kienda/Operix/actions/runs/49211607874). At this report's creation it is in progress, not a published release. The workflow rechecks security and rebuilds/scans before any publication. No gate is bypassed. Another recent PR run failed image scanning, so historical green results cannot substitute for this fresh gate. Final run outcome and any published identifiers must be appended after observation.

Deployment, Cloudflare/routing infrastructure modifications, production migrations and real-data activation remain **unapproved**. Do not interpret publication approval as approval for any of these.

## Deployment and rollback proposal

After successful publication, verify the exact S3 bundle checksum, metadata and ECR digests, then request deployment approval for that immutable release via the existing `operix-staging` workflow/SSM release document. Preserve the existing supporting-image lock, disabled worker, tenant/MFA guards and synthetic-only status. Compare migrations and obtain any required protected migration approval before execution.

Keep the currently deployed release above as the named rollback candidate. Use the existing guarded deployment/recovery scripts, verify backup and supporting-image compatibility, and retain additive financial/evidence history. Do not drop migrations or restore a database over live records as an application rollback. No shared Tontin configuration should be changed.

Cloudflare correction needs inspection of the approved zone and tunnel ingress. Prepare an Operix-only hostname rule using its existing web gateway and normal API prefix; verify TLS, Host handling and unmatched-host rejection. Request infrastructure approval for the exact reviewed rule before applying it. Do not add an Operix vhost to Tontin's configuration as a shortcut.

After deployment, rerun all GHT panel requests authenticated, verify displayed release metadata, provision/reuse approved synthetic acceptance workspaces, and execute the remaining business scenarios and negative tenant/role checks. See `docs/ACCEPTANCE_20261213.md` for the user's three-session guide. Real-data onboarding requires separate production-readiness evidence and authorization.
