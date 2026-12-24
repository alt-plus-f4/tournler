import { ImageResponse } from 'next/og';
import { NextResponse } from 'next/server';
import { resolveTournamentId } from '@/lib/pickem/data';
import { ogFontConfig } from '@/lib/og/fonts';
import { brandLogoSrc, remoteImageDataUri } from '@/lib/og/kit';
import { getVmixMatches, getVmixTournament, isWalkover, lastRounds, stageName, type VmixMatch } from '@/lib/vmix/data';

const WIDTH = 1920;
const HEIGHT = 1080;
const MARGIN = 64;
/** Title and round names above, breathing room below. */
const TOP = 220;
const BOTTOM = 64;
const GAP = 56;
const MAX_CARD_WIDTH = 440;
const CARD_HEIGHT = 88;
/** The strip above each card that names the round. */
const LABEL_HEIGHT = 26;
/** More matches than this in one round is unreadable on a stream, so earlier rounds are left out. */
const MAX_MATCHES = 8;
const MAX_COLUMNS = 6;

/** Broadcast look in black and white: hairline frames, solid white for winners and live matches. */
const COLOR = {
	background: '#000000',
	panel: '#0f0f0f',
	inset: '#242424',
	line: '#5c5c5c',
	ink: '#ffffff',
	soft: '#c8c8c8',
	muted: '#8a8a8a',
	accent: '#ffffff',
	paused: '#a3a3a3',
} as const;

/** The rounds to draw, left to right. The third-place match is placed separately. */
function columnsOf(matches: VmixMatch[], section: 'upper' | 'lower'): VmixMatch[][] {
	const slots = section === 'lower' ? (['LOSERS'] as const) : (['WINNERS', 'GRAND_FINAL'] as const);
	const columns = slots.flatMap((slot) => {
		const inSlot = matches.filter((m) => m.bracketSlot === slot);
		const rounds = [...new Set(inSlot.map((m) => m.round))].sort((a, b) => a - b);
		return rounds.map((round) => inSlot.filter((m) => m.round === round).sort((a, b) => a.position - b.position));
	});
	return columns.filter((c) => c.length <= MAX_MATCHES).slice(-MAX_COLUMNS);
}

function Side({ match, team, score, logo }: { match: VmixMatch; team: VmixMatch['teamA']; score: number | null; logo: string | null | undefined }) {
	const won = match.status === 'COMPLETED' && match.winnerId !== null && team?.id === match.winnerId;
	const live = match.status === 'LIVE' || match.status === 'PAUSED';
	const lost = match.status === 'COMPLETED' && !won;
	const color = !team || lost ? COLOR.muted : COLOR.ink;
	return (
		<div style={{ display: 'flex', alignItems: 'center', height: CARD_HEIGHT / 2 - 1.5 }}>
			<div style={{ display: 'flex', width: 8, height: '100%', backgroundColor: won ? COLOR.accent : COLOR.inset }} />
			<div style={{ display: 'flex', width: 28, height: 28, margin: '0 12px', opacity: lost ? 0.5 : 1 }}>
				{logo ? (
					// eslint-disable-next-line @next/next/no-img-element
					<img src={logo} width={28} height={28} alt='' style={{ objectFit: 'contain' }} />
				) : (
					<div style={{ display: 'flex', width: 28, height: 28, backgroundColor: COLOR.inset }} />
				)}
			</div>
			<div style={{ display: 'block', flex: 1, marginRight: 10, fontFamily: 'Roboto', fontWeight: 700, fontSize: 22, color, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
				{team?.name ?? (isWalkover(match) ? 'Bye' : 'TBD')}
			</div>
			<div
				style={{
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					width: 48,
					height: '100%',
					backgroundColor: COLOR.inset,
					fontFamily: 'Roboto',
					fontWeight: 900,
					fontSize: 24,
					color: live ? COLOR.accent : color,
				}}
			>
				{score ?? ''}
			</div>
		</div>
	);
}

/**
 * GET /api/vmix/:tournament/bracket-image — the bracket as a 1920x1080 PNG on a transparent
 * background, for an image field in a vMix title. ?section=lower draws the lower bracket of a
 * double-elimination tournament, ?bg=dark fills the background. The `info` feed links to it with a
 * `v` that changes with the bracket.
 */
export async function GET(request: Request, { params }: { params: Promise<{ tournament: string }> }) {
	try {
		const id = await resolveTournamentId((await params).tournament);
		const tournament = id === null ? null : await getVmixTournament(id);
		if (!tournament) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
		if (tournament.format !== 'SINGLE_ELIMINATION' && tournament.format !== 'DOUBLE_ELIMINATION') {
			return NextResponse.json({ error: 'Only elimination tournaments have a bracket image' }, { status: 400 });
		}

		const { searchParams } = new URL(request.url);
		const section = searchParams.get('section') === 'lower' ? 'lower' : 'upper';
		const matches = await getVmixMatches(tournament.id);
		const columns = columnsOf(matches, section);
		if (columns.length === 0) return NextResponse.json({ error: 'This bracket has not been generated yet' }, { status: 404 });

		const last = lastRounds(matches);
		const thirdPlace = section === 'upper' ? matches.find((m) => m.bracketSlot === 'THIRD_PLACE') : undefined;
		const columnWidth = (WIDTH - MARGIN * 2 + GAP) / columns.length;
		const cardWidth = Math.min(MAX_CARD_WIDTH, columnWidth - GAP);
		const area = HEIGHT - TOP - BOTTOM;

		const placed = new Map<number, { match: VmixMatch; x: number; y: number }>();
		columns.forEach((column, c) => column.forEach((match, i) => placed.set(match.id, { match, x: MARGIN + c * columnWidth, y: TOP + ((i + 0.5) / column.length) * area })));
		const lines = [...placed.values()].flatMap(({ match, x, y }) => {
			const next = match.nextMatchId === null ? undefined : placed.get(match.nextMatchId);
			if (!next) return [];
			const from = x + cardWidth;
			const mid = (from + next.x) / 2;
			// Rounded corners; a match level with the next one is a straight line.
			const turn = Math.sign(next.y - y) * Math.min(8, Math.abs(next.y - y) / 2);
			if (turn === 0) return [`M${from} ${y} H${next.x}`];
			return [`M${from} ${y} H${mid - 8} Q${mid} ${y} ${mid} ${y + turn} V${next.y - turn} Q${mid} ${next.y} ${mid + 8} ${next.y} H${next.x}`];
		});
		// Under the final, which is the only match in its column.
		if (thirdPlace) placed.set(thirdPlace.id, { match: thirdPlace, x: MARGIN + (columns.length - 1) * columnWidth, y: HEIGHT - BOTTOM - CARD_HEIGHT / 2 });

		const teams = new Map([...placed.values()].flatMap(({ match }) => [match.teamA, match.teamB]).flatMap((t) => (t ? [[t.id, t.logo] as const] : [])));
		const [fonts, brandLogo, logoEntries] = await Promise.all([
			ogFontConfig(),
			brandLogoSrc(),
			Promise.all([...teams].map(async ([teamId, url]) => [teamId, await remoteImageDataUri(url, 64)] as const)),
		]);
		const logos = new Map(logoEntries);

		return new ImageResponse(
			<div style={{ display: 'flex', position: 'relative', width: WIDTH, height: HEIGHT, backgroundColor: searchParams.get('bg') === 'dark' ? COLOR.background : 'transparent' }}>
				<div
					style={{
						display: 'flex',
						alignItems: 'center',
						position: 'absolute',
						top: 48,
						left: MARGIN,
						width: WIDTH - MARGIN * 2,
						height: 96,
						paddingRight: 32,
						backgroundColor: COLOR.background,
						border: `2px solid ${COLOR.inset}`,
						borderRadius: 6,
						overflow: 'hidden',
					}}
				>
					<div style={{ display: 'flex', width: 12, height: '100%', backgroundColor: COLOR.accent, marginRight: 28 }} />
					<div
						style={{
							display: 'block',
							flex: 1,
							fontFamily: 'Roboto',
							fontWeight: 900,
							fontSize: 44,
							color: COLOR.ink,
							textTransform: 'uppercase',
							overflow: 'hidden',
							textOverflow: 'ellipsis',
							whiteSpace: 'nowrap',
						}}
					>
						{tournament.name}
					</div>
					<div style={{ display: 'flex', fontFamily: 'Roboto', fontWeight: 700, fontSize: 24, letterSpacing: 3, color: COLOR.accent, textTransform: 'uppercase', margin: '0 36px' }}>
						{tournament.format === 'DOUBLE_ELIMINATION' ? `${section} bracket` : 'Playoffs'}
					</div>
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img src={brandLogo} width={150} height={32} alt='' style={{ objectFit: 'contain' }} />
				</div>
				<svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} style={{ position: 'absolute', top: 0, left: 0 }}>
					<path d={lines.join(' ') || 'M0 0'} fill='none' stroke={COLOR.line} strokeWidth='2' />
				</svg>
				{[...placed.values()].map(({ match, x, y }) => {
					const live = match.status === 'LIVE' || match.status === 'PAUSED';
					const liveColor = match.status === 'PAUSED' ? COLOR.paused : COLOR.accent;
					return (
						<div key={match.id} style={{ display: 'flex', flexDirection: 'column', position: 'absolute', left: x, top: y - CARD_HEIGHT / 2 - LABEL_HEIGHT, width: cardWidth }}>
							<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: LABEL_HEIGHT, paddingBottom: 4 }}>
								{/* A plate of its own: on a transparent background it sits over the video. */}
								<div
									style={{
										display: 'flex',
										padding: '2px 8px',
										backgroundColor: COLOR.background,
										fontFamily: 'Roboto',
										fontWeight: 700,
										fontSize: 14,
										letterSpacing: 1.5,
										color: COLOR.soft,
										textTransform: 'uppercase',
									}}
								>
									{stageName(match, tournament.format, last)}
								</div>
								{live && (
									<div style={{ display: 'flex', padding: '2px 8px', backgroundColor: liveColor, fontFamily: 'Roboto', fontWeight: 900, fontSize: 14, letterSpacing: 1, color: COLOR.background }}>
										{match.status === 'PAUSED' ? 'PAUSED' : 'LIVE'}
									</div>
								)}
							</div>
							<div
								style={{
									display: 'flex',
									flexDirection: 'column',
									height: CARD_HEIGHT,
									overflow: 'hidden',
									borderRadius: 4,
									backgroundColor: COLOR.panel,
									border: `1px solid ${live ? liveColor : COLOR.line}`,
								}}
							>
								<Side match={match} team={match.teamA} score={match.scoreTeamA} logo={match.teamA && logos.get(match.teamA.id)} />
								<div style={{ display: 'flex', height: 1, backgroundColor: COLOR.line }} />
								<Side match={match} team={match.teamB} score={match.scoreTeamB} logo={match.teamB && logos.get(match.teamB.id)} />
							</div>
						</div>
					);
				})}
			</div>,
			{ width: WIDTH, height: HEIGHT, fonts, headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60' } },
		);
	} catch (error) {
		console.error('Error drawing the bracket image:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}
