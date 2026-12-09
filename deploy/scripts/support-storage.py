#!/usr/bin/env python3
"""Refuse automatic support-image/data-format changes or unknown existing volumes.

The only exception is a single operator-approved supporting-image refresh: the host
file APPROVAL must name exactly the recorded identity ("from") and the release's
identity ("to"), the storage contract must be unchanged, and both recorded volumes
must exist. `adopt` records the new identity and consumes the approval.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import time

VOLUMES = ("operix-staging_postgres_data", "operix-staging_redis_data")
APPROVAL = Path("/etc/operix/support-refresh.approved")


def identity(manifest):
    return {"storage": manifest["storage"], "images": {n: manifest["images"][n] for n in ("postgres", "redis")}}


def approved_refresh(desired, recorded, existing, approval):
    """Validate one reviewed same-contract supporting-image change."""
    if approval is None:
        raise ValueError("Supporting image/storage change requires separate compatibility approval")
    if set(existing) != set(VOLUMES):
        raise ValueError("Recorded storage missing; refuse silent database reinitialization")
    if recorded["storage"] != desired["storage"]:
        raise ValueError("Storage contract change is not a supporting-image refresh; separate migration review required")
    if approval != {"from": recorded, "to": desired}:
        raise ValueError("Supporting-image refresh approval does not match the recorded and release identities exactly")
    return desired


def check(manifest, recorded, existing, approval=None):
    """Return the release identity; raise for anything not exactly approved."""
    desired = identity(manifest)
    if recorded is None and existing:
        raise ValueError("Existing storage without approved identity; separate logical restore review required")
    if recorded is not None and recorded != desired:
        return approved_refresh(desired, recorded, existing, approval)
    if recorded is not None and set(existing) != set(VOLUMES):
        raise ValueError("Recorded storage missing; refuse silent database reinitialization")
    return desired


def classify(manifest, recorded, existing, approval=None):
    """"unchanged", or "refresh" for an exactly approved supporting-image change."""
    check(manifest, recorded, existing, approval)
    return "refresh" if recorded is not None and recorded != identity(manifest) else "unchanged"


def read_approval(path=APPROVAL):
    if not path.exists():
        return None
    status = path.stat()
    if status.st_uid != 0 or status.st_mode & 0o077:
        raise ValueError("Refresh approval must be root-owned and private (0600)")
    return json.loads(path.read_text())


def write_marker(marker, value):
    temporary = marker.with_name(marker.name + ".tmp")
    with temporary.open("x") as stream:
        json.dump(value, stream)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, marker)


if __name__ == "__main__":
    actions = ("check", "record", "adopt", "approval")
    if len(sys.argv) != 4 or sys.argv[1] not in actions:
        raise SystemExit("Usage: support-storage.py check|record|adopt|approval manifest identity-file")
    manifest = json.loads(Path(sys.argv[2]).read_text())
    marker = Path(sys.argv[3])
    recorded = json.loads(marker.read_text()) if marker.exists() else None
    if sys.argv[1] == "approval":
        # Read-only: print the exact approval document for operator review.
        if recorded is None or recorded == identity(manifest):
            raise SystemExit("No supporting-image change to approve")
        print(json.dumps({"from": recorded, "to": identity(manifest)}, indent=2))
        raise SystemExit(0)
    # List once so Docker daemon errors cannot masquerade as absent volumes.
    result = subprocess.run(["docker", "volume", "ls", "--format", "{{.Name}}"], check=True, capture_output=True, text=True)
    existing = set(result.stdout.splitlines()) & set(VOLUMES)
    if sys.argv[1] == "record" and recorded is None:
        if existing != set(VOLUMES):
            raise SystemExit("Both newly initialized volumes must exist before recording")
        with marker.open("x") as stream:
            json.dump(identity(manifest), stream)
    elif sys.argv[1] == "adopt":
        if classify(manifest, recorded, existing, read_approval()) != "refresh":
            raise SystemExit("No approved supporting-image refresh is pending")
        write_marker(marker, identity(manifest))
        # Consume the approval so it can never be replayed for another change.
        os.replace(APPROVAL, APPROVAL.with_name(f"support-refresh.applied-{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}"))
    else:
        print(classify(manifest, recorded, existing, read_approval()))
