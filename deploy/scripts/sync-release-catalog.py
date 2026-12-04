#!/usr/bin/env python3
"""Root host observer: fixed S3 object, no browser/application cloud credentials."""
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
spec = importlib.util.spec_from_file_location('journal', Path(__file__).with_name('release-journal.py'))
journal = importlib.util.module_from_spec(spec)
spec.loader.exec_module(journal)


def sync(bucket, destination):
    if not re.fullmatch(r'[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]', bucket):
        raise ValueError('Invalid release bucket')
    with tempfile.TemporaryDirectory(prefix='operix-catalog-') as folder:
        source = Path(folder)/'catalog.json'
        subprocess.run(['aws','s3','cp',f's3://{bucket}/operix/releases/catalog.json',str(source),'--region','us-east-1','--only-show-errors'],check=True,timeout=20,capture_output=True)
        if source.stat().st_size > 2_000_000:
            raise ValueError('Catalog too large')
        value=json.loads(source.read_text())
        for event in value['events']:
            journal.validate_metadata(event['metadata'])
            if event['phase'] not in ('verified','published') or event['result']!='succeeded' or event['verification']!='passed':
                raise ValueError('Invalid trusted catalog event')
        path=Path(destination)
        existing=json.loads(path.read_text()) if path.exists() else {'events':[]}
        known={e['eventId'] for e in existing['events']}
        existing['events'].extend(e for e in value['events'] if e['eventId'] not in known)
        journal.archive_events(path,existing['events'])
        existing['events']=sorted(existing['events'],key=lambda e:e['at'],reverse=True)[:2000]
        existing['syncedAt']=journal.now()
        path.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as stream:
            json.dump(existing,stream)
            temporary=stream.name
        os.chmod(temporary,0o644)
        os.replace(temporary,path)


def observe_services(destination, project='operix-staging'):
    if project not in ('operix-staging','operix-image-smoke','operix-release-selected-smoke','operix-support-image-smoke'):
        raise ValueError('Unsupported observation project')
    services={}
    for service, key in [('web','frontend'),('redis','redis'),('worker','workers')]:
        result=subprocess.run(['docker','inspect',f'{project}-{service}-1','--format','{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}'],capture_output=True,text=True,timeout=3)
        state=result.stdout.strip()
        services[key]=('notConfigured' if service=='worker' else 'unknown') if result.returncode else (
            'operational' if state=='healthy' else 'unavailable' if state in ('unhealthy','exited','dead') else 'unknown')
    label=subprocess.run(['docker','inspect',f'{project}-api-1','--format','{{index .Config.Labels "com.operix.release"}}'],check=True,capture_output=True,text=True,timeout=3).stdout
    metadata=json.loads(label)
    migration_status='unknown'
    try:
        expected=json.loads(subprocess.run(['docker','exec',f'{project}-api-1','node','-e',"process.stdout.write(require('fs').readFileSync('/opt/operix/migrations.json','utf8'))"],check=True,capture_output=True,text=True,timeout=3).stdout)
        rows=json.loads(subprocess.run(['docker','exec','-e','PGOPTIONS=-c statement_timeout=1500',f'{project}-postgres-1','psql','-U','operix_admin','-d','operix','-Atc',"SELECT coalesce(json_agg(json_build_object('name',migration_name,'finished',finished_at IS NOT NULL,'rolledBack',rolled_back_at IS NOT NULL))::text,'[]') FROM _prisma_migrations"],check=True,capture_output=True,text=True,timeout=3).stdout)
        if any(not row['finished'] and not row['rolledBack'] for row in rows):
            migration_status='failed'
        elif expected and all(any(row['name']==name and row['finished'] and not row['rolledBack'] for row in rows) for name in expected):
            migration_status='current'
        else:
            migration_status='pending'
    except Exception:
        pass
    value={'observedAt':journal.now(),'releaseId':metadata['releaseId'],'services':services,'migrationStatus':migration_status}
    path=Path(destination)
    with tempfile.NamedTemporaryFile(mode='w',dir=path.parent,delete=False) as stream:
        json.dump(value,stream)
        temporary=stream.name
    os.chmod(temporary,0o644)
    os.replace(temporary,path)


if __name__=='__main__':
    # Health observation is independent of catalog reachability.
    try:
        observe_services('/opt/ght/apps/operix/release-state/health.json')
    except Exception:
        pass  # stale/missing observations are explicitly Unknown in the API
    try:
        sync(os.environ['ARTIFACT_BUCKET'],'/opt/ght/apps/operix/release-state/journal.json')
    except Exception:
        raise SystemExit('Operix catalog refresh failed; existing journal retained')
