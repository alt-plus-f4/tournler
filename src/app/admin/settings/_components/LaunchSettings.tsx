'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { StatusPill } from '@/components/admin/AdminPage';
import { Row, Section, READ_ONLY_NOTE } from './settings-ui';
import { Toggle, fieldInput, patch, primaryButton, secondaryButton, useSettingSave } from './settings-controls';

export interface LaunchSettingsView {
	siteOpen: boolean;
	/** ISO string, or null for no countdown. */
	launchAt: string | null;
	loginsEnabled: boolean;
	userRegistrationEnabled: boolean;
	teamRegistrationEnabled: boolean;
	/** Most teams allowed site-wide; null = no limit. */
	teamLimit: number | null;
}

/** ISO → the value a datetime-local input wants, in the browser's own time zone. */
function toLocalInput(iso: string | null) {
	if (!iso) return '';
	const d = new Date(iso);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const LAUNCH_SWITCHES = [
	{
		key: 'loginsEnabled',
		title: 'Logins',
		description: 'Players with an account can sign in. Staff can always sign in.',
		on: 'Players can sign in',
		off: 'Sign-ins paused',
	},
	{
		key: 'userRegistrationEnabled',
		title: 'Player registration',
		description: 'New accounts are created on a first Discord or email sign-in. Off: only existing accounts can sign in.',
		on: 'New players can sign up',
		off: 'Sign-ups closed',
	},
	{
		key: 'teamRegistrationEnabled',
		title: 'Team registration',
		description: 'Players can create teams and sign them up for tournaments (each tournament still has its own registration switch).',
		on: 'Teams can register',
		off: 'Team registration closed',
	},
] as const;

/** Launch controls: coming-soon switch, countdown, logins, registrations and the team limit (src/lib/launch.ts). */
export function LaunchSettings({ initial, teamCount, canEdit }: { initial: LaunchSettingsView; teamCount: number; canEdit: boolean }) {
	const [launch, setLaunch] = useState(initial);
	const [launchInput, setLaunchInput] = useState(toLocalInput(initial.launchAt));
	const [limitInput, setLimitInput] = useState(initial.teamLimit === null ? '' : String(initial.teamLimit));
	const { saving, save } = useSettingSave();

	const update = (key: string, body: Partial<LaunchSettingsView>, success: string) => {
		const previous = launch;
		setLaunch((l) => ({ ...l, ...body }));
		void save(
			key,
			() => patch('/api/admin/site-settings', body),
			() => setLaunch(previous),
			success,
		);
	};

	const setSiteOpen = (next: boolean) => {
		const question = next ? 'Open the website to everyone? The coming-soon screen goes away for all visitors.' : 'Close the website? Everyone except staff will see the coming-soon screen.';
		if (!window.confirm(question)) return;
		update('siteOpen', { siteOpen: next }, next ? 'Website is open' : 'Website closed: coming-soon screen is on');
	};

	const saveLaunchDate = () => {
		const at = new Date(launchInput);
		if (!launchInput || Number.isNaN(at.getTime())) return;
		update('launchAt', { launchAt: at.toISOString() }, 'Countdown updated');
	};

	const clearLaunchDate = () => {
		setLaunchInput('');
		update('launchAt', { launchAt: null }, 'Countdown removed');
	};

	const parsedLimit = /^\d+$/.test(limitInput.trim()) ? Number(limitInput.trim()) : null;
	const limitValid = parsedLimit !== null && parsedLimit >= 1 && parsedLimit <= 10_000;

	const saveLimit = () => {
		if (!limitValid) return;
		update('teamLimit', { teamLimit: parsedLimit }, `Team limit set to ${parsedLimit}`);
	};

	const clearLimit = () => {
		setLimitInput('');
		update('teamLimit', { teamLimit: null }, 'Team limit removed');
	};

	const dateChanged = launchInput !== toLocalInput(launch.launchAt);
	const limitChanged = parsedLimit !== launch.teamLimit;
	const busy = (key: string) => !canEdit || saving === key;
	const full = launch.teamLimit !== null && teamCount >= launch.teamLimit;

	return (
		<Section
			id='launch'
			title='Launch'
			aside={
				canEdit ? (
					<Link href='/coming-soon' target='_blank' className='inline-flex items-center gap-1 text-[13px] text-white hover:underline hover:underline-offset-4'>
						Preview coming-soon page <ExternalLink className='h-3 w-3' aria-hidden />
					</Link>
				) : (
					READ_ONLY_NOTE
				)
			}
		>
			<Row title='Website' description='Closed: every public page shows the coming-soon screen, without the navbar. Staff still see the full site, and Admin and sign-in keep working.'>
				<div className='flex flex-wrap items-center gap-3'>
					<Toggle checked={launch.siteOpen} onChange={setSiteOpen} label={launch.siteOpen ? 'Open to everyone' : 'Closed (coming soon)'} disabled={busy('siteOpen')} />
					<StatusPill tone={launch.siteOpen ? 'ready' : 'hold'}>{launch.siteOpen ? 'Live' : 'Coming soon'}</StatusPill>
				</div>
			</Row>
			<Row title='Countdown' description='Launch time shown on the coming-soon screen, in your time zone. Clear it to hide the countdown.'>
				<div className='flex flex-wrap items-center gap-2'>
					<label htmlFor='launch-at' className='sr-only'>
						Launch time
					</label>
					<input id='launch-at' type='datetime-local' value={launchInput} onChange={(e) => setLaunchInput(e.target.value)} disabled={busy('launchAt')} className={fieldInput} />
					<button type='button' onClick={saveLaunchDate} disabled={busy('launchAt') || !launchInput || !dateChanged} className={primaryButton}>
						{saving === 'launchAt' ? 'Saving…' : 'Save'}
					</button>
					{launch.launchAt && (
						<button type='button' onClick={clearLaunchDate} disabled={busy('launchAt')} className={secondaryButton}>
							Clear
						</button>
					)}
				</div>
			</Row>
			{LAUNCH_SWITCHES.map((sw) => (
				<Row key={sw.key} title={sw.title} description={sw.description}>
					<Toggle
						checked={launch[sw.key]}
						onChange={(next) => update(sw.key, { [sw.key]: next }, next ? `${sw.title}: on` : `${sw.title}: off`)}
						label={launch[sw.key] ? sw.on : sw.off}
						disabled={busy(sw.key)}
					/>
				</Row>
			))}
			<Row
				title='Team limit'
				description='The most teams the site takes, across both games. When it’s reached, creating teams stops until you raise or remove the limit. Staff can still create teams.'
			>
				<div className='flex flex-col gap-3'>
					<form
						className='flex flex-wrap items-center gap-2'
						onSubmit={(e) => {
							e.preventDefault();
							saveLimit();
						}}
					>
						<label htmlFor='team-limit' className='sr-only'>
							Team limit
						</label>
						<input
							id='team-limit'
							type='number'
							inputMode='numeric'
							min={1}
							max={10_000}
							placeholder='No limit'
							value={limitInput}
							onChange={(e) => setLimitInput(e.target.value)}
							disabled={busy('teamLimit')}
							aria-invalid={limitInput !== '' && !limitValid}
							aria-describedby='team-limit-status'
							className={`${fieldInput} w-32`}
						/>
						<button type='submit' disabled={busy('teamLimit') || !limitValid || !limitChanged} className={primaryButton}>
							{saving === 'teamLimit' ? 'Saving…' : 'Save'}
						</button>
						{launch.teamLimit !== null && (
							<button type='button' onClick={clearLimit} disabled={busy('teamLimit')} className={secondaryButton}>
								Remove limit
							</button>
						)}
					</form>
					<p id='team-limit-status' className='flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground'>
						{launch.teamLimit === null ? (
							<>
								<span className='font-mono tabular-nums text-white'>{teamCount}</span> {teamCount === 1 ? 'team' : 'teams'} registered, no limit
							</>
						) : (
							<>
								<span className='font-mono tabular-nums text-white'>
									{teamCount} / {launch.teamLimit}
								</span>
								teams registered
								{full ? <StatusPill tone='hold'>Full: registration stopped</StatusPill> : <StatusPill tone='ready'>{launch.teamLimit - teamCount} left</StatusPill>}
							</>
						)}
					</p>
					{limitInput !== '' && !limitValid && <p className='text-[13px] text-signal-live'>Enter a whole number from 1 to 10000.</p>}
				</div>
			</Row>
		</Section>
	);
}
