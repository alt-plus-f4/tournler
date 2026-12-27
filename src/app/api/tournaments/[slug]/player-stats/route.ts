import { db } from '@/lib/db';
import { PUBLIC_LIVE_HEADERS, sharedRead, SHARED_TTL } from '@/lib/cache/shared-read';
import { computeTournamentPlayerStats } from '@/lib/tournaments/player-stats';
import { flairByUserId } from '@/lib/helpers/player-flair';
import { NextResponse } from 'next/server';

/** The whole answer; the same for every visitor, so they share it (see sharedRead). */
async function load(slug: string) {
	const tournamentId = Number.parseInt(slug, 10);
	const isNumericSlug = !Number.isNaN(tournamentId);

	const tournament = await db.cs2Tournament.findUnique({
		where: isNumericSlug ? { id: tournamentId } : { name: slug },
	});

	if (!tournament) {
		return { status: 404, body: { error: 'Tournament not found' } };
	}

	const stats = await computeTournamentPlayerStats(tournament.id);
	// Verified badge + real FACEIT level per player (see src/lib/helpers/player-flair.ts).
	const flair = await flairByUserId(stats.map((s) => s.userId));
	return { status: 200, body: { stats: stats.map((s) => ({ ...s, verified: flair.get(s.userId)?.verified ?? null, faceitLevel: flair.get(s.userId)?.faceitLevel ?? null })) } };
}

/**
 * GET /api/tournaments/[slug]/player-stats
 * Per-player leaderboard (kills/deaths/assists/K-D) aggregated across every
 * match in the tournament that has reported player stats.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const { slug } = await params;
		const { status, body } = await sharedRead(`tournament-player-stats:${slug}`, SHARED_TTL.tournament, () => load(slug));
		return NextResponse.json(body, { status, headers: status === 200 ? PUBLIC_LIVE_HEADERS : undefined });
	} catch (error) {
		console.error('Error computing tournament player stats:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}
