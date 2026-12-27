'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, ExternalLink, Hourglass, Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmAction } from '@/components/ConfirmAction';
import { PlayerAvatar } from '@/components/PlayerAvatar';
import { AdminPage, AdminHeader, OpsPanel, StatusPill, segmentedButton, segmentedGroup } from '@/components/admin/AdminPage';
import { useToast } from '@/lib/hooks/use-toast';
import { formatCountdown, useCountdown } from '@/lib/hooks/use-countdown';
import type { PickemPhase } from '@/lib/pickem/bracket';
import type { SwissSlot } from '@/lib/pickem/swiss';
import { cn } from '@/lib/utils';

type Stage = 'QUARTERFINAL' | 'SEMIFINAL';
const STAGES: { value: Stage; label: string; short: string }[] = [
	{ value: 'QUARTERFINAL', label: 'Quarter-finals', short: 'QF' },
	{ value: 'SEMIFINAL', label: 'Semi-finals', short: 'SF' },
];

interface Team {
	id: number;
	name: string;
	logo: string | null;
}
interface Slot {
	id: number;
	stage: Stage;
	startsAt: string;
	teamIds: number[];
}
interface PickemSummary {
	supported: boolean;
	kind: 'swiss' | 'playoffs';
	phase: PickemPhase;
	/** Swiss only: the linked playoffs, and what it can be linked to. */
	playoffsId: number | null;
	playoffOptions: { id: number; name: string }[];
	slots: Record<SwissSlot, number> | null;
	ready: boolean;
	opensAt: string | null;
	locksAt: string | null;
	stoppedAt: string | null;
	entrants: number;
	maxPoints: number;
	rounds: { label: string; points: number; matches: number }[];
	leaders: { userId: string; name: string | null; image: string | null; points: number; correct: number; decided: number }[];
}
interface Props {
	tournament: { id: number; name: string; status: string; format: string; startDate: string; teamCapacity: number; registrationOpen: boolean; teams: Team[] };
	slots: Slot[];
	pickem: PickemSummary | null;
}

const slotDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const slotTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

async function send(url: string, init: RequestInit) {
	const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' } });
	const json = await res.json().catch(() => null);
	if (!res.ok) throw new Error(json?.error ?? 'Something went wrong. Try again.');
	return json;
}

export default function TournamentOpsClient({ tournament, slots, pickem }: Props) {
	const router = useRouter();
	const { toast } = useToast();
	const [busy, setBusy] = useState<string | null>(null);

	async function run(key: string, fn: () => Promise<unknown>, success?: string) {
		setBusy(key);
		try {
			await fn();
			if (success) toast({ title: success });
			router.refresh();
		} catch (e) {
			toast({ variant: 'destructive', title: 'Couldn’t save', description: e instanceof Error ? e.message : undefined });
		} finally {
			setBusy(null);
		}
	}

	return (
		<AdminPage className='max-w-[1240px]'>
			<Link href='/admin/tournaments' className='mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground'>
				<ArrowLeft className='h-4 w-4' aria-hidden /> Tournaments
			</Link>
			<AdminHeader
				title={tournament.name}
				subtitle='Registration, playoff scheduling and the pick’em, in one place.'
				actions={
					<Button variant='outline' asChild>
						<Link href={`/tournaments/${tournament.id}`}>
							Public page <ExternalLink aria-hidden />
						</Link>
					</Button>
				}
			/>

			<div className='grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]'>
				<RegistrationPanel tournament={tournament} busy={busy} run={run} />
				<PickemPanel tournamentId={tournament.id} pickem={pickem} busy={busy} run={run} />
			</div>

			<SlotsPanel tournament={tournament} slots={slots} busy={busy} run={run} />
		</AdminPage>
	);
}

type Run = (key: string, fn: () => Promise<unknown>, success?: string) => Promise<void>;

// ── Registration ────────────────────────────────────────────────────────────────────────────────

function RegistrationPanel({ tournament, busy, run }: { tournament: Props['tournament']; busy: string | null; run: Run }) {
	const started = tournament.status !== 'UPCOMING' || new Date(tournament.startDate).getTime() <= Date.now();
	const open = tournament.registrationOpen;
	const count = tournament.teams.length;
	const pct = tournament.teamCapacity > 0 ? Math.min(100, Math.round((count / tournament.teamCapacity) * 100)) : 0;

	return (
		<OpsPanel
			id='ops-registration'
			title='Registration'
			aside={started ? <StatusPill tone='line'>Closed · started</StatusPill> : open ? <StatusPill tone='ready'>Open</StatusPill> : <StatusPill>Coming soon</StatusPill>}
		>
			<div className='space-y-5 p-[18px]'>
				<p className='text-sm leading-relaxed text-muted-foreground'>
					{started
						? 'The tournament has started, so registration is closed for good.'
						: open
							? 'Teams can register now. Closing it stops new sign-ups; registered teams stay in.'
							: 'Players see “Registration coming soon” on the tournament page. Open it when you’re ready to take teams.'}
				</p>

				<div>
					<div className='flex items-baseline justify-between text-xs text-muted-foreground'>
						<span className='font-bold uppercase tracking-[0.1em] text-neutral-400'>Teams</span>
						<span className='font-mono tabular-nums text-foreground'>
							{count}/{tournament.teamCapacity}
						</span>
					</div>
					<span className='mt-2 block h-1.5 rounded-full bg-border'>
						<span className='block h-full rounded-full bg-foreground transition-[width] duration-500' style={{ width: `${pct}%` }} />
					</span>
				</div>

				{!started && (
					<Button
						className='w-full'
						variant={open ? 'outline' : 'default'}
						isLoading={busy === 'registration'}
						disabled={busy !== null}
						onClick={() =>
							run(
								'registration',
								() => send(`/api/tournaments/${tournament.id}`, { method: 'PATCH', body: JSON.stringify({ registrationOpen: !open }) }),
								open ? 'Registration closed' : 'Registration is open',
							)
						}
					>
						{open ? 'Close registration' : 'Open registration'}
					</Button>
				)}
			</div>
		</OpsPanel>
	);
}

// ── Pick'em timer ───────────────────────────────────────────────────────────────────────────────

const DURATIONS = [
	{ minutes: 15, label: '15m' },
	{ minutes: 60, label: '1h' },
	{ minutes: 360, label: '6h' },
	{ minutes: 1440, label: '24h' },
	{ minutes: 4320, label: '3d' },
];

function PickemPanel({ tournamentId, pickem, busy, run }: { tournamentId: number; pickem: PickemSummary | null; busy: string | null; run: Run }) {
	const [minutes, setMinutes] = useState(60);
	const remaining = useCountdown(pickem?.locksAt ?? null);
	const phase = pickem?.phase ?? 'not_started';
	const isSwiss = pickem?.kind === 'swiss';
	// The countdown hitting zero flips the phase client-side without a refresh.
	const live = phase === 'open' && (remaining === null || remaining > 0);
	// Once a Swiss match has started its picks stay locked.
	const canReopen = !isSwiss || live || !!pickem?.ready;
	const lockedByMatch = isSwiss && phase === 'locked' && !pickem?.stoppedAt && remaining !== null && remaining > 0;
	const url = `/api/admin/tournaments/${tournamentId}/pickem`;
	const act = (action: string, body: object = {}, success?: string) => run(`pickem:${action}`, () => send(url, { method: 'POST', body: JSON.stringify({ action, ...body }) }), success);

	const header = !pickem?.supported ? (
		<StatusPill tone='line'>Unavailable</StatusPill>
	) : live ? (
		<StatusPill tone='ready'>
			<span aria-hidden className='h-1.5 w-1.5 rounded-full bg-signal-ready' /> Open
		</StatusPill>
	) : phase === 'not_started' ? (
		<StatusPill>Not started</StatusPill>
	) : (
		<StatusPill tone='line'>Locked</StatusPill>
	);

	return (
		<OpsPanel
			id='ops-pickem'
			title={isSwiss ? 'Swiss pick’em' : 'Playoff pick’em'}
			aside={
				<span className='flex items-center gap-3'>
					{header}
					<Link href={`/tournaments/${tournamentId}?tab=pickem`} className='text-[13px] text-neutral-300 underline-offset-4 hover:text-foreground hover:underline'>
						View
					</Link>
				</span>
			}
		>
			{!pickem?.supported ? (
				<p className='p-[18px] text-sm text-muted-foreground'>Pick’em runs on single-elimination brackets and on Swiss tournaments of at least 3 rounds.</p>
			) : (
				<div className='grid gap-0 md:grid-cols-[minmax(0,1fr)_220px]'>
					<div className='space-y-5 p-[18px]'>
						{/* The readout: a big mono clock while open, otherwise what happened. */}
						<div className='rounded-md border border-border bg-black px-4 py-3.5'>
							<p className='text-[11px] font-bold uppercase tracking-[0.1em] text-neutral-400'>{live ? 'Locks in' : phase === 'not_started' ? 'Status' : 'Locked'}</p>
							<p className={cn('mt-1 font-mono text-3xl font-medium tabular-nums leading-none', live ? 'text-white' : 'text-neutral-400')} aria-live='off'>
								{live
									? remaining === null
										? '—'
										: formatCountdown(remaining)
									: phase === 'not_started'
										? 'Not open'
										: lockedByMatch
											? 'Match started'
											: formatLockedAt(pickem.stoppedAt ?? pickem.locksAt)}
							</p>
							<p className='mt-2 text-xs text-muted-foreground'>
								<span className='font-mono tabular-nums text-foreground'>{pickem.entrants}</span> {pickem.entrants === 1 ? 'entrant' : 'entrants'} ·{' '}
								{isSwiss
									? pickem.slots
										? `${pickem.slots.PERFECT} unbeaten · ${pickem.slots.ADVANCE} through · ${pickem.slots.WINLESS} winless, 1pt each`
										: 'not enough teams yet'
									: pickem.rounds.length > 0
										? pickem.rounds.map((r) => `${r.label} ${r.points}pt`).join(' · ')
										: 'no playoff matches yet'}
							</p>
						</div>

						{!pickem.ready && phase === 'not_started' ? (
							<p className='flex gap-2 text-sm text-muted-foreground'>
								<Hourglass className='mt-0.5 h-4 w-4 shrink-0' aria-hidden />
								{isSwiss
									? 'Close registration with at least 4 teams, then open this before the first match starts.'
									: 'Opens once the bracket exists and every quarter-final knows both teams. Start the tournament first.'}
							</p>
						) : (
							<div className='space-y-3'>
								{isSwiss && canReopen && <p className='text-sm text-muted-foreground'>Picks also lock when the first match starts, even with time left.</p>}
								<div className={canReopen ? undefined : 'hidden'}>
									<p id='pickem-duration' className='mb-2 text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>
										{live ? 'Add time' : phase === 'not_started' ? 'Open for' : 'Reopen for'}
									</p>
									<div role='group' aria-labelledby='pickem-duration' className={segmentedGroup}>
										{DURATIONS.map((d) => (
											<button
												key={d.minutes}
												type='button'
												aria-pressed={minutes === d.minutes}
												onClick={() => setMinutes(d.minutes)}
												className={cn(segmentedButton(minutes === d.minutes), 'font-mono')}
											>
												{d.label}
											</button>
										))}
									</div>
								</div>
								<div className='flex flex-wrap gap-2'>
									{phase === 'not_started' && (
										<Button isLoading={busy === 'pickem:start'} disabled={busy !== null} onClick={() => act('start', { minutes }, 'Pick’em is open')}>
											Start pick’em
										</Button>
									)}
									{phase !== 'not_started' && canReopen && (
										<Button
											variant={live ? 'outline' : 'default'}
											isLoading={busy === 'pickem:extend'}
											disabled={busy !== null}
											onClick={() => act('extend', { minutes }, live ? 'Time added' : 'Pick’em reopened')}
										>
											{live ? `+${DURATIONS.find((d) => d.minutes === minutes)?.label}` : 'Reopen'}
										</Button>
									)}
									{live && (
										<Button variant='destructive' isLoading={busy === 'pickem:stop'} disabled={busy !== null} onClick={() => act('stop', {}, 'Pick’em locked')}>
											Stop now
										</Button>
									)}
									{phase !== 'not_started' && (
										<ConfirmAction
											trigger={
												<Button variant='ghost' className='text-muted-foreground' disabled={busy !== null}>
													Reset
												</Button>
											}
											title='Reset the pick’em?'
											description={`Every pick from ${pickem.entrants} ${pickem.entrants === 1 ? 'entrant' : 'entrants'} is deleted and the pick’em goes back to not started. This can’t be undone.`}
											confirmLabel='Delete picks and reset'
											onConfirm={() => act('reset', {}, 'Pick’em reset')}
										/>
									)}
								</div>
							</div>
						)}
						{isSwiss && (
							<div className='border-t border-border pt-4'>
								<Label htmlFor='pickem-playoffs' className='mb-2 block text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>
									Playoffs after this stage
								</Label>
								<select
									id='pickem-playoffs'
									value={pickem.playoffsId ?? ''}
									disabled={busy !== null}
									onChange={(e) => act('link', { playoffsTournamentId: e.target.value ? Number(e.target.value) : null }, e.target.value ? 'Playoffs linked' : 'Playoffs unlinked')}
									className='h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
								>
									<option value=''>None</option>
									{pickem.playoffOptions.map((t) => (
										<option key={t.id} value={t.id}>
											{t.name}
										</option>
									))}
								</select>
								<p className='mt-2 text-xs text-muted-foreground'>Pick’em then shows both tournaments as two stages. Each keeps its own timer and leaderboard.</p>
							</div>
						)}
					</div>

					<div className='border-t border-border md:border-l md:border-t-0'>
						<p className='px-[18px] pb-2 pt-[18px] text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>Top 5</p>
						{pickem.leaders.length === 0 ? (
							<p className='px-[18px] pb-[18px] text-sm text-muted-foreground'>No entries yet.</p>
						) : (
							<ol className='pb-2'>
								{pickem.leaders.map((l, i) => (
									<li key={l.userId} className='flex items-center gap-2.5 px-[18px] py-1.5 text-sm'>
										<span className='w-4 font-mono text-xs tabular-nums text-muted-foreground'>{i + 1}</span>
										<PlayerAvatar src={l.image} name={l.name} size={20} />
										<span className='min-w-0 flex-1 truncate'>{l.name ?? 'Unknown'}</span>
										<span className='font-mono font-bold tabular-nums'>{l.points}</span>
									</li>
								))}
							</ol>
						)}
					</div>
				</div>
			)}
		</OpsPanel>
	);
}

function formatLockedAt(iso: string | null) {
	if (!iso) return 'Locked';
	const d = new Date(iso);
	return `${slotDay.format(d)} ${slotTime.format(d)}`;
}

// ── Time slots + availability ──────────────────────────────────────────────────────────────────

function SlotsPanel({ tournament, slots, busy, run }: { tournament: Props['tournament']; slots: Slot[]; busy: string | null; run: Run }) {
	const [stage, setStage] = useState<Stage>('QUARTERFINAL');
	const [when, setWhen] = useState('');
	const base = `/api/admin/tournaments/${tournament.id}/slots`;
	const teams = tournament.teams;

	// The best-attended slot per stage gets the emphasis in the matrix header.
	const bestByStage = useMemo(() => {
		const best = new Map<Stage, number>();
		for (const s of STAGES) {
			const ofStage = slots.filter((x) => x.stage === s.value);
			const top = Math.max(0, ...ofStage.map((x) => x.teamIds.length));
			if (top > 0) best.set(s.value, top);
		}
		return best;
	}, [slots]);

	const add = () =>
		run(
			'slot:add',
			async () => {
				if (!when) throw new Error('Pick a date and time');
				await send(base, { method: 'POST', body: JSON.stringify({ stage, startsAt: new Date(when).toISOString() }) });
				setWhen('');
			},
			'Slot added',
		);

	return (
		<OpsPanel id='ops-slots' title='Playoff time slots' className='mt-4' aside={<span className='font-mono text-xs tabular-nums text-muted-foreground'>{slots.length} offered</span>}>
			<div className='grid gap-0 lg:grid-cols-[320px_minmax(0,1fr)]'>
				{/* Editor */}
				<div className='space-y-5 border-b border-border p-[18px] lg:border-b-0 lg:border-r'>
					<p className='text-sm leading-relaxed text-muted-foreground'>Offer kickoff times for the quarter- and semi-finals. Teams tick every one they can make when they register.</p>
					<form
						className='space-y-3'
						onSubmit={(e) => {
							e.preventDefault();
							void add();
						}}
					>
						<div role='group' aria-label='Stage' className={cn(segmentedGroup, 'flex w-full')}>
							{STAGES.map((s) => (
								<button key={s.value} type='button' aria-pressed={stage === s.value} onClick={() => setStage(s.value)} className={cn(segmentedButton(stage === s.value), 'flex-1')}>
									{s.label}
								</button>
							))}
						</div>
						<div className='space-y-1.5'>
							<Label htmlFor='slot-when' className='text-xs text-muted-foreground'>
								Kickoff (your local time)
							</Label>
							<Input id='slot-when' type='datetime-local' className='font-mono tabular-nums' value={when} onChange={(e) => setWhen(e.target.value)} />
						</div>
						<Button type='submit' className='w-full' isLoading={busy === 'slot:add'} disabled={busy !== null || !when}>
							<Plus aria-hidden /> Add {stage === 'QUARTERFINAL' ? 'quarter-final' : 'semi-final'} slot
						</Button>
					</form>

					{STAGES.map((s) => {
						const ofStage = slots.filter((x) => x.stage === s.value);
						return (
							<div key={s.value}>
								<p className='mb-1.5 text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>{s.label}</p>
								{ofStage.length === 0 ? (
									<p className='text-sm text-muted-foreground'>None yet.</p>
								) : (
									<ul className='divide-y divide-border rounded-md border border-border'>
										{ofStage.map((slot) => (
											<li key={slot.id} className='flex items-center gap-3 px-3 py-2 text-sm'>
												<span className='min-w-0 flex-1'>
													<span className='text-muted-foreground'>{slotDay.format(new Date(slot.startsAt))}</span>{' '}
													<span className='font-mono tabular-nums'>{slotTime.format(new Date(slot.startsAt))}</span>
												</span>
												<span className='font-mono text-xs tabular-nums text-muted-foreground'>
													{slot.teamIds.length}/{teams.length}
												</span>
												<ConfirmAction
													trigger={
														<Button variant='ghost' size='icon' className='h-8 w-8 text-muted-foreground hover:text-signal-live' aria-label='Remove slot' disabled={busy !== null}>
															<Trash2 className='h-4 w-4' />
														</Button>
													}
													title='Remove this slot?'
													description={slot.teamIds.length > 0 ? `${slot.teamIds.length} team${slot.teamIds.length === 1 ? '' : 's'} marked it. Their pick for this slot is removed too.` : undefined}
													confirmLabel='Remove slot'
													onConfirm={() => run(`slot:${slot.id}`, () => send(`${base}?slotId=${slot.id}`, { method: 'DELETE' }), 'Slot removed')}
												/>
											</li>
										))}
									</ul>
								)}
							</div>
						);
					})}
				</div>

				{/* Availability matrix */}
				<div className='min-w-0 p-[18px]'>
					<p className='mb-3 text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>Who can play when</p>
					{slots.length === 0 || teams.length === 0 ? (
						<p className='rounded-md border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground'>
							{slots.length === 0 ? 'Add a slot to start collecting availability.' : 'No teams registered yet.'}
						</p>
					) : (
						<div className='overflow-x-auto rounded-md border border-border'>
							<table className='w-full border-collapse text-sm'>
								<caption className='sr-only'>Team availability per playoff time slot</caption>
								<thead>
									<tr className='border-b border-border'>
										<th scope='col' className='sticky left-0 z-10 bg-card px-3 py-2 text-left text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>
											Team
										</th>
										{slots.map((slot) => {
											const best = bestByStage.get(slot.stage) === slot.teamIds.length;
											return (
												<th key={slot.id} scope='col' className='whitespace-nowrap px-2 py-2 text-center align-bottom'>
													<span className='block text-[10px] font-bold uppercase tracking-[0.1em] text-neutral-400'>{STAGES.find((s) => s.value === slot.stage)?.short}</span>
													<span className={cn('block text-xs', best ? 'font-bold text-white' : 'font-normal text-muted-foreground')}>{slotDay.format(new Date(slot.startsAt))}</span>
													<span className={cn('block font-mono text-xs tabular-nums', best ? 'text-white' : 'text-muted-foreground')}>{slotTime.format(new Date(slot.startsAt))}</span>
												</th>
											);
										})}
									</tr>
								</thead>
								<tbody>
									{teams.map((team) => (
										<tr key={team.id} className='border-b border-border last:border-b-0 hover:bg-white/[0.03]'>
											<th scope='row' className='sticky left-0 z-10 max-w-[200px] truncate bg-card px-3 py-2 text-left font-medium'>
												{team.name}
											</th>
											{slots.map((slot) => {
												const yes = slot.teamIds.includes(team.id);
												return (
													<td key={slot.id} className='px-2 py-2 text-center'>
														{yes ? <Check className='mx-auto h-4 w-4 text-white' aria-label='Available' /> : <Minus className='mx-auto h-3.5 w-3.5 text-neutral-600' aria-label='Not available' />}
													</td>
												);
											})}
										</tr>
									))}
								</tbody>
								<tfoot>
									<tr className='border-t border-border bg-black/40'>
										<th scope='row' className='sticky left-0 z-10 bg-card px-3 py-2 text-left text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>
											Available
										</th>
										{slots.map((slot) => (
											<td key={slot.id} className='px-2 py-2 text-center font-mono text-xs tabular-nums text-foreground'>
												{slot.teamIds.length}/{teams.length}
											</td>
										))}
									</tr>
								</tfoot>
							</table>
						</div>
					)}
				</div>
			</div>
		</OpsPanel>
	);
}
