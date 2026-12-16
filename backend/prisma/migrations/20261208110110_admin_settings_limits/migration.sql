-- AlterTable
ALTER TABLE "User" ADD COLUMN     "role" TEXT NOT NULL DEFAULT 'user';

-- CreateTable
CREATE TABLE "AppSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "dailyImageLimit" INTEGER NOT NULL DEFAULT 20,
    "dailyVideoLimit" INTEGER NOT NULL DEFAULT 5,
    "monthlyImageLimit" INTEGER NOT NULL DEFAULT 200,
    "monthlyVideoLimit" INTEGER NOT NULL DEFAULT 40,
    "maxConcurrentPerUser" INTEGER NOT NULL DEFAULT 3,
    "usageTimezone" TEXT NOT NULL DEFAULT 'UTC',
    "replicateApiToken" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");
