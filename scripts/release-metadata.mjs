import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
export function releaseMetadata(env = process.env) {
  const version = JSON.parse(
    readFileSync(new URL("package.json", root)),
  ).version;
  let commitSha = env.GITHUB_SHA ?? null;
  if (!commitSha) {
    try {
      // A modified workspace must never claim to be the clean committed release.
      const dirty = execFileSync("git", ["status", "--porcelain"], {
        cwd: root,
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString()
        .trim();
      if (!dirty)
        commitSha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root })
          .toString()
          .trim();
    } catch {
      /* source archives have no commit identity */
    }
  }
  if (commitSha && !/^[a-f0-9]{40}$/.test(commitSha))
    throw Error("Invalid release commit");
  const releaseId =
    env.GITHUB_RUN_ID && commitSha
      ? `${commitSha}-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`
      : null;
  if (releaseId && !/^[a-f0-9]{40}-\d+-\d+$/.test(releaseId))
    throw Error("Invalid release identifier");
  const buildTime = env.OPERIX_BUILD_TIME ?? new Date().toISOString(),
    environment = env.OPERIX_ENVIRONMENT ?? "development";
  if (
    !["development", "test", "staging", "production"].includes(environment) ||
    !/^\d{4}-\d\d-\d\dT/.test(buildTime) ||
    !Number.isFinite(Date.parse(buildTime))
  )
    throw Error("Invalid build time or environment");
  return {
    version,
    commitSha,
    releaseId,
    buildTime,
    deployedAt: null,
    environment,
    frontendVersion: version,
    backendVersion: version,
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  process.stdout.write(JSON.stringify(releaseMetadata()));
