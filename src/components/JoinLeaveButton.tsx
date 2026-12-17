'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { CalendarClock, LogIn, LogOut } from 'lucide-react';
import { useToast } from '@/lib/hooks/use-toast';
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose, DialogHeader, DialogFooter, DialogEyebrow, dialogPanelTitle } from '@/components/ui/dialog';
import { revalidateTournamentPage } from '@/lib/actions';
import { SlotPicker, STAGE_LABEL, missingStages, type TimeSlotOption } from '@/components/tournaments/SlotPicker';

interface JoinLeaveButtonProps {
	tournament: {
		id: number;
		name: string;
		startDate: string;
	};
	team: {
		id: number;
		name: string;
	} | null;
	timeLeftToJoin: number;
	/** Every slot is taken — a registered team can still leave, nobody else can join. */
	isFull?: boolean;
	/** Quarter/semi-final kickoff options; empty when the organizer hasn't offered any. */
	timeSlots?: TimeSlotOption[];
}

type DialogMode = 'register' | 'leave' | 'times';

export function JoinLeaveButton({ tournament, team, timeLeftToJoin, isFull = false, timeSlots = [] }: JoinLeaveButtonProps) {
	const { toast } = useToast();
	const [mode, setMode] = useState<DialogMode | null>(null);
	const [isInTournament, setIsInTournament] = useState(false);
	const [loading, setLoading] = useState(true);
	const [submitting, setSubmitting] = useState(false);
	// What the server has stored vs. what's ticked in the open dialog.
	const [savedSlots, setSavedSlots] = useState<number[]>([]);
	const [selected, setSelected] = useState<Set<number>>(new Set());

	useEffect(() => {
		async function checkIfInTournament() {
			if (!team) {
				setLoading(false);
				return;
			}
			try {
				const response = await fetch(`/api/tournaments/${tournament.id}/teams?teamId=${team.id}`);
				if (response.ok) {
					const data = await response.json();
					setIsInTournament(!!data.teamInTournament);
					setSavedSlots(Array.isArray(data.slotIds) ? data.slotIds : []);
				}
			} finally {
				setLoading(false);
			}
		}

		void checkIfInTournament();
	}, [tournament.id, team]);

	const open = (next: DialogMode) => {
		setSelected(new Set(savedSlots));
		setMode(next);
	};

	const toggle = (id: number) =>
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});

	async function submit(method: 'POST' | 'DELETE' | 'PATCH') {
		if (!team) return;
		setSubmitting(true);
		try {
			const slotIds = [...selected];
			const response = await fetch(`/api/tournaments/${tournament.id}/teams`, {
				method,
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ teamId: team.id, slotIds }),
			});

			if (response.ok) {
				setMode(null);
				toast({ title: method === 'POST' ? `${team.name} is registered` : method === 'PATCH' ? 'Match times saved' : `${team.name} left the tournament` });
				if (method !== 'PATCH') setIsInTournament(method === 'POST');
				setSavedSlots(method === 'DELETE' ? [] : slotIds);
				await revalidateTournamentPage(tournament.id);
				return;
			}

			const json = await response.json().catch(() => null);
			toast({
				variant: 'destructive',
				title: method === 'POST' ? "Couldn't register your team" : method === 'PATCH' ? "Couldn't save your match times" : "Couldn't leave the tournament",
				description: json?.error || json?.message || 'Please try again.',
			});
		} finally {
			setSubmitting(false);
		}
	}

	if (!team) return null;

	const hasStarted = new Date(tournament.startDate) <= new Date();
	const registrationClosed = hasStarted || timeLeftToJoin <= 0;
	const blockedByCapacity = isFull && !isInTournament;
	const hasSlots = timeSlots.length > 0;
	const missing = missingStages(timeSlots, selected);
	const picking = mode === 'register' || mode === 'times';

	return (
		<div className='flex flex-col items-start gap-2 sm:items-end'>
			{!loading && (
				<p className='text-sm text-muted-foreground' aria-live='polite'>
					{isInTournament ? (
						<>
							<span className='font-bold text-white'>{team.name}</span> is registered.
						</>
					) : blockedByCapacity ? (
						'Every slot is taken.'
					) : (
						<>
							Register as <span className='font-bold text-white'>{team.name}</span>.
						</>
					)}
				</p>
			)}

			<div className='flex flex-wrap gap-2 sm:justify-end'>
				{isInTournament && hasSlots && !registrationClosed && (
					<Button variant='outline' onClick={() => open('times')} disabled={loading}>
						<CalendarClock className='h-4 w-4' aria-hidden />
						Match times
					</Button>
				)}
				<Button variant={isInTournament ? 'outline' : 'default'} onClick={() => open(isInTournament ? 'leave' : 'register')} disabled={registrationClosed || loading || blockedByCapacity}>
					{loading ? (
						'Checking registration…'
					) : isInTournament ? (
						<>
							<LogOut className='h-4 w-4' aria-hidden />
							Leave tournament
						</>
					) : (
						<>
							<LogIn className='h-4 w-4' aria-hidden />
							Register team
						</>
					)}
				</Button>
			</div>

			<Dialog open={mode !== null} onOpenChange={(o) => !submitting && !o && setMode(null)}>
				<DialogContent panel className={hasSlots && picking ? 'sm:max-w-lg' : 'sm:max-w-md'}>
					<DialogHeader className='pr-8'>
						<DialogEyebrow>{tournament.name}</DialogEyebrow>
						<DialogTitle className={dialogPanelTitle}>{mode === 'leave' ? 'Leave this tournament?' : mode === 'times' ? 'When can you play?' : 'Register your team'}</DialogTitle>
						<DialogDescription className='pt-1 leading-relaxed'>
							{mode === 'leave'
								? `${team.name} will be removed from ${tournament.name}, along with its match times. You can register again while slots are open.`
								: hasSlots
									? `Mark every quarter- and semi-final kickoff ${team.name} can play. You can change this until the tournament starts.`
									: `${team.name} will be registered for ${tournament.name}.`}
						</DialogDescription>
					</DialogHeader>

					{picking && hasSlots && <SlotPicker slots={timeSlots} selected={selected} onToggle={toggle} disabled={submitting} />}

					<DialogFooter bar>
						{picking && missing.length > 0 && (
							<p className='mr-auto self-center text-xs text-muted-foreground' aria-live='polite'>
								Pick a {missing.map((s) => STAGE_LABEL[s].toLowerCase().replace(/s$/, '')).join(' and a ')} time
							</p>
						)}
						<DialogClose asChild>
							<Button variant='outline' disabled={submitting}>
								Cancel
							</Button>
						</DialogClose>
						<Button
							variant={mode === 'leave' ? 'destructive' : 'default'}
							onClick={() => submit(mode === 'leave' ? 'DELETE' : mode === 'times' ? 'PATCH' : 'POST')}
							disabled={submitting || (picking && missing.length > 0)}
							isLoading={submitting}
						>
							{mode === 'leave' ? 'Leave' : mode === 'times' ? 'Save times' : 'Register'}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}
