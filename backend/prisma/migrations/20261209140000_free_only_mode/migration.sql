-- Free Only Mode: block all paid generation while preserving Admin prefs / sticky jobs
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "freeOnlyMode" BOOLEAN NOT NULL DEFAULT false;
