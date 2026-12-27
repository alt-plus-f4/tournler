import { db } from '@/lib/db';
import { PUBLIC_LIVE_HEADERS, sharedRead, SHARED_TTL } from '@/lib/cache/shared-read';
import { computeRoundRobinStandings } from '@/lib/tournaments/bracket-advancement';
import { computeSwissStandings } from '@/lib/tournaments/swiss';
import { NextResponse } from 'next/server';

/** The whole answer; the same for every visitor, so they share it (see sharedRead). */
async function load(slug: string) {
	const tournamentId = Number.parseInt(slug, 10);
	const isNumericSlug = !Number.isNaN(tournamentId);

	const tournament = await db.cs2Tournament.findUnique({
		where: isNumericSlug ? { id: tournamentId } : { name: slug },
		include: { teams: { select: { id: true, name: true, logo: true } } },
	});

	if (!tournament) {
		return { status: 404, body: { error: 'Tournament not found' } };
	}

	if (tournament.format !== 'ROUND_ROBIN' && tournament.format !== 'SWISS') {
		return { status: 400, body: { error: 'Standings are only available for round-robin and Swiss tournaments' } };
	}

	const teamsById = new Map(tournament.teams.map((t) => [t.id, t]));

	if (tournament.format === 'SWISS') {
		const { standings } = await computeSwissStandings(db, tournament.id);
		const enriched = standings.map((s) => ({ ...s, team: teamsById.get(s.teamId) ?? null }));
		const currentRound = await db.matches.aggregate({ where: { tournamentId: tournament.id }, _max: { round: true } });
		return { status: 200, body: { standings: enriched, currentRound: currentRound._max.round ?? 0, totalRounds: tournament.swissRounds } };
	}

	const standings = await computeRoundRobinStandings(tournament.id);
	const enriched = standings.map((s) => ({ ...s, team: teamsById.get(s.teamId) ?? null }));

	return { status: 200, body: { standings: enriched } };
}

/**
 * GET /api/tournaments/[slug]/standings
 * Round-robin standings (wins/losses, head-to-head tiebreak) or Swiss standings (wins/losses,
 * Buchholz tiebreak, plus how many of the configured rounds have been generated so far). Not
 * meaningful for elimination formats, which use the bracket tree instead.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const { slug } = await params;
		const { status, body } = await sharedRead(`tournament-standings:${slug}`, SHARED_TTL.tournament, () => load(slug));
		return NextResponse.json(body, { status, headers: status === 200 ? PUBLIC_LIVE_HEADERS : undefined });
	} catch (error) {
		console.error('Error computing standings:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}
