import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';
import { AccessDenied } from '@/components/AccessDenied';
import { db } from '@/lib/db';
import { getPickemBoard } from '@/lib/pickem/data';
import TournamentOpsClient from './TournamentOpsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
	const id = Number.parseInt((await params).id, 10);
	const t = Number.isInteger(id) ? await db.cs2Tournament.findUnique({ where: { id }, select: { name: true } }) : null;
	return { title: t ? `${t.name} · Operations` : 'Tournament' };
}

/** Per-tournament control room: registration switch, playoff time slots + team availability, pick'em timer. */
export default async function AdminTournamentOpsPage({ params }: { params: Promise<{ id: string }> }) {
	const session = await getAuthSession();
	const allowed = session ? await userHasPermission(session.user.id, 'tournaments:manage') : false;
	if (!allowed) return <AccessDenied resource='tournaments' />;

	const id = Number.parseInt((await params).id, 10);
	if (!Number.isInteger(id)) notFound();

	const tournament = await db.cs2Tournament.findUnique({
		where: { id },
		select: {
			id: true,
			name: true,
			status: true,
			format: true,
			startDate: true,
			teamCapacity: true,
			registrationOpen: true,
			teams: { select: { id: true, name: true, logo: true }, orderBy: { name: 'asc' } },
			timeSlots: { orderBy: { startsAt: 'asc' }, select: { id: true, stage: true, startsAt: true, availability: { select: { teamId: true } } } },
		},
	});
	if (!tournament) notFound();

	const board = await getPickemBoard(id, null);

	return (
		<TournamentOpsClient
			tournament={{
				id: tournament.id,
				name: tournament.name,
				status: tournament.status,
				format: tournament.format,
				startDate: tournament.startDate.toISOString(),
				teamCapacity: tournament.teamCapacity,
				registrationOpen: tournament.registrationOpen,
				teams: tournament.teams,
			}}
			slots={tournament.timeSlots.map((s) => ({ id: s.id, stage: s.stage, startsAt: s.startsAt.toISOString(), teamIds: s.availability.map((a) => a.teamId) }))}
			pickem={
				board && {
					supported: board.supported,
					ready: board.ready,
					opensAt: board.opensAt,
					locksAt: board.locksAt,
					stoppedAt: board.stoppedAt,
					entrants: board.entrants,
					maxPoints: board.maxPoints,
					rounds: board.rounds.map((r) => ({ label: r.label, points: r.points, matches: r.matches.length })),
					leaders: board.leaderboard.slice(0, 5),
				}
			}
		/>
	);
}
