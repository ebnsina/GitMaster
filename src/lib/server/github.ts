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
