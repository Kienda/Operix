#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
BASE=/opt/ght/apps/operix
[[ $EUID == 0 && -f /etc/operix/staging.approved ]] || { echo 'Restricted staging has not been approved on this host' >&2; exit 1; }
[[ $# == 2 && $1 =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ && $2 =~ ^(deploy|rollback)$ ]] || exit 2
RELEASE="$BASE/releases/$1"
[[ -d $RELEASE && $(realpath "$RELEASE") == "$RELEASE" ]] || exit 2
exec 9>"$BASE/deploy.lock"
flock -n 9 || { echo 'Another Operix release is running' >&2; exit 1; }
set -a
source /etc/operix/staging.env
set +a
[[ $AWS_REGION == us-east-1 && $AWS_ACCOUNT_ID =~ ^[0-9]{12}$ && $PROXY_MODE =~ ^(host|docker-edge|tunnel)$ ]] || exit 2
export ECR_REGISTRY="$AWS_ACCOUNT_ID.dkr.ecr.us-east-1.amazonaws.com"
export RELEASE_SHA="${1:0:40}" IMAGE_TAG="$1" SECRETS_DIR="$RELEASE/runtime"
# shellcheck source=deploy/scripts/load-images.sh
source "$RELEASE/deploy/scripts/load-images.sh"
operix_load_images
[[ ! -e $BASE/current && ! -L $BASE/current || -f $BASE/support-storage.json ]] || { echo 'Existing release without storage identity requires separate review'; exit 1; }
# "refresh" only for an exact root-approved same-contract supporting-image change.
SUPPORT_CHANGE=$(python3 "$RELEASE/deploy/scripts/support-storage.py" check "$RELEASE/deploy/images.json" "$BASE/support-storage.json")
[[ $SUPPORT_CHANGE =~ ^(unchanged|refresh)$ ]] || exit 1
[[ $SUPPORT_CHANGE == unchanged || $2 == deploy ]] || { echo 'Rollback never changes supporting images' >&2; exit 1; }
compose() {
  local files=(-f "$RELEASE/deploy/compose.yml")
  case $PROXY_MODE in
    docker-edge) files+=(-f "$RELEASE/deploy/compose.proxy.yml");;
    tunnel) files+=(-f "$RELEASE/deploy/compose.tunnel.yml");;
  esac
  docker compose --project-name operix-staging --env-file /dev/null "${files[@]}" "$@"
}
EDGE=(); [[ $PROXY_MODE != tunnel ]] || EDGE=(tunnel)
# Operix containers must never obtain the shared instance role from the metadata service.
# Matches only Operix's named bridges; Tontin's traffic never reaches these rules.
for bridge in opx-ingress opx-egress; do
  iptables -C DOCKER-USER -i "$bridge" -d 169.254.169.254 -j DROP 2>/dev/null ||
    iptables -I DOCKER-USER -i "$bridge" -d 169.254.169.254 -j DROP
done
[[ $(df --output=avail -k "$BASE" | tail -1) -gt 10485760 ]] || { echo 'Need 10 GiB free for release and backup'; exit 1; }
[[ $(awk '/MemAvailable:/ {print $2}' /proc/meminfo) -gt 2097152 ]] || { echo 'Need 2 GiB available; preserve Tontin headroom'; exit 1; }
PREVIOUS=$(readlink -f "$BASE/current" || true)
rollback_compatible() {
  [[ -n $PREVIOUS && -f $PREVIOUS/deploy/images.json ]] &&
    cmp -s "$PREVIOUS/migrations.sha256" "$RELEASE/migrations.sha256" &&
    cmp -s "$PREVIOUS/runtime/credential-fingerprint" "$RELEASE/runtime/credential-fingerprint" &&
    python3 "$RELEASE/deploy/scripts/image-manifest.py" "$PREVIOUS/deploy/images.json" "$ECR_REGISTRY" "$(basename "$PREVIOUS")" > /dev/null &&
    [[ $(python3 "$RELEASE/deploy/scripts/support-storage.py" check "$PREVIOUS/deploy/images.json" "$BASE/support-storage.json") == unchanged ]]
}
# Stored payment evidence is readable only with the key that encrypted it.
evidence_key_kept() {
  [[ ! -f $1/evidence-key-fingerprint ]] || cmp -s "$1/evidence-key-fingerprint" "$2/evidence-key-fingerprint"
}
if [[ $2 == deploy ]]; then
  [[ ! -e $SECRETS_DIR ]] || { echo 'Release already prepared; use a new run attempt'; exit 1; }
  python3 "$RELEASE/deploy/scripts/prepare-secrets.py" "$SECRETS_DIR"
  [[ $PROXY_MODE != tunnel || -f $SECRETS_DIR/tunnel_token ]] || { echo 'PROXY_MODE=tunnel needs CLOUDFLARE_TUNNEL_TOKEN in the runtime secret'; exit 1; }
  if [[ -n $PREVIOUS && -f $PREVIOUS/runtime/credential-fingerprint ]]; then
    cmp -s "$PREVIOUS/runtime/credential-fingerprint" "$SECRETS_DIR/credential-fingerprint" || { echo 'Database/Redis credential rotation requires a separate approved procedure'; exit 1; }
  fi
  if [[ -n $PREVIOUS ]]; then
    evidence_key_kept "$PREVIOUS/runtime" "$SECRETS_DIR" || { echo 'Payment evidence key is missing or changed; restore the original key in the runtime secret'; exit 1; }
  fi
else
  [[ -f $SECRETS_DIR/api.json && -n $PREVIOUS ]] || exit 1
  cmp -s "$PREVIOUS/migrations.sha256" "$RELEASE/migrations.sha256" || { echo 'Schema differs: rollback requires a compatibility review and separate approval'; exit 1; }
  cmp -s "$PREVIOUS/runtime/credential-fingerprint" "$SECRETS_DIR/credential-fingerprint" || { echo 'Credential mismatch: rollback requires separate approval'; exit 1; }
fi
# ECR auth is kept in a per-deployment temporary directory, never the shared host config.
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d "$BASE/.docker-auth.XXXXXX")
trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
compose config --quiet
compose --profile release pull api web migrate "${EDGE[@]}"
compose pull postgres redis
# This directory contains non-secret, runner-generated events only. It is mounted
# read-only in the API; application accounts cannot manufacture release history.
install -d -m 0755 "$BASE/release-state"
JOURNAL="$BASE/release-state/journal.json"
METADATA="$RELEASE/deploy/build-metadata.json"
JOURNAL_TOOL="$RELEASE/deploy/scripts/release-journal.py"
export OPERIX_DEPLOY_ATTEMPT
OPERIX_DEPLOY_ATTEMPT="$(date -u +%Y%m%dT%H%M%SZ)-$$"
# Releases published before the journal existed (possible rollback targets) carry no
# journal tooling; their deployments simply record nothing.
journal() {
  [[ -f $JOURNAL_TOOL && -f $METADATA ]] || return 0
  python3 "$JOURNAL_TOOL" "$JOURNAL" "$METADATA" "$@"
}
journal deployment started --merge "$RELEASE/deploy/release-events.json"
DEPLOYMENT_SUCCEEDED=false
DEPLOYMENT_ROLLBACK=none
finish_deployment() {
  local result=$?
  if [[ $DEPLOYMENT_SUCCEEDED != true ]]; then
    journal deployment failed --rollback "$DEPLOYMENT_ROLLBACK" || true
  fi
  rm -rf -- "$DOCKER_CONFIG"
  exit "$result"
}
trap finish_deployment EXIT
if [[ $2 == deploy && $SUPPORT_CHANGE == refresh ]]; then
  # Approved same-contract refresh: maintenance, verified backup from the CURRENT
  # databases, then recreate only postgres/redis on their existing volumes.
  [[ -n $PREVIOUS ]] || exit 1
  compose stop web api
  REFRESH_BACKUP="$BASE/backups/$(date -u +%Y%m%dT%H%M%SZ)-pre-support-refresh-$1.dump"
  mkdir -p "$BASE/backups"
  # shellcheck source=deploy/scripts/recovery-common.sh
  source "$RELEASE/deploy/scripts/recovery-common.sh"
  operix_create_backup "$REFRESH_BACKUP" "$BACKUP_BUCKET" "operix-staging/$(basename "$REFRESH_BACKUP")" "$IMAGE_TAG" > /dev/null
  if ! compose up -d --wait --wait-timeout 180 postgres redis; then
    echo "Supporting-image refresh failed health checks. Operix stays in maintenance; volumes are unchanged in place and the identity marker still names the previous images. Backup: $REFRESH_BACKUP" >&2
    exit 1
  fi
  python3 "$RELEASE/deploy/scripts/support-storage.py" adopt "$RELEASE/deploy/images.json" "$BASE/support-storage.json"
fi
if [[ $2 == deploy ]]; then
  # Do not silently recreate infrastructure on an application release.
  compose up -d --no-recreate --wait --wait-timeout 120 postgres redis
  python3 "$RELEASE/deploy/scripts/support-storage.py" record "$RELEASE/deploy/images.json" "$BASE/support-storage.json"
  if [[ -n $PREVIOUS ]]; then
    # Operix-only maintenance window. Tontin is never named or restarted.
    compose stop web api
  fi
  BACKUP="$BASE/backups/$(date -u +%Y%m%dT%H%M%SZ)-$1.dump"
  mkdir -p "$BASE/backups"
  # shellcheck source=deploy/scripts/recovery-common.sh
  source "$RELEASE/deploy/scripts/recovery-common.sh"
  operix_create_backup "$BACKUP" "$BACKUP_BUCKET" "operix-staging/$(basename "$BACKUP")" "$IMAGE_TAG" > /dev/null
  # Database rollback is never automated. A failed migration stops the release.
  if ! compose --profile release run --rm --no-deps migrate; then
    echo 'Migration failed. Operix remains in maintenance; inspect the backup and migration state.' >&2
    exit 1
  fi
fi
if ! { compose up -d --no-deps --wait --wait-timeout 180 api web &&
  curl --fail --silent --max-time 10 "http://127.0.0.1:$OPERIX_HTTP_PORT/healthz" >/dev/null &&
  curl --fail --silent --max-time 10 "http://127.0.0.1:$OPERIX_HTTP_PORT/api/v1/health" >/dev/null &&
  { [[ ! -f $RELEASE/deploy/scripts/verify-runtime.py ]] ||
    python3 "$RELEASE/deploy/scripts/verify-runtime.py" "$METADATA" "$OPERIX_HTTP_PORT"; }; }; then
  if rollback_compatible; then
    DEPLOYMENT_ROLLBACK=requested
    IMAGE_TAG=$(basename "$PREVIOUS")
    RELEASE_SHA=${IMAGE_TAG:0:40}
    SECRETS_DIR="$PREVIOUS/runtime"
    export IMAGE_TAG RELEASE_SHA SECRETS_DIR
    RELEASE="$PREVIOUS"
    operix_load_images
    [[ $(python3 "$RELEASE/deploy/scripts/support-storage.py" check "$RELEASE/deploy/images.json" "$BASE/support-storage.json") == unchanged ]]
    compose up -d --no-deps --wait --wait-timeout 180 api web "${EDGE[@]}"
    DEPLOYMENT_ROLLBACK=restored
    echo 'New release failed health checks; previous application images restored.' >&2
  else
    compose stop "${EDGE[@]}" web api
    echo 'Health failed after schema change; manual compatibility review required.' >&2
  fi
  exit 1
fi
# Expose the release through the tunnel only after it passed its health checks.
[[ ${#EDGE[@]} == 0 ]] || compose up -d --no-deps "${EDGE[@]}"
if [[ -n $PREVIOUS && $PREVIOUS != "$RELEASE" ]]; then ln -sfn "$PREVIOUS" "$BASE/previous"; fi
ln -sfn "$RELEASE" "$BASE/current"
# Operix-only observer. Installation is part of the separately approved deployment.
if [[ -f $RELEASE/deploy/systemd/operix-release-catalog.timer ]]; then
  install -m 0644 "$RELEASE/deploy/systemd/operix-release-catalog.service" /etc/systemd/system/operix-release-catalog.service
  install -m 0644 "$RELEASE/deploy/systemd/operix-release-catalog.timer" /etc/systemd/system/operix-release-catalog.timer
  systemctl daemon-reload
  systemctl enable --now operix-release-catalog.timer
fi
# A timestamp is written only after migration, checks, exposure and observer setup succeed.
[[ $2 != rollback ]] || DEPLOYMENT_ROLLBACK=restored
journal deployment succeeded --verification passed --rollback "$DEPLOYMENT_ROLLBACK"
DEPLOYMENT_SUCCEEDED=true
echo "Operix restricted staging healthy: $1"
