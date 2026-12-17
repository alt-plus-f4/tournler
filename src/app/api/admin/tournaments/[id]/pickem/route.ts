import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';
import { lineupReady, pickemPhase } from '@/lib/pickem/bracket';
import { loadPlayoffRounds } from '@/lib/pickem/data';

const MAX_MINUTES = 60 * 24 * 14;

/**
 * POST /api/admin/tournaments/:id/pickem — the pick'em timer (tournaments:manage).
 *   { action: 'start', minutes }   open now, lock after `minutes` (or { locksAt } ISO)
 *   { action: 'extend', minutes }  push the lock back (also reopens a stopped/expired pick'em)
 *   { action: 'stop' }             lock right now
 *   { action: 'reset' }            back to not started — deletes every pick
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
		if (!(await userHasPermission(session.user.id, 'tournaments:manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

		const tournamentId = Number.parseInt((await params).id, 10);
		const tournament = await db.cs2Tournament.findUnique({ where: { id: tournamentId }, select: { id: true, format: true, pickem: true } });
		if (!tournament) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
		if (tournament.format !== 'SINGLE_ELIMINATION') return NextResponse.json({ error: 'Pick’em needs a single-elimination bracket' }, { status: 409 });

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
		let data: { opensAt?: Date | null; locksAt?: Date | null; stoppedAt?: Date | null };

		if (action === 'start') {
			if (!lineupReady(await loadPlayoffRounds(tournament.id))) {
				return NextResponse.json({ error: 'The playoff line-up isn’t set yet. Start the tournament and finish the rounds before the quarter-finals first.' }, { status: 409 });
			}
			const locksAt = lockFrom(now);
			if (!locksAt) return NextResponse.json({ error: 'Pick a lock time in the future (up to 14 days).' }, { status: 400 });
			data = { opensAt: now, locksAt, stoppedAt: null };
		} else if (action === 'extend') {
			if (!event?.opensAt) return NextResponse.json({ error: 'Start the pick’em first' }, { status: 409 });
			const phase = pickemPhase(event);
			const base = phase === 'open' && event.locksAt ? event.locksAt : now;
			const locksAt = lockFrom(base);
			if (!locksAt) return NextResponse.json({ error: 'Pick a lock time in the future (up to 14 days).' }, { status: 400 });
			data = { locksAt, stoppedAt: null };
		} else if (action === 'stop') {
			if (pickemPhase(event) !== 'open') return NextResponse.json({ error: 'Pick’em isn’t open' }, { status: 409 });
			data = { stoppedAt: now };
		} else if (action === 'reset') {
			if (event) await db.pickemPick.deleteMany({ where: { eventId: event.id } });
			data = { opensAt: null, locksAt: null, stoppedAt: null };
		} else {
			return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
		}

		const saved = await db.pickemEvent.upsert({ where: { tournamentId }, create: { tournamentId, ...data }, update: data });
		return NextResponse.json({ opensAt: saved.opensAt, locksAt: saved.locksAt, stoppedAt: saved.stoppedAt, phase: pickemPhase(saved) });
	} catch (error) {
		console.error('Error updating pick’em:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}
