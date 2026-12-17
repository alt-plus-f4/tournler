'use client';

import { useEffect, useState } from 'react';

const UNITS = [
	{ unit: 'd', ms: 86_400_000 },
	{ unit: 'h', ms: 3_600_000 },
	{ unit: 'm', ms: 60_000 },
	{ unit: 's', ms: 1_000 },
] as const;

function split(remaining: number) {
	let rest = Math.max(0, remaining);
	return UNITS.map(({ ms }) => {
		const value = Math.floor(rest / ms);
		rest -= value * ms;
		return value;
	});
}

/** Two-digit (or longer, for 100+ days) group where each digit rolls in when it changes. */
function RollingNumber({ value }: { value: number | null }) {
	const digits = value === null ? '--' : String(value).padStart(2, '0');
	return (
		<span className='inline-flex overflow-hidden'>
			{digits.split('').map((d, i) => (
				// Keyed by position and value: a changed digit remounts, which replays .cs-digit.
				<span key={`${digits.length - i}-${d}`} className='cs-digit'>
					{d}
				</span>
			))}
		</span>
	);
}

/**
 * The launch clock: one line, read like a match timer, in the site's own type. Shows dashes until
 * mounted, because the server's "now" and the browser's differ and a mismatch would fail hydration.
 * Screen readers get a single sentence (refreshed by the minute, not every tick) instead of four
 * ticking numbers.
 */
export function Countdown({ target }: { target: string }) {
	const end = new Date(target).getTime();
	const [now, setNow] = useState<number | null>(null);

	useEffect(() => {
		setNow(Date.now());
		const id = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(id);
	}, []);

	if (now !== null && end - now <= 0) {
		return <p className='text-lg font-medium text-white'>Opening any moment now</p>;
	}

	const parts = now === null ? null : split(end - now);
	const spoken = parts ? `Opens in ${parts[0]} days, ${parts[1]} hours and ${parts[2]} minutes` : 'Opens soon';

	return (
		<div className='flex flex-col items-center gap-3'>
			<span className='text-sm font-medium uppercase tracking-[0.2em] text-neutral-400'>Opens in</span>
			<p aria-hidden className='flex items-baseline gap-4 tabular-nums sm:gap-7'>
				{UNITS.map(({ unit }, i) => (
					<span key={unit} className='flex items-baseline gap-1'>
						<span className={i === 3 ? 'text-4xl font-bold text-neutral-400 sm:text-6xl' : 'text-4xl font-bold text-white sm:text-6xl'}>
							<RollingNumber value={parts ? parts[i] : null} />
						</span>
						<span className='text-base font-medium text-neutral-500 sm:text-lg'>{unit}</span>
					</span>
				))}
			</p>
			<span className='sr-only'>{spoken}</span>
		</div>
	);
}
