import { AuthModal } from '@/components/AuthModal';
import SignIn from '@/components/SignIn';
import { loadSignInStats } from '@/lib/sign-in-stats';
import { getSiteSettings } from '@/lib/site-settings';

export default async function Page() {
	const [stats, { loginsEnabled, userRegistrationEnabled }] = await Promise.all([loadSignInStats(), getSiteSettings()]);
	return (
		<AuthModal title='Sign in to Tournler' wide>
			<SignIn headingAs='h2' variant='modal' stats={stats} access={{ loginsEnabled, userRegistrationEnabled }} />
		</AuthModal>
	);
}
