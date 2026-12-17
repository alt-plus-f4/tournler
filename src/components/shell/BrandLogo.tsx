import { cn } from '@/lib/utils';

/**
 * The SU Gaming eLeague lockup: the SU Gaming keycap wordmark (public/logo.svg, white on
 * transparent) with "ELEAGUE" set beside it in the system's label voice — Roboto black, uppercase,
 * tracked wide — split by a hairline, the way a broadcast bug pairs a network mark with the show.
 *
 * Sized by `size`: the wordmark's height in px; the label scales with it. `compact` drops the
 * label (tight spots where the bare wordmark has to carry it alone).
 */
export function BrandLogo({ size = 18, compact = false, className }: { size?: number; compact?: boolean; className?: string }) {
	// public/logo.svg is cropped to its ink: 8163 × 1739.
	const width = Math.round(size * (8163 / 1739));
	return (
		<span className={cn('inline-flex items-center', className)} style={{ gap: Math.round(size * 0.5) }}>
			{/* eslint-disable-next-line @next/next/no-img-element -- a 4 KB vector; the optimizer would only rasterize it */}
			<img src='/logo.svg' alt='SU Gaming' width={width} height={size} className='block shrink-0' style={{ width, height: size }} />
			{!compact && (
				<>
					<span aria-hidden className='w-px shrink-0 self-stretch bg-white/25' />
					<span className='font-black uppercase leading-none text-white' style={{ fontSize: Math.max(9, Math.round(size * 0.62)), letterSpacing: '0.18em', marginRight: '-0.18em' }}>
						eLeague
					</span>
				</>
			)}
		</span>
	);
}
