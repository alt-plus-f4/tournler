import type { ReactNode } from 'react';
import { AccessDenied } from '@/components/AccessDenied';
import { AdminPage, AdminHeader } from '@/components/admin/AdminPage';
import { getSettingsAccess } from './_lib/access';
import { SettingsNav } from './_components/SettingsNav';

/** Shared frame for /admin/settings/*: header and tabs. Each tab is its own page below. */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
	if (!(await getSettingsAccess())) return <AccessDenied resource='settings' />;
	return (
		<AdminPage>
			<AdminHeader title='Settings' subtitle='Launch controls, site-wide appearance, where badges show up, and which integrations this environment has configured.' />
			<div className='flex flex-col gap-5'>
				<SettingsNav />
				{children}
			</div>
		</AdminPage>
	);
}
