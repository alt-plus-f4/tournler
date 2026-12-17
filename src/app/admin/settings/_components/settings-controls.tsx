'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/lib/hooks/use-toast';
import { cn } from '@/lib/utils';

export async function patch(url: string, body: unknown) {
	const res = await fetch(url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
	const payload = await res.json().catch(() => null);
	if (!res.ok) throw new Error(payload?.error || 'Could not save');
	return payload;
}

/**
 * Optimistic save: the caller has already applied the change locally; `run` persists it, and on
 * failure `rollback` puts it back and a toast says why. `saving` names the control in flight.
 */
export function useSettingSave() {
	const router = useRouter();
	const { toast } = useToast();
	const [saving, setSaving] = useState<string | null>(null);

	const save = async (key: string, run: () => Promise<unknown>, rollback: () => void, success: string) => {
		setSaving(key);
		try {
			await run();
			toast({ title: success });
			router.refresh();
		} catch (error) {
			rollback();
			toast({ variant: 'destructive', title: 'Not saved', description: error instanceof Error ? error.message : undefined });
		} finally {
			setSaving(null);
		}
	};

	return { saving, save };
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
	return (
		<button
			type='button'
			role='switch'
			aria-checked={checked}
			disabled={disabled}
			onClick={() => onChange(!checked)}
			className='inline-flex items-center gap-2.5 text-sm focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 [&:focus-visible>span]:ring-2 [&:focus-visible>span]:ring-ring'
		>
			<span className={cn('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-white' : 'bg-neutral-700')}>
				<span className={cn('absolute top-0.5 h-4 w-4 rounded-full transition-[left] motion-reduce:transition-none', checked ? 'left-[18px] bg-black' : 'left-0.5 bg-neutral-400')} />
			</span>
			{label}
		</button>
	);
}

export const primaryButton =
	'h-9 rounded-md bg-white px-4 text-sm font-semibold text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40';
export const secondaryButton =
	'h-9 rounded-md border border-border px-4 text-sm text-muted-foreground transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40';
export const fieldInput =
	'h-9 rounded-md border border-border bg-background px-3 font-mono text-sm text-white [color-scheme:dark] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
