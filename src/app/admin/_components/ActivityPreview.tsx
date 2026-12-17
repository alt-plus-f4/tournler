import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { getLatestActivity } from '@/lib/activity/feed';
import { ActivityRail } from '@/components/activity/ActivityRail';

/** The homepage's "Latest activity" rail, mirrored on the dashboard with a way into its editor. */
export async function ActivityPreview() {
	const cards = await getLatestActivity(12);
	const manage = (
		<Link href='/admin/activity' className='mr-1 inline-flex items-center gap-1 text-[13px] text-neutral-300 underline-offset-4 hover:text-foreground hover:underline'>
			Manage <ArrowRight aria-hidden size={13} />
		</Link>
	);
	return (
		<div className='rounded-xl border border-border bg-card p-[18px]'>
			{cards.length > 0 ? (
				<ActivityRail cards={cards} headingId='admin-latest-activity' action={manage} />
			) : (
				<div className='flex flex-wrap items-center justify-between gap-3'>
					<div>
						<h2 className='text-[13px] font-black uppercase tracking-[0.1em]'>Latest activity</h2>
						<p className='mt-1 text-sm text-muted-foreground'>Empty, so the rail is hidden on the homepage. Add a TikTok, Short or post to show it.</p>
					</div>
					{manage}
				</div>
			)}
		</div>
	);
}
