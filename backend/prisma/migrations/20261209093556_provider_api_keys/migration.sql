-- AlterTable
ALTER TABLE "AiModelConfig" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "ProviderApiKey" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "encryptedKey" TEXT NOT NULL,
    "keyHint" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "lastUsedAt" TIMESTAMP(3),
    "lastTestedAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestMessage" TEXT,
    "lastBalanceDisplay" TEXT,
    "lastBalanceNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" TEXT,

    CONSTRAINT "ProviderApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProviderApiKey_provider_isActive_idx" ON "ProviderApiKey"("provider", "isActive");

-- CreateIndex
CREATE INDEX "ProviderApiKey_provider_enabled_idx" ON "ProviderApiKey"("provider", "enabled");

-- CreateIndex
CREATE INDEX "ProviderApiKey_createdAt_idx" ON "ProviderApiKey"("createdAt");
