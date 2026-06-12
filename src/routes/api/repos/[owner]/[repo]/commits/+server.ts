import { json, error } from '@sveltejs/kit';
import { listCommits } from '$lib/server/github';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	if (!locals.session) throw error(401, 'not logged in');
	try {
		const commits = await listCommits(locals.session.token, params.owner, params.repo);
		return json(commits);
	} catch (e) {
		throw error(502, (e as Error).message);
	}
};
