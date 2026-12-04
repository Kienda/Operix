import { SetMetadata } from '@nestjs/common';
export const IS_PUBLIC = 'operix:isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);
/**
 * Security/session actions that must stay reachable for an authenticated user
 * who still has to enroll MFA, or whose workspace is read-only (sign-out,
 * own profile, MFA enrollment).
 */
export const ACCOUNT_SECURITY = 'operix:accountSecurity';
export const AccountSecurity = () => SetMetadata(ACCOUNT_SECURITY, true);
/** Billing recovery (payments, upgrade requests and own notification preferences).
 * Does not bypass MFA, suspension or RBAC. */
export const BILLING_RECOVERY = 'operix:billingRecovery';
export const BillingRecovery = () => SetMetadata(BILLING_RECOVERY, true);
export const DOCUMENT_SECURITY = 'operix:documentSecurity';
export const DocumentSecurity = () => SetMetadata(DOCUMENT_SECURITY, true);
