import 'server-only';
import { db } from '@/lib/db';
import { cachedQuery, REVALIDATE } from '@/lib/cache/cached-query';
import { embedUrl } from './links';

export type ActivityCardKind = 'TIKTOK' | 'YOUTUBE_SHORT' | 'POST' | 'NEWS';

/** One card on the "Latest activity" rail, serializable for the client rail. */
export interface ActivityCard {
	key: string;
	kind: ActivityCardKind;
	title: string;
	author: string | null;
	thumbnailUrl: string | null;
	/** Where the card leads: the original post, or the news article. */
	href: string;
	/** Same-site link (news) vs. external. */
	internal: boolean;
	/** In-page player for videos. */
	embed: string | null;
	publishedAt: string;
}

/**
 * TikToks, Shorts and posts staff added (ActivityItem), merged with the site's own news posts,
 * newest first — the LinkedIn-style activity rail on the homepage and the admin dashboard.
 */
export const getLatestActivity = cachedQuery(
	async (limit: number = 12): Promise<ActivityCard[]> => {
		const now = new Date();
		const [items, news] = await Promise.all([
			db.activityItem.findMany({ where: { isPublished: true, publishedAt: { lte: now } }, orderBy: { publishedAt: 'desc' }, take: limit }),
			db.newsPost.findMany({
				where: { publishedAt: { lte: now } },
				orderBy: { publishedAt: 'desc' },
				take: limit,
				select: { id: true, title: true, blurb: true, imageUrl: true, link: true, content: true, publishedAt: true, author: { select: { name: true } } },
			}),
		]);

		const cards: ActivityCard[] = [
			...items.map((i) => ({
				key: `a${i.id}`,
				kind: i.kind,
				title: i.title ?? (i.kind === 'POST' ? 'New post' : 'New video'),
				author: i.author,
				thumbnailUrl: i.thumbnailUrl,
				href: i.url,
				internal: false,
				embed: embedUrl(i.kind, i.externalId),
				publishedAt: i.publishedAt.toISOString(),
			})),
			...news.map((n) => ({
				key: `n${n.id}`,
				kind: 'NEWS' as const,
				title: n.title,
				author: n.author?.name ?? null,
				thumbnailUrl: n.imageUrl,
				// Posts with a body have an article page; legacy link-only posts go to their link.
				href: n.content != null || !n.link ? `/news/${n.id}` : n.link,
				internal: n.content != null || !n.link,
				embed: null,
				publishedAt: n.publishedAt.toISOString(),
			})),
		];
		return cards.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, limit);
	},
	['latest-activity'],
	{ tags: ['homepage', 'news'], revalidate: REVALIDATE.standard },
);
