import type { Metadata } from 'next';
import { db } from '@/lib/db';
import { getSettingsAccess, getSiteSettingsRow } from '../_lib/access';
import { BadgesSettings } from '../_components/BadgesSettings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Badge settings' };

export default async function BadgesSettingsPage() {
	const can = await getSettingsAccess();
	if (!can) return null;
	const [site, badges] = await Promise.all([
		getSiteSettingsRow(),
		db.badge.findMany({
			orderBy: { createdAt: 'asc' },
			select: {
				id: true,
				name: true,
				description: true,
				icon: true,
				color: true,
				imageUrl: true,
				showInTrophyRow: true,
				showOnAvatar: true,
				showNextToName: true,
				_count: { select: { awards: true } },
			},
		}),
	]);
	return <BadgesSettings canEdit={can.content} playerBadgeChoice={site?.playerBadgeChoice ?? true} initial={badges.map(({ _count, ...b }) => ({ ...b, holders: _count.awards }))} />;
}
