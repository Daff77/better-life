ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "photo_url" text;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "has_password" boolean DEFAULT true NOT NULL;
