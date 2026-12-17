/**
 * The running build, captured in next.config.mjs when the build (or `next dev`) started: package
 * version plus the git commit it was built from. Safe on server and client (inlined at build time).
 * Under `next dev` it reflects the commit checked out when the dev server started.
 */
export interface BuildInfo {
	version: string;
	/** Full SHA, or '' when unknown. */
	commit: string;
	shortCommit: string;
	/** First line of the commit message. */
	message: string;
	branch: string;
	/** Link to the commit on GitHub, or null when the repo isn't known. */
	commitUrl: string | null;
	/** ISO time the build started. */
	builtAt: string;
}

const commit = process.env.NEXT_PUBLIC_BUILD_COMMIT ?? '';
const repo = process.env.NEXT_PUBLIC_BUILD_REPO ?? '';

export const BUILD_INFO: BuildInfo = {
	version: process.env.NEXT_PUBLIC_BUILD_VERSION ?? '',
	commit,
	shortCommit: commit.slice(0, 7),
	message: process.env.NEXT_PUBLIC_BUILD_MESSAGE ?? '',
	branch: process.env.NEXT_PUBLIC_BUILD_BRANCH ?? '',
	commitUrl: commit && repo ? `https://github.com/${repo}/commit/${commit}` : null,
	builtAt: process.env.NEXT_PUBLIC_BUILD_TIME ?? '',
};
