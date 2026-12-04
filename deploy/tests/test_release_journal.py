import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
spec = importlib.util.spec_from_file_location('journal', Path(__file__).parents[1] / 'scripts/release-journal.py')
journal = importlib.util.module_from_spec(spec)
spec.loader.exec_module(journal)
class ReleaseJournalTests(unittest.TestCase):
    def metadata(self):
        return dict(version='1.0.0', frontendVersion='1.0.0', backendVersion='1.0.0', commitSha='a'*40,
                    releaseId='a'*40+'-1-1', environment='staging', buildTime='2026-12-03T00:00:00Z', deployedAt=None)
    def test_publication_and_failed_attempts_do_not_create_successful_deployment(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'journal.json'
            for phase, result in [('published', 'succeeded'), ('deployment', 'started'), ('deployment', 'failed')]:
                journal.append(path, self.metadata(), phase, result)
            events = json.loads(path.read_text())['events']
            self.assertFalse(any(e['phase']=='deployment' and e['result']=='succeeded' for e in events))
            self.assertTrue(all(e['metadata']['deployedAt'] is None for e in events))
            journal.append(path, self.metadata(), 'deployment', 'succeeded', 'passed')
            self.assertEqual(json.loads(path.read_text())['events'][0]['verification'], 'passed')
            self.assertIsNone(json.loads(path.read_text())['syncedAt'])
            self.assertEqual(len(list((path.parent/'events').glob('*.json'))),4)
    def test_invalid_identity_and_runtime_timestamp_are_rejected(self):
        for override in [dict(commitSha='b'*40), dict(deployedAt='2026-12-03T01:00:00Z'), dict(releaseId='latest')]:
            with self.assertRaises(ValueError): journal.validate_metadata({**self.metadata(), **override})
    def test_retry_is_idempotent_and_initiator_is_sanitized(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'journal.json'
            for _ in range(2): journal.append(path, self.metadata(), 'published', 'succeeded', initiator='http://internal:123')
            events = json.loads(path.read_text())['events']
            self.assertEqual(len(events), 1)
            self.assertIsNone(events[0]['initiator'])
