import Link from 'next/link';
import { Roboto_Flex } from 'next/font/google';
import { Lock } from 'lucide-react';
import { BrandLogo } from '@/components/shell/BrandLogo';
import { GameGlyph } from '@/components/games/GameMark';
import { GAME_ACCENT } from '@/lib/games';
import { cn } from '@/lib/utils';
import { Countdown } from './Countdown';
import { RadarBackdrop } from './RadarBackdrop';

// The variable sibling of the site's Roboto: its width axis lets the headline go ultra-condensed
// and huge while staying in the brand's family. Loaded only on this page.
const flex = Roboto_Flex({ subsets: ['latin'], axes: ['wdth', 'opsz'], display: 'swap' });

const STEPS = ['Build a team of five', 'Sign up for a bracket', 'Play on our servers'];

/**
 * The full-screen coming-soon screen (/coming-soon; see src/lib/launch.ts): a pre-match radar
 * (RadarBackdrop) behind a single huge headline and the launch clock. A fixed layer over the whole
 * viewport; the `data-coming-soon` marker hides the site header and footer underneath (globals.css),
 * so it reads as its own page while staying in the root layout, which keeps the sign-in modal
 * (z-50, above this) working for staff.
 */
export function ComingSoon({ launchAt, loginsEnabled }: { launchAt: string | null; loginsEnabled: boolean }) {
	return (
		<section data-coming-soon className={cn(flex.className, 'fixed inset-0 z-40 isolate overflow-y-auto text-white')}>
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
					<h1
						className='cs-headline whitespace-nowrap leading-[0.82] text-white'
						// Roboto Flex barely condenses at its heaviest weights, so width 25 at 720 is the
						// tall, compressed setting that still keeps the counters open.
						style={{ fontSize: 'clamp(4.5rem, 21vw, 18rem)', fontVariationSettings: '"wdth" 25, "wght" 720, "opsz" 144' }}
					>
						Coming soon
					</h1>

					<div className='cs-after mt-8 flex flex-col items-center gap-8 sm:mt-10'>
						<p className='max-w-[54ch] text-balance text-base leading-relaxed text-neutral-300 sm:text-lg'>
							School tournaments for <Game game='CS2'>CS2</Game> and <Game game='LOL'>League of Legends</Game>, played on our own servers. Brackets open when the clock runs out.
						</p>

						{launchAt && <Countdown target={launchAt} />}

						{!loginsEnabled && (
							<p className='inline-flex items-center gap-2 text-sm text-neutral-400'>
								<Lock aria-hidden className='h-3.5 w-3.5' />
								Sign-ins open at launch
							</p>
						)}
					</div>
				</div>

				<ol className='cs-after mx-auto flex max-w-3xl flex-col items-center gap-x-10 gap-y-2 text-sm text-neutral-400 sm:flex-row sm:justify-center'>
					{STEPS.map((step, i) => (
						<li key={step} className='flex items-baseline gap-2.5'>
							<span className='font-bold tabular-nums text-white'>{i + 1}</span>
							{step}
						</li>
					))}
				</ol>
			</div>
		</section>
	);
}

/** A game's name with its mark, tinted with the same accent as its dots on the radar. */
function Game({ game, children }: { game: 'CS2' | 'LOL'; children: React.ReactNode }) {
	return (
		// Plain inline (not inline-flex), so the following comma can't wrap onto its own line.
		<span className='whitespace-nowrap font-medium' style={{ color: GAME_ACCENT[game].hex }}>
			<GameGlyph game={game} className={cn('mr-1.5 inline-block h-[0.9em] w-[0.9em] align-[-0.1em]', game === 'LOL' && 'rounded-sm')} />
			{children}
		</span>
	);
}
