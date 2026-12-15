# Operix release procedure

Every push to `main` publishes and deploys once `verify`, `security` and `images` pass. Publication and
staging deployment are controlled by three **repository** variables and any environment protection rules.

## The switches

Set them in *Settings → Secrets and variables → Actions → Variables → **Repository variables***.
Environment variables (`operix-images`, `operix-staging`) are **not** visible to the job-level `if:`
conditions, so a switch defined only on an environment leaves the job skipped.

| Repository variable | Value | Effect |
| --- | --- | --- |
| `OPERIX_AWS_ENABLED` | `true` | allows any AWS job |
| `OPERIX_SUPPORT_PUBLICATION_APPROVED` | `true` | allows `publish` (images to ECR, bundle to S3) |
| `OPERIX_STAGING_DEPLOY_ENABLED` | `true` | allows `staging` (SSM `Operix-Staging-Release` v1) |

The environments hold the non-switch configuration: `operix-images` has `AWS_ACCOUNT_ID`,
`OPERIX_ECR_ROLE_ARN` and `OPERIX_ARTIFACT_BUCKET`, while `operix-staging` has `AWS_ACCOUNT_ID`,
`OPERIX_DEPLOY_ROLE_ARN` and `OPERIX_INSTANCE_ID`. Both environments accept only `main`, and each
OIDC role trusts only its own environment.

## Pipeline

1. Merge a reviewed PR into `main`. The push starts *Operix verify, package and restricted staging*.
2. A push to `main` then publishes and deploys automatically. Required reviewers configured on the
   `operix-images` or `operix-staging` environment still pause the run until approved. Pull requests never publish.
3. `verify`, `security` and `images` must all succeed. Vulnerability scans fail on any HIGH/CRITICAL.
4. `publish` builds, scans, smoke-tests and pushes the images. It reads them back by digest, writes
   `deploy/images.json` and uploads `operix/releases/<sha>-<run>-<attempt>.tar.gz`.
5. `staging` runs the fixed SSM document on the instance. `deploy.sh` takes a backup, migrates,
   starts the new release and health-checks it, and updates `current`/`previous`.
6. The `release-status` job writes a table to the run summary. It shows every gate, its value and
   the published release, and raises a **Publish skipped** warning that names the unmet gates.

## Manual entry point

Run the same workflow from *Actions → Operix verify, package and restricted staging → Run workflow*
on `main` (`workflow_dispatch`). Select `publish` to publish and additionally `deploy` to deploy.
It runs every verification gate again; nothing is skipped. To deploy an already
published run, re-run only its `staging` job. Its `publish` outputs are reused, so no images are rebuilt.

## Supporting-image (Postgres/Redis) changes

A release whose Postgres/Redis digests differ from the host's recorded identity
(`/opt/ght/apps/operix/support-storage.json`) is refused until a root operator approves that
exact change on the host:

```bash
R=/opt/ght/apps/operix/releases/<release>
python3 $R/deploy/scripts/support-storage.py approval $R/deploy/images.json /opt/ght/apps/operix/support-storage.json \
  | sudo install -m 600 -o root -g root /dev/stdin /etc/operix/support-refresh.approved
```

The deploy then takes a backup and swaps the images on the same volumes. It records the new identity
and consumes the approval. Normal application releases keep the existing support images
(`publish --retain-support` against `deploy/support-images.lock.json`) and need no host step.

## Where things are

| Question | Answer |
| --- | --- |
| Did the commit pass? | the run's `verify`, `security`, `images` jobs |
| Why was publish skipped? | the `release-status` summary and warning |
| What was published? | the `publish` summary (release ID, S3 bundle, digest per image) |
| What is running? | `sudo cat /opt/ght/apps/operix/current/release.json` on the host |

Rollback is described in [README.md](README.md#release-and-rollback).
