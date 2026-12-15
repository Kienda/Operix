"""Release provenance, immutable references, data continuity and publish fail-closed tests."""
import copy
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "deploy/scripts" / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


manifest = load("image-manifest")
release = load("release-images")
storage = load("support-storage")
REGISTRY = "471112967488.dkr.ecr.us-east-1.amazonaws.com"
RELEASE = "a" * 40 + "-1-1"


def fixture():
    return {"schema": 1, "release": RELEASE,
            "images": {n: REGISTRY + "/operix-" + n + "@sha256:" + "b" * 64 for n in manifest.NAMES},
            "storage": {"postgres": "16-alpine-uid70", "redis": "7.4-aof"}}


class ImageReleaseContracts(unittest.TestCase):
    def test_manifest_rejects_tags_wrong_account_repository_missing_images_and_format_changes(self):
        good = fixture()
        self.assertEqual(manifest.validate(good, REGISTRY, RELEASE), good)
        mutations = [lambda m: m["images"].pop("postgres"),
                     lambda m: m["images"].update(redis=REGISTRY + "/operix-redis:latest"),
                     lambda m: m["images"].update(postgres=REGISTRY + "/operix-api@sha256:" + "b" * 64),
                     lambda m: m["images"].update(redis=m["images"]["redis"].replace("471112967488", "000000000000")),
                     lambda m: m.update(release="b" * 40 + "-1-1"),
                     lambda m: m["storage"].update(postgres="16-bookworm-uid999")]
        for change in mutations:
            broken = copy.deepcopy(good)
            change(broken)
            with self.assertRaises(ValueError):
                manifest.validate(broken, REGISTRY, RELEASE)

    def test_storage_refuses_unknown_volumes_image_change_and_silent_reinitialization(self):
        good = fixture()
        desired = storage.check(good, None, set())
        self.assertEqual(storage.check(good, desired, set(storage.VOLUMES)), desired)
        for existing in ({storage.VOLUMES[0]}, set(storage.VOLUMES)):
            with self.assertRaises(ValueError):
                storage.check(good, None, existing)
        with self.assertRaises(ValueError):
            storage.check(good, desired, set())
        changed = fixture()
        changed["images"]["postgres"] = changed["images"]["postgres"].replace("b" * 64, "c" * 64)
        with self.assertRaises(ValueError):
            storage.check(changed, desired, set(storage.VOLUMES))

    def test_storage_accepts_only_an_exact_root_approved_same_contract_refresh(self):
        old = fixture()
        recorded = storage.check(old, None, set())
        new = fixture()
        for name in ("postgres", "redis"):
            new["images"][name] = new["images"][name].replace("b" * 64, "c" * 64)
        desired = storage.identity(new)
        approval = {"from": recorded, "to": desired}
        volumes = set(storage.VOLUMES)
        self.assertEqual(storage.classify(new, recorded, volumes, approval), "refresh")
        self.assertEqual(storage.classify(old, recorded, volumes, approval), "unchanged")
        other = copy.deepcopy(desired)
        other["images"]["redis"] = other["images"]["redis"].replace("c" * 64, "d" * 64)
        contract = fixture()
        contract["storage"]["postgres"] = "17-alpine-uid70"
        refusals = [(new, recorded, volumes, None),                                   # no approval
                    (new, recorded, volumes, {"from": recorded, "to": other}),        # different target
                    (new, recorded, volumes, {"from": desired, "to": desired}),       # different source
                    (new, recorded, volumes, {"to": desired}),                        # incomplete
                    (new, recorded, {storage.VOLUMES[0]}, approval),                  # missing volume
                    (contract, recorded, volumes, {"from": recorded, "to": storage.identity(contract)})]
        for case in refusals:
            with self.subTest(case=case[3]), self.assertRaises(ValueError):
                storage.check(*case)

    def test_refresh_approval_file_must_be_root_owned_and_private(self):
        if os.name != "posix":
            self.skipTest("POSIX ownership semantics")
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "approval"
            path.write_text("{}")
            path.chmod(0o644)
            with self.assertRaises(ValueError):
                storage.read_approval(path)
        self.assertIsNone(storage.read_approval(Path("/nonexistent/operix-approval")))

    def test_deploy_backs_up_before_refresh_and_never_refreshes_on_rollback(self):
        deploy = (ROOT / "deploy/scripts/deploy.sh").read_text()
        refresh = deploy.split("$SUPPORT_CHANGE == refresh ]]; then", 1)[1].split("\nfi\n", 1)[0]
        self.assertLess(refresh.index("compose stop web api"), refresh.index("operix_create_backup"))
        self.assertLess(refresh.index("operix_create_backup"), refresh.index("compose up -d --wait"))
        self.assertLess(refresh.index("compose up -d --wait"), refresh.index("support-storage.py\" adopt"))
        self.assertIn("Rollback never changes supporting images", deploy)
        self.assertEqual(deploy.count("== unchanged ]]"), 2)

    def test_scan_failure_for_each_image_prevents_every_push(self):
        env = {"CI": "true", "GITHUB_REF": "refs/heads/main", "OPERIX_SUPPORT_PUBLICATION_APPROVED": "true",
               "ACCOUNT": "471112967488", "GITHUB_SHA": "a" * 40, "GITHUB_RUN_ID": "1", "GITHUB_RUN_ATTEMPT": "1"}
        for failed_name in release.NAMES:
            def fail(image):
                if image == f"local/operix-{failed_name}:test":
                    raise subprocess.CalledProcessError(1, "Trivy")
            with self.subTest(image=failed_name), patch.dict(os.environ, env), patch.object(release, "build"), \
                    patch.object(release, "scan", side_effect=fail), patch.object(release, "run") as runner:
                with self.assertRaises(subprocess.CalledProcessError):
                    release.publish()
                self.assertFalse(any(call.args[:2] == ("docker", "push") for call in runner.call_args_list))

    def test_publication_refuses_without_separate_approval_or_from_pr(self):
        for ref, approval in [("refs/heads/main", "false"), ("refs/pull/10/merge", "true")]:
            with patch.dict(os.environ, {"CI": "true", "GITHUB_REF": ref, "OPERIX_SUPPORT_PUBLICATION_APPROVED": approval}), \
                    patch.object(release, "run") as runner:
                with self.assertRaises(SystemExit):
                    release.publish()
                runner.assert_not_called()

    def test_successful_publication_locks_registry_digests_after_exact_artifact_readback(self):
        env = {"CI": "true", "GITHUB_REF": "refs/heads/main", "OPERIX_SUPPORT_PUBLICATION_APPROVED": "true",
               "ACCOUNT": "471112967488", "GITHUB_SHA": "a" * 40, "GITHUB_RUN_ID": "1", "GITHUB_RUN_ATTEMPT": "1"}
        calls, lookups = [], {}
        def runner(*args, **kwargs):
            calls.append(args)
            if args[:3] == ("aws", "ecr", "batch-get-image"):
                name = args[args.index("--repository-name") + 1]
                lookups[name] = lookups.get(name, 0) + 1
                if lookups[name] == 1:
                    return json.dumps({"images": [], "failures": [{"failureCode": "ImageNotFound"}]})
                return json.dumps({"images": [{"imageId": {"imageDigest": "sha256:" + "b" * 64}}], "failures": []})
            if args[:3] == ("docker", "image", "inspect"):
                return "sha256:" + "c" * 64
            return ""
        with patch.dict(os.environ, env), patch.object(release, "build"), patch.object(release, "scan") as scanner, \
                patch.object(release, "run", side_effect=runner), patch.object(Path, "write_text") as writer:
            release.publish()
            self.assertEqual(sum(c[:2] == ("docker", "push") for c in calls), 7)
            self.assertEqual(sum(c[:2] == ("docker", "pull") for c in calls), 7)
            self.assertEqual(scanner.call_count, 14)
            locked = json.loads(writer.call_args.args[0])
            self.assertEqual(manifest.validate(locked, REGISTRY, RELEASE), fixture())

    def test_workflow_requires_all_security_jobs_and_separate_publication_approval(self):
        workflow = (ROOT / ".github/workflows/operix.yml").read_text()
        publish = workflow.split("  publish:", 1)[1].split("  staging:", 1)[0]
        for name in ("verify", "security", "images"):
            self.assertIn(f"needs.{name}.result == 'success'", publish)
        self.assertIn("vars.OPERIX_SUPPORT_PUBLICATION_APPROVED == 'true'", publish)
        self.assertNotIn("always()", publish)
        self.assertIn("--severity", (ROOT / "deploy/scripts/release-images.py").read_text())

    def test_push_to_main_publishes_and_deploys_but_pull_requests_cannot(self):
        workflow = (ROOT / ".github/workflows/operix.yml").read_text()
        publish = workflow.split("\n  publish:\n", 1)[1].split("\n  staging:\n", 1)[0]
        staging = workflow.split("\n  staging:\n", 1)[1].split("\n  release-summary:\n", 1)[0]
        self.assertIn("github.ref == 'refs/heads/main'", publish)
        self.assertIn("(github.event_name == 'push' || (github.event_name == 'workflow_dispatch' && inputs.publish == true))", publish)
        self.assertIn("needs: publish", staging)
        self.assertIn("(github.event_name == 'push' || inputs.deploy == true) && vars.OPERIX_STAGING_DEPLOY_ENABLED == 'true'", staging)
        self.assertNotIn("always()", staging)

    def test_release_status_explains_skips_without_credentials(self):
        workflow = (ROOT / ".github/workflows/operix.yml").read_text()
        status = re.split(r"\n  [a-z-]+:\n", workflow.split("\n  release-status:\n", 1)[1], maxsplit=1)[0]
        for name in ("OPERIX_AWS_ENABLED", "OPERIX_SUPPORT_PUBLICATION_APPROVED", "OPERIX_STAGING_DEPLOY_ENABLED"):
            self.assertIn(f"vars.{name}", status)
        for forbidden in ("id-token", "configure-aws-credentials", "secrets.", "environment:", "aws "):
            self.assertNotIn(forbidden, status)
        self.assertIn("title=Publish skipped", status)
        self.assertTrue((ROOT / "deploy/RELEASE.md").exists())
