import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { advancedStats } from '@/lib/tournaments/map-stats';
import { isAdminRole, userHasPermission } from '@/lib/helpers/permissions';
import { sharedRead, SHARED_TTL } from '@/lib/cache/shared-read';
import { getViewerToken, wantsFresh } from '@/lib/viewer';
import { MatchLifecycleError, MatchResultConflictError, recordMatchResult, startMatch, pauseMatch, resumeMatch, restartMatch, forceStartMatch } from '@/lib/tournaments/bracket-advancement';
import { dequeueMatch, getQueuePosition, prioritizeQueuedMatch } from '@/lib/tournaments/match-queue';
import { flairMapper, playerFlairSelect } from '@/lib/helpers/player-flair';
import { HostedServerUnsupportedError } from '@/lib/tournaments/game-rules';
import { NextResponse } from 'next/server';

function isHttpsUrl(value: string) {
	try {
		return new URL(value).protocol === 'https:';
	} catch {
		return false;
	}
}

// START loads the match onto its server and waits for the map change (capped at 40s in
// provisioning.ts). 60s is the most Vercel's Hobby plan allows.
export const maxDuration = 60;

/**
 * Everything on the match page that is the same for every viewer. Shared between them (see
 * sharedRead), so `gameServer.password` in here must be stripped before it goes out.
 */
async function loadMatchView(id: number) {
	const match = await db.matches.findUnique({
		where: { id },
		include: {
			tournament: {
				select: {
					id: true,
					name: true,
					startDate: true,
					endDate: true,
					status: true,
					organizerId: true,
					bestOf: true,
					game: true,
				},
			},
			teamA: {
				select: {
					id: true,
					name: true,
					logo: true,
					background: true,
					capitanId: true,
					members: {
						select: {
							id: true,
							name: true,
							image: true,
							createdAt: true,
							...playerFlairSelect,
						},
					},
				},
			},
			teamB: {
				select: {
					id: true,
					name: true,
					logo: true,
					background: true,
					capitanId: true,
					members: {
						select: {
							id: true,
							name: true,
							image: true,
							createdAt: true,
							...playerFlairSelect,
						},
					},
				},
			},
			winner: true,
			gameServer: true,
			participants: {
				include: { user: { select: { id: true, name: true, image: true, ...playerFlairSelect } } },
				orderBy: { joinedAt: 'asc' },
			},
			mapActions: { orderBy: { order: 'asc' } },
			maps: { orderBy: { order: 'asc' } },
			playerStats: {
				include: { user: { select: { id: true, name: true, image: true } } },
				orderBy: { kills: 'desc' },
			},
			mapStats: { select: { userId: true, kills: true, headshotKills: true, damage: true, roundsPlayed: true, kastRounds: true, rating: true } },
		},
	});
	if (!match) return null;

	// Verified badge + real FACEIT CS2 level for every rostered player (teams or pickup sides),
	// one FACEIT lookup per unique linked Steam account (src/lib/helpers/player-flair.ts). The
	// raw Steam ID and badge rows are stripped; only `verified` and `faceitLevel` are returned.
	const rosteredMembers = [...(match.teamA?.members ?? []), ...(match.teamB?.members ?? []), ...match.participants.map((p) => p.user)];
	const [withFaceitLevel, queuePosition] = await Promise.all([flairMapper(rosteredMembers), getQueuePosition(match.id)]);
	const { mapStats, ...matchFields } = match;
	return {
		...matchFields,
		playerStats: match.playerStats.map((s) => ({ ...s, advanced: advancedStats(mapStats.filter((m) => m.userId === s.userId)) })),
		// Effective series length: the per-match override, else the tournament default.
		bestOf: match.bestOf ?? match.tournament.bestOf,
		teamA: match.teamA ? { ...match.teamA, members: match.teamA.members.map(withFaceitLevel) } : null,
		teamB: match.teamB ? { ...match.teamB, members: match.teamB.members.map(withFaceitLevel) } : null,
		participants: match.participants.map((p) => ({ ...p, user: withFaceitLevel(p.user) })),
		queuePosition,
	};
}
type MatchView = NonNullable<Awaited<ReturnType<typeof loadMatchView>>>;

/**
 * The connect password is the one thing standing between "anyone who loads this public page" and
 * "anyone who can actually play" — MatchZy's own roster whitelist aside, there's no reason to hand
 * it to a visitor who isn't an organizer/admin or one of the two rostered sides.
 *
 * The cookie rules out spectators without a query (nearly every viewer of a live match). Whoever is
 * left is confirmed against the real session, so bans and removed roles still count immediately.
 */
async function canSeePassword(match: MatchView): Promise<boolean> {
	const isRostered = (userId: string) =>
		match.isPickup ? match.participants.some((p) => p.user.id === userId) : [...(match.teamA?.members ?? []), ...(match.teamB?.members ?? [])].some((m) => m.id === userId);

	const viewer = await getViewerToken();
	if (!viewer) return false;
	if (!isRostered(viewer.id) && match.tournament.organizerId !== viewer.id && !isAdminRole(viewer.role)) return false;

	const userId = (await getAuthSession())?.user?.id;
	if (!userId) return false;
	return isRostered(userId) || match.tournament.organizerId === userId || (await userHasPermission(userId, 'matches:manage'));
}

/**
 * GET /api/matches/[matchId]
 * Fetch match details including teams, scores, and game server info. Shared between viewers for a
 * couple of seconds; `?fresh=1` (signed in) skips that right after a change of your own.
 */
export async function GET(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
	try {
		const id = Number.parseInt((await params).matchId, 10);
		if (Number.isNaN(id)) return NextResponse.json({ error: 'Invalid match ID' }, { status: 400 });

		const match = await sharedRead(`match:${id}`, SHARED_TTL.match, () => loadMatchView(id), { fresh: await wantsFresh(request) });
		if (!match) {
			return NextResponse.json({ error: 'Match not found' }, { status: 404 });
		}

		// Strip the password, not the rest of gameServer: connectIp/port alone are useless without it,
		// and organizers/spectators still legitimately want to see server status.
		const hidePassword = match.gameServer !== null && !(await canSeePassword(match));
		return NextResponse.json({ match: hidePassword ? { ...match, gameServer: { ...match.gameServer, password: null } } : match });
	} catch (error) {
		console.error('Error fetching match:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}

/**
 * PATCH /api/matches/[matchId]
 * Update match details (scores, winner, etc.)
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) {
			return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
		}

		const { matchId } = await params;
		const parsedMatchId = Number.parseInt(matchId, 10);
		if (Number.isNaN(parsedMatchId)) {
			return NextResponse.json({ error: 'Invalid match ID' }, { status: 400 });
		}

		const data = await request.json().catch(() => null);
		if (!data || typeof data !== 'object' || Array.isArray(data)) {
			return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
		}

		// Validate everything up front: the lifecycle action below has side effects (it can start a
		// server), so a bad field must never be reported after the action already ran.
		const isCount = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isInteger(v) && v >= 0);
		if (!isCount(data.scoreTeamA) || !isCount(data.scoreTeamB)) {
			return NextResponse.json({ error: 'Scores must be non-negative integers' }, { status: 400 });
		}
		if (data.winnerId !== undefined && !(typeof data.winnerId === 'number' && Number.isInteger(data.winnerId) && data.winnerId > 0)) {
			return NextResponse.json({ error: 'winnerId must be a positive integer' }, { status: 400 });
		}
		if (data.winnerSide !== undefined && data.winnerSide !== 'TEAM_A' && data.winnerSide !== 'TEAM_B') {
			return NextResponse.json({ error: 'winnerSide must be TEAM_A or TEAM_B' }, { status: 400 });
		}
		if (data.matchDate !== undefined && (typeof data.matchDate !== 'string' || Number.isNaN(new Date(data.matchDate).getTime()))) {
			return NextResponse.json({ error: 'matchDate must be a valid date' }, { status: 400 });
		}
		if (data.streamUrl !== undefined && data.streamUrl !== null) {
			const clearing = typeof data.streamUrl === 'string' && data.streamUrl.trim() === '';
			if (!clearing && !(typeof data.streamUrl === 'string' && data.streamUrl.length <= 2048 && isHttpsUrl(data.streamUrl.trim()))) {
				return NextResponse.json({ error: 'streamUrl must be an https URL' }, { status: 400 });
			}
		}

		const match = await db.matches.findUnique({
			where: { id: parsedMatchId },
			include: { tournament: true },
		});

		if (!match) {
			return NextResponse.json({ error: 'Match not found' }, { status: 404 });
		}

		const canManageMatches = await userHasPermission(session.user.id, 'matches:manage');
		if (match.tournament.organizerId !== session.user.id && !canManageMatches) {
			return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
		}

		let configPushError: string | null = null;
		let queued = false;
		if (data.action !== undefined) {
			switch (data.action) {
				case 'START': {
					const result = await startMatch(parsedMatchId);
					configPushError = result.configPushError;
					queued = result.queued === true;
					break;
				}
				case 'DEQUEUE': {
					if (!(await dequeueMatch(parsedMatchId))) return NextResponse.json({ error: 'Match is not in the queue' }, { status: 409 });
					break;
				}
				case 'PRIORITIZE': {
					if (!(await prioritizeQueuedMatch(parsedMatchId))) return NextResponse.json({ error: 'Match is not in the queue' }, { status: 409 });
					break;
				}
				case 'PAUSE': {
					const result = await pauseMatch(parsedMatchId);
					configPushError = result.configPushError;
					break;
				}
				case 'RESUME': {
					const result = await resumeMatch(parsedMatchId);
					configPushError = result.configPushError;
					break;
				}
				case 'RESTART': {
					const result = await restartMatch(parsedMatchId);
					configPushError = result.configPushError;
					break;
				}
				case 'FORCE_START': {
					const result = await forceStartMatch(parsedMatchId);
					configPushError = result.configPushError;
					break;
				}
				default:
					return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
			}
		}

		if (data.matchDate !== undefined) {
			await db.matches.update({ where: { id: parsedMatchId }, data: { matchDate: new Date(data.matchDate) } });
		}

		if (data.streamUrl !== undefined) {
			if (data.streamUrl === null || (typeof data.streamUrl === 'string' && data.streamUrl.trim() === '')) {
				await db.matches.update({ where: { id: parsedMatchId }, data: { streamUrl: null } });
			} else if (typeof data.streamUrl === 'string' && data.streamUrl.length <= 2048 && isHttpsUrl(data.streamUrl.trim())) {
				await db.matches.update({ where: { id: parsedMatchId }, data: { streamUrl: data.streamUrl.trim() } });
			} else {
				return NextResponse.json({ error: 'streamUrl must be an https URL' }, { status: 400 });
			}
		}

		if (data.winnerSide !== undefined && data.winnerSide !== 'TEAM_A' && data.winnerSide !== 'TEAM_B') {
			return NextResponse.json({ error: 'winnerSide must be TEAM_A or TEAM_B' }, { status: 400 });
		}

		if (data.scoreTeamA !== undefined || data.scoreTeamB !== undefined || data.winnerId !== undefined || data.winnerSide !== undefined) {
			await recordMatchResult(parsedMatchId, {
				scoreTeamA: data.scoreTeamA,
				scoreTeamB: data.scoreTeamB,
				winnerId: data.winnerId,
				winnerSide: data.winnerSide,
			});
		}

		const updatedMatch = await db.matches.findUniqueOrThrow({
			where: { id: parsedMatchId },
			include: {
				teamA: true,
				teamB: true,
				winner: true,
			},
		});

		return NextResponse.json({
			success: true,
			match: updatedMatch,
			// Set only when a START action's RCON push to the game server failed — the match is still
			// LIVE in the DB, but the veto result/teams/password may not actually be loaded on the real
			// server. The UI should surface this and offer the manual sync endpoint as a retry.
			configPushError,
			// True when every server was busy: the match was queued and starts by itself when one frees up.
			queued,
		});
	} catch (error) {
		if (error instanceof MatchResultConflictError) {
			return NextResponse.json({ error: error.message }, { status: 409 });
		}
		if (error instanceof MatchLifecycleError || error instanceof HostedServerUnsupportedError) {
			return NextResponse.json({ error: error.message }, { status: 409 });
		}
		console.error('Error updating match:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}

/**
 * DELETE /api/matches/[matchId]
 * Permanently removes a match — GameServer/MatchMap/MatchMapAction/PlayerMatchStat/
 * MatchParticipant rows cascade with it (all declare `onDelete: Cascade` toward Matches).
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ matchId: string }> }) {
	try {
		const session = await getAuthSession();
		if (!session) {
			return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
		}

		const { matchId } = await params;
		const parsedMatchId = Number.parseInt(matchId, 10);
		if (Number.isNaN(parsedMatchId)) {
			return NextResponse.json({ error: 'Invalid match ID' }, { status: 400 });
		}

		const match = await db.matches.findUnique({
			where: { id: parsedMatchId },
			include: { tournament: true },
		});

		if (!match) {
			return NextResponse.json({ error: 'Match not found' }, { status: 404 });
		}

		const canManageMatches = await userHasPermission(session.user.id, 'matches:manage');
		if (match.tournament.organizerId !== session.user.id && !canManageMatches) {
			return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
		}

		if (match.status === 'LIVE' || match.status === 'PAUSED') {
			return NextResponse.json({ error: 'Cannot delete a match that is currently live or paused — end or restart it first.' }, { status: 409 });
		}

		// Refuse to delete a match another match's bracket advancement still points at — that would
		// leave the earlier match's nextMatchId/nextLoserMatchId dangling. nextMatchId/nextLoserMatchId
		// are plain columns (see the schema comment on Matches), so this isn't caught by the cascade.
		const feedsInto = await db.matches.findFirst({
			where: { OR: [{ nextMatchId: parsedMatchId }, { nextLoserMatchId: parsedMatchId }] },
			select: { id: true },
		});
		if (feedsInto) {
			return NextResponse.json({ error: `Match ${feedsInto.id} advances into this match — remove it from the bracket first, or delete the whole tournament instead.` }, { status: 409 });
		}

		await db.matches.delete({ where: { id: parsedMatchId } });

		return NextResponse.json({ success: true });
	} catch (error) {
		console.error('Error deleting match:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}
