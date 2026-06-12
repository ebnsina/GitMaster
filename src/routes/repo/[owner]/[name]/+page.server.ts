import { error, redirect } from '@sveltejs/kit';
import { getRepo, listBranches, listCommits, getLanguages } from '$lib/server/github';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	if (!locals.session) throw redirect(303, '/');
	const { token } = locals.session;
	const { owner, name } = params;

	let repo;
	try {
		repo = await getRepo(token, owner, name);
	} catch (e) {
		const msg = (e as Error).message;
		if (msg.includes('404')) throw error(404, 'Repository not found');
		throw error(502, msg);
	}

	// Secondary data — failures here shouldn't 500 the page.
	const [branches, commits, languages] = await Promise.all([
		listBranches(token, owner, name).catch(() => []),
		listCommits(token, owner, name).catch(() => []),
		getLanguages(token, owner, name).catch(() => ({}))
	]);

	return { repo, branches, commits, languages };
};
