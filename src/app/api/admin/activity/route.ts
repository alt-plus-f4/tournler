import { NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import { db } from '@/lib/db';
import { getAuthSession } from '@/lib/auth';
import { userHasPermission } from '@/lib/helpers/permissions';
import { parseActivityUrl } from '@/lib/activity/links';
import { fetchOEmbed } from '@/lib/activity/oembed';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TITLE = 300;

async function guard() {
	const session = await getAuthSession();
	if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
	if (!(await userHasPermission(session.user.id, 'content:manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
	return null;
}

/**
 * Copies a thumbnail to Vercel Blob. TikTok's oEmbed thumbnails are signed CDN URLs that expire
 * after a few days, so they're re-hosted once at add time. Falls back to the original URL.
 */
async function rehost(source: string | null, key: string): Promise<string | null> {
	if (!source || !process.env.BLOB_READ_WRITE_TOKEN) return source;
	try {
		const res = await fetch(source, { signal: AbortSignal.timeout(8000) });
		const type = res.headers.get('content-type') ?? '';
		if (!res.ok || !type.startsWith('image/')) return source;
		const bytes = await res.arrayBuffer();
		if (bytes.byteLength > MAX_IMAGE_BYTES) return source;
		const blob = await put(`activity/${key}-${Date.now()}.${type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg'}`, bytes, {
			access: 'public',
			token: process.env.BLOB_READ_WRITE_TOKEN,
			contentType: type,
		});
		return blob.url;
	} catch {
		return source;
	}
}

async function uploadImage(file: File): Promise<string> {
	if (!file.type.startsWith('image/')) throw new Error('Thumbnail must be an image');
	if (file.size > MAX_IMAGE_BYTES) throw new Error('Thumbnail must be smaller than 5 MB');
	const blob = await put(`activity/upload-${Date.now()}-${file.name.replace(/[^\w.-]/g, '')}`, await file.arrayBuffer(), { access: 'public', token: process.env.BLOB_READ_WRITE_TOKEN });
	return blob.url;
}

/** GET /api/admin/activity — every rail item, newest first (content:manage). */
export async function GET() {
	const denied = await guard();
	if (denied) return denied;
	const items = await db.activityItem.findMany({ orderBy: { publishedAt: 'desc' } });
	return NextResponse.json({ items });
}

/**
 * POST /api/admin/activity — add a TikTok, YouTube Short or post by link (multipart: url, title?, image?).
 * Caption, author and thumbnail are prefilled from oEmbed; an uploaded image or typed title wins.
 */
export async function POST(request: Request) {
	const denied = await guard();
	if (denied) return denied;
	try {
		const form = await request.formData();
		const parsed = parseActivityUrl(String(form.get('url') ?? ''));
		if (!parsed) return NextResponse.json({ error: 'Paste a full link (https://…) to a TikTok, a YouTube Short or a post.' }, { status: 400 });

		const info = await fetchOEmbed(parsed.kind, parsed.url, parsed.externalId);
		if (parsed.kind === 'TIKTOK' && !info.externalId) {
			return NextResponse.json({ error: 'Couldn’t find that TikTok. Use the full video link (tiktok.com/@user/video/…).' }, { status: 400 });
		}

		const typedTitle = String(form.get('title') ?? '')
			.trim()
			.slice(0, MAX_TITLE);
		const image = form.get('image');
		const thumbnailUrl = image instanceof File && image.size > 0 ? await uploadImage(image) : await rehost(info.thumbnailUrl, parsed.kind.toLowerCase());

		const item = await db.activityItem.create({
			data: {
				kind: parsed.kind,
				url: parsed.url,
				externalId: info.externalId,
				title: typedTitle || info.title?.slice(0, MAX_TITLE) || null,
				author: info.author,
				thumbnailUrl,
			},
		});
		return NextResponse.json({ item }, { status: 201 });
	} catch (error) {
		console.error('Error adding activity item:', error);
		return NextResponse.json({ error: error instanceof Error ? error.message : 'Internal server error' }, { status: 500 });
	}
}

/** PATCH /api/admin/activity — { id, title?, isPublished?, publishedAt? }. */
export async function PATCH(request: Request) {
	const denied = await guard();
	if (denied) return denied;
	const body = await request.json().catch(() => null);
	const id = Number(body?.id);
	if (!Number.isInteger(id)) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
	const data: { title?: string | null; isPublished?: boolean; publishedAt?: Date } = {};
	if (typeof body.title === 'string') data.title = body.title.trim().slice(0, MAX_TITLE) || null;
	if (typeof body.isPublished === 'boolean') data.isPublished = body.isPublished;
	if (typeof body.publishedAt === 'string') {
		const d = new Date(body.publishedAt);
		if (Number.isNaN(d.getTime())) return NextResponse.json({ error: 'Invalid date' }, { status: 400 });
		data.publishedAt = d;
	}
	const exists = await db.activityItem.count({ where: { id } });
	if (!exists) return NextResponse.json({ error: 'Not found' }, { status: 404 });
	const item = await db.activityItem.update({ where: { id }, data });
	return NextResponse.json({ item });
}

/** DELETE /api/admin/activity?id= */
export async function DELETE(request: Request) {
	const denied = await guard();
	if (denied) return denied;
	const id = Number.parseInt(new URL(request.url).searchParams.get('id') ?? '', 10);
	const exists = Number.isInteger(id) && (await db.activityItem.count({ where: { id } }));
	if (!exists) return NextResponse.json({ error: 'Not found' }, { status: 404 });
	await db.activityItem.delete({ where: { id } });
	return NextResponse.json({ ok: true });
}
