import 'server-only';
import { db } from '@/lib/db';
import { sharedRead, SHARED_TTL } from '@/lib/cache/shared-read';
import { lineupReady, maxPoints, pickemPhase, playoffRounds, scorePicks, type PickemMatch, type PickemPhase, type PickemRound, type Picks } from './bracket';
import {
	fitSwissPicks,
	scoreSwissPicks,
	SWISS_MIN_ROUNDS,
	SWISS_POINTS,
	swissPickCount,
	swissField,
	swissRecords,
	swissRules,
	swissStarted,
	type SwissMatch,
	type SwissPicks,
	type SwissRecord,
	type SwissRules,
	type SwissSlot,
} from './swiss';

const LEADERBOARD_SIZE = 50;

export type PickemStageKind = 'swiss' | 'playoffs';

/** One stage of a pick'em. Each is its own tournament, with its own picks and leaderboard. */
export interface PickemStage {
	tournamentId: number;
	name: string;
	kind: PickemStageKind;
}

export interface PickemSwiss {
	rules: SwissRules;
	records: Record<number, SwissRecord>;
}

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
	/** Pick'em runs on single-elimination brackets and on Swiss tournaments of three rounds or more. */
	supported: boolean;
	kind: PickemStageKind;
	/** This tournament plus the stage it is linked to, Swiss first. */
	stages: PickemStage[];
	/** Swiss stage only; null too while there are not enough teams. */
	swiss: PickemSwiss | null;
	/** The tournament itself is over (a pick'em that never opened won't now). */
	finished: boolean;
	/** Playoffs: the bracket exists and its first round knows both teams everywhere. Swiss: the field is set and nothing has been played. */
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
	mySwissPicks: SwissPicks;
	signedIn: boolean;
	entrants: number;
	leaderboard: PickemLeaderRow[];
	/** Per match: how many entrants picked each team. Only filled once the pick'em has locked. */
	crowd: Record<number, Record<number, number>>;
	/** The same for the Swiss stage: per team, how many entrants put it in each slot. */
	swissCrowd: Record<number, Partial<Record<SwissSlot, number>>>;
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

/** A Swiss tournament's matches as pick'em sees them. */
export async function loadSwissMatches(tournamentId: number): Promise<SwissMatch[]> {
	const matches = await db.matches.findMany({
		where: { tournamentId, isPickup: false },
		select: { id: true, round: true, status: true, teamAId: true, teamBId: true, winnerId: true },
	});
	return matches as SwissMatch[];
}

/** The board for one viewer: the shared part plus their own picks. */
export async function getPickemBoard(tournamentId: number, viewerId: string | null, { fresh = false } = {}): Promise<PickemBoard | null> {
	const shared = await sharedRead(`pickem:${tournamentId}`, SHARED_TTL.crowd, () => loadPickemBoard(tournamentId), { fresh });
	if (!shared) return null;
	const own = viewerId ? shared.byUser.get(viewerId) : undefined;
	return { ...shared.board, myPicks: own?.picks ?? {}, mySwissPicks: own?.swissPicks ?? {}, signedIn: viewerId !== null };
}

interface Entry {
	picks: Picks;
	swissPicks: SwissPicks;
	lastAt: number;
	count: number;
}

/** Everything that is the same for every viewer, plus each entrant's picks to look the viewer's up in. */
async function loadPickemBoard(tournamentId: number) {
	const stage = { select: { id: true, name: true } } as const;
	const tournament = await db.cs2Tournament.findUnique({
		where: { id: tournamentId },
		select: {
			id: true,
			name: true,
			format: true,
			status: true,
			swissRounds: true,
			registrationOpen: true,
			teams: { select: { id: true, name: true, logo: true } },
			pickem: { select: { id: true, opensAt: true, locksAt: true, stoppedAt: true, playoffsTournament: stage } },
			pickemSwissStage: { select: { tournament: stage } },
		},
	});
	if (!tournament) return null;

	const kind: PickemStageKind = tournament.format === 'SWISS' ? 'swiss' : 'playoffs';
	const event = tournament.pickem;

	const stages: PickemStage[] = [{ tournamentId: tournament.id, name: tournament.name, kind }];
	if (kind === 'swiss' && event?.playoffsTournament) stages.push({ tournamentId: event.playoffsTournament.id, name: event.playoffsTournament.name, kind: 'playoffs' });
	const swissStage = kind === 'playoffs' ? tournament.pickemSwissStage?.tournament : null;
	if (swissStage) stages.unshift({ tournamentId: swissStage.id, name: swissStage.name, kind: 'swiss' });

	// Teams on the board: the whole field in the Swiss stage, whoever the bracket references in the
	// playoffs (either can include teams that have left the tournament's roster list since).
	const known = new Map(tournament.teams.map((t) => [t.id, t]));
	const byUser = new Map<string, Entry>();
	const entry = (userId: string, at: Date): Entry => {
		const row = byUser.get(userId) ?? { picks: {}, swissPicks: {}, lastAt: 0, count: 0 };
		row.lastAt = Math.max(row.lastAt, at.getTime());
		byUser.set(userId, row);
		return row;
	};

	let supported: boolean;
	let ready: boolean;
	let started = false;
	let rounds: PickemRound[] = [];
	let swiss: PickemSwiss | null = null;
	let points = 0;
	let teamIds: Set<number>;

	if (kind === 'swiss') {
		supported = (tournament.swissRounds ?? 0) >= SWISS_MIN_ROUNDS;
		const [matches, allPicks] = await Promise.all([
			loadSwissMatches(tournament.id),
			event ? db.pickemSwissPick.findMany({ where: { eventId: event.id }, select: { userId: true, teamId: true, slot: true, updatedAt: true } }) : [],
		]);
		teamIds = new Set(swissField([...known.keys()], matches));
		const rules = swissRules(teamIds.size, tournament.swissRounds);
		started = swissStarted(matches);
		// While sign-ups are open the field, and with it the number of slots, can still change.
		ready = rules !== null && !started && !(tournament.status === 'UPCOMING' && tournament.registrationOpen);
		if (rules) {
			swiss = { rules, records: swissRecords([...teamIds], matches, rules) };
			points = swissPickCount(rules) * SWISS_POINTS;
			for (const p of allPicks) entry(p.userId, p.updatedAt).swissPicks[p.teamId] = p.slot;
			for (const row of byUser.values()) {
				row.swissPicks = fitSwissPicks(row.swissPicks, [...teamIds], rules);
				row.count = Object.keys(row.swissPicks).length;
			}
		}
	} else {
		supported = tournament.format === 'SINGLE_ELIMINATION';
		const [loaded, allPicks] = await Promise.all([
			supported ? loadPlayoffRounds(tournament.id) : [],
			event ? db.pickemPick.findMany({ where: { eventId: event.id }, select: { userId: true, matchId: true, pickedTeamId: true, updatedAt: true } }) : [],
		]);
		rounds = loaded;
		ready = supported && lineupReady(rounds);
		points = maxPoints(rounds);
		teamIds = new Set(rounds.flatMap((r) => r.matches.flatMap((m) => [m.teamAId, m.teamBId, m.winnerId])).filter((id): id is number => id !== null));
		for (const p of allPicks) {
			const row = entry(p.userId, p.updatedAt);
			row.picks[p.matchId] = p.pickedTeamId;
			row.count += 1;
		}
	}

	const missing = [...teamIds].filter((id) => !known.has(id));
	if (missing.length > 0) for (const t of await db.cs2Team.findMany({ where: { id: { in: missing } }, select: { id: true, name: true, logo: true } })) known.set(t.id, t);

	const phase = pickemPhase(event, { started });

	const crowd: PickemBoard['crowd'] = {};
	const swissCrowd: PickemBoard['swissCrowd'] = {};
	if (phase === 'locked') {
		for (const row of byUser.values()) {
			for (const [matchId, teamId] of Object.entries(row.picks)) {
				const split = (crowd[Number(matchId)] ??= {});
				split[teamId] = (split[teamId] ?? 0) + 1;
			}
			for (const [teamId, slot] of Object.entries(row.swissPicks)) {
				const split = (swissCrowd[Number(teamId)] ??= {});
				split[slot] = (split[slot] ?? 0) + 1;
			}
		}
	}

	// Ranked by points, then correct picks, then whoever finished their picks first.
	const ranked = [...byUser.entries()]
		.map(([userId, r]) => ({ userId, ...(swiss ? scoreSwissPicks(r.swissPicks, swiss.records, swiss.rules) : scorePicks(rounds, r.picks)), picks: r.count, lastAt: r.lastAt }))
		.sort((a, b) => b.points - a.points || b.correct - a.correct || a.lastAt - b.lastAt)
		.slice(0, LEADERBOARD_SIZE);
	const users = await db.user.findMany({ where: { id: { in: ranked.map((r) => r.userId) } }, select: { id: true, name: true, image: true } });
	const userById = new Map(users.map((u) => [u.id, u]));

	const board: Omit<PickemBoard, 'myPicks' | 'mySwissPicks' | 'signedIn'> = {
		tournamentId: tournament.id,
		supported,
		kind,
		stages,
		swiss,
		finished: tournament.status === 'COMPLETED',
		ready,
		phase,
		opensAt: event?.opensAt?.toISOString() ?? null,
		locksAt: event?.locksAt?.toISOString() ?? null,
		stoppedAt: event?.stoppedAt?.toISOString() ?? null,
		rounds,
		maxPoints: points,
		teams: Object.fromEntries([...known].filter(([id]) => teamIds.has(id))),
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
		swissCrowd,
	};
	return { board, byUser };
}
