import { listRepos } from '$lib/server/github';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.session) {
		return { user: null, repos: [], reposError: null };
	}
	try {
		const repos = await listRepos(locals.session.token);
		return { user: locals.session.user, repos, reposError: null };
	} catch (e) {
		return { user: locals.session.user, repos: [], reposError: (e as Error).message };
	}
};
