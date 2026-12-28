'use client';

import { useEffect, useMemo, useState } from 'react';
import type { KeyedMutator } from 'swr';
import { Check, X as XIcon } from 'lucide-react';
import type { PickemBoard, PickemSwiss, PickemTeam } from '@/lib/pickem/data';
import { fitSwissPicks, scoreSwissPicks, swissPickCount, swissResult, swissSlotRecord, SWISS_SLOTS, type SwissPicks, type SwissSlot } from '@/lib/pickem/swiss';
import { cn } from '@/lib/utils';
import { display, guestDraft, Leaderboard, SaveBar, StatusBar, TeamMark, useOpen, useSavePicks } from './shared';

/** One box on the board. Teams keep the box they were put in, so removing one never shuffles the rest. */
interface Box {
	slot: SwissSlot;
	teamId: number | null;
}

const SUBTITLE: Record<SwissSlot, string> = { PERFECT: 'Win every match', ADVANCE: 'Go through', WINLESS: 'Lose every match' };

function toBoxes(picks: SwissPicks, swiss: PickemSwiss): Box[] {
	const fitted = Object.entries(fitSwissPicks(picks, Object.keys(swiss.records).map(Number), swiss.rules));
	return SWISS_SLOTS.flatMap((slot) => {
		const ids = fitted.filter(([, s]) => s === slot).map(([id]) => Number(id));
		return Array.from({ length: swiss.rules.slots[slot] }, (_, i) => ({ slot, teamId: ids[i] ?? null }));
	});
}

function toPicks(boxes: Box[]): SwissPicks {
	return Object.fromEntries(boxes.filter((b) => b.teamId !== null).map((b) => [b.teamId, b.slot]));
}

function samePicks(a: SwissPicks, b: SwissPicks): boolean {
	const ids = Object.keys(a);
	return ids.length === Object.keys(b).length && ids.every((id) => a[Number(id)] === b[Number(id)]);
}

/** The next empty box from `from`, going round once; -1 when all are filled. */
function nextEmpty(boxes: Box[], from: number): number {
	for (let k = 0; k < boxes.length; k++) {
		const i = (from + k) % boxes.length;
		if (boxes[i].teamId === null) return i;
	}
	return -1;
}

/** Swiss stage laid out like a CS2 Major's: boxes for 3-0, through and 0-3, with the whole field below. */
export function SwissStage({ board, swiss, url, mutate }: { board: PickemBoard; swiss: PickemSwiss; url: string; mutate: KeyedMutator<PickemBoard> }) {
	const { open, remaining } = useOpen(board);
	const { saving, save } = useSavePicks(url, mutate);
	const { rules, records } = swiss;
	// Null until the viewer touches something: then the board follows what is saved.
	const [draft, setDraft] = useState<Box[] | null>(null);
	const [target, setTarget] = useState(0);

	const saved = useMemo(() => toBoxes(board.mySwissPicks, swiss), [board.mySwissPicks, swiss]);
	// The field changed while picking (a team left, or the number of boxes did): refit the draft.
	const fits = draft?.length === saved.length && draft.every((b, i) => b.slot === saved[i].slot && (b.teamId === null || records[b.teamId]));
	const boxes = open && draft ? (fits ? draft : toBoxes(toPicks(draft), swiss)) : saved;
	const picks = toPicks(boxes);
	const active = open ? (boxes[target]?.teamId === null ? target : nextEmpty(boxes, 0)) : -1;
	const teams = Object.values(board.teams).sort((a, b) => a.name.localeCompare(b.name));

	useEffect(() => {
		if (!open) return;
		const stored = guestDraft.read<SwissPicks>(board.tournamentId);
		if (stored) setDraft((current) => current ?? toBoxes(stored, swiss));
		// Only when the stage opens; later board refreshes must not bring the stored picks back.
	}, [open, board.tournamentId]);

	const change = (next: Box[]) => {
		setDraft(next);
		if (!board.signedIn) guestDraft.write(board.tournamentId, toPicks(next));
	};
	const remove = (index: number) => {
		change(boxes.map((b, i) => (i === index ? { ...b, teamId: null } : b)));
		setTarget(index);
	};
	const tapTeam = (teamId: number) => {
		const at = boxes.findIndex((b) => b.teamId === teamId);
		if (at >= 0) return remove(at);
		if (active < 0) return;
		const next = boxes.map((b, i) => (i === active ? { ...b, teamId } : b));
		change(next);
		setTarget(Math.max(0, nextEmpty(next, active)));
	};
	const discard = () => {
		setDraft(null);
		setTarget(0);
		guestDraft.write(board.tournamentId, null);
	};

	const name = (slot: SwissSlot) => (slot === 'ADVANCE' ? 'Advance' : swissSlotRecord(slot, rules));
	const columns = SWISS_SLOTS.map((slot) => `minmax(0,${rules.slots[slot]}fr)`).join(' ');

	return (
		<div className='space-y-10'>
			<StatusBar board={board} open={open} remaining={remaining} score={scoreSwissPicks(board.mySwissPicks, records, rules).points} />

			<div className='grid gap-8 sm:grid-cols-2 xl:gap-7 xl:[grid-template-columns:var(--columns)]' style={{ '--columns': columns } as React.CSSProperties}>
				{SWISS_SLOTS.map((slot) => (
					// Tablet: 3-0 and 0-3 share a row, the bigger group gets its own below.
					<section key={slot} className={cn('min-w-0 space-y-3.5', slot === 'ADVANCE' && 'sm:order-1 sm:col-span-2 xl:order-none xl:col-span-1')}>
						<div>
							<h3 className={cn(display, 'text-4xl text-white')}>{name(slot)}</h3>
							<p className='mt-1 text-sm text-neutral-400'>
								{SUBTITLE[slot]}
								{slot === 'ADVANCE' && ` ${swissSlotRecord(slot, rules)}`}
							</p>
						</div>
						<div className='grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2.5 xl:grid-cols-[repeat(auto-fit,minmax(4.75rem,1fr))]'>
							{boxes.map((box, i) =>
								box.slot === slot ? (
									<PickBox
										key={i}
										team={box.teamId === null ? null : board.teams[box.teamId]}
										label={name(slot)}
										active={active === i}
										open={open}
										record={box.teamId === null || board.phase !== 'locked' ? null : records[box.teamId]}
										result={box.teamId === null ? 'pending' : swissResult(slot, records[box.teamId], rules)}
										onTap={() => (box.teamId === null ? setTarget(i) : remove(i))}
									/>
								) : null,
							)}
						</div>
					</section>
				))}
			</div>

			<section className='space-y-3.5'>
				<div className='flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1'>
					<h3 className={cn(display, 'text-2xl text-white')}>Teams</h3>
					{open && (
						<p aria-live='polite' className='text-sm text-neutral-300'>
							{active < 0 ? 'All picked. Tap a pick to change it.' : `Tap a team to put it in ${name(boxes[active].slot)}. Tap a pick to remove it.`}
						</p>
					)}
				</div>
				<div className='grid grid-cols-4 gap-2 sm:grid-cols-6 sm:gap-2.5 xl:grid-cols-8'>
					{teams.map((team) => {
						const slot = picks[team.id];
						const record = records[team.id];
						return (
							<button
								key={team.id}
								type='button'
								disabled={!open}
								aria-pressed={!!slot}
								onClick={() => tapTeam(team.id)}
								className={cn(
									'flex min-h-32 min-w-0 flex-col items-center justify-center gap-2 border px-1 py-2.5 text-center text-sm font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
									slot && open ? 'border-neutral-700 bg-transparent text-neutral-400' : 'border-neutral-600 bg-neutral-900 text-white',
									open ? 'hover:border-white' : 'cursor-default',
								)}
							>
								<TeamMark team={team} size='lg' className={cn(slot && open && 'opacity-50')} />
								<span className='line-clamp-2 max-w-full break-words'>{team.name}</span>
								<span className='min-h-4 text-[13px] font-medium text-neutral-400'>
									{board.phase === 'locked' ? <LockedNote board={board} teamId={team.id} record={`${record.wins}–${record.losses}`} name={name} /> : slot ? name(slot) : ''}
								</span>
							</button>
						);
					})}
				</div>
			</section>

			{open && (
				<SaveBar
					made={Object.keys(picks).length}
					total={swissPickCount(rules)}
					dirty={!samePicks(picks, toPicks(saved))}
					saving={saving}
					signedIn={board.signedIn}
					onSave={async () => {
						if (await save({ swissPicks: picks })) discard();
					}}
					onUndo={discard}
					onClear={() => {
						change(boxes.map((b) => ({ ...b, teamId: null })));
						setTarget(0);
					}}
				/>
			)}
			<Leaderboard board={board} />
		</div>
	);
}

/** A team's record so far and where most people put it. */
function LockedNote({ board, teamId, record, name }: { board: PickemBoard; teamId: number; record: string; name: (slot: SwissSlot) => string }) {
	const split = board.swissCrowd[teamId];
	const top = SWISS_SLOTS.map((slot) => ({ slot, count: split?.[slot] ?? 0 })).sort((a, b) => b.count - a.count)[0];
	return (
		<>
			<span className='font-mono tabular-nums text-white'>{record}</span>
			{top.count > 0 && (
				<span className='block'>
					{Math.round((top.count / board.entrants) * 100)}% {name(top.slot)}
				</span>
			)}
		</>
	);
}

interface PickBoxProps {
	team: PickemTeam | null;
	label: string;
	active: boolean;
	open: boolean;
	record: { wins: number; losses: number } | null;
	result: 'pending' | 'correct' | 'wrong';
	onTap: () => void;
}

function PickBox({ team, label, active, open, record, result, onTap }: PickBoxProps) {
	return (
		<button
			type='button'
			disabled={!open}
			onClick={onTap}
			aria-label={team ? `${label}: ${team.name}${open ? ', remove' : result === 'pending' ? '' : `, ${result}`}` : `${label}: empty${active ? ', next pick goes here' : ''}`}
			className={cn(
				'flex h-32 min-w-0 flex-col items-center justify-center gap-2.5 border-2 px-1.5 text-center text-sm font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-black sm:h-36',
				!open && 'cursor-default',
				!team && (active ? 'border-white bg-neutral-800 text-white' : 'border-dashed border-neutral-500 text-neutral-400'),
				!team && open && 'hover:border-white',
				team && result !== 'wrong' && 'border-white bg-white text-black',
				team && open && 'hover:bg-neutral-300',
				team && result === 'wrong' && 'border-neutral-700 text-neutral-400',
			)}
		>
			{team ? (
				<>
					<TeamMark team={team} size='lg' className={cn(result === 'wrong' && 'opacity-50')} />
					<span className={cn('line-clamp-2 max-w-full break-words', result === 'wrong' && 'line-through')}>{team.name}</span>
					{record && (
						<span className='flex items-center gap-1 font-mono text-[13px] font-medium tabular-nums'>
							{record.wins}–{record.losses}
							{result === 'correct' && <Check aria-hidden className='h-4 w-4' />}
							{result === 'wrong' && <XIcon aria-hidden className='h-4 w-4' />}
						</span>
					)}
				</>
			) : active ? (
				'Choose a team'
			) : open ? (
				'Empty'
			) : (
				'No pick'
			)}
		</button>
	);
}
