import 'server-only';
import { db } from '@/lib/db';
import { lineupReady, maxPoints, pickemPhase, playoffRounds, scorePicks, type PickemMatch, type PickemPhase, type PickemRound, type Picks } from './bracket';

const LEADERBOARD_SIZE = 50;

export interface PickemTeam {
	id: number;
	name: string;
	logo: string | null;
}

export interface PickemLeaderRow {
	userId: string;
	name: string | null;
	image: string | null;
	points: number;
	correct: number;
	decided: number;
	picks: number;
}

export interface PickemBoard {
	tournamentId: number;
	/** Pick'em only runs on single-elimination brackets. */
	supported: boolean;
	/** The tournament itself is over (a pick'em that never opened won't now). */
	finished: boolean;
	/** The bracket exists (the tournament has started) and its first playoff round knows both teams everywhere. */
	ready: boolean;
	phase: PickemPhase;
	opensAt: string | null;
	locksAt: string | null;
	stoppedAt: string | null;
	rounds: PickemRound[];
	maxPoints: number;
	teams: Record<number, PickemTeam>;
	/** The signed-in viewer's picks (empty for guests). */
	myPicks: Picks;
	signedIn: boolean;
	entrants: number;
	leaderboard: PickemLeaderRow[];
	/** Per match: how many entrants picked each team. Only filled once the pick'em has locked. */
	crowd: Record<number, Record<number, number>>;
}

/** Tournament id from a route slug (numeric id or exact name, like /standings and /predictions). */
export async function resolveTournamentId(slug: string): Promise<number | null> {
	const id = Number.parseInt(slug, 10);
	if (Number.isInteger(id) && String(id) === slug) return id;
	const t = await db.cs2Tournament.findFirst({ where: { name: slug }, select: { id: true } });
	return t?.id ?? null;
}

/** The playoff rounds of a tournament as pick'em sees them (WINNERS bracket only — no third-place match). */
export async function loadPlayoffRounds(tournamentId: number): Promise<PickemRound[]> {
	const matches = await db.matches.findMany({
		where: { tournamentId, bracketSlot: 'WINNERS', isPickup: false },
		select: { id: true, round: true, position: true, status: true, teamAId: true, teamBId: true, winnerId: true, nextMatchId: true, nextMatchSlot: true },
	});
	return playoffRounds(matches as PickemMatch[]);
}

export async function getPickemBoard(tournamentId: number, viewerId: string | null): Promise<PickemBoard | null> {
	const tournament = await db.cs2Tournament.findUnique({
		where: { id: tournamentId },
		select: { id: true, format: true, status: true, teams: { select: { id: true, name: true, logo: true } }, pickem: { select: { id: true, opensAt: true, locksAt: true, stoppedAt: true } } },
	});
	if (!tournament) return null;

	const supported = tournament.format === 'SINGLE_ELIMINATION';
	const rounds = supported ? await loadPlayoffRounds(tournament.id) : [];
	const event = tournament.pickem;
	const phase = pickemPhase(event);

	const allPicks = event ? await db.pickemPick.findMany({ where: { eventId: event.id }, select: { userId: true, matchId: true, pickedTeamId: true, updatedAt: true } }) : [];

	const byUser = new Map<string, { picks: Picks; lastAt: number; count: number }>();
	const crowd: PickemBoard['crowd'] = {};
	for (const p of allPicks) {
		const row = byUser.get(p.userId) ?? { picks: {}, lastAt: 0, count: 0 };
		row.picks[p.matchId] = p.pickedTeamId;
		row.lastAt = Math.max(row.lastAt, p.updatedAt.getTime());
		row.count += 1;
		byUser.set(p.userId, row);
		if (phase === 'locked') {
			const split = (crowd[p.matchId] ??= {});
			split[p.pickedTeamId] = (split[p.pickedTeamId] ?? 0) + 1;
		}
	}

	// Ranked by points, then correct picks, then whoever locked their bracket in first.
	const ranked = [...byUser.entries()]
		.map(([userId, r]) => ({ userId, ...scorePicks(rounds, r.picks), picks: r.count, lastAt: r.lastAt }))
		.sort((a, b) => b.points - a.points || b.correct - a.correct || a.lastAt - b.lastAt)
		.slice(0, LEADERBOARD_SIZE);
	const users = await db.user.findMany({ where: { id: { in: ranked.map((r) => r.userId) } }, select: { id: true, name: true, image: true } });
	const userById = new Map(users.map((u) => [u.id, u]));

	// Teams the bracket references — includes any that left the tournament's roster list since.
	const teamIds = new Set(rounds.flatMap((r) => r.matches.flatMap((m) => [m.teamAId, m.teamBId, m.winnerId])).filter((id): id is number => id !== null));
	const known = new Map(tournament.teams.map((t) => [t.id, t]));
	const missing = [...teamIds].filter((id) => !known.has(id));
	if (missing.length > 0) for (const t of await db.cs2Team.findMany({ where: { id: { in: missing } }, select: { id: true, name: true, logo: true } })) known.set(t.id, t);

	return {
		tournamentId: tournament.id,
		supported,
		finished: tournament.status === 'COMPLETED',
		ready: supported && lineupReady(rounds),
		phase,
		opensAt: event?.opensAt?.toISOString() ?? null,
		locksAt: event?.locksAt?.toISOString() ?? null,
		stoppedAt: event?.stoppedAt?.toISOString() ?? null,
		rounds,
		maxPoints: maxPoints(rounds),
		teams: Object.fromEntries([...known].filter(([id]) => teamIds.has(id))),
		myPicks: viewerId ? (byUser.get(viewerId)?.picks ?? {}) : {},
		signedIn: viewerId !== null,
		entrants: byUser.size,
		leaderboard: ranked.map(({ userId, points, correct, decided, picks }) => ({
			userId,
			name: userById.get(userId)?.name ?? null,
			image: userById.get(userId)?.image ?? null,
			points,
			correct,
			decided,
			picks,
		})),
		crowd,
	};
}
