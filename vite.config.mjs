import { defineConfig } from "vite";
import { releaseMetadata } from "./scripts/release-metadata.mjs";
import { createHash } from "node:crypto";
const metadata = process.env.OPERIX_RELEASE_METADATA
  ? JSON.parse(process.env.OPERIX_RELEASE_METADATA)
  : releaseMetadata();
const buildId = createHash("sha256")
  .update(
    JSON.stringify(
      [
        "version",
        "commitSha",
        "releaseId",
        "buildTime",
        "environment",
        "frontendVersion",
        "backendVersion",
      ].map((key) => metadata[key] ?? null),
    ),
  )
  .digest("hex");
export default defineConfig({
  define: {
    __OPERIX_RELEASE__: JSON.stringify({ version: metadata.version, buildId }),
  },
});
