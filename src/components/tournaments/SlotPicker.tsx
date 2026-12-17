'use client';

import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export type PlayoffStage = 'QUARTERFINAL' | 'SEMIFINAL';

export interface TimeSlotOption {
	id: number;
	stage: PlayoffStage;
	/** ISO string. */
	startsAt: string;
}

export const STAGE_LABEL: Record<PlayoffStage, string> = {
	QUARTERFINAL: 'Quarter-finals',
	SEMIFINAL: 'Semi-finals',
};

const STAGES: PlayoffStage[] = ['QUARTERFINAL', 'SEMIFINAL'];

/** Stages that have slots but none picked — the register button stays disabled until this is empty. */
export function missingStages(slots: TimeSlotOption[], selected: Set<number>): PlayoffStage[] {
	return STAGES.filter((stage) => {
		const ofStage = slots.filter((s) => s.stage === stage);
		return ofStage.length > 0 && !ofStage.some((s) => selected.has(s.id));
	});
}

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/**
 * Kickoff options per playoff stage as toggle tiles — a team marks every time it can play, staff
 * schedule from the overlap. Times render in the viewer's own timezone (this only mounts inside an
 * open dialog, after hydration, so there's no server/client mismatch).
 */
export function SlotPicker({ slots, selected, onToggle, disabled }: { slots: TimeSlotOption[]; selected: Set<number>; onToggle: (id: number) => void; disabled?: boolean }) {
	const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return (
		<div className='space-y-5'>
			{STAGES.map((stage) => {
				const ofStage = slots.filter((s) => s.stage === stage);
				if (ofStage.length === 0) return null;
				const picked = ofStage.filter((s) => selected.has(s.id)).length;
				return (
					<fieldset key={stage} className='space-y-2'>
						<legend className='flex w-full items-baseline justify-between gap-3 text-xs font-bold uppercase tracking-[0.1em] text-neutral-400'>
							<span>{STAGE_LABEL[stage]}</span>
							<span className='font-mono font-medium normal-case tracking-normal tabular-nums text-muted-foreground'>
								{picked}/{ofStage.length} picked
							</span>
						</legend>
						<div className='grid grid-cols-2 gap-2 sm:grid-cols-3'>
							{ofStage.map((slot) => {
								const on = selected.has(slot.id);
								const d = new Date(slot.startsAt);
								return (
									<button
										key={slot.id}
										type='button'
										aria-pressed={on}
										disabled={disabled}
										onClick={() => onToggle(slot.id)}
										className={cn(
											'group relative flex flex-col items-start rounded-md border px-3 py-2.5 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
											on ? 'border-white bg-white/[0.08]' : 'border-border bg-background hover:border-neutral-500',
										)}
									>
										<span className={cn('text-[11px] font-bold uppercase tracking-[0.1em]', on ? 'text-white' : 'text-neutral-400')}>
											{dayFmt.format(d)} · {dateFmt.format(d)}
										</span>
										<span className='mt-0.5 font-mono text-base font-medium tabular-nums text-white'>{timeFmt.format(d)}</span>
										<span
											aria-hidden
											className={cn(
												'absolute right-2 top-2 flex h-4 w-4 items-center justify-center rounded-sm border transition-colors',
												on ? 'border-white bg-white text-black' : 'border-neutral-600 text-transparent',
											)}
										>
											<Check className='h-3 w-3' strokeWidth={3} />
										</span>
									</button>
								);
							})}
						</div>
					</fieldset>
				);
			})}
			<p className='text-xs text-muted-foreground'>Times in your timezone ({tz}). Pick every slot your full roster can make — the more you pick, the easier it is to schedule you.</p>
		</div>
	);
}
