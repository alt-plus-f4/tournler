-- Per-map player stats from MatchZy's round_end / map_result events.
-- CreateTable
CREATE TABLE "player_map_stats" (
    "id" SERIAL NOT NULL,
    "match_id" INTEGER NOT NULL,
    "map_order" INTEGER NOT NULL,
    "steam_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "user_id" TEXT,
    "side" "match_slot" NOT NULL,
    "kills" INTEGER NOT NULL DEFAULT 0,
    "deaths" INTEGER NOT NULL DEFAULT 0,
    "assists" INTEGER NOT NULL DEFAULT 0,
    "headshot_kills" INTEGER NOT NULL DEFAULT 0,
    "damage" INTEGER NOT NULL DEFAULT 0,
    "rounds_played" INTEGER NOT NULL DEFAULT 0,
    "kast_rounds" INTEGER NOT NULL DEFAULT 0,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "stats" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "player_map_stats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "player_map_stats_user_id_idx" ON "player_map_stats"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "player_map_stats_match_id_map_order_steam_id_key" ON "player_map_stats"("match_id", "map_order", "steam_id");

