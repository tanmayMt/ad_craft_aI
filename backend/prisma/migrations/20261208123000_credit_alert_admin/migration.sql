-- Admin notification fields for insufficient provider credits
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "creditAlertActive" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "creditAlertMessage" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "creditAlertAt" TIMESTAMP(3);
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "creditAlertJobId" TEXT;
