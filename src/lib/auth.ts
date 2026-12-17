import { themeIdFromEnum } from '@/lib/theme';
import { cache } from 'react';
import { PrismaAdapter } from '@next-auth/prisma-adapter';
import { NextAuthOptions, getServerSession } from 'next-auth';
import EmailProvider, { type SendVerificationRequestParams } from 'next-auth/providers/email';
import DiscordProvider from 'next-auth/providers/discord';
import { createTransport } from 'nodemailer';
import { db, baseDb } from '@/lib/db';
import { activeBanWhere, toActiveBan } from '@/lib/bans';
import { cachedQuery, REVALIDATE } from '@/lib/cache/cached-query';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { readLaunchSettings } from '@/lib/launch';
import { isAdminRole } from '@/lib/helpers/permission-map';

/**
 * The `jwt` callback runs on almost every authenticated request (see getAuthSession /
 * getSessionIncludingBanned) and always re-checks `role` so a promotion/demotion takes effect on
 * next token refresh. Un-cached, that's an extra `SELECT` per request purely to re-check a role
 * that changes rarely (docs/SCALING_AT_1000_USERS.md #2). Any write to `User` already invalidates the
 * `users` tag (see MODEL_TAGS in src/lib/cache/tags.ts), so a role change is still visible
 * immediately — `revalidate` here is only the time-based fallback, not the primary freshness path.
 */
const getCachedUserRole = cachedQuery(async (userId: string) => (await db.user.findUnique({ where: { id: userId }, select: { role: true } }))?.role ?? null, ['auth-user-role'], {
	tags: [CACHE_TAGS.users],
	revalidate: REVALIDATE.standard,
});

const sendVerificationRequest = async ({ identifier, url, provider, theme }: SendVerificationRequestParams) => {
	const { host } = new URL(url);
	const transport = createTransport(provider.server);
	const result = await transport.sendMail({
		to: identifier,
		from: provider.from,
		subject: `Sign in to ${host}`,
		text: text({ url, host }),
		html: html({ url, theme }),
	});
	const failed = result.rejected.filter(Boolean);
	if (failed.length) {
		throw new Error(`Email(s) (${failed.join(', ')}) could not be sent`);
	}
};

function html({ url, theme }: Pick<SendVerificationRequestParams, 'url' | 'theme'>) {
	const brandColor = theme.brandColor || '#2f3136';
	const color = {
		background: '#f9f9f9',
		text: '#444',
		mainBackground: '#fff',
		buttonBackground: brandColor,
		buttonBorder: brandColor,
		buttonText: theme.buttonText || '#fff',
	};

	return `
<body style="background: ${color.background};">
	<table width="100%" border="0" cellspacing="20" cellpadding="0"
		style="background: ${color.mainBackground}; max-width: 600px; margin: auto; border-radius: 10px;">
		<tr>
			<td align="center"
				style="padding: 10px 0px; font-size: 22px; font-family: Helvetica, Arial, sans-serif; color: ${color.text};">
				Sign in to <strong>Tournler</strong>
			</td>
		</tr>
		<tr>
			<td align="center" style="padding: 20px 0;">
				<table border="0" cellspacing="0" cellpadding="0">
					<tr>
						<td align="center" style="border-radius: 5px;" bgcolor="${color.buttonBackground}"><a href="${url}"
								target="_blank"
								style="font-size: 18px; font-family: Helvetica, Arial, sans-serif; color: ${color.buttonText}; text-decoration: none; border-radius: 5px; padding: 10px 20px; border: 1px solid ${color.buttonBorder}; display: inline-block; font-weight: bold;">Sign
								in</a></td>
					</tr>
				</table>
			</td>
		</tr>
		<tr>
			<td align="center"
				style="padding: 0px 0px 10px 0px; font-size: 16px; line-height: 22px; font-family: Helvetica, Arial, sans-serif; color: ${color.text};">
				If you did not request this email you can safely ignore it.
			</td>
		</tr>
	</table>
</body>
`;
}

function text({ url, host }: { url: string; host: string }) {
	return `Sign in to ${host}\n${url}\n\n`;
}

export const authOptions: NextAuthOptions = {
	adapter: PrismaAdapter(baseDb),
	session: {
		strategy: 'jwt',
	},
	pages: {
		signIn: '/sign-in',
		// Refused sign-ins (launch switches below) land back on the sign-in page with ?error=, which
		// explains why, instead of NextAuth's bare built-in error page.
		error: '/sign-in',
	},
	providers: [
		EmailProvider({
			server: {
				host: process.env.EMAIL_SERVER_HOST!,
				port: parseInt(process.env.EMAIL_SERVER_PORT!),
				auth: {
					user: process.env.EMAIL_SERVER_USER!,
					pass: process.env.EMAIL_SERVER_PASSWORD!,
				},
			},
			from: process.env.EMAIL_FROM!,
			sendVerificationRequest,
		}),
		DiscordProvider({
			clientId: process.env.DISCORD_CLIENT_ID!,
			clientSecret: process.env.DISCORD_CLIENT_SECRET!,
			// Discord appends `iss` (RFC 9207) to some authorization callbacks; without a configured
			// issuer openid-client rejects those with "issuer must be configured on the issuer".
			issuer: 'https://discord.com',
			allowDangerousEmailAccountLinking: false,
		}),
	],
	callbacks: {
		async signIn({ user, account }) {
			// Launch switches (Admin → Settings → Launch, src/lib/launch.ts). For email this runs
			// before the magic link is sent, so a refused address gets no mail. Refusals surface as
			// AccessDenied on /sign-in. Account linking is handled later, in the jwt callback.
			const launch = await readLaunchSettings();
			if (launch.loginsEnabled && launch.userRegistrationEnabled) return true;

			// Who is this? An existing account (by provider link, or by address for email) and its role.
			const existing =
				account?.provider === 'email'
					? user.email
						? await db.user.findUnique({ where: { email: user.email }, select: { role: true } })
						: null
					: account
						? ((
								await db.account.findUnique({
									where: { provider_providerAccountId: { provider: account.provider, providerAccountId: account.providerAccountId } },
									select: { user: { select: { role: true } } },
								})
							)?.user ?? null)
						: null;

			// Staff are never locked out, so they can prepare the site before it opens.
			if (existing && isAdminRole(existing.role)) return true;
			if (!launch.loginsEnabled) return false;
			if (!existing && !launch.userRegistrationEnabled) return false;
			return true;
		},

		async session({ token, session }) {
			if (token) {
				const tokenUserId = (token.id as string) || token.sub || '';
				const select = {
					id: true,
					name: true,
					email: true,
					image: true,
					role: true,
					discord: {
						select: { discordId: true },
					},
					bans: { where: activeBanWhere(), orderBy: { createdAt: 'desc' as const }, take: 1, select: { id: true, reason: true, expiresAt: true, createdAt: true } },
				};
				// `theme` is a newer column: if this code runs before its migration, the read would throw and
				// next-auth would drop the session, signing everyone out. Fall back to a read without it.
				const dbUser = tokenUserId
					? await db.user.findUnique({ where: { id: tokenUserId }, select: { ...select, theme: true } }).catch(async (error: unknown) => {
							console.error('[auth] session read with theme failed, retrying without it:', error);
							const user = await db.user.findUnique({ where: { id: tokenUserId }, select });
							return user && { ...user, theme: null };
						})
					: null;

				session.user = {
					id: dbUser?.id || tokenUserId,
					name: dbUser?.name || (token.name as string) || '',
					email: dbUser?.email || token.email || '',
					image: dbUser?.image || token.picture || '',
					discordId: (token.discordId as string) || dbUser?.discord?.discordId || '',
					role: dbUser?.role || (token.role as 'USER' | 'MODERATOR' | 'TOURNAMENT_ADMIN' | 'CONTENT_ADMIN' | 'ADMIN' | undefined),
					// Re-read on every request, so a ban (or lifting it) applies immediately.
					ban: toActiveBan(dbUser?.bans[0]),
					// The player's own theme (null = site default); ThemeSync keeps this device's cookie in step.
					theme: themeIdFromEnum(dbUser?.theme),
				};
			}
			return session;
		},

		async jwt({ token, account, user }) {
			if (user?.id) {
				token.id = user.id;
			}

			if (account?.provider === 'email') {
				if (user) {
					token.id = user.id;
				} else if (token.email) {
					let dbUser = await db.user.findUnique({
						where: { email: token.email },
					});

					if (!dbUser) {
						dbUser = await db.user.create({
							data: {
								email: token.email,
								name: token.name || '',
								image: token.picture || '',
								emailVerified: new Date(),
							},
						});
					}

					token.id = dbUser.id;
				}
			}

			if (account?.provider === 'discord') {
				const discordId = account.providerAccountId;
				const accessToken = account.access_token || '';

				if (user?.id) {
					const existingDiscordAccount = await db.discordAccount.findUnique({
						where: { discordId },
					});

					if (!existingDiscordAccount) {
						await db.discordAccount.create({
							data: {
								userId: user.id,
								discordId,
								accessToken,
							},
						});
					} else if (existingDiscordAccount.userId === user.id) {
						await db.discordAccount.update({
							where: { discordId },
							data: {
								accessToken,
							},
						});
					} else {
						console.error(`Discord account ${discordId} is already linked to a different user; refusing to reassign`, {
							discordId,
							existingUserId: existingDiscordAccount.userId,
							incomingUserId: user.id,
						});
					}

					if (!token.id && user?.id) {
						token.id = user.id;
					}

					token.discordId = discordId;
					token.accessToken = accessToken;
				}
			}

			if (account?.provider === 'steam') {
				const steamId = account.providerAccountId;

				if (user?.id) {
					const existingSteamAccount = await db.steamAccount.findUnique({
						where: { steamId },
					});

					if (!existingSteamAccount) {
						await db.steamAccount.create({
							data: {
								userId: user.id,
								steamId,
							},
						});
					}
				}

				if (!token.id && user?.id) {
					token.id = user.id;
				}

				token.steamId = steamId;
			}

			if (token.id) {
				const role = await getCachedUserRole(token.id as string);
				if (role) {
					token.role = role;
				}
			}

			return token;
		},
	},
};

/**
 * The session for authorization. Wrapped in React `cache` so every server component, layout and
 * generateMetadata in one request shares a single lookup instead of hitting the DB each time.
 * Banned users get `null`, so every route and page that checks
 * for a signed-in user refuses them without needing its own ban check.
 */
export const getAuthSession = cache(async () => {
	const session = await getServerSession(authOptions);
	return session?.user?.ban ? null : session;
});

/**
 * The raw session, including banned users. Only for UI that must still recognize them (the
 * navbar's account menu so they can sign out, and the suspension notice). Never for authorization.
 */
export const getSessionIncludingBanned = cache(() => getServerSession(authOptions));
