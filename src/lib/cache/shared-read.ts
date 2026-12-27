import 'server-only';

/**
 * Micro-cache for the public reads that open pages poll every few seconds (match page, bracket,
 * stats). Everyone asking for the same key within `ttlMs` shares one result, and only one load per
 * key runs at a time, so a match with 1000 viewers costs the database the same as one with a few.
 *
 * Why not cachedQuery: its tags are flushed by every write to the model, and a live match writes on
 * every kill, so the cache would be empty exactly when the most people are watching. Here the only
 * rule is time, and the TTL stays below the poll interval, so a viewer is at most one poll behind.
 *
 * In-process on purpose: each server instance keeps its own copy (database cost = instances × one
 * load per TTL). Values are shared between requests: never mutate them, and never put anything
 * specific to one viewer in them.
 */
type Entry = { expiresAt: number; result: Promise<unknown> };

const entries = new Map<string, Entry>();
const MAX_ENTRIES = 2000;

function makeRoom(now: number) {
	if (entries.size < MAX_ENTRIES) return;
	for (const [key, entry] of entries) if (entry.expiresAt <= now) entries.delete(key);
	// Still full (many different keys at once): drop the oldest, Map keeps insertion order.
	for (const key of entries.keys()) {
		if (entries.size < MAX_ENTRIES) break;
		entries.delete(key);
	}
}

/**
 * @param fresh Load again even if a shared result is available, and share the new one. For someone
 *   who just changed something and must see it (see wantsFresh).
 */
export function sharedRead<T>(key: string, ttlMs: number, load: () => Promise<T>, { fresh = false } = {}): Promise<T> {
	const now = Date.now();
	const existing = entries.get(key);
	if (existing && existing.expiresAt > now && !fresh) return existing.result as Promise<T>;

	makeRoom(now);
	// Infinity while loading: late arrivals join the running load instead of starting another.
	const entry: Entry = { expiresAt: Infinity, result: Promise.resolve() };
	const result = load().then(
		(value) => {
			entry.expiresAt = Date.now() + ttlMs;
			return value;
		},
		(error) => {
			// Failures are not kept: the next request tries again.
			if (entries.get(key) === entry) entries.delete(key);
			throw error;
		},
	);
	entry.result = result;
	// Re-insert so the key counts as new for the size cap. A slower, older load can't overwrite this
	// one: it only ever touches its own entry.
	entries.delete(key);
	entries.set(key, entry);
	return result;
}

/** How long each polled read is shared. Each is shorter than the poll interval of the page using it. */
export const SHARED_TTL = {
	/** Game log (polled every 2s). */
	gameLog: 1000,
	/** Match page, veto and draft (polled every 3-4s). */
	match: 2000,
	/** Bracket, matches, standings, player stats (polled every 5s). */
	tournament: 3000,
	/** Prediction counts, leaderboards and pick'em (polled every 15-20s). */
	crowd: 5000,
} as const;

/**
 * Headers for a polled response that is the same for every visitor: Vercel's edge answers repeat
 * requests itself for a few seconds, without running the function. Vercel-only header, so browsers
 * and any other proxy never cache it. Never use on a response that depends on who is asking.
 */
export const PUBLIC_LIVE_HEADERS = { 'Vercel-CDN-Cache-Control': 'public, s-maxage=3, stale-while-revalidate=3' } as const;
