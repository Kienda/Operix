import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { extendCalendarMonths, SubscriptionBillingService } from './subscription-billing.service';
import {
  AI_FEATURES,
  effectiveEntitlements,
  FEATURE_READINESS,
  PLAN_PRESETS,
} from './entitlements';
const savedKey = process.env.OPERIX_PAYMENT_EVIDENCE_KEY;
afterEach(() => {
  if (savedKey === undefined) delete process.env.OPERIX_PAYMENT_EVIDENCE_KEY;
  else process.env.OPERIX_PAYMENT_EVIDENCE_KEY = savedKey;
});
describe('Controlled launch invariants', () => {
  it('clamps month-end renewals instead of skipping a month', () => {
    expect(extendCalendarMonths(new Date('2026-01-31T10:15:00Z'), 1).toISOString()).toBe(
      '2026-02-28T10:15:00.000Z',
    );
    expect(extendCalendarMonths(new Date('2024-02-29T10:15:00Z'), 12).toISOString()).toBe(
      '2025-02-28T10:15:00.000Z',
    );
  });
  it('does not enable any AI feature in a default plan', () => {
    for (const plan of Object.values(PLAN_PRESETS))
      expect(plan.features.some((f) => AI_FEATURES.includes(f as never))).toBe(false);
    for (const key of AI_FEATURES)
      expect(FEATURE_READINESS[key]).toEqual({
        implemented: false,
        tested: false,
        defaultEnabled: false,
      });
  });
  it('a company override and a corrupt global release row still cannot activate unimplemented AI', async () => {
    const tx = {
      companyFeatureOverride: {
        findMany: vi.fn().mockResolvedValue([{ feature: 'ai_assistant', enabled: true }]),
      },
      platformFeatureRelease: {
        findMany: vi.fn().mockResolvedValue([{ key: 'ai_assistant', enabled: true }]),
      },
    };
    const effective = await effectiveEntitlements(tx as never, 'company', {
      features: ['documents', 'ai_assistant'],
      maxUsers: 2,
      maxBranches: 1,
    });
    expect(effective!.features).toEqual(['documents']);
  });
  it('a global release revocation overrides a company grant', async () => {
    const tx = {
      companyFeatureOverride: {
        findMany: vi.fn().mockResolvedValue([{ feature: 'inventory', enabled: true }]),
      },
      platformFeatureRelease: {
        findMany: vi.fn().mockResolvedValue([{ key: 'inventory', enabled: false }]),
      },
    };
    expect(
      (await effectiveEntitlements(tx as never, 'company', PLAN_PRESETS.essential))!.features,
    ).not.toContain('inventory');
  });
  it('requires a configured encryption key instead of persisting plaintext evidence', () => {
    delete process.env.OPERIX_PAYMENT_EVIDENCE_KEY;
    expect(() => new SubscriptionBillingService({} as never).evidenceKey()).toThrow(
      'encryption is not configured',
    );
  });
  it('authenticates evidence ciphertext and detects tampering', async () => {
    const key = randomBytes(32),
      iv = randomBytes(12),
      bytes = Buffer.from('%PDF-1.4 synthetic evidence'),
      cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from('own:payment:application/pdf'));
    const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
    process.env.OPERIX_PAYMENT_EVIDENCE_KEY = key.toString('base64');
    const row = {
      organizationId: 'own',
      paymentId: 'payment',
      ciphertext,
      iv,
      tag: cipher.getAuthTag(),
      sha256: createHash('sha256').update(bytes).digest('hex'),
      mimeType: 'application/pdf',
    };
    const service = new SubscriptionBillingService({
      subscriptionEvidence: { findFirst: vi.fn().mockResolvedValue(row) },
    } as never);
    expect((await service.evidence({ organizationId: 'own' } as never, 'id')).bytes).toEqual(bytes);
    row.ciphertext[0] ^= 1;
    await expect(service.evidence({ organizationId: 'own' } as never, 'id')).rejects.toThrow(
      'integrity check failed',
    );
  });
});
