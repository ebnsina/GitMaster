import { json, error } from '@sveltejs/kit';
import { getContents } from '$lib/server/github';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url, locals }) => {
	if (!locals.session) throw error(401, 'not logged in');
	const path = url.searchParams.get('path') ?? '';
	const ref = url.searchParams.get('ref') || undefined;
	try {
		const data = await getContents(locals.session.token, params.owner, params.repo, path, ref);
		return json(data);
	} catch (e) {
		const msg = (e as Error).message;
		if (msg.includes('404')) throw error(404, 'Path not found');
		throw error(502, msg);
	}
};
