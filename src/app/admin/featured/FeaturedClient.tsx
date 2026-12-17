'use client';

import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { AdminPage, AdminHeader, AdminPanel, AdminEmpty } from '@/components/admin/AdminPage';
import { useToast } from '@/lib/hooks/use-toast';
import dynamic from 'next/dynamic';
import type { NewsPostDefinition } from '@/components/EditNewsDialog';
import { useLatched } from '@/lib/hooks/use-latched';

// The news editor dialog is only fetched once an admin first opens it.
const EditNewsDialog = dynamic(() => import('@/components/EditNewsDialog'));
import { Tournament } from '@/types/types';
import { HOME_LAYOUTS, parseHomepageLayout, type HomepageLayoutValue } from '@/lib/home/layouts';
import { DEFAULT_REWATCH, parseRewatchSource } from '@/components/home/rewatch-config';

const REWATCH_KEYS = ['rewatchVideoId', 'rewatchTitle', 'rewatchTeamA', 'rewatchTeamALogo', 'rewatchTeamB', 'rewatchTeamBLogo'] as const;
type RewatchKey = (typeof REWATCH_KEYS)[number];
type RewatchDraft = Record<RewatchKey, string> & { rewatchProvider: 'YOUTUBE' | 'TWITCH' };

interface HomepageSettings extends Partial<Record<RewatchKey, string | null>> {
	featuredSource: 'TOURNAMENTS' | 'NEWS' | 'MIXED';
	featuredLayout: 'GRID' | 'CAROUSEL';
	pageLayout?: HomepageLayoutValue;
	showForumPosts?: boolean;
	showLiveMatches?: boolean;
	rewatchProvider?: 'YOUTUBE' | 'TWITCH';
}

const REWATCH_FIELDS: { key: RewatchKey; label: string; placeholder: (provider: 'YOUTUBE' | 'TWITCH') => string; mono?: boolean }[] = [
	{ key: 'rewatchVideoId', label: 'Video / channel', placeholder: (provider) => (provider === 'TWITCH' ? 'https://twitch.tv/<channel>' : `https://youtu.be/${DEFAULT_REWATCH.videoId}`), mono: true },
	{ key: 'rewatchTitle', label: 'Title', placeholder: () => DEFAULT_REWATCH.title },
	{ key: 'rewatchTeamA', label: 'Team A name', placeholder: () => DEFAULT_REWATCH.teamA },
	{ key: 'rewatchTeamALogo', label: 'Team A logo URL', placeholder: () => 'https://…', mono: true },
	{ key: 'rewatchTeamB', label: 'Team B name', placeholder: () => DEFAULT_REWATCH.teamB },
	{ key: 'rewatchTeamBLogo', label: 'Team B logo URL', placeholder: () => 'https://…', mono: true },
];

const toDraft = (settings: HomepageSettings): RewatchDraft =>
	({
		...Object.fromEntries(REWATCH_KEYS.map((key) => [key, settings[key] ?? ''])),
		rewatchProvider: settings.rewatchProvider ?? 'YOUTUBE',
	}) as RewatchDraft;

const Block = ({ className }: { className: string }) => <div className={`rounded-[2px] bg-white/15 ${className}`} />;

/** Abstract grayscale wireframes, one per homepage layout. */
function LayoutThumb({ layout }: { layout: HomepageLayoutValue }) {
	switch (layout) {
		case 'CLASSIC':
			return (
				<div className='flex h-full gap-1.5'>
					<div className='flex flex-1 flex-col gap-1.5'>
						<Block className='h-[55%] bg-white/30' />
						<div className='flex flex-1 gap-1.5'>
							<Block className='flex-1' />
							<Block className='flex-1' />
						</div>
					</div>
					<div className='flex w-[28%] flex-col gap-1.5'>
						<Block className='flex-1' />
						<Block className='flex-1' />
						<Block className='flex-1' />
					</div>
				</div>
			);
		case 'SEASON':
			return (
				<div className='flex h-full flex-col gap-1.5'>
					<Block className='h-[34%] bg-white/30' />
					<div className='flex flex-1 gap-1.5'>
						<Block className='w-[34%]' />
						<div className='flex flex-1 flex-col gap-1'>
							<Block className='flex-1' />
							<Block className='flex-1' />
							<Block className='flex-1' />
						</div>
					</div>
				</div>
			);
		case 'DOORS':
			return (
				<div className='flex h-full flex-col gap-1.5'>
					<Block className='h-[18%]' />
					<div className='flex flex-1 gap-1.5'>
						<Block className='flex-1 bg-white/30' />
						<Block className='flex-1 bg-white/30' />
					</div>
				</div>
			);
		case 'CAMPUS':
			return (
				<div className='flex h-full gap-1.5'>
					<Block className='flex-[1.4] bg-white/30' />
					<div className='flex flex-1 flex-col gap-1'>
						<Block className='flex-1' />
						<Block className='flex-1' />
						<Block className='flex-1' />
						<Block className='flex-1' />
					</div>
					<div className='flex flex-1 flex-col gap-1.5'>
						<Block className='flex-1' />
						<Block className='flex-1' />
					</div>
				</div>
			);
		case 'WEEK':
			return (
				<div className='flex h-full gap-1'>
					{[0, 1, 2, 3, 4, 5, 6].map((day) => (
						<div key={day} className='flex flex-1 flex-col gap-1'>
							<Block className='h-1.5 bg-white/30' />
							<Block className={day % 2 === 0 ? 'h-[45%]' : 'h-[25%]'} />
							<Block className={day % 3 === 0 ? 'h-[20%]' : 'h-[35%]'} />
						</div>
					))}
				</div>
			);
	}
}

export default function FeaturedClient() {
	const [settings, setSettings] = useState<HomepageSettings | null>(null);
	const [isSavingSettings, setIsSavingSettings] = useState(false);
	const [isSavingForum, setIsSavingForum] = useState(false);
	const [isSavingLive, setIsSavingLive] = useState(false);
	const [pageLayoutDraft, setPageLayoutDraft] = useState<HomepageLayoutValue>('CLASSIC');
	const [isSavingPageLayout, setIsSavingPageLayout] = useState(false);
	const radioRefs = useRef<Record<string, HTMLButtonElement | null>>({});
	const [rewatchDraft, setRewatchDraft] = useState<RewatchDraft | null>(null);
	const [isSavingRewatch, setIsSavingRewatch] = useState(false);
	const [rewatchError, setRewatchError] = useState<string | null>(null);

	const [tournaments, setTournaments] = useState<Tournament[]>([]);
	const [isLoadingTournaments, setIsLoadingTournaments] = useState(true);
	const [savingTournamentId, setSavingTournamentId] = useState<number | null>(null);

	const [posts, setPosts] = useState<NewsPostDefinition[]>([]);
	const [isLoadingPosts, setIsLoadingPosts] = useState(true);
	const [editingPost, setEditingPost] = useState<NewsPostDefinition | null>(null);
	const [isCreatingPost, setIsCreatingPost] = useState(false);
	const [isPostDialogOpen, setIsPostDialogOpen] = useState(false);
	const postDialogMounted = useLatched(isPostDialogOpen);

	const { toast } = useToast();

	useEffect(() => {
		fetch('/api/admin/homepage-settings')
			.then((r) => r.json())
			.then((data) => {
				const loaded: HomepageSettings = data.settings ?? { featuredSource: 'TOURNAMENTS', featuredLayout: 'GRID' };
				setSettings(loaded);
				setRewatchDraft(toDraft(loaded));
				setPageLayoutDraft(parseHomepageLayout(loaded.pageLayout));
			})
			.catch((e) => console.error('Failed to load homepage settings', e));

		fetch('/api/tournaments?status=ACTIVE&limit=100')
			.then((r) => r.json())
			.then((data) => setTournaments(Array.isArray(data) ? data : []))
			.catch((e) => console.error('Failed to load tournaments', e))
			.finally(() => setIsLoadingTournaments(false));

		fetch('/api/admin/news')
			.then((r) => r.json())
			.then((data) => setPosts(data.posts ?? []))
			.catch((e) => console.error('Failed to load news posts', e))
			.finally(() => setIsLoadingPosts(false));
	}, []);

	const saveSettings = async (next: HomepageSettings) => {
		setSettings(next);
		setIsSavingSettings(true);
		try {
			const response = await fetch('/api/admin/homepage-settings', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ featuredSource: next.featuredSource, featuredLayout: next.featuredLayout }),
			});
			if (!response.ok) throw new Error('Failed to save');
			toast({ title: 'Homepage layout updated' });
		} catch (error) {
			console.error('Failed to save homepage settings', error);
			toast({ variant: 'destructive', title: 'Could not save homepage layout' });
		} finally {
			setIsSavingSettings(false);
		}
	};

	const savePageLayout = async (pageLayout: HomepageLayoutValue) => {
		setIsSavingPageLayout(true);
		try {
			const response = await fetch('/api/admin/homepage-settings', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ pageLayout }),
			});
			if (!response.ok) throw new Error('Failed to save');
			setSettings((prev) => (prev ? { ...prev, pageLayout } : prev));
			toast({ title: 'Homepage design updated' });
		} catch (error) {
			console.error('Failed to save homepage design', error);
			toast({ variant: 'destructive', title: 'Could not save the homepage design' });
		} finally {
			setIsSavingPageLayout(false);
		}
	};

	const onLayoutKeyDown = (event: React.KeyboardEvent, index: number) => {
		const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
		if (step === 0) return;
		event.preventDefault();
		const next = HOME_LAYOUTS[(index + step + HOME_LAYOUTS.length) % HOME_LAYOUTS.length];
		setPageLayoutDraft(next.value);
		radioRefs.current[next.value]?.focus();
	};

	const saveShowLiveMatches = async (showLiveMatches: boolean) => {
		const previous = settings?.showLiveMatches ?? true;
		setSettings((prev) => (prev ? { ...prev, showLiveMatches } : prev));
		setIsSavingLive(true);
		try {
			const response = await fetch('/api/admin/homepage-settings', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ showLiveMatches }),
			});
			if (!response.ok) throw new Error('Failed to save');
			toast({ title: showLiveMatches ? 'Live matches shown on the homepage' : 'Live matches hidden from the homepage' });
		} catch (error) {
			console.error('Failed to save live matches toggle', error);
			setSettings((prev) => (prev ? { ...prev, showLiveMatches: previous } : prev));
			toast({ variant: 'destructive', title: 'Could not update the live matches panel' });
		} finally {
			setIsSavingLive(false);
		}
	};

	const saveShowForumPosts = async (showForumPosts: boolean) => {
		const previous = settings?.showForumPosts ?? true;
		setSettings((prev) => (prev ? { ...prev, showForumPosts } : prev));
		setIsSavingForum(true);
		try {
			const response = await fetch('/api/admin/homepage-settings', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ showForumPosts }),
			});
			if (!response.ok) throw new Error('Failed to save');
			toast({ title: showForumPosts ? 'Forum posts shown on the homepage' : 'Forum posts hidden from the homepage' });
		} catch (error) {
			console.error('Failed to save forum toggle', error);
			setSettings((prev) => (prev ? { ...prev, showForumPosts: previous } : prev));
			toast({ variant: 'destructive', title: 'Could not update the forum block' });
		} finally {
			setIsSavingForum(false);
		}
	};

	const saveRewatch = async (draft: RewatchDraft) => {
		setIsSavingRewatch(true);
		setRewatchError(null);
		try {
			const response = await fetch('/api/admin/homepage-settings', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ rewatchProvider: draft.rewatchProvider, ...Object.fromEntries(REWATCH_KEYS.map((key) => [key, draft[key].trim() || null])) }),
			});
			const data = await response.json().catch(() => ({}));
			if (!response.ok) throw new Error(data.error || 'Could not save the rewatch video');
			setSettings(data.settings);
			setRewatchDraft(toDraft(data.settings));
			toast({ title: 'Homepage rewatch updated' });
		} catch (error) {
			setRewatchError(error instanceof Error ? error.message : 'Could not save the rewatch video');
		} finally {
			setIsSavingRewatch(false);
		}
	};

	const updateTournament = async (tournament: Tournament, changes: { isFeatured?: boolean; featuredOrder?: number | null }) => {
		setTournaments((prev) => prev.map((t) => (t.id === tournament.id ? { ...t, ...changes } : t)));
		setSavingTournamentId(tournament.id);
		try {
			const response = await fetch(`/api/tournaments/${tournament.id}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(changes),
			});
			if (!response.ok) throw new Error('Failed to save');
		} catch (error) {
			console.error('Failed to update tournament', error);
			toast({ variant: 'destructive', title: 'Could not update tournament' });
		} finally {
			setSavingTournamentId(null);
		}
	};

	const openCreatePost = () => {
		setEditingPost(null);
		setIsCreatingPost(true);
		setIsPostDialogOpen(true);
	};

	const openEditPost = (post: NewsPostDefinition) => {
		setEditingPost(post);
		setIsCreatingPost(false);
		setIsPostDialogOpen(true);
	};

	const handleSavePost = (post: NewsPostDefinition) => {
		setPosts((prev) => {
			const exists = prev.some((p) => p.id === post.id);
			return exists ? prev.map((p) => (p.id === post.id ? post : p)) : [post, ...prev];
		});
	};

	const handleDeletePost = (postId: number) => {
		setPosts((prev) => prev.filter((p) => p.id !== postId));
	};

	if (!settings || !rewatchDraft) {
		return (
			<AdminPage className='space-y-4'>
				<Skeleton className='h-24 w-full bg-muted' />
				<Skeleton className='h-48 w-full bg-muted' />
			</AdminPage>
		);
	}

	return (
		<AdminPage className='space-y-10'>
			<AdminHeader className='mb-0' title='Featured' subtitle="Control what shows in the homepage's Featured section, and how it's displayed." />

			{/* Homepage design */}
			<AdminPanel className='space-y-4'>
				<div>
					<h2 id='homepage-design-heading' className='text-sm font-black uppercase tracking-wide'>
						Homepage design
					</h2>
					<p className='text-sm text-muted-foreground'>Pick how the whole homepage is laid out. Preview opens the design in a new tab before you save.</p>
				</div>
				<div role='radiogroup' aria-labelledby='homepage-design-heading' className='grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3'>
					{HOME_LAYOUTS.map((layout, index) => {
						const selected = pageLayoutDraft === layout.value;
						return (
							<div key={layout.value} className={`flex flex-col gap-3 rounded-lg border bg-card p-3 transition-colors ${selected ? 'border-white' : 'border-border hover:border-white/40'}`}>
								<button
									ref={(el) => {
										radioRefs.current[layout.value] = el;
									}}
									type='button'
									role='radio'
									aria-checked={selected}
									tabIndex={selected ? 0 : -1}
									disabled={isSavingPageLayout}
									onClick={() => setPageLayoutDraft(layout.value)}
									onKeyDown={(e) => onLayoutKeyDown(e, index)}
									className='flex flex-col gap-3 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background disabled:cursor-not-allowed disabled:opacity-50'
								>
									<div aria-hidden className='h-24 rounded-md border border-border bg-background p-2'>
										<LayoutThumb layout={layout.value} />
									</div>
									<span className='flex items-start justify-between gap-2'>
										<span className='space-y-0.5'>
											<span className='block text-sm font-bold'>{layout.label}</span>
											<span className='block text-xs text-muted-foreground'>{layout.description}</span>
										</span>
										<span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-white bg-white text-black' : 'border-border'}`}>
											{selected && <Check className='h-3 w-3' strokeWidth={3} />}
										</span>
									</span>
								</button>
								<a
									href={`/home-preview/${layout.value.toLowerCase()}`}
									target='_blank'
									rel='noopener noreferrer'
									aria-label={`Preview ${layout.label} (opens in a new tab)`}
									className='self-start rounded text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
								>
									Preview
								</a>
							</div>
						);
					})}
				</div>
				<div className='flex items-center gap-3'>
					<Button type='button' disabled={isSavingPageLayout || pageLayoutDraft === parseHomepageLayout(settings.pageLayout)} onClick={() => savePageLayout(pageLayoutDraft)}>
						{isSavingPageLayout ? 'Saving…' : 'Save'}
					</Button>
				</div>
			</AdminPanel>

			{/* Homepage layout */}
			<AdminPanel className='space-y-4'>
				<h2 className='text-sm font-black uppercase tracking-wide'>Homepage layout</h2>
				<div className='grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg'>
					<div className='space-y-2'>
						<Label htmlFor='featured-source'>Content source</Label>
						<Select value={settings.featuredSource} onValueChange={(value) => saveSettings({ ...settings, featuredSource: value as HomepageSettings['featuredSource'] })} disabled={isSavingSettings}>
							<SelectTrigger id='featured-source'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='TOURNAMENTS'>Tournaments</SelectItem>
								<SelectItem value='NEWS'>Latest activity</SelectItem>
								<SelectItem value='MIXED'>Tournaments + latest activity</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<div className='space-y-2'>
						<Label htmlFor='featured-layout'>Display style</Label>
						<Select value={settings.featuredLayout} onValueChange={(value) => saveSettings({ ...settings, featuredLayout: value as HomepageSettings['featuredLayout'] })} disabled={isSavingSettings}>
							<SelectTrigger id='featured-layout'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='GRID'>Grid</SelectItem>
								<SelectItem value='CAROUSEL'>Carousel</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>
				<div className='flex items-start justify-between gap-4 border-t border-border pt-4 max-w-lg'>
					<div className='space-y-0.5'>
						<Label htmlFor='show-live-matches'>Show live matches on the homepage</Label>
						<p id='show-live-matches-hint' className='text-xs text-muted-foreground'>
							The &ldquo;Live now&rdquo; scoreboard (with the match&rsquo;s stream, if it has one) that leads the homepage while a match is in progress. Off, the rewatch player leads instead.
						</p>
					</div>
					<button
						id='show-live-matches'
						type='button'
						role='switch'
						aria-checked={settings.showLiveMatches ?? true}
						aria-describedby='show-live-matches-hint'
						disabled={isSavingLive}
						onClick={() => saveShowLiveMatches(!(settings.showLiveMatches ?? true))}
						className='relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-checked:bg-foreground'
					>
						<span
							aria-hidden
							className='pointer-events-none block h-4 w-4 translate-x-1 rounded-full bg-muted-foreground transition-transform [[aria-checked=true]>&]:translate-x-6 [[aria-checked=true]>&]:bg-background'
						/>
					</button>
				</div>
				<div className='flex items-start justify-between gap-4 border-t border-border pt-4 max-w-lg'>
					<div className='space-y-0.5'>
						<Label htmlFor='show-forum-posts'>Show recent forum posts on the homepage</Label>
						<p id='show-forum-posts-hint' className='text-xs text-muted-foreground'>
							The &ldquo;Forum&rdquo; block under Upcoming lists the 8 most recently active threads.
						</p>
					</div>
					<button
						id='show-forum-posts'
						type='button'
						role='switch'
						aria-checked={settings.showForumPosts ?? true}
						aria-describedby='show-forum-posts-hint'
						disabled={isSavingForum}
						onClick={() => saveShowForumPosts(!(settings.showForumPosts ?? true))}
						className='relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-checked:bg-foreground'
					>
						<span
							aria-hidden
							className='pointer-events-none block h-4 w-4 translate-x-1 rounded-full bg-muted-foreground transition-transform [[aria-checked=true]>&]:translate-x-6 [[aria-checked=true]>&]:bg-background'
						/>
					</button>
				</div>
			</AdminPanel>

			{/* Homepage rewatch */}
			<AdminPanel className='space-y-4'>
				<div>
					<h2 className='text-sm font-black uppercase tracking-wide'>Homepage watch</h2>
					<p className='text-sm text-muted-foreground'>
						The player that leads the homepage when no match is live — a YouTube rewatch or a live Twitch channel. Leave a field empty to use the default ({DEFAULT_REWATCH.title}).
					</p>
				</div>
				<form
					className='space-y-4'
					onSubmit={(e) => {
						e.preventDefault();
						saveRewatch(rewatchDraft);
					}}
				>
					<div className='max-w-xs space-y-1.5'>
						<Label htmlFor='rewatch-provider'>Source</Label>
						<Select value={rewatchDraft.rewatchProvider} onValueChange={(value) => setRewatchDraft({ ...rewatchDraft, rewatchProvider: value as 'YOUTUBE' | 'TWITCH' })} disabled={isSavingRewatch}>
							<SelectTrigger id='rewatch-provider'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='YOUTUBE'>YouTube (VOD)</SelectItem>
								<SelectItem value='TWITCH'>Twitch (live channel)</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<div className='grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2'>
						{REWATCH_FIELDS.map((field) => (
							<div key={field.key} className='space-y-1.5'>
								<Label htmlFor={field.key}>{field.label}</Label>
								<Input
									id={field.key}
									value={rewatchDraft[field.key]}
									onChange={(e) => setRewatchDraft({ ...rewatchDraft, [field.key]: e.target.value })}
									placeholder={field.placeholder(rewatchDraft.rewatchProvider)}
									className={field.mono ? 'font-mono text-xs' : undefined}
									aria-describedby={field.key === 'rewatchVideoId' ? 'rewatch-video-hint' : undefined}
									disabled={isSavingRewatch}
								/>
								{field.key === 'rewatchVideoId' && (
									<p id='rewatch-video-hint' className='text-xs text-muted-foreground'>
										{rewatchDraft.rewatchVideoId.trim() === '' ? (
											<>
												Default video <span className='font-mono'>{DEFAULT_REWATCH.videoId}</span>
											</>
										) : parseRewatchSource(rewatchDraft.rewatchProvider === 'TWITCH' ? 'twitch' : 'youtube', rewatchDraft.rewatchVideoId) ? (
											<>
												{rewatchDraft.rewatchProvider === 'TWITCH' ? 'Channel' : 'Video id'}{' '}
												<span className='font-mono text-white'>{parseRewatchSource(rewatchDraft.rewatchProvider === 'TWITCH' ? 'twitch' : 'youtube', rewatchDraft.rewatchVideoId)}</span>
											</>
										) : (
											<span className='text-signal-live'>{rewatchDraft.rewatchProvider === 'TWITCH' ? 'Not a Twitch link or channel name' : 'Not a YouTube link or video id'}</span>
										)}
									</p>
								)}
							</div>
						))}
					</div>
					{rewatchError && (
						<p role='alert' className='text-sm text-signal-live'>
							{rewatchError}
						</p>
					)}
					<div className='flex flex-wrap gap-2'>
						<Button
							type='submit'
							disabled={
								isSavingRewatch || (rewatchDraft.rewatchVideoId.trim() !== '' && !parseRewatchSource(rewatchDraft.rewatchProvider === 'TWITCH' ? 'twitch' : 'youtube', rewatchDraft.rewatchVideoId))
							}
						>
							{isSavingRewatch ? 'Saving…' : 'Save watch'}
						</Button>
						<Button
							type='button'
							variant='outline'
							disabled={isSavingRewatch || (REWATCH_KEYS.every((key) => !settings[key]) && (settings.rewatchProvider ?? 'YOUTUBE') === 'YOUTUBE')}
							onClick={() => saveRewatch({ ...(Object.fromEntries(REWATCH_KEYS.map((key) => [key, ''])) as Record<RewatchKey, string>), rewatchProvider: 'YOUTUBE' })}
						>
							Reset to default
						</Button>
					</div>
				</form>
			</AdminPanel>

			{/* Featured tournaments */}
			<section className='space-y-4'>
				<h2 className='text-sm font-black uppercase tracking-wide'>Featured tournaments</h2>
				<p className='text-sm text-muted-foreground -mt-2'>Only upcoming/ongoing tournaments can be featured. Leave unchecked to fall back to automatic selection by prize pool.</p>
				{isLoadingTournaments ? (
					<div className='space-y-2'>
						{Array.from({ length: 4 }).map((_, i) => (
							<Skeleton key={i} className='h-14 w-full bg-muted' />
						))}
					</div>
				) : tournaments.length === 0 ? (
					<AdminEmpty>No upcoming or ongoing tournaments.</AdminEmpty>
				) : (
					<div className='divide-y divide-border overflow-hidden rounded-lg border border-border bg-card'>
						{tournaments.map((tournament) => (
							<div key={tournament.id} className='flex items-center gap-4 p-3'>
								<label className='flex items-center gap-2 cursor-pointer shrink-0'>
									<Checkbox
										aria-label={`Feature ${tournament.name}`}
										checked={tournament.isFeatured}
										onCheckedChange={(checked) => updateTournament(tournament, { isFeatured: checked === true })}
										disabled={savingTournamentId === tournament.id}
									/>
									<span className='text-sm'>Featured</span>
								</label>
								<span className='flex-1 min-w-0 truncate font-medium'>{tournament.name}</span>
								<div className='flex items-center gap-2 shrink-0'>
									<Label htmlFor={`featured-order-${tournament.id}`} className='text-xs text-muted-foreground'>
										Order<span className='sr-only'> for {tournament.name}</span>
									</Label>
									<Input
										id={`featured-order-${tournament.id}`}
										type='number'
										defaultValue={tournament.featuredOrder ?? ''}
										onBlur={(e) => updateTournament(tournament, { featuredOrder: e.target.value === '' ? null : Number(e.target.value) })}
										className='h-8 w-16 font-mono tabular-nums'
										placeholder='—'
									/>
								</div>
							</div>
						))}
					</div>
				)}
			</section>

			{/* News posts */}
			<section className='space-y-4'>
				<div className='flex items-center justify-between'>
					<h2 className='text-sm font-black uppercase tracking-wide'>News posts</h2>
					<Button variant='outline' onClick={openCreatePost}>
						Create post
					</Button>
				</div>
				{isLoadingPosts ? (
					<div className='space-y-2'>
						{Array.from({ length: 3 }).map((_, i) => (
							<Skeleton key={i} className='h-14 w-full bg-muted' />
						))}
					</div>
				) : posts.length === 0 ? (
					<AdminEmpty>No news posts yet. Create your first one.</AdminEmpty>
				) : (
					<ul className='divide-y divide-border overflow-hidden rounded-lg border border-border bg-card'>
						{posts.map((post) => (
							<li key={post.id}>
								<button
									type='button'
									onClick={() => openEditPost(post)}
									aria-label={`Edit post ${post.title}`}
									className='flex w-full flex-col gap-1 p-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring'
								>
									<span className='flex items-center gap-2'>
										<span className='flex-1 truncate font-medium'>{post.title}</span>
										{post.isFeatured && (
											<span className='shrink-0 rounded bg-muted px-2 py-1 font-mono text-[10.5px] font-semibold uppercase leading-none tracking-widest text-muted-foreground'>Featured</span>
										)}
									</span>
									<span className='prose prose-sm prose-invert line-clamp-1 max-w-none text-sm text-muted-foreground [&_*]:text-inherit' dangerouslySetInnerHTML={{ __html: post.blurb }} />
								</button>
							</li>
						))}
					</ul>
				)}
			</section>

			{postDialogMounted && (
				<EditNewsDialog post={isCreatingPost ? null : editingPost} isOpen={isPostDialogOpen} onClose={() => setIsPostDialogOpen(false)} onSave={handleSavePost} onDelete={handleDeletePost} />
			)}
		</AdminPage>
	);
}
