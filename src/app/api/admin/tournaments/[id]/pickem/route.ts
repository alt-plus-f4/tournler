import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';
import { pickemPhase } from '@/lib/pickem/bracket';
import { getPickemBoard, loadSwissMatches } from '@/lib/pickem/data';
import { SWISS_MIN_ROUNDS, swissStarted } from '@/lib/pickem/swiss';

const MAX_MINUTES = 60 * 24 * 14;

/**
 * POST /api/admin/tournaments/:id/pickem — the pick'em timer (tournaments:manage).
 *   { action: 'start', minutes }   open now, lock after `minutes` (or { locksAt } ISO)
 *   { action: 'extend', minutes }  push the lock back (also reopens a stopped/expired pick'em)
 *   { action: 'stop' }             lock right now
 *   { action: 'reset' }            back to not started — deletes every pick
 *   { action: 'link', playoffsTournamentId }  Swiss only: the bracket tournament that follows (null to unlink)
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
		if (!(await userHasPermission(session.user.id, 'tournaments:manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

		const tournamentId = Number.parseInt((await params).id, 10);
		const tournament = await db.cs2Tournament.findUnique({ where: { id: tournamentId }, select: { id: true, game: true, format: true, swissRounds: true, pickem: true } });
		if (!tournament) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
		const isSwiss = tournament.format === 'SWISS';
		if (isSwiss && (tournament.swissRounds ?? 0) < SWISS_MIN_ROUNDS) return NextResponse.json({ error: `Pick’em needs a Swiss of at least ${SWISS_MIN_ROUNDS} rounds` }, { status: 409 });
		if (!isSwiss && tournament.format !== 'SINGLE_ELIMINATION') return NextResponse.json({ error: 'Pick’em needs a Swiss stage or a single-elimination bracket' }, { status: 409 });

		const body = await request.json().catch(() => ({}));
		const action = body?.action;
		const now = new Date();
		const lockFrom = (base: Date): Date | null => {
			if (typeof body.locksAt === 'string') {
				const d = new Date(body.locksAt);
				return Number.isNaN(d.getTime()) || d <= now ? null : d;
			}
			const minutes = Number(body.minutes);
			if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_MINUTES) return null;
			return new Date(base.getTime() + minutes * 60_000);
		};

		const event = tournament.pickem;
		let data: { opensAt?: Date | null; locksAt?: Date | null; stoppedAt?: Date | null; playoffsTournamentId?: number | null };

		if (action === 'start') {
			const board = await getPickemBoard(tournament.id, null, { fresh: true });
			if (!board?.ready) {
				const error = isSwiss
					? 'The field isn’t set, or matches have started. Close registration with at least 4 teams, and open pick’em before the first match.'
					: 'The playoff line-up isn’t set yet. Start the tournament and finish the rounds before the quarter-finals first.';
				return NextResponse.json({ error }, { status: 409 });
			}
			const locksAt = lockFrom(now);
			if (!locksAt) return NextResponse.json({ error: 'Pick a lock time in the future (up to 14 days).' }, { status: 400 });
			data = { opensAt: now, locksAt, stoppedAt: null };
		} else if (action === 'extend') {
			if (!event?.opensAt) return NextResponse.json({ error: 'Start the pick’em first' }, { status: 409 });
			if (isSwiss && swissStarted(await loadSwissMatches(tournament.id))) return NextResponse.json({ error: 'The first match has started, so these picks stay locked' }, { status: 409 });
			const phase = pickemPhase(event);
			const base = phase === 'open' && event.locksAt ? event.locksAt : now;
			const locksAt = lockFrom(base);
			if (!locksAt) return NextResponse.json({ error: 'Pick a lock time in the future (up to 14 days).' }, { status: 400 });
			data = { locksAt, stoppedAt: null };
		} else if (action === 'stop') {
			if (pickemPhase(event) !== 'open') return NextResponse.json({ error: 'Pick’em isn’t open' }, { status: 409 });
			data = { stoppedAt: now };
		} else if (action === 'reset') {
			if (event) await db.$transaction([db.pickemPick.deleteMany({ where: { eventId: event.id } }), db.pickemSwissPick.deleteMany({ where: { eventId: event.id } })]);
			data = { opensAt: null, locksAt: null, stoppedAt: null };
		} else if (action === 'link') {
			if (!isSwiss) return NextResponse.json({ error: 'Link the playoffs from the Swiss tournament' }, { status: 409 });
			const target = body.playoffsTournamentId;
			if (target !== null) {
				const playoffs = Number.isInteger(target)
					? await db.cs2Tournament.findUnique({ where: { id: target }, select: { format: true, game: true, pickemSwissStage: { select: { tournamentId: true } } } })
					: null;
				if (!playoffs || playoffs.format !== 'SINGLE_ELIMINATION' || playoffs.game !== tournament.game) {
					return NextResponse.json({ error: 'Pick a single-elimination tournament of the same game' }, { status: 400 });
				}
				if (playoffs.pickemSwissStage && playoffs.pickemSwissStage.tournamentId !== tournament.id) {
					return NextResponse.json({ error: 'That tournament is already linked to another Swiss stage' }, { status: 409 });
				}
			}
			data = { playoffsTournamentId: target };
		} else {
			return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
		}

		const saved = await db.pickemEvent.upsert({ where: { tournamentId }, create: { tournamentId, ...data }, update: data });
		// Replace the copy shared between viewers, so whoever opens the page next sees the change.
		await getPickemBoard(tournamentId, null, { fresh: true });
		return NextResponse.json({ opensAt: saved.opensAt, locksAt: saved.locksAt, stoppedAt: saved.stoppedAt, phase: pickemPhase(saved) });
	} catch (error) {
		console.error('Error updating pick’em:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}
