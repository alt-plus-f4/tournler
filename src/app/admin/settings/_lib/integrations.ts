import 'server-only';
import { db } from '@/lib/db';

export interface IntegrationGroup {
	title: string;
	description: string;
	/** `value` replaces the default set / missing text (e.g. a count read from the database). */
	checks: { label: string; configured: boolean; value?: string }[];
}

function envConfigured(name: string): boolean {
	return Boolean(process.env[name]?.trim());
}

const check = (label: string) => ({ label, configured: envConfigured(label) });

/**
 * Which integrations this environment has configured. Values are never exposed, only whether each is set.
 * Game servers are registered in the database (Admin → Servers), not in the environment: the
 * environment only holds the key that seals their RCON passwords and the score-ingestion token.
 */
export async function buildIntegrationGroups(): Promise<IntegrationGroup[]> {
	const [servers, hosts] = await Promise.all([db.cs2Server.count(), db.serverHost.count()]).catch(() => [null, null] as const);
	return [
		{ title: 'Database', description: 'Primary Postgres connection.', checks: [check('DATABASE_URL')] },
		{
			title: 'Authentication',
			description: 'NextAuth session signing and magic-link email.',
			checks: ['NEXTAUTH_URL', 'NEXTAUTH_SECRET', 'EMAIL_SERVER_HOST', 'EMAIL_SERVER_PORT', 'EMAIL_FROM'].map(check),
		},
		{ title: 'Discord', description: 'Discord OAuth login and bot integration.', checks: ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID'].map(check) },
		{ title: 'Steam', description: 'Steam OpenID login.', checks: ['STEAM_API_KEY', 'STEAM_REDIRECT_URI'].map(check) },
		{ title: 'Storage', description: 'Avatar, team logo, and tournament banner uploads.', checks: [check('BLOB_READ_WRITE_TOKEN')] },
		{
			title: 'CS2 game servers',
			description: 'Servers and hosts are added on the Servers page; these keep their passwords sealed and let them report scores.',
			checks: [
				{ label: 'Registered servers', configured: Boolean(servers), value: servers === null ? 'unreadable' : String(servers) },
				{ label: 'Server hosts', configured: hosts !== null, value: hosts === null ? 'unreadable' : String(hosts) },
				check('SERVER_SECRET_KEY'),
				check('GAME_SERVER_TOKEN'),
			],
		},
		{ title: 'Cron / automation', description: 'External scheduler that auto-starts tournaments (see /api/tournaments/check-start).', checks: ['CRON_API_KEY', 'CRON_SECRET'].map(check) },
	];
}
