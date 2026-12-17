import type { Metadata } from 'next';
import { ComingSoon } from '@/app/_components/coming-soon/ComingSoon';
import { getSiteSettings } from '@/lib/site-settings';

export const metadata: Metadata = { title: 'Coming soon' };

// While the site is closed (Admin → Settings → Launch), src/proxy.ts rewrites every public page
// here, keeping the visitor's URL. Settings come from the data cache, which any SiteSettings write
// flushes, so a new countdown shows up without a redeploy.
export default async function Page() {
	const { launchAt, loginsEnabled } = await getSiteSettings();
	return <ComingSoon launchAt={launchAt} loginsEnabled={loginsEnabled} />;
}
