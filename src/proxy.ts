import { getToken } from 'next-auth/jwt';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isAdminRole } from '@/lib/helpers/permission-map';
import { checkLiveReadLimit, checkRateLimit } from '@/lib/rate-limit';
import { isSiteOpen } from '@/lib/launch';

// Route-level auth runs here once, before any rendering, instead of in layouts. It only decides
// "signed in?" and "staff?" from the JWT; it is a fast first gate, not the authorization layer:
// every page and API still checks permissions (and bans) on the server via getAuthSession(),
// because a middleware check alone must never be the only thing protecting data.
//
// next-auth v4's `next-auth/middleware` re-export isn't recognized by Next 16's proxy export check,
// so this is written out explicitly.

/**
 * Coarse, best-effort rate limits for our own API routes (see docs/SCALING_AT_1000_USERS.md #3). Order
 * matters: the first matching pattern wins, so put more specific routes before the `/api/` catch-all.
 * See src/lib/rate-limit.ts for why this is per-instance, not a distributed guarantee.
 */
const API_RATE_LIMITS: { pattern: RegExp; readsOnly?: boolean; limit: number; windowMs: number; label: string }[] = [
	// MatchZy posts every kill, hit and grenade, and all servers on a host share its IP. A limit that
	// bites loses map results, so this is only a ceiling for a runaway server; the token check in the
	// route is what keeps strangers out.
	{ pattern: /^\/api\/matches\/game-state(\/matchzy)?\/?$/, limit: 1500, windowMs: 10_000, label: 'game-state' },
	// Runs transactional bracket generation for every due tournament; only ever needs to run every
	// few minutes (the cron interval) or a handful of times by an admin.
	{ pattern: /^\/api\/tournaments\/check-start\/?$/, limit: 10, windowMs: 60_000, label: 'check-start' },
	// Every page load asks who is signed in, and a whole venue shares one IP.
	{ pattern: /^\/api\/auth\/(session|csrf|providers)\/?$/, readsOnly: true, limit: 3000, windowMs: 60_000, label: 'auth-read' },
	// Sends an email to any address typed in: the one sign-in route worth spamming, so it stays tight.
	{ pattern: /^\/api\/auth\/signin\/email\/?$/, limit: 30, windowMs: 60_000, label: 'auth-email' },
	// Discord/Steam sign-in and callbacks (no passwords to guess). Two or three requests per person,
	// and at the start of an event everyone signs in at once.
	{ pattern: /^\/api\/auth\//, limit: 600, windowMs: 60_000, label: 'auth' },
	// vMix polls each data source on its own timer, and a production runs several from one IP.
	{ pattern: /^\/api\/vmix\//, limit: 600, windowMs: 60_000, label: 'vmix' },
	// Fallbacks for every other API route, present so nothing is completely unbounded. Reads are split
	// from writes (forum posting, team invites, joins) because one page load makes several of them.
	{ pattern: /^\/api\//, readsOnly: true, limit: 1500, windowMs: 60_000, label: 'api-read' },
	{ pattern: /^\/api\//, limit: 180, windowMs: 60_000, label: 'api-default' },
];

/** Public reads that open pages poll every few seconds, all answered through sharedRead. */
const LIVE_READS = /^\/api\/(matches\/[^/]+(\/(veto|draft|events|prediction))?|tournaments\/[^/]+\/(matches|standings|player-stats|predictions|pickem))\/?$/;

// Vercel's edge overwrites `x-forwarded-for` on every request reaching a Function/Proxy and does
// not forward external IPs, specifically to prevent spoofing (see
// https://vercel.com/docs/headers/request-headers#x-forwarded-for). `x-vercel-forwarded-for` is
// Vercel's own, non-standard header carrying that same Vercel-computed value, documented as
// identical to `x-forwarded-for` except that it is NOT subject to being overwritten again by an
// extra proxy the app owner might place in front of Vercel (e.g. Cloudflare) — such a proxy could
// append/rewrite the generic `x-forwarded-for` convention, but has no reason to know about or
// tamper with this Vercel-specific header name. So prefer it first. Fall back to
// `x-forwarded-for`/`x-real-ip` for local dev (`next dev`, no Vercel edge in front) where neither
// Vercel header is present and the client-supplied value is the only thing we have — acceptable
// here since rate limiting is best-effort, not a hard security boundary (see rate-limit.ts).
//
// This trust assumption is specific to running on Vercel and would NOT hold if this app were ever
// self-hosted or placed behind a different/unknown reverse proxy; in that case `x-forwarded-for`
// would need to be validated against a configured list of trusted proxy IPs instead.
function clientIp(request: NextRequest): string {
	const vercelForwardedFor = request.headers.get('x-vercel-forwarded-for');
	if (vercelForwardedFor) return vercelForwardedFor.split(',')[0].trim();
	const forwardedFor = request.headers.get('x-forwarded-for');
	if (forwardedFor) return forwardedFor.split(',')[0].trim();
	return request.headers.get('x-real-ip') ?? 'unknown';
}

/** Pages that need a signed-in user (and /admin a staff role). */
const SIGNED_IN_ONLY = /^\/(admin(\/|$)|forum\/new$|news\/new$|news\/[^/]+\/edit$)/;

/**
 * Reachable while the site is closed (Admin → Settings → Launch, src/lib/launch.ts): staff need
 * sign-in and admin, the coming-soon screen links the legal pages, and /coming-soon is the screen.
 */
const OPEN_WHILE_CLOSED = /^\/(admin|sign-in|sign-up|coming-soon|terms|privacy)(\/|$)/;

export default async function proxy(request: NextRequest) {
	const { pathname } = request.nextUrl;

	// API routes handle their own auth (see route handlers / docs/ROLE_AND_API_GUIDE.md) — proxy only
	// adds a rate-limit gate here, it must never redirect/require a session for these.
	if (pathname.startsWith('/api/')) {
		const isRead = request.method === 'GET' || request.method === 'HEAD';
		// `?fresh=1` skips the shared copy, so it counts as an ordinary request.
		if (isRead && LIVE_READS.test(pathname) && !request.nextUrl.searchParams.has('fresh')) {
			return checkLiveReadLimit(clientIp(request), pathname) ? NextResponse.next() : NextResponse.json({ error: 'Too many requests' }, { status: 429 });
		}
		const rule = API_RATE_LIMITS.find((r) => r.pattern.test(pathname) && (!r.readsOnly || isRead));
		if (rule) {
			const allowed = checkRateLimit(`${rule.label}:${clientIp(request)}`, rule.limit, rule.windowMs);
			if (!allowed) {
				return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
			}
		}
		return NextResponse.next();
	}

	const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
	const isStaff = Boolean(token && isAdminRole(token.role as Parameters<typeof isAdminRole>[0]));

	// Coming-soon gate. A rewrite, not a redirect: the visitor keeps the URL they asked for, so the
	// same link just works once the site opens. Staff see the real site to prepare it.
	if (!isStaff) {
		const open = await isSiteOpen();
		if (!open && !OPEN_WHILE_CLOSED.test(pathname)) return NextResponse.rewrite(new URL('/coming-soon', request.url));
		if (open && pathname === '/coming-soon') return NextResponse.redirect(new URL('/', request.url));
	}

	// Sign-up is retired: sign-in and sign-up run the same Discord OAuth flow, so there's nothing
	// distinct to show. Send any old link or bookmark to /sign-in, preserving callbackUrl and the like.
	if (pathname === '/sign-up') {
		const signInUrl = new URL('/sign-in', request.url);
		request.nextUrl.searchParams.forEach((value, key) => signInUrl.searchParams.set(key, value));
		return NextResponse.redirect(signInUrl);
	}

	// The sign-in page is for signed-out visitors; doing this here lets it be static.
	if (pathname === '/sign-in') {
		return token ? NextResponse.redirect(new URL('/', request.url)) : NextResponse.next();
	}

	if (!SIGNED_IN_ONLY.test(pathname)) return NextResponse.next();

	if (!token) {
		const signInUrl = new URL('/sign-in', request.url);
		signInUrl.searchParams.set('callbackUrl', request.url);
		return NextResponse.redirect(signInUrl);
	}

	// /admin is staff-only. The role on the token is refreshed from the DB by the jwt callback;
	// each admin page still checks its specific permission.
	if (pathname.startsWith('/admin') && !isStaff) {
		return NextResponse.redirect(new URL('/', request.url));
	}

	return NextResponse.next();
}

// Every page goes through here so the coming-soon gate can cover the whole site; only the
// SIGNED_IN_ONLY pages need a session, and /admin a staff role. `/api/:path*` gets only the
// rate-limit gate above. Next's own assets and files with an extension (images, robots.txt,
// sitemap.xml) skip the proxy entirely.
export const config = { matcher: ['/((?!_next/|.*\\.[a-zA-Z0-9]+$).*)'] };
