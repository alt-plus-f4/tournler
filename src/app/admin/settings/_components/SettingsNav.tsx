'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export const SETTINGS_PAGES = [
	{ slug: 'launch', label: 'Launch' },
	{ slug: 'general', label: 'General' },
	{ slug: 'appearance', label: 'Appearance' },
	{ slug: 'badges', label: 'Badges' },
	{ slug: 'integrations', label: 'Integrations' },
	{ slug: 'danger', label: 'Danger zone' },
] as const;

/** Tabs for the settings pages; each is its own route, so the active one comes from the URL. */
export function SettingsNav() {
	const pathname = usePathname() ?? '';
	return (
		<nav aria-label='Settings' className='flex gap-6 overflow-x-auto border-b border-border'>
			{SETTINGS_PAGES.map((page) => {
				const href = `/admin/settings/${page.slug}`;
				const active = pathname === href || pathname.startsWith(`${href}/`);
				return (
					<Link
						key={page.slug}
						href={href}
						aria-current={active ? 'page' : undefined}
						className={cn(
							'-mb-px flex h-10 shrink-0 items-center border-b-2 px-0.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
							active ? 'border-white text-white' : 'border-transparent text-muted-foreground hover:border-neutral-600 hover:text-white',
							page.slug === 'danger' && !active && 'hover:text-signal-live',
						)}
					>
						{page.label}
					</Link>
				);
			})}
		</nav>
	);
}
