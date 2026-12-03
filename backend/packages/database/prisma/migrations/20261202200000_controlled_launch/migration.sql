-- AlterTable
ALTER TABLE "Invitation" ADD COLUMN     "billingOnboarding" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "PlatformBillingSettings" (
    "id" TEXT NOT NULL DEFAULT 'ght',
    "organizationId" UUID NOT NULL,
    "issuer" JSONB NOT NULL,
    "instructions" JSONB NOT NULL DEFAULT '{}',
    "updatedBy" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformBillingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformFeatureRelease" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT NOT NULL,
    "updatedBy" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformFeatureRelease_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "CompanyFeatureOverride" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "feature" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "configuration" JSONB NOT NULL DEFAULT '{}',
    "reason" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedBy" UUID,

    CONSTRAINT "CompanyFeatureOverride_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionAgent" (
    "userId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "registeredBy" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionAgent_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "SubscriptionInvoice" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "periodMonths" INTEGER NOT NULL,
    "graceDays" INTEGER NOT NULL DEFAULT 0,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "snapshot" JSONB NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),

    CONSTRAINT "SubscriptionInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionPayment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "recordedBy" UUID NOT NULL,
    "collectorId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedBy" UUID,
    "verifiedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "remittanceReference" TEXT,
    "collectionReceiptNumber" TEXT,
    "collectionSnapshot" JSONB,
    "receiptNumber" TEXT,
    "receiptSnapshot" JSONB,

    CONSTRAINT "SubscriptionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubscriptionEvidence" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "tag" BYTEA NOT NULL,
    "uploadedBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlatformBillingSettings_organizationId_key" ON "PlatformBillingSettings"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyFeatureOverride_requestId_key" ON "CompanyFeatureOverride"("requestId");

-- CreateIndex
CREATE INDEX "CompanyFeatureOverride_organizationId_feature_startsAt_expi_idx" ON "CompanyFeatureOverride"("organizationId", "feature", "startsAt", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionInvoice_requestId_key" ON "SubscriptionInvoice"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionInvoice_number_key" ON "SubscriptionInvoice"("number");

-- CreateIndex
CREATE INDEX "SubscriptionInvoice_organizationId_issuedAt_idx" ON "SubscriptionInvoice"("organizationId", "issuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionInvoice_organizationId_id_key" ON "SubscriptionInvoice"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_requestId_key" ON "SubscriptionPayment"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_collectionReceiptNumber_key" ON "SubscriptionPayment"("collectionReceiptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_receiptNumber_key" ON "SubscriptionPayment"("receiptNumber");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_organizationId_status_createdAt_idx" ON "SubscriptionPayment"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SubscriptionPayment_collectorId_status_idx" ON "SubscriptionPayment"("collectorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_method_reference_key" ON "SubscriptionPayment"("method", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPayment_organizationId_id_key" ON "SubscriptionPayment"("organizationId", "id");

-- CreateIndex
CREATE INDEX "SubscriptionEvidence_organizationId_paymentId_idx" ON "SubscriptionEvidence"("organizationId", "paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionEvidence_paymentId_sha256_key" ON "SubscriptionEvidence"("paymentId", "sha256");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_organizationId_id_key" ON "Subscription"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "PlatformBillingSettings" ADD CONSTRAINT "PlatformBillingSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyFeatureOverride" ADD CONSTRAINT "CompanyFeatureOverride_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionAgent" ADD CONSTRAINT "CollectionAgent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionAgent" ADD CONSTRAINT "CollectionAgent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionInvoice" ADD CONSTRAINT "SubscriptionInvoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionInvoice" ADD CONSTRAINT "SubscriptionInvoice_organizationId_subscriptionId_fkey" FOREIGN KEY ("organizationId", "subscriptionId") REFERENCES "Subscription"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionInvoice" ADD CONSTRAINT "SubscriptionInvoice_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_organizationId_invoiceId_fkey" FOREIGN KEY ("organizationId", "invoiceId") REFERENCES "SubscriptionInvoice"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "CollectionAgent"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubscriptionEvidence" ADD CONSTRAINT "SubscriptionEvidence_organizationId_paymentId_fkey" FOREIGN KEY ("organizationId", "paymentId") REFERENCES "SubscriptionPayment"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Billing is separate from customer-company money and rejects invalid state at the database boundary.
CREATE UNIQUE INDEX "SubscriptionInvoice_one_open" ON "SubscriptionInvoice"("subscriptionId") WHERE status='OPEN';
ALTER TABLE "SubscriptionInvoice" ADD CONSTRAINT "SubscriptionInvoice_amount_state_check" CHECK (
  amount>0 AND currency IN ('GNF','USD','EUR') AND (currency<>'GNF' OR amount=trunc(amount))
  AND "periodMonths" IN (1,6,12,24) AND "graceDays" BETWEEN 0 AND 90
  AND status IN ('OPEN','PAID','VOID') AND ((status='PAID')=("activatedAt" IS NOT NULL))
);
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_state_check" CHECK (
  amount>0 AND currency IN ('GNF','USD','EUR') AND (currency<>'GNF' OR amount=trunc(amount))
  AND method IN ('ORANGE_MONEY','BANK','CASH') AND length(reference)>0
  AND status IN ('PENDING','VERIFIED','REJECTED')
  AND ((method='CASH')=("collectorId" IS NOT NULL))
  AND (method<>'CASH' OR ("collectionReceiptNumber" IS NOT NULL AND "collectionSnapshot" IS NOT NULL AND status<>'REJECTED'))
  AND (status<>'VERIFIED' OR ("verifiedBy" IS NOT NULL AND "verifiedAt" IS NOT NULL AND "verifiedBy"<>"recordedBy" AND "receiptNumber" IS NOT NULL AND "receiptSnapshot" IS NOT NULL))
);
ALTER TABLE "SubscriptionEvidence" ADD CONSTRAINT "SubscriptionEvidence_size_check" CHECK (size BETWEEN 8 AND 512000 AND length(iv)=12 AND length(tag)=16 AND length(sha256)=64 AND "mimeType" IN ('application/pdf','image/png','image/jpeg'));
ALTER TABLE "CompanyFeatureOverride" ADD CONSTRAINT "CompanyFeatureOverride_dates_check" CHECK ("expiresAt">"startsAt" AND (("revokedAt" IS NULL)=("revokedBy" IS NULL)));

CREATE FUNCTION protect_subscription_billing() RETURNS trigger AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Subscription financial history must be retained' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='SubscriptionInvoice' THEN
    IF (to_jsonb(NEW)-'status'-'activatedAt') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'activatedAt')
      OR OLD.status<>'OPEN' THEN RAISE EXCEPTION 'Issued subscription invoice is immutable' USING ERRCODE='23514'; END IF;
    IF NEW.status='PAID' AND NEW.amount<>(SELECT COALESCE(sum(amount),0) FROM "SubscriptionPayment" WHERE "invoiceId"=NEW.id AND status='VERIFIED') THEN
      RAISE EXCEPTION 'Subscription invoice requires verified funds' USING ERRCODE='23514';
    END IF;
  ELSIF TG_TABLE_NAME='SubscriptionPayment' THEN
    IF (to_jsonb(NEW)-'status'-'verifiedBy'-'verifiedAt'-'decisionReason'-'remittanceReference'-'receiptNumber'-'receiptSnapshot')
      IS DISTINCT FROM (to_jsonb(OLD)-'status'-'verifiedBy'-'verifiedAt'-'decisionReason'-'remittanceReference'-'receiptNumber'-'receiptSnapshot')
      OR OLD.status<>'PENDING' THEN RAISE EXCEPTION 'Subscription payment is immutable' USING ERRCODE='23514'; END IF;
  ELSE
    RAISE EXCEPTION 'Payment evidence is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER subscription_invoice_immutable BEFORE UPDATE OR DELETE ON "SubscriptionInvoice" FOR EACH ROW EXECUTE FUNCTION protect_subscription_billing();
CREATE TRIGGER subscription_payment_immutable BEFORE UPDATE OR DELETE ON "SubscriptionPayment" FOR EACH ROW EXECUTE FUNCTION protect_subscription_billing();
CREATE TRIGGER subscription_evidence_immutable BEFORE UPDATE OR DELETE ON "SubscriptionEvidence" FOR EACH ROW EXECUTE FUNCTION protect_subscription_billing();

CREATE FUNCTION protect_feature_override() RETURNS trigger AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Feature override history must be retained' USING ERRCODE='23514'; END IF;
  IF (to_jsonb(NEW)-'revokedAt'-'revokedBy') IS DISTINCT FROM (to_jsonb(OLD)-'revokedAt'-'revokedBy') OR OLD."revokedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'Feature overrides must be revoked and replaced' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER feature_override_history BEFORE UPDATE OR DELETE ON "CompanyFeatureOverride" FOR EACH ROW EXECUTE FUNCTION protect_feature_override();
