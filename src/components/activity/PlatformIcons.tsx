import type { SVGProps } from 'react';

/** TikTok note mark, single-colour (currentColor) — drawn to sit with lucide's 24px grid. */
export function TikTokIcon(props: SVGProps<SVGSVGElement>) {
	return (
		<svg viewBox='0 0 24 24' fill='currentColor' aria-hidden {...props}>
			<path d='M16.6 2h-3.3v13.2a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9a6.3 6.3 0 1 0 5.3 6.2V8.6a7.9 7.9 0 0 0 4.4 1.4V6.7a4.5 4.5 0 0 1-4.4-4.7Z' />
		</svg>
	);
}

/** YouTube Shorts: the play-button tile, single-colour with the triangle knocked out. */
export function ShortsIcon(props: SVGProps<SVGSVGElement>) {
	return (
		<svg viewBox='0 0 24 24' fill='currentColor' aria-hidden {...props}>
			<path fillRule='evenodd' d='M7 4h10a5 5 0 0 1 5 5v6a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5Zm3 4.8v6.4l5.5-3.2L10 8.8Z' />
		</svg>
	);
}
