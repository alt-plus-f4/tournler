import { SiteHeader } from './shell/SiteHeader';

/**
 * The site header (Nav F). Reads no request data, so pages stay prerenderable; account-specific
 * controls hydrate client-side in <NavAccount />.
 */
export default function Navbar() {
	return <SiteHeader />;
}
