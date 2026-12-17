import type { Metadata } from 'next';
import { db } from '@/lib/db';
import { getSettingsAccess, getSiteSettingsRow } from '../_lib/access';
import { LaunchSettings } from '../_components/LaunchSettings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Launch settings' };

export default async function LaunchSettingsPage() {
	const can = await getSettingsAccess();
	if (!can) return null;
	const [site, teamCount] = await Promise.all([getSiteSettingsRow(), db.cs2Team.count()]);
	return (
		<LaunchSettings
			canEdit={can.content}
			teamCount={teamCount}
			initial={{
				siteOpen: site?.siteOpen ?? true,
				launchAt: site?.launchAt?.toISOString() ?? null,
				loginsEnabled: site?.loginsEnabled ?? true,
				userRegistrationEnabled: site?.userRegistrationEnabled ?? true,
				teamRegistrationEnabled: site?.teamRegistrationEnabled ?? true,
				teamLimit: site?.teamLimit ?? null,
			}}
		/>
	);
}
