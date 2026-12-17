'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ExternalLink } from 'lucide-react';
import type { HomepageLayout } from '@prisma/client';
import { ThemePicker } from '@/components/ThemePicker';
import { HOME_LAYOUTS } from '@/lib/home/layouts';
import { readThemeCookie, type ThemeId } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { Row, Section, READ_ONLY_NOTE } from './settings-ui';
import { patch, useSettingSave } from './settings-controls';

export function AppearanceSettings({ initial, canEdit }: { initial: { defaultTheme: ThemeId; pageLayout: HomepageLayout }; canEdit: boolean }) {
	const [defaultTheme, setDefaultTheme] = useState<ThemeId>(initial.defaultTheme);
	const [pageLayout, setPageLayout] = useState<HomepageLayout>(initial.pageLayout);
	const { saving, save } = useSettingSave();

	const chooseTheme = (next: ThemeId | null) => {
		if (!next || next === defaultTheme) return;
		const previous = defaultTheme;
		setDefaultTheme(next);
		void save(
			'theme',
			async () => {
				await patch('/api/admin/site-settings', { defaultTheme: next });
				// Preview it right away unless this admin picked a personal theme.
				document.documentElement.dataset.siteTheme = next;
				if (!readThemeCookie(document.cookie)) document.documentElement.setAttribute('data-theme', next);
			},
			() => setDefaultTheme(previous),
			'Default theme saved',
		);
	};

	const chooseLayout = (next: HomepageLayout) => {
		if (next === pageLayout) return;
		const previous = pageLayout;
		setPageLayout(next);
		void save(
			'layout',
			() => patch('/api/admin/homepage-settings', { pageLayout: next }),
			() => setPageLayout(previous),
			'Homepage layout saved',
		);
	};

	return (
		<Section id='appearance' title='Appearance' aside={canEdit ? 'Players can pick their own theme on their profile' : READ_ONLY_NOTE}>
			<Row title='Default theme' description='Black and white by default. Game hubs keep their tint: yellow for CS2, blue for League.'>
				<ThemePicker name='site-theme' label='Default theme' value={defaultTheme} onChange={chooseTheme} disabled={!canEdit || saving === 'theme'} />
			</Row>
			<Row title='Homepage layout' description='The original stays available next to the redesigns. Preview any of them before switching.'>
				<div role='radiogroup' aria-label='Homepage layout' className='grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3'>
					{HOME_LAYOUTS.map((layout) => {
						const checked = layout.value === pageLayout;
						return (
							<div key={layout.value} className={cn('flex flex-col gap-1.5 rounded-lg border p-2.5 transition-colors', checked ? 'border-white' : 'border-border hover:border-neutral-600')}>
								<label className={cn('flex cursor-pointer flex-col gap-1.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', (!canEdit || saving === 'layout') && 'cursor-not-allowed')}>
									<input type='radio' name='home-layout' className='sr-only' checked={checked} disabled={!canEdit || saving === 'layout'} onChange={() => chooseLayout(layout.value)} />
									<span aria-hidden className='h-14 rounded bg-background bg-[repeating-linear-gradient(0deg,hsl(var(--border))_0_6px,transparent_6px_12px)]' />
									<span className='flex items-center justify-between gap-2'>
										<strong className='text-[13px] text-white'>{layout.label}</strong>
										{checked && <Check className='h-4 w-4 text-white' aria-hidden />}
									</span>
									<span className='text-xs leading-snug text-muted-foreground'>{layout.description}</span>
								</label>
								<Link href={`/home-preview/${layout.value.toLowerCase()}`} target='_blank' className='inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:text-white'>
									Preview <ExternalLink className='h-3 w-3' aria-hidden />
								</Link>
							</div>
						);
					})}
				</div>
			</Row>
		</Section>
	);
}
