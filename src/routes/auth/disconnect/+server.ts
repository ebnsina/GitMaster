import { redirect } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { revokeToken } from '$lib/server/github';
import { destroySession } from '$lib/server/session';
import { clearSessionCookie } from '$lib/server/cookie';
import type { RequestHandler } from './$types';

// Full disconnect: revoke the OAuth token at GitHub, then drop local session.
export const POST: RequestHandler = async ({ cookies, locals }) => {
	const session = locals.session;
	if (session && env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
		try {
			await revokeToken(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, session.token);
		} catch {
			// best-effort; still clear locally
		}
	}
	destroySession(session?.id);
	clearSessionCookie(cookies);
	throw redirect(303, '/?disconnected=1');
};
