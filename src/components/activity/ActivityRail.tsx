'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronLeft, ChevronRight, MessageSquareText, Newspaper, Play } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { segmentedButton, segmentedGroup } from '@/components/admin/AdminPage';
import { cn } from '@/lib/utils';
import type { ActivityCard, ActivityCardKind } from '@/lib/activity/feed';
import { ShortsIcon, TikTokIcon } from './PlatformIcons';

const KIND_META: Record<ActivityCardKind, { label: string; Icon: (p: { className?: string }) => React.ReactNode; platform: string }> = {
	TIKTOK: { label: 'TikTok', Icon: TikTokIcon, platform: 'TikTok' },
	YOUTUBE_SHORT: { label: 'Shorts', Icon: ShortsIcon, platform: 'YouTube' },
	POST: { label: 'Post', Icon: MessageSquareText, platform: 'the original post' },
	NEWS: { label: 'News', Icon: Newspaper, platform: '' },
};

const FILTERS = [
	{ value: 'all', label: 'All' },
	{ value: 'video', label: 'Videos' },
	{ value: 'post', label: 'Posts' },
] as const;
type Filter = (typeof FILTERS)[number]['value'];

const isVideo = (k: ActivityCardKind) => k === 'TIKTOK' || k === 'YOUTUBE_SHORT';
// Fixed locale + UTC: identical on the server render and in the browser.
const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * "Latest activity": a horizontally scrolling rail of TikToks, YouTube Shorts, posts and news —
 * LinkedIn's profile Activity strip in the Broadcast Booth's clothes. Videos play in place in a
 * vertical player; posts and news open their page.
 */
export function ActivityRail({ cards, title = 'Latest activity', headingId = 'latest-activity', action }: { cards: ActivityCard[]; title?: string; headingId?: string; action?: React.ReactNode }) {
	const [filter, setFilter] = useState<Filter>('all');
	const [playing, setPlaying] = useState<ActivityCard | null>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const [edges, setEdges] = useState({ start: true, end: true });

	const shown = cards.filter((c) => filter === 'all' || (filter === 'video' ? isVideo(c.kind) : !isVideo(c.kind)));
	const hasVideos = cards.some((c) => isVideo(c.kind));
	const hasPosts = cards.some((c) => !isVideo(c.kind));

	const measure = useCallback(() => {
		const el = scroller.current;
		if (!el) return;
		setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
	}, []);

	useEffect(() => {
		measure();
		const el = scroller.current;
		if (!el) return;
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	}, [measure, shown.length]);

	const page = (dir: 1 | -1) => {
		const el = scroller.current;
		if (!el) return;
		el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 220), behavior: 'smooth' });
	};

	return (
		<section aria-labelledby={headingId} className='min-w-0'>
			<div className='mb-4 flex flex-wrap items-center justify-between gap-3'>
				<div className='flex items-center gap-4'>
					<h2 id={headingId} className='text-2xl font-bold tracking-tight'>
						{title}
					</h2>
					{hasVideos && hasPosts && (
						<div role='group' aria-label='Show' className={segmentedGroup}>
							{FILTERS.map((f) => (
								<button
									key={f.value}
									type='button'
									aria-pressed={filter === f.value}
									onClick={() => {
										setFilter(f.value);
										scroller.current?.scrollTo({ left: 0 });
									}}
									className={cn(segmentedButton(filter === f.value), 'h-7 px-2.5 text-[11px]')}
								>
									{f.label}
								</button>
							))}
						</div>
					)}
				</div>
				<div className='flex items-center gap-2'>
					{action}
					<button
						type='button'
						onClick={() => page(-1)}
						disabled={edges.start}
						aria-label='Scroll back'
						className='grid h-8 w-8 place-items-center rounded-md border border-border text-white transition-colors hover:border-neutral-500 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30'
					>
						<ChevronLeft className='h-4 w-4' aria-hidden />
					</button>
					<button
						type='button'
						onClick={() => page(1)}
						disabled={edges.end}
						aria-label='Scroll forward'
						className='grid h-8 w-8 place-items-center rounded-md border border-border text-white transition-colors hover:border-neutral-500 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-30'
					>
						<ChevronRight className='h-4 w-4' aria-hidden />
					</button>
				</div>
			</div>

			<div className='relative'>
				<div
					ref={scroller}
					onScroll={measure}
					role='list'
					className='-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-1 px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
				>
					{shown.map((card) => (
						<div key={card.key} role='listitem' className='w-[46%] shrink-0 snap-start sm:w-[200px] lg:w-[212px]'>
							<ActivityCardView card={card} onPlay={setPlaying} />
						</div>
					))}
				</div>
				{/* Edge fades say "there's more" without a scrollbar; they follow the scroll position. */}
				<div
					aria-hidden
					className={cn(
						'pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-background to-transparent transition-opacity duration-200',
						edges.start ? 'opacity-0' : 'opacity-100',
					)}
				/>
				<div
					aria-hidden
					className={cn('pointer-events-none absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-background to-transparent transition-opacity duration-200', edges.end ? 'opacity-0' : 'opacity-100')}
				/>
			</div>

			<Dialog open={playing !== null} onOpenChange={(o) => !o && setPlaying(null)}>
				<DialogContent className='w-auto max-w-[calc(100vw-2rem)] gap-0 overflow-hidden border-border bg-black p-0 sm:max-w-none'>
					{playing && (
						<>
							<div className='relative aspect-[9/16] h-[min(78vh,720px)] max-w-[calc(100vw-2rem)] bg-black'>
								<iframe
									src={playing.embed ?? undefined}
									title={playing.title}
									className='absolute inset-0 h-full w-full'
									allow='autoplay; encrypted-media; picture-in-picture; fullscreen'
									allowFullScreen
									referrerPolicy='strict-origin-when-cross-origin'
								/>
							</div>
							<div className='flex items-start gap-3 border-t border-border p-3.5' style={{ maxWidth: 'min(calc(78vh * 9 / 16), 405px)' }}>
								<div className='min-w-0 flex-1'>
									<DialogTitle className='line-clamp-2 text-sm font-medium leading-snug'>{playing.title}</DialogTitle>
									<DialogDescription className='mt-1 text-xs text-muted-foreground'>{[playing.author, dateFmt.format(new Date(playing.publishedAt))].filter(Boolean).join(' · ')}</DialogDescription>
								</div>
								<a
									href={playing.href}
									target='_blank'
									rel='noopener noreferrer'
									className='inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-white underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
								>
									{KIND_META[playing.kind].platform} <ArrowUpRight className='h-3.5 w-3.5' aria-hidden />
								</a>
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>
		</section>
	);
}

function ActivityCardView({ card, onPlay }: { card: ActivityCard; onPlay: (c: ActivityCard) => void }) {
	const meta = KIND_META[card.kind];
	const video = isVideo(card.kind) && card.embed !== null;
	const [imgFailed, setImgFailed] = useState(false);
	const showImage = card.thumbnailUrl && !imgFailed;

	const media = (
		<span className='relative block aspect-[4/5] overflow-hidden rounded-md border border-border bg-neutral-900 transition-colors duration-200 group-hover:border-neutral-500'>
			{showImage ? (
				// eslint-disable-next-line @next/next/no-img-element -- third-party CDNs (TikTok, ytimg) aren't in the optimizer allowlist, and TikTok's URLs are signed
				<img
					src={card.thumbnailUrl!}
					alt=''
					loading='lazy'
					decoding='async'
					referrerPolicy='no-referrer'
					onError={() => setImgFailed(true)}
					className='absolute inset-0 h-full w-full object-cover brightness-[0.85] transition-[filter,transform] duration-300 ease-out group-hover:scale-[1.03] group-hover:brightness-100 motion-reduce:transition-none'
				/>
			) : (
				// Text-only post: the caption IS the card, set large on the panel, like a LinkedIn text post.
				<span className='absolute inset-0 flex flex-col justify-end bg-gradient-to-b from-neutral-900 to-black p-3.5 pt-10'>
					<span className='line-clamp-6 text-[15px] font-bold leading-snug text-white'>{card.title}</span>
				</span>
			)}
			{showImage && <span aria-hidden className='absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/80 to-transparent' />}
			<span className='absolute left-2 top-2 inline-flex items-center gap-1 rounded-sm bg-black/75 px-1.5 py-1 text-[10px] font-bold uppercase leading-none tracking-[0.1em] text-white backdrop-blur-sm'>
				<meta.Icon className='h-3 w-3' />
				{meta.label}
			</span>
			{video && (
				<span aria-hidden className='absolute inset-0 grid place-items-center'>
					<span className='grid h-11 w-11 place-items-center rounded-full bg-white/90 text-black shadow-[0_6px_20px_-4px_rgba(0,0,0,0.6)] transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:transition-none'>
						<Play className='ml-0.5 h-5 w-5' fill='currentColor' />
					</span>
				</span>
			)}
		</span>
	);

	const body = (
		<span className='mt-2.5 block'>
			{showImage && <span className='line-clamp-2 text-sm font-medium leading-snug text-white group-hover:underline group-hover:underline-offset-4'>{card.title}</span>}
			<span className='mt-1 flex items-center gap-1.5 text-xs text-muted-foreground'>
				{card.author && <span className='min-w-0 truncate'>{card.author}</span>}
				{card.author && <span aria-hidden>·</span>}
				<span className='shrink-0 font-mono tabular-nums'>{dateFmt.format(new Date(card.publishedAt))}</span>
			</span>
		</span>
	);

	const cls = 'group block w-full rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

	if (video) {
		return (
			<button type='button' onClick={() => onPlay(card)} className={cls} aria-label={`Play ${meta.label}: ${card.title}`}>
				{media}
				{body}
			</button>
		);
	}
	if (card.internal) {
		return (
			<Link href={card.href} className={cls}>
				{media}
				{body}
			</Link>
		);
	}
	return (
		<a href={card.href} target='_blank' rel='noopener noreferrer' className={cls}>
			{media}
			{body}
		</a>
	);
}
