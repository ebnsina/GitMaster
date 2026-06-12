import { json, error } from '@sveltejs/kit';
import { createTransfer } from '$lib/server/session';
import type { RequestHandler } from './$types';

// Create a one-time transfer link to log in on another browser.
export const POST: RequestHandler = ({ url, locals }) => {
	if (!locals.session) throw error(401, 'not logged in');
	const code = createTransfer(locals.session);
	return json({ url: `${url.origin}/auth/transfer/${code}` });
};
