<script lang="ts">
	import { invalidateAll, goto } from '$app/navigation';
	import { untrack } from 'svelte';
	import type { ContentEntry } from '$lib/server/github';
	import {
		ArrowLeft,
		ExternalLink,
		Star,
		GitFork,
		Eye,
		CircleDot,
		HardDrive,
		GitBranch,
		Calendar,
		Scale,
		Link as LinkIcon,
		Lock,
		Globe,
		Archive,
		ArchiveRestore,
		Trash2,
		Check,
		Tag,
		Boxes,
		BookOpen,
		Save,
		Folder,
		File as FileIcon,
		ChevronRight,
		House,
		X
	} from '@lucide/svelte';

	let { data } = $props();
	const repo = $derived(data.repo);

	// editable fields — resync whenever loaded data changes (e.g. after a save)
	let name = $state(data.repo.name);
	let desc = $state(data.repo.description ?? '');
	let home = $state(data.repo.homepage ?? '');
	let topicsInput = $state(data.repo.topics.join(', '));
	$effect(() => {
		name = data.repo.name;
		desc = data.repo.description ?? '';
		home = data.repo.homepage ?? '';
		topicsInput = data.repo.topics.join(', ');
	});

	let busy = $state(false);
	let toast = $state<string | null>(null);
	function flash(m: string) {
		toast = m;
		setTimeout(() => (toast = null), 2500);
	}

	const base = $derived(`/api/repos/${repo.owner.login}/${repo.name}`);

	async function patch(body: Record<string, unknown>, ok: string) {
		busy = true;
		try {
			const res = await fetch(base, {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (!res.ok) return flash('Update failed');
			flash(ok);
			// a rename changes the URL — navigate to the new path
			if (typeof body.name === 'string' && body.name !== repo.name) {
				await goto(`/repo/${repo.owner.login}/${body.name}`, { invalidateAll: true });
			} else {
				await invalidateAll();
			}
		} finally {
			busy = false;
		}
	}

	async function saveDetails() {
		const body: Record<string, unknown> = {};
		if (name.trim() && name.trim() !== repo.name) body.name = name.trim();
		if (desc !== (repo.description ?? '')) body.description = desc;
		if (home !== (repo.homepage ?? '')) body.homepage = home;
		if (Object.keys(body).length === 0) return flash('Nothing changed');
		await patch(body, 'Saved');
	}

	async function saveTopics() {
		busy = true;
		try {
			const names = topicsInput.split(',').map((t) => t.trim()).filter(Boolean);
			const res = await fetch(`${base}/topics`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ names })
			});
			if (!res.ok) return flash('Topics update failed');
			flash('Topics saved');
			await invalidateAll();
		} finally {
			busy = false;
		}
	}

	async function copy(text: string, label: string) {
		await navigator.clipboard.writeText(text);
		flash(`${label} copied`);
	}

	// ── confirm dialog ──
	let dialogEl = $state<HTMLDialogElement>();
	let cd = $state({ title: '', message: '', label: 'Confirm', danger: false });
	let resolver: ((v: boolean) => void) | null = null;
	function ask(d: { title: string; message: string; label?: string; danger?: boolean }) {
		cd = { title: d.title, message: d.message, label: d.label ?? 'Confirm', danger: d.danger ?? false };
		dialogEl?.showModal();
		return new Promise<boolean>((res) => (resolver = res));
	}
	function settle(v: boolean) {
		dialogEl?.close();
		resolver?.(v);
		resolver = null;
	}

	async function toggleVisibility() {
		const makePrivate = !repo.private;
		if (!(await ask({
			title: makePrivate ? 'Make private' : 'Make public',
			message: `Set ${repo.name} to ${makePrivate ? 'private' : 'public'}?`,
			label: makePrivate ? 'Make private' : 'Make public'
		}))) return;
		await patch({ private: makePrivate }, makePrivate ? 'Now private' : 'Now public');
	}

	async function toggleArchive() {
		const archive = !repo.archived;
		if (!(await ask({
			title: archive ? 'Archive repository' : 'Unarchive repository',
			message: archive
				? `Archive ${repo.name}? It becomes read-only until unarchived.`
				: `Unarchive ${repo.name} and make it writable again?`,
			label: archive ? 'Archive' : 'Unarchive',
			danger: archive
		}))) return;
		await patch({ archived: archive }, archive ? 'Archived' : 'Unarchived');
	}

	async function remove() {
		if (!(await ask({
			title: 'Delete repository',
			message: `Permanently delete ${repo.full_name}. This cannot be undone.`,
			label: 'Delete',
			danger: true
		}))) return;
		busy = true;
		const res = await fetch(base, { method: 'DELETE' });
		if (res.ok) {
			await goto('/');
		} else {
			busy = false;
			flash('Delete failed (needs delete_repo scope)');
		}
	}

	function fmt(d: string) {
		return new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	}
	function size(kb: number) {
		return kb < 1024 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`;
	}

	const STATS = $derived<[string, string | number, typeof Star][]>([
		['Stars', repo.stargazers_count, Star],
		['Forks', repo.forks_count, GitFork],
		['Watchers', repo.subscribers_count, Eye],
		['Open issues', repo.open_issues_count, CircleDot],
		['Size', size(repo.size), HardDrive],
		['Default', repo.default_branch, GitBranch],
		['Created', fmt(repo.created_at), Calendar],
		['License', repo.license?.spdx_id ?? '—', Scale]
	]);

	const langTotal = $derived(Object.values(data.languages).reduce((a, b) => a + b, 0) || 1);
	const langs = $derived(
		Object.entries(data.languages)
			.sort((a, b) => b[1] - a[1])
			.map(([lang, bytes]) => ({ lang, pct: Math.round((bytes / langTotal) * 100) }))
	);

	// route GitHub commit/PR links through DiffsHub's fast diff viewer
	function diffs(url: string) {
		return url.replace('github.com', 'diffshub.com');
	}

	// ── file explorer (GitHub Contents API) ──
	let path = $state('');
	let fileRef = $state(data.repo.default_branch);
	let entries = $state<ContentEntry[]>([]);
	let explLoading = $state(false);
	let fileView = $state<{ path: string; text: string; url: string | null; tooBig: boolean } | null>(null);

	const crumbs = $derived(path ? path.split('/') : []);

	function sortEntries(list: ContentEntry[]) {
		return [...list].sort((a, b) =>
			a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1
		);
	}

	async function browse(p = '') {
		fileView = null;
		explLoading = true;
		try {
			const res = await fetch(`${base}/contents?path=${encodeURIComponent(p)}&ref=${encodeURIComponent(fileRef)}`);
			if (!res.ok) return flash('Could not load folder');
			const json = await res.json();
			if (Array.isArray(json)) {
				entries = sortEntries(json);
				path = p;
			}
		} finally {
			explLoading = false;
		}
	}

	async function openEntry(e: ContentEntry) {
		if (e.type === 'dir') return browse(e.path);
		explLoading = true;
		try {
			const res = await fetch(`${base}/contents?path=${encodeURIComponent(e.path)}&ref=${encodeURIComponent(fileRef)}`);
			if (!res.ok) return flash('Could not load file');
			const f = await res.json();
			if (f.content) {
				const bytes = Uint8Array.from(atob(f.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
				const text = new TextDecoder().decode(bytes);
				fileView = { path: e.path, text, url: f.html_url, tooBig: false };
			} else {
				fileView = { path: e.path, text: '', url: e.html_url, tooBig: true };
			}
		} finally {
			explLoading = false;
		}
	}

	// load root on mount and whenever the branch changes (resets to root)
	$effect(() => {
		fileRef; // track
		untrack(() => browse(''));
	});
</script>

<svelte:head><title>{repo.full_name} · GitMaster</title></svelte:head>

{#if toast}
	<div class="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded border border-[var(--line-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm shadow-xl">
		<span class="text-[var(--lime-deep)]"><Check class="size-4" /></span>
		{toast}
	</div>
{/if}

<dialog bind:this={dialogEl} class="confirm" oncancel={() => settle(false)}>
	<div class="p-6">
		<div class="flex items-center gap-2.5">
			<span class="grid size-8 place-items-center rounded-full {cd.danger ? 'bg-[var(--danger)]/12 text-[var(--danger)]' : 'bg-[var(--lime)]/40 text-[var(--ink)]'}">
				{#if cd.danger}<Trash2 class="size-4" />{:else}<Check class="size-4" />{/if}
			</span>
			<h2 class="font-bold">{cd.title}</h2>
		</div>
		<p class="mt-3 text-sm leading-relaxed text-[var(--muted)]">{cd.message}</p>
		<div class="mt-6 flex justify-end gap-2">
			<button onclick={() => settle(false)} class="btn-ghost px-3 py-1.5 text-sm">Cancel</button>
			<button onclick={() => settle(true)} class="px-4 py-1.5 text-sm font-medium rounded-[3px] {cd.danger ? 'bg-[var(--danger)] text-white hover:brightness-95' : 'btn-lime'}">{cd.label}</button>
		</div>
	</div>
</dialog>

<div class="mx-auto max-w-4xl px-4 py-6" class:opacity-60={busy}>
	<!-- top bar -->
	<div class="flex items-center justify-between">
		<a href="/" class="btn-ghost flex items-center gap-2 px-2 py-1.5 text-sm"><ArrowLeft class="size-4" /> Repositories</a>
		<a href={repo.html_url} target="_blank" rel="noreferrer" class="btn flex items-center gap-2 px-3 py-1.5 text-sm">Open on GitHub <ExternalLink class="size-3.5" /></a>
	</div>

	<!-- header -->
	<header class="mt-5">
		<div class="flex flex-wrap items-center gap-2">
			<h1 class="text-3xl font-bold tracking-tight">{repo.name}</h1>
			<span class="chip flex items-center gap-1 px-2 py-0.5 text-[10px]">
				{#if repo.private}<Lock class="size-3" /> private{:else}<Globe class="size-3" /> public{/if}
			</span>
			{#if repo.archived}<span class="chip px-2 py-0.5 text-[10px] text-[var(--danger)]">archived</span>{/if}
			{#if repo.fork}<span class="chip px-2 py-0.5 text-[10px]">fork</span>{/if}
		</div>
		{#if repo.description}<p class="mt-2 text-[var(--muted)]">{repo.description}</p>{/if}
		{#if repo.homepage}
			<a href={repo.homepage} target="_blank" rel="noreferrer" class="mt-1 inline-flex items-center gap-1 text-sm text-[var(--lime-deep)] hover:underline">
				<Globe class="size-3.5" /> {repo.homepage}
			</a>
		{/if}
	</header>

	<!-- stats -->
	<div class="card mt-5 grid grid-cols-2 gap-px overflow-hidden bg-[var(--line)] sm:grid-cols-4">
		{#each STATS as [label, val, Ico] (label)}
			<div class="bg-[var(--surface)] p-3.5">
				<div class="flex items-center gap-1.5 text-xs text-[var(--muted)]"><Ico class="size-3.5" /> {label}</div>
				<div class="mt-1 truncate text-lg font-bold tracking-tight" title={String(val)}>{val}</div>
			</div>
		{/each}
	</div>

	<!-- languages bar -->
	{#if langs.length}
		<div class="mt-4 flex h-2 overflow-hidden rounded-[3px]">
			{#each langs as l (l.lang)}
				<div class="h-full bg-[var(--lime-deep)] first:rounded-l-[3px] last:rounded-r-[3px]" style="width:{l.pct}%; opacity:{0.4 + l.pct / 160}" title="{l.lang} {l.pct}%"></div>
			{/each}
		</div>
		<div class="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
			{#each langs.slice(0, 6) as l (l.lang)}<span>{l.lang} {l.pct}%</span>{/each}
		</div>
	{/if}

	<!-- file explorer -->
	<section class="card mt-5 p-4">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<h2 class="flex items-center gap-1.5 text-sm font-bold"><Folder class="size-4" /> Files</h2>
			<label class="flex items-center gap-1.5 text-xs text-[var(--muted)]">
				<GitBranch class="size-3.5" />
				<select bind:value={fileRef} class="field px-2 py-1 text-xs text-[var(--ink)]">
					{#each data.branches as b (b.name)}<option value={b.name}>{b.name}</option>{/each}
				</select>
			</label>
		</div>

		<!-- breadcrumb -->
		<div class="mt-3 flex flex-wrap items-center gap-1 text-sm">
			<button onclick={() => browse('')} class="btn-ghost flex items-center gap-1 px-1.5 py-1" aria-label="Root"><House class="size-3.5" /></button>
			{#each crumbs as seg, i (i)}
				<ChevronRight class="size-3.5 text-[var(--muted)]" />
				<button onclick={() => browse(crumbs.slice(0, i + 1).join('/'))} class="btn-ghost px-1.5 py-1 font-mono text-xs">{seg}</button>
			{/each}
		</div>

		{#if fileView}
			<!-- file viewer -->
			<div class="mt-3 overflow-hidden rounded-[3px] border border-[var(--line)]">
				<div class="flex items-center justify-between gap-2 border-b border-[var(--line)] bg-[var(--surface-2)] px-3 py-2">
					<span class="truncate font-mono text-xs">{fileView.path}</span>
					<div class="flex items-center gap-1">
						{#if fileView.url}
							<a href={fileView.url} target="_blank" rel="noreferrer" class="btn-ghost grid size-7 place-items-center" title="Open on GitHub"><ExternalLink class="size-3.5" /></a>
						{/if}
						<button onclick={() => (fileView = null)} class="btn-ghost grid size-7 place-items-center" aria-label="Close"><X class="size-3.5" /></button>
					</div>
				</div>
				{#if fileView.tooBig}
					<p class="p-4 text-sm text-[var(--muted)]">File too large to preview here — open it on GitHub.</p>
				{:else}
					<pre class="max-h-96 overflow-auto bg-[var(--surface)] p-3 font-mono text-xs leading-relaxed"><code>{fileView.text}</code></pre>
				{/if}
			</div>
		{:else}
			<!-- directory listing -->
			<ul class="mt-3 divide-y divide-[var(--line)] {explLoading ? 'opacity-50' : ''}">
				{#if path}
					<li><button onclick={() => browse(crumbs.slice(0, -1).join('/'))} class="flex w-full items-center gap-2 py-1.5 text-sm text-[var(--muted)] hover:text-[var(--ink)]"><ArrowLeft class="size-3.5" /> ..</button></li>
				{/if}
				{#each entries as e (e.path)}
					<li>
						<button onclick={() => openEntry(e)} class="flex w-full items-center gap-2 py-1.5 text-left text-sm hover:text-[var(--lime-deep)]">
							{#if e.type === 'dir'}<Folder class="size-4 text-[var(--lime-deep)]" />{:else}<FileIcon class="size-4 text-[var(--muted)]" />{/if}
							<span class="truncate font-mono text-xs">{e.name}</span>
						</button>
					</li>
				{:else}
					<li class="py-3 text-sm text-[var(--muted)]">{explLoading ? 'Loading…' : 'Empty.'}</li>
				{/each}
			</ul>
		{/if}
	</section>

	<!-- edit details -->
	<section class="card mt-4 p-4">
		<h2 class="text-sm font-bold">Details</h2>
		<div class="mt-3 grid gap-3">
			<label class="text-xs text-[var(--muted)]">Name<input bind:value={name} class="field mt-1 w-full px-3 py-2 text-sm text-[var(--ink)]" /></label>
			<label class="text-xs text-[var(--muted)]">Description<input bind:value={desc} placeholder="What is it?" class="field mt-1 w-full px-3 py-2 text-sm text-[var(--ink)]" /></label>
			<label class="text-xs text-[var(--muted)]">Homepage<input bind:value={home} placeholder="https://…" class="field mt-1 w-full px-3 py-2 text-sm text-[var(--ink)]" /></label>
		</div>
		<button onclick={saveDetails} disabled={busy} class="btn-lime mt-3 flex items-center gap-1.5 px-4 py-1.5 text-sm disabled:opacity-40"><Save class="size-4" /> Save</button>
	</section>

	<!-- clone urls -->
	<section class="card mt-4 p-4">
		<h2 class="text-sm font-bold">Clone</h2>
		<div class="mt-3 space-y-2">
			{#each [['HTTPS', repo.clone_url], ['SSH', repo.ssh_url]] as [label, url] (label)}
				<div class="flex items-center gap-2">
					<span class="w-12 text-xs text-[var(--muted)]">{label}</span>
					<input readonly value={url} class="field min-w-0 flex-1 px-2.5 py-1.5 font-mono text-xs text-[var(--ink)]" />
					<button onclick={() => copy(url, `${label} URL`)} class="btn flex items-center gap-1.5 px-3 py-1.5 text-xs"><LinkIcon class="size-3.5" /> Copy</button>
				</div>
			{/each}
		</div>
	</section>

	<!-- topics -->
	<section class="card mt-4 p-4">
		<h2 class="flex items-center gap-1.5 text-sm font-bold"><Tag class="size-4" /> Topics</h2>
		{#if repo.topics.length}
			<div class="mt-3 flex flex-wrap gap-1.5">
				{#each repo.topics as t (t)}<span class="chip px-2 py-0.5 text-xs lowercase">{t}</span>{/each}
			</div>
		{/if}
		<div class="mt-3 flex items-center gap-2">
			<input bind:value={topicsInput} placeholder="comma, separated, topics" class="field min-w-0 flex-1 px-3 py-2 text-sm text-[var(--ink)]" />
			<button onclick={saveTopics} disabled={busy} class="btn-lime px-4 py-2 text-sm disabled:opacity-40">Save</button>
		</div>
	</section>

	<!-- features + default branch -->
	<section class="card mt-4 p-4">
		<h2 class="text-sm font-bold">Settings</h2>
		<div class="mt-3 flex flex-wrap items-center gap-4 text-sm">
			<label class="flex items-center gap-1.5"><input type="checkbox" checked={repo.has_issues} onchange={(e) => patch({ has_issues: e.currentTarget.checked }, 'Updated')} /> <CircleDot class="size-3.5" /> Issues</label>
			<label class="flex items-center gap-1.5"><input type="checkbox" checked={repo.has_projects} onchange={(e) => patch({ has_projects: e.currentTarget.checked }, 'Updated')} /> <Boxes class="size-3.5" /> Projects</label>
			<label class="flex items-center gap-1.5"><input type="checkbox" checked={repo.has_wiki} onchange={(e) => patch({ has_wiki: e.currentTarget.checked }, 'Updated')} /> <BookOpen class="size-3.5" /> Wiki</label>
		</div>
		<div class="mt-4 flex flex-wrap items-center gap-2 text-sm">
			<span class="flex items-center gap-1.5 text-[var(--muted)]"><GitBranch class="size-3.5" /> Default branch</span>
			<select
				value={repo.default_branch}
				onchange={(e) => patch({ default_branch: e.currentTarget.value }, 'Default branch updated')}
				class="field px-2 py-1.5 text-sm text-[var(--ink)]"
			>
				{#each data.branches as b (b.name)}<option value={b.name}>{b.name}</option>{/each}
			</select>
		</div>
	</section>

	<!-- branches + commits -->
	<div class="mt-4 grid gap-4 sm:grid-cols-2">
		<section class="card p-4">
			<h2 class="text-sm font-bold">Branches <span class="text-[var(--muted)]">({data.branches.length})</span></h2>
			<ul class="mt-3 space-y-1.5 text-sm">
				{#each data.branches.slice(0, 12) as b (b.name)}
					<li class="flex items-center gap-2">
						<GitBranch class="size-3.5 text-[var(--muted)]" />
						<span class="truncate font-mono text-xs">{b.name}</span>
						{#if b.name === repo.default_branch}<span class="chip px-1.5 py-0 text-[10px]">default</span>{/if}
						{#if b.protected}<span class="chip px-1.5 py-0 text-[10px]">protected</span>{/if}
					</li>
				{/each}
			</ul>
		</section>

		<section class="card p-4">
			<h2 class="text-sm font-bold">Recent commits</h2>
			<p class="mt-0.5 text-xs text-[var(--muted)]">Diffs open in DiffsHub</p>
			<ul class="mt-3 space-y-1.5 text-sm">
				{#each data.commits.slice(0, 12) as c (c.sha)}
					<li class="flex items-baseline gap-2">
						<a href={diffs(c.html_url)} target="_blank" rel="noreferrer" title="View diff on DiffsHub" class="font-mono text-xs text-[var(--lime-deep)] hover:underline">{c.sha.slice(0, 7)}</a>
						<span class="truncate text-xs">{c.commit.message.split('\n')[0]}</span>
					</li>
				{:else}
					<li class="text-xs text-[var(--muted)]">No commits.</li>
				{/each}
			</ul>
		</section>
	</div>

	<!-- danger zone -->
	<section class="mt-4 rounded-[3px] border border-[var(--danger)]/40 p-4">
		<h2 class="text-sm font-bold text-[var(--danger)]">Danger zone</h2>
		<div class="mt-3 flex flex-wrap items-center gap-3 text-sm">
			<button onclick={toggleVisibility} class="btn flex items-center gap-1.5 px-3 py-1.5">
				{#if repo.private}<Globe class="size-4" /> Make public{:else}<Lock class="size-4" /> Make private{/if}
			</button>
			<button onclick={toggleArchive} class="btn flex items-center gap-1.5 px-3 py-1.5">
				{#if repo.archived}<ArchiveRestore class="size-4" /> Unarchive{:else}<Archive class="size-4" /> Archive{/if}
			</button>
			<button onclick={remove} class="ml-auto flex items-center gap-1.5 rounded-[3px] bg-[var(--danger)] px-3 py-1.5 font-medium text-white hover:brightness-95">
				<Trash2 class="size-4" /> Delete
			</button>
		</div>
	</section>
</div>
