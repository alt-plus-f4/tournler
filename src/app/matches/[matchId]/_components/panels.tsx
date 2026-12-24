'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import useSWR from 'swr';
import { PlayerAvatar } from '@/components/PlayerAvatar';
import { Check, Copy, Download, ExternalLink, Loader2, Play, Server, Swords } from 'lucide-react';
import { GameGlyph } from '@/components/games/GameMark';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useToast } from '@/lib/hooks/use-toast';
import { getMapDisplayName, getMapImage } from '@/lib/tournaments/maps';
import type { HeadToHead } from '@/lib/helpers/head-to-head';
import { RoomPanel, SectionLabel } from './room-ui';
import { formatDuration, formatKd, getBestOf, getSideLabels, getStatsBySide, getWinningSide, isLolMatch, MAP_STATUS_LABEL, type Match, type MatchMapRow, type PlayerStatRow } from './types';

function useCopy() {
	const { toast } = useToast();
	const [copied, setCopied] = useState<string | null>(null);
	const copy = (key: string, text: string) => {
		navigator.clipboard.writeText(text).then(
			() => {
				setCopied(key);
				toast({ title: 'Copied to clipboard' });
				setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
			},
			() => {
				setCopied(null);
				toast({ variant: 'destructive', title: 'Couldn’t copy', description: 'Select the command and copy it manually.' });
			},
		);
	};
	return { copied, copy };
}

/** The map being played now (or next up); falls back to the last map once the series is over. */
function getCurrentMapIndex(maps: MatchMapRow[]) {
	const live = maps.findIndex((m) => m.status === 'LIVE' || m.status === 'PAUSED');
	if (live >= 0) return live;
	const next = maps.findIndex((m) => m.status !== 'COMPLETED');
	return next >= 0 ? next : maps.length - 1;
}

const PANEL_LABEL = 'text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground';

/**
 * Where to connect, FACEIT-style. Connect info only appears once the server has confirmed loading
 * this match (`matchConfigLoadedAt`) — the container can exist for a minute or two before that.
 * Who sees the password is decided server-side (GET /api/matches/[matchId] nulls it for anyone who
 * isn't rostered on this match or staff), so this panel just renders whatever it was given.
 * Location/ping/connected-player cells are intentionally absent: GameServer stores none of that,
 * and this panel never shows a number it can't back up.
 */
export function ServerPanel({ match }: { match: Match }) {
	const { copied, copy } = useCopy();
	const server = match.gameServer;
	const ready = !!server?.matchConfigLoadedAt;
	const address = server && ready ? `${server.connectIp}:${server.port}` : null;
	const password = server?.password || null;
	// `password` must be set BEFORE `connect` — it's read during the handshake, so the reverse
	// order is a well-known cause of "Bad Password" even with the right one.
	const command = address ? `${password ? `password ${password}; ` : ''}connect ${address}` : null;
	const steamUrl = address ? `steam://connect/${address}${password ? `/${encodeURIComponent(password)}` : ''}` : null;

	const maps = [...match.maps].sort((a, b) => a.order - b.order);
	const currentIndex = maps.length > 0 ? getCurrentMapIndex(maps) : -1;
	const currentMap = currentIndex >= 0 ? maps[currentIndex] : null;
	const mapImage = currentMap ? getMapImage(currentMap.mapName) : null;
	const bestOf = getBestOf(match);
	const mapCount = Math.max(bestOf ?? 0, maps.length);

	let statusLine: ReactNode = null;
	if (!address && server) {
		statusLine = (
			<p className='flex items-center gap-2 text-sm text-neutral-300'>
				<Loader2 className='h-4 w-4 animate-spin text-muted-foreground' aria-hidden /> Server is starting — this takes a minute or two
			</p>
		);
	} else if (!address) {
		statusLine = (
			<p className='text-sm text-muted-foreground'>
				{match.status === 'SCHEDULED'
					? match.isPickup
						? 'The server opens once an admin starts the match.'
						: 'The server opens about 5 minutes before the start.'
					: 'Waiting for a free server — every pool server is in use.'}
			</p>
		);
	} else if (match.status === 'SCHEDULED') {
		statusLine = <p className='text-sm text-neutral-300'>Warming up — join early to practice.</p>;
	}

	return (
		<section aria-labelledby='match-server-heading' className='flex flex-col overflow-hidden rounded-md border border-border bg-neutral-950/90'>
			{currentMap && (
				<div className='relative h-[132px] overflow-hidden'>
					{mapImage && <Image src={mapImage} alt='' fill sizes='(min-width: 1024px) 480px, 100vw' className='object-cover' />}
					<div className='absolute inset-0 bg-gradient-to-t from-neutral-950 from-[4%] to-black/35' />
					<div className='absolute inset-x-[18px] bottom-3 flex items-end justify-between gap-3'>
						<div className='min-w-0'>
							<span className='text-[10px] font-bold uppercase tracking-[0.1em] text-neutral-300'>
								Map {currentIndex + 1} of {mapCount}
							</span>
							<p className='truncate text-[26px] font-black uppercase leading-none tracking-[0.03em] text-white'>{getMapDisplayName(currentMap.mapName)}</p>
						</div>
						{bestOf && <span className='shrink-0 font-mono text-xs text-neutral-300'>Bo{bestOf}</span>}
					</div>
				</div>
			)}
			<div className='flex flex-col gap-3.5 px-[18px] pb-[18px] pt-4'>
				<div className='flex items-center justify-between gap-3'>
					<h2 id='match-server-heading' className='flex items-center gap-2 text-[13px] font-black uppercase tracking-[0.12em] text-white'>
						<Server className='h-3.5 w-3.5 text-muted-foreground' aria-hidden /> Server
					</h2>
					{!currentMap && bestOf && <span className='font-mono text-xs text-muted-foreground'>Bo{bestOf}</span>}
				</div>
				{statusLine}
				{address && steamUrl && (
					<>
						<a
							href={steamUrl}
							className='flex h-[52px] items-center justify-center gap-2.5 rounded-md bg-primary text-base font-black uppercase tracking-[0.12em] text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'
						>
							<Play className='h-[18px] w-[18px] fill-current' aria-hidden /> Connect
						</a>
						{command && (
							<label className='flex flex-col gap-1.5'>
								<span className={PANEL_LABEL}>Or paste in the CS2 console</span>
								<span className='flex h-10 items-center overflow-hidden rounded-md border border-border bg-black'>
									<input
										readOnly
										value={command}
										onFocus={(e) => e.currentTarget.select()}
										className='h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-xs text-white focus-visible:outline-none'
									/>
									<button
										type='button'
										onClick={() => copy('cmd', command)}
										aria-label={copied === 'cmd' ? 'Connect command copied' : 'Copy connect command'}
										className='flex h-full w-10 shrink-0 items-center justify-center border-l border-border text-neutral-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
									>
										{copied === 'cmd' ? <Check className='h-4 w-4' aria-hidden /> : <Copy className='h-4 w-4' aria-hidden />}
									</button>
								</span>
							</label>
						)}
					</>
				)}
				<div className='flex items-center justify-between gap-3 text-[13px]'>
					{match.streamUrl ? (
						<a href={match.streamUrl} target='_blank' rel='noopener noreferrer' className='text-neutral-300 underline-offset-4 hover:text-white hover:underline'>
							Watch stream
						</a>
					) : (
						<span />
					)}
					<span className='font-mono text-neutral-500'>Match #{match.id}</span>
				</div>
			</div>
		</section>
	);
}

/**
 * Replaces the Server panel for a League of Legends match (Phase 1 — no hosted LoL servers, see
 * src/lib/tournaments/game-rules.ts): there's no connect info or RCON to show, so the room says
 * plainly where the match actually happens and who's responsible for the result.
 */
export function LolMatchPanel({ match }: { match: Match }) {
	return (
		<RoomPanel
			label={
				<>
					<Swords className='h-3.5 w-3.5' aria-hidden /> League of Legends match
				</>
			}
			bodyClassName='space-y-3'
		>
			<div className='flex items-start gap-3'>
				<GameGlyph game='LOL' className='mt-0.5 h-5 w-5 shrink-0 text-neutral-400' />
				<p className='text-sm text-neutral-200'>
					Tournler doesn&apos;t host League servers. Play this match in the League client{match.status === 'SCHEDULED' ? ' once it starts' : ''} — an organizer records the result here once it&apos;s
					over.
				</p>
			</div>
			{match.status === 'SCHEDULED' && <p className='text-xs text-muted-foreground'>An admin marks this match Live from the Admin tab when it&apos;s time to play.</p>}
			{(match.status === 'LIVE' || match.status === 'PAUSED') && <p className='text-xs text-muted-foreground'>When the game ends, an organizer enters the result from the Admin tab.</p>}
		</RoomPanel>
	);
}

function DemoLink({ match }: { match: Match }) {
	if (!match.demoUrl) return <p className='text-sm text-muted-foreground'>No demo was uploaded for this match.</p>;
	return (
		<a href={match.demoUrl} target='_blank' rel='noopener noreferrer' className='inline-flex items-center gap-2 text-sm text-white underline-offset-4 hover:underline'>
			<Download className='h-4 w-4' aria-hidden /> Download demo
		</a>
	);
}

/**
 * Caster's stream, shown only while the server has actually reported this match LIVE — same
 * "server is the source of truth" principle as StatusReadout's LIVE badge (room-ui.tsx).
 */
export function StreamPanel({ match }: { match: Match }) {
	if (match.status !== 'LIVE' || !match.streamUrl) return null;
	return (
		<RoomPanel
			label={
				<>
					<span className='text-signal-live'>Live</span> Watch
				</>
			}
		>
			<a href={match.streamUrl} target='_blank' rel='noopener noreferrer' className='inline-flex items-center gap-2 text-sm font-bold text-white underline-offset-4 hover:underline'>
				<ExternalLink className='h-4 w-4' aria-hidden /> Watch the broadcast
			</a>
		</RoomPanel>
	);
}

/** Replaces the Server panel once a match is final: who won, and by what margin. */
export function ResultPanel({ match }: { match: Match }) {
	const { teamALabel, teamBLabel } = getSideLabels(match);
	const winningSide = getWinningSide(match);
	const winnerName = winningSide === 'TEAM_A' ? teamALabel : winningSide === 'TEAM_B' ? teamBLabel : null;
	const isSeries = (getBestOf(match) ?? 1) > 1;
	const decided = (match.scoreTeamA ?? 0) !== (match.scoreTeamB ?? 0);
	const winnerScore = winningSide === 'TEAM_A' ? match.scoreTeamA : match.scoreTeamB;
	const loserScore = winningSide === 'TEAM_A' ? match.scoreTeamB : match.scoreTeamA;

	return (
		<RoomPanel bodyClassName='space-y-4'>
			{winnerName ? (
				<div>
					<p className='text-2xl font-black uppercase leading-tight tracking-wide text-white'>{winnerName} won</p>
					<p className='mt-1 text-sm text-muted-foreground'>
						{decided ? (
							<>
								<span className='font-mono tabular-nums text-neutral-200'>
									{winnerScore}–{loserScore}
								</span>{' '}
								{isSeries ? 'on maps' : 'in rounds'}.
							</>
						) : (
							'The server reported no deciding score. An organizer recorded this result.'
						)}
					</p>
				</div>
			) : (
				<p className='text-sm text-muted-foreground'>This match finished without a recorded winner.</p>
			)}
			{/* Series/bo1 demos live on each map row in Match info; only map-less (legacy) matches carry one here. */}
			{match.maps.length === 0 && <DemoLink match={match} />}
		</RoomPanel>
	);
}

/** The quiet facts: format, schedule, timing, map order. */
export function MatchInfoPanel({ match }: { match: Match }) {
	const bestOf = getBestOf(match);
	// Series length is omitted (not guessed) when the match inherits a tournament default we don't have.
	const format = [bestOf ? `Best of ${bestOf}` : null, match.isPickup ? (match.pickupMode === 'CAPTAIN_DRAFT' ? 'captain draft pickup' : 'open pickup') : null].filter(Boolean).join(' · ');
	const rows: { label: string; value: ReactNode }[] = [
		...(format ? [{ label: 'Format', value: format.charAt(0).toUpperCase() + format.slice(1) }] : []),
		{
			label: match.status === 'SCHEDULED' ? 'Starts' : 'Scheduled',
			value: (
				<span className='font-mono tabular-nums' suppressHydrationWarning>
					{new Date(match.matchDate).toLocaleString(undefined, {
						weekday: 'short',
						month: 'short',
						day: 'numeric',
						hour: '2-digit',
						minute: '2-digit',
					})}
				</span>
			),
		},
	];
	if (match.startedAt && match.completedAt) {
		rows.push({
			label: 'Duration',
			value: <span className='font-mono tabular-nums'>{formatDuration(new Date(match.completedAt).getTime() - new Date(match.startedAt).getTime())}</span>,
		});
	}
	if (match.completedAt) {
		rows.push({
			label: 'Finished',
			value: (
				<span className='font-mono tabular-nums' suppressHydrationWarning>
					{new Date(match.completedAt).toLocaleString(undefined, {
						month: 'short',
						day: 'numeric',
						hour: '2-digit',
						minute: '2-digit',
					})}
				</span>
			),
		});
	}

	return (
		<RoomPanel label='Match info' bodyClassName='p-0'>
			<dl className='divide-y divide-border'>
				{rows.map((row) => (
					<div key={row.label} className='flex items-baseline justify-between gap-4 px-4 py-2.5 text-sm'>
						<dt className='text-muted-foreground'>{row.label}</dt>
						<dd className='text-right text-neutral-200'>{row.value}</dd>
					</div>
				))}
			</dl>
			{match.maps.length > 0 && (
				<div className='border-t border-border px-4 py-3'>
					<SectionLabel className='mb-2'>Maps</SectionLabel>
					<MapStrip match={match} />
				</div>
			)}
		</RoomPanel>
	);
}

const headToHeadFetcher = async (url: string) => {
	const response = await fetch(url);
	if (!response.ok) throw new Error('Failed to fetch head-to-head');
	const data = await response.json();
	return data.headToHead as HeadToHead | null;
};

/**
 * Past results between this match's two teams (issue #119) — real teams only, hidden entirely for
 * pickups or matches without both sides decided yet, and hidden while there's simply no shared
 * history (a brand-new matchup isn't a "0-0" worth showing).
 */
export function HeadToHeadPanel({ match }: { match: Match }) {
	const { data: h2h } = useSWR(match.isPickup || !match.teamA || !match.teamB ? null : `/api/matches/${match.id}/head-to-head`, headToHeadFetcher);

	if (!h2h || h2h.matches.length === 0) return null;

	return (
		<RoomPanel
			label={
				<>
					<Swords className='h-3.5 w-3.5' aria-hidden /> Head-to-head
				</>
			}
			bodyClassName='space-y-3'
		>
			<div className='flex items-center justify-between text-sm'>
				<span className='truncate font-bold text-white'>{h2h.teamA.name}</span>
				<span className='shrink-0 px-3 font-mono text-base font-black tabular-nums text-white'>
					{h2h.winsA}–{h2h.winsB}
				</span>
				<span className='truncate text-right font-bold text-white'>{h2h.teamB.name}</span>
			</div>

			{h2h.perMap.length > 0 && (
				<div className='space-y-1 border-t border-border pt-3'>
					{h2h.perMap.map((m) => (
						<div key={m.mapName} className='flex items-center justify-between text-xs text-neutral-300'>
							<span className='truncate'>{getMapDisplayName(m.mapName)}</span>
							<span className='font-mono tabular-nums'>
								{m.winsA}–{m.winsB}
							</span>
						</div>
					))}
				</div>
			)}

			<ul className='space-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground'>
				{h2h.matches.slice(0, 5).map((m) => (
					<li key={m.id}>
						<Link href={`/matches/${m.id}`} className='flex items-center justify-between gap-2 underline-offset-4 hover:text-white hover:underline'>
							<span className='truncate'>{m.tournamentName}</span>
							<span className='shrink-0 font-mono tabular-nums'>
								{m.scoreA}–{m.scoreB}
							</span>
						</Link>
					</li>
				))}
			</ul>
		</RoomPanel>
	);
}

function mapWinnerSide(match: Match, m: MatchMapRow) {
	if (m.status !== 'COMPLETED') return null;
	if (m.winnerId !== null) return m.winnerId === match.teamA?.id ? 'TEAM_A' : m.winnerId === match.teamB?.id ? 'TEAM_B' : null;
	if (m.scoreTeamA !== null && m.scoreTeamB !== null && m.scoreTeamA !== m.scoreTeamB) return m.scoreTeamA > m.scoreTeamB ? 'TEAM_A' : 'TEAM_B';
	return null;
}

function MapStatus({ match, map }: { match: Match; map: MatchMapRow }) {
	if (map.status === 'LIVE' && match.status === 'LIVE') {
		return <span className='inline-flex items-center text-xs font-bold uppercase tracking-[0.1em] text-signal-live'>Live</span>;
	}
	if (map.status === 'PAUSED' || (map.status === 'LIVE' && match.status === 'PAUSED')) {
		return <span className='inline-flex items-center text-xs font-bold uppercase tracking-[0.1em] text-signal-hold'>Paused</span>;
	}
	return <span className='text-xs uppercase tracking-[0.1em] text-muted-foreground'>{MAP_STATUS_LABEL[map.status] ?? map.status}</span>;
}

/** Compact map order with per-map score — used inside Match info. */
function MapStrip({ match }: { match: Match }) {
	return (
		<ol className='space-y-1.5'>
			{match.maps.map((m, i) => {
				const win = mapWinnerSide(match, m);
				const played = m.scoreTeamA !== null || m.scoreTeamB !== null;
				return (
					<li key={m.id} className='flex items-center gap-3 text-sm'>
						<span className='w-4 font-mono text-xs text-muted-foreground'>{i + 1}</span>
						<span className='flex-1 truncate text-neutral-200'>{getMapDisplayName(m.mapName)}</span>
						{played && (
							<span className='font-mono tabular-nums'>
								<span className={win === 'TEAM_B' ? 'text-muted-foreground' : 'text-white'}>{m.scoreTeamA ?? 0}</span>
								<span className='text-neutral-600' aria-hidden>
									–
								</span>
								<span className='sr-only'> to </span>
								<span className={win === 'TEAM_A' ? 'text-muted-foreground' : 'text-white'}>{m.scoreTeamB ?? 0}</span>
							</span>
						)}
						<span className='min-w-[5.5rem] text-right'>
							<MapStatus match={match} map={m} />
						</span>
						<span className='flex w-5 shrink-0 justify-end'>
							{m.status === 'COMPLETED' && m.demoUrl && (
								<a
									href={m.demoUrl}
									target='_blank'
									rel='noopener noreferrer'
									className='rounded-sm text-muted-foreground transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
									aria-label={`Download ${getMapDisplayName(m.mapName)} demo`}
									title='Download demo'
								>
									<Download className='h-4 w-4' aria-hidden />
								</a>
							)}
						</span>
					</li>
				);
			})}
		</ol>
	);
}

/** Maps tab: every map in the series as a broadcast lower-third, with its result and demo. */
export function MapsTab({ match, onGoToVeto }: { match: Match; onGoToVeto?: () => void }) {
	const { teamALabel, teamBLabel } = getSideLabels(match);
	if (match.maps.length === 0) {
		return isLolMatch(match) ? (
			<EmptyState
				title='No map veto for League'
				body='League of Legends matches aren’t played on a map pool, so there’s nothing to veto — see the result on the Overview tab once an organizer records it.'
			/>
		) : (
			<EmptyState title='No maps yet' body='Maps are locked in when the veto finishes. Both sides ban and pick from the active-duty pool on the Overview tab.'>
				{onGoToVeto && (
					<Button variant='outline' onClick={onGoToVeto}>
						Go to veto
					</Button>
				)}
			</EmptyState>
		);
	}
	return (
		<ol className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
			{match.maps.map((m, i) => {
				const image = getMapImage(m.mapName);
				const win = mapWinnerSide(match, m);
				const played = m.scoreTeamA !== null || m.scoreTeamB !== null;
				const isFinalMap = m.status === 'COMPLETED';
				return (
					<li key={m.id} className='overflow-hidden rounded-md border border-border bg-neutral-950/90'>
						<div className='relative aspect-[21/9]'>
							{image && (
								<Image src={image} alt='' fill sizes='(min-width: 1280px) 400px, (min-width: 768px) 50vw, 100vw' className={cn('object-cover', isFinalMap ? 'opacity-40 grayscale' : 'opacity-60')} />
							)}
							<div className='absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent' />
							<div className='absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4'>
								<p className='text-xl font-black uppercase tracking-wide text-white'>{getMapDisplayName(m.mapName)}</p>
								<span className='flex shrink-0 items-center gap-2'>
									<span className='font-mono text-xs text-neutral-300'>Map {i + 1}</span>
									<span className='text-neutral-600' aria-hidden>
										·
									</span>
									<MapStatus match={match} map={m} />
								</span>
							</div>
						</div>
						<div className='grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-3'>
							<span className={cn('truncate text-sm font-bold uppercase', win === 'TEAM_B' ? 'text-muted-foreground' : 'text-white')}>{teamALabel}</span>
							<span className='font-mono text-lg tabular-nums'>
								{played ? (
									<>
										<span className={win === 'TEAM_B' ? 'text-muted-foreground' : 'text-white'}>{m.scoreTeamA ?? 0}</span>
										<span className='mx-1 text-neutral-600' aria-hidden>
											:
										</span>
										<span className='sr-only'> to </span>
										<span className={win === 'TEAM_A' ? 'text-muted-foreground' : 'text-white'}>{m.scoreTeamB ?? 0}</span>
									</>
								) : (
									<span className='text-muted-foreground'>
										<span aria-hidden>– : –</span>
										<span className='sr-only'>Not played yet</span>
									</span>
								)}
							</span>
							<span className={cn('truncate text-right text-sm font-bold uppercase', win === 'TEAM_A' ? 'text-muted-foreground' : 'text-white')}>{teamBLabel}</span>
						</div>
						{isFinalMap && (
							<div className='border-t border-border px-4 py-2.5 text-sm'>
								{m.demoUrl ? (
									<a href={m.demoUrl} target='_blank' rel='noopener noreferrer' className='inline-flex items-center gap-1.5 text-white underline-offset-4 hover:underline'>
										<Download className='h-3.5 w-3.5' aria-hidden /> Download demo
									</a>
								) : (
									<span className='text-muted-foreground'>No demo uploaded</span>
								)}
							</div>
						)}
					</li>
				);
			})}
		</ol>
	);
}

function StatTable({ label, stats, result }: { label: string; stats: PlayerStatRow[]; result: 'win' | 'loss' | null }) {
	const sorted = [...stats].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
	const totals = stats.reduce(
		(acc, s) => ({
			k: acc.k + s.kills,
			d: acc.d + s.deaths,
			a: acc.a + s.assists,
		}),
		{ k: 0, d: 0, a: 0 },
	);
	const topKills = sorted[0]?.kills ?? 0;
	const hasAdvanced = stats.some((s) => s.advanced);
	return (
		<section className='overflow-hidden rounded-md border border-border bg-neutral-950/90'>
			<header className='flex items-center justify-between gap-3 border-b border-border px-4 py-3'>
				<h3 className={cn('truncate text-sm font-black uppercase tracking-wide', result === 'loss' ? 'text-neutral-400' : 'text-white')}>{label}</h3>
				{result === 'win' && <span className='rounded-sm bg-white px-1.5 py-0.5 text-xs font-black uppercase tracking-[0.12em] text-black'>Win</span>}
			</header>
			{stats.length === 0 ? (
				<p className='px-4 py-6 text-sm text-muted-foreground'>No stats reported for this side yet.</p>
			) : (
				<div className='overflow-x-auto'>
					<table className={cn('w-full text-sm', hasAdvanced ? 'min-w-[540px]' : 'min-w-[420px]')}>
						<thead>
							<tr className='text-left text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground'>
								<th scope='col' className='sticky left-0 z-10 bg-neutral-950 px-4 py-2 font-bold'>
									Player
								</th>
								{['K', 'D', 'A', '+/−', 'K/D', ...(hasAdvanced ? ['ADR', 'HS%', 'KAST', 'Rating'] : [])].map((h) => (
									<th key={h} scope='col' className={cn('py-2 text-right font-bold last:pr-4', hasAdvanced ? 'w-11 px-1 tracking-normal' : 'w-14 px-2')}>
										{h}
									</th>
								))}
							</tr>
						</thead>
						<tbody className='divide-y divide-border/60'>
							{sorted.map((s) => {
								const diff = s.kills - s.deaths;
								return (
									<tr key={s.userId} className='group/player transition-colors duration-150 hover:bg-white/5 has-[a:focus-visible]:bg-white/5'>
										<td className='sticky left-0 z-10 bg-neutral-950 px-4 py-2.5 group-hover/player:bg-neutral-900 group-has-[a:focus-visible]/player:bg-neutral-900'>
											<Link
												href={`/profile/${s.userId}`}
												className='-mx-1 flex min-w-0 cursor-pointer items-center gap-2.5 rounded-sm px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
											>
												<PlayerAvatar src={s.user.image} name={s.user.name} size={24} />
												<span className='truncate text-white underline-offset-4 group-hover/player:underline group-has-[a:focus-visible]/player:underline'>{s.user.name || 'Unknown player'}</span>
											</Link>
										</td>
										<td className={cn('px-1 py-2.5 text-right font-mono tabular-nums', s.kills === topKills && topKills > 0 ? 'font-bold text-white' : 'text-neutral-200')}>{s.kills}</td>
										<td className='px-1 py-2.5 text-right font-mono tabular-nums text-neutral-200'>{s.deaths}</td>
										<td className='px-1 py-2.5 text-right font-mono tabular-nums text-neutral-200'>{s.assists}</td>
										<td className={cn('px-1 py-2.5 text-right font-mono tabular-nums', diff > 0 ? 'text-neutral-100' : 'text-muted-foreground')}>{diff > 0 ? `+${diff}` : diff}</td>
										<td className='px-1 py-2.5 text-right font-mono tabular-nums text-neutral-200 last:pr-4'>{formatKd(s.kills, s.deaths)}</td>
										{hasAdvanced &&
											[s.advanced?.adr.toFixed(0), s.advanced?.hsPercent.toFixed(0), s.advanced?.kastPercent.toFixed(0), s.advanced?.rating.toFixed(2)].map((value, i) => (
												<td key={i} className='px-1 py-2.5 text-right font-mono tabular-nums text-neutral-200 last:pr-4'>
													{value ?? '–'}
												</td>
											))}
									</tr>
								);
							})}
						</tbody>
						<tfoot>
							<tr className='border-t border-border text-muted-foreground'>
								<td className='sticky left-0 z-10 bg-neutral-950 px-4 py-2 text-xs uppercase tracking-[0.1em]'>Team</td>
								<td className='px-1 py-2 text-right font-mono tabular-nums'>{totals.k}</td>
								<td className='px-1 py-2 text-right font-mono tabular-nums'>{totals.d}</td>
								<td className='px-1 py-2 text-right font-mono tabular-nums'>{totals.a}</td>
								<td className='px-2 py-2' />
								<td className='px-1 py-2 text-right font-mono tabular-nums last:pr-4'>{formatKd(totals.k, totals.d)}</td>
								{hasAdvanced && <td colSpan={4} />}
							</tr>
						</tfoot>
					</table>
				</div>
			)}
		</section>
	);
}

/** Scoreboard tab: per-player stats reported by the server, one table per side. */
export function ScoreboardTab({ match }: { match: Match }) {
	const { teamALabel, teamBLabel } = getSideLabels(match);
	const stats = getStatsBySide(match);
	const winningSide = getWinningSide(match);
	if (match.playerStats.length === 0) {
		return (
			<EmptyState
				title={match.status === 'COMPLETED' ? 'No stats were reported' : 'No stats yet'}
				body={match.status === 'COMPLETED' ? 'The game server didn’t send player stats for this match.' : 'Kills, deaths and assists appear here as the game server reports each round.'}
			/>
		);
	}
	return (
		<div className='grid gap-4 lg:grid-cols-2'>
			<StatTable label={teamALabel} stats={stats.TEAM_A} result={winningSide ? (winningSide === 'TEAM_A' ? 'win' : 'loss') : null} />
			<StatTable label={teamBLabel} stats={stats.TEAM_B} result={winningSide ? (winningSide === 'TEAM_B' ? 'win' : 'loss') : null} />
		</div>
	);
}

export function EmptyState({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
	return (
		<div className='flex flex-col items-center rounded-md border border-dashed border-border px-6 py-14 text-center'>
			<p className='text-base font-bold text-white'>{title}</p>
			<p className='mt-1.5 max-w-sm text-sm text-muted-foreground'>{body}</p>
			{children && <div className='mt-5'>{children}</div>}
		</div>
	);
}
