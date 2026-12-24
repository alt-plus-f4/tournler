import 'server-only';
import { issueSignedToken, list, presignUrl } from '@vercel/blob';
import { db } from '@/lib/db';
import { gameServerCallbackUrl } from './callback-url';

/**
 * Getting MatchZy's demos into Vercel Blob. A demo is hundreds of MB and a Vercel function accepts
 * 4.5 MB, so the game server uploads straight to Blob: `matchzy_demo_upload_s3` makes MatchZy PUT
 * the raw file to a presigned URL (Util/Utility.cs, UploadFileAsync, in mrc4tt/MatchZy).
 *
 * One URL serves the whole series: Blob gives every upload its own random suffix. The
 * `demo_upload_ended` event that follows each upload says which map it was (claimUploadedDemo).
 */

/** Longer than any series, counted from when the server loads the match. */
const URL_LIFETIME_MS = 24 * 60 * 60 * 1000;
/** Source engine limit on one console command, which is how MatchZy applies the URL. */
const MAX_COMMAND_LENGTH = 511;

const demoPrefix = (matchId: number) => `demos/${matchId}`;
export const demoPathname = (matchId: number) => `${demoPrefix(matchId)}.dem`;

/** The match-config cvars that make MatchZy upload its demos. */
export async function demoUploadCvars(matchId: number): Promise<Record<string, string>> {
	const token = process.env.BLOB_READ_WRITE_TOKEN;
	if (token) {
		try {
			const pathname = demoPathname(matchId);
			const validUntil = Date.now() + URL_LIFETIME_MS;
			const signed = await issueSignedToken({ token, pathname, operations: ['put'], validUntil, abortSignal: AbortSignal.timeout(8000) });
			const { presignedUrl } = await presignUrl(signed, { operation: 'put', access: 'public', pathname, validUntil, addRandomSuffix: true });
			const length = `matchzy_demo_upload_url "${presignedUrl}"`.length;
			if (length <= MAX_COMMAND_LENGTH) return { matchzy_demo_upload_s3: 'true', matchzy_demo_upload_url: presignedUrl };
			console.error(`Presigned demo URL for match ${matchId} makes a ${length} character command, over the engine's ${MAX_COMMAND_LENGTH}`);
		} catch (error) {
			console.error(`Could not presign a demo upload for match ${matchId}:`, error);
		}
	}

	// Through the app instead: fine when self-hosted, but Vercel rejects real demos for their size.
	const appBaseUrl = gameServerCallbackUrl();
	const gameServerToken = process.env.GAME_SERVER_TOKEN;
	if (!appBaseUrl || !gameServerToken) return {};
	return {
		matchzy_demo_upload_s3: 'false',
		matchzy_demo_upload_url: `${appBaseUrl}/api/matches/${matchId}/demo`,
		matchzy_demo_upload_header_key: 'x-game-server-token',
		matchzy_demo_upload_header_value: gameServerToken,
	};
}

/** Links a demo to its map, or to the match itself when it has no such map row (legacy matches). */
export async function attachDemo(matchId: number, mapOrder: number | undefined, demoUrl: string): Promise<void> {
	const { count } = mapOrder === undefined ? { count: 0 } : await db.matchMap.updateMany({ where: { matchId, order: mapOrder }, data: { demoUrl } });
	if (count === 0) await db.matches.update({ where: { id: matchId }, data: { demoUrl } });
}

/**
 * Finds the file a successful `demo_upload_ended` is about and links it: the match's newest upload
 * that no map has yet. False when it can't be found yet.
 */
export async function claimUploadedDemo(matchId: number, mapOrder: number | undefined): Promise<boolean> {
	const [{ blobs }, match] = await Promise.all([
		list({ prefix: `${demoPrefix(matchId)}-`, token: process.env.BLOB_READ_WRITE_TOKEN }),
		db.matches.findUniqueOrThrow({ where: { id: matchId }, select: { demoUrl: true, maps: { select: { order: true, demoUrl: true } } } }),
	]);
	const linked = new Set([match.demoUrl, ...match.maps.map((m) => m.demoUrl)]);
	// Files older than the last linked one are leftovers. uploadedAt has whole seconds, hence >=.
	const lastLinked = Math.max(0, ...blobs.filter((b) => linked.has(b.url)).map((b) => b.uploadedAt.getTime()));
	const newest = blobs.filter((b) => !linked.has(b.url) && b.uploadedAt.getTime() >= lastLinked).sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime())[0];
	if (newest) {
		await attachDemo(matchId, mapOrder, newest.url);
		return true;
	}
	// Nothing new: fine when this event was delivered twice, otherwise the file isn't listed yet.
	return (match.maps.find((m) => m.order === mapOrder) ?? match).demoUrl !== null;
}
