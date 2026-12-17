import { StatusPill } from '@/components/admin/AdminPage';
import type { IntegrationGroup } from '../_lib/integrations';
import { Section } from './settings-ui';

export function IntegrationsSettings({ integrations }: { integrations: IntegrationGroup[] }) {
	return (
		<Section id='integrations' title='Integrations' aside='Values are never shown, only whether each is set'>
			<div className='grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3'>
				{integrations.map((group) => {
					const set = group.checks.filter((c) => c.configured).length;
					const complete = set === group.checks.length;
					return (
						<div key={group.title} className='flex flex-col gap-3 rounded-lg border border-border bg-background p-4'>
							<div className='flex items-start justify-between gap-3'>
								<div className='min-w-0'>
									<strong className='text-sm text-white'>{group.title}</strong>
									<p className='mt-0.5 text-xs text-muted-foreground'>{group.description}</p>
								</div>
								<StatusPill tone={complete ? 'ready' : 'hold'}>
									{set}/{group.checks.length}
								</StatusPill>
							</div>
							<ul className='space-y-1.5 border-t border-border pt-3'>
								{group.checks.map((c) => (
									<li key={c.label} className='flex items-center justify-between gap-3 font-mono text-xs'>
										<span className='min-w-0 truncate'>{c.label}</span>
										<span className={c.configured ? 'text-signal-ready-text' : 'text-signal-live'}>{c.value ?? (c.configured ? 'set' : 'missing')}</span>
									</li>
								))}
							</ul>
						</div>
					);
				})}
			</div>
		</Section>
	);
}
