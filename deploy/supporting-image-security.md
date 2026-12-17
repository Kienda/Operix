# Supporting-image security blocker — October 21, 2026

**NO-GO. No replacement image has passed the required gate.** Do not merge this
as evidence of completed image remediation or deploy any of these candidates.

The renewed AWS login is on profile `default`, not the expired `operix-staging`
profile. STS verifies account 471112967488 and the expected keinda identity;
requests explicitly use us-east-1. Read-only EC2 checks confirm Elastic IP
52.44.225.198 belongs to i-0ea991afd785b72e0. SSM command
6e647b5c-3589-43c4-9b24-28a6c6f87435 found no Operix containers, networks or
volumes; all existing Tontin container IDs/statuses match the previous inventory.

## Official image assessment

All scans use Trivy 0.61.1, vulnerability scanner only, HIGH,CRITICAL and exit-code 1,
without ignored advisories or ignoring unfixed findings. Candidates were pulled and
scanned on the workstation; no database services, volumes or migrations were run.

| Image | Digest prefix | HIGH | CRITICAL | Result |
| --- | --- | ---: | ---: | --- |
| Configured PostgreSQL 16 Bookworm | 0ea6700a3b4f | 95 | 4 | Fail |
| Configured Redis 7.4 Alpine | 858f009f9709 | 2 | 0 | Fail |
| PostgreSQL 16.15 Bookworm | d81f7b516970 | 95 | 4 | Fail |
| PostgreSQL 16.15 Trixie | a902560563d3 | 85 | 2 | Fail |
| PostgreSQL 16.15 Alpine 3.24 | 721873c34ceb | 24 | 1 | Fail |
| Redis 7.4.11 Bookworm | 44960b3100c4 | 57 | 1 | Fail |

The [complete inventory](security/support-images-20261021.json) records immutable
image references, package/advisory findings, installed/fixed versions and source URLs.
Counts are package/advisory findings, not unique CVEs.

The official Docker Hub tag API confirms the explicit PostgreSQL Bookworm and Redis
Bookworm candidates were published October 21. Their publication date does not make
them clean. Redis 7.4.11 Alpine still resolves to the configured digest; its two HIGH
OpenSSL findings require libssl3/libcrypto3 3.3.7-r2, versus installed 3.3.7-r1.
PostgreSQL Alpine still contains a vulnerable Go runtime in its bundled gosu binary.
The Debian variants also contain OS package findings, including unfixed findings.

## CI correction

The earlier five-image scan did not cover Compose's PostgreSQL and Redis images.
The images job now additionally runs `python3 deploy/tests/scan_support_images.py`.
It renders the actual Compose references without reading runtime secrets, pulls and
archives each image, and scans both with the same threshold. Pull/save/scanner failure
fails the job; failure on the first image does not skip the second. The scanner image
is digest-pinned. Existing five-image scans, audit gates and deployment guards remain.
Mocked regression tests verify threshold enforcement and all three failure paths.

## Compatibility and next decision

Deployment references, volume names/mount paths, credentials, initialization SQL,
database roles, migration files and no-recreate safeguards are unchanged. A failing
newer candidate was deliberately not substituted for the current image. No database
major upgrade, libc/base switch, reset, reindex or storage conversion was performed.
[PostgreSQL's minor-release compatibility guarantee](https://www.postgresql.org/docs/16/upgrading.html)
does not eliminate OS locale/collation and UID differences between image variants.

The remaining choices require a separately reviewed solution: wait for clean official
compatible images, or expand scope to verified internally patched supporting images
with reproducible source/package provenance, final-image scans, disposable persistence/
restore compatibility tests and an approved publication/IAM plan. Do not change
database majors or add AWS repositories/permissions as an automatic workaround.
No such expanded image build or AWS change is included here.

PR checks must be reported from the latest head. The new supporting-image gate is
expected to fail until actual remediation is supplied; the earlier green Phase 3C
run does not certify the broader gate. Deployment remains disabled. DNS, Nginx,
CloudFormation, IAM, EC2 services and Tontin were not changed. Authenticated Access
acceptance remains deferred until the intended Operix route is active.

## December 2, 2026 refresh — patched candidates pass; adoption needs approval

Every main run since November 18 failed the images job. New advisories affected the
built PostgreSQL 16.15/Redis 7.4.11 candidates (busybox, OpenSSL, krb5, libxml2,
libxslt, musl, zlib). The newest official same-line images still fail on their own:
PostgreSQL 16.16 Alpine 3.24 (`f2f98726820d`) has 14 HIGH OS findings plus a
vulnerable bundled gosu, and Redis 7.4.12 Alpine 3.21 (`c5d34a98396a`) has 3 HIGH busybox findings.

The candidates now start from those two digests, keep the rebuilt gosu, and replace
only the packages listed in [the candidate record](internal-support-candidates.md),
using checksum-pinned, signature-verified official APKs. Workstation evidence (amd64):

- `scan_support_images.py --candidates`: both images 0 HIGH/CRITICAL, no ignores.
- `support_candidates_smoke.py`: Bookworm logical dump to fresh candidate restore,
  candidate dump/restore, PostgreSQL restart, Redis same-volume continuity and
  AOF/auth restart all pass; scratch cleanup verified; no existing volumes attached.

Storage contracts are unchanged (`16-alpine-uid70`, `7.4-aof`): same majors, same
Alpine release lines, same musl libc and UID/GID. These are minor-version changes only.

Same-volume rehearsal (scratch volume, network none, synthetic data): a data directory
initialized by official PostgreSQL 16.15 Alpine 3.24 (the live image's base) started under
the 16.16 candidate with 5,000 Unicode/decimal rows identical by count, sum and content
hash, a working index lookup, and `amcheck` `bt_index_check(heapallindexed)` passing.

### Pending refresh (December 17, 2026)

The Postgres image replaces krb5-libs 1.22.3-r0 with Alpine's 1.22.4-r0 (CVE-2026-137717, HIGH).
PostgreSQL 16.16, Redis 7.4.12 and the storage contract are unchanged. The workflow keeps
publishing all seven images until this refresh is adopted on the host and its digests are locked.
The host refuses the release until the exact approval in "Adoption path" is given.

### Adoption record (December 16, 2026)

The Postgres image's gosu was rebuilt with Go 1.27.5 (findings in `docs/cloudflared-security-patch.md`).
Adopted with release `6da1bd5f4503173379158cf279fd5f3af0048bcf-49809715353-1` (run 49809715353;
staging re-run as attempt 2). Its digests were never locked: the krb5 finding superseded them.

- `operix-postgres@sha256:317c958683260ec710acb210e225031ddb13ef5da0b8ddead00e31cc9bdcc9c2`
- `operix-redis@sha256:be122707bf3b2572fd61f7b6f6988c9e249e597fcdbe75a7e4510b59d3a5f931`
- pre-refresh backup `20261216T143607Z-pre-support-refresh-<release>.dump`; approval consumed as
  `/etc/operix/support-refresh.applied-20261216T143622Z`; row counts matched the backup rehearsed that day.

### Adoption record (December 3, 2026)

Adopted on staging with release `1eeca74f673ec80acfeb65fcd8751168cecb85ed-47222580700-1`
(run 47222580700; publish attempt 1, staging re-run as attempt 2):

- Postgres 16.16 `operix-postgres@sha256:150f0ef709cc940bc30bd3dc5c4b8d393f08c029f9f795f45a8085c6092e7006`
- Redis 7.4.12 `operix-redis@sha256:2bb17e7a7743367f3a47f8ff0a164e8a759212c9f231e24aa00ae5b341247d21`
- pre-refresh backup `20261203T233419Z-pre-support-refresh-<release>.dump`; approval consumed as
  `/etc/operix/support-refresh.applied-20261203T233433Z`; both pending migrations applied.

`support-images.lock.json` now names these digests and the workflow is back on
`publish --retain-support`, so application releases need no host approval. The procedure
below applies to the next supporting-image refresh.

### Adoption path

For a refresh release, run publication without `--retain-support` (all seven images), still
gated by `main`, the `operix-images` environment, AWS enablement and
`OPERIX_SUPPORT_PUBLICATION_APPROVED=true`.

On the host, `support-storage.py` still refuses every supporting-image change, except
one exact, root-approved refresh with an unchanged storage contract and both volumes
present. `deploy.sh` then:

1. stops web/api (Operix-only maintenance; Tontin is never touched);
2. takes a checksum-verified S3 backup from the **current** PostgreSQL;
3. recreates only postgres/redis on their existing volumes and waits for health;
4. records the new identity atomically, then consumes the approval (renamed to
   `support-refresh.applied-<UTC>`), so it cannot be replayed;
5. continues the normal release (second backup, migrations, health checks).

If step 3 fails, Operix stays in maintenance. The marker still names the old images,
the volumes are unchanged in place, and the backup path is printed. A rollback never
changes supporting images. Automatic application rollback requires identical support
identities, so it is not attempted across a refresh.

Operator steps:

1. Merge after review; confirm the main run's verify/security/images jobs pass.
2. Let the main run publish; record the seven ECR digests from the publish summary.
3. On the host, after the release is received, print the exact approval for review:
   `python3 <release>/deploy/scripts/support-storage.py approval <release>/deploy/images.json /opt/ght/apps/operix/support-storage.json`
4. If it shows only the expected postgres/redis digests, save it as
   `/etc/operix/support-refresh.approved` (root:root, 0600), move the refused `releases/<release>` directory to
   `/opt/ght/apps/operix/refused-releases/` (the receiver never overwrites one), and re-run the `staging` job.
5. Afterwards, re-lock `support-images.lock.json` to the new source release/digests
   and restore `publish --retain-support` for application-only releases.

### Application runtime (api/worker/migrate)

The distroless `nodejs24-debian13` base carried two HIGH OpenSSL findings
(CVE-2026-107494, CVE-2026-124709) that Debian marks `fix_deferred`. Policy forbids
ignoring unfixed findings, and no Debian or distroless fix exists. Chainguard's Node
image ships OpenSSL 4 without `libssl.so.3`, which Prisma 6's engine requires.

The backend now builds and runs on `node:24-alpine3.24` by digest (same Node 24 major).
The build stage is also musl, so Prisma engines and argon2 match the runtime. The runtime
replaces only busybox, busybox-binsh, ssl_client and libcrypto3/libssl3 (3.5.10-r0), using
the same checksum-pinned, signature-verified, offline, exact-inventory method as the
supporting images. npm/npx/corepack/yarn are removed, and services still run as
UID/GID 65532 on read-only filesystems. Unlike distroless, the runtime keeps busybox and
apk; this is a deliberate trade for a patched OpenSSL.

Workstation evidence (amd64): api/worker/migrate each have 0 HIGH/CRITICAL findings (Trivy
0.61.1, exit 0, no ignores). On musl the Prisma engine loads and argon2 hashes/verifies.
`deploy/tests/smoke.py` passes: all migrations, privilege hardening, routing, readiness,
no seed accounts, append-only audit log, security headers and bootstrap dry run.
