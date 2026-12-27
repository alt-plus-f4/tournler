import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { wantsFresh } from '@/lib/viewer';
import { getPickemBoard, loadPlayoffRounds, loadSwissMatches, resolveTournamentId } from '@/lib/pickem/data';
import { SWISS_SLOTS, swissField, swissRules, swissStarted, type SwissPicks, type SwissSlot } from '@/lib/pickem/swiss';
import { pickemPhase, pickableMatches, prunePicks, type Picks } from '@/lib/pickem/bracket';

/** GET /api/tournaments/:slug/pickem: the pick'em board (Swiss stage or playoffs), leaderboard, and the viewer's own picks. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const { slug } = await params;
		const tournamentId = await resolveTournamentId(slug);
		if (tournamentId === null) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
		const session = await getAuthSession();
		const board = await getPickemBoard(tournamentId, session?.user.id ?? null, { fresh: await wantsFresh(request) });
		if (!board) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
		return NextResponse.json(board);
	} catch (error) {
		console.error('Error loading pick’em:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}

/**
 * PUT /api/tournaments/:slug/pickem: save all the viewer's picks at once, only while the pick'em is open.
 *
 * Swiss stage: `{ swissPicks: { [teamId]: 'PERFECT' | 'ADVANCE' | 'WINLESS' } }`. Locks for good when the
 * first match starts.
 *
 * Playoffs: `{ picks: { [matchId]: teamId } }`. Every pick has to fit the viewer's own bracket (a semi-final pick
 * must be a team they advanced from its quarter-final); a match that has already gone live keeps
 * whatever was stored for it.
 */
export async function PUT(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) return NextResponse.json({ error: 'Sign in to make picks' }, { status: 401 });

		const { slug } = await params;
		const tournamentId = await resolveTournamentId(slug);
		if (tournamentId === null) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });

		const event = await db.pickemEvent.findUnique({
			where: { tournamentId },
			select: { id: true, opensAt: true, locksAt: true, stoppedAt: true, tournament: { select: { format: true, swissRounds: true, teams: { select: { id: true } } } } },
		});
		if (pickemPhase(event) !== 'open' || !event) return NextResponse.json({ error: 'Pick’em is closed' }, { status: 409 });

		const body = await request.json().catch(() => null);

		if (event.tournament.format === 'SWISS') {
			const { teams, swissRounds } = event.tournament;
			const matches = await loadSwissMatches(tournamentId);
			const field = swissField(
				teams.map((t) => t.id),
				matches,
			);
			const rules = swissRules(field.length, swissRounds);
			if (!rules || swissStarted(matches)) return NextResponse.json({ error: 'Pick’em is closed' }, { status: 409 });
			const swissPicks = parseSwissPicks(body?.swissPicks, new Set(field));
			if (!swissPicks) return NextResponse.json({ error: 'Some picks aren’t valid. Refresh and try again.' }, { status: 400 });
			for (const slot of SWISS_SLOTS) {
				if (Object.values(swissPicks).filter((s) => s === slot).length > rules.slots[slot]) {
					return NextResponse.json({ error: 'Too many teams in one group. Refresh and try again.' }, { status: 400 });
				}
			}
			await db.$transaction([
				db.pickemSwissPick.deleteMany({ where: { eventId: event.id, userId: session.user.id } }),
				db.pickemSwissPick.createMany({ data: Object.entries(swissPicks).map(([teamId, slot]) => ({ eventId: event.id, userId: session.user.id, teamId: Number(teamId), slot })) }),
			]);
			return NextResponse.json({ swissPicks });
		}

		const raw = body?.picks;
		if (!raw || typeof raw !== 'object') return NextResponse.json({ error: 'Expected { picks: { matchId: teamId } }' }, { status: 400 });

		const rounds = await loadPlayoffRounds(tournamentId);
		const pickable = pickableMatches(rounds);
		const existing = await db.pickemPick.findMany({ where: { eventId: event.id, userId: session.user.id }, select: { matchId: true, pickedTeamId: true } });
		const stored: Picks = Object.fromEntries(existing.map((p) => [p.matchId, p.pickedTeamId]));

		const wanted: Picks = {};
		for (const m of pickable) {
			// Started matches are frozen at whatever the viewer had stored.
			if (m.status !== 'SCHEDULED') {
				if (stored[m.id] !== undefined) wanted[m.id] = stored[m.id];
				continue;
			}
			const team = Number(raw[m.id]);
			if (Number.isInteger(team)) wanted[m.id] = team;
		}
		const picks = prunePicks(rounds, wanted);
		if (Object.keys(picks).length !== Object.keys(wanted).length) {
			return NextResponse.json({ error: 'Some picks don’t fit your bracket. Refresh and try again.' }, { status: 400 });
		}

		await db.$transaction([
			db.pickemPick.deleteMany({ where: { eventId: event.id, userId: session.user.id } }),
			db.pickemPick.createMany({ data: Object.entries(picks).map(([matchId, pickedTeamId]) => ({ eventId: event.id, userId: session.user.id, matchId: Number(matchId), pickedTeamId })) }),
		]);

		return NextResponse.json({ picks });
	} catch (error) {
		console.error('Error saving pick’em:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}

/** The request's Swiss picks, or null if anything in them isn't a team of this tournament in a known slot. */
function parseSwissPicks(raw: unknown, teamIds: Set<number>): SwissPicks | null {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const picks: SwissPicks = {};
	for (const [key, slot] of Object.entries(raw)) {
		const teamId = Number(key);
		if (!teamIds.has(teamId) || !SWISS_SLOTS.includes(slot as SwissSlot)) return null;
		picks[teamId] = slot as SwissSlot;
	}
	return picks;
}
