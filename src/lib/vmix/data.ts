import 'server-only';
import { createHash } from 'node:crypto';
import type { BracketSlot, TournamentFormat } from '@prisma/client';
import { db } from '@/lib/db';
import { cachedQuery, REVALIDATE } from '@/lib/cache/cached-query';

/**
 * Reads behind the vMix feeds (src/lib/vmix/feeds.ts) and the bracket graphic. All cached and
 * flushed by the write that changes them (src/lib/cache/tags.ts), so a data source polling every
 * second costs no database queries between score changes.
 */

export const getVmixTournament = cachedQuery(
	async (id: number) =>
		db.cs2Tournament.findUnique({
			where: { id },
			select: { id: true, name: true, logoUrl: true, game: true, status: true, format: true, bestOf: true, location: true, prizePool: true, teamCapacity: true, _count: { select: { teams: true } } },
		}),
	['vmix-tournament'],
	{ tags: ['tournaments', 'teams'], revalidate: REVALIDATE.standard },
);
export type VmixTournament = NonNullable<Awaited<ReturnType<typeof getVmixTournament>>>;

export const getVmixTeams = cachedQuery(
	async (tournamentId: number) =>
		db.cs2Team.findMany({
			where: { cs2TournamentId: tournamentId },
			orderBy: { name: 'asc' },
			select: { id: true, name: true, logo: true, capitanId: true, members: { select: { id: true, name: true, image: true }, orderBy: { name: 'asc' } } },
		}),
	['vmix-teams'],
	{ tags: ['tournaments', 'teams', 'users'], revalidate: REVALIDATE.standard },
);

const side = { select: { id: true, name: true, logo: true } } as const;

export const getVmixMatches = cachedQuery(
	async (tournamentId: number) =>
		db.matches.findMany({
			where: { tournamentId, isPickup: false },
			orderBy: [{ bracketSlot: 'asc' }, { round: 'asc' }, { position: 'asc' }],
			select: {
				id: true,
				round: true,
				position: true,
				bracketSlot: true,
				status: true,
				bestOf: true,
				matchDate: true,
				scoreTeamA: true,
				scoreTeamB: true,
				winnerId: true,
				nextMatchId: true,
				teamA: side,
				teamB: side,
				maps: { orderBy: { order: 'asc' }, select: { mapName: true, order: true, status: true, scoreTeamA: true, scoreTeamB: true, winnerId: true } },
			},
		}),
	['vmix-matches'],
	{ tags: ['matches', 'tournaments', 'teams'], revalidate: REVALIDATE.live },
);
export type VmixMatch = Awaited<ReturnType<typeof getVmixMatches>>[number];

/** MatchZy's per-map player rows of one match. */
export const getVmixMapStats = cachedQuery(
	async (matchId: number) =>
		db.playerMapStat.findMany({
			where: { matchId },
			orderBy: { mapOrder: 'asc' },
			omit: { id: true, matchId: true, updatedAt: true },
			include: { user: { select: { name: true, image: true } } },
		}),
	['vmix-map-stats'],
	{ tags: ['matches', 'users'], revalidate: REVALIDATE.live },
);

/** Short content hash for `?v=`, so an image URL changes exactly when the picture does. */
export function versionOf(value: unknown): string {
	return createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 10);
}

/** A first-round walkover: decided with only one team in it. */
export function isWalkover(m: VmixMatch): boolean {
	return m.status === 'COMPLETED' && (!m.teamA || !m.teamB);
}

/** Last round number per bracket slot, needed to name rounds from the end ("Semi-final"). */
export function lastRounds(matches: VmixMatch[]): Map<BracketSlot, number> {
	const last = new Map<BracketSlot, number>();
	for (const m of matches) last.set(m.bracketSlot, Math.max(last.get(m.bracketSlot) ?? 0, m.round));
	return last;
}

export function stageName(m: Pick<VmixMatch, 'bracketSlot' | 'round'>, format: TournamentFormat, last: Map<BracketSlot, number>): string {
	if (m.bracketSlot === 'THIRD_PLACE') return 'Third place';
	if (m.bracketSlot === 'GRAND_FINAL') return m.round > 1 ? 'Grand final reset' : 'Grand final';
	const fromEnd = (last.get(m.bracketSlot) ?? m.round) - m.round;
	if (format === 'DOUBLE_ELIMINATION') {
		const bracket = m.bracketSlot === 'LOSERS' ? 'Lower' : 'Upper';
		return fromEnd === 0 ? `${bracket} final` : `${bracket} round ${m.round}`;
	}
	if (format === 'SINGLE_ELIMINATION') return ['Final', 'Semi-final', 'Quarter-final'][fromEnd] ?? `Round of ${2 ** (fromEnd + 1)}`;
	return `Round ${m.round}`;
}
