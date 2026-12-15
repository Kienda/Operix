#!/usr/bin/env python3
"""Retrieve only the approved Operix secret and materialize service-specific files."""
import base64
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import quote


def validate(secret, *, require_tunnel=False):
    """Validate in memory without writing credentials or including values in errors."""
    if not isinstance(secret, dict):
        raise ValueError("Secret must be a JSON object")
    required = {"DB_ADMIN_PASSWORD", "DB_MIGRATE_PASSWORD", "DB_APP_PASSWORD", "REDIS_PASSWORD", "JWT_ACCESS_SECRET", "SMTP_USER", "SMTP_PASSWORD"}
    optional = {"CLOUDFLARE_TUNNEL_TOKEN", "OPERIX_PAYMENT_EVIDENCE_KEY"}
    if not required <= set(secret) <= required | optional or any(not isinstance(v, str) or not v for v in secret.values()):
        raise ValueError("Secret must have exactly the documented nonempty fields")
    tunnel = secret.get("CLOUDFLARE_TUNNEL_TOKEN")
    if require_tunnel and tunnel is None:
        raise ValueError("Tunnel mode requires the dedicated connector token")
    if tunnel is not None and not re.fullmatch(r"[A-Za-z0-9+/=_-]{100,4096}", tunnel):
        raise ValueError("Tunnel token must be the connector token issued by Cloudflare")
    evidence = secret.get("OPERIX_PAYMENT_EVIDENCE_KEY")
    if evidence is not None and not valid_evidence_key(evidence):
        raise ValueError("Payment evidence key must be 32 random bytes in standard base64")
    for key in required - {"SMTP_USER", "SMTP_PASSWORD"}:
        if not re.fullmatch(r"[A-Fa-f0-9]{64,128}", secret[key]):
            raise ValueError("Database, Redis and JWT values must be independently generated hex secrets")
    if len({secret[k] for k in required - {"SMTP_USER", "SMTP_PASSWORD"}}) != 5:
        raise ValueError("Independent credentials are required")
    if any(re.search(r"GENERATE_|SET_PROVIDER|REPLACE_", v) for v in secret.values()):
        raise ValueError("Placeholder credentials are forbidden")


def valid_evidence_key(value):
    """Canonical base64 of exactly 32 bytes, as the API's AES-256-GCM evidence store needs."""
    try:
        raw = base64.b64decode(value, validate=True)
    except ValueError:
        return False
    return len(raw) == 32 and base64.b64encode(raw).decode() == value


def credential_fingerprint(secret):
    stable = {k: secret[k] for k in sorted(secret) if k.startswith("DB_") or k == "REDIS_PASSWORD"}
    return hashlib.sha256(json.dumps(stable, sort_keys=True).encode()).hexdigest()


def prepare(secret, target):
    validate(secret)
    tunnel = secret.get("CLOUDFLARE_TUNNEL_TOKEN")
    target.mkdir(mode=0o700, parents=True, exist_ok=True)
    def save(name, value):
        path = target / name
        path.write_text(value, encoding="utf-8")
        # Docker Compose file secrets are bind mounts; the host directory is 0700.
        # Read permission on each mounted file permits the non-root container UID.
        path.chmod(0o444)
    for field, filename in [("DB_ADMIN_PASSWORD", "db_admin_password"), ("DB_MIGRATE_PASSWORD", "db_migrate_password"), ("DB_APP_PASSWORD", "db_app_password"), ("REDIS_PASSWORD", "redis_password")]:
        save(filename, secret[field])
    def url(user, key):
        return f"postgresql://{user}:{quote(secret[key], safe='')}@postgres:5432/operix?schema=public&connection_limit=8"
    evidence = secret.get("OPERIX_PAYMENT_EVIDENCE_KEY")
    api = {"DATABASE_URL": url("operix_app", "DB_APP_PASSWORD"), **{k: secret[k] for k in ["JWT_ACCESS_SECRET", "SMTP_USER", "SMTP_PASSWORD"]}}
    if evidence is not None:
        api["OPERIX_PAYMENT_EVIDENCE_KEY"] = evidence
        # Lets deploy.sh refuse a lost or replaced key, which would make stored evidence unreadable.
        save("evidence-key-fingerprint", hashlib.sha256(evidence.encode()).hexdigest())
    save("api.json", json.dumps(api))
    save("migrate.json", json.dumps({"DATABASE_URL": url("operix_migrator", "DB_MIGRATE_PASSWORD")}))
    save("worker.json", json.dumps({"DATABASE_URL": url("operix_app", "DB_APP_PASSWORD"), "REDIS_URL": f"redis://:{secret['REDIS_PASSWORD']}@redis:6379/0"}))
    if tunnel is not None:
        save("tunnel_token", tunnel)
    # Detect password rotations before touching existing persistent databases.
    save("credential-fingerprint", credential_fingerprint(secret))


if __name__ == "__main__":
    try:
        result = subprocess.run(["aws", "secretsmanager", "get-secret-value", "--region", "us-east-1", "--secret-id", os.environ["SECRET_ID"], "--query", "SecretString", "--output", "text"], capture_output=True, text=True, check=True)
        prepare(json.loads(result.stdout), Path(sys.argv[1]))
    except Exception:
        # Never put provider output or credential values into SSM/GitHub logs.
        print("Unable to prepare Operix secrets; check secret schema and instance permissions.", file=sys.stderr)
        sys.exit(1)
