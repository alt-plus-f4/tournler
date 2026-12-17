'use client';

import { useEffect, useState } from 'react';

const UNITS = [
	{ unit: 'd', name: 'days', ms: 86_400_000 },
	{ unit: 'h', name: 'hours', ms: 3_600_000 },
	{ unit: 'm', name: 'minutes', ms: 60_000 },
	{ unit: 's', name: 'seconds', ms: 1_000 },
] as const;

function split(remaining: number) {
	let rest = Math.max(0, remaining);
	return UNITS.map(({ ms }) => {
		const value = Math.floor(rest / ms);
		rest -= value * ms;
		return value;
	});
}

/**
 * The launch clock: one line, read like a match timer. Shows dashes until mounted, because the
 * server's "now" and the browser's differ and a mismatch would fail hydration. Screen readers get
 * a single sentence (refreshed by the minute, not every tick) instead of four ticking numbers.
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
		<div className='flex flex-col items-center gap-2'>
			<span className='text-sm text-neutral-400'>Opens in</span>
			<p aria-hidden className='flex items-baseline gap-4 tabular-nums sm:gap-6' style={{ fontVariationSettings: '"wdth" 60' }}>
				{UNITS.map(({ unit }, i) => (
					<span key={unit} className='flex items-baseline gap-1'>
						<span className={i === 3 ? 'text-4xl font-light text-neutral-400 sm:text-5xl' : 'text-4xl font-light text-white sm:text-5xl'}>
							{parts ? String(parts[i]).padStart(2, '0') : '--'}
						</span>
						<span className='text-base text-neutral-500'>{unit}</span>
					</span>
				))}
			</p>
			<span className='sr-only'>{spoken}</span>
		</div>
	);
}
