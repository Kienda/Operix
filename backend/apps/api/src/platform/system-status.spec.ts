import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemStatus } from './system.controller';
import type { DatabaseService } from './database.module';
import { frontendBuildId, metadata } from './release-metadata';
afterEach(() => vi.unstubAllEnvs());
describe('System diagnostics never invent dependency health', () => {
  it('resolves opaque frontend identities from trusted metadata and rejects invented identities', () => {
    const build = metadata({
      version: '1.0.0',
      frontendVersion: '1.0.0',
      backendVersion: '1.0.0',
      commitSha: 'a'.repeat(40),
      releaseId: 'a'.repeat(40) + '-1-1',
      environment: 'test',
      buildTime: '2026-12-03T00:00:00Z',
    });
    vi.stubEnv('OPERIX_RELEASE_METADATA', JSON.stringify(build));
    vi.stubEnv('OPERIX_RELEASE_JOURNAL', '');
    const status = new SystemStatus({} as DatabaseService);
    expect(status.frontend(frontendBuildId(build))).toEqual(build);
    expect(status.frontend('b'.repeat(64))).toEqual(metadata(null));
  });
  it('reports database failure safely and applies bounded query/transaction timeouts', async () => {
    const transaction = vi
      .fn()
      .mockRejectedValue(new Error('postgres://private-password@internal-host'));
    const status = new SystemStatus({ $transaction: transaction } as unknown as DatabaseService);
    expect(await status.database()).toBe('unavailable');
    expect(transaction.mock.calls[0][1]).toEqual({ timeout: 2000, maxWait: 1000 });
  });
  it('reports unknown when migration expectations or trusted observer files are absent', async () => {
    vi.stubEnv('OPERIX_MIGRATION_MANIFEST', '');
    vi.stubEnv('OPERIX_RELEASE_JOURNAL', '');
    vi.stubEnv('OPERIX_SERVICE_OBSERVATIONS', '');
    const status = new SystemStatus({} as DatabaseService);
    expect(await status.migrations()).toBe('unknown');
    expect(status.journal()).toEqual({ events: [], syncedAt: null, fresh: false });
    expect(status.observedServices()).toEqual({});
    expect(status.identity().deployedAt).toBeNull();
  });
});
