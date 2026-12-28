'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import Overview from './Overview';
import Participants from './Participants';
import Prizes from './Prizes';

// The data-driven tabs (each fetches its own data with SWR) are split out and only loaded when their
// tab is opened; Radix doesn't mount inactive tab panels, so the default Overview tab never pulls them in.
const tabLoading = () => <Skeleton className='mx-4 mt-6 h-64 rounded-md md:mx-8' />;
const Matches = dynamic(() => import('./Matches'), { loading: tabLoading });
const Bracket = dynamic(() => import('./Bracket'), { loading: tabLoading });
const PlayerStats = dynamic(() => import('./PlayerStats'), { loading: tabLoading });
const PredictionsLeaderboard = dynamic(() => import('./PredictionsLeaderboard'), { loading: tabLoading });
const Pickem = dynamic(() => import('./Pickem'), { loading: tabLoading });
import type { Podium, TournamentDetail } from './types';

const TABS = [
	{ value: 'overview', label: 'Overview' },
	{ value: 'participants', label: 'Participants' },
	{ value: 'prizes', label: 'Prizes' },
	{ value: 'matches', label: 'Matches' },
	{ value: 'bracket', label: 'Bracket' },
	{ value: 'stats', label: 'Stats' },
	{ value: 'pickem', label: 'Pick’em' },
	{ value: 'predictions', label: 'Predictions' },
] as const;

type TabValue = (typeof TABS)[number]['value'];

function isTab(value: string | null): value is TabValue {
	return TABS.some((t) => t.value === value);
}

interface TabMenuProps {
	tournament: TournamentDetail;
	podium: Podium | null;
}

/**
 * Radix tabs (roving focus + arrow keys + tab/tabpanel wiring). The open tab is local state, copied to
 * `?tab=` so deep links and coming back from a match page land on the same tab. The URL must not drive
 * it: a router refresh that is still loading when a tab is clicked makes Next put the old URL back,
 * which used to swallow the click. Each tab is also a real link, so a click before hydration (slow
 * phone) loads the page on that tab instead of doing nothing.
 */
export default function TabMenu({ tournament, podium }: TabMenuProps) {
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const param = searchParams.get('tab');
	const [activeTab, setTab] = useState<TabValue>(isTab(param) ? param : 'overview');

	const setActiveTab = (value: string) => {
		if (!isTab(value)) return;
		setTab(value);
		const params = new URLSearchParams(window.location.search);
		if (value === 'overview') params.delete('tab');
		else params.set('tab', value);
		const query = params.toString();
		window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname);
	};

	return (
		<Tabs value={activeTab} onValueChange={setActiveTab}>
			<div className='border-b border-border md:mx-4'>
				{/* Evenly spaced; from lg every tab fits without scrolling. Scrolls sideways if it has to; focus rings are inset so the overflow never clips them. */}
				<TabsList
					aria-label='Tournament sections'
					className='flex h-auto w-full justify-between gap-2 overflow-x-auto rounded-none bg-transparent px-0 py-2 [scrollbar-width:none] md:justify-start lg:gap-6 xl:gap-12 [&::-webkit-scrollbar]:hidden'
				>
					{TABS.map((tab) => (
						<TabsTrigger
							key={tab.value}
							value={tab.value}
							asChild
							className='shrink-0 whitespace-nowrap rounded-none border-b-2 border-transparent p-2 text-sm font-medium text-muted-foreground transition-colors hover:text-white focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=active]:border-white data-[state=active]:bg-transparent data-[state=active]:font-bold data-[state=active]:text-white data-[state=active]:shadow-none sm:text-base'
						>
							<a
								href={tab.value === 'overview' ? pathname : `${pathname}?tab=${tab.value}`}
								onClick={(event) => {
									// Let cmd/ctrl/shift-click open a new tab or window.
									if (event.metaKey || event.ctrlKey || event.shiftKey) return;
									event.preventDefault();
									setActiveTab(tab.value);
								}}
							>
								{tab.label}
							</a>
						</TabsTrigger>
					))}
				</TabsList>
			</div>
			<TabsContent value='overview' className='mt-0'>
				<Overview tournament={tournament} podium={podium} setActiveTab={setActiveTab} />
			</TabsContent>
			<TabsContent value='participants' className='mt-0'>
				<Participants tournament={tournament} />
			</TabsContent>
			<TabsContent value='prizes' className='mt-0'>
				<Prizes prizePool={tournament.prizePool} />
			</TabsContent>
			<TabsContent value='matches' className='mt-0'>
				<Matches tournament={tournament} />
			</TabsContent>
			<TabsContent value='bracket' className='mt-0'>
				<Bracket tournament={tournament} />
			</TabsContent>
			<TabsContent value='stats' className='mt-0'>
				<PlayerStats tournament={tournament} />
			</TabsContent>
			<TabsContent value='pickem' className='mt-0 px-4 py-6 md:px-8'>
				<Pickem slug={tournament.id} />
			</TabsContent>
			<TabsContent value='predictions' className='mt-0'>
				<PredictionsLeaderboard slug={tournament.id} />
			</TabsContent>
		</Tabs>
	);
}
