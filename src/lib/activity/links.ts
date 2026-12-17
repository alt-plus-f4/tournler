import type { ActivityKind } from '@prisma/client';

/**
 * What a pasted link is: a TikTok video, a YouTube Short, or anything else (a social post).
 * Shared by the admin API (to store the right kind + id) and the rail (to build the embed player).
 */
export function parseActivityUrl(input: string): { kind: ActivityKind; externalId: string | null; url: string } | null {
	let u: URL;
	try {
		u = new URL(input.trim());
	} catch {
		return null;
	}
	if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
	const host = u.hostname.replace(/^www\.|^m\./, '');

	if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
		const id = u.pathname.match(/\/video\/(\d{8,})/)?.[1] ?? null;
		// vm./vt.tiktok.com short links carry no id; oEmbed resolves it (see oembed.ts).
		return { kind: 'TIKTOK', externalId: id, url: u.toString() };
	}

	if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
		const id = host === 'youtu.be' ? u.pathname.slice(1).split('/')[0] : (u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1] ?? u.searchParams.get('v'));
		if (id && /^[\w-]{11}$/.test(id)) return { kind: 'YOUTUBE_SHORT', externalId: id, url: `https://www.youtube.com/shorts/${id}` };
		return null;
	}

	return { kind: 'POST', externalId: null, url: u.toString() };
}

/** In-page player URL for a video item; null for posts. */
export function embedUrl(kind: ActivityKind, externalId: string | null): string | null {
	if (!externalId) return null;
	if (kind === 'YOUTUBE_SHORT') return `https://www.youtube-nocookie.com/embed/${externalId}?autoplay=1&playsinline=1&rel=0`;
	if (kind === 'TIKTOK') return `https://www.tiktok.com/player/v1/${externalId}?autoplay=1&rel=0&description=1&music_info=0`;
	return null;
}

/** YouTube's own stable thumbnail (no API call needed). */
export function youtubeThumb(id: string) {
	return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}
