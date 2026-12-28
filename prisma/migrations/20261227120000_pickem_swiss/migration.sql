-- CreateEnum
CREATE TYPE "pickem_swiss_slot" AS ENUM ('PERFECT', 'ADVANCE', 'WINLESS');

-- AlterTable
ALTER TABLE "pickem_events" ADD COLUMN     "playoffs_tournament_id" INTEGER;

-- CreateTable
CREATE TABLE "pickem_swiss_picks" (
    "id" SERIAL NOT NULL,
    "event_id" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "team_id" INTEGER NOT NULL,
    "slot" "pickem_swiss_slot" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pickem_swiss_picks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pickem_swiss_picks_user_id_idx" ON "pickem_swiss_picks"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "pickem_swiss_picks_event_id_user_id_team_id_key" ON "pickem_swiss_picks"("event_id", "user_id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "pickem_events_playoffs_tournament_id_key" ON "pickem_events"("playoffs_tournament_id");

