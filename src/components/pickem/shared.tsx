'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Roboto_Condensed } from 'next/font/google';
import useSWR, { type KeyedMutator } from 'swr';
import { Hourglass, Lock } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { PlayerAvatar } from '@/components/PlayerAvatar';
import { TeamLogo, type TeamLogoSize } from '@/components/TeamLogo';
import { useToast } from '@/lib/hooks/use-toast';
import { formatCountdown, useCountdown } from '@/lib/hooks/use-countdown';
import type { PickemBoard, PickemTeam } from '@/lib/pickem/data';
import { cn } from '@/lib/utils';

const condensed = Roboto_Condensed({ weight: '900', subsets: ['latin', 'cyrillic'], display: 'swap' });
/** The big condensed capitals used for every pick'em heading. */
export const display = cn(condensed.className, 'uppercase leading-none');

export async function fetchBoard(url: string): Promise<PickemBoard> {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`Request failed: ${res.status}`);
	return res.json();
}

/** One stage's board. Every component asking for the same tournament shares the request. */
export function usePickemBoard(tournamentId: number) {
	const url = `/api/tournaments/${tournamentId}/pickem`;
	return { url, ...useSWR<PickemBoard>(url, fetchBoard, { refreshInterval: (latest) => (latest?.finished ? 0 : 20000), revalidateOnFocus: true }) };
}

/** Whether picks can be made right now; follows the countdown without waiting for the next refresh. */
export function useOpen(board: PickemBoard): { open: boolean; remaining: number | null } {
	const remaining = useCountdown(board.phase === 'open' ? board.locksAt : null);
	return { open: board.phase === 'open' && (remaining === null || remaining > 0), remaining };
}

/** Picks a guest made before signing in, kept on this device so signing in doesn't throw them away. */
export const guestDraft = {
	key: (tournamentId: number) => `pickem-draft:${tournamentId}`,
	read<T>(tournamentId: number): T | null {
		try {
			const raw = localStorage.getItem(this.key(tournamentId));
			const value = raw ? JSON.parse(raw) : null;
			return value && typeof value === 'object' ? (value as T) : null;
		} catch {
			return null;
		}
	},
	write(tournamentId: number, value: unknown) {
		try {
			if (value === null) localStorage.removeItem(this.key(tournamentId));
			else localStorage.setItem(this.key(tournamentId), JSON.stringify(value));
		} catch {
			// Private mode or a full store: the picks just don't survive signing in.
		}
	},
};

export function useSavePicks(url: string, mutate: KeyedMutator<PickemBoard>) {
	const { toast } = useToast();
	const [saving, setSaving] = useState(false);
	/** Resolves true once saved and the board shows it. */
	const save = async (body: object): Promise<boolean> => {
		setSaving(true);
		try {
			const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
			const json = await res.json().catch(() => null);
			if (!res.ok) throw new Error(json?.error ?? 'Try again.');
			// Past the copy shared between viewers, so your own picks show at once.
			await mutate(fetchBoard(`${url}?fresh=1`), { revalidate: false });
			toast({ title: 'Picks saved' });
			return true;
		} catch (e) {
			toast({ variant: 'destructive', title: 'Couldn’t save your picks', description: e instanceof Error ? e.message : undefined });
			return false;
		} finally {
			setSaving(false);
		}
	};
	return { saving, save };
}

/** Logo on a black square, so it reads the same on a white (picked) tile as on a dark one. */
export function TeamMark({ team, size, className }: { team: PickemTeam; size: TeamLogoSize; className?: string }) {
	return <TeamLogo src={team.logo} name={team.name} size={size} decorative className={cn('rounded-none border-0 bg-black text-white', className)} />;
}

export function StatusBar({ board, open, remaining, score }: { board: PickemBoard; open: boolean; remaining: number | null; score: number }) {
	const entrants = `${board.entrants} ${board.entrants === 1 ? 'entrant' : 'entrants'}`;
	const locked = board.phase === 'locked' || (board.phase === 'open' && !open);
	const waiting = board.kind === 'swiss' ? 'Pick who goes unbeaten, who gets through and who goes winless.' : 'Fill the bracket from the quarter-finals to the final. Later rounds are worth more.';
	return (
		<div className='flex flex-wrap items-center justify-between gap-4'>
			<div className='flex items-center gap-3'>
				{open ? (
					<span aria-hidden className='h-2 w-2 rounded-full bg-signal-ready' />
				) : locked ? (
					<Lock className='h-4 w-4 text-neutral-300' aria-hidden />
				) : (
					<Hourglass className='h-4 w-4 text-neutral-300' aria-hidden />
				)}
				<div>
					<p className='font-bold text-white'>{open ? 'Picks are open' : locked ? 'Picks are locked' : 'Picks aren’t open yet'}</p>
					<p className='text-sm text-muted-foreground'>
						{open ? (
							<>
								{board.locksAt && (
									<>
										Locks in <span className='font-mono tabular-nums text-white'>{remaining === null ? '…' : formatCountdown(remaining)}</span>
										{board.kind === 'swiss' && ' or when the first match starts'} ·{' '}
									</>
								)}
								{entrants}
							</>
						) : locked ? (
							`${entrants}${board.finished ? '' : ' · points land as matches finish'}`
						) : (
							waiting
						)}
					</p>
				</div>
			</div>
			{board.signedIn && board.phase !== 'not_started' && (
				<p className='text-right text-sm text-neutral-400'>
					Your score{' '}
					<span className='ml-1 font-mono text-xl font-medium tabular-nums text-white'>
						{score}
						<span className='text-muted-foreground'>/{board.maxPoints}</span>
					</span>
				</p>
			)}
		</div>
	);
}

interface SaveBarProps {
	made: number;
	total: number;
	dirty: boolean;
	saving: boolean;
	signedIn: boolean;
	onSave: () => void;
	onUndo: () => void;
	onClear: () => void;
}

export function SaveBar({ made, total, dirty, saving, signedIn, onSave, onUndo, onClear }: SaveBarProps) {
	const pathname = usePathname();
	const query = useSearchParams().toString();
	return (
		<div
			className={cn(
				'flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border border-neutral-600 bg-neutral-950 px-4 py-3',
				// Stays in view only while there is something to save.
				(signedIn ? dirty : made > 0) && 'sticky bottom-3 z-10 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.85)]',
			)}
		>
			<div className='min-w-48 max-w-lg flex-1 space-y-2'>
				<p className='text-sm font-bold text-white' aria-live='polite'>
					{made === total ? `All ${total} picks made` : `${made} of ${total} picks made`}
					{signedIn && made > 0 && <span className='font-normal text-neutral-400'>{dirty ? ' · not saved yet' : ' · saved'}</span>}
				</p>
				<div aria-hidden className='flex gap-1'>
					{Array.from({ length: total }, (_, i) => (
						<span key={i} className={cn('h-1.5 flex-1', i < made ? 'bg-white' : 'bg-neutral-700')} />
					))}
				</div>
			</div>
			<div className='flex flex-wrap gap-2'>
				{signedIn && dirty ? (
					<Button variant='ghost' className='h-11' onClick={onUndo} disabled={saving}>
						Undo
					</Button>
				) : (
					made > 0 && (
						<Button variant='ghost' className='h-11' onClick={onClear} disabled={saving}>
							Start over
						</Button>
					)
				)}
				{signedIn ? (
					<Button className='h-11' onClick={onSave} isLoading={saving} disabled={saving || !dirty}>
						Save picks
					</Button>
				) : (
					<Link href={`/sign-in?callbackUrl=${encodeURIComponent(query ? `${pathname}?${query}` : pathname)}`} className={buttonVariants({ className: 'h-11' })}>
						Sign in to save picks
					</Link>
				)}
			</div>
		</div>
	);
}

export function Leaderboard({ board }: { board: PickemBoard }) {
	return (
		<section aria-label='Pick’em leaderboard' className='space-y-3'>
			<h3 className={cn(display, 'text-2xl text-white')}>Leaderboard</h3>
			{board.leaderboard.length === 0 ? (
				<p className='text-sm text-muted-foreground'>{board.phase === 'locked' ? 'Nobody made picks for this stage.' : 'Nobody has saved picks yet.'}</p>
			) : (
				<div className='overflow-x-auto border border-border'>
					<table className='w-full border-collapse text-left text-sm'>
						<caption className='sr-only'>Pick’em leaderboard</caption>
						<thead>
							<tr className='border-b border-border text-muted-foreground'>
								<th scope='col' className='w-12 px-3 py-2 font-medium'>
									#
								</th>
								<th scope='col' className='px-3 py-2 font-medium'>
									Player
								</th>
								<th scope='col' className='px-3 py-2 text-right font-medium'>
									Correct
								</th>
								<th scope='col' className='px-3 py-2 text-right font-medium'>
									Points
								</th>
							</tr>
						</thead>
						<tbody>
							{board.leaderboard.map((r, i) => (
								<tr key={r.userId} className='group/player border-b border-border transition-colors duration-150 last:border-b-0 hover:bg-white/5'>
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
