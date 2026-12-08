-- Runtime provider routing + paid flags on AppSettings
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "falApiKey" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "imageProvider" TEXT NOT NULL DEFAULT 'replicate';
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "videoProvider" TEXT NOT NULL DEFAULT 'replicate';
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "activeImageModelId" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "activeVideoModelId" TEXT;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "replicatePaidAuthorized" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "falPaidAuthorized" BOOLEAN NOT NULL DEFAULT false;

-- AI model catalog
CREATE TABLE IF NOT EXISTS "AiModelConfig" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "modelId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "docsUrl" TEXT,
    "capabilities" JSONB NOT NULL,
    "pricing" JSONB,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiModelConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiModelConfig_provider_modelId_key" ON "AiModelConfig"("provider", "modelId");
CREATE INDEX IF NOT EXISTS "AiModelConfig_provider_kind_enabled_idx" ON "AiModelConfig"("provider", "kind", "enabled");

-- Audit history
CREATE TABLE IF NOT EXISTS "ProviderConfigAudit" (
    "id" TEXT NOT NULL,
    "adminUserId" TEXT,
    "action" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProviderConfigAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProviderConfigAudit_createdAt_idx" ON "ProviderConfigAudit"("createdAt");
CREATE INDEX IF NOT EXISTS "ProviderConfigAudit_adminUserId_idx" ON "ProviderConfigAudit"("adminUserId");
