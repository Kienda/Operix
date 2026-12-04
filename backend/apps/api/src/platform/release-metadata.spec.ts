import { describe, expect, it } from 'vitest';
import { metadata, releaseComparison, releaseEvents } from './release-metadata';
const sha = 'a'.repeat(40),
  other = 'b'.repeat(40);
const build = {
  version: '1.0.0',
  frontendVersion: '1.0.0',
  backendVersion: '1.0.0',
  commitSha: sha,
  releaseId: sha + '-1-1',
  buildTime: '2026-12-03T00:00:00Z',
  deployedAt: null,
  environment: 'staging',
};
const event = (phase: string, at: string, overrides = {}) => ({
  metadata: build,
  eventId: 'event-' + phase,
  phase,
  at,
  result: 'succeeded',
  verification: 'passed',
  rollback: 'none',
  initiator: 'synthetic',
  ...overrides,
});
describe('Release identity and trusted chronology', () => {
  it('projects only validated fields and strips arbitrary secrets', () => {
    expect(
      metadata({ ...build, password: 'sensitive', environment: 'internal-host:1234' }),
    ).toEqual({ ...build, environment: null });
    expect(metadata(null).releaseId).toBeNull();
  });
  it('rejects malformed and mismatched source identities', () => {
    expect(
      releaseEvents([
        event('published', '2026-12-03T01:00:00Z', { metadata: { ...build, commitSha: other } }),
        event('untrusted', '2026-12-03T01:00:00Z'),
      ]),
    ).toEqual([]);
  });
  it('does not infer publication from matching version numbers or missing events', () => {
    expect(releaseComparison(metadata(build), metadata(build), []).newerReleaseAvailable).toBe(
      false,
    );
    expect(releaseComparison(metadata(null), metadata(null), []).warnings).toEqual([
      'missingMetadata',
    ]);
  });
  it('detects an actual newer publication, but not a historical older publication', () => {
    const events = releaseEvents([
      event('deployment', '2026-12-03T01:00:00Z'),
      event('published', '2026-12-03T02:00:00Z', {
        metadata: { ...build, commitSha: other, releaseId: other + '-2-1' },
      }),
    ]);
    expect(releaseComparison(metadata(build), metadata(build), events).warnings).toContain(
      'publishedUndeployed',
    );
    events[0].at = '2026-12-03T00:30:00Z';
    expect(releaseComparison(metadata(build), metadata(build), events).warnings).not.toContain(
      'publishedUndeployed',
    );
  });
  it('compares frontend/backend build age and versions without lexically ordering SemVer', () => {
    const newer = metadata({
      ...build,
      version: '2.0.0',
      commitSha: other,
      releaseId: other + '-2-1',
      buildTime: '2026-12-03T02:00:00Z',
    });
    expect(releaseComparison(metadata(build), newer, []).warnings).toEqual([
      'versionMismatch',
      'releaseMismatch',
      'frontendOlder',
    ]);
    expect(releaseComparison(newer, metadata(build), []).warnings).toContain('backendOlder');
  });
  it('detects failed and incomplete attempts separately from last success', () => {
    const events = releaseEvents([
      event('deployment', '2026-12-03T02:00:00Z', { eventId: 'failed', result: 'failed' }),
      event('deployment', '2026-12-03T01:00:00Z'),
    ]);
    expect(releaseComparison(metadata(build), metadata(build), events).warnings).toContain(
      'deploymentFailed',
    );
    expect(
      releaseComparison(metadata(build), metadata(build), events).lastSuccessfulDeployment?.at,
    ).toBe('2026-12-03T01:00:00Z');
    events[0].result = 'started';
    expect(releaseComparison(metadata(build), metadata(build), events).warnings).toContain(
      'deploymentIncomplete',
    );
  });
});
