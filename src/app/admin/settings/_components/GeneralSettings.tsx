import { ExternalLink } from 'lucide-react';
import { StatusPill } from '@/components/admin/AdminPage';
import { BUILD_INFO } from '@/lib/build-info';
import { Row, Section } from './settings-ui';

export interface GeneralSettingsView {
	environment: string;
	siteUrl: string | null;
	signIn: { label: string; enabled: boolean }[];
}

/** Version, commit (linked), its message, branch and build time, from BUILD_INFO. */
function BuildDetails() {
	const { version, commit, shortCommit, message, branch, commitUrl, builtAt } = BUILD_INFO;
	if (!commit && !version) return <StatusPill tone='hold'>Unknown</StatusPill>;
	const built = builtAt ? new Date(builtAt) : null;
	return (
		<div className='flex flex-col gap-1.5 text-sm'>
			<div className='flex flex-wrap items-center gap-2'>
				{version && <span className='font-semibold text-white'>v{version}</span>}
				{shortCommit &&
					(commitUrl ? (
						<a href={commitUrl} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 font-mono text-white underline-offset-4 hover:underline'>
							{shortCommit}
							<ExternalLink className='h-3 w-3' aria-hidden />
						</a>
					) : (
						<span className='font-mono text-white'>{shortCommit}</span>
					))}
				{branch && <StatusPill tone='line'>{branch}</StatusPill>}
			</div>
			{message && <p className='break-words text-muted-foreground'>{message}</p>}
			{built && !Number.isNaN(built.getTime()) && (
				<p className='text-xs text-muted-foreground'>
					Built {/* Server and browser format in different time zones; the browser's version wins. */}
					<time dateTime={builtAt} suppressHydrationWarning>
						{built.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
					</time>
				</p>
			)}
		</div>
	);
}

export function GeneralSettings({ general }: { general: GeneralSettingsView }) {
	return (
		<Section id='general' title='General' aside='Read from the server environment'>
			<Row title='Environment' description='Where this deployment runs.'>
				<span className='font-mono text-sm'>{general.environment}</span>
			</Row>
			<Row title='Version' description='The running build: package version and the commit it was built from.'>
				<BuildDetails />
			</Row>
			<Row title='Site URL' description='Used in sign-in emails and OAuth callbacks (NEXTAUTH_URL).'>
				{general.siteUrl ? <span className='break-all font-mono text-sm'>{general.siteUrl}</span> : <StatusPill tone='hold'>Not set</StatusPill>}
			</Row>
			<Row title='Sign-in methods' description='Players can sign in with whichever of these are configured.'>
				<div className='flex flex-wrap gap-2'>
					{general.signIn.map((m) => (
						<StatusPill key={m.label} tone={m.enabled ? 'ready' : 'line'}>
							{m.label} {m.enabled ? 'on' : 'off'}
						</StatusPill>
					))}
				</div>
			</Row>
		</Section>
	);
}
