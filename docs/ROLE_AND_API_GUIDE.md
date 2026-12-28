# Roles, Permissions, and API Contract Guide

This document describes the new role model, permission matrix, and API behavior updates.

## Roles

The application now supports five user roles:

- USER: Standard player access.
- MODERATOR: Team moderation and admin panel visibility.
- TOURNAMENT_ADMIN: Tournament, match, and game-server management.
- CONTENT_ADMIN: Content-focused admin permissions.
- ADMIN: Full administrative access.

These are defined in the Prisma enum `UserRole`.

## Permission Matrix

Permissions are centralized in `src/lib/helpers/permissions.ts`.

- admin:access: MODERATOR, TOURNAMENT_ADMIN, CONTENT_ADMIN, ADMIN
- users:manage: ADMIN
- teams:manage: MODERATOR, ADMIN
- tournaments:manage: TOURNAMENT_ADMIN, ADMIN
- matches:manage: TOURNAMENT_ADMIN, ADMIN
- servers:manage: TOURNAMENT_ADMIN, ADMIN
- content:manage: CONTENT_ADMIN, ADMIN
- forum:moderate: MODERATOR, CONTENT_ADMIN, ADMIN
- users:ban: MODERATOR, CONTENT_ADMIN, ADMIN

## Updated API Authorization

### Tournament lifecycle

- POST `/api/tournaments/start`
  - Requires: `tournaments:manage`
- GET `/api/tournaments/check-start`
  - Requires: valid `x-api-key` matching `CRON_API_KEY` OR `tournaments:manage`

### Tournament CRUD/list

- GET `/api/tournaments`
  - Public.
  - Query params:
    - `status=ACTIVE` -> UPCOMING + ONGOING
    - `status=UPCOMING|ONGOING|COMPLETED`
    - Backward compatible numeric values: `0`, `1`, `2`, `10`
- POST `/api/tournaments`
  - Requires: authenticated user with `tournaments:manage`
  - Organizer is now the current session user (`organizerId = session.user.id`), not a hardcoded ID.

### Match and game server management

- PATCH `/api/matches/[matchId]`
  - Requires organizer ownership OR `matches:manage`
  - `action: 'START'` when every server is busy does not fail: the match stays SCHEDULED, gets `queuedAt`, and the response has `queued: true`. The oldest queued match starts by itself when a match finishes (and as a safety net on each `GET /api/tournaments/check-start` run). `action: 'DEQUEUE'` removes a match from the queue, `action: 'PRIORITIZE'` moves it to the front (409 if it is not queued). `GET /api/matches/[matchId]` includes `queuePosition` (1-based, or null).
- GET `/api/matches/[matchId]`, `/veto`, `/draft`, `/events`, `/prediction` and GET `/api/tournaments/[slug]/{matches,standings,player-stats,predictions,pickem}`
  - Public and polled by open pages, so the answer is shared between viewers for 1-5 seconds (`src/lib/cache/shared-read.ts`). Anything specific to one viewer (`gameServer.password`, own picks) is added or removed per request, never shared. A signed-in client passes `?fresh=1` right after its own change to skip the shared copy (not needed on `/events` or the leaderboards).
- GET `/api/matches/[matchId]/events`
  - Public. Live game log (kills, bomb events, round results, map results) written from the game server's MatchZy webhook. `?after=<id>` returns only newer events, oldest first; without it the newest 400. Response `{ events, lastId }`; poll with `lastId`. Stores no SteamIDs.
- POST `/api/matches/[matchId]/game-server`
  - Requires organizer ownership OR `servers:manage`
- GET `/api/matches/[matchId]/game-server`
  - Public read (kept unchanged)
- POST `/api/matches/game-state`
  - Requires valid `x-game-server-token`
  - Payload is now explicitly validated before processing.
- POST `/api/matches/game-state/matchzy`
  - Requires valid `x-game-server-token`. Besides score and series events it records `going_live`, `round_start`, `player_death`, `bomb_planted`, `bomb_defused`, `round_end`, `map_result` and `backup_loaded` into the game log. Log writes are best effort and never fail score handling. The kill/bomb/round events need a MatchZy build that sends MatchZy's live events (see `LiveEvents.cs` upstream); without them the game log only shows round and map results.

### Match predictions

- GET `/api/matches/[matchId]/prediction`
  - Public. Returns `{ enabled, locked, pick, counts: { teamA, teamB } }`; `pick` is the signed-in user's picked team id (null when signed out or no pick).
- PUT `/api/matches/[matchId]/prediction`
  - Requires: any authenticated, non-banned user. Body `{ teamId }` (teamA or teamB). 409 unless the match is SCHEDULED, has both teams, is not a pickup and the tournament has `predictionsEnabled`.
- DELETE `/api/matches/[matchId]/prediction`
  - Requires: any authenticated, non-banned user. Removes the user's own pick (same 409 rules).
- GET `/api/tournaments/[slug]/predictions`
  - Public. Top 50 prediction leaderboard (`correct`, `total`, `points`) for the tournament.
- PATCH `/api/tournaments/[slug]` also accepts `predictionsEnabled` (boolean), same auth as other tournament fields.

### Pick'em

A pick'em belongs to one tournament: a Swiss stage (3 rounds or more) or a single-elimination bracket's playoffs. Staff can link a Swiss tournament to its playoffs; the board then lists both in `stages`. Rules and scoring: `src/lib/pickem/swiss.ts` and `src/lib/pickem/bracket.ts`.

- GET `/api/tournaments/[slug]/pickem`
  - Public. Board, teams, leaderboard and, when signed in, the viewer's own picks (`mySwissPicks` / `myPicks`). How others picked is only included once picks are locked.
- PUT `/api/tournaments/[slug]/pickem`
  - Requires: any authenticated, non-banned user. Replaces all of the user's picks. 409 unless the pick'em is open.
  - Swiss: `{ swissPicks: { [teamId]: "PERFECT" | "ADVANCE" | "WINLESS" } }`. Also 409 once the first match has started. 400 for a team that isn't in the tournament or too many teams in one group.
  - Playoffs: `{ picks: { [matchId]: teamId } }`.
- POST `/api/admin/tournaments/[id]/pickem`
  - Requires: `tournaments:manage`. `{ action }` is `start`, `extend`, `stop`, `reset` (deletes every pick) or, on a Swiss tournament, `link` with `playoffsTournamentId` (a single-elimination tournament of the same game, or null).

### vMix feeds

- GET `/api/vmix/[tournament]/{info,teams,players,bracket,games,stats}`, `/api/vmix/[tournament]/bracket-image` and `/api/vmix/images/[kind]/[id]`
  - Public, read-only. See `docs/VMIX_GUIDE.md`.

### News comments

- GET `/api/news/[id]/comments`
  - Public. Cursor-paginated: `?cursor=<comment id>&limit=` (default 50, max 100). Returns `{ comments, nextCursor, total }`.

### User and admin endpoints

- GET `/api/admin/users`: `users:manage`
- GET `/api/admin/teams`: `teams:manage`
- GET `/api/users`: `users:manage`
- PATCH `/api/users/[slug]`: `users:manage`
- DELETE `/api/users/[slug]`: `users:manage`

### Riot ID linking (League of Legends)

Server-only Riot Games API client at `src/lib/riot/client.ts` (`RIOT_API_KEY`; dev keys from developer.riotgames.com expire every 24h, a production key needs Riot approval). If the key isn't configured, every endpoint below returns 503 `{ error: "Riot ID linking isn't set up on this server yet." }` rather than faking success. The client never trusts a client-sent PUUID — it's always re-resolved from Riot's `account-v1` API by Riot ID.

Linking proves ownership with a profile-icon challenge (Riot doesn't offer OAuth/"Sign On" to third parties yet): pick a random base icon (0–28) different from the player's current one, ask them to set it in the League client within 10 minutes, then confirm via `summoner-v4`.

- GET `/api/user/riot`: Any authenticated user. Returns `{ configured, account }` for the session user; `account` is `null` when nothing is linked, else `{ gameName, tagLine, region, status: 'linked' | 'pending', challenge }` (`challenge` only while a verification is open and unexpired).
- POST `/api/user/riot`: Any authenticated user. Body `{ gameName (3–16 chars), tagLine (3–5 alnum, with or without a leading #), region (a League platform routing value, e.g. "euw1") }`. Resolves the PUUID via Riot, 404s with a friendly message if no such Riot ID or no LoL summoner on that platform exists, 409s if the PUUID is already linked to a different Tournler account, otherwise upserts the account unverified and opens a new icon challenge. Re-submitting an already-verified account (e.g. fixing the region) keeps it verified. Rate-limited per user: 10 attempts / 10 minutes (429, `Retry-After`).
- POST `/api/user/riot/verify`: Any authenticated user. Reads the summoner's current profile icon and compares it to the open challenge. 200 + `{ configured, account }` on a match; 409 `"Set profile icon #N in the LoL client, then try again."` on a mismatch; 410 if the challenge expired or none is open ("Start again" — POST `/api/user/riot` again for a fresh icon). Same rate limit as linking.
- DELETE `/api/user/riot`: Any authenticated user. Unlinks (verified or pending).
- All Riot API failures (403/401 bad key, 429 rate limit, timeout, other upstream errors) map to an honest status (502/504/429) with a message the UI can show directly — never a fabricated "linked" state.

### Forum

- GET `/api/forum/threads?category=&page=`: Public. Returns 30 threads per page, pinned first, then by last activity. Each thread carries its net `score` and a `replyCount` that leaves out soft-deleted replies. Authors expose only `id`, `name`, `image`.
- POST `/api/forum/threads`: Any authenticated user. Title 3–120 chars, body 1–5000 chars, plain text. Rate limit: one new thread per user per 30s (429 otherwise).
- GET `/api/forum/threads/[threadId]`: Public. Thread (with `score`) plus a flat reply list, oldest first. Each reply has `parentId` (null = answers the thread) and `score`, so clients build the reply chain themselves. Soft-deleted replies show up as placeholders with `deletedAt` set, an empty `body`, `author: null` and `score: 0`.
- PATCH `/api/forum/threads/[threadId]`: `forum:moderate`. Body `{ isPinned?, isLocked? }`.
- DELETE `/api/forum/threads/[threadId]`: Thread author OR `forum:moderate`. Replies and votes cascade.
- POST `/api/forum/threads/[threadId]/replies`: Any authenticated user. Body `{ body, parentId? }`. `parentId` answers another reply, which must be in the same thread (404 otherwise) and not deleted (409). Locked threads return 423 (moderators may still reply). Rate limit: one reply per user per 10s. Bumps the thread's `lastActivityAt`.
- DELETE `/api/forum/replies/[replyId]`: Reply author OR `forum:moderate`. A reply that has answers is soft-deleted: `deletedAt` is set, the body is blanked, its votes are dropped, and the answers stay. A reply with no answers is hard-deleted, along with any soft-deleted ancestors it leaves with no answers. Returns `{ ok, mode: 'soft' | 'hard' }`.
- POST `/api/forum/threads/[threadId]/vote` and POST `/api/forum/replies/[replyId]/vote`: Any authenticated user (signed out → 401). Body `{ value: 1 | -1 | 0 }`, where 0 removes the vote. One vote per user per post; a repeat of the same value is a no-op. The stored `score` moves by the difference in the same transaction. Voting on your own post is allowed, and nothing is auto-voted. A soft-deleted reply can't be voted on (409). Rate limit: 30 vote changes per user per rolling minute (429). Returns `{ score, myVote }`. The viewer's own votes are read per request on `/forum/[id]` and never cached.
- `/admin/forum` moderation page: `forum:moderate`.

## Bans

A ban is a site-wide suspension (`UserBan`, with full history). While it's active, `getAuthSession()` returns `null` for that user, so every route and page that requires a signed-in user refuses them without its own check. They can still browse. The root layout reads the raw session with `getSessionIncludingBanned()` to show the suspension notice and a sign-out button. Never use that for authorization.

Rules: you can't ban yourself, admins can't be banned, and staff (any non-USER role) can only be banned by an ADMIN. One active ban at a time: a new ban lifts the previous one, which stays in the history.

- POST `/api/admin/users/[userId]/ban`: `users:ban`. Body `{ reason (3–500), duration: '1d' | '3d' | '7d' | '30d' | 'permanent' }`.
- DELETE `/api/admin/users/[userId]/ban`: `users:ban`. Lifts the active ban.
- GET `/api/admin/bans?status=active|all&page=`: `users:ban`. Ban history.
- GET `/api/admin/bans?q=<name>`: `users:ban`. Player search (id, name, image, role, active ban; no emails).
- `/admin/bans`: `users:ban`. Also available from the Users table (admins) and next to authors in forum threads (moderators).
- The homepage "Forum" block is toggled by `showForumPosts` on PATCH `/api/admin/homepage-settings` (`content:manage`).
- The whole homepage design is chosen with `pageLayout` on PATCH `/api/admin/homepage-settings` (`content:manage`): `CLASSIC` (default, the original), `MODERN` ("Classic redesign"), `SEASON`, `DOORS`, `CAMPUS` or `WEEK`. Any other value returns 400. Writes invalidate the `homepage` cache tag through the Prisma extension. Picked in `/admin/featured` ("Homepage design") or `/admin/settings` (Appearance); previews live at `/home-preview/<layout in lowercase>`.

### Site settings, themes and badge placement

- `/admin/settings`: viewable with `admin:access`. Appearance and Badges controls need `content:manage`; the Danger zone ("Delete simulated data", DELETE `/api/tournaments/simulate`) needs `tournaments:manage`. Integrations/General are read-only env checks (values never shown).
- GET `/api/admin/site-settings`: `content:manage`. Returns `{ settings: { defaultTheme, playerBadgeChoice, updatedAt } }`, creating the singleton with defaults on first access.
- PATCH `/api/admin/site-settings`: `content:manage`. Body `{ defaultTheme?: 'mono' | 'mocha' | 'gruvbox' | 'nord' | 'rosepine', playerBadgeChoice?: boolean }`; 400 on anything else. Writes flush the `site` cache tag (the root layout reads the default theme through it).
- PATCH `/api/admin/badges/[badgeId]` and POST `/api/admin/badges` (`content:manage`) accept the placement flags `showInTrophyRow`, `showOnAvatar`, `showNextToName` (booleans; all off = hidden everywhere, players keep the award). The legacy `isOverlay` field is still accepted and maps to `showOnAvatar` (and the opposite of `showInTrophyRow`).
- PATCH `/api/user`: any authenticated user, acts on themselves only. Besides `showDiscord`/`showSteam`/`showRiot` it accepts `theme` (a theme id, or `null` to follow the site default; also sets/clears the `tournler-theme` cookie) and `avatarBadgeId` (an awarded badge with `showOnAvatar`, or `null` for automatic; 403 while `playerBadgeChoice` is off).
- PATCH `/api/user/badges`: any authenticated user, acts on their own awards. Body `{ badgeId: number, hidden: boolean }`; 404 if the user doesn't hold it, 403 while `playerBadgeChoice` is off.
- GET `/api/users/[slug]` (public) leaves out awards the player hid (unless the viewer is the owner) and returns each badge's placement flags instead of `isOverlay`.

## Game servers admin

- `/admin/servers`: `servers:manage`. One card per registered server (the `cs2_servers` table; while that table is empty, the legacy `CS2_SERVER_POOL` / `CS2_SERVER_IP` env config is shown and can be imported), with live status read over RCON `status`: online or offline (with a short reason), hostname, map, players, version and latency. Tiles show servers, online, offline, in use (assigned to a PENDING/RUNNING game server whose match is not completed) and free. Auto-refreshes every 15 seconds while the tab is visible; there is also a Refresh button. Clicking a card opens a detail panel with a separate Match section (teams, tournament, status, scheduled and config-loaded time, masked connect password with reveal and copy, "Re-sync match config" via `POST /api/matches/[matchId]/game-server/sync`, last 5 finished matches) and Overview, Console and Settings tabs.
- Server ids are slugs. A request id is looked up in the registry (404 if absent, 400 if malformed); a host or port is never taken from the client. `rconHost` and `rconPassword` are never returned, and RCON passwords are scrubbed from any output.
- GET `/api/admin/servers`: `servers:manage`. Pool entries with `status` (live), `match` (assigned match summary, no password) and `summary` counts. Live status is probed in parallel with a 4 second timeout per server and cached in-process for 5 seconds. `Cache-Control: no-store`. `poolError: true` when `CS2_SERVER_POOL` is not valid JSON.
- GET `/api/admin/servers/[serverId]`: `servers:manage`. Fresh status plus the raw `status` output, current values of the allowlisted cvars (password cvars are never read), the active match including its connect password, and recent finished matches. Rate limited to 60 per minute per user.
- POST `/api/admin/servers/[serverId]/rcon`: `servers:manage`. Body `{ "command": "<max 512 chars>" }`, no control characters, `rcon_password` commands refused. Rate limited to 30 per minute per user. Errors are generic (for example "Command failed: RCON refused"). Logs only the user, server id and command name.
- PATCH `/api/admin/servers/[serverId]/settings`: `servers:manage`. Body `{ "settings": { "<cvar>": value } }`. Only the allowlist in `src/lib/cs2/server-settings.ts` is accepted (hostname, sv_password, tv_password, mp_maxrounds, mp_freezetime, mp_roundtime, mp_overtime_enable, tv_enable, sv_cheats, bot_quota, bot_quota_mode). Each value is type and range checked; any value containing `;`, quotes, backticks, backslashes, newlines or control characters is rejected (400), so no extra console command can be injected. Password cvars are write-only. Rate limited to 20 per minute per user; logs setting names only, never values.
- Retry and refresh: GET `/api/admin/servers?fresh=1` (the "Refresh all" button, 12 per minute per user) and GET `/api/admin/servers/[serverId]/status` (the per-server "Retry" button, 30 per minute per user) bypass the 5 second status cache. The list response also carries `suggestions` (next free id and game port, highest port plus 10) for the Add server form.
- Servers live in the `cs2_servers` table (`ServerHost` for the machines). RCON passwords and host-agent secrets are sealed with AES-256-GCM (`src/lib/cs2/secret-box.ts`) using `SERVER_SECRET_KEY`, the only server-related secret left in env, and are never returned by any API. Without that key nothing can be saved and the page shows a warning.
- POST `/api/admin/servers`: `servers:manage`, 10 per minute per user. Registers an existing server (same body as `/test` plus optional `name`, `region`, `hostId`). 409 on a duplicate id or address.
- PATCH `/api/admin/servers/[serverId]`: `servers:manage`, 30 per minute. Body `{ name?, region?, status?: ACTIVE|DRAINING|DISABLED, rconPassword? }`. `DRAINING` finishes the current match and takes no new ones; `DISABLED` is never allocated.
- DELETE `/api/admin/servers/[serverId]`: `servers:manage`, 10 per minute. 409 while an unfinished match holds the server. For agent-managed servers the container and its data are removed on the host first.
- POST `/api/admin/servers/[serverId]/power`: `servers:manage`, 10 per minute. Body `{ action: start|stop|restart }`, agent-managed servers only; stop/restart are refused (409) while a match is on the server.
- POST `/api/admin/servers/import`: `servers:manage`, 5 per minute. One-time copy of the legacy env fleet into the registry.
- GET/POST `/api/admin/hosts`, PATCH/DELETE `/api/admin/hosts/[hostId]`: `servers:manage`. A host is a machine that runs CS2 containers. With an agent URL and secret, GET also reads the agent's health (disk, shared game files). The agent URL must be https and a public address in production (same SSRF rules as `/test`). DELETE is refused while servers are registered on the host.
- POST `/api/admin/hosts/[hostId]/servers`: `servers:manage`, 6 per minute. Creates a server on the host through its agent: next free port slot, generated passwords, container created and started, row registered (rolled back if registering fails). 409 when the host is full or the game files are not installed.
- POST `/api/admin/hosts/[hostId]/base`: `servers:manage`, 3 per minute. Installs/updates the host's shared game files; refused while any server on the host is running.
- GET `/api/cs2/health`: cron key (`x-api-key` = `CRON_API_KEY`, or `Authorization: Bearer CRON_SECRET`) or `servers:manage`. Probes every registered server over RCON and stores the result; the match allocator skips servers whose last check failed.
- POST `/api/admin/servers/test`: `servers:manage`, 10 per minute per user. Body `{ id, ip, port, rconHost?, rconPort?, rconPassword }`, every field validated with zod (ports 1-65535, host is a bare hostname or IP, password 1-128 chars without control characters). Runs one RCON `status` and returns `{ online, reason, map, hostname, humans, bots, maxPlayers, latencyMs }` without saving anything. Because it takes a host from the client it is an SSRF surface: in production the connect host (`rconHost`, else `ip`) must resolve only to public addresses (`src/lib/net/ssrf-guard.ts` `isPublicAddress`; `localhost`, `.local`, `.internal` names and private, loopback and link-local IPs are rejected with 400), and the connection goes to the resolved address. A host that the current pool already uses, or any host when `NODE_ENV` is not production, is allowed so local docker dev works. The password is never logged or echoed.
- POST `/api/admin/servers/preview`: legacy copy-paste generator for the old env setup. No longer used by the admin UI.
- The old per-`GameServer`-row listing and `DELETE /api/admin/servers/[serverId]` stale-record route were removed; the page is about the pool, not database rows.

## Smoother Tournament Status Switching

The tournaments page (`/tournaments`) now uses:

- Cached results per tab state (`active` and `completed`)
- Soft visual transitions during tab switching
- Non-blocking status changes without full loading flashes

## Prisma Notes

After pulling these changes, run migration commands in your environment:

1. `npx prisma migrate dev --name add-granular-roles`
2. `npx prisma generate`

For production, use your deploy migration flow (`prisma migrate deploy`).

## Recommended Next Step

Backfill existing users currently marked `ADMIN` to one of:

- `ADMIN` (full power)
- `TOURNAMENT_ADMIN` (tournament ops)
- `MODERATOR` (team moderation)

You can do this with a one-time SQL or Prisma script.
