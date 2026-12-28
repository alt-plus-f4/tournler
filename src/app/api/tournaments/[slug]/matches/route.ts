import { db } from '@/lib/db';
import { PUBLIC_LIVE_HEADERS, sharedRead, SHARED_TTL } from '@/lib/cache/shared-read';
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

	const matches = await db.matches.findMany({
		where: { tournamentId: tournament.id },
		include: {
			teamA: {
				select: { id: true, name: true, logo: true },
			},
			teamB: {
				select: { id: true, name: true, logo: true },
			},
			winner: {
				select: { id: true, name: true, logo: true },
			},
		},
		orderBy: [{ bracketSlot: 'asc' }, { round: 'asc' }, { position: 'asc' }],
	});

	return { status: 200, body: { matches } };
}

/**
 * GET /api/tournaments/[slug]/matches
 * Fetch all matches for a tournament
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const { slug } = await params;
		const { status, body } = await sharedRead(`tournament-matches:${slug}`, SHARED_TTL.tournament, () => load(slug));
		return NextResponse.json(body, { status, headers: status === 200 ? PUBLIC_LIVE_HEADERS : undefined });
	} catch (error) {
		console.error('Error fetching matches:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}
