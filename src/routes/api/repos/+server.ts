import { json, error } from '@sveltejs/kit';
import { createRepo } from '$lib/server/github';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.session) throw error(401, 'not logged in');
	const body = await request.json();
	const name = typeof body.name === 'string' ? body.name.trim() : '';
	if (!name) throw error(400, 'name required');

	try {
		const repo = await createRepo(locals.session.token, {
			name,
			description: typeof body.description === 'string' ? body.description : undefined,
			private: body.private === true,
			auto_init: body.auto_init === true
		});
		return json(repo);
	} catch (e) {
		throw error(502, (e as Error).message);
	}
};
