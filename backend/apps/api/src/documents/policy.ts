import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { STUDIO_KINDS } from './schema';

const limit = z.number().int().min(0).max(1000).nullable();
const policy = z.strictObject({
  kinds: z.array(z.enum(STUDIO_KINDS)).refine((v) => new Set(v).size === v.length),
  /** null = unlimited */
  maxTemplates: limit,
  maxStamps: limit,
  maxSignatures: limit,
  advancedLayout: z.boolean(),
  establishmentBranding: z.boolean(),
  approvals: z.boolean(),
});
export type StudioPolicy = z.infer<typeof policy>;

export function parseStudioPolicy(raw: unknown): StudioPolicy {
  const result = policy.safeParse(raw);
  if (!result.success) throw new BadRequestException('Invalid Document Studio entitlements');
  return result.data;
}

const kinds = [...STUDIO_KINDS];
const starter: StudioPolicy = {
  kinds,
  maxTemplates: 2,
  maxStamps: 1,
  maxSignatures: 0,
  advancedLayout: false,
  establishmentBranding: false,
  approvals: false,
};
const professional: StudioPolicy = {
  ...starter,
  maxTemplates: 10,
  maxStamps: 3,
  maxSignatures: 2,
  advancedLayout: true,
};
export const UNLIMITED_STUDIO: StudioPolicy = {
  kinds,
  maxTemplates: null,
  maxStamps: null,
  maxSignatures: null,
  advancedLayout: true,
  establishmentBranding: true,
  approvals: true,
};
/** Defaults per tier. A plan or a signed agreement may carry its own values instead. */
export const STUDIO_PLAN_DEFAULTS: Record<string, StudioPolicy> = {
  essential: starter,
  starter,
  professional,
  commerce: professional,
  business: {
    ...UNLIMITED_STUDIO,
    maxTemplates: 30,
    maxStamps: 10,
    maxSignatures: 10,
  },
  enterprise: UNLIMITED_STUDIO,
};
/** An unknown plan never receives more than the smallest tier. */
export const studioDefaults = (planKey: string): StudioPolicy =>
  Object.hasOwn(STUDIO_PLAN_DEFAULTS, planKey) ? STUDIO_PLAN_DEFAULTS[planKey] : starter;
