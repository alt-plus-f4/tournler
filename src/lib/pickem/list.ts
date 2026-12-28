import 'server-only';
import { db } from '@/lib/db';
import { cachedQuery, REVALIDATE } from '@/lib/cache/cached-query';
import { pickemPhase, type PickemPhase } from './bracket';
import { SWISS_MIN_ROUNDS } from './swiss';

const MAX_LISTED = 12;

/** Swiss and single-elimination tournaments that have run a pick'em or still can (not finished yet). */
const loadPickemTournaments = cachedQuery(
	async () =>
		db.cs2Tournament.findMany({
			where: {
				isSystem: false,
				AND: [
					{ OR: [{ format: 'SINGLE_ELIMINATION' }, { format: 'SWISS', swissRounds: { gte: SWISS_MIN_ROUNDS } }] },
					{ OR: [{ status: { in: ['ONGOING', 'UPCOMING'] } }, { pickem: { opensAt: { not: null } } }] },
				],
			},
			orderBy: { startDate: 'desc' },
			select: {
				id: true,
				name: true,
				game: true,
				status: true,
				format: true,
				startDate: true,
				pickem: { select: { opensAt: true, locksAt: true, stoppedAt: true, playoffsTournamentId: true } },
				// A Swiss pick'em locks with its first real match (not a bye).
				_count: { select: { matches: { where: { teamAId: { not: null }, teamBId: { not: null }, status: { not: 'SCHEDULED' } } } } },
			},
		}),
	['pickem-tournaments-v2'],
	{ tags: ['tournaments', 'matches'], revalidate: REVALIDATE.standard },
);

type PickemTournamentRow = Awaited<ReturnType<typeof loadPickemTournaments>>[number];
export type PickemTournament = Pick<PickemTournamentRow, 'id' | 'name' | 'game' | 'status'> & {
	phase: PickemPhase;
	/** Every tournament this entry covers: two when a Swiss stage is linked to its playoffs. */
	ids: number[];
};

/** Open now, then being scored, then about to open, then upcoming tournaments, then finished ones. */
function rank(t: PickemTournament): number {
	if (t.status === 'COMPLETED') return 4;
	if (t.phase === 'open') return 0;
	if (t.phase === 'locked') return 1;
	return t.status === 'ONGOING' ? 2 : 3;
}

/** Tournaments for /pickem, most relevant first. The phase is worked out per request: it depends on the clock. */
export async function listPickemTournaments(): Promise<PickemTournament[]> {
	const rows = await loadPickemTournaments();
	const items = rows.map((row) => {
		const phase = pickemPhase(row.pickem, { started: row.format === 'SWISS' && row._count.matches > 0 });
		return { row, item: { id: row.id, ids: [row.id], name: row.name, game: row.game, status: row.status, phase } as PickemTournament };
	});
	// Linked stages are one entry, standing at whichever of the two matters more right now.
	const byId = new Map(items.map((i) => [i.row.id, i]));
	for (const swiss of items) {
		const playoffs = byId.get(swiss.row.pickem?.playoffsTournamentId ?? -1);
		if (!playoffs) continue;
		const [shown, hidden] = rank(playoffs.item) < rank(swiss.item) ? [playoffs, swiss] : [swiss, playoffs];
		shown.item = { ...shown.item, name: swiss.row.name, ids: [swiss.row.id, playoffs.row.id] };
		byId.delete(hidden.row.id);
	}
	return [...byId.values()]
		.sort((a, b) => {
			const byRank = rank(a.item) - rank(b.item);
			if (byRank !== 0) return byRank;
			// Upcoming: soonest first. Everything else: newest first.
			const byDate = a.row.startDate.getTime() - b.row.startDate.getTime();
			return a.item.status === 'UPCOMING' ? byDate : -byDate;
		})
		.slice(0, MAX_LISTED)
		.map(({ item }) => item);
}
