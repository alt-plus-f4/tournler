import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { remoteImageDataUri } from '@/lib/og/kit';

const MAX_WIDTH = 800;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function sourceUrl(kind: string, id: string): Promise<string | null> {
	if (kind === 'player') return UUID.test(id) ? ((await db.user.findUnique({ where: { id }, select: { image: true } }))?.image ?? null) : null;
	if (!/^\d{1,9}$/.test(id)) return null;
	if (kind === 'team') return (await db.cs2Team.findUnique({ where: { id: Number(id) }, select: { logo: true } }))?.logo ?? null;
	if (kind === 'tournament') return (await db.cs2Tournament.findUnique({ where: { id: Number(id) }, select: { logoUrl: true } }))?.logoUrl ?? null;
	return null;
}

/**
 * GET /api/vmix/images/:kind/:id — a team logo, player photo or tournament logo as PNG (kind: team,
 * player, tournament). Uploads are stored as WebP or SVG, which vMix doesn't document support for.
 * Takes an id rather than a URL so it can't be used as an open image proxy.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
	try {
		const { kind, id } = await params;
		const dataUri = await remoteImageDataUri(await sourceUrl(kind, id), MAX_WIDTH);
		if (!dataUri) return NextResponse.json({ error: 'Image not found' }, { status: 404 });
		const png = Buffer.from(dataUri.slice(dataUri.indexOf(',') + 1), 'base64');
		// The feeds add ?v=, which changes with the picture, so caching for a day is safe.
		return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=86400' } });
	} catch (error) {
		console.error('Error serving vMix image:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}
