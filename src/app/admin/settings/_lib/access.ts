import 'server-only';
import { cache } from 'react';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { getUserRole, hasPermission } from '@/lib/helpers/permissions';
import { SITE_SETTINGS_ID } from '@/lib/site-settings';

/**
 * Who may see /admin/settings/* and what they may change: null without admin:access. Cached per
 * request, so the layout and the page share one lookup. Every save re-checks on the API anyway.
 */
export const getSettingsAccess = cache(async () => {
	const session = await getAuthSession();
	const role = session ? await getUserRole(session.user.id) : null;
	if (!hasPermission(role, 'admin:access')) return null;
	return { content: hasPermission(role, 'content:manage'), tournaments: hasPermission(role, 'tournaments:manage') };
});

/** The site settings row (null before anyone has saved one: the defaults apply). */
export const getSiteSettingsRow = cache(() => db.siteSettings.findUnique({ where: { id: SITE_SETTINGS_ID } }));
