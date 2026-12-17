import Link from 'next/link';
import { Lock } from 'lucide-react';
import { BrandLogo } from '@/components/shell/BrandLogo';
import { Countdown } from './Countdown';
import { RadarBackdrop } from './RadarBackdrop';

/**
 * The full-screen coming-soon screen (/coming-soon; see src/lib/launch.ts): a pre-match radar
 * (RadarBackdrop) behind a single huge headline and the launch clock. A fixed layer over the whole
 * viewport; the `data-coming-soon` marker hides the site header and footer underneath (globals.css),
 * so it reads as its own page while staying in the root layout, which keeps the sign-in modal
 * (z-50, above this) working for staff.
 */
export function ComingSoon({ launchAt, loginsEnabled }: { launchAt: string | null; loginsEnabled: boolean }) {
	return (
		<section data-coming-soon className='fixed inset-0 isolate z-40 overflow-y-auto text-white'>
			<RadarBackdrop />

			<div className='grid min-h-full grid-rows-[auto_1fr_auto] gap-10 px-6 py-6 sm:px-10 sm:py-8'>
				<header className='cs-after flex items-center justify-between gap-6'>
					<BrandLogo size={20} />
					<Link
						href='/sign-in'
						prefetch={false}
						className='rounded-sm px-1 py-2 text-sm text-neutral-400 underline-offset-4 transition-colors hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
					>
						Staff sign in
					</Link>
				</header>

				<div className='flex flex-col items-center justify-center text-center'>
					{/* The site's own Roboto (root layout), at its heaviest weight, like the admin headings. */}
					<h1 className='cs-headline whitespace-nowrap text-[clamp(2.75rem,11.5vw,10.5rem)] font-black uppercase leading-[0.9] text-white'>Coming soon</h1>

					<div className='cs-after mt-8 flex flex-col items-center gap-8 sm:mt-10'>
						{launchAt && <Countdown target={launchAt} />}

						{!loginsEnabled && (
							<p className='inline-flex items-center gap-2 text-sm text-neutral-400'>
								<Lock aria-hidden className='h-3.5 w-3.5' />
								Sign-ins open at launch
							</p>
						)}
					</div>
				</div>

				{/* Same height as the header, so the headline sits in the true middle of the screen. */}
				<div aria-hidden className='h-9' />
			</div>
		</section>
	);
}
