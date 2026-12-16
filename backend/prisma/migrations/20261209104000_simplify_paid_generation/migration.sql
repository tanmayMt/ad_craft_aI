-- Simplify billing: one paidGenerationAuthorized flag; drop multi-mode columns.
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "paidGenerationAuthorized" BOOLEAN NOT NULL DEFAULT false;

UPDATE "AppSettings"
SET "paidGenerationAuthorized" = CASE
  WHEN COALESCE("freeOnlyMode", false) = true THEN false
  WHEN COALESCE("replicatePaidAuthorized", false) = true OR COALESCE("falPaidAuthorized", false) = true THEN true
  WHEN COALESCE("automaticUsageMode", false) = true AND (
    COALESCE("replicatePaidAuthorized", false) = true OR COALESCE("falPaidAuthorized", false) = true
  ) THEN true
  ELSE COALESCE("paidGenerationAuthorized", false)
END;

ALTER TABLE "AppSettings" DROP COLUMN IF EXISTS "replicatePaidAuthorized";
ALTER TABLE "AppSettings" DROP COLUMN IF EXISTS "falPaidAuthorized";
ALTER TABLE "AppSettings" DROP COLUMN IF EXISTS "freeOnlyMode";
ALTER TABLE "AppSettings" DROP COLUMN IF EXISTS "automaticUsageMode";
ALTER TABLE "AppSettings" DROP COLUMN IF EXISTS "automaticProviderFallback";
