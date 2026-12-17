'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, ImagePlus, MessageSquareText, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ConfirmAction } from '@/components/ConfirmAction';
import { AdminEmpty, AdminHeader, AdminPage, OpsPanel, segmentedButton, segmentedGroup } from '@/components/admin/AdminPage';
import { ActivityRail } from '@/components/activity/ActivityRail';
import { ShortsIcon, TikTokIcon } from '@/components/activity/PlatformIcons';
import { parseActivityUrl } from '@/lib/activity/links';
import type { ActivityCard } from '@/lib/activity/feed';
import { useToast } from '@/lib/hooks/use-toast';
import { cn } from '@/lib/utils';

type Kind = 'TIKTOK' | 'YOUTUBE_SHORT' | 'POST';
interface Item {
	id: number;
	kind: Kind;
	url: string;
	title: string | null;
	author: string | null;
	thumbnailUrl: string | null;
	isPublished: boolean;
	publishedAt: string;
}

const KIND: Record<Kind, { label: string; Icon: (p: { className?: string }) => React.ReactNode; detected: string }> = {
	TIKTOK: { label: 'TikTok', Icon: TikTokIcon, detected: 'TikTok video: caption and cover are pulled in automatically' },
	YOUTUBE_SHORT: { label: 'Short', Icon: ShortsIcon, detected: 'YouTube Short: title and cover are pulled in automatically' },
	POST: { label: 'Post', Icon: MessageSquareText, detected: 'Post: add a caption and, ideally, an image' },
};

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function ActivityAdminClient({ items, preview }: { items: Item[]; preview: ActivityCard[] }) {
	const router = useRouter();
	const { toast } = useToast();
	const [url, setUrl] = useState('');
	const [title, setTitle] = useState('');
	const [file, setFile] = useState<File | null>(null);
	const [adding, setAdding] = useState(false);
	const [busyId, setBusyId] = useState<number | null>(null);
	const fileRef = useRef<HTMLInputElement>(null);

	const detected = url.trim() ? parseActivityUrl(url) : null;
	const invalid = url.trim().length > 0 && !detected;

	async function add(e: React.FormEvent) {
		e.preventDefault();
		if (!detected) return;
		setAdding(true);
		try {
			const form = new FormData();
			form.set('url', url.trim());
			if (title.trim()) form.set('title', title.trim());
			if (file) form.set('image', file);
			const res = await fetch('/api/admin/activity', { method: 'POST', body: form });
			const json = await res.json().catch(() => null);
			if (!res.ok) throw new Error(json?.error ?? 'Couldn’t add that link.');
			toast({ title: `${KIND[detected.kind].label} added`, description: json?.item?.title ?? undefined });
			setUrl('');
			setTitle('');
			setFile(null);
			if (fileRef.current) fileRef.current.value = '';
			router.refresh();
		} catch (err) {
			toast({ variant: 'destructive', title: 'Couldn’t add it', description: err instanceof Error ? err.message : undefined });
		} finally {
			setAdding(false);
		}
	}

	async function patch(id: number, body: object, success?: string) {
		setBusyId(id);
		try {
			const res = await fetch('/api/admin/activity', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...body }) });
			if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Couldn’t save.');
			if (success) toast({ title: success });
			router.refresh();
		} catch (err) {
			toast({ variant: 'destructive', title: 'Couldn’t save', description: err instanceof Error ? err.message : undefined });
		} finally {
			setBusyId(null);
		}
	}

	async function remove(id: number) {
		setBusyId(id);
		try {
			const res = await fetch(`/api/admin/activity?id=${id}`, { method: 'DELETE' });
			if (!res.ok) throw new Error('Couldn’t delete.');
			toast({ title: 'Removed from the rail' });
			router.refresh();
		} catch (err) {
			toast({ variant: 'destructive', title: 'Couldn’t delete', description: err instanceof Error ? err.message : undefined });
		} finally {
			setBusyId(null);
		}
	}

	return (
		<AdminPage className='max-w-[1240px]'>
			<AdminHeader
				title='Latest activity'
				subtitle={
					<>
						TikToks, YouTube Shorts and posts for the homepage rail. Your{' '}
						<Link href='/admin/featured' className='text-foreground underline underline-offset-4'>
							news posts
						</Link>{' '}
						join it automatically.
					</>
				}
			/>

			<OpsPanel id='activity-add' title='Add by link'>
				<form onSubmit={add} className='grid gap-4 p-[18px] md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_auto] md:items-end'>
					<div className='space-y-1.5'>
						<Label htmlFor='activity-url' className='text-xs text-muted-foreground'>
							Link
						</Label>
						<Input
							id='activity-url'
							type='url'
							inputMode='url'
							placeholder='https://www.tiktok.com/@sugaming/video/…'
							value={url}
							onChange={(e) => setUrl(e.target.value)}
							aria-invalid={invalid}
							aria-describedby='activity-url-hint'
							required
						/>
					</div>
					<div className='space-y-1.5'>
						<Label htmlFor='activity-title' className='text-xs text-muted-foreground'>
							Caption <span className='text-neutral-500'>(optional)</span>
						</Label>
						<Input
							id='activity-title'
							placeholder={detected?.kind === 'POST' ? 'What’s the post about?' : 'Uses the video’s own caption'}
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							maxLength={300}
						/>
					</div>
					<div>
						<input ref={fileRef} id='activity-image' type='file' accept='image/*' className='sr-only' onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
						<Button type='button' variant='outline' onClick={() => fileRef.current?.click()} className='w-full max-w-[200px] md:w-auto'>
							<ImagePlus aria-hidden /> <span className='truncate'>{file ? file.name : 'Cover image'}</span>
						</Button>
					</div>
					<Button type='submit' isLoading={adding} disabled={adding || !detected}>
						<Plus aria-hidden /> Add
					</Button>
					<p id='activity-url-hint' className={cn('flex items-center gap-1.5 text-xs md:col-span-4', invalid ? 'text-signal-live' : 'text-muted-foreground')} aria-live='polite'>
						{invalid ? (
							'That doesn’t look like a full link. It should start with https://'
						) : detected ? (
							<>
								{(() => {
									const { Icon } = KIND[detected.kind];
									return <Icon className='h-3.5 w-3.5 text-white' />;
								})()}
								{KIND[detected.kind].detected}
							</>
						) : (
							'Paste a TikTok or YouTube Shorts link, or any post (Instagram, X, Facebook…).'
						)}
					</p>
				</form>
			</OpsPanel>

			<div className='my-8 rounded-xl border border-border bg-background p-[18px]'>
				{preview.length > 0 ? (
					<ActivityRail cards={preview} title='On the homepage' headingId='activity-preview' />
				) : (
					<AdminEmpty className='border-0'>The rail is hidden on the homepage until there&apos;s something in it.</AdminEmpty>
				)}
			</div>

			<OpsPanel id='activity-items' title='Items' aside={<span className='font-mono text-xs tabular-nums text-muted-foreground'>{items.length}</span>}>
				{items.length === 0 ? (
					<p className='p-[18px] text-sm text-muted-foreground'>Nothing added yet. Paste your first link above.</p>
				) : (
					<ul className='divide-y divide-border'>
						{items.map((item) => (
							<ItemRow key={item.id} item={item} busy={busyId === item.id} onPatch={patch} onRemove={remove} />
						))}
					</ul>
				)}
			</OpsPanel>
		</AdminPage>
	);
}

function ItemRow({ item, busy, onPatch, onRemove }: { item: Item; busy: boolean; onPatch: (id: number, body: object, success?: string) => void; onRemove: (id: number) => void }) {
	const [caption, setCaption] = useState(item.title ?? '');
	const { Icon, label } = KIND[item.kind];
	return (
		<li className={cn('flex flex-wrap items-center gap-4 px-[18px] py-3 sm:flex-nowrap', !item.isPublished && 'opacity-60')}>
			<span className='relative block h-[60px] w-12 shrink-0 overflow-hidden rounded-sm border border-border bg-neutral-900'>
				{item.thumbnailUrl ? (
					// eslint-disable-next-line @next/next/no-img-element
					<img src={item.thumbnailUrl} alt='' className='h-full w-full object-cover' referrerPolicy='no-referrer' />
				) : (
					<Icon className='absolute inset-0 m-auto h-4 w-4 text-neutral-500' />
				)}
			</span>
			<div className='min-w-0 flex-1 space-y-1'>
				<label htmlFor={`caption-${item.id}`} className='sr-only'>
					Caption
				</label>
				<Input
					id={`caption-${item.id}`}
					value={caption}
					placeholder='No caption'
					onChange={(e) => setCaption(e.target.value)}
					onBlur={() => caption !== (item.title ?? '') && onPatch(item.id, { title: caption }, 'Caption saved')}
					className='h-8 border-transparent bg-transparent px-1.5 hover:border-border focus:border-border'
				/>
				<p className='flex items-center gap-1.5 px-1.5 text-xs text-muted-foreground'>
					<Icon className='h-3 w-3' />
					<span className='font-bold uppercase tracking-[0.1em]'>{label}</span>
					{item.author && <span className='truncate'>· {item.author}</span>}
					<span className='font-mono tabular-nums'>· {dateFmt.format(new Date(item.publishedAt))}</span>
					<a href={item.url} target='_blank' rel='noopener noreferrer' className='inline-flex items-center gap-0.5 text-foreground underline-offset-4 hover:underline'>
						Open <ArrowUpRight className='h-3 w-3' aria-hidden />
					</a>
				</p>
			</div>
			<div role='group' aria-label='Visibility' className={segmentedGroup}>
				<button
					type='button'
					aria-pressed={item.isPublished}
					disabled={busy}
					onClick={() => !item.isPublished && onPatch(item.id, { isPublished: true }, 'Shown on the homepage')}
					className={segmentedButton(item.isPublished)}
				>
					Shown
				</button>
				<button
					type='button'
					aria-pressed={!item.isPublished}
					disabled={busy}
					onClick={() => item.isPublished && onPatch(item.id, { isPublished: false }, 'Hidden from the homepage')}
					className={segmentedButton(!item.isPublished)}
				>
					Hidden
				</button>
			</div>
			<ConfirmAction
				trigger={
					<Button variant='ghost' size='icon' className='h-9 w-9 text-muted-foreground hover:text-signal-live' aria-label='Delete item' disabled={busy}>
						<Trash2 className='h-4 w-4' />
					</Button>
				}
				title='Delete this item?'
				description='It disappears from the homepage rail. The original post isn’t affected.'
				confirmLabel='Delete'
				onConfirm={() => onRemove(item.id)}
			/>
		</li>
	);
}
