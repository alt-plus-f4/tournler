-- Launch controls on the site settings singleton. Defaults keep the site as it is today (open).
ALTER TABLE "site_settings" ADD COLUMN "site_open" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "site_settings" ADD COLUMN "launch_at" TIMESTAMP(3);
ALTER TABLE "site_settings" ADD COLUMN "logins_enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "site_settings" ADD COLUMN "user_registration_enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "site_settings" ADD COLUMN "team_registration_enabled" BOOLEAN NOT NULL DEFAULT true;
