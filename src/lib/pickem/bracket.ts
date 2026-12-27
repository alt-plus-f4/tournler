/**
 * Playoff pick'em, HLTV-style: before the playoffs a user fills in the whole bracket — a winner for
 * every quarter-final, then a winner for each semi-final from the teams THEY advanced, then the
 * final. Picks are scored as the real matches finish; later rounds are worth more.
 *
 * Pure functions over the tournament's single-elimination WINNERS matches (bracket-generator.ts
 * wires each match to the one its winner plays next via nextMatchId/nextMatchSlot). Shared by the
 * API (validation, scoring) and the client (live bracket propagation while picking).
 */

export interface PickemMatch {
	id: number;
	round: number;
	position: number;
	status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED';
	teamAId: number | null;
	teamBId: number | null;
	winnerId: number | null;
	nextMatchId: number | null;
	nextMatchSlot: 'TEAM_A' | 'TEAM_B' | 'POOL' | null;
}

export interface PickemRound {
	round: number;
	/** "Quarter-finals" / "Semi-finals" / "Final" (or "Round of 16" if a bracket is bigger than 8 at its first playoff round — never, by construction). */
	label: string;
	/** Points a correct pick in this round is worth. */
	points: number;
	matches: PickemMatch[];
}

/** Picks keyed by match id → picked team id. */
export type Picks = Record<number, number>;

const ROUND_LABEL = ['Final', 'Semi-finals', 'Quarter-finals'] as const;

/**
 * The playoff rounds: the last (up to) three rounds of the winners bracket — every round with four
 * or fewer matches. Scoring doubles toward the final: QF 1, SF 2, Final 4.
 */
export function playoffRounds(all: PickemMatch[]): PickemRound[] {
	const byRound = new Map<number, PickemMatch[]>();
	for (const m of all) byRound.set(m.round, [...(byRound.get(m.round) ?? []), m]);
	const rounds = [...byRound.keys()].sort((a, b) => a - b).filter((r) => byRound.get(r)!.length <= 4);
	const last = rounds.at(-1);
	if (last === undefined) return [];
	return rounds
		.filter((r) => last - r <= 2)
		.map((round) => {
			const fromFinal = last - round;
			return { round, label: ROUND_LABEL[fromFinal], points: 4 >> fromFinal, matches: byRound.get(round)!.sort((a, b) => a.position - b.position) };
		});
}

/** A first-round walkover: one team, already decided. It feeds the next round but isn't picked. */
export function isBye(m: PickemMatch): boolean {
	return m.status === 'COMPLETED' && m.winnerId !== null && (m.teamAId === null || m.teamBId === null);
}

/**
 * The two teams a user's own bracket puts into `match`: real line-up in the first playoff round,
 * otherwise whoever they picked out of each feeder match (null until they have).
 */
export function predictedSides(match: PickemMatch, rounds: PickemRound[], picks: Picks): [number | null, number | null] {
	const first = rounds[0]?.round;
	if (match.round === first) return [match.teamAId, match.teamBId];
	const feeders = rounds.flatMap((r) => r.matches).filter((m) => m.nextMatchId === match.id);
	const side = (slot: 'TEAM_A' | 'TEAM_B'): number | null => {
		const feeder = feeders.find((f) => f.nextMatchSlot === slot);
		if (!feeder) return null;
		if (isBye(feeder)) return feeder.winnerId;
		return picks[feeder.id] ?? null;
	};
	return [side('TEAM_A'), side('TEAM_B')];
}

/** Whether every first-round playoff match knows both teams — the pick'em can't open before that. */
export function lineupReady(rounds: PickemRound[]): boolean {
	const first = rounds[0];
	if (!first) return false;
	return first.matches.every((m) => isBye(m) || (m.teamAId !== null && m.teamBId !== null));
}

/**
 * The rounds before the final, split into the half that feeds each side of it. Follows the bracket's
 * own links rather than positions, so a match always sits next to the one its winner goes to.
 */
export function bracketHalves(rounds: PickemRound[]): [PickemRound[], PickemRound[]] {
	const byId = new Map(rounds.flatMap((r) => r.matches).map((m) => [m.id, m]));
	const finalId = rounds.at(-1)?.matches[0]?.id;
	const isLeft = (match: PickemMatch): boolean => {
		let m: PickemMatch | undefined = match;
		while (m && m.nextMatchId !== finalId) m = m.nextMatchId === null ? undefined : byId.get(m.nextMatchId);
		return m?.nextMatchSlot === 'TEAM_A';
	};
	const half = (left: boolean) => rounds.slice(0, -1).map((r) => ({ ...r, matches: r.matches.filter((m) => isLeft(m) === left) }));
	return [half(true), half(false)];
}

/** Matches a user actually picks (everything but byes). */
export function pickableMatches(rounds: PickemRound[]): PickemMatch[] {
	return rounds.flatMap((r) => r.matches).filter((m) => !isBye(m));
}

/**
 * Drops every pick that no longer fits the user's own bracket — e.g. they changed a quarter-final
 * and their semi-final pick was the team they just knocked out. Rounds are walked in order so a
 * removal cascades. Returns a new object.
 */
export function prunePicks(rounds: PickemRound[], picks: Picks): Picks {
	const out: Picks = {};
	for (const round of rounds) {
		for (const m of round.matches) {
			if (isBye(m)) continue;
			const pick = picks[m.id];
			if (pick === undefined) continue;
			const sides = predictedSides(m, rounds, out);
			if (sides.includes(pick)) out[m.id] = pick;
		}
	}
	return out;
}

export interface PickScore {
	points: number;
	correct: number;
	/** Picks on matches that have finished. */
	decided: number;
}

export function scorePicks(rounds: PickemRound[], picks: Picks): PickScore {
	const score: PickScore = { points: 0, correct: 0, decided: 0 };
	for (const round of rounds) {
		for (const m of round.matches) {
			const pick = picks[m.id];
			if (pick === undefined || m.status !== 'COMPLETED' || m.winnerId === null) continue;
			score.decided += 1;
			if (pick === m.winnerId) {
				score.correct += 1;
				score.points += round.points;
			}
		}
	}
	return score;
}

export function maxPoints(rounds: PickemRound[]): number {
	return rounds.reduce((sum, r) => sum + r.points * r.matches.filter((m) => !isBye(m)).length, 0);
}

export type PickemPhase = 'not_started' | 'open' | 'locked';

export interface PickemWindow {
	opensAt: Date | string | null;
	locksAt: Date | string | null;
	stoppedAt: Date | string | null;
}

/**
 * Open from opensAt until locksAt (the countdown) or a manual stop, whichever comes first. `started`
 * is for the Swiss stage: one pick covers a team's whole run, so all of it locks with the first match.
 */
export function pickemPhase(event: PickemWindow | null, { started = false, now = Date.now() } = {}): PickemPhase {
	if (!event?.opensAt) return 'not_started';
	if (new Date(event.opensAt).getTime() > now) return 'not_started';
	if (started) return 'locked';
	if (event.stoppedAt) return 'locked';
	if (event.locksAt && new Date(event.locksAt).getTime() <= now) return 'locked';
	return 'open';
}
