import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('observer', Path(__file__).parents[1] / 'scripts/sync-release-catalog.py')
observer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(observer)


class ReleaseObserverTests(unittest.TestCase):
    def test_failed_catalog_read_preserves_the_existing_journal(self):
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'journal.json'
            path.write_text('{"events":[],"syncedAt":"2026-12-03T00:00:00Z"}')
            before=path.read_bytes()
            with patch.object(observer.subprocess,'run',side_effect=subprocess.TimeoutExpired('aws',20)):
                with self.assertRaises(subprocess.TimeoutExpired): observer.sync('synthetic-operix-bucket',path)
            self.assertEqual(path.read_bytes(),before)

    def test_service_and_migration_verdicts_come_from_bounded_actual_probe_results(self):
        def runner(args, **kwargs):
            self.assertLessEqual(kwargs['timeout'],3)
            if args[1]=='inspect':
                name=args[2]
                if name.endswith('web-1'): return subprocess.CompletedProcess(args,0,'healthy\n')
                if name.endswith('redis-1'): return subprocess.CompletedProcess(args,0,'unhealthy\n')
                if name.endswith('worker-1'): return subprocess.CompletedProcess(args,1,'')
                return subprocess.CompletedProcess(args,0,json.dumps({'releaseId':'a'*40+'-1-1'}))
            if 'node' in args: return subprocess.CompletedProcess(args,0,'["20261203000000_synthetic"]')
            return subprocess.CompletedProcess(args,0,'[{"name":"20261203000000_synthetic","finished":true,"rolledBack":false}]')
        with tempfile.TemporaryDirectory() as folder, patch.object(observer.subprocess,'run',side_effect=runner):
            path=Path(folder)/'health.json'
            observer.observe_services(path)
            value=json.loads(path.read_text())
            self.assertEqual(value['services'],{'frontend':'operational','redis':'unavailable','workers':'notConfigured'})
            self.assertEqual(value['migrationStatus'],'current')

    def test_catalog_bucket_is_not_a_client_supplied_url(self):
        with patch.object(observer.subprocess,'run') as runner:
            with self.assertRaises(ValueError): observer.sync('https://internal-host',Path('unused'))
            runner.assert_not_called()
