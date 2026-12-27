import type { PickScore } from './bracket';

/**
 * Swiss-stage pick'em, laid out like a CS2 Major's: which teams go 3-0, which get through with a
 * loss, and which go 0-3.
 *
 * Our Swiss tournaments play a fixed number of rounds for everyone, so a team keeps playing after
 * three wins. Its pick'em record is therefore frozen the moment it reaches the target of wins or
 * losses; what it does afterwards changes nothing. Pure functions, shared by the API and the client.
 */

export const SWISS_SLOTS = ['PERFECT', 'ADVANCE', 'WINLESS'] as const;
export type SwissSlot = (typeof SWISS_SLOTS)[number];

/** Picks keyed by team id: where the user put that team. */
export type SwissPicks = Record<number, SwissSlot>;

export interface SwissMatch {
	id: number;
	round: number;
	status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED';
	teamAId: number | null;
	teamBId: number | null;
	winnerId: number | null;
}

export interface SwissRules {
	/** Wins that take a team through (3 in a five-round Swiss). */
	target: number;
	/** Most losses a team can have and still reach the target. */
	maxLosses: number;
	/** How many teams go in each slot. */
	slots: Record<SwissSlot, number>;
}

export interface SwissRecord {
	wins: number;
	losses: number;
}

export type SwissResult = 'pending' | 'correct' | 'wrong';

const MIN_TEAMS = 4;
export const SWISS_MIN_ROUNDS = 3;
/** Points for a correct Swiss pick. */
export const SWISS_POINTS = 1;

/** Chance of at least `target` wins in `rounds` even matches: the share of the field that gets through. */
function shareThrough(rounds: number, target: number): number {
	let ways = 0;
	let choose = 1;
	for (let wins = 0; wins <= rounds; wins++) {
		if (wins >= target) ways += choose;
		choose = (choose * (rounds - wins)) / (wins + 1);
	}
	return ways / 2 ** rounds;
}

/** Slot counts for a field: 16 teams over 5 rounds gives the Major's 2 / 6 / 2. Null when it is too small. */
export function swissRules(teamCount: number, rounds: number | null): SwissRules | null {
	if (!rounds || rounds < SWISS_MIN_ROUNDS || teamCount < MIN_TEAMS) return null;
	const target = Math.floor(rounds / 2) + 1;
	const edge = Math.max(1, Math.floor(teamCount / 2 ** target));
	const through = Math.floor(teamCount * shareThrough(rounds, target));
	return { target, maxLosses: rounds - target, slots: { PERFECT: edge, ADVANCE: Math.max(1, through - edge), WINLESS: edge } };
}

export function swissPickCount(rules: SwissRules): number {
	return rules.slots.PERFECT + rules.slots.ADVANCE + rules.slots.WINLESS;
}

/**
 * The teams playing the stage: everyone in its matches (round one has the whole field), or everyone
 * registered while there are none. Not simply the registered teams, because a team belongs to one
 * tournament at a time and leaves this one when it joins the playoffs.
 */
export function swissField(registered: number[], matches: SwissMatch[]): number[] {
	const playing = new Set(matches.flatMap((m) => [m.teamAId, m.teamBId]).filter((id): id is number => id !== null));
	return playing.size > 0 ? [...playing] : registered;
}

/** Whether a real match (not a bye) has started: picks close then, timer or not. */
export function swissStarted(matches: SwissMatch[]): boolean {
	return matches.some((m) => m.teamAId !== null && m.teamBId !== null && m.status !== 'SCHEDULED');
}

/** Every team's record, frozen at `target` wins or losses. A bye counts as a win, as in the standings. */
export function swissRecords(teamIds: number[], matches: SwissMatch[], rules: SwissRules): Record<number, SwissRecord> {
	const records: Record<number, SwissRecord> = Object.fromEntries(teamIds.map((id) => [id, { wins: 0, losses: 0 }]));
	const done = matches.filter((m) => m.status === 'COMPLETED' && m.winnerId !== null).sort((a, b) => a.round - b.round);
	for (const m of done) {
		for (const id of [m.teamAId, m.teamBId]) {
			const record = id === null ? undefined : records[id];
			if (!record || record.wins >= rules.target || record.losses >= rules.target) continue;
			if (m.winnerId === id) record.wins += 1;
			else record.losses += 1;
		}
	}
	return records;
}

/** How a pick is doing. Wrong as soon as it can't come true any more, not only once the stage ends. */
export function swissResult(slot: SwissSlot, record: SwissRecord | undefined, rules: SwissRules): SwissResult {
	if (!record) return 'pending';
	const through = record.wins >= rules.target;
	if (slot === 'PERFECT') return record.losses > 0 ? 'wrong' : through ? 'correct' : 'pending';
	if (slot === 'WINLESS') return record.wins > 0 ? 'wrong' : record.losses >= rules.target ? 'correct' : 'pending';
	if (through) return record.losses > 0 ? 'correct' : 'wrong';
	return record.losses > rules.maxLosses ? 'wrong' : 'pending';
}

/**
 * Drops picks that no longer fit: a team that left the tournament, or more teams in a slot than it
 * holds (the field shrank after they picked). Lowest team ids stay, so everyone gets the same answer.
 */
export function fitSwissPicks(picks: SwissPicks, teamIds: number[], rules: SwissRules): SwissPicks {
	const left = { ...rules.slots };
	const out: SwissPicks = {};
	for (const id of [...teamIds].sort((a, b) => a - b)) {
		const slot = picks[id];
		if (!slot || left[slot] <= 0) continue;
		left[slot] -= 1;
		out[id] = slot;
	}
	return out;
}

export function scoreSwissPicks(picks: SwissPicks, records: Record<number, SwissRecord>, rules: SwissRules): PickScore {
	const score: PickScore = { points: 0, correct: 0, decided: 0 };
	for (const [teamId, slot] of Object.entries(picks)) {
		const result = swissResult(slot, records[Number(teamId)], rules);
		if (result === 'pending') continue;
		score.decided += 1;
		if (result === 'correct') {
			score.correct += 1;
			score.points += SWISS_POINTS;
		}
	}
	return score;
}

/** "3–0", "3–1 or 3–2", "0–3" for these rules. */
export function swissSlotRecord(slot: SwissSlot, rules: SwissRules): string {
	if (slot === 'PERFECT') return `${rules.target}–0`;
	if (slot === 'WINLESS') return `0–${rules.target}`;
	const losses = Array.from({ length: rules.maxLosses }, (_, i) => `${rules.target}–${i + 1}`);
	return losses.length > 2 ? `${losses[0]} to ${losses.at(-1)}` : losses.join(' or ');
}
