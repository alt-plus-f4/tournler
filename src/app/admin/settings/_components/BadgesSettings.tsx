'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { TrophyIcon } from '@/components/trophies/TrophyIcon';
import { BADGE_PLACEMENTS, BADGE_PLACEMENT_LABELS, badgeStatus, type BadgePlacement, type BadgePlacementFlags } from '@/lib/badges/placement';
import { cn } from '@/lib/utils';
import { Row, Section } from './settings-ui';
import { Toggle, patch, useSettingSave } from './settings-controls';

export interface SettingsBadge extends BadgePlacementFlags {
	id: number;
	name: string;
	description: string | null;
	icon: string;
	color: string;
	imageUrl: string | null;
	holders: number;
}

function PlacementCheckbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
	return (
		<label title={label} className={cn('relative inline-flex cursor-pointer items-center justify-center', disabled && 'cursor-not-allowed opacity-50')}>
			<input type='checkbox' className='peer sr-only' checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
			<span
				aria-hidden
				className={cn(
					'flex h-[18px] w-[18px] items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
					checked ? 'border-white bg-white text-black' : 'border-neutral-700 bg-transparent',
				)}
			>
				{checked && <Check className='h-3 w-3' strokeWidth={3} />}
			</span>
			<span className='sr-only'>{label}</span>
		</label>
	);
}

/** Small previews of each placement, drawn with the first badge that uses it. */
function PlacementPreviews({ badges }: { badges: SettingsBadge[] }) {
	const first = (p: BadgePlacement) => badges.find((b) => b[p]);
	const row = badges.filter((b) => b.showInTrophyRow).slice(0, 3);
	const avatar = first('showOnAvatar');
	const name = first('showNextToName');
	const tile = 'flex flex-col gap-2.5 rounded-lg border border-border bg-background p-3.5';
	const label = 'font-mono text-[10px] uppercase tracking-[0.08em] text-muted-foreground';
	return (
		<div className='grid gap-2.5 px-5 pb-5 sm:grid-cols-3'>
			<div className={tile}>
				<span className={label}>Trophy row</span>
				<span className='flex h-11 gap-2'>
					{row.length > 0 ? row.map((b) => <TrophyIcon key={b.id} badge={b} size={44} decorative />) : <span className='self-center text-xs text-muted-foreground'>No badges here yet</span>}
				</span>
				<span className='text-xs text-muted-foreground'>Under the profile header, with name and year.</span>
			</div>
			<div className={tile}>
				<span className={label}>On avatar</span>
				<span className='relative h-11 w-11'>
					<span className='flex h-11 w-11 items-center justify-center rounded-full border border-neutral-700 bg-neutral-900 text-sm font-bold text-neutral-400'>K</span>
					{avatar && (
						<span className='absolute -bottom-1 -right-1 flex rounded-full ring-[3px] ring-background'>
							<TrophyIcon badge={avatar} size={20} decorative />
						</span>
					)}
				</span>
				<span className='text-xs text-muted-foreground'>One badge in the avatar corner.</span>
			</div>
			<div className={tile}>
				<span className={label}>Next to name</span>
				<span className='flex h-11 items-center gap-1.5 font-semibold text-white'>
					kaval
					{name && <TrophyIcon badge={name} size={19} decorative />}
				</span>
				<span className='text-xs text-muted-foreground'>Small mark after the name in rosters, match rooms and the forum.</span>
			</div>
		</div>
	);
}

export function BadgesSettings({ initial, playerBadgeChoice, canEdit }: { initial: SettingsBadge[]; playerBadgeChoice: boolean; canEdit: boolean }) {
	const [badges, setBadges] = useState(initial);
	const [choice, setChoice] = useState(playerBadgeChoice);
	const { saving, save } = useSettingSave();
	const grid = 'grid grid-cols-[minmax(0,1fr)_repeat(3,72px)_64px] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_repeat(3,104px)_80px]';

	const setPlacement = (badge: SettingsBadge, placement: BadgePlacement, value: boolean) => {
		const apply = (v: boolean) => setBadges((list) => list.map((b) => (b.id === badge.id ? { ...b, [placement]: v } : b)));
		apply(value);
		void save(
			`badge-${badge.id}`,
			() => patch(`/api/admin/badges/${badge.id}`, { [placement]: value }),
			() => apply(!value),
			`${badge.name}: ${BADGE_PLACEMENT_LABELS[placement]} ${value ? 'on' : 'off'}`,
		);
	};

	const setChoiceAllowed = (next: boolean) => {
		setChoice(next);
		void save(
			'choice',
			() => patch('/api/admin/site-settings', { playerBadgeChoice: next }),
			() => setChoice(!next),
			next ? 'Players can choose their badges' : 'Player badge choice turned off',
		);
	};

	return (
		<Section
			id='badges'
			title='Badges'
			aside={
				<Link href='/admin/badges' className='text-[13px] text-white hover:underline hover:underline-offset-4'>
					Manage badges →
				</Link>
			}
		>
			<p className='px-5 pb-1 pt-3.5 text-[13px] leading-normal text-muted-foreground'>Choose where each badge appears. Turn everything off to hide a badge without taking it away from players.</p>
			<PlacementPreviews badges={badges} />

			{badges.length === 0 ? (
				<p className='border-t border-border px-5 py-6 text-sm text-muted-foreground'>No badges yet. Create one on the badges page.</p>
			) : (
				<div role='table' aria-label='Badge placements' className='overflow-x-auto'>
					<div role='row' className={cn(grid, 'min-w-[480px] px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground')}>
						<span role='columnheader'>Badge</span>
						{BADGE_PLACEMENTS.map((p) => (
							<span key={p} role='columnheader' className='text-center'>
								{BADGE_PLACEMENT_LABELS[p]}
							</span>
						))}
						<span role='columnheader' className='text-right'>
							Status
						</span>
					</div>
					{badges.map((badge) => {
						const status = badgeStatus(badge);
						return (
							<div key={badge.id} role='row' className={cn(grid, 'min-w-[480px] border-t border-border px-5 py-3 text-sm')}>
								<span role='cell' className='flex min-w-0 items-center gap-3'>
									<TrophyIcon badge={badge} size={32} decorative />
									<span className='min-w-0'>
										<strong className='block truncate text-white'>{badge.name}</strong>
										<span className='text-xs text-muted-foreground'>
											{badge.holders} {badge.holders === 1 ? 'player' : 'players'}
										</span>
									</span>
								</span>
								{BADGE_PLACEMENTS.map((p) => (
									<span key={p} role='cell' className='text-center'>
										<PlacementCheckbox
											checked={badge[p]}
											label={`${badge.name}: ${BADGE_PLACEMENT_LABELS[p]}`}
											disabled={!canEdit || saving === `badge-${badge.id}`}
											onChange={(v) => setPlacement(badge, p, v)}
										/>
									</span>
								))}
								<span role='cell' className={cn('text-right text-xs', status === 'hidden' ? 'text-signal-hold' : 'text-muted-foreground')}>
									{status === 'hidden' ? 'Hidden' : 'Shown'}
								</span>
							</div>
						);
					})}
				</div>
			)}

			<div className='border-t border-border'>
				<Row title='Player choice' description='Players can hide any of their own badges, and pick which one sits on their avatar.'>
					<Toggle checked={choice} onChange={setChoiceAllowed} label={choice ? 'Allowed' : 'Off'} disabled={!canEdit || saving === 'choice'} />
				</Row>
			</div>
		</Section>
	);
}
