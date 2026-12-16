-- Per-provider image/video model preferences (preserve when switching providers)
ALTER TABLE "AppSettings" ADD COLUMN IF NOT EXISTS "providerModelPrefs" JSONB;
