import { json, error } from '@sveltejs/kit';
import { updateRepo, deleteRepo } from '$lib/server/github';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
	if (!locals.session) throw error(401, 'not logged in');
	const body = await request.json();

	const patch: Record<string, unknown> = {};
	if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim();
	if (typeof body.description === 'string') patch.description = body.description;
	if (typeof body.homepage === 'string') patch.homepage = body.homepage;
	if (typeof body.private === 'boolean') patch.private = body.private;
	if (typeof body.archived === 'boolean') patch.archived = body.archived;
	if (typeof body.has_issues === 'boolean') patch.has_issues = body.has_issues;
	if (typeof body.has_wiki === 'boolean') patch.has_wiki = body.has_wiki;
	if (typeof body.has_projects === 'boolean') patch.has_projects = body.has_projects;
	if (typeof body.default_branch === 'string' && body.default_branch) patch.default_branch = body.default_branch;
	if (Object.keys(patch).length === 0) throw error(400, 'nothing to update');

	try {
		const repo = await updateRepo(locals.session.token, params.owner, params.repo, patch);
		return json(repo);
	} catch (e) {
		throw error(502, (e as Error).message);
	}
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	if (!locals.session) throw error(401, 'not logged in');
	try {
		await deleteRepo(locals.session.token, params.owner, params.repo);
		return json({ ok: true });
	} catch (e) {
		throw error(502, (e as Error).message);
	}
};
