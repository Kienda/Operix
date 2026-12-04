import { readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
export function frontendBuildId(value: ReleaseMetadata) {
  return createHash('sha256')
    .update(
      JSON.stringify(
        [
          'version',
          'commitSha',
          'releaseId',
          'buildTime',
          'environment',
          'frontendVersion',
          'backendVersion',
        ].map((key) => value[key as keyof ReleaseMetadata] ?? null),
      ),
    )
    .digest('hex');
}

export type ReleaseMetadata = {
  version: string | null;
  commitSha: string | null;
  releaseId: string | null;
  buildTime: string | null;
  deployedAt: string | null;
  environment: string | null;
  frontendVersion: string | null;
  backendVersion: string | null;
};
const text = (v: unknown, re: RegExp) => (typeof v === 'string' && re.test(v) ? v : null);
const date = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && Number.isFinite(Date.parse(v)) ? v : null;
export function metadata(value: unknown): ReleaseMetadata {
  const v = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const version = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?$/;
  return {
    version: text(v.version, version),
    commitSha: text(v.commitSha, /^[a-f0-9]{40}$/),
    releaseId: text(v.releaseId, /^[a-f0-9]{40}-\d+-\d+$/),
    buildTime: date(v.buildTime),
    deployedAt: date(v.deployedAt),
    environment: text(v.environment, /^(development|test|staging|production)$/),
    frontendVersion: text(v.frontendVersion, version),
    backendVersion: text(v.backendVersion, version),
  };
}
export function readJson(path: string | undefined): unknown {
  try {
    if (!path || statSync(path).size > 2_000_000) return null;
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}
export function runningRelease() {
  // Immutable image build identity. Runtime labels cannot substitute for it.
  try {
    return metadata(JSON.parse(process.env.OPERIX_RELEASE_METADATA ?? '{}'));
  } catch {
    return metadata(null);
  }
}
export type ReleaseEvent = {
  metadata: ReleaseMetadata;
  eventId: string;
  at: string;
  result: string;
  verification: string;
  initiator: string | null;
  rollback: string;
  phase: string;
};
export function releaseEvents(value: unknown): ReleaseEvent[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 2000)
    .flatMap((v) => {
      if (!v || typeof v !== 'object') return [];
      const m = metadata(v.metadata);
      if (
        !m.releaseId ||
        !m.commitSha ||
        !m.releaseId.startsWith(m.commitSha + '-') ||
        !m.version ||
        !m.environment ||
        !date(v.at) ||
        !text(v.eventId, /^[a-zA-Z0-9_.-]{1,160}$/) ||
        !['verified', 'published', 'deployment', 'live'].includes(v.phase) ||
        !['succeeded', 'failed', 'started'].includes(v.result) ||
        !['passed', 'failed', 'unknown'].includes(v.verification) ||
        !['none', 'requested', 'restored', 'failed', 'unknown'].includes(v.rollback)
      )
        return [];
      return [
        {
          metadata: m,
          eventId: v.eventId,
          at: v.at,
          phase: v.phase,
          result: v.result,
          verification: v.verification,
          rollback: v.rollback,
          initiator: text(v.initiator, /^[a-zA-Z0-9_.@-]{1,100}$/),
        },
      ];
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
export function releaseComparison(
  frontend: ReleaseMetadata,
  backend: ReleaseMetadata,
  events: ReleaseEvent[],
) {
  const warnings: string[] = [];
  if ([frontend, backend].some((m) => !m.version || !m.commitSha || !m.releaseId || !m.buildTime))
    warnings.push('missingMetadata');
  if (frontend.version && backend.version && frontend.version !== backend.version)
    warnings.push('versionMismatch');
  if (frontend.releaseId && backend.releaseId && frontend.releaseId !== backend.releaseId) {
    warnings.push('releaseMismatch');
    if (frontend.buildTime && backend.buildTime && frontend.buildTime !== backend.buildTime)
      warnings.push(
        Date.parse(frontend.buildTime) < Date.parse(backend.buildTime)
          ? 'frontendOlder'
          : 'backendOlder',
      );
  }
  const relevant = events.filter((e) => e.metadata.environment === backend.environment);
  const latest = (phase: string) =>
    relevant.find((e) => e.phase === phase && e.result === 'succeeded') ?? null;
  const published = latest('published'),
    verified = latest('verified'),
    deployed = latest('deployment');
  // Chronology from trusted events, never a version-string guess or a browser claim.
  if (
    published &&
    published.metadata.releaseId !== backend.releaseId &&
    deployed &&
    Date.parse(published.at) > Date.parse(deployed.at)
  )
    warnings.push('publishedUndeployed');
  const attempt = relevant.find((e) => e.phase === 'deployment');
  if (attempt?.result === 'failed') warnings.push('deploymentFailed');
  if (attempt?.result === 'started') warnings.push('deploymentIncomplete');
  return {
    warnings,
    latestVerified: verified,
    latestPublished: published,
    lastSuccessfulDeployment: deployed,
    deploymentStatus: attempt?.result ?? 'unknown',
    newerReleaseAvailable: warnings.includes('publishedUndeployed'),
    versionsMatch:
      frontend.version && backend.version ? frontend.version === backend.version : null,
  };
}
