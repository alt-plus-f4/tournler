import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';
import { SITE_SETTINGS_ID } from '@/lib/site-settings';
import { parseThemeId, themeEnumFromId, themeIdFromEnum } from '@/lib/theme';
import type { Prisma, SiteSettings } from '@prisma/client';

async function authorize() {
	const session = await getAuthSession();
	if (!session) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
	if (!(await userHasPermission(session.user.id, 'content:manage'))) {
		return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
	}
	return { session };
}

const view = (row: SiteSettings) => ({
	defaultTheme: themeIdFromEnum(row.defaultTheme),
	playerBadgeChoice: row.playerBadgeChoice,
	siteOpen: row.siteOpen,
	launchAt: row.launchAt,
	loginsEnabled: row.loginsEnabled,
	userRegistrationEnabled: row.userRegistrationEnabled,
	teamRegistrationEnabled: row.teamRegistrationEnabled,
	teamLimit: row.teamLimit,
	updatedAt: row.updatedAt,
});

const LAUNCH_SWITCHES = ['siteOpen', 'loginsEnabled', 'userRegistrationEnabled', 'teamRegistrationEnabled'] as const;

/**
 * GET /api/admin/site-settings — the site settings singleton (created with defaults on first access).
 * PATCH /api/admin/site-settings — `{ defaultTheme?: 'mono' | 'mocha' | 'gruvbox' | 'nord' | 'rosepine',
 * playerBadgeChoice?: boolean, siteOpen?: boolean, launchAt?: ISO string | null, loginsEnabled?: boolean,
 * userRegistrationEnabled?: boolean, teamRegistrationEnabled?: boolean, teamLimit?: number (1–10000) | null }`. Gated on `content:manage`;
 * the launch fields are described in src/lib/launch.ts.
 * Writes flush the `site` cache tag (root layout theme) through the Prisma extension.
 */
export async function GET() {
	const auth = await authorize();
	if (auth.error) return auth.error;
	try {
		const row = await db.siteSettings.upsert({ where: { id: SITE_SETTINGS_ID }, update: {}, create: { id: SITE_SETTINGS_ID } });
		return NextResponse.json({ settings: view(row) });
	} catch (error) {
		console.error('Error fetching site settings:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}

export async function PATCH(request: Request) {
	const auth = await authorize();
	if (auth.error) return auth.error;

	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });

	const data: Prisma.SiteSettingsUpdateInput = {};
	if (body.defaultTheme !== undefined) {
		const theme = parseThemeId(body.defaultTheme);
		if (!theme) return NextResponse.json({ error: 'defaultTheme must be one of mono, mocha, gruvbox, nord, rosepine' }, { status: 400 });
		data.defaultTheme = themeEnumFromId(theme);
	}
	if (body.playerBadgeChoice !== undefined) {
		if (typeof body.playerBadgeChoice !== 'boolean') return NextResponse.json({ error: 'playerBadgeChoice must be a boolean' }, { status: 400 });
		data.playerBadgeChoice = body.playerBadgeChoice;
	}
	for (const key of LAUNCH_SWITCHES) {
		if (body[key] === undefined) continue;
		if (typeof body[key] !== 'boolean') return NextResponse.json({ error: `${key} must be a boolean` }, { status: 400 });
		data[key] = body[key];
	}
	if (body.launchAt !== undefined) {
		if (body.launchAt === null) data.launchAt = null;
		else {
			const at = typeof body.launchAt === 'string' ? new Date(body.launchAt) : null;
			if (!at || Number.isNaN(at.getTime())) return NextResponse.json({ error: 'launchAt must be an ISO date or null' }, { status: 400 });
			data.launchAt = at;
		}
	}
	if (body.teamLimit !== undefined) {
		if (body.teamLimit !== null && !(Number.isInteger(body.teamLimit) && body.teamLimit >= 1 && body.teamLimit <= 10_000))
			return NextResponse.json({ error: 'teamLimit must be a whole number from 1 to 10000, or null for no limit' }, { status: 400 });
		data.teamLimit = body.teamLimit;
	}
	if (Object.keys(data).length === 0) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });

	try {
		const row = await db.siteSettings.upsert({
			where: { id: SITE_SETTINGS_ID },
			update: data,
			create: { id: SITE_SETTINGS_ID, ...(data as Prisma.SiteSettingsCreateInput) },
		});
		return NextResponse.json({ settings: view(row) });
	} catch (error) {
		console.error('Error updating site settings:', error);
		return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
	}
}
