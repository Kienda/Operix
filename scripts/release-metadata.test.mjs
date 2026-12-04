import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseMetadata } from "./release-metadata.mjs";
test("public frontend receives an opaque fingerprint without administrative metadata", async () => {
  const previous = process.env.OPERIX_RELEASE_METADATA;
  process.env.OPERIX_RELEASE_METADATA = JSON.stringify(
    releaseMetadata({
      GITHUB_SHA: "a".repeat(40),
      GITHUB_RUN_ID: "1",
      GITHUB_RUN_ATTEMPT: "1",
      OPERIX_ENVIRONMENT: "staging",
    }),
  );
  try {
    const { default: config } = await import("../vite.config.mjs");
    const exposed = JSON.parse(config.define.__OPERIX_RELEASE__);
    assert.deepEqual(Object.keys(exposed).sort(), ["buildId", "version"]);
    assert.match(exposed.buildId, /^[a-f0-9]{64}$/);
    assert.ok(!JSON.stringify(exposed).includes("a".repeat(40)));
  } finally {
    if (previous === undefined) delete process.env.OPERIX_RELEASE_METADATA;
    else process.env.OPERIX_RELEASE_METADATA = previous;
  }
});
test("CI builds a single immutable release contract without a deployment timestamp", () => {
  const value = releaseMetadata({
    GITHUB_SHA: "a".repeat(40),
    GITHUB_RUN_ID: "12",
    GITHUB_RUN_ATTEMPT: "2",
    OPERIX_ENVIRONMENT: "staging",
    OPERIX_BUILD_TIME: "2026-12-03T00:00:00Z",
  });
  assert.equal(value.releaseId, "a".repeat(40) + "-12-2");
  assert.equal(value.frontendVersion, value.backendVersion);
  assert.equal(value.backendVersion, value.version);
  assert.equal(value.deployedAt, null);
});
test("malformed build identities and timestamps fail closed", () => {
  for (const override of [
    { GITHUB_SHA: "latest" },
    { GITHUB_RUN_ID: "../../x" },
    { OPERIX_ENVIRONMENT: "internal-url" },
    { OPERIX_BUILD_TIME: "invalid" },
  ])
    assert.throws(() =>
      releaseMetadata({
        GITHUB_SHA: "a".repeat(40),
        GITHUB_RUN_ID: "1",
        GITHUB_RUN_ATTEMPT: "1",
        ...override,
      }),
    );
});
