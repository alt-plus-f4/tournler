import Link from 'next/link';
import { Lock } from 'lucide-react';
import { getSiteSettings } from '@/lib/site-settings';

/**
 * Dashboard banner while the website is closed (Admin → Settings → Launch): staff browse the full
 * site, so without this it's easy to forget that every visitor is looking at the coming-soon screen.
 */
export async function SiteStateBanner() {
	const site = await getSiteSettings();
	if (site.siteOpen) return null;

	const paused = [!site.loginsEnabled && 'logins', !site.userRegistrationEnabled && 'player sign-ups', !site.teamRegistrationEnabled && 'team registration'].filter(Boolean) as string[];
	const opens = site.launchAt ? new Date(site.launchAt) : null;

	return (
		<section role='status' aria-label='Website status' className='flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-signal-hold/50 bg-signal-hold/10 px-5 py-4'>
			<span aria-hidden className='flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-signal-hold text-black'>
				<Lock size={18} />
			</span>
			<div className='min-w-0 flex-1'>
				<p className='text-base font-bold text-foreground'>The website is closed</p>
				<p className='mt-0.5 text-sm text-muted-foreground'>
					Visitors see the coming-soon screen
					{opens && (
						<>
							{' '}
							with a countdown to{' '}
							<time dateTime={site.launchAt!} suppressHydrationWarning className='text-foreground'>
								{opens.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
							</time>
						</>
					)}
					. Staff see the full site.
					{paused.length > 0 && <> Also paused: {paused.join(', ')}.</>}
				</p>
			</div>
			<Link
				href='/admin/settings/launch'
				className='inline-flex h-[38px] shrink-0 items-center rounded-md bg-foreground px-4 text-sm font-semibold text-background transition-colors hover:bg-neutral-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'
			>
				Launch settings
			</Link>
		</section>
	);
}
