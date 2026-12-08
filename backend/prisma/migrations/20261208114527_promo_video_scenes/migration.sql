-- AlterTable
ALTER TABLE "GenerationJob" ADD COLUMN     "audioOptions" JSONB,
ADD COLUMN     "durationSec" INTEGER,
ADD COLUMN     "progress" JSONB,
ADD COLUMN     "providerRequestCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "videoMode" TEXT NOT NULL DEFAULT 'simple',
ADD COLUMN     "videoSource" TEXT;

-- CreateTable
CREATE TABLE "VideoScene" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "externalRequestId" TEXT,
    "outputUrl" TEXT,
    "cloudinaryUrl" TEXT,
    "error" TEXT,
    "providerRequestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoScene_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VideoScene_jobId_status_idx" ON "VideoScene"("jobId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "VideoScene_jobId_index_key" ON "VideoScene"("jobId", "index");

-- AddForeignKey
ALTER TABLE "VideoScene" ADD CONSTRAINT "VideoScene_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "GenerationJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
