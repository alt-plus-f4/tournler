'use client';

import { AlertCircle } from 'lucide-react';
import { useSearchParams } from 'next/navigation';

// NextAuth sends refused or failed sign-ins back to /sign-in?error=<code> (pages.error in src/lib/auth.ts).
const MESSAGES: Record<string, string> = {
	AccessDenied: 'Sign-in isn’t open for this account right now. Logins or new sign-ups may be switched off until launch.',
	Verification: 'That sign-in link has expired or was already used. Request a new one below.',
	OAuthAccountNotLinked: 'This email is already linked to another sign-in method. Use the one you signed up with.',
};
const FALLBACK = 'Something went wrong while signing you in. Please try again.';

export function SignInError() {
	const code = useSearchParams().get('error');
	if (!code) return null;
	return (
		<div role='alert' className='flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200'>
			<AlertCircle aria-hidden className='mt-0.5 h-4 w-4 shrink-0' />
			<p>{MESSAGES[code] ?? FALLBACK}</p>
		</div>
	);
}
