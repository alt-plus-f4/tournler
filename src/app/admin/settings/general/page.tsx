import type { Metadata } from 'next';
import { getSettingsAccess } from '../_lib/access';
import { GeneralSettings } from '../_components/GeneralSettings';

// Reports the server's runtime environment; must not be frozen at build time.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'General settings' };

export default async function GeneralSettingsPage() {
	if (!(await getSettingsAccess())) return null;
	return (
		<GeneralSettings
			general={{
				environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? 'unknown',
				siteUrl: process.env.NEXTAUTH_URL?.trim() || null,
				signIn: [
					{ label: 'Email magic link', enabled: Boolean(process.env.EMAIL_SERVER_HOST?.trim() && process.env.EMAIL_FROM?.trim()) },
					{ label: 'Discord', enabled: Boolean(process.env.DISCORD_CLIENT_ID?.trim() && process.env.DISCORD_CLIENT_SECRET?.trim()) },
					{ label: 'Steam', enabled: Boolean(process.env.STEAM_API_KEY?.trim()) },
				],
			}}
		/>
	);
}
