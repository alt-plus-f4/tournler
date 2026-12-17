import type { Metadata } from 'next';
import { DeleteSimulatedTournamentsButton } from '@/components/DeleteSimulatedTournamentsButton';
import { getSettingsAccess } from '../_lib/access';
import { Row, Section } from '../_components/settings-ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Danger zone' };

export default async function DangerSettingsPage() {
	const can = await getSettingsAccess();
	if (!can) return null;
	return (
		<Section id='danger' title='Danger zone' tone='danger'>
			<Row title='Simulated tournaments' description='Removes every tournament made with “Test data”, with its matches, teams and generated players.'>
				{can.tournaments ? <DeleteSimulatedTournamentsButton /> : <span className='text-sm text-muted-foreground'>Needs tournament management access.</span>}
			</Row>
		</Section>
	);
}
