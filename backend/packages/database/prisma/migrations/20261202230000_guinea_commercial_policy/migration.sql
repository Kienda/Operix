ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'DRAFT';
ALTER TABLE "Subscription" ADD COLUMN "agreement" JSONB;
ALTER TABLE "PlatformBillingSettings" ADD COLUMN "publicPricingEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlatformBillingSettings" ADD COLUMN "commercial" JSONB NOT NULL DEFAULT '{}';
-- Preserve each existing assignment before future default-plan edits.
UPDATE "Subscription" s SET "agreement" = jsonb_build_object(
 'planName',p.name,'entitlements',p.entitlements,'amount',s."effectivePrice"::text,
 'currency',s.currency,'periodMonths',s."periodMonths",'source','legacy-assignment')
FROM "SubscriptionPlan" p WHERE p.id=s."planId";
ALTER TABLE "SubscriptionInvoice" DROP CONSTRAINT "SubscriptionInvoice_amount_state_check";
ALTER TABLE "SubscriptionInvoice" ADD CONSTRAINT "SubscriptionInvoice_amount_state_check" CHECK (
 amount>0 AND currency IN ('GNF','USD','EUR') AND (currency<>'GNF' OR amount=trunc(amount))
 AND "periodMonths" BETWEEN 1 AND 120 AND "graceDays" BETWEEN 0 AND 90
 AND status IN ('OPEN','PAID','VOID') AND ((status='PAID')=("activatedAt" IS NOT NULL)));
