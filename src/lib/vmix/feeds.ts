import 'server-only';
import { computeTournamentPlayerStats } from '@/lib/tournaments/player-stats';
import { advancedStats, type AdvancedStats } from '@/lib/tournaments/map-stats';
import { cachedQuery, REVALIDATE } from '@/lib/cache/cached-query';
import { siteUrl } from '@/lib/site-url';
import { getVmixMapStats, getVmixMatches, getVmixTeams, isWalkover, lastRounds, stageName, versionOf, type VmixMatch, type VmixTournament } from './data';
import type { VmixRow } from './format';

/** Numbered columns are fixed so a title's bindings never point at a column that isn't there. */
const ROSTER_COLUMNS = 7;
const MAP_COLUMNS = 5;

const text = (value: string | number | null | undefined) => (value === null || value === undefined ? '' : String(value));

/** Uploads are WebP or SVG; /api/vmix/images serves them as PNG. Empty when there is no picture. */
function imageUrl(kind: 'team' | 'player' | 'tournament', id: number | string, source: string | null | undefined): string {
	return source ? `${siteUrl()}/api/vmix/images/${kind}/${id}?v=${versionOf(source)}` : '';
}

const STATUS_TEXT: Record<VmixMatch['status'], string> = { SCHEDULED: 'Upcoming', LIVE: 'Live', PAUSED: 'Paused', COMPLETED: 'Final' };

const getPlayerStats = cachedQuery(computeTournamentPlayerStats, ['vmix-player-stats'], { tags: ['matches', 'users', 'teams'], revalidate: REVALIDATE.live });

async function infoFeed(t: VmixTournament): Promise<VmixRow[]> {
	const matches = await getVmixMatches(t.id);
	const elimination = t.format === 'SINGLE_ELIMINATION' || t.format === 'DOUBLE_ELIMINATION';
	// Without the per-map scores: they change every round but aren't in the picture.
	const version = versionOf([t.name, matches.map((m) => ({ ...m, maps: undefined }))]);
	const image = (section: 'upper' | 'lower') => `${siteUrl()}/api/vmix/${t.id}/bracket-image?section=${section}&v=${version}`;
	return [
		{
			TournamentId: text(t.id),
			Name: t.name,
			Logo: imageUrl('tournament', t.id, t.logoUrl),
			Game: t.game,
			Status: t.status,
			Format: t.format,
			BestOf: text(t.bestOf),
			Location: t.location,
			PrizePool: text(t.prizePool),
			TeamCount: text(t._count.teams),
			TeamCapacity: text(t.teamCapacity),
			BracketImage: elimination && matches.length > 0 ? image('upper') : '',
			LowerBracketImage: t.format === 'DOUBLE_ELIMINATION' && matches.length > 0 ? image('lower') : '',
		},
	];
}

const advancedColumns = (s: AdvancedStats | null | undefined): VmixRow => ({
	ADR: s ? s.adr.toFixed(1) : '',
	HSPercent: s ? s.hsPercent.toFixed(0) : '',
	KAST: s ? s.kastPercent.toFixed(0) : '',
	Rating: s ? s.rating.toFixed(2) : '',
});

/** Captain first, then by name. */
function roster<M extends { id: string }>(team: { capitanId: string | null; members: M[] }): M[] {
	return [...team.members].sort((a, b) => Number(b.id === team.capitanId) - Number(a.id === team.capitanId));
}

async function teamsFeed(t: VmixTournament): Promise<VmixRow[]> {
	const teams = await getVmixTeams(t.id);
	return teams.map((team) => {
		const players = roster(team);
		const row: VmixRow = {
			TeamId: text(team.id),
			Name: team.name,
			Logo: imageUrl('team', team.id, team.logo),
			Captain: text(players.find((p) => p.id === team.capitanId)?.name),
			PlayerCount: text(players.length),
		};
		for (let i = 0; i < ROSTER_COLUMNS; i++) row[`Player${i + 1}`] = text(players[i]?.name);
		return row;
	});
}

async function playersFeed(t: VmixTournament, params: URLSearchParams): Promise<VmixRow[]> {
	const [teams, stats] = await Promise.all([getVmixTeams(t.id), getPlayerStats(t.id)]);
	const statsById = new Map(stats.map((s) => [s.userId, s]));
	const teamId = params.get('team');
	return teams
		.filter((team) => !teamId || String(team.id) === teamId)
		.flatMap((team) =>
			roster(team).map((p) => {
				const s = statsById.get(p.id);
				return {
					PlayerId: p.id,
					Name: text(p.name),
					Photo: imageUrl('player', p.id, p.image),
					IsCaptain: p.id === team.capitanId ? '1' : '0',
					TeamId: text(team.id),
					Team: team.name,
					TeamLogo: imageUrl('team', team.id, team.logo),
					Matches: text(s?.matchesPlayed),
					Kills: text(s?.kills),
					Deaths: text(s?.deaths),
					Assists: text(s?.assists),
					KD: s ? s.kd.toFixed(2) : '',
					...advancedColumns(s?.advanced),
				};
			}),
		);
}

function matchRow(m: VmixMatch, t: VmixTournament, stage: string): VmixRow {
	const winner = m.winnerId === null ? null : m.winnerId === m.teamA?.id ? m.teamA : m.winnerId === m.teamB?.id ? m.teamB : null;
	const empty = isWalkover(m) ? 'Bye' : 'TBD';
	return {
		MatchId: text(m.id),
		Stage: stage,
		Status: m.status,
		StatusText: STATUS_TEXT[m.status],
		IsLive: m.status === 'LIVE' || m.status === 'PAUSED' ? '1' : '0',
		StartsAt: m.matchDate.toISOString(),
		BestOf: text(m.bestOf ?? t.bestOf),
		TeamA: m.teamA?.name ?? empty,
		TeamALogo: imageUrl('team', m.teamA?.id ?? 0, m.teamA?.logo),
		TeamAScore: text(m.scoreTeamA),
		TeamB: m.teamB?.name ?? empty,
		TeamBLogo: imageUrl('team', m.teamB?.id ?? 0, m.teamB?.logo),
		TeamBScore: text(m.scoreTeamB),
		Winner: text(winner?.name),
	};
}

async function bracketFeed(t: VmixTournament): Promise<VmixRow[]> {
	const matches = await getVmixMatches(t.id);
	const last = lastRounds(matches);
	return matches.map((m) => ({
		...matchRow(m, t, stageName(m, t.format, last)),
		Bracket: m.bracketSlot,
		Round: text(m.round),
		Position: text(m.position + 1),
		NextMatchId: text(m.nextMatchId),
	}));
}

/** The map on screen: the one being played, else the next one up, else the last one played. */
function currentMap(m: VmixMatch) {
	return (
		m.maps.find((x) => x.status === 'LIVE' || x.status === 'PAUSED') ?? (m.status === 'COMPLETED' ? m.maps.findLast((x) => x.status === 'COMPLETED') : m.maps.find((x) => x.status === 'SCHEDULED'))
	);
}

/** One field summed over a player's maps, straight from what MatchZy sent. */
function sumStat(rows: { stats: unknown }[], ...fields: string[]): string {
	return text(rows.reduce((total, row) => total + fields.reduce((n, f) => n + (Number((row.stats as Record<string, unknown>)[f]) || 0), 0), 0));
}

/** Scoreboard of one match: `?match=ID`, else the one being played, else the last one finished. `?map=N` for one map. */
async function statsFeed(t: VmixTournament, params: URLSearchParams): Promise<VmixRow[]> {
	const matches = await getVmixMatches(t.id);
	const matchId = params.get('match');
	const newest = (list: VmixMatch[]) => [...list].sort((a, b) => b.matchDate.getTime() - a.matchDate.getTime() || b.id - a.id)[0];
	const match = matchId
		? matches.find((m) => String(m.id) === matchId)
		: (matches.find((m) => m.status === 'LIVE' || m.status === 'PAUSED') ?? newest(matches.filter((m) => m.status === 'COMPLETED' && !isWalkover(m))));
	if (!match) return [];

	const map = params.get('map');
	const rows = (await getVmixMapStats(match.id)).filter((r) => !map || String(r.mapOrder + 1) === map);
	const players = [...Map.groupBy(rows, (r) => r.steamId).values()].map((maps) => {
		const sum = (field: 'kills' | 'deaths' | 'assists') => maps.reduce((n, m) => n + m[field], 0);
		return { maps, player: maps[maps.length - 1], kills: sum('kills'), deaths: sum('deaths'), assists: sum('assists') };
	});
	players.sort((a, b) => a.player.side.localeCompare(b.player.side) || b.kills - a.kills || a.deaths - b.deaths || a.player.steamId.localeCompare(b.player.steamId));

	return players.map(({ maps, player, kills, deaths, assists }) => {
		const team = player.side === 'TEAM_A' ? match.teamA : match.teamB;
		return {
			MatchId: text(match.id),
			Side: player.side === 'TEAM_A' ? 'A' : 'B',
			Team: text(team?.name),
			TeamLogo: imageUrl('team', team?.id ?? 0, team?.logo),
			PlayerId: text(player.userId),
			Name: player.user?.name ?? player.name,
			Photo: imageUrl('player', player.userId ?? '', player.user?.image),
			Kills: text(kills),
			Deaths: text(deaths),
			Assists: text(assists),
			PlusMinus: kills > deaths ? `+${kills - deaths}` : text(kills - deaths),
			KD: (deaths > 0 ? kills / deaths : kills).toFixed(2),
			...advancedColumns(advancedStats(maps)),
			MVPs: sumStat(maps, 'mvp'),
			FirstKills: sumStat(maps, 'first_kills_t', 'first_kills_ct'),
			ClutchesWon: sumStat(maps, '1v1', '1v2', '1v3', '1v4', '1v5'),
			UtilityDamage: sumStat(maps, 'utility_damage'),
			EnemiesFlashed: sumStat(maps, 'enemies_flashed'),
		};
	});
}

const STATUS_ORDER: Record<VmixMatch['status'], number> = { LIVE: 0, PAUSED: 0, SCHEDULED: 1, COMPLETED: 2 };

async function gamesFeed(t: VmixTournament, params: URLSearchParams): Promise<VmixRow[]> {
	const matches = await getVmixMatches(t.id);
	const last = lastRounds(matches);
	const matchId = params.get('match');
	const status = params.get('status')?.toUpperCase();
	return matches
		.filter((m) => !isWalkover(m))
		.filter((m) => !matchId || String(m.id) === matchId)
		.filter((m) => !status || m.status === status || (status === 'LIVE' && m.status === 'PAUSED'))
		.sort((a, b) => {
			const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
			if (byStatus !== 0) return byStatus;
			const byDate = a.matchDate.getTime() - b.matchDate.getTime();
			return (a.status === 'COMPLETED' ? -byDate : byDate) || a.id - b.id;
		})
		.map((m) => {
			const map = currentMap(m);
			const playing = map?.status === 'LIVE' || map?.status === 'PAUSED';
			const row: VmixRow = {
				...matchRow(m, t, stageName(m, t.format, last)),
				MapNumber: map ? text(map.order + 1) : '',
				MapName: text(map?.mapName),
				MapScoreA: map ? text(map.scoreTeamA ?? 0) : '',
				MapScoreB: map ? text(map.scoreTeamB ?? 0) : '',
				RoundNumber: map && playing ? text((map.scoreTeamA ?? 0) + (map.scoreTeamB ?? 0) + 1) : '',
			};
			for (let i = 0; i < MAP_COLUMNS; i++) {
				const x = m.maps[i];
				row[`Map${i + 1}Name`] = text(x?.mapName);
				row[`Map${i + 1}Status`] = x ? STATUS_TEXT[x.status] : '';
				row[`Map${i + 1}ScoreA`] = text(x?.scoreTeamA);
				row[`Map${i + 1}ScoreB`] = text(x?.scoreTeamB);
				row[`Map${i + 1}Winner`] = !x || x.winnerId === null ? '' : text(x.winnerId === m.teamA?.id ? m.teamA?.name : m.teamB?.name);
			}
			return row;
		});
}

export const VMIX_FEEDS: Record<string, (tournament: VmixTournament, params: URLSearchParams) => Promise<VmixRow[]>> = {
	info: infoFeed,
	teams: teamsFeed,
	players: playersFeed,
	bracket: bracketFeed,
	games: gamesFeed,
	stats: statsFeed,
};
