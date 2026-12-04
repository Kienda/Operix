#!/usr/bin/env python3
"""Trusted CI/host release events; never accepts application HTTP requests.

Only the approved runner writes the journal mounted read-only in the API.
Publication events are separate from host deployment receipts.
"""
import argparse
import datetime
import json
import os
from pathlib import Path
import re
import tempfile


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')


def archive_events(path, events):
    """Keep immutable originals; the API journal is only a bounded recent index."""
    directory=Path(path).parent/'events'
    directory.mkdir(parents=True,exist_ok=True)
    for event in events:
        if not re.fullmatch(r'[a-zA-Z0-9_.-]{1,160}',event.get('eventId','')):
            raise ValueError('Invalid event identity')
        try:
            with (directory/(event['eventId']+'.json')).open('x') as stream:
                json.dump(event,stream)
        except FileExistsError:
            pass


def validate_metadata(m):
    if (not isinstance(m, dict) or not re.fullmatch(r'[a-f0-9]{40}', m.get('commitSha') or '')
        or not re.fullmatch(re.escape(m['commitSha']) + r'-\d+-\d+', m.get('releaseId') or '')
        or not re.fullmatch(r'\d+\.\d+\.\d+(?:-[\w.-]+)?', m.get('version') or '')
        or m.get('environment') not in ('test', 'staging', 'production', 'development')
        or m.get('deployedAt') is not None):
        raise ValueError('Invalid immutable build metadata')
    return m


def append(path, metadata, phase, result, verification='unknown', initiator=None, rollback='none'):
    validate_metadata(metadata)
    path = Path(path)
    previous = json.loads(path.read_text()) if path.exists() else {'events': []}
    at = now()
    attempt = os.environ.get('OPERIX_DEPLOY_ATTEMPT', '') if phase == 'deployment' else ''
    if attempt and not re.fullmatch(r'[a-zA-Z0-9_.-]{1,60}', attempt):
        raise ValueError('Invalid deployment attempt')
    event = dict(metadata=metadata, phase=phase, result=result, verification=verification,
                 initiator=initiator if initiator and re.fullmatch(r'[\w.@-]{1,100}', initiator) else None,
                 rollback=rollback, at=at, eventId=metadata['releaseId'] + '-' + phase + '-' + result + ('-' + attempt if attempt else ''))
    prior=next((e for e in previous['events'] if e['eventId']==event['eventId']),None)
    if prior:
        if prior['metadata']!=metadata:
            raise ValueError('Release event identity cannot be rewritten')
        event=prior
    events = [e for e in previous['events'] if e['eventId'] != event['eventId']]
    events.append(event)
    archive_events(path,events)
    path.parent.mkdir(parents=True, exist_ok=True)
    # Directory mount plus atomic replacement lets running containers see receipts.
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, delete=False) as stream:
        json.dump({'syncedAt': previous.get('syncedAt'), 'events': sorted(events, key=lambda e: e['at'], reverse=True)[:2000]}, stream)
        temporary = stream.name
    os.chmod(temporary, 0o644)
    os.replace(temporary, path)
    return event


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('journal')
    parser.add_argument('metadata')
    parser.add_argument('phase', choices=['verified', 'published', 'deployment', 'live'])
    parser.add_argument('result', choices=['started', 'succeeded', 'failed'])
    parser.add_argument('--verification', choices=['passed', 'failed', 'unknown'], default='unknown')
    parser.add_argument('--initiator')
    parser.add_argument('--rollback', choices=['none', 'requested', 'restored', 'failed', 'unknown'], default='none')
    parser.add_argument('--merge', help='Previously verified CI event journal from the checksum-bound release archive')
    args = parser.parse_args()
    if args.merge:
        source = json.loads(Path(args.merge).read_text())
        destination = Path(args.journal)
        existing = json.loads(destination.read_text()) if destination.exists() else {'events': []}
        for event in source['events']:
            validate_metadata(event['metadata'])
            if event['phase'] not in ('verified', 'published') or event['result'] != 'succeeded' or event['verification'] != 'passed':
                raise ValueError('Invalid publication event')
        existing_ids = {e['eventId'] for e in existing['events']}
        existing['events'].extend(e for e in source['events'] if e['eventId'] not in existing_ids)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(existing))
        os.chmod(destination, 0o644)
    append(args.journal, json.loads(Path(args.metadata).read_text()), args.phase, args.result,
           args.verification, args.initiator, args.rollback)
