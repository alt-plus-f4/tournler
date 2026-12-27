'use client';

import { useState } from 'react';
import { PlayoffsStage } from '@/components/pickem/PlayoffsStage';
import { display, usePickemBoard } from '@/components/pickem/shared';
import { SwissStage } from '@/components/pickem/SwissStage';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { pickableMatches } from '@/lib/pickem/bracket';
import type { PickemStage } from '@/lib/pickem/data';
import { swissPickCount } from '@/lib/pickem/swiss';
import { cn } from '@/lib/utils';

const STAGE_NAME = { swiss: 'Swiss stage', playoffs: 'Playoffs' } as const;

/**
 * Pick'em for a tournament: its Swiss stage, its playoffs, or both as tabs when staff linked the two
 * (/admin/tournaments/[id]). `slug` is the tournament id and decides which stage opens first.
 */
export default function Pickem({ slug }: { slug: number }) {
	const { data } = usePickemBoard(slug);
	const [stage, setStage] = useState(slug);
	const stages = data?.stages ?? [];
	if (stages.length < 2) return <Stage tournamentId={slug} />;

	return (
		<Tabs value={String(stage)} onValueChange={(value) => setStage(Number(value))} className='space-y-8'>
			<TabsList aria-label='Pick’em stage' className='grid h-auto grid-cols-2 rounded-none border border-neutral-500 bg-transparent p-0'>
				{stages.map((s) => (
					<StageTab key={s.tournamentId} stage={s} />
				))}
			</TabsList>
			{stages.map((s) => (
				// Both stay mounted, so picks you haven't saved survive a look at the other stage.
				<TabsContent key={s.tournamentId} value={String(s.tournamentId)} forceMount className='mt-0 data-[state=inactive]:hidden'>
					<Stage tournamentId={s.tournamentId} />
				</TabsContent>
			))}
		</Tabs>
	);
}

function StageTab({ stage }: { stage: PickemStage }) {
	const { data } = usePickemBoard(stage.tournamentId);
	let note = '…';
	if (data) {
		const total = data.swiss ? swissPickCount(data.swiss.rules) : pickableMatches(data.rounds).length;
		const made = Object.keys(data.swiss ? data.mySwissPicks : data.myPicks).length;
		if (data.phase === 'not_started') note = data.finished ? 'Finished' : 'Not open yet';
		else if (data.phase === 'locked') note = data.finished ? 'Finished' : 'Locked';
		else note = data.signedIn ? `${made} of ${total} saved` : 'Open';
	}
	return (
		<TabsTrigger
			value={String(stage.tournamentId)}
			className='flex h-auto min-h-[4.5rem] min-w-0 flex-col items-start justify-center gap-1 whitespace-normal rounded-none px-4 py-3 text-left text-white hover:bg-white/10 data-[state=active]:bg-white data-[state=active]:text-black data-[state=active]:shadow-none sm:px-6'
		>
			<span className={cn(display, 'text-xl sm:text-3xl')}>{STAGE_NAME[stage.kind]}</span>
			<span className='text-sm font-normal'>{note}</span>
		</TabsTrigger>
	);
}

function Stage({ tournamentId }: { tournamentId: number }) {
	const { data, error, url, mutate } = usePickemBoard(tournamentId);

	const message = (text: string) => <p className='py-10 text-center text-muted-foreground'>{text}</p>;
	// A failed refresh keeps showing the board that is already there.
	if (!data) return message(error ? 'Pick’em failed to load.' : 'Loading pick’em…');
	if (data.finished && data.phase === 'not_started') return message('No pick’em ran for this tournament.');
	if (!data.supported) return message('Pick’em runs on Swiss stages and single-elimination playoffs. This tournament uses another format.');
	if (data.kind === 'playoffs') return <PlayoffsStage board={data} url={url} mutate={mutate} />;
	if (!data.swiss) return message('The teams appear here once enough have signed up.');
	return <SwissStage board={data} swiss={data.swiss} url={url} mutate={mutate} />;
}
