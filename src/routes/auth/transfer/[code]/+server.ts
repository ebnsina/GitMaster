import { redirect } from '@sveltejs/kit';
import { consumeTransfer } from '$lib/server/session';
import { setSessionCookie } from '$lib/server/cookie';
import type { RequestHandler } from './$types';

// Open this URL in another browser -> that browser becomes logged in.
export const GET: RequestHandler = ({ params, cookies }) => {
	const session = consumeTransfer(params.code);
	if (!session) throw redirect(303, '/?transfer=expired');
	setSessionCookie(cookies, session.id);
	throw redirect(303, '/');
};
