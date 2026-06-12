<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import type { Repo, Commit } from '$lib/server/github';
	import {
		GitCommitHorizontal,
		Link,
		Pencil,
		Eye,
		Trash2,
		Share2,
		LogOut,
		Power,
		Plus,
		Search,
		Star,
		Code,
		Clock,
		ExternalLink,
		X,
		Lock,
		FolderGit2,
		ArrowRight,
		Check
	} from '@lucide/svelte';

	const ICONS: Record<string, typeof Check> = {
		commit: GitCommitHorizontal,
		link: Link,
		pencil: Pencil,
		eye: Eye,
		trash: Trash2,
		share: Share2,
		logout: LogOut,
		power: Power,
		plus: Plus,
		search: Search,
		star: Star,
		code: Code,
		clock: Clock,
		external: ExternalLink,
		x: X,
		lock: Lock,
		box: FolderGit2,
		arrow: ArrowRight,
		check: Check
	};

	let { data } = $props();

	const repos = $derived<Repo[]>(data.repos);

	let query = $state('');
	const filtered = $derived(
		query.trim()
			? repos.filter((r) => {
					const q = query.trim().toLowerCase();
					return (
						r.name.toLowerCase().includes(q) || (r.description?.toLowerCase().includes(q) ?? false)
					);
				})
			: repos
	);

	const stats = $derived({
		total: repos.length,
		priv: repos.filter((r) => r.private).length,
		pub: repos.filter((r) => !r.private).length,
		langs: new Set(repos.map((r) => r.language).filter(Boolean)).size
	});

	// ── native confirm dialog ──
	let dialogEl = $state<HTMLDialogElement>();
	let confirmData = $state({ title: '', message: '', label: 'Confirm', danger: false });
	let resolver: ((v: boolean) => void) | null = null;

	function askConfirm(d: {
		title: string;
		message: string;
		label?: string;
		danger?: boolean;
	}): Promise<boolean> {
		confirmData = { title: d.title, message: d.message, label: d.label ?? 'Confirm', danger: d.danger ?? false };
		dialogEl?.showModal();
		return new Promise((res) => (resolver = res));
	}
	function settle(v: boolean) {
		dialogEl?.close();
		resolver?.(v);
		resolver = null;
	}

	let busy = $state<string | null>(null);
	let editing = $state<string | null>(null);
	let editName = $state('');
	let editDesc = $state('');
	let openCommits = $state<string | null>(null);
	let commits = $state<Commit[]>([]);
	let commitsLoading = $state(false);
	let shareUrl = $state<string | null>(null);
	let toast = $state<string | null>(null);

	const transferExpired = page.url.searchParams.get('transfer') === 'expired';
	const disconnected = page.url.searchParams.get('disconnected') === '1';

	function flash(msg: string) {
		toast = msg;
		setTimeout(() => (toast = null), 2500);
	}

	function login() {
		const w = 720;
		const h = 720;
		const left = window.screenX + (window.outerWidth - w) / 2;
		const top = window.screenY + (window.outerHeight - h) / 2;
		const popup = window.open(
			'/auth/login',
			'gitmaster-login',
			`width=${w},height=${h},left=${left},top=${top}`
		);
		function onMsg(e: MessageEvent) {
			if (e.data?.type === 'gitmaster-auth') {
				window.removeEventListener('message', onMsg);
				if (e.data.ok) invalidateAll();
				else flash('Login failed');
			}
		}
		window.addEventListener('message', onMsg);
		const timer = setInterval(() => {
			if (popup?.closed) {
				clearInterval(timer);
				invalidateAll();
			}
		}, 800);
	}

	async function logout() {
		await fetch('/auth/logout', { method: 'POST' });
		invalidateAll();
	}

	async function viewCommits(repo: Repo) {
		if (openCommits === repo.full_name) {
			openCommits = null;
			return;
		}
		openCommits = repo.full_name;
		commitsLoading = true;
		commits = [];
		try {
			const res = await fetch(`/api/repos/${repo.owner.login}/${repo.name}/commits`);
			commits = res.ok ? await res.json() : [];
		} finally {
			commitsLoading = false;
		}
	}

	function startEdit(repo: Repo) {
		editing = repo.full_name;
		editName = repo.name;
		editDesc = repo.description ?? '';
	}

	async function patchRepo(repo: Repo, patch: Record<string, unknown>, ok: string) {
		busy = repo.full_name;
		try {
			const res = await fetch(`/api/repos/${repo.owner.login}/${repo.name}`, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(patch)
			});
			if (res.ok) {
				flash(ok);
				await invalidateAll();
				return true;
			}
			flash('Update failed');
			return false;
		} finally {
			busy = null;
		}
	}

	async function saveEdit(repo: Repo) {
		const name = editName.trim();
		const patch: Record<string, unknown> = {};
		if (name && name !== repo.name) patch.name = name;
		if (editDesc !== (repo.description ?? '')) patch.description = editDesc;
		if (Object.keys(patch).length === 0) {
			editing = null;
			return;
		}
		if (await patchRepo(repo, patch, 'Saved')) editing = null;
	}

	async function toggleVisibility(repo: Repo) {
		const makePrivate = !repo.private;
		const ok = await askConfirm({
			title: makePrivate ? 'Make private' : 'Make public',
			message: `Set ${repo.name} to ${makePrivate ? 'private' : 'public'}?`,
			label: makePrivate ? 'Make private' : 'Make public'
		});
		if (!ok) return;
		await patchRepo(repo, { private: makePrivate }, makePrivate ? 'Now private' : 'Now public');
	}

	async function remove(repo: Repo) {
		const ok = await askConfirm({
			title: 'Delete repository',
			message: `Permanently delete ${repo.full_name}. This cannot be undone.`,
			label: 'Delete',
			danger: true
		});
		if (!ok) return;
		busy = repo.full_name;
		try {
			const res = await fetch(`/api/repos/${repo.owner.login}/${repo.name}`, { method: 'DELETE' });
			if (res.ok) {
				flash(`Deleted ${repo.name}`);
				await invalidateAll();
			} else {
				flash('Delete failed (needs delete_repo scope)');
			}
		} finally {
			busy = null;
		}
	}

	async function copy(text: string, label: string) {
		await navigator.clipboard.writeText(text);
		flash(`${label} copied`);
	}

	async function shareSession() {
		const res = await fetch('/auth/transfer', { method: 'POST' });
		if (!res.ok) return flash('Could not create link');
		const { url } = await res.json();
		shareUrl = url;
		await navigator.clipboard.writeText(url);
		flash('Session link copied — paste in another browser');
	}

	async function disconnect() {
		const ok = await askConfirm({
			title: 'Disconnect GitHub',
			message: 'This revokes the OAuth token at GitHub — you’ll re-approve on next login.',
			label: 'Disconnect',
			danger: true
		});
		if (!ok) return;
		await fetch('/auth/disconnect', { method: 'POST' });
		invalidateAll();
	}

	// --- create repo ---
	let createDialogEl = $state<HTMLDialogElement>();
	let newName = $state('');
	let newDesc = $state('');
	let newPrivate = $state(true);
	let newInit = $state(true);
	let creating = $state(false);

	function openCreate() {
		newName = '';
		newDesc = '';
		newPrivate = true;
		newInit = true;
		createDialogEl?.showModal();
	}

	async function createRepo() {
		const name = newName.trim();
		if (!name) return;
		creating = true;
		try {
			const res = await fetch('/api/repos', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name,
					description: newDesc.trim() || undefined,
					private: newPrivate,
					auto_init: newInit
				})
			});
			if (res.ok) {
				flash(`Created ${name}`);
				createDialogEl?.close();
				await invalidateAll();
			} else {
				const e = await res.json().catch(() => ({}));
				flash(`Create failed${e.message ? `: ${e.message}` : ''}`);
			}
		} finally {
			creating = false;
		}
	}

	function rel(date: string) {
		const d = (Date.now() - new Date(date).getTime()) / 1000;
		if (d < 60) return 'just now';
		if (d < 3600) return `${Math.floor(d / 60)}m ago`;
		if (d < 86400) return `${Math.floor(d / 3600)}h ago`;
		return `${Math.floor(d / 86400)}d ago`;
	}

	const FEATURES = [
		{ icon: 'commit', title: 'Latest commits', desc: 'Read any repo’s recent history inline — no tab-hopping.' },
		{ icon: 'pencil', title: 'Rename & describe', desc: 'Edit name and description together, saved in one go.' },
		{ icon: 'eye', title: 'Visibility toggle', desc: 'Flip public and private in place. No buried settings page.' },
		{ icon: 'plus', title: 'New repos', desc: 'Name it, init a README, pick visibility — live in seconds.' },
		{ icon: 'share', title: 'Session relay', desc: 'A one-time link carries your login into another browser.' },
		{ icon: 'power', title: 'True disconnect', desc: 'Revoke the OAuth token at GitHub, not just a local logout.' }
	];
</script>

<!-- ───────── icons (Lucide) ───────── -->
{#snippet icon(name: string, cls = 'size-4')}
	{@const Cmp = ICONS[name]}
	<Cmp class={cls} strokeWidth={1.75} />
{/snippet}

{#snippet brand(size: string)}
	<span class="flex items-center gap-2.5">
		<span class="grid place-items-center rounded-[3px] bg-[var(--lime)] text-[#06101e] {size}">
			<FolderGit2 class="size-[58%]" strokeWidth={1.75} />
		</span>
		<span class="font-medium tracking-tight">GitMaster</span>
	</span>
{/snippet}

<svelte:head><title>GitMaster — minimal GitHub control</title></svelte:head>

{#if toast}
	<div
		class="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded border border-[var(--line-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm shadow-xl"
	>
		<span class="text-[var(--lime-deep)]">{@render icon('check')}</span>
		{toast}
	</div>
{/if}

<dialog bind:this={dialogEl} class="confirm" oncancel={() => settle(false)}>
	<div class="p-6">
		<div class="flex items-center gap-2.5">
			<span
				class="grid size-8 place-items-center rounded-full {confirmData.danger
					? 'bg-[var(--danger)]/12 text-[var(--danger)]'
					: 'bg-[var(--lime)]/40 text-[var(--ink)]'}"
			>
				{@render icon(confirmData.danger ? 'trash' : 'check', 'size-4')}
			</span>
			<h2 class="font-bold">{confirmData.title}</h2>
		</div>
		<p class="mt-3 text-sm leading-relaxed text-[var(--muted)]">{confirmData.message}</p>
		<div class="mt-6 flex justify-end gap-2">
			<button onclick={() => settle(false)} class="btn-ghost px-3 py-1.5 text-sm">Cancel</button>
			<button
				onclick={() => settle(true)}
				class="px-4 py-1.5 text-sm font-medium rounded-[10px] {confirmData.danger
					? 'bg-[var(--danger)] text-white hover:brightness-95'
					: 'btn-lime'}"
			>
				{confirmData.label}
			</button>
		</div>
	</div>
</dialog>

<!-- create repo dialog -->
<dialog bind:this={createDialogEl} class="confirm">
	<div class="p-6">
		<div class="flex items-center gap-2.5">
			<span class="grid size-8 place-items-center rounded-full bg-[var(--lime)]/40 text-[var(--ink)]">
				{@render icon('plus', 'size-4')}
			</span>
			<h2 class="font-bold">New repository</h2>
		</div>

		<div class="mt-4 flex flex-col gap-3">
			<label class="text-xs text-[var(--muted)]">
				Name
				<input
					bind:value={newName}
					placeholder="repo-name"
					onkeydown={(e) => e.key === 'Enter' && createRepo()}
					class="field mt-1 w-full px-3 py-2 text-sm text-[var(--ink)]"
				/>
			</label>
			<label class="text-xs text-[var(--muted)]">
				Description (optional)
				<input
					bind:value={newDesc}
					placeholder="What is it?"
					class="field mt-1 w-full px-3 py-2 text-sm text-[var(--ink)]"
				/>
			</label>
			<div class="mt-1 flex flex-wrap items-center gap-4 text-sm text-[var(--muted)]">
				<label class="flex items-center gap-1.5"><input type="checkbox" bind:checked={newPrivate} /> Private</label>
				<label class="flex items-center gap-1.5"><input type="checkbox" bind:checked={newInit} /> Init README</label>
			</div>
		</div>

		<div class="mt-6 flex justify-end gap-2">
			<button onclick={() => createDialogEl?.close()} class="btn-ghost px-3 py-1.5 text-sm">Cancel</button>
			<button
				onclick={createRepo}
				disabled={creating || !newName.trim()}
				class="btn-lime px-4 py-1.5 text-sm disabled:opacity-40">{creating ? 'Creating…' : 'Create'}</button
			>
		</div>
	</div>
</dialog>

{#if !data.user}
	<!-- ═════════════ LANDING ═════════════ -->
	<div class="mx-auto max-w-4xl px-5 py-6">
		<nav class="flex items-center justify-between">
			{@render brand('size-8')}
			<button onclick={login} class="btn px-4 py-2 text-sm">Sign in</button>
		</nav>

		<section class="flex flex-col items-start py-20 sm:py-28">
			<span class="chip eyebrow flex items-center gap-1.5 px-3 py-1 text-xs">
				<span class="text-[var(--lime-deep)]">{@render icon('star', 'size-3.5')}</span>
				GitHub control surface
			</span>
			<h1 class="mt-6 max-w-2xl text-4xl leading-[1.08] font-bold tracking-tight sm:text-6xl">
				Your repos,<br />minus the menus.
			</h1>
			<p class="mt-6 max-w-lg text-base leading-relaxed text-[var(--muted)]">
				Commits, renames, visibility, new repos — every day-to-day control on one calm screen.
				None of GitHub’s settings buried seven clicks deep.
			</p>

			{#if transferExpired}
				<p class="mt-5 text-sm text-[var(--muted)]">Session link expired — sign in to make a new one.</p>
			{/if}
			{#if disconnected}
				<p class="mt-5 text-sm text-[var(--lime-deep)]">Disconnected. Token revoked at GitHub.</p>
			{/if}

			<button onclick={login} class="btn-lime mt-9 flex items-center gap-2.5 px-6 py-3 text-sm">
				{@render githubMark()}
				Sign in with GitHub
			</button>
			<p class="mt-3 text-xs text-[var(--muted)]">
				OAuth popup · token stays server-side · approve once
			</p>
		</section>

		<!-- features -->
		<section class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each FEATURES as f (f.title)}
				<div class="card card-i p-5">
					<span class="grid size-9 place-items-center rounded-[10px] bg-[var(--surface-2)] text-[var(--ink)]">
						{@render icon(f.icon)}
					</span>
					<h3 class="mt-4 font-bold">{f.title}</h3>
					<p class="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{f.desc}</p>
				</div>
			{/each}
		</section>

		<!-- how it works -->
		<section class="mt-20">
			<h2 class="text-2xl font-bold tracking-tight">Three steps, no friction.</h2>
			<div class="mt-8 grid gap-4 sm:grid-cols-3">
				{#each [['Sign in', 'A GitHub popup opens, you approve, it closes itself.'], ['See everything', 'Repos sorted by activity, commits one click away.'], ['Manage fast', 'Rename, flip visibility, ship a new repo instantly.']] as [t, d], i (t)}
					<div class="card p-5">
						<span class="text-2xl font-medium text-[var(--lime-deep)]">{String(i + 1).padStart(2, '0')}</span>
						<h3 class="mt-2 font-bold">{t}</h3>
						<p class="mt-1 text-sm leading-relaxed text-[var(--muted)]">{d}</p>
					</div>
				{/each}
			</div>
			<button onclick={login} class="btn-lime mt-10 flex items-center gap-2.5 px-6 py-3 text-sm">
				{@render githubMark()}
				Get started
			</button>
		</section>

		<footer class="mt-20 py-8 text-sm text-[var(--muted)]">
			GitMaster · a minimal GitHub control surface
		</footer>
	</div>
{:else}
	<!-- ═════════════ DASHBOARD ═════════════ -->
	<div class="mx-auto max-w-6xl px-4 py-6">
		<header class="flex items-center justify-between border-b border-[var(--line)] pb-4">
			{@render brand('size-8')}
			<span class="hidden text-xs text-[var(--muted)] sm:block">minimal GitHub control</span>
		</header>

		<div class="mt-5 grid gap-4 lg:grid-cols-[256px_1fr] lg:items-start">
			<!-- ── sidebar ── -->
			<aside class="space-y-4 lg:sticky lg:top-6">
				<!-- operator -->
				<div class="card p-4">
					<div class="flex items-center gap-3">
						<img src={data.user.avatar_url} alt="" class="size-11 rounded-full border border-[var(--line)]" />
						<div class="min-w-0">
							<a
								href={data.user.html_url}
								target="_blank"
								rel="noreferrer"
								class="flex items-center gap-1 truncate font-medium hover:text-[var(--lime-deep)]"
							>
								{data.user.login}
								{@render icon('external', 'size-3.5')}
							</a>
							{#if data.user.name}
								<span class="block truncate text-xs text-[var(--muted)]">{data.user.name}</span>
							{/if}
						</div>
					</div>
				</div>

				<!-- stats -->
				<div class="card grid grid-cols-2 gap-px overflow-hidden bg-[var(--line)]">
					{#each [['Repos', stats.total], ['Langs', stats.langs], ['Public', stats.pub], ['Private', stats.priv]] as [label, n] (label)}
						<div class="bg-[var(--surface)] p-4">
							<div class="text-2xl font-medium tracking-tight">{n}</div>
							<div class="mt-0.5 text-xs text-[var(--muted)]">{label}</div>
						</div>
					{/each}
				</div>

				<!-- controls -->
				<div class="card space-y-2 p-3">
					<button onclick={shareSession} class="btn flex w-full items-center gap-2.5 px-3 py-2 text-sm">
						{@render icon('share')} Relay session
					</button>
					<button onclick={logout} class="btn-ghost flex w-full items-center gap-2.5 px-3 py-2 text-sm">
						{@render icon('logout')} Logout
					</button>
					<button
						onclick={disconnect}
						class="btn-ghost flex w-full items-center gap-2.5 px-3 py-2 text-sm hover:!text-[var(--danger)]"
					>
						{@render icon('power')} Disconnect
					</button>
				</div>
			</aside>

			<!-- ── main ── -->
			<main class="min-w-0">
				{#if shareUrl}
					<div class="card mb-4 flex items-center gap-2 p-2.5">
						<span class="pl-1 text-[var(--lime-deep)]">{@render icon('link')}</span>
						<input
							readonly
							value={shareUrl}
							class="field min-w-0 flex-1 bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-xs"
						/>
						<button onclick={() => copy(shareUrl!, 'Link')} class="btn-lime px-3 py-1.5 text-xs">Copy</button>
						<button onclick={() => (shareUrl = null)} class="btn-ghost grid size-7 place-items-center">{@render icon('x', 'size-3.5')}</button>
					</div>
				{/if}

				{#if data.reposError}
					<div class="card mb-4 flex items-center gap-2 p-3 text-sm text-[var(--danger)]">
						{@render icon('power')}{data.reposError}
					</div>
				{/if}

				<!-- toolbar -->
				<div class="flex flex-wrap items-center justify-between gap-3">
					<h2 class="flex items-baseline gap-2 text-lg font-bold tracking-tight">
						Repositories
						<span class="chip px-2 py-0.5 text-xs"
							>{query.trim() ? `${filtered.length} / ${repos.length}` : repos.length}</span
						>
					</h2>
					<div class="flex items-center gap-2">
						<div class="relative w-full max-w-xs">
							<span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]"
								>{@render icon('search', 'size-3.5')}</span
							>
							<input
								bind:value={query}
								placeholder="Filter"
								class="field w-full py-2 pr-8 pl-8 text-sm"
							/>
							{#if query}
								<button
									onclick={() => (query = '')}
									class="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center text-[var(--muted)] hover:text-[var(--ink)]"
									aria-label="Clear">{@render icon('x', 'size-3.5')}</button
								>
							{/if}
						</div>
						<button onclick={openCreate} class="btn-lime flex shrink-0 items-center gap-1.5 px-3 py-2 text-sm">
							{@render icon('plus')}
							New
						</button>
					</div>
				</div>

				<!-- repo list -->
				<ul class="mt-3 space-y-2.5">
					{#each filtered as repo (repo.id)}
						<li
							class="card card-i p-4"
							class:opacity-40={busy === repo.full_name}
							class:!border-[var(--lime-deep)]={openCommits === repo.full_name}
						>
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0 flex-1">
									{#if editing === repo.full_name}
										<div class="flex flex-col gap-2">
											<input
												bind:value={editName}
												onkeydown={(e) => e.key === 'Enter' && saveEdit(repo)}
												placeholder="name"
												class="field px-2.5 py-1.5 text-sm sm:max-w-[18rem]"
											/>
											<input
												bind:value={editDesc}
												onkeydown={(e) => e.key === 'Enter' && saveEdit(repo)}
												placeholder="description"
												class="field px-2.5 py-1.5 text-sm"
											/>
											<div class="flex items-center gap-2">
												<button onclick={() => saveEdit(repo)} class="btn-lime px-3 py-1.5 text-xs">Save</button>
												<button onclick={() => (editing = null)} class="btn-ghost px-2.5 py-1.5 text-xs">Cancel</button>
											</div>
										</div>
									{:else}
										<div class="flex items-center gap-2">
											<a
												href="/repo/{repo.owner.login}/{repo.name}"
												class="truncate font-medium hover:text-[var(--lime-deep)]">{repo.name}</a
											>
											<a
												href={repo.html_url}
												target="_blank"
												rel="noreferrer"
												class="text-[var(--muted)] hover:text-[var(--lime-deep)]"
												title="Open on GitHub"
												aria-label="Open on GitHub">{@render icon('external', 'size-3.5')}</a
											>
											{#if repo.private}
												<span class="chip flex items-center gap-1 px-1.5 py-0.5 text-[10px]">
													{@render icon('lock', 'size-3')} private
												</span>
											{/if}
										</div>
										{#if repo.description}
											<p class="mt-1 truncate text-sm text-[var(--muted)]">{repo.description}</p>
										{/if}
									{/if}
									<div class="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
										{#if repo.language}
											<span class="flex items-center gap-1 text-[var(--lime-deep)]">{@render icon('code', 'size-3.5')} {repo.language}</span>
										{/if}
										<span class="flex items-center gap-1">{@render icon('star', 'size-3.5')} {repo.stargazers_count}</span>
										<span class="flex items-center gap-1">{@render icon('clock', 'size-3.5')} {rel(repo.pushed_at)}</span>
									</div>
								</div>

								<!-- action icons -->
								<div class="flex shrink-0 items-center gap-0.5">
									<button onclick={() => viewCommits(repo)} class="btn-ghost grid size-8 place-items-center" title="Commits" aria-label="Commits">{@render icon('commit')}</button>
									<button onclick={() => copy(`${repo.html_url}.git`, 'Clone URL')} class="btn-ghost grid size-8 place-items-center" title="Copy clone URL" aria-label="Copy URL">{@render icon('link')}</button>
									<button onclick={() => startEdit(repo)} class="btn-ghost grid size-8 place-items-center" title="Edit" aria-label="Edit">{@render icon('pencil')}</button>
									<button onclick={() => toggleVisibility(repo)} class="btn-ghost grid size-8 place-items-center" title={repo.private ? 'Make public' : 'Make private'} aria-label="Toggle visibility">{@render icon('eye')}</button>
									<button onclick={() => remove(repo)} class="btn-ghost grid size-8 place-items-center hover:!bg-[var(--danger)]/10 hover:!text-[var(--danger)]" title="Delete" aria-label="Delete">{@render icon('trash')}</button>
								</div>
							</div>

							{#if openCommits === repo.full_name}
								<div class="mt-3 rounded-[10px] bg-[var(--surface-2)] p-3">
									{#if commitsLoading}
										<p class="text-xs text-[var(--muted)]">Loading commits…</p>
									{:else if commits.length === 0}
										<p class="text-xs text-[var(--muted)]">No commits.</p>
									{:else}
										<ul class="space-y-1.5">
											{#each commits as c (c.sha)}
												<li class="flex items-baseline gap-2 text-xs">
													<a href={c.html_url.replace('github.com', 'diffshub.com')} target="_blank" rel="noreferrer" title="View diff on DiffsHub" class="font-mono text-[var(--lime-deep)] hover:underline">{c.sha.slice(0, 7)}</a>
													<span class="truncate">{c.commit.message.split('\n')[0]}</span>
													{#if c.commit.author}
														<span class="ml-auto shrink-0 text-[var(--muted)]">{rel(c.commit.author.date)}</span>
													{/if}
												</li>
											{/each}
										</ul>
									{/if}
								</div>
							{/if}
						</li>
					{:else}
						<li class="card p-10 text-center text-sm text-[var(--muted)]">
							{query.trim() ? `No repos match “${query.trim()}”.` : 'No repositories yet — hit New.'}
						</li>
					{/each}
				</ul>
			</main>
		</div>
	</div>
{/if}

{#snippet githubMark()}
	<!-- GitHub brand glyph: Lucide dropped logo/brand icons, so this one stays inline. -->
	<svg viewBox="0 0 16 16" class="size-4 fill-current" aria-hidden="true"
		><path
			d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"
		/></svg
	>
{/snippet}
