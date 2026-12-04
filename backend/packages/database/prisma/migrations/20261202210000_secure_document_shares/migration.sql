CREATE TABLE "DocumentShare" (
  "id" UUID NOT NULL, "organizationId" UUID NOT NULL, "tokenHash" TEXT NOT NULL,
  "kind" TEXT NOT NULL, "resourceId" UUID NOT NULL, "recipientUserId" UUID, "visibility" TEXT NOT NULL DEFAULT 'RECIPIENT', "snapshot" JSONB NOT NULL,
  "createdBy" UUID NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3),
  CONSTRAINT "DocumentShare_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DocumentShare_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DocumentShare_organizationId_recipientUserId_fkey" FOREIGN KEY ("organizationId","recipientUserId") REFERENCES "OrganizationUser"("organizationId","userId") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DocumentShare_expiry_check" CHECK ("expiresAt">"createdAt"),
  CONSTRAINT "DocumentShare_visibility_check" CHECK (("visibility"='RECIPIENT' AND "recipientUserId" IS NOT NULL) OR ("visibility"='LINK' AND "recipientUserId" IS NULL AND "kind" IN ('invoice','payment_receipt')))
);
CREATE UNIQUE INDEX "DocumentShare_tokenHash_key" ON "DocumentShare"("tokenHash");
CREATE INDEX "DocumentShare_organizationId_createdBy_createdAt_idx" ON "DocumentShare"("organizationId","createdBy","createdAt");
CREATE FUNCTION protect_document_share_snapshot() RETURNS trigger AS $$
BEGIN
  IF (to_jsonb(NEW)-'revokedAt') IS DISTINCT FROM (to_jsonb(OLD)-'revokedAt') OR OLD."revokedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'Shared document snapshot cannot be rewritten' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER document_share_snapshot BEFORE UPDATE ON "DocumentShare" FOR EACH ROW EXECUTE FUNCTION protect_document_share_snapshot();
