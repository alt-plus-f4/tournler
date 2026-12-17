import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';
import { teamEligibility } from '@/lib/games/eligibility';
import { readLaunchSettings } from '@/lib/launch';
import { isAdminRole } from '@/lib/helpers/permission-map';

async function assertCanManageTeamRoster(userId: string, teamId: number) {
	const team = await db.cs2Team.findUnique({ where: { id: teamId }, select: { capitanId: true, members: { select: { id: true } } } });
	if (!team) return { ok: false as const, status: 404, error: 'Team not found' };

	const isMember = team.capitanId === userId || team.members.some((m) => m.id === userId);
	if (!isMember && !(await userHasPermission(userId, 'tournaments:manage'))) {
		return { ok: false as const, status: 403, error: 'Forbidden' };
	}

	return { ok: true as const };
}

/**
 * Validates the playoff time slots a team says it can play (`slotIds` from the register dialog)
 * against this tournament's offered slots: every id must belong to the tournament, and each stage
 * that has slots needs at least one pick. Returns the ids to store, or an error message.
 */
async function resolveAvailability(tournamentId: number, raw: unknown): Promise<{ ok: true; slotIds: number[] } | { ok: false; error: string }> {
	const slots = await db.tournamentTimeSlot.findMany({ where: { tournamentId }, select: { id: true, stage: true } });
	if (slots.length === 0) return { ok: true, slotIds: [] };
	const wanted = Array.isArray(raw) ? raw.map(Number).filter(Number.isInteger) : [];
	const valid = slots.filter((s) => wanted.includes(s.id));
	for (const stage of new Set(slots.map((s) => s.stage))) {
		if (!valid.some((s) => s.stage === stage)) {
			return { ok: false, error: `Pick at least one ${stage === 'QUARTERFINAL' ? 'quarter-final' : 'semi-final'} time your team can play.` };
		}
	}
	return { ok: true, slotIds: valid.map((s) => s.id) };
}

/** Replaces a team's availability for one tournament's slots (inside the caller's transaction). */
async function writeAvailability(tx: Pick<typeof db, 'teamSlotAvailability'>, tournamentId: number, teamId: number, slotIds: number[]) {
	await tx.teamSlotAvailability.deleteMany({ where: { teamId, slot: { tournamentId } } });
	if (slotIds.length > 0) await tx.teamSlotAvailability.createMany({ data: slotIds.map((slotId) => ({ slotId, teamId })), skipDuplicates: true });
}

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	const { slug } = await params;
	const url = new URL(request.url);
	const teamId = url.searchParams.get('teamId');

	if (!slug) {
		return NextResponse.json({ error: 'Missing tournament ID' }, { status: 400 });
	}

	const numericId = parseInt(slug, 10);

	if (isNaN(numericId)) {
		return NextResponse.json({ error: 'Invalid tournament ID' }, { status: 400 });
	}

	const tournament = await db.cs2Tournament.findUnique({
		where: { id: numericId },
		select: {
			teams: true,
		},
	});

	if (!tournament) {
		return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
	}

	if (teamId) {
		const id = parseInt(teamId, 10);
		const teamInTournament = tournament.teams.some((team) => team.id === id);
		const availability = teamInTournament ? await db.teamSlotAvailability.findMany({ where: { teamId: id, slot: { tournamentId: numericId } }, select: { slotId: true } }) : [];
		return NextResponse.json({ teamInTournament, slotIds: availability.map((a) => a.slotId) }, { status: 200 });
	}

	return NextResponse.json({ teams: tournament.teams }, { status: 200 });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

		const { slug } = await params;
		const tournamentId = parseInt(slug, 10);
		const { teamId } = await request.json();

		if (isNaN(tournamentId) || !teamId) {
			return NextResponse.json({ error: 'Invalid tournamentId or missing teamId' }, { status: 400 });
		}

		const access = await assertCanManageTeamRoster(session.user.id, teamId);
		if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

		const tournament = await db.cs2Tournament.findUnique({
			where: { id: tournamentId },
		});

		if (!tournament) {
			return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
		}

		const team = await db.cs2Team.findUnique({
			where: { id: teamId },
		});

		if (!team) {
			return NextResponse.json({ error: 'Team not found' }, { status: 404 });
		}

		await db.$transaction(async (tx) => {
			await tx.cs2Tournament.update({ where: { id: tournamentId }, data: { teams: { disconnect: { id: teamId } } } });
			await writeAvailability(tx, tournamentId, teamId, []);
		});

		return NextResponse.json({ message: 'Team removed from tournament successfully' }, { status: 200 });
	} catch (error) {
		console.error('Error removing team from tournament:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

		// Site-wide switch (Admin → Settings → Launch). Staff can still set teams up before it opens.
		if (!isAdminRole(session.user.role) && !(await readLaunchSettings()).teamRegistrationEnabled) {
			return NextResponse.json({ error: 'Team registration is closed right now', code: 'TEAM_REGISTRATION_CLOSED' }, { status: 403 });
		}

		const { slug } = await params;
		const tournamentId = parseInt(slug, 10);
		const { teamId, slotIds } = await request.json();

		if (isNaN(tournamentId) || !teamId) {
			return NextResponse.json({ error: 'Invalid tournamentId or missing teamId' }, { status: 400 });
		}

		const access = await assertCanManageTeamRoster(session.user.id, teamId);
		if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

		const tournament = await db.cs2Tournament.findUnique({
			where: { id: tournamentId },
			select: {
				teams: true,
				teamCapacity: true,
				status: true,
				startDate: true,
				game: true,
				registrationOpen: true,
			},
		});

		if (!tournament) {
			return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
		}

		// Registration is only open before the tournament starts. The UI already hides the
		// button, but the API must enforce it too: a late join would land outside the
		// already-generated bracket.
		if (tournament.status !== 'UPCOMING' || tournament.startDate.getTime() <= Date.now()) {
			return NextResponse.json({ error: 'Registration is closed for this tournament' }, { status: 409 });
		}

		// "Coming soon": staff haven't opened registration yet (/admin/tournaments/[id]).
		if (!tournament.registrationOpen) {
			return NextResponse.json({ error: 'Registration hasn’t opened yet' }, { status: 409 });
		}

		if (tournament.teams.length >= tournament.teamCapacity) {
			return NextResponse.json({ error: 'Tournament is full' }, { status: 400 });
		}

		const team = await db.cs2Team.findUnique({
			where: { id: teamId },
		});

		if (!team) {
			return NextResponse.json({ error: 'Team not found' }, { status: 404 });
		}

		// The one eligibility rule (src/lib/games/eligibility.ts), shared with the registration gate
		// UI: the team plays this tournament's game and every rostered player has its account linked.
		const eligibility = await teamEligibility(teamId, tournament.game);
		if (!eligibility.ok) {
			return NextResponse.json({ error: eligibility.reason, reason: eligibility.reason, missing: eligibility.missing }, { status: 409 });
		}

		const availability = await resolveAvailability(tournamentId, slotIds);
		if (!availability.ok) return NextResponse.json({ error: availability.error }, { status: 400 });

		await db.$transaction(async (tx) => {
			await tx.cs2Tournament.update({ where: { id: tournamentId }, data: { teams: { connect: { id: teamId } } } });
			await writeAvailability(tx, tournamentId, teamId, availability.slotIds);
		});

		return NextResponse.json({ message: 'Team added to tournament successfully' }, { status: 200 });
	} catch (error) {
		console.error('Error adding team to tournament:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}

/** PATCH /api/tournaments/:id/teams — a registered team updates the playoff times it can play. */
export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

		// Site-wide switch (Admin → Settings → Launch). Staff can still set teams up before it opens.
		if (!isAdminRole(session.user.role) && !(await readLaunchSettings()).teamRegistrationEnabled) {
			return NextResponse.json({ error: 'Team registration is closed right now', code: 'TEAM_REGISTRATION_CLOSED' }, { status: 403 });
		}

		const { slug } = await params;
		const tournamentId = parseInt(slug, 10);
		const { teamId, slotIds } = await request.json();
		if (isNaN(tournamentId) || !teamId) return NextResponse.json({ error: 'Invalid tournamentId or missing teamId' }, { status: 400 });

		const access = await assertCanManageTeamRoster(session.user.id, teamId);
		if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

		const registered = await db.cs2Team.count({ where: { id: teamId, cs2TournamentId: tournamentId } });
		if (!registered) return NextResponse.json({ error: 'Your team isn’t registered for this tournament' }, { status: 409 });

		const availability = await resolveAvailability(tournamentId, slotIds);
		if (!availability.ok) return NextResponse.json({ error: availability.error }, { status: 400 });

		await db.$transaction((tx) => writeAvailability(tx, tournamentId, teamId, availability.slotIds));
		return NextResponse.json({ slotIds: availability.slotIds });
	} catch (error) {
		console.error('Error updating team availability:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}
