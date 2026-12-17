'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

/** Matches the auth-panel-out animation in globals.css. */
const EXIT_MS = 180;

/**
 * Shell for the intercepted /sign-in route. Uses the Radix Dialog so the modal traps focus, closes
 * on Escape/overlay click, and is announced as a dialog. Closing first flips `open` so Radix plays
 * the exit animation (Presence keeps it mounted while data-state="closed"), then pops the
 * intercepted route off history. Popping straight away would unmount it mid-frame.
 */
export function AuthModal({ title, wide = false, children }: { title: string; /** Edge-to-edge split layout (sign-in). */ wide?: boolean; children: React.ReactNode }) {
	const router = useRouter();
	const [open, setOpen] = useState(true);
	const closing = useRef(false);

	useEffect(() => {
		try {
			if (!sessionStorage.getItem('preAuthPath')) {
				sessionStorage.setItem('preAuthPath', window.location.pathname || '/');
			}
		} catch {
			// sessionStorage may be unavailable (e.g. private browsing) — safe to ignore
		}
	}, []);

	const close = () => {
		if (closing.current) return;
		closing.current = true;
		setOpen(false);
		setTimeout(() => router.back(), EXIT_MS);
	};

	return (
		<Dialog open={open} onOpenChange={(next) => !next && close()}>
			<DialogContent
				overlayClassName='auth-scrim bg-black/70'
				className={cn(
					'auth-panel stage-grid max-h-[calc(100dvh-2rem)] overflow-y-auto shadow-2xl shadow-black/60',
					wide ? 'w-[calc(100vw-2rem)] max-w-lg p-0 md:max-w-4xl lg:max-w-5xl' : 'max-w-md px-6 py-10 sm:px-10',
				)}
			>
				<DialogTitle className='sr-only'>{title}</DialogTitle>
				{children}
			</DialogContent>
		</Dialog>
	);
}
