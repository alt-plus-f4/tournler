import { redirect } from 'next/navigation';

/** /admin/settings opens on the first tab. */
export default function AdminSettingsIndex() {
	redirect('/admin/settings/launch');
}
