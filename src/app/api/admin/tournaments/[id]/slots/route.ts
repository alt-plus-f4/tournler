import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';

async function guard(params: Promise<{ id: string }>) {
	const session = await getAuthSession();
	if (!session) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
	if (!(await userHasPermission(session.user.id, 'tournaments:manage'))) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
	const tournamentId = Number.parseInt((await params).id, 10);
	if (!Number.isInteger(tournamentId)) return { error: NextResponse.json({ error: 'Invalid tournament id' }, { status: 400 }) };
	return { tournamentId };
}

/** GET — slots with the teams available for each (the scheduling matrix on /admin/tournaments/[id]). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
	const g = await guard(params);
	if ('error' in g) return g.error;
	const slots = await db.tournamentTimeSlot.findMany({
		where: { tournamentId: g.tournamentId },
		orderBy: { startsAt: 'asc' },
		select: { id: true, stage: true, startsAt: true, availability: { select: { teamId: true } } },
	});
	return NextResponse.json({ slots: slots.map((s) => ({ id: s.id, stage: s.stage, startsAt: s.startsAt, teamIds: s.availability.map((a) => a.teamId) })) });
}

/** POST { stage: 'QUARTERFINAL' | 'SEMIFINAL', startsAt: ISO } — offer a kickoff time. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const g = await guard(params);
	if ('error' in g) return g.error;
	const body = await request.json().catch(() => null);
	const stage = body?.stage;
	const startsAt = new Date(body?.startsAt);
	if (stage !== 'QUARTERFINAL' && stage !== 'SEMIFINAL') return NextResponse.json({ error: 'stage must be QUARTERFINAL or SEMIFINAL' }, { status: 400 });
	if (Number.isNaN(startsAt.getTime())) return NextResponse.json({ error: 'Pick a date and time' }, { status: 400 });
	const exists = await db.tournamentTimeSlot.findFirst({ where: { tournamentId: g.tournamentId, stage, startsAt }, select: { id: true } });
	if (exists) return NextResponse.json({ error: 'That slot already exists' }, { status: 409 });
	const slot = await db.tournamentTimeSlot.create({ data: { tournamentId: g.tournamentId, stage, startsAt }, select: { id: true, stage: true, startsAt: true } });
	return NextResponse.json({ slot: { ...slot, teamIds: [] } }, { status: 201 });
}

/** DELETE ?slotId= — removes the slot and every team's availability for it. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
	const g = await guard(params);
	if ('error' in g) return g.error;
	const slotId = Number.parseInt(new URL(request.url).searchParams.get('slotId') ?? '', 10);
	const slot = await db.tournamentTimeSlot.findFirst({ where: { id: slotId, tournamentId: g.tournamentId }, select: { id: true } });
	if (!slot) return NextResponse.json({ error: 'Slot not found' }, { status: 404 });
	// relationMode = "prisma": the cascade is emulated by the client, but be explicit for raw clarity.
	await db.$transaction([db.teamSlotAvailability.deleteMany({ where: { slotId } }), db.tournamentTimeSlot.delete({ where: { id: slotId } })]);
	return NextResponse.json({ ok: true });
}
