import type { Metadata } from 'next';
import Link from 'next/link';
import { GameTag } from '@/components/games/GameMark';
import Pickem from '@/components/tournament-tabs/Pickem';
import { listPickemTournaments, type PickemTournament } from '@/lib/pickem/list';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
	title: 'Pick’em',
	description: 'Predict the playoff bracket from the quarter-finals to the final and climb the leaderboard.',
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
	const selected = tournaments.find((t) => String(t.id) === tournament) ?? tournaments[0];

	return (
		<div className='mx-auto my-8 w-full px-4 sm:w-[78%] sm:px-0'>
			<div className='mb-8'>
				<p className='mb-2 text-xs font-bold uppercase tracking-[0.2em] text-muted-foreground'>Playoff bracket</p>
				<h1 className='text-3xl font-black uppercase tracking-wide md:text-5xl'>Pick’em</h1>
			</div>

			{!selected ? (
				<p className='rounded-lg border border-dashed border-border px-4 py-12 text-center text-sm text-muted-foreground'>
					No pick’em right now. It opens here when a single-elimination tournament reaches its playoffs.
				</p>
			) : (
				<>
					<nav aria-label='Pick’em tournaments' className='mb-4 flex gap-2 overflow-x-auto p-0.5'>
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
					<div className='rounded-lg border border-border'>
						{/* Keyed: the board keeps unsaved picks in state, which must not carry over to another tournament. */}
						<Pickem key={selected.id} slug={selected.id} />
					</div>
					<Link href={`/tournaments/${selected.id}`} className='mt-4 inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-white'>
						Go to {selected.name}
					</Link>
				</>
			)}
		</div>
	);
}
