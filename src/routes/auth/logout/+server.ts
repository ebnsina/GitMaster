import { redirect } from '@sveltejs/kit';
import { destroySession } from '$lib/server/session';
import { clearSessionCookie } from '$lib/server/cookie';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ cookies, locals }) => {
	destroySession(locals.session?.id);
	clearSessionCookie(cookies);
	throw redirect(303, '/');
};
