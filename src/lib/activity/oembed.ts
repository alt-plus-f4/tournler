import 'server-only';
import type { ActivityKind } from '@prisma/client';
import { youtubeThumb } from './links';

export interface OEmbedInfo {
	title: string | null;
	author: string | null;
	thumbnailUrl: string | null;
	/** TikTok short links (vm.tiktok.com) only reveal their video id here. */
	externalId: string | null;
}

const ENDPOINT: Partial<Record<ActivityKind, string>> = {
	TIKTOK: 'https://www.tiktok.com/oembed?url=',
	YOUTUBE_SHORT: 'https://www.youtube.com/oembed?format=json&url=',
};

/**
 * Prefills caption / author / thumbnail from the platform's public oEmbed endpoint when a link is
 * added. Best effort: a failure returns what's derivable offline and the admin can type the rest.
 */
export async function fetchOEmbed(kind: ActivityKind, url: string, externalId: string | null): Promise<OEmbedInfo> {
	const fallback: OEmbedInfo = { title: null, author: null, thumbnailUrl: kind === 'YOUTUBE_SHORT' && externalId ? youtubeThumb(externalId) : null, externalId };
	const endpoint = ENDPOINT[kind];
	if (!endpoint) return fallback;
	try {
		const res = await fetch(endpoint + encodeURIComponent(url), { signal: AbortSignal.timeout(6000), headers: { Accept: 'application/json' } });
		if (!res.ok) return fallback;
		const data = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string; embed_product_id?: string };
		return {
			title: data.title?.trim() || null,
			author: data.author_name?.trim() || null,
			thumbnailUrl: fallback.thumbnailUrl ?? data.thumbnail_url ?? null,
			externalId: externalId ?? data.embed_product_id ?? null,
		};
	} catch {
		return fallback;
	}
}
