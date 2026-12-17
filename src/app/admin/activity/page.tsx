import type { Metadata } from 'next';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';
import { AccessDenied } from '@/components/AccessDenied';
import { db } from '@/lib/db';
import { getLatestActivity } from '@/lib/activity/feed';
import ActivityAdminClient from './ActivityAdminClient';

export const metadata: Metadata = { title: 'Latest activity' };
export const dynamic = 'force-dynamic';

export default async function AdminActivityPage() {
	const session = await getAuthSession();
	const allowed = session ? await userHasPermission(session.user.id, 'content:manage') : false;
	if (!allowed) return <AccessDenied resource='content' />;

	const [items, preview] = await Promise.all([db.activityItem.findMany({ orderBy: { publishedAt: 'desc' } }), getLatestActivity(12)]);

	return (
		<ActivityAdminClient
			preview={preview}
			items={items.map((i) => ({
				id: i.id,
				kind: i.kind,
				url: i.url,
				title: i.title,
				author: i.author,
				thumbnailUrl: i.thumbnailUrl,
				isPublished: i.isPublished,
				publishedAt: i.publishedAt.toISOString(),
			}))}
		/>
	);
}
