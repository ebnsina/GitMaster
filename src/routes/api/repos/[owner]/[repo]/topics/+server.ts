import { json, error } from '@sveltejs/kit';
import { setTopics } from '$lib/server/github';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.session) throw error(401, 'not logged in');
	const body = await request.json();
	if (!Array.isArray(body.names)) throw error(400, 'names[] required');
	// GitHub topics: lowercase, alphanumeric + hyphen
	const names = body.names
		.map((t: unknown) => String(t).toLowerCase().trim().replace(/[^a-z0-9-]/g, '-'))
		.filter(Boolean)
		.slice(0, 20);
	try {
		const saved = await setTopics(locals.session.token, params.owner, params.repo, names);
		return json({ names: saved });
	} catch (e) {
		throw error(502, (e as Error).message);
	}
};
