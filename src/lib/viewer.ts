import 'server-only';
import { cookies, headers } from 'next/headers';
import { getToken, type GetTokenParams } from 'next-auth/jwt';
import type { UserRole } from '@prisma/client';

/**
 * Who the signed cookie says is asking, without touching the database. For polled public reads
 * only, to skip the full session lookup for the many viewers it can't matter to. It does NOT know
 * about bans or a role that changed a moment ago: anything it would grant must still be confirmed
 * with getAuthSession().
 */
export async function getViewerToken(): Promise<{ id: string; role: UserRole | null } | null> {
	const req = { cookies: await cookies(), headers: await headers() } as unknown as GetTokenParams['req'];
	const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
	const id = (token?.id as string | undefined) || token?.sub;
	return token && id ? { id, role: (token.role as UserRole | undefined) ?? null } : null;
}

/**
 * True when a signed-in viewer asks to skip the shared copy (`?fresh=1`), which the match page does
 * right after they join, ban a map or save something. Guests always get the shared copy, so the
 * parameter can't be used to get around it anonymously.
 */
export async function wantsFresh(request: Request): Promise<boolean> {
	return new URL(request.url).searchParams.get('fresh') === '1' && (await getViewerToken()) !== null;
}
