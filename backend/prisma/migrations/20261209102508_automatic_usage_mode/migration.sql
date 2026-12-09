-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "automaticProviderFallback" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "automaticUsageMode" BOOLEAN NOT NULL DEFAULT false;
