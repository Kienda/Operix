# Operix version and deployment tracking — 3 December 2026

This change extends the existing React/Vite application, Nest API, immutable image manifests and restricted staging runner. It does not establish production readiness or authorize publication, infrastructure changes, migrations or deployment. The existing commercial/pilot release gates remain in force.

## Architecture

`package.json.version` is the application release version. The private workspace package versions are not independent product releases. `scripts/release-metadata.mjs` produces one contract used by Docker and the pipeline:

```json
{
  "version": "<package.json version>",
  "commitSha": "<40-character clean CI commit or null>",
  "releaseId": "<commit>-<GitHub run>-<attempt> or null",
  "buildTime": "<UTC ISO timestamp>",
  "deployedAt": null,
  "environment": "development | test | staging | production",
  "frontendVersion": "<application version>",
  "backendVersion": "<application version>"
}
```

All seven images receive the product version and source revision labels. API, worker and migration images carry the immutable contract in their image environment and release label; the web image carries the same release label. Docker uses a single generated contract for a build batch. Local modified workspaces identify the revision as uncommitted and leave the authoritative commit/release identifier unknown. They cannot honestly be presented as a published GitHub release.

The public JavaScript bundle contains only the version and a SHA256 fingerprint over the ordered immutable metadata fields. It does **not** contain the actual commit, environment, release identifier or build date. The authorized API resolves the frontend fingerprint against its own image metadata and trusted release events. Unknown fingerprints remain unknown; browser-supplied labels cannot become trusted release records.

Deployment time is deliberately absent from image build metadata. The approved host runner writes a successful deployment event only after migrations, container health, public readiness, running image-label comparisons, API version comparison, release exposure and observer setup succeed. The API attaches that receipt only to the matching running commit/release/environment. Failed and started attempts are separate events. Automatic recovery records a failed new deployment with its rollback result; it does not claim that the new release succeeded.

## Trusted observations

The host writes a root-controlled directory mounted read-only into the API. No application HTTP endpoint writes release events. The runner imports verified/publication events from the checksum-bound release archive. A small Operix-only systemd timer refreshes the fixed S3 publication catalog every two minutes using the existing host identity. The application and browser receive no AWS or GitHub credentials. The new units are prepared locally and are installed only by a separately approved deployment.

The observer inspects only named Operix containers and queries migration outcomes with a bounded host-side command. The production API role remains unable to read or modify Prisma migration history. PostgreSQL readiness is also checked directly through the API's existing least-privilege connection, with a 1.5-second SQL deadline, 1-second acquisition limit and 2-second transaction deadline.

Fresh host health observations identify frontend and Redis health and whether a worker is configured. Observations expire after five minutes and must match the running release. Publication freshness expires after ten minutes. Stale catalog data remains visible as historical evidence, but cannot trigger a claim that a newer publication is available. Notification delivery and document rendering have no independent runtime probes, so their service health is Unknown when enabled; missing integrations are Not configured. Configured capability availability is distinct from successful email delivery or end-to-end product acceptance.

Recent history is a bounded index of 2,000 events, paginated in groups of 20 and filterable by environment/result. Immutable original event files are preserved alongside that index; index truncation does not delete the original host event archive. There is no application deployment, rollback, event-editing or infrastructure button.

## API contract

The existing API base is `/api/v1`. The web gateway also serves root `/health`, `/ready` and `/version` aliases.

| Endpoint | Access | Result |
|---|---|---|
| `GET /health/live` | Public | Process liveness; no dependency check |
| `GET /health` | Public | Existing minimal database readiness; safe 503 on failure |
| `GET /ready` | Public | Minimal operational/unavailable status |
| `GET /version` | Public | Only `{version}`; unknown is null |
| `GET /admin/system/identity?buildId=…` | GHT + `platform.health.view` | Running identity and trusted frontend identity for the sidebar |
| `GET /admin/system/status?buildId=…&page=1&environment=staging&result=succeeded` | GHT + `platform.health.view` | Safe metadata, actual/unknown health, capabilities, release comparison and history |

Detailed routes retain session, tenant membership, role, module and MFA guards. An ordinary company owner receives no platform privilege. Even a platform role in another organization cannot pass the configured GHT control-plane check. Responses project explicit metadata/status fields and never expose container environments, credentials, internal addresses, connection strings or raw dependency errors.

## Interface

The sidebar shows the version below the account area. Only a successful GHT-authorized identity response enables the environment/build detail and link to `/admin/system`. The GHT administration screen also links to System Information. The page supports French and English, refresh, clipboard copy, last-refreshed time, missing/stale/mismatch warnings, responsive cards and scrollable history. Full commit/release identifiers remain in the authorized application-information card and history titles.

Screenshots use explicitly synthetic release records in a disposable local PostgreSQL schema. They are not live deployment evidence:

- [English sidebar](../e2e/evidence/system/en-sidebar.png)
- [English system information](../e2e/evidence/system/en-system.png)
- [English history](../e2e/evidence/system/en-history.png)
- [French system information](../e2e/evidence/system/fr-system.png)
- [French mobile layout](../e2e/evidence/system/fr-mobile.png)

## Pipeline and approval boundaries

The workflow retains verify, security, image-build, publication and staging environment gates. It additionally requires explicit workflow-dispatch publication/deployment inputs; a push alone cannot publish or deploy. Job summaries distinguish verification, security, images, publication, authorized deployment and live acceptance, including skipped-stage explanations.

Publication records the exact immutable image digests, release contract and configuration checksum. The host compares the API/web image labels with that approved contract. The optional live Playwright job reads back the exact checksum-bound release artifact and compares authenticated displayed frontend/backend metadata and the successful deployment receipt. It needs an explicitly configured, authorized staging health account and reachable approved origin. MFA/private-access requirements are not bypassed. Cloud credentials are removed before browser execution; no browser trace or authentication state file is emitted.

There is **no published release identifier, deployed commit or successful live acceptance for this change yet**. The live hostname was not accessible through the browsing tool; no inference about its current version is made.

## Verification and current release blocker

Completed checks and final candidate identities are recorded below as they finish. Functional acceptance and security publication acceptance are separate.

| Check | Actual result |
|---|---|
| API unit tests | 151 passed in 28 files |
| Authorization/workflow QA | 159 passed in 12 files |
| P0 integrity/migration regressions | 27 passed in 2 files |
| Controlled-launch API suite | 24 passed, including GHT/foreign-platform/company/anonymous diagnostics checks |
| Browser regressions | 32 existing application + 2 commercial + 4 launch + 3 system tests passed; the system tests were rerun after the opaque-metadata hardening |
| Release metadata generator/privacy tests | 3 passed |
| Deployment and observer unit/contracts | 50 passed |
| Real Linux Compose smoke | Exit 0; actual frontend/Redis health and current migrations observed; API role still denied Prisma history; temporary project/volumes removed |
| Build, types, lint, formatting, translations, public-pricing scan | Passed; final checks rerun where changed |
| GitHub workflow | Actionlint passed; YAML/job dependencies checked; no remote workflow run claimed |
| Deployment shell scripts | Pinned ShellCheck passed |
| Frontend dependency audit | Zero vulnerabilities |
| Backend dependency audit | Zero HIGH/CRITICAL; 15 lower-severity findings remain |
| Seven-image HIGH/CRITICAL gate | Failed: six images; publication is blocked |
| Publication, deployment, authenticated live verification | Not performed; no release/deployed SHA claimed |

[Candidate image evidence](../deploy/security/version-tracking-20261203.json) records the seven local content IDs, baseline Git HEAD, explicitly uncommitted source state, immutable candidate metadata, final API/web scan results and empty publication/deployment identifiers. These are local image content IDs, not published ECR manifest digests. The final API/web candidates were rescanned after the public-metadata hardening; API still fails on the two OpenSSL findings and web passes. The final Compose smoke also exited 0 against those final images.

The seven-image Trivy gate failed for six images: API, worker, migration, tunnel, PostgreSQL and Redis. The web image passed the first batch scan. The API/worker/migration runtime had two HIGH OpenSSL package findings each; the tunnel had one HIGH `golang.org/x/net` finding; PostgreSQL had 36 HIGH package findings and Redis had six. No ignore rule, severity reduction, `--ignore-unfixed` option, storage-marker rewrite or approval bypass was introduced.

The runtime OpenSSL findings are reported as deferred by Debian 13. Debian's trackers describe the affected QUIC code as absent from Debian 12, but the distroless project's current support list marks unlisted old image tags deprecated; switching to an unmaintained old distroless tag is not a sound remediation. A supported runtime closure and Prisma/native-library compatibility need review. Sources: [CVE-2026-107494](https://security-tracker.debian.org/tracker/CVE-2026-107494), [CVE-2026-124709](https://security-tracker.debian.org/tracker/CVE-2026-124709), [distroless supported images](https://github.com/GoogleContainerTools/distroless/blob/main/README.md).

Two backend dependency findings were remediated with scoped pins: `cross-spawn` 7.1.0 and Prisma config's `effect` 3.22.1. The resulting backend dependency audit has zero HIGH/CRITICAL findings, with 15 lower-severity findings remaining. The frontend dependency audit found zero vulnerabilities. Sources: [cross-spawn advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [Effect advisory](https://github.com/advisories/GHSA-7589-6fvf-x4pw).

The existing `deploy/scripts/support-storage.py` refuses a supporting-image identity change with **“Supporting image/storage change requires separate compatibility approval.”** `deploy/support-images.lock.json` also binds retained supporting artifacts and reviewed build/startup inputs. Those guards remain intact. Publication/deployment must wait for the image security findings and the supporting-image compatibility boundary, followed by the user's separate publication and deployment approvals. Tontin, production databases, live containers, DNS and AWS infrastructure have not been modified.

## Changed areas

- Build contract: `scripts/release-metadata.mjs`, its tests, `vite.config.mjs`, both application Dockerfiles and `deploy/scripts/release-images.py`.
- API: `platform/release-metadata.ts`, `platform/system.controller.ts`, health controller, launch module, startup version reporting and metadata/status tests.
- UI: `release.js`, `version-indicator.jsx`, system screen/styles, dedicated bilingual catalogs, pilot routing, GHT link and translation check.
- Trusted deployment data: `release-journal.py`, `sync-release-catalog.py`, `verify-runtime.py`, Compose read-only mount, receiver/deployer integration and new observer systemd units.
- Verification: deployment/observer tests, expanded Compose smoke, launch API regression, system Playwright config/spec and `scripts/live-system.mjs`.
- Release gates: `.github/workflows/operix.yml`, test scripts, narrowly scoped backend dependency pins/lock, ignore rules and this documentation. `subscription.util.ts` received only the formatting required by the existing formatter gate.

All earlier commercial changes in the workspace were preserved. No commit or remote source publication has been made for this task.
