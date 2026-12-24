import 'server-only';
import type { MatchSlot, Prisma } from '@prisma/client';
import { db } from '@/lib/db';

/**
 * Player stats from MatchZy. Its `round_end` and `map_result` events carry every player's stats for
 * the map so far (`MatchZyStatsTeam.players[].stats`, Match/MatchData.cs in mrc4tt/MatchZy), so each
 * event replaces that map's rows: a repeated event or a restored round needs no special handling.
 */

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0);

function parseTeam(team: unknown, side: MatchSlot) {
	const players = isObject(team) && Array.isArray(team.players) ? team.players : [];
	return players.flatMap((p) => {
		if (!isObject(p) || !isObject(p.stats) || p.is_bot === true) return [];
		const steamId = String(p.steamid ?? '');
		if (!/^\d{17}$/.test(steamId)) return [];
		const s = p.stats;
		return [
			{
				steamId,
				name: typeof p.name === 'string' ? p.name.slice(0, 64) : '',
				side,
				kills: count(s.kills),
				deaths: count(s.deaths),
				assists: count(s.assists),
				headshotKills: count(s.headshot_kills),
				damage: count(s.damage),
				roundsPlayed: count(s.rounds_played),
				kastRounds: count(s.kast),
				rating: typeof s.rating === 'number' && Number.isFinite(s.rating) ? s.rating : 0,
				stats: s as Prisma.InputJsonObject,
			},
		];
	});
}

/** Stores one event's stats for its map, then refreshes the match totals of the players in it. */
export async function recordMapStats(match: { id: number; isPickup: boolean; teamAId: number | null; teamBId: number | null }, mapOrder: number, body: Json): Promise<void> {
	const matchId = match.id;
	const players = [...new Map([...parseTeam(body.team1, 'TEAM_A'), ...parseTeam(body.team2, 'TEAM_B')].map((p) => [p.steamId, p])).values()];
	if (players.length === 0) return;

	// A late round_end must not undo a finished map's final numbers.
	if (body.event === 'round_end' && (await db.matchMap.count({ where: { matchId, order: mapOrder, status: 'COMPLETED' } })) > 0) return;

	const steamIds = players.map((p) => p.steamId);
	const accounts = await db.steamAccount.findMany({ where: { steamId: { in: steamIds } }, select: { steamId: true, userId: true } });
	const userIds = new Map(accounts.map((a) => [a.steamId, a.userId]));

	await db.$transaction([
		db.playerMapStat.deleteMany({ where: { matchId, mapOrder, steamId: { in: steamIds } } }),
		db.playerMapStat.createMany({ data: players.map((p) => ({ ...p, matchId, mapOrder, userId: userIds.get(p.steamId) ?? null })) }),
	]);

	const linked = [...userIds.values()];
	if (linked.length === 0) return;
	const rows = await db.playerMapStat.findMany({ where: { matchId, userId: { in: linked } }, select: { userId: true, side: true, kills: true, deaths: true, assists: true } });
	const totals = new Map<string, { side: MatchSlot; kills: number; deaths: number; assists: number }>();
	for (const row of rows) {
		if (!row.userId) continue;
		const t = totals.get(row.userId) ?? { side: row.side, kills: 0, deaths: 0, assists: 0 };
		totals.set(row.userId, { side: row.side, kills: t.kills + row.kills, deaths: t.deaths + row.deaths, assists: t.assists + row.assists });
	}
	await db.$transaction([
		db.playerMatchStat.deleteMany({ where: { matchId, userId: { in: [...totals.keys()] } } }),
		db.playerMatchStat.createMany({
			data: [...totals].map(([userId, { side, ...kda }]) => ({
				matchId,
				userId,
				...kda,
				// Pickups have no Cs2Team; see PlayerMatchStat.side.
				...(match.isPickup ? { side } : { teamId: side === 'TEAM_A' ? match.teamAId : match.teamBId }),
			})),
		}),
	]);
}

export interface AdvancedStats {
	/** Damage per round. */
	adr: number;
	hsPercent: number;
	kastPercent: number;
	/** MatchZy's per-map rating, weighted by rounds played. */
	rating: number;
}

/** Combines rows from any number of maps. Null until a full round has been played. */
export function advancedStats(rows: { kills: number; headshotKills: number; damage: number; roundsPlayed: number; kastRounds: number; rating: number }[]): AdvancedStats | null {
	const sum = (pick: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
	const rounds = sum((r) => r.roundsPlayed);
	if (rounds === 0) return null;
	const kills = sum((r) => r.kills);
	return {
		adr: sum((r) => r.damage) / rounds,
		hsPercent: kills > 0 ? (sum((r) => r.headshotKills) / kills) * 100 : 0,
		kastPercent: (sum((r) => r.kastRounds) / rounds) * 100,
		rating: sum((r) => r.rating * r.roundsPlayed) / rounds,
	};
}
