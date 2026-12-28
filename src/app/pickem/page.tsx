import type { Metadata } from 'next';
import Link from 'next/link';
import { GameTag } from '@/components/games/GameMark';
import Pickem from '@/components/tournament-tabs/Pickem';
import { listPickemTournaments, type PickemTournament } from '@/lib/pickem/list';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
	title: 'Pick’em',
	description: 'Predict the Swiss stage and the playoffs, and climb the leaderboard.',
};

// Which pick'em is open depends on the clock; always render per request.
export const dynamic = 'force-dynamic';

function stateLabel(t: PickemTournament): string {
	if (t.status === 'COMPLETED') return 'Finished';
	if (t.phase === 'open') return 'Open';
	if (t.phase === 'locked') return 'Locked';
	return 'Not open yet';
}

export default async function PickemPage({ searchParams }: { searchParams: Promise<{ tournament?: string | string[] }> }) {
	const [{ tournament }, tournaments] = await Promise.all([searchParams, listPickemTournaments()]);
	const selected = tournaments.find((t) => t.ids.some((id) => String(id) === tournament)) ?? tournaments[0];

	// A link to one stage opens that stage; otherwise the one that matters now.
	const stage = selected?.ids.find((id) => String(id) === tournament) ?? selected?.id;

	return (
		<div className='mx-auto my-8 w-full px-4 sm:w-[78%] sm:px-0'>
			<h1 className='mb-6 text-5xl font-black uppercase leading-none md:text-7xl'>Pick’em</h1>

			{!selected ? (
				<p className='rounded-lg border border-dashed border-border px-4 py-12 text-center text-sm text-muted-foreground'>
					No pick’em right now. It opens here before a tournament’s Swiss stage or playoffs.
				</p>
			) : (
				<>
					<nav aria-label='Pick’em tournaments' className='mb-8 flex gap-2 overflow-x-auto p-0.5'>
						{tournaments.map((t) => {
							const active = t.id === selected.id;
							return (
								<Link
									key={t.id}
									href={`/pickem?tournament=${t.id}`}
									aria-current={active ? 'page' : undefined}
									className={cn(
										'flex shrink-0 items-center gap-3 rounded-md border px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
										active ? 'border-white bg-white/10' : 'border-border bg-black hover:bg-white/5',
									)}
								>
									<GameTag game={t.game} />
									<span>
										<span className='block max-w-[16rem] truncate text-sm font-bold text-white'>{t.name}</span>
										<span className={cn('block text-xs', t.phase === 'open' && t.status !== 'COMPLETED' ? 'text-signal-ready' : 'text-muted-foreground')}>{stateLabel(t)}</span>
									</span>
								</Link>
							);
						})}
					</nav>
					{/* Keyed: the board keeps unsaved picks in state, which must not carry over to another tournament. */}
					<Pickem key={stage} slug={stage!} />
					<Link href={`/tournaments/${stage}`} className='mt-8 inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-white'>
						Go to the tournament
					</Link>
				</>
			)}
		</div>
	);
}
