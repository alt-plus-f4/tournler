'use client';

import { useEffect, useState } from 'react';

/**
 * Milliseconds until `target` (ISO string / Date / null), re-rendered every second while it's in the
 * future. Returns null on the server and before mount so countdowns never cause a hydration mismatch.
 */
export function useCountdown(target: string | Date | null | undefined): number | null {
	const end = target ? new Date(target).getTime() : null;
	const [now, setNow] = useState<number | null>(null);

	useEffect(() => {
		setNow(Date.now());
		if (end === null) return;
		const id = setInterval(() => {
			const t = Date.now();
			setNow(t);
			if (t >= end) clearInterval(id);
		}, 1000);
		return () => clearInterval(id);
	}, [end]);

	if (end === null || now === null) return null;
	return Math.max(0, end - now);
}

/** `1d 04:05:09` / `04:05:09` / `05:09` — tabular-friendly. */
export function formatCountdown(ms: number): string {
	const total = Math.floor(ms / 1000);
	const d = Math.floor(total / 86400);
	const h = Math.floor((total % 86400) / 3600);
	const m = Math.floor((total % 3600) / 60);
	const s = total % 60;
	const pad = (n: number) => n.toString().padStart(2, '0');
	const clock = h > 0 || d > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
	return d > 0 ? `${d}d ${clock}` : clock;
}
