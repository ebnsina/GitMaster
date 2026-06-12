const API = 'https://api.github.com';

export interface Repo {
	id: number;
	name: string;
	full_name: string;
	owner: { login: string };
	private: boolean;
	html_url: string;
	description: string | null;
	pushed_at: string;
	stargazers_count: number;
	language: string | null;
}

export interface Commit {
	sha: string;
	html_url: string;
	commit: {
		message: string;
		author: { name: string; date: string } | null;
	};
}

// Full repo object (superset of Repo) returned by GET /repos/{owner}/{repo}
export interface RepoDetail extends Repo {
	default_branch: string;
	homepage: string | null;
	archived: boolean;
	fork: boolean;
	forks_count: number;
	watchers_count: number;
	open_issues_count: number;
	subscribers_count: number;
	size: number;
	has_issues: boolean;
	has_wiki: boolean;
	has_projects: boolean;
	clone_url: string;
	ssh_url: string;
	topics: string[];
	created_at: string;
	updated_at: string;
	license: { spdx_id: string; name: string } | null;
}

export interface Branch {
	name: string;
	protected: boolean;
}

async function gh(token: string, path: string, init?: RequestInit) {
	const res = await fetch(API + path, {
		...init,
		headers: {
			Authorization: `Bearer ${token}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28',
			...(init?.headers ?? {})
		}
	});
	if (!res.ok) {
		const body = await res.text();
		throw new Error(`GitHub ${res.status}: ${body}`);
	}
	return res;
}

export async function getUser(token: string) {
	return (await gh(token, '/user')).json();
}

// Repos owned by user, most-recently pushed first.
export async function listRepos(token: string): Promise<Repo[]> {
	const res = await gh(token, '/user/repos?affiliation=owner&sort=pushed&per_page=100');
	return res.json();
}

export async function getRepo(token: string, owner: string, repo: string): Promise<RepoDetail> {
	return (await gh(token, `/repos/${owner}/${repo}`)).json();
}

export async function listBranches(
	token: string,
	owner: string,
	repo: string
): Promise<Branch[]> {
	return (await gh(token, `/repos/${owner}/${repo}/branches?per_page=100`)).json();
}

export async function getLanguages(
	token: string,
	owner: string,
	repo: string
): Promise<Record<string, number>> {
	return (await gh(token, `/repos/${owner}/${repo}/languages`)).json();
}

export interface ContentEntry {
	name: string;
	path: string;
	type: 'file' | 'dir' | 'symlink' | 'submodule';
	size: number;
	sha: string;
	html_url: string | null;
}

export interface FileContent extends ContentEntry {
	encoding: string;
	content: string; // base64
	download_url: string | null;
}

// Browse a path: returns an array for directories, a single object for files.
export async function getContents(
	token: string,
	owner: string,
	repo: string,
	path = '',
	ref?: string
): Promise<ContentEntry[] | FileContent> {
	const segs = path
		? '/' + path.split('/').filter(Boolean).map(encodeURIComponent).join('/')
		: '';
	const q = ref ? `?ref=${encodeURIComponent(ref)}` : '';
	return (await gh(token, `/repos/${owner}/${repo}/contents${segs}${q}`)).json();
}

// Replace the repo's topic list.
export async function setTopics(
	token: string,
	owner: string,
	repo: string,
	names: string[]
): Promise<string[]> {
	const res = await gh(token, `/repos/${owner}/${repo}/topics`, {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ names })
	});
	return (await res.json()).names;
}

export async function listCommits(
	token: string,
	owner: string,
	repo: string
): Promise<Commit[]> {
	const res = await gh(token, `/repos/${owner}/${repo}/commits?per_page=15`);
	return res.json();
}

// Patch any subset of repo settings (name, description, private, …).
export async function updateRepo(
	token: string,
	owner: string,
	repo: string,
	patch: Record<string, unknown>
): Promise<Repo> {
	const res = await gh(token, `/repos/${owner}/${repo}`, {
		method: 'PATCH',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(patch)
	});
	return res.json();
}

export interface CreateRepoOptions {
	name: string;
	description?: string;
	private?: boolean;
	auto_init?: boolean;
}

export async function createRepo(token: string, opts: CreateRepoOptions): Promise<Repo> {
	const res = await gh(token, '/user/repos', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(opts)
	});
	return res.json();
}

// Requires delete_repo scope.
export async function deleteRepo(token: string, owner: string, repo: string): Promise<void> {
	await gh(token, `/repos/${owner}/${repo}`, { method: 'DELETE' });
}

// Revoke this OAuth token at GitHub (true disconnect, not just local logout).
// Uses Basic auth with the OAuth app's client_id:client_secret.
export async function revokeToken(
	clientId: string,
	clientSecret: string,
	token: string
): Promise<void> {
	const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
	const res = await fetch(`${API}/applications/${clientId}/token`, {
		method: 'DELETE',
		headers: {
			Authorization: `Basic ${basic}`,
			Accept: 'application/vnd.github+json',
			'X-GitHub-Api-Version': '2022-11-28',
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({ access_token: token })
	});
	// 204 = revoked, 404 = already gone. Both fine.
	if (!res.ok && res.status !== 404) {
		throw new Error(`GitHub revoke ${res.status}: ${await res.text()}`);
	}
}
