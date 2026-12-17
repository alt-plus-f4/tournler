-- CreateEnum
CREATE TYPE "playoff_stage" AS ENUM ('QUARTERFINAL', 'SEMIFINAL');

-- CreateEnum
CREATE TYPE "activity_kind" AS ENUM ('TIKTOK', 'YOUTUBE_SHORT', 'POST');

-- AlterTable
ALTER TABLE "Cs2Tournament" ADD COLUMN     "registration_open" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "tournament_time_slots" (
    "id" SERIAL NOT NULL,
    "tournament_id" INTEGER NOT NULL,
    "stage" "playoff_stage" NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournament_time_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "team_slot_availability" (
    "id" SERIAL NOT NULL,
    "slot_id" INTEGER NOT NULL,
    "team_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "team_slot_availability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_items" (
    "id" SERIAL NOT NULL,
    "kind" "activity_kind" NOT NULL,
    "url" TEXT NOT NULL,
    "external_id" TEXT,
    "title" TEXT,
    "author" TEXT,
    "thumbnail_url" TEXT,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "published_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activity_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pickem_events" (
    "id" SERIAL NOT NULL,
    "tournament_id" INTEGER NOT NULL,
    "opens_at" TIMESTAMP(3),
    "locks_at" TIMESTAMP(3),
    "stopped_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pickem_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pickem_picks" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "match_id" INTEGER NOT NULL,
    "picked_team_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pickem_picks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tournament_time_slots_tournament_id_idx" ON "tournament_time_slots"("tournament_id");

-- CreateIndex
CREATE UNIQUE INDEX "tournament_time_slots_tournament_id_stage_starts_at_key" ON "tournament_time_slots"("tournament_id", "stage", "starts_at");

-- CreateIndex
CREATE INDEX "team_slot_availability_team_id_idx" ON "team_slot_availability"("team_id");

-- CreateIndex
CREATE UNIQUE INDEX "team_slot_availability_slot_id_team_id_key" ON "team_slot_availability"("slot_id", "team_id");

-- CreateIndex
CREATE INDEX "activity_items_is_published_published_at_idx" ON "activity_items"("is_published", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "pickem_events_tournament_id_key" ON "pickem_events"("tournament_id");

-- CreateIndex
CREATE INDEX "pickem_picks_event_id_idx" ON "pickem_picks"("event_id");

-- CreateIndex
CREATE INDEX "pickem_picks_user_id_idx" ON "pickem_picks"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "pickem_picks_event_id_user_id_match_id_key" ON "pickem_picks"("event_id", "user_id", "match_id");

