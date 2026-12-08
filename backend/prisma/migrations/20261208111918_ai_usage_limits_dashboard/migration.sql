-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "generationsPaused" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "globalDailyImageLimit" INTEGER NOT NULL DEFAULT 500,
ADD COLUMN     "globalDailyVideoLimit" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "imageGenerationEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "pauseReason" TEXT,
ADD COLUMN     "videoGenerationEnabled" BOOLEAN NOT NULL DEFAULT true,
ALTER COLUMN "usageTimezone" SET DEFAULT 'Asia/Kolkata';

-- AlterTable
ALTER TABLE "GenerationJob" ADD COLUMN     "estimatedCostUsd" DOUBLE PRECISION,
ADD COLUMN     "quotaReserved" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "UsageCounter" ADD COLUMN     "imageReserved" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "videoReserved" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "dailyImageLimitOverride" INTEGER,
ADD COLUMN     "dailyVideoLimitOverride" INTEGER;

-- CreateTable
CREATE TABLE "GlobalUsageCounter" (
    "id" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "imageCount" INTEGER NOT NULL DEFAULT 0,
    "videoCount" INTEGER NOT NULL DEFAULT 0,
    "imageReserved" INTEGER NOT NULL DEFAULT 0,
    "videoReserved" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GlobalUsageCounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderPredictionSync" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'replicate',
    "externalId" TEXT NOT NULL,
    "model" TEXT,
    "status" TEXT NOT NULL,
    "source" TEXT,
    "predictTimeSec" DOUBLE PRECISION,
    "error" TEXT,
    "createdAtRemote" TIMESTAMP(3),
    "completedAtRemote" TIMESTAMP(3),
    "rawMetrics" JSONB,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProviderPredictionSync_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GlobalUsageCounter_periodKey_key" ON "GlobalUsageCounter"("periodKey");

-- CreateIndex
CREATE INDEX "ProviderPredictionSync_status_idx" ON "ProviderPredictionSync"("status");

-- CreateIndex
CREATE INDEX "ProviderPredictionSync_model_idx" ON "ProviderPredictionSync"("model");

-- CreateIndex
CREATE INDEX "ProviderPredictionSync_createdAtRemote_idx" ON "ProviderPredictionSync"("createdAtRemote");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderPredictionSync_provider_externalId_key" ON "ProviderPredictionSync"("provider", "externalId");

-- CreateIndex
CREATE INDEX "GenerationJob_type_status_idx" ON "GenerationJob"("type", "status");

-- CreateIndex
CREATE INDEX "GenerationJob_model_idx" ON "GenerationJob"("model");

-- CreateIndex
CREATE INDEX "UsageCounter_periodType_periodKey_idx" ON "UsageCounter"("periodType", "periodKey");
