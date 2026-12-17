-- Site-wide cap on the number of teams (Admin → Settings → Launch); NULL = no limit.
ALTER TABLE "site_settings" ADD COLUMN "team_limit" INTEGER;
