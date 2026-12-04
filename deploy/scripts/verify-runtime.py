#!/usr/bin/env python3
"""Read-only runtime identity check. Never prints container environment/secrets."""
import json
from pathlib import Path
import subprocess
import sys
import urllib.request


def verify(metadata_path, port):
    expected=json.loads(Path(metadata_path).read_text())
    for service in ('api','web'):
        name='operix-staging-'+service+'-1'
        label=subprocess.run(['docker','inspect',name,'--format','{{index .Config.Labels "com.operix.release"}}'],check=True,capture_output=True,text=True).stdout
        if json.loads(label)!=expected:
            raise ValueError('Running image identity mismatch')
    with urllib.request.urlopen(f'http://127.0.0.1:{int(port)}/api/v1/version',timeout=3) as response:
        if json.load(response)!={'version':expected['version']}:
            raise ValueError('Running API version mismatch')


if __name__=='__main__':
    try:
        verify(sys.argv[1],sys.argv[2])
    except Exception:
        raise SystemExit('Operix runtime identity verification failed')
