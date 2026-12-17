import 'server-only';
import { db } from '@/lib/db';
import { SITE_SETTINGS_ID } from '@/lib/site-settings';

/**
 * Launch controls, set by staff in Admin → Settings → Launch (stored on SiteSettings):
 *
 * - siteOpen: false shows the coming-soon screen on every public page (src/proxy.ts rewrites them
 *   to /coming-soon). /admin, /sign-in, /terms, /privacy and the API keep working.
 * - loginsEnabled / userRegistrationEnabled: checked in the NextAuth signIn callback (src/lib/auth.ts).
 * - teamRegistrationEnabled: checked by POST /api/teams and POST /api/tournaments/[slug]/teams.
 *
 * Staff (any admin role) are never locked out: they can sign in, browse the closed site and create
 * teams, so they can prepare everything before opening.
 *
 * Pages read these through getSiteSettings() (data cache, flushed by any SiteSettings write).
 * Enforcement points use readLaunchSettings() below, which always asks the database.
 */
export interface LaunchSettings {
	siteOpen: boolean;
	loginsEnabled: boolean;
	userRegistrationEnabled: boolean;
	teamRegistrationEnabled: boolean;
	/** Most teams allowed site-wide; null = no limit. */
	teamLimit: number | null;
}

const OPEN: LaunchSettings = { siteOpen: true, loginsEnabled: true, userRegistrationEnabled: true, teamRegistrationEnabled: true, teamLimit: null };

/** Fresh read for enforcement. A missing row means the defaults: everything open. */
export async function readLaunchSettings(): Promise<LaunchSettings> {
	const row = await db.siteSettings.findUnique({
		where: { id: SITE_SETTINGS_ID },
		select: { siteOpen: true, loginsEnabled: true, userRegistrationEnabled: true, teamRegistrationEnabled: true, teamLimit: true },
	});
	return row ?? OPEN;
}

/**
 * siteOpen for src/proxy.ts, which runs before every page request. Memoized per server instance
 * for a few seconds so browsing doesn't cost a query per click; after staff flip the switch, other
 * instances catch up within SITE_OPEN_TTL_MS. A database error counts as open, so an outage
 * never hides the whole site behind the coming-soon screen.
 */
const SITE_OPEN_TTL_MS = 10_000;
let siteOpenMemo: { value: boolean; at: number } | null = null;

export async function isSiteOpen(): Promise<boolean> {
	if (siteOpenMemo && Date.now() - siteOpenMemo.at < SITE_OPEN_TTL_MS) return siteOpenMemo.value;
	try {
		const row = await db.siteSettings.findUnique({ where: { id: SITE_SETTINGS_ID }, select: { siteOpen: true } });
		siteOpenMemo = { value: row?.siteOpen ?? true, at: Date.now() };
	} catch (error) {
		console.error('[launch] could not read siteOpen, treating the site as open:', error);
		siteOpenMemo = { value: true, at: Date.now() };
	}
	return siteOpenMemo.value;
}
