'use client';

import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { Check, Hourglass, Lock, X as XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PlayerAvatar } from '@/components/PlayerAvatar';
import { TeamLogo } from '@/components/TeamLogo';
import { useToast } from '@/lib/hooks/use-toast';
import { formatCountdown, useCountdown } from '@/lib/hooks/use-countdown';
import { isBye, pickableMatches, predictedSides, prunePicks, scorePicks, type PickemMatch, type Picks } from '@/lib/pickem/bracket';
import type { PickemBoard, PickemTeam } from '@/lib/pickem/data';
import { cn } from '@/lib/utils';

const fetcher = async (url: string) => {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Request failed: ${res.status}`);
	return res.json();
};

/**
 * HLTV-style playoff pick'em: fill the whole bracket (QF → SF → Final), your own picks feeding the
 * next round. Saved as one bracket; scored as the real matches finish (QF 1, SF 2, Final 4).
 */
export default function Pickem({ slug }: { slug: number }) {
	const url = `/api/tournaments/${slug}/pickem`;
	const { data, error, isLoading, mutate } = useSWR<PickemBoard>(url, fetcher, { refreshInterval: 20000, revalidateOnFocus: true });
	const { toast } = useToast();
	const [draft, setDraft] = useState<Picks | null>(null);
	const [saving, setSaving] = useState(false);
	const remaining = useCountdown(data?.phase === 'open' ? data.locksAt : null);

	// The server copy becomes the draft until the user touches something.
	useEffect(() => {
		if (data && draft === null) setDraft(data.myPicks);
	}, [data, draft]);

	const rounds = useMemo(() => data?.rounds ?? [], [data]);
	const picks = draft ?? data?.myPicks ?? {};
	const open = data?.phase === 'open' && (remaining === null || remaining > 0);
	const signedIn = data?.signedIn ?? false;
	const canPick = open && signedIn;
	const dirty = data ? JSON.stringify(sortPicks(picks)) !== JSON.stringify(sortPicks(data.myPicks)) : false;
	const pickable = useMemo(() => pickableMatches(rounds), [rounds]);
	const filled = pickable.filter((m) => picks[m.id] !== undefined).length;
	const score = useMemo(() => scorePicks(rounds, data?.myPicks ?? {}), [rounds, data]);

	if (isLoading) return <p className='py-8 text-center text-muted-foreground'>Loading pick’em…</p>;
	if (error || !data) return <p className='py-8 text-center text-muted-foreground'>Pick’em failed to load.</p>;
	if (data.finished && data.phase === 'not_started') return <p className='p-8 text-center text-muted-foreground'>No pick’em ran for this tournament.</p>;
	if (!data.supported) return <p className='p-8 text-center text-muted-foreground'>Pick’em runs on single-elimination playoffs. This tournament uses another format.</p>;

	const choose = (match: PickemMatch, teamId: number | null) => {
		if (!canPick || teamId === null || match.status !== 'SCHEDULED') return;
		setDraft(prunePicks(rounds, { ...picks, [match.id]: teamId }));
	};

	async function save() {
		setSaving(true);
		try {
			const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ picks }) });
			const json = await res.json().catch(() => null);
			if (!res.ok) throw new Error(json?.error ?? 'Try again.');
			setDraft(json.picks);
			await mutate();
			toast({ title: 'Picks saved', description: `${Object.keys(json.picks).length}/${pickable.length} matches picked.` });
		} catch (e) {
			toast({ variant: 'destructive', title: 'Couldn’t save your picks', description: e instanceof Error ? e.message : undefined });
		} finally {
			setSaving(false);
		}
	}

	const showCrowd = data.phase === 'locked' || (data.phase === 'open' && remaining === 0);

	return (
		<div className='space-y-8 p-4 sm:p-6'>
			{/* Status bar */}
			<div className='flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-black px-4 py-3.5'>
				<div className='flex items-center gap-3'>
					{open ? (
						<span aria-hidden className='h-2 w-2 rounded-full bg-signal-ready' />
					) : data.phase === 'locked' ? (
						<Lock className='h-4 w-4 text-neutral-300' aria-hidden />
					) : (
						<Hourglass className='h-4 w-4 text-neutral-300' aria-hidden />
					)}
					<div>
						<p className='text-sm font-bold text-white'>{open ? 'Picks are open' : data.phase === 'locked' ? 'Picks are locked' : 'Pick’em opens before the playoffs'}</p>
						<p className='text-xs text-muted-foreground'>
							{open ? (
								<>
									Locks in <span className='font-mono tabular-nums text-white'>{remaining === null ? '…' : formatCountdown(remaining)}</span> · {data.entrants}{' '}
									{data.entrants === 1 ? 'entrant' : 'entrants'}
								</>
							) : data.phase === 'locked' ? (
								`${data.entrants} ${data.entrants === 1 ? 'entrant' : 'entrants'} · points land as matches finish`
							) : (
								'Fill the bracket from the quarter-finals to the final. Later rounds are worth more.'
							)}
						</p>
					</div>
				</div>
				<div className='flex items-center gap-5'>
					<Legend rounds={rounds} />
					{signedIn && data.phase !== 'not_started' && (
						<div className='text-right'>
							<p className='text-[11px] font-bold uppercase tracking-[0.1em] text-neutral-400'>Your score</p>
							<p className='font-mono text-lg font-medium tabular-nums leading-tight text-white'>
								{score.points}
								<span className='text-muted-foreground'>/{data.maxPoints}</span>
							</p>
						</div>
					)}
				</div>
			</div>

			{data.phase === 'not_started' && rounds.length === 0 ? (
				<p className='rounded-lg border border-dashed border-border px-4 py-12 text-center text-sm text-muted-foreground'>The bracket appears here once the tournament starts.</p>
			) : (
				<div className='overflow-x-auto pb-2'>
					<div className='grid min-w-[720px] gap-5' style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}>
						{rounds.map((round) => (
							<div key={round.round} className='flex flex-col'>
								<p className='mb-3 flex items-baseline justify-between text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>
									<span>{round.label}</span>
									<span className='font-mono font-medium normal-case tracking-normal'>{round.points} pt</span>
								</p>
								<div className='flex flex-1 flex-col justify-around gap-4'>
									{round.matches.map((m, i) => (
										<MatchCard
											key={m.id}
											match={m}
											index={i}
											label={round.label}
											sides={predictedSides(m, rounds, picks)}
											pick={picks[m.id]}
											teams={data.teams}
											canPick={canPick && m.status === 'SCHEDULED'}
											crowd={showCrowd ? data.crowd[m.id] : undefined}
											onPick={(team) => choose(m, team)}
										/>
									))}
								</div>
							</div>
						))}
					</div>
				</div>
			)}

			{/* Save bar / sign-in prompt */}
			{open && !signedIn && (
				<p className='text-sm text-muted-foreground'>
					<Link href='/sign-in' className='font-medium text-white underline underline-offset-4'>
						Sign in
					</Link>{' '}
					to make your picks.
				</p>
			)}
			{canPick && (
				<div className='sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-neutral-950/95 px-4 py-3 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.85)] backdrop-blur'>
					<p className='text-sm text-muted-foreground' aria-live='polite'>
						<span className='font-mono tabular-nums text-white'>
							{filled}/{pickable.length}
						</span>{' '}
						picked{dirty ? ' · unsaved changes' : filled > 0 ? ' · saved' : ''}
					</p>
					<div className='flex gap-2'>
						{dirty && (
							<Button variant='ghost' onClick={() => setDraft(data.myPicks)} disabled={saving}>
								Undo
							</Button>
						)}
						<Button onClick={save} isLoading={saving} disabled={saving || !dirty}>
							Save picks
						</Button>
					</div>
				</div>
			)}

			<Leaderboard data={data} />
		</div>
	);
}

function sortPicks(p: Picks) {
	return Object.entries(p).sort(([a], [b]) => Number(a) - Number(b));
}

function Legend({ rounds }: { rounds: PickemBoard['rounds'] }) {
	if (rounds.length === 0) return null;
	return (
		<p className='hidden text-xs text-muted-foreground md:block'>
			{rounds.map((r, i) => (
				<span key={r.round}>
					{i > 0 && ' · '}
					{r.label} <span className='font-mono text-white'>{r.points}</span>
				</span>
			))}
		</p>
	);
}

function MatchCard({
	match,
	index,
	label,
	sides,
	pick,
	teams,
	canPick,
	crowd,
	onPick,
}: {
	match: PickemMatch;
	index: number;
	label: string;
	sides: [number | null, number | null];
	pick: number | undefined;
	teams: Record<number, PickemTeam>;
	canPick: boolean;
	crowd?: Record<number, number>;
	onPick: (teamId: number | null) => void;
}) {
	const decided = match.status === 'COMPLETED' && match.winnerId !== null;
	const bye = isBye(match);
	const total = crowd ? Object.values(crowd).reduce((a, b) => a + b, 0) : 0;
	const feederLabel = label === 'Final' ? 'Semi-final' : label === 'Semi-finals' ? 'Quarter-final' : 'Match';

	return (
		<div className={cn('overflow-hidden rounded-md border bg-background', decided ? 'border-border' : 'border-neutral-700')}>
			<div className='flex items-center justify-between border-b border-border bg-black/50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-neutral-400'>
				<span>{label === 'Final' ? 'Grand final' : `${label.replace(/s$/, '')} ${index + 1}`}</span>
				{match.status === 'LIVE' || match.status === 'PAUSED' ? <span className='text-white'>In play</span> : decided ? <span>Final</span> : bye ? <span>Bye</span> : null}
			</div>
			{sides.map((teamId, i) => {
				const team = teamId !== null ? teams[teamId] : null;
				const picked = teamId !== null && pick === teamId;
				const won = decided && match.winnerId === teamId;
				const wrong = decided && picked && !won;
				const right = decided && picked && won;
				const share = crowd && teamId !== null && total > 0 ? Math.round(((crowd[teamId] ?? 0) / total) * 100) : null;
				return (
					<button
						key={i}
						type='button'
						disabled={!canPick || teamId === null || bye}
						aria-pressed={picked}
						onClick={() => onPick(teamId)}
						className={cn(
							'relative flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
							i === 0 && 'border-b border-border',
							canPick && teamId !== null && 'hover:bg-white/[0.06]',
							picked && !decided && 'bg-white text-black hover:bg-white',
							right && 'bg-white/[0.08]',
							!canPick && 'cursor-default',
						)}
					>
						{/* Crowd split, drawn as a faint fill behind the row once picks lock. */}
						{share !== null && <span aria-hidden className='absolute inset-y-0 left-0 bg-white/[0.05]' style={{ width: `${share}%` }} />}
						{team ? (
							<>
								<TeamLogo src={team.logo} name={team.name} size='xs' className='relative shrink-0' />
								<span className={cn('relative min-w-0 flex-1 truncate font-medium', wrong && 'text-muted-foreground line-through', decided && !won && !picked && 'text-muted-foreground')}>
									{team.name}
								</span>
							</>
						) : (
							<span className='relative flex-1 truncate text-muted-foreground'>{label === 'Quarter-finals' || bye ? 'TBD' : `Pick ${feederLabel} ${index * 2 + i + 1} winner`}</span>
						)}
						{share !== null && <span className='relative font-mono text-xs tabular-nums text-muted-foreground'>{share}%</span>}
						{picked && !decided && <Check className='relative h-4 w-4 shrink-0' aria-label='Your pick' />}
						{right && <Check className='relative h-4 w-4 shrink-0 text-white' aria-label='Correct pick' />}
						{wrong && <XIcon className='relative h-4 w-4 shrink-0 text-muted-foreground' aria-label='Missed pick' />}
					</button>
				);
			})}
		</div>
	);
}

function Leaderboard({ data }: { data: PickemBoard }) {
	return (
		<section aria-labelledby='pickem-leaderboard'>
			<h3 id='pickem-leaderboard' className='mb-3 text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>
				Leaderboard
			</h3>
			{data.leaderboard.length === 0 ? (
				<p className='rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground'>
					{data.phase === 'not_started' ? 'Rankings appear once people start picking.' : 'No brackets submitted yet.'}
				</p>
			) : (
				<div className='overflow-x-auto rounded-lg border border-border'>
					<table className='w-full border-collapse text-left text-sm'>
						<caption className='sr-only'>Pick’em leaderboard</caption>
						<thead>
							<tr className='border-b border-border text-xs uppercase tracking-wide text-muted-foreground'>
								<th scope='col' className='w-12 px-3 py-2'>
									#
								</th>
								<th scope='col' className='px-3 py-2'>
									Player
								</th>
								<th scope='col' className='px-3 py-2 text-right'>
									Correct
								</th>
								<th scope='col' className='px-3 py-2 text-right'>
									Points
								</th>
							</tr>
						</thead>
						<tbody>
							{data.leaderboard.map((r, i) => (
								<tr key={r.userId} className='group/player border-b border-border last:border-b-0 transition-colors duration-150 hover:bg-white/5'>
									<td className='px-3 py-2 font-mono tabular-nums text-muted-foreground'>{i + 1}</td>
									<td className='px-3 py-2 font-medium text-white'>
										<Link
											href={`/profile/${r.userId}`}
											className='-mx-1 flex min-w-0 items-center gap-2 rounded-sm px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
										>
											<PlayerAvatar src={r.image} name={r.name} size={24} />
											<span className='truncate underline-offset-4 group-hover/player:underline'>{r.name ?? 'Unknown Player'}</span>
										</Link>
									</td>
									<td className='px-3 py-2 text-right font-mono tabular-nums text-neutral-300'>
										{r.correct}/{r.decided}
									</td>
									<td className='px-3 py-2 text-right font-mono font-bold tabular-nums text-white'>{r.points}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	);
}
