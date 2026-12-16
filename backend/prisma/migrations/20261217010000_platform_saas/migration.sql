-- Recovered live schema already contains Conversation, ChatMessage, CreditWallet,
-- CreditTransaction, CreditReservation, Plan, Payment, PaymentEvent, BusinessSettings,
-- GeminiModel, AppSettings.capabilityRouting, AppSettings.pausedProviders, and
-- GenerationJob.creditsCharged/pricingSnapshot from earlier SaaS migrations that
-- are present in the database but missing from this local repository.
-- This migration is additive and must not recreate or overwrite those tables.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "planId" TEXT;

ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "capabilityRouting" JSONB;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "pausedProviders" JSONB;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "minMarginBps" INTEGER NOT NULL DEFAULT 3000;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "usdInrRate" DOUBLE PRECISION NOT NULL DEFAULT 85;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "paymentFeeBps" INTEGER NOT NULL DEFAULT 200;
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "taxBps" INTEGER NOT NULL DEFAULT 1800;

ALTER TABLE "AiModelConfig" ADD COLUMN IF NOT EXISTS "creditCost" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "AiModelConfig" ADD COLUMN IF NOT EXISTS "qualityTier" TEXT NOT NULL DEFAULT 'professional';
ALTER TABLE "AiModelConfig" ADD COLUMN IF NOT EXISTS "paidEligible" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AiModelConfig" ADD COLUMN IF NOT EXISTS "freeEligible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AiModelConfig" ADD COLUMN IF NOT EXISTS "lastVerifiedAt" TIMESTAMP(3);
ALTER TABLE "AiModelConfig" ADD COLUMN IF NOT EXISTS "lastVerificationStatus" TEXT;
ALTER TABLE "AiModelConfig" ADD COLUMN IF NOT EXISTS "isDefault" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "GenerationJob" ADD COLUMN IF NOT EXISTS "creditsCharged" INTEGER;
ALTER TABLE "GenerationJob" ADD COLUMN IF NOT EXISTS "pricingSnapshot" JSONB;

CREATE TABLE IF NOT EXISTS "CreditPackage" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" INTEGER NOT NULL,
    "priceInr" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "proposed" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CreditPackage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "UserSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'inactive',
    "razorpaySubscriptionId" TEXT,
    "currentPeriodEnd" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProviderWallet" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "purchasedCredits" DOUBLE PRECISION,
    "purchaseAmount" DOUBLE PRECISION NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "purchasedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "estimatedRemaining" DOUBLE PRECISION,
    "verifiedRemaining" DOUBLE PRECISION,
    "verifiedRemainingNote" TEXT,
    "consumption" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lowBalanceThreshold" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProviderWallet_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AiTemplate" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "capability" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AiTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AiTemplate_slug_key" ON "AiTemplate"("slug");
CREATE INDEX IF NOT EXISTS "UserSubscription_userId_status_idx" ON "UserSubscription"("userId", "status");
CREATE INDEX IF NOT EXISTS "ProviderWallet_provider_purchasedAt_idx" ON "ProviderWallet"("provider", "purchasedAt");

DO $$ BEGIN
  ALTER TABLE "User" ADD CONSTRAINT "User_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "UserSubscription" ADD CONSTRAINT "UserSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
