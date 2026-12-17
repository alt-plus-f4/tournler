import type { Metadata } from 'next';
import { getSettingsAccess } from '../_lib/access';
import { buildIntegrationGroups } from '../_lib/integrations';
import { IntegrationsSettings } from '../_components/IntegrationsSettings';

// Reads the server's environment and server registry; must not be frozen at build time.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Integrations' };

export default async function IntegrationsSettingsPage() {
	if (!(await getSettingsAccess())) return null;
	return <IntegrationsSettings integrations={await buildIntegrationGroups()} />;
}
