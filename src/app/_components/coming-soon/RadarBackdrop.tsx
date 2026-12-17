import type { CSSProperties } from 'react';
import { GAME_ACCENT } from '@/lib/games';

/**
 * The coming-soon backdrop: a pre-match tactical radar. An original, made-up map (no real CS2
 * layout) drawn as a top-down overview, with a sweep turning over it and player dots that light up
 * as the sweep passes: yellow for CS2, blue for League (GAME_ACCENT).
 *
 * Walls are the "outline of the union" trick: every room is drawn once with a thick wall-colored
 * stroke, then again on top filled with the floor color and no stroke, so only the outer edge of
 * the combined shape survives and corridors flow into rooms without seams.
 *
 * Purely decorative (aria-hidden). Animation lives in globals.css (.radar-*) and stops under
 * prefers-reduced-motion.
 */

const SWEEP_SECONDS = 9;

/** [x, y, width, height] in the 1000×1000 viewBox. */
const ROOMS: [number, number, number, number][] = [
	[405, 820, 200, 110], // south spawn
	[420, 72, 190, 96], // north spawn
	[660, 170, 250, 220], // site A
	[86, 196, 236, 224], // site B
	[468, 296, 74, 430], // mid
	[760, 388, 74, 410], // long
	[596, 752, 238, 64], // long corner
	[150, 418, 74, 316], // tunnels
	[150, 690, 260, 62], // tunnel mouth
	[604, 104, 170, 60], // north → A
	[270, 104, 156, 60], // north → B
	[318, 322, 156, 52], // mid → B window
	[536, 246, 130, 52], // mid → A short
	[505, 726, 90, 98], // mid entrance
];

/** Cover and boxes inside the sites and lanes. */
const CRATES: [number, number, number][] = [
	[742, 236, 40],
	[790, 236, 24],
	[700, 318, 30],
	[842, 300, 34],
	[150, 260, 38],
	[250, 330, 30],
	[198, 372, 22],
	[488, 470, 26],
	[786, 560, 22],
	[612, 768, 26],
];

/** Player dots: [x, y, game]. */
const PLAYERS: [number, number, 'CS2' | 'LOL'][] = [
	[470, 872, 'CS2'],
	[535, 860, 'CS2'],
	[797, 640, 'CS2'],
	[505, 600, 'CS2'],
	[186, 610, 'CS2'],
	[520, 118, 'LOL'],
	[716, 210, 'LOL'],
	[860, 352, 'LOL'],
	[132, 236, 'LOL'],
	[292, 392, 'LOL'],
];

/**
 * Delay so a dot pings exactly when the sweep crosses it. The sweep starts pointing north and turns
 * clockwise, so a dot at bearing β is crossed at β/360 of the period; a negative delay starts the
 * loop mid-cycle so every dot is already in phase on first paint.
 */
function pingDelay(x: number, y: number) {
	const bearing = (Math.atan2(x - 500, -(y - 500)) * 180) / Math.PI;
	const fraction = ((bearing + 360) % 360) / 360;
	return `${(fraction - 1) * SWEEP_SECONDS}s`;
}

const WALL = '#55656a';
const FLOOR = '#070a0b';

export function RadarBackdrop() {
	return (
		<div aria-hidden className='pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-black'>
			<div
				className='radar absolute left-1/2 top-1/2 aspect-square w-[max(104vmin,720px)] -translate-x-1/2 -translate-y-1/2'
				style={{ '--radar-period': `${SWEEP_SECONDS}s` } as CSSProperties}
			>
				<svg viewBox='0 0 1000 1000' className='absolute inset-0 h-full w-full'>
					<defs>
						<pattern id='radar-grid' width='50' height='50' patternUnits='userSpaceOnUse'>
							<path d='M50 0H0V50' fill='none' stroke='#ffffff' strokeOpacity='0.05' strokeWidth='1' />
						</pattern>
						<radialGradient id='radar-fade' cx='50%' cy='50%' r='50%'>
							<stop offset='55%' stopColor='#fff' />
							<stop offset='100%' stopColor='#fff' stopOpacity='0' />
						</radialGradient>
						<mask id='radar-mask'>
							<rect width='1000' height='1000' fill='url(#radar-fade)' />
						</mask>
					</defs>

					<g mask='url(#radar-mask)'>
						<rect width='1000' height='1000' fill='url(#radar-grid)' />

						{/* Walls (outline of the union), then floors. */}
						<g fill={WALL} stroke={WALL} strokeWidth='4' strokeLinejoin='round'>
							{ROOMS.map(([x, y, w, h], i) => (
								<rect key={i} x={x} y={y} width={w} height={h} rx='4' />
							))}
						</g>
						<g fill={FLOOR}>
							{ROOMS.map(([x, y, w, h], i) => (
								<rect key={i} x={x} y={y} width={w} height={h} rx='4' />
							))}
						</g>

						<g fill='#0d1214' stroke={WALL} strokeOpacity='0.7' strokeWidth='1.5'>
							{CRATES.map(([x, y, s], i) => (
								<rect key={i} x={x} y={y} width={s} height={s} />
							))}
						</g>

						{/* Range rings and crosshair, centered on the headline. */}
						<g fill='none' stroke='#ffffff' strokeOpacity='0.11'>
							{[120, 240, 360, 480].map((r) => (
								<circle key={r} cx='500' cy='500' r={r} />
							))}
							<path d='M500 20V980M20 500H980' strokeDasharray='2 10' />
						</g>

						{/* Plant zones and their letters. */}
						<g fill='none' stroke='#ffffff' strokeOpacity='0.16' strokeDasharray='6 6' strokeWidth='1.5'>
							<rect x='690' y='200' width='150' height='96' rx='2' />
							<rect x='120' y='224' width='130' height='110' rx='2' />
						</g>
						<g fill='#ffffff' fillOpacity='0.22' fontFamily='inherit' fontWeight='900' fontSize='64'>
							<text x='862' y='378' textAnchor='middle'>
								A
							</text>
							<text x='290' y='408' textAnchor='middle'>
								B
							</text>
						</g>

						{/* A smoke and a planned route: the board before the round, not during it. */}
						<g fill='none' stroke='#ffffff' strokeOpacity='0.14'>
							<circle cx='505' cy='340' r='38' strokeDasharray='3 5' />
							<circle cx='797' cy='410' r='34' strokeDasharray='3 5' />
							<path d='M505 870 C 505 760, 505 700, 505 620 S 600 520, 640 420 S 720 330, 760 300' strokeDasharray='1 9' strokeLinecap='round' strokeWidth='3' />
						</g>

						{PLAYERS.map(([x, y, game], i) => (
							<g key={i} className='radar-ping' style={{ animationDelay: pingDelay(x, y), color: GAME_ACCENT[game].hex }}>
								<circle cx={x} cy={y} r='22' fill='currentColor' fillOpacity='0.22' className='radar-ping-halo' style={{ transformOrigin: `${x}px ${y}px` }} />
								<circle cx={x} cy={y} r='9' fill='currentColor' stroke='#000' strokeWidth='3' paintOrder='stroke' />
							</g>
						))}
					</g>
				</svg>

				{/* The sweep: a conic trail clipped to the radar's disc, turning once per period. */}
				<div className='radar-sweep absolute inset-0 rounded-full' />
			</div>

			{/* Keeps the headline legible over the map and fades the board into the page. */}
			<div className='absolute inset-0 bg-[radial-gradient(ellipse_46%_40%_at_50%_50%,rgb(0_0_0/0.82),rgb(0_0_0/0.35)_70%,transparent_100%)]' />
			<div className='absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgb(0_0_0/0.9)_100%)]' />
		</div>
	);
}
