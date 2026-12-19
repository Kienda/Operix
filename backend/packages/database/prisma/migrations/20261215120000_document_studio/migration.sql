-- CreateTable
CREATE TABLE "BrandProfile" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "data" JSONB NOT NULL,
    "updatedBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentAsset" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "holderUserId" UUID,
    "holderName" TEXT NOT NULL DEFAULT '',
    "holderTitle" TEXT NOT NULL DEFAULT '',
    "kinds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requiresApproval" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "currentVersion" INTEGER NOT NULL DEFAULT 0,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentAssetVersion" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "ciphertext" BYTEA NOT NULL,
    "iv" BYTEA NOT NULL,
    "tag" BYTEA NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentAssetVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentAssetGrant" (
    "organizationId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentAssetGrant_pkey" PRIMARY KEY ("assetId","userId")
);

-- CreateTable
CREATE TABLE "DocumentAssetUse" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "sourceId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedBy" UUID NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedBy" UUID,
    "decidedAt" TIMESTAMP(3),
    "reason" TEXT,
    "documentId" UUID,
    "assetVersion" INTEGER,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "DocumentAssetUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentTemplate" (
    "id" UUID NOT NULL,
    "organizationId" UUID,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseKey" TEXT NOT NULL,
    "industries" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "draft" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "currentVersion" INTEGER NOT NULL DEFAULT 0,
    "createdBy" UUID NOT NULL,
    "updatedBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentTemplateVersion" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "layout" JSONB NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DocumentTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DocumentTemplateDefault" (
    "organizationId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentTemplateDefault_pkey" PRIMARY KEY ("organizationId","kind")
);

-- CreateTable
CREATE TABLE "DocumentTemplatePolicy" (
    "templateKey" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "planKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "organizationIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "updatedBy" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentTemplatePolicy_pkey" PRIMARY KEY ("templateKey")
);

-- CreateTable
CREATE TABLE "DocumentNumberScheme" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "kind" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "updatedBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentNumberScheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IssuedDocument" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "branchId" UUID,
    "customerId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "sourceId" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "requestId" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "templateKey" TEXT NOT NULL,
    "templateVersion" INTEGER NOT NULL,
    "language" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "drawing" BYTEA NOT NULL,
    "drawingHash" TEXT NOT NULL,
    "rendererVersion" INTEGER NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedBy" UUID,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,

    CONSTRAINT "IssuedDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BrandProfile_organizationId_branchId_key" ON "BrandProfile"("organizationId", "branchId");

-- CreateIndex
CREATE INDEX "DocumentAsset_organizationId_type_status_idx" ON "DocumentAsset"("organizationId", "type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAsset_organizationId_id_key" ON "DocumentAsset"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentAssetVersion_assetId_version_key" ON "DocumentAssetVersion"("assetId", "version");

-- CreateIndex
CREATE INDEX "DocumentAssetUse_organizationId_status_requestedAt_idx" ON "DocumentAssetUse"("organizationId", "status", "requestedAt");

-- CreateIndex
CREATE INDEX "DocumentAssetUse_assetId_kind_sourceId_idx" ON "DocumentAssetUse"("assetId", "kind", "sourceId");

-- CreateIndex
CREATE INDEX "DocumentTemplate_organizationId_kind_status_idx" ON "DocumentTemplate"("organizationId", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentTemplateVersion_templateId_version_key" ON "DocumentTemplateVersion"("templateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentNumberScheme_organizationId_prefix_key" ON "DocumentNumberScheme"("organizationId", "prefix");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentNumberScheme_organizationId_kind_branchId_key" ON "DocumentNumberScheme"("organizationId", "kind", "branchId");

-- CreateIndex
CREATE INDEX "IssuedDocument_organizationId_kind_createdAt_idx" ON "IssuedDocument"("organizationId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "IssuedDocument_organizationId_kind_sourceId_idx" ON "IssuedDocument"("organizationId", "kind", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "IssuedDocument_organizationId_id_key" ON "IssuedDocument"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "IssuedDocument_organizationId_requestId_key" ON "IssuedDocument"("organizationId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "IssuedDocument_organizationId_kind_number_revision_key" ON "IssuedDocument"("organizationId", "kind", "number", "revision");

-- AddForeignKey
ALTER TABLE "BrandProfile" ADD CONSTRAINT "BrandProfile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandProfile" ADD CONSTRAINT "BrandProfile_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAsset" ADD CONSTRAINT "DocumentAsset_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAsset" ADD CONSTRAINT "DocumentAsset_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAssetVersion" ADD CONSTRAINT "DocumentAssetVersion_organizationId_assetId_fkey" FOREIGN KEY ("organizationId", "assetId") REFERENCES "DocumentAsset"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAssetGrant" ADD CONSTRAINT "DocumentAssetGrant_organizationId_assetId_fkey" FOREIGN KEY ("organizationId", "assetId") REFERENCES "DocumentAsset"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAssetGrant" ADD CONSTRAINT "DocumentAssetGrant_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "OrganizationUser"("organizationId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAssetUse" ADD CONSTRAINT "DocumentAssetUse_organizationId_assetId_fkey" FOREIGN KEY ("organizationId", "assetId") REFERENCES "DocumentAsset"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentAssetUse" ADD CONSTRAINT "DocumentAssetUse_organizationId_documentId_fkey" FOREIGN KEY ("organizationId", "documentId") REFERENCES "IssuedDocument"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentTemplate" ADD CONSTRAINT "DocumentTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentTemplateVersion" ADD CONSTRAINT "DocumentTemplateVersion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "DocumentTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentTemplateDefault" ADD CONSTRAINT "DocumentTemplateDefault_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentNumberScheme" ADD CONSTRAINT "DocumentNumberScheme_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentNumberScheme" ADD CONSTRAINT "DocumentNumberScheme_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssuedDocument" ADD CONSTRAINT "IssuedDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IssuedDocument" ADD CONSTRAINT "IssuedDocument_organizationId_branchId_fkey" FOREIGN KEY ("organizationId", "branchId") REFERENCES "Branch"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Constraints Prisma cannot express ---------------------------------------------------
-- NULL branchId means "whole company" and must also be unique.
CREATE UNIQUE INDEX "BrandProfile_company_key" ON "BrandProfile"("organizationId") WHERE "branchId" IS NULL;
CREATE UNIQUE INDEX "DocumentNumberScheme_company_kind_key" ON "DocumentNumberScheme"("organizationId","kind") WHERE "branchId" IS NULL;
-- One valid official document per source record; a replacement requires a recorded void.
CREATE UNIQUE INDEX "IssuedDocument_active_source_key" ON "IssuedDocument"("organizationId","kind","sourceId") WHERE "status"='ISSUED';
CREATE UNIQUE INDEX "DocumentAssetUse_open_request_key" ON "DocumentAssetUse"("assetId","kind","sourceId","requestedBy") WHERE "status" IN ('PENDING','APPROVED');

ALTER TABLE "DocumentAsset" ADD CONSTRAINT "DocumentAsset_check" CHECK ("type" IN ('LOGO','PHOTO','STAMP','SIGNATURE') AND "status" IN ('ACTIVE','INACTIVE','REVOKED') AND "currentVersion">=0);
ALTER TABLE "DocumentAssetVersion" ADD CONSTRAINT "DocumentAssetVersion_check" CHECK ("mimeType" IN ('image/png','image/jpeg') AND "width">0 AND "height">0 AND octet_length("iv")=12 AND octet_length("tag")=16 AND octet_length("ciphertext")<=512000);
ALTER TABLE "DocumentAssetUse" ADD CONSTRAINT "DocumentAssetUse_check" CHECK (
  "status" IN ('PENDING','APPROVED','REJECTED','USED')
  AND ("decidedBy" IS NULL OR "decidedBy"<>"requestedBy")
  AND ("status" NOT IN ('APPROVED','REJECTED') OR "decidedBy" IS NOT NULL)
  AND (("status"='USED') = ("documentId" IS NOT NULL AND "assetVersion" IS NOT NULL AND "usedAt" IS NOT NULL)));
ALTER TABLE "DocumentTemplate" ADD CONSTRAINT "DocumentTemplate_check" CHECK ("status" IN ('DRAFT','PUBLISHED','ARCHIVED') AND "currentVersion">=0 AND ("status"<>'PUBLISHED' OR "currentVersion">0));
ALTER TABLE "DocumentNumberScheme" ADD CONSTRAINT "DocumentNumberScheme_prefix_check" CHECK ("prefix" ~ '^[A-Z0-9]{1,8}(-[A-Z0-9]{1,8})?$');
ALTER TABLE "IssuedDocument" ADD CONSTRAINT "IssuedDocument_check" CHECK (
  "status" IN ('ISSUED','VOID') AND "revision">0 AND "total">=0 AND "language" IN ('fr','en','ar')
  AND ("currency"<>'GNF' OR "total"=trunc("total"))
  AND (("status"='VOID') = ("voidedBy" IS NOT NULL AND "voidedAt" IS NOT NULL AND "voidReason" IS NOT NULL)));

CREATE FUNCTION protect_issued_document() RETURNS trigger AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    RAISE EXCEPTION 'Issued documents must be retained' USING ERRCODE='23514';
  END IF;
  IF OLD."status"='VOID' OR NEW."status"<>'VOID'
    OR (to_jsonb(NEW)-'status'-'voidedBy'-'voidedAt'-'voidReason') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'voidedBy'-'voidedAt'-'voidReason') THEN
    RAISE EXCEPTION 'Issued documents are immutable; only a single void is allowed' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER issued_document_immutable BEFORE UPDATE OR DELETE ON "IssuedDocument" FOR EACH ROW EXECUTE FUNCTION protect_issued_document();

CREATE FUNCTION protect_document_version() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Published document versions are immutable' USING ERRCODE='23514';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER document_asset_version_immutable BEFORE UPDATE OR DELETE ON "DocumentAssetVersion" FOR EACH ROW EXECUTE FUNCTION protect_document_version();
CREATE TRIGGER document_template_version_immutable BEFORE UPDATE ON "DocumentTemplateVersion" FOR EACH ROW EXECUTE FUNCTION protect_document_version();

CREATE FUNCTION protect_document_asset_use() RETURNS trigger AS $$
BEGIN
  IF TG_OP='DELETE' OR OLD."status" IN ('USED','REJECTED') THEN
    RAISE EXCEPTION 'The stamp and signature register cannot be rewritten' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER document_asset_use_register BEFORE UPDATE OR DELETE ON "DocumentAssetUse" FOR EACH ROW EXECUTE FUNCTION protect_document_asset_use();

-- Expiring links may also point to an issued personalized document.
ALTER TABLE "DocumentShare" DROP CONSTRAINT "DocumentShare_visibility_check";
ALTER TABLE "DocumentShare" ADD CONSTRAINT "DocumentShare_visibility_check" CHECK (("visibility"='RECIPIENT' AND "recipientUserId" IS NOT NULL) OR ("visibility"='LINK' AND "recipientUserId" IS NULL AND "kind" IN ('invoice','payment_receipt','issued_document')));

-- Existing companies store role permissions as data. Only protected system roles receive the
-- new capabilities, matching the catalogue; custom roles stay exactly as configured.
UPDATE "Role" r SET "permissions" = r."permissions" || ARRAY(
  SELECT p FROM unnest(v.added) AS p WHERE NOT (p = ANY(r."permissions")))
FROM (VALUES
  ('company_owner', ARRAY['documents.issue','documents.void','documents.templates.manage','documents.brand.manage','documents.numbering.manage','documents.assets.manage','documents.stamps.apply','documents.signatures.apply']),
  ('company_admin', ARRAY['documents.issue','documents.void','documents.templates.manage','documents.brand.manage','documents.numbering.manage','documents.assets.manage','documents.stamps.apply','documents.signatures.apply']),
  ('branch_manager', ARRAY['documents.issue','documents.stamps.apply']),
  ('finance_manager', ARRAY['documents.issue','documents.void','documents.stamps.apply','documents.signatures.apply']),
  ('accountant', ARRAY['documents.issue','documents.stamps.apply']),
  ('sales_manager', ARRAY['documents.issue','documents.stamps.apply','documents.signatures.apply']),
  ('sales_representative', ARRAY['documents.issue'])
) AS v(key,added) WHERE r."isSystem"=true AND r."systemKey"=v.key;
