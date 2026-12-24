import { NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import { db } from '@/lib/db';
import { attachDemo, demoPathname } from '@/lib/cs2/demo-upload';
import { safeEqual } from '@/lib/helpers/safe-equal';

/**
 * POST /api/matches/[matchId]/demo
 *
 * Fallback for demos that can't go straight to Blob (see src/lib/cs2/demo-upload.ts). MatchZy posts
 * the raw .dem as the body, with the 0-based map number in `MatchZy-MapNumber`. The body is streamed
 * on to Blob. On Vercel, requests over 4.5 MB never get here.
 */
export async function POST(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
	try {
		const token = request.headers.get('x-game-server-token');
		const expectedToken = process.env.GAME_SERVER_TOKEN;
		if (!token || !expectedToken || !safeEqual(token, expectedToken)) {
			return NextResponse.json({ error: 'Invalid game server token' }, { status: 401 });
		}

		const { matchId } = await params;
		const id = Number.parseInt(matchId, 10);
		if (Number.isNaN(id)) return NextResponse.json({ error: 'Invalid match ID' }, { status: 400 });

		const match = await db.matches.findUnique({ where: { id }, select: { id: true } });
		if (!match) return NextResponse.json({ error: 'Match not found' }, { status: 404 });
		if (!request.body || request.headers.get('content-length') === '0') return NextResponse.json({ error: 'Empty demo upload' }, { status: 400 });

		const blob = await put(demoPathname(id), request.body, {
			access: 'public',
			addRandomSuffix: true,
			multipart: true,
			contentType: 'application/octet-stream',
			token: process.env.BLOB_READ_WRITE_TOKEN,
		});

		const mapNumber = request.headers.get('matchzy-mapnumber') ?? '';
		await attachDemo(id, /^\d+$/.test(mapNumber) ? Number(mapNumber) : undefined, blob.url);

		return NextResponse.json({ success: true, url: blob.url });
	} catch (error) {
		console.error('Error uploading match demo:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}
