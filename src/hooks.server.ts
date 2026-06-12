import type { Handle } from '@sveltejs/kit';
import { getSession } from '$lib/server/session';

export const handle: Handle = async ({ event, resolve }) => {
	const sid = event.cookies.get('sid');
	event.locals.session = getSession(sid);
	return resolve(event);
};
