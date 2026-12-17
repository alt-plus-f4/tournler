#!/usr/bin/env node
/**
 * Clears demo/mock content so the database is ready for production. Take a dump first
 * (scripts/db-export.mjs). Dry run by default — prints what would go; pass --yes to delete.
 *
 *   node --env-file=.env scripts/db-clear-mock.mjs          # dry run
 *   node --env-file=.env scripts/db-clear-mock.mjs --yes    # delete
 *
 * Kept: staff accounts (any role other than USER) with their linked Discord/Steam/Riot/OAuth rows,
 * badge definitions, site settings, homepage layout choice, and the game-server registry
 * (server_hosts / cs2_servers — infrastructure, not content).
 *
 * Removed: every tournament, team, invitation, match (and its maps, veto, events, stats, servers,
 * participants, draft picks, predictions, pick'ems), news post + comment, forum thread/reply/vote,
 * activity-feed item, friendship, ban, sessions and magic-link tokens, every non-staff user, and
 * the homepage rewatch override (falls back to the built-in default VOD).
 */
import { PrismaClient } from '@prisma/client';

const apply = process.argv.includes('--yes');
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL / DIRECT_URL is not set. Run with: node --env-file=.env scripts/db-clear-mock.mjs');
	process.exit(1);
}
const db = new PrismaClient({ datasources: { db: { url } } });

// Tables wiped completely, children before parents (relationMode = "prisma": no DB cascades).
const WIPE = [
	'pickem_picks',
	'pickem_events',
	'team_slot_availability',
	'tournament_time_slots',
	'activity_items',
	'predictions',
	'match_events',
	'match_map_actions',
	'match_maps',
	'match_draft_picks',
	'match_participants',
	'player_match_stats',
	'game_servers',
	'matches',
	'cs2_team_invitations',
	'_TeamMembers',
	'cs2_teams',
	'Cs2Tournament',
	'news_comments',
	'news_posts',
	'forum_votes',
	'forum_replies',
	'forum_threads',
	'friend_requests',
	'friendships',
	'user_bans',
	'Session',
	'VerificationToken',
];

try {
	const tables = new Set((await db.$queryRawUnsafe(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)).map((t) => t.table_name));
	const wipe = WIPE.filter((t) => tables.has(t));
	const staff = await db.$queryRawUnsafe(`SELECT id, role FROM "User" WHERE role <> 'USER'`);
	const staffIds = staff.map((s) => s.id);
	if (staffIds.length === 0) {
		console.error('No staff (non-USER) account found — refusing to delete every user, you would lock yourself out of /admin.');
		process.exit(1);
	}

	const count = async (sql, ...p) => Number((await db.$queryRawUnsafe(sql, ...p))[0].n);
	console.log(apply ? 'DELETING:' : 'Dry run — would delete:');
	for (const t of wipe) console.log(`  ${t.padEnd(26)} ${String(await count(`SELECT COUNT(*) AS n FROM "${t}"`)).padStart(6)} rows`);
	const notStaff = `NOT (id::text = ANY($1::text[]))`;
	const notStaffUser = `NOT (user_id::text = ANY($1::text[]))`;
	console.log(`  ${'User (non-staff)'.padEnd(26)} ${String(await count(`SELECT COUNT(*) AS n FROM "User" WHERE ${notStaff}`, staffIds)).padStart(6)} rows`);
	console.log(`Keeping ${staff.length} staff account(s): ${staff.map((s) => s.role).join(', ')}`);

	if (!apply) {
		console.log('\nNothing deleted. Re-run with --yes to apply.');
		process.exit(0);
	}

	await db.$transaction(
		async (tx) => {
			for (const t of wipe) await tx.$executeRawUnsafe(`DELETE FROM "${t}"`);
			// Per-user rows of the users about to go (column names as mapped in schema.prisma).
			await tx.$executeRawUnsafe(`DELETE FROM "user_badges" WHERE ${notStaffUser}`, staffIds);
			await tx.$executeRawUnsafe(`DELETE FROM "Account" WHERE ${notStaffUser}`, staffIds);
			await tx.$executeRawUnsafe(`DELETE FROM "DiscordAccount" WHERE ${notStaffUser}`, staffIds);
			await tx.$executeRawUnsafe(`DELETE FROM "SteamAccount" WHERE ${notStaffUser}`, staffIds);
			if (tables.has('riot_accounts')) await tx.$executeRawUnsafe(`DELETE FROM "riot_accounts" WHERE ${notStaffUser}`, staffIds);
			await tx.$executeRawUnsafe(`DELETE FROM "User" WHERE ${notStaff}`, staffIds);
			await tx.$executeRawUnsafe(
				`UPDATE "homepage_settings" SET rewatch_video_id = NULL, rewatch_title = NULL, rewatch_team_a = NULL, rewatch_team_b = NULL, rewatch_team_a_logo = NULL, rewatch_team_b_logo = NULL`,
			);
		},
		{ timeout: 120_000, maxWait: 20_000 },
	);
	console.log('\nMock data cleared.');
} finally {
	await db.$disconnect();
}
