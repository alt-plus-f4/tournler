'use client';

import { useEffect, useMemo, useState } from 'react';
import type { KeyedMutator } from 'swr';
import { Check, X as XIcon } from 'lucide-react';
import type { PickemBoard, PickemTeam } from '@/lib/pickem/data';
import { bracketHalves, isBye, pickableMatches, predictedSides, prunePicks, scorePicks, type PickemMatch, type PickemRound, type Picks } from '@/lib/pickem/bracket';
import { cn } from '@/lib/utils';
import { display, guestDraft, Leaderboard, SaveBar, StatusBar, TeamMark, useOpen, useSavePicks } from './shared';

function samePicks(a: Picks, b: Picks): boolean {
	const ids = Object.keys(a);
	return ids.length === Object.keys(b).length && ids.every((id) => a[Number(id)] === b[Number(id)]);
}

/** Playoff bracket running in from both sides to the viewer's champion; each pick feeds the next round. */
export function PlayoffsStage({ board, url, mutate }: { board: PickemBoard; url: string; mutate: KeyedMutator<PickemBoard> }) {
	const { open, remaining } = useOpen(board);
	const { saving, save } = useSavePicks(url, mutate);
	const { rounds } = board;
	// Null until the viewer touches something: then the bracket follows what is saved.
	const [draft, setDraft] = useState<Picks | null>(null);
	const picks = useMemo(() => (open && draft ? withStarted(rounds, draft, board.myPicks) : board.myPicks), [open, draft, rounds, board.myPicks]);
	const pickable = useMemo(() => pickableMatches(rounds), [rounds]);

	useEffect(() => {
		if (!open) return;
		const stored = guestDraft.read<Picks>(board.tournamentId);
		if (stored) setDraft((current) => current ?? stored);
	}, [open, board.tournamentId]);

	const change = (next: Picks) => {
		setDraft(next);
		if (!board.signedIn) guestDraft.write(board.tournamentId, next);
	};
	const discard = () => {
		setDraft(null);
		guestDraft.write(board.tournamentId, null);
	};

	const final = rounds.at(-1);
	const finalMatch = final?.matches[0];
	const [left, right] = bracketHalves(rounds);
	const championId = finalMatch ? picks[finalMatch.id] : undefined;
	const champion = championId === undefined ? null : (board.teams[championId] ?? null);
	const missed = finalMatch?.status === 'COMPLETED' && championId !== finalMatch.winnerId;

	const card = (round: PickemRound) => (match: PickemMatch) => (
		<MatchCard
			key={match.id}
			match={match}
			first={round.round === rounds[0].round}
			sides={predictedSides(match, rounds, picks)}
			pick={picks[match.id]}
			teams={board.teams}
			canPick={open && match.status === 'SCHEDULED'}
			crowd={open ? undefined : board.crowd[match.id]}
			onPick={(teamId) => change(prunePicks(rounds, { ...picks, [match.id]: teamId }))}
		/>
	);

	return (
		<div className='space-y-10'>
			<StatusBar board={board} open={open} remaining={remaining} score={scorePicks(rounds, board.myPicks).points} />

			{!final || !finalMatch ? (
				<p className='border border-dashed border-neutral-600 px-4 py-12 text-center text-sm text-muted-foreground'>The bracket appears here once the tournament starts.</p>
			) : (
				// Wide: one row, both halves running in to the final. Narrow: the halves side by side, round by round, final last.
				<div className='grid grid-cols-2 gap-x-3 gap-y-9 xl:flex xl:gap-x-0'>
					{left.map((round, i) => (
						<Column key={round.round} round={round} join={i < left.length - 1 ? 'right' : undefined} style={{ order: i * 2 }} className={wideOrder(i)}>
							{round.matches.map(card(round))}
						</Column>
					))}
					<section style={{ order: 20 }} className={cn('col-span-2 flex min-w-0 flex-col gap-4 xl:!order-10 xl:mx-3.5 xl:flex-[1.35]', left.length === 0 && 'mx-auto w-full max-w-md')}>
						<Heading round={final} className='text-center' />
						<div className='flex flex-1 flex-col justify-center gap-3'>
							<div
								className={cn(
									'flex min-h-64 flex-col items-center justify-center gap-4 border-2 px-4 py-6 text-center',
									champion && !missed ? 'border-white bg-white text-black' : 'border-dashed border-neutral-500 text-neutral-400',
								)}
							>
								{champion && <TeamMark team={champion} size='xl' className={cn('h-28 w-28 text-4xl', missed && 'opacity-50')} />}
								<span className='text-sm font-bold'>Your champion</span>
								<span className={cn(display, 'max-w-full break-words text-3xl', missed && 'line-through')}>{champion?.name ?? 'Not picked yet'}</span>
							</div>
							{card(final)(finalMatch)}
						</div>
					</section>
					{right.map((round, i) => (
						<Column key={round.round} round={round} mirrored join={i < right.length - 1 ? 'left' : undefined} style={{ order: i * 2 + 1 }} className={wideOrder(20 - i)}>
							{round.matches.map(card(round))}
						</Column>
					))}
				</div>
			)}

			{open && (
				<SaveBar
					made={pickable.filter((m) => picks[m.id] !== undefined).length}
					total={pickable.length}
					dirty={!samePicks(picks, board.myPicks)}
					saving={saving}
					signedIn={board.signedIn}
					onSave={async () => {
						if (await save({ picks })) discard();
					}}
					onUndo={discard}
					onClear={() => change({})}
				/>
			)}
			<Leaderboard board={board} />
		</div>
	);
}

/** A match that started while the viewer was picking is frozen at what they had saved for it. */
function withStarted(rounds: PickemRound[], draft: Picks, saved: Picks): Picks {
	const next = { ...draft };
	for (const m of pickableMatches(rounds)) {
		if (m.status === 'SCHEDULED') continue;
		if (saved[m.id] === undefined) delete next[m.id];
		else next[m.id] = saved[m.id];
	}
	return prunePicks(rounds, next);
}

/** Order in the wide, one-row layout. Spelled out because Tailwind only generates classes it can read. */
function wideOrder(i: number): string {
	return { 0: 'xl:!order-1', 1: 'xl:!order-2', 19: 'xl:!order-11', 20: 'xl:!order-12' }[i] ?? '';
}

function Heading({ round, className }: { round: PickemRound; className?: string }) {
	return (
		<div className={className}>
			<h3 className={cn(display, 'whitespace-nowrap text-xl text-white 2xl:text-2xl')}>{round.label}</h3>
			<p className='mt-1 text-sm text-neutral-400'>
				{round.points} {round.points === 1 ? 'point' : 'points'}
				{round.label !== 'Final' && ' each'}
			</p>
		</div>
	);
}

interface ColumnProps {
	round: PickemRound;
	/** The right-hand half: on narrow screens its heading only repeats the left one's. */
	mirrored?: boolean;
	/** Draws the lines that join this column's two matches to the next round, on that side. */
	join?: 'left' | 'right';
	style: React.CSSProperties;
	className?: string;
	children: React.ReactNode;
}

function Column({ round, mirrored, join, style, className, children }: ColumnProps) {
	return (
		<section style={style} className={cn('flex min-w-0 flex-col gap-4 xl:flex-1', join === 'right' && 'xl:mr-12', join === 'left' && 'xl:ml-12', className)}>
			<Heading round={round} className={mirrored ? 'invisible xl:visible' : undefined} />
			<div className='relative flex flex-1 flex-col gap-3 xl:justify-around xl:gap-0'>
				{children}
				{join && (
					<span aria-hidden className={cn('absolute inset-y-0 hidden w-12 xl:block', join === 'right' ? 'left-full' : 'right-full')}>
						<span className={cn('absolute top-1/4 h-1/2 w-1/2 border border-neutral-500', join === 'right' ? 'left-0 border-l-0' : 'right-0 border-r-0')} />
						<span className={cn('absolute top-1/2 w-1/2 border-t border-neutral-500', join === 'right' ? 'right-0' : 'left-0')} />
					</span>
				)}
			</div>
		</section>
	);
}

interface MatchCardProps {
	match: PickemMatch;
	/** First playoff round: the line-up is real, not the viewer's own picks. */
	first: boolean;
	sides: [number | null, number | null];
	pick: number | undefined;
	teams: Record<number, PickemTeam>;
	canPick: boolean;
	crowd?: Record<number, number>;
	onPick: (teamId: number) => void;
}

function MatchCard({ match, first, sides, pick, teams, canPick, crowd, onPick }: MatchCardProps) {
	const decided = match.status === 'COMPLETED' && match.winnerId !== null;
	const bye = isBye(match);
	const total = crowd ? Object.values(crowd).reduce((a, b) => a + b, 0) : 0;

	return (
		<div className='flex flex-col gap-1'>
			{sides.map((teamId, i) => {
				const team = teamId === null ? null : teams[teamId];
				const picked = teamId !== null && pick === teamId;
				const right = decided && picked && match.winnerId === teamId;
				const wrong = decided && picked && !right;
				const share = crowd && teamId !== null && total > 0 ? Math.round(((crowd[teamId] ?? 0) / total) * 100) : null;
				return (
					<button
						key={i}
						type='button'
						disabled={!canPick || teamId === null || bye}
						aria-pressed={picked}
						onClick={() => teamId !== null && onPick(teamId)}
						className={cn(
							'flex min-h-14 w-full items-center gap-2.5 border border-neutral-500 px-2.5 text-left text-sm font-bold leading-tight transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default',
							picked && !wrong ? 'bg-white text-black' : team ? 'text-white' : 'text-neutral-400',
							canPick && team && !bye && (picked ? 'hover:bg-neutral-300' : 'hover:border-white hover:bg-white/10'),
							wrong && 'text-neutral-400',
						)}
					>
						{team && <TeamMark team={team} size='sm' className={cn(wrong && 'opacity-50')} />}
						<span className={cn('line-clamp-2 min-w-0 flex-1 break-words', wrong && 'line-through')}>{team ? team.name : bye ? 'Bye' : first ? 'To be decided' : 'Pick the round before'}</span>
						{share !== null && <span className='font-mono text-xs font-medium tabular-nums'>{share}%</span>}
						{right && <Check className='h-4 w-4 shrink-0' aria-label='Correct pick' />}
						{wrong && <XIcon className='h-4 w-4 shrink-0' aria-label='Missed pick' />}
					</button>
				);
			})}
		</div>
	);
}
