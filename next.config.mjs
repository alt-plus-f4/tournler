import { fileURLToPath } from 'url';
import path from 'path';
import { execSync } from 'child_process';
import { readFileSync } from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Runs a git command at build time; '' when git or the .git folder isn't there. */
function git(args) {
	try {
		return execSync(`git ${args}`, { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] })
			.toString()
			.trim();
	} catch {
		return '';
	}
}

/** "owner/repo" from a GitHub remote URL (https or ssh form), or ''. */
function githubRepo(remote) {
	const match = remote.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/);
	return match ? match[1] : '';
}

/**
 * What this build is, for the admin panel (src/lib/build-info.ts). Captured once, when the build
 * (or `next dev`) starts. On Vercel the VERCEL_GIT_* variables describe the deployed commit;
 * locally it asks git. Inlined as NEXT_PUBLIC_ values so client components can show it too.
 */
const pkg = JSON.parse(readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
const buildEnv = {
	NEXT_PUBLIC_BUILD_VERSION: pkg.version ?? '',
	NEXT_PUBLIC_BUILD_COMMIT: process.env.VERCEL_GIT_COMMIT_SHA || git('rev-parse HEAD'),
	NEXT_PUBLIC_BUILD_MESSAGE: process.env.VERCEL_GIT_COMMIT_MESSAGE?.split('\n')[0] || git('log -1 --pretty=%s'),
	NEXT_PUBLIC_BUILD_BRANCH: process.env.VERCEL_GIT_COMMIT_REF || git('rev-parse --abbrev-ref HEAD'),
	NEXT_PUBLIC_BUILD_REPO:
		process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG ? `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}` : githubRepo(git('remote get-url origin')),
	NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
};

/** @type {import('next').NextConfig} */
const nextConfig = {
	env: buildEnv,
	// Pins the workspace root to this repo. Without it, Turbopack's root inference can pick up an
	// unrelated package-lock.json higher up the filesystem (e.g. one sitting in $HOME) and warn
	// that it's ignoring it since it's outside this Git repository.
	turbopack: { root: __dirname },
	// ~20KB of atomic Tailwind CSS: inlining it removes the render-blocking stylesheet request on first
	// load (Lighthouse: ~340ms). Production builds only.
	experimental: { inlineCss: true, optimizePackageImports: ['lucide-react'] },
	compress: true,
	// /_next/static is already immutable. Files in public/ (map art, level icons, logo) aren't
	// content-hashed, so cache them for a day and serve stale for a week while revalidating.
	async headers() {
		return [
			{
				source: '/:all*(png|jpg|jpeg|webp|avif|svg|ico|woff2)',
				headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
			},
		];
	},
	images: {
		// WebP only (also Next's default, set explicitly so it can't drift).
		formats: ['image/webp'],
		// Uploaded art is replaced by new URLs, never overwritten, so optimized copies can live a month.
		minimumCacheTTL: 60 * 60 * 24 * 30,
		// Keep in sync with OPTIMIZED_IMAGE_HOSTS in src/lib/image-hosts.ts. Anything else (SVG,
		// third-party link previews, local blob: previews) is rendered with `unoptimized`.
		remotePatterns: [
			// Vercel Blob: every upload (avatars, team logos/banners, tournament art, news covers, trophies).
			{ protocol: 'https', hostname: '6q0iedxcfemxlbr8.public.blob.vercel-storage.com', pathname: '/**' },
			// Discord OAuth profile pictures (User.image for Discord sign-ins).
			{ protocol: 'https', hostname: 'cdn.discordapp.com', pathname: '/**' },
			// i.ytimg.com (the homepage rewatch poster) is deliberately NOT here — see image-hosts.ts.
		],
	},
};

export default nextConfig;
