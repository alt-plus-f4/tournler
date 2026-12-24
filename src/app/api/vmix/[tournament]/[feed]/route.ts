import { NextResponse } from 'next/server';
import { resolveTournamentId } from '@/lib/pickem/data';
import { getVmixTournament } from '@/lib/vmix/data';
import { VMIX_FEEDS } from '@/lib/vmix/feeds';
import { feedResponse, parseFormat } from '@/lib/vmix/format';

/**
 * GET /api/vmix/:tournament/:feed — vMix Data Source feeds: info, teams, players, bracket, games, stats.
 * JSON by default, ?format=xml or ?format=csv otherwise. Public on purpose: it only carries what
 * the public tournament and match pages already show. Columns: docs/VMIX_GUIDE.md.
 */
export async function GET(request: Request, { params }: { params: Promise<{ tournament: string; feed: string }> }) {
	try {
		const { tournament: slug, feed } = await params;
		const load = Object.hasOwn(VMIX_FEEDS, feed) ? VMIX_FEEDS[feed] : null;
		if (!load) return NextResponse.json({ error: `Unknown feed. Use one of: ${Object.keys(VMIX_FEEDS).join(', ')}` }, { status: 404 });

		const { searchParams } = new URL(request.url);
		const format = parseFormat(searchParams.get('format'));
		if (!format) return NextResponse.json({ error: 'format must be json, xml or csv' }, { status: 400 });

		const id = await resolveTournamentId(slug);
		const tournament = id === null ? null : await getVmixTournament(id);
		if (!tournament) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });

		return feedResponse(await load(tournament, searchParams), format);
	} catch (error) {
		console.error('Error building vMix feed:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}
