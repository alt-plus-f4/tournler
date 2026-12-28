import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { db } from '@/lib/db';
import { pickemPhase } from '@/lib/pickem/bracket';
import { OpsPanel, StatusPill } from '@/components/admin/AdminPage';
import { PickemClock } from './PickemClock';

/**
 * Dashboard panel: every tournament that isn't finished, with its registration switch state and
 * pick'em timer at a glance — the jump-off to /admin/tournaments/[id] where both are operated.
 */
export async function CompetitionControls() {
	const tournaments = await db.cs2Tournament.findMany({
		where: { isSystem: false, status: { in: ['UPCOMING', 'ONGOING'] } },
		orderBy: { startDate: 'asc' },
		take: 8,
		select: {
			id: true,
			name: true,
			status: true,
			format: true,
			startDate: true,
			registrationOpen: true,
			teamCapacity: true,
			_count: { select: { teams: true, timeSlots: true, matches: { where: { teamAId: { not: null }, teamBId: { not: null }, status: { not: 'SCHEDULED' } } } } },
			pickem: { select: { opensAt: true, locksAt: true, stoppedAt: true, _count: { select: { picks: true, swissPicks: true } } } },
		},
	});

	return (
		<OpsPanel
			id='admin-competition-controls'
			title='Registration & pick’em'
			aside={
				<Link href='/admin/tournaments' className='inline-flex items-center gap-1 text-[13px] text-neutral-300 underline-offset-4 hover:text-foreground hover:underline'>
					All tournaments <ArrowRight aria-hidden size={13} />
				</Link>
			}
		>
			{tournaments.length === 0 ? (
				<p className='px-[18px] py-6 text-center text-sm text-muted-foreground'>No upcoming or running tournaments.</p>
			) : (
				<ul>
					{tournaments.map((t) => {
						const phase = pickemPhase(t.pickem, { started: t.format === 'SWISS' && t._count.matches > 0 });
						const started = t.status !== 'UPCOMING';
						return (
							<li key={t.id} className='flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-[18px] py-3 text-sm first:border-t-0'>
								<Link href={`/admin/tournaments/${t.id}`} className='min-w-0 flex-1 truncate font-semibold underline-offset-4 hover:underline'>
									{t.name}
								</Link>
								<span className='font-mono text-xs tabular-nums text-muted-foreground'>
									{t._count.teams}/{t.teamCapacity} · {t._count.timeSlots} slots
								</span>
								{started ? <StatusPill tone='line'>Reg closed</StatusPill> : t.registrationOpen ? <StatusPill tone='ready'>Reg open</StatusPill> : <StatusPill>Reg soon</StatusPill>}
								{t.format !== 'SINGLE_ELIMINATION' && t.format !== 'SWISS' ? (
									<StatusPill tone='line'>No pick’em</StatusPill>
								) : phase === 'open' ? (
									<PickemClock locksAt={t.pickem?.locksAt?.toISOString() ?? null} />
								) : phase === 'locked' ? (
									<StatusPill tone='line'>Pick’em locked · {(t.pickem?._count.picks ?? 0) + (t.pickem?._count.swissPicks ?? 0)}</StatusPill>
								) : (
									<StatusPill>Pick’em off</StatusPill>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</OpsPanel>
	);
}
