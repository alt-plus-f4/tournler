import 'server-only';
import { db } from '@/lib/db';
import { cachedQuery, REVALIDATE } from '@/lib/cache/cached-query';
import { pickemPhase, type PickemPhase } from './bracket';

const MAX_LISTED = 12;

/** Single-elimination tournaments that have run a pick'em or still can (not finished yet). */
const loadPickemTournaments = cachedQuery(
	async () =>
		db.cs2Tournament.findMany({
			where: {
				isSystem: false,
				format: 'SINGLE_ELIMINATION',
				OR: [{ status: { in: ['ONGOING', 'UPCOMING'] } }, { pickem: { opensAt: { not: null } } }],
			},
			orderBy: { startDate: 'desc' },
			select: { id: true, name: true, game: true, status: true, startDate: true, pickem: { select: { opensAt: true, locksAt: true, stoppedAt: true } } },
		}),
	['pickem-tournaments'],
	{ tags: ['tournaments'], revalidate: REVALIDATE.standard },
);

type PickemTournamentRow = Awaited<ReturnType<typeof loadPickemTournaments>>[number];
export type PickemTournament = Pick<PickemTournamentRow, 'id' | 'name' | 'game' | 'status'> & { phase: PickemPhase };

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
	return rows
		.map((t) => ({ row: t, item: { id: t.id, name: t.name, game: t.game, status: t.status, phase: pickemPhase(t.pickem) } }))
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
