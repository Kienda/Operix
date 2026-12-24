-- Companies store role permissions as data, so a change to the catalogue does not reach them.
-- Only protected system roles are extended, matching the catalogue: people who issue documents
-- may also send them, an establishment manager may issue the invoices they already prepare, and
-- the sales manager gets back the document permissions a duplicate definition had dropped.
-- Custom roles stay exactly as configured.
UPDATE "Role" r SET "permissions" = r."permissions" || ARRAY(
  SELECT p FROM unnest(v.added) AS p WHERE NOT (p = ANY(r."permissions")))
FROM (VALUES
  ('branch_manager', ARRAY['invoices.issue','documents.share']),
  ('finance_manager', ARRAY['documents.share']),
  ('accountant', ARRAY['documents.share']),
  ('sales_manager', ARRAY['documents.issue','documents.stamps.apply','documents.signatures.apply','documents.share']),
  ('sales_representative', ARRAY['documents.share'])
) AS v(key,added) WHERE r."isSystem"=true AND r."systemKey"=v.key;
