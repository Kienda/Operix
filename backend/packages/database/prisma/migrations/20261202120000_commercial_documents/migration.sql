-- Additive only: existing invitation-only plans retain their legacy policy.
ALTER TABLE "SubscriptionPlan" ADD COLUMN "entitlements" JSONB;
ALTER TABLE "Payment" ADD COLUMN "data" JSONB NOT NULL DEFAULT '{}';

-- Historical commercial snapshots cannot be replaced after issue/verification.
-- Balances and payment status may still change through protected commands.
CREATE FUNCTION protect_commercial_snapshot() RETURNS trigger AS $$
BEGIN
  IF TG_TABLE_NAME = 'Invoice' THEN
    IF OLD."data" ? 'document' AND NEW."data" IS DISTINCT FROM OLD."data" THEN
      RAISE EXCEPTION 'Issued invoice content is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD."data" ? 'document' AND
      (NEW."customerId", NEW."branchId", NEW."currency", NEW."number", NEW."subtotal", NEW."tax", NEW."total")
      IS DISTINCT FROM
      (OLD."customerId", OLD."branchId", OLD."currency", OLD."number", OLD."subtotal", OLD."tax", OLD."total") THEN
      RAISE EXCEPTION 'Issued invoice values are immutable' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF OLD."data" ? 'receipt' AND NEW."data" IS DISTINCT FROM OLD."data" THEN
      RAISE EXCEPTION 'Issued receipt content is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD."data" ? 'receipt' AND
      (NEW."customerId", NEW."branchId", NEW."number", NEW."amount", NEW."currency", NEW."method", NEW."reference", NEW."receivedAt")
      IS DISTINCT FROM
      (OLD."customerId", OLD."branchId", OLD."number", OLD."amount", OLD."currency", OLD."method", OLD."reference", OLD."receivedAt") THEN
      RAISE EXCEPTION 'Verified payment values are immutable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER invoice_snapshot_immutable BEFORE UPDATE ON "Invoice"
FOR EACH ROW EXECUTE FUNCTION protect_commercial_snapshot();
CREATE TRIGGER receipt_snapshot_immutable BEFORE UPDATE ON "Payment"
FOR EACH ROW EXECUTE FUNCTION protect_commercial_snapshot();

CREATE FUNCTION prevent_issued_document_delete() RETURNS trigger AS $$
BEGIN
  IF OLD."data" ? 'document' OR OLD."data" ? 'receipt' THEN
    RAISE EXCEPTION 'Issued financial documents must be retained' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER invoice_snapshot_retained BEFORE DELETE ON "Invoice"
FOR EACH ROW EXECUTE FUNCTION prevent_issued_document_delete();
CREATE TRIGGER receipt_snapshot_retained BEFORE DELETE ON "Payment"
FOR EACH ROW EXECUTE FUNCTION prevent_issued_document_delete();
