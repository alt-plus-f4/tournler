'use client';

import { StatusPill } from '@/components/admin/AdminPage';
import { formatCountdown, useCountdown } from '@/lib/hooks/use-countdown';

/** "Pick'em 01:23:45" ticking down to the lock; flips to "locked" when it hits zero. */
export function PickemClock({ locksAt }: { locksAt: string | null }) {
	const left = useCountdown(locksAt);
	if (left === 0) return <StatusPill tone='line'>Pick’em locked</StatusPill>;
	return (
		<StatusPill tone='ready'>
			<span aria-hidden className='h-1.5 w-1.5 rounded-full bg-signal-ready' />
			Pick’em {left === null ? (locksAt ? '…' : 'open') : formatCountdown(left)}
		</StatusPill>
	);
}
