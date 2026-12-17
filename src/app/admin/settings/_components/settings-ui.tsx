import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** One settings card: a titled panel holding Rows. Shared by every /admin/settings/* page. */
export function Section({ id, title, aside, children, tone }: { id: string; title: string; aside?: ReactNode; children: ReactNode; tone?: 'danger' }) {
	return (
		<section id={id} aria-labelledby={`${id}-title`} className={cn('overflow-hidden rounded-xl border bg-card', tone === 'danger' ? 'border-signal-live/40' : 'border-border')}>
			<div className='flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5'>
				<h2 id={`${id}-title`} className={cn('text-[13px] font-black uppercase tracking-[0.1em]', tone === 'danger' && 'text-signal-live')}>
					{title}
				</h2>
				{aside && <div className='text-xs text-muted-foreground'>{aside}</div>}
			</div>
			{children}
		</section>
	);
}

/** A setting row: name + helper text on the left, the control on the right (stacked on mobile). */
export function Row({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
	return (
		<div className='grid gap-4 border-t border-border p-5 first:border-t-0 md:grid-cols-[240px_minmax(0,1fr)] md:gap-6'>
			<div>
				<div className='text-sm font-semibold text-white'>{title}</div>
				{description && <div className='mt-1 text-[13px] leading-snug text-muted-foreground'>{description}</div>}
			</div>
			<div className='min-w-0'>{children}</div>
		</div>
	);
}

export const READ_ONLY_NOTE = 'Needs content management access to change';
