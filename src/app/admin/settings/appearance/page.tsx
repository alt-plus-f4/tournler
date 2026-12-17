import type { Metadata } from 'next';
import { db } from '@/lib/db';
import { DEFAULT_THEME, themeIdFromEnum } from '@/lib/theme';
import { parseHomepageLayout } from '@/lib/home/layouts';
import { getSettingsAccess, getSiteSettingsRow } from '../_lib/access';
import { AppearanceSettings } from '../_components/AppearanceSettings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Appearance settings' };

export default async function AppearanceSettingsPage() {
	const can = await getSettingsAccess();
	if (!can) return null;
	const [site, homepage] = await Promise.all([getSiteSettingsRow(), db.homepageSettings.findUnique({ where: { id: 1 }, select: { pageLayout: true } })]);
	return <AppearanceSettings canEdit={can.content} initial={{ defaultTheme: themeIdFromEnum(site?.defaultTheme) ?? DEFAULT_THEME, pageLayout: parseHomepageLayout(homepage?.pageLayout) }} />;
}
