<script lang="ts">
	import { page } from '$app/state';
	import { Compass, TriangleAlert, ServerCrash, House, RotateCw } from '@lucide/svelte';

	const status = $derived(page.status);
	const is404 = $derived(status === 404);
	const is5xx = $derived(status >= 500);

	const Icon = $derived(is404 ? Compass : is5xx ? ServerCrash : TriangleAlert);

	const heading = $derived(
		is404 ? 'Page not found' : is5xx ? 'Something broke on our end' : 'Something went wrong'
	);
	const blurb = $derived(
		is404
			? 'That route doesn’t exist. Check the address, or head back to your repositories.'
			: is5xx
				? 'The server hit an unexpected error. Try again in a moment.'
				: (page.error?.message ?? 'An unexpected error occurred.')
	);
</script>

<svelte:head><title>{status} · GitMaster</title></svelte:head>

<div class="grid min-h-screen place-items-center px-5">
	<div class="w-full max-w-md text-center">
		<div class="card mx-auto inline-flex size-16 items-center justify-center rounded-2xl">
			<Icon class="size-7 text-[var(--lime-deep)]" strokeWidth={1.75} />
		</div>

		<div class="mt-6 text-5xl font-medium tracking-tight tabular-nums">{status}</div>
		<h1 class="mt-2 text-lg font-bold">{heading}</h1>
		<p class="mt-2 text-sm leading-relaxed text-[var(--muted)]">{blurb}</p>

		{#if page.error?.message && !is404}
			<p class="mt-4 inline-block max-w-full truncate rounded-lg bg-[var(--surface-2)] px-3 py-1.5 font-mono text-xs text-[var(--muted)]">
				{page.error.message}
			</p>
		{/if}

		<div class="mt-7 flex items-center justify-center gap-2">
			<a href="/" class="btn-lime flex items-center gap-2 px-4 py-2.5 text-sm">
				<House class="size-4" strokeWidth={1.75} /> Back home
			</a>
			{#if is5xx}
				<button onclick={() => location.reload()} class="btn flex items-center gap-2 px-4 py-2.5 text-sm">
					<RotateCw class="size-4" strokeWidth={1.75} /> Retry
				</button>
			{/if}
		</div>
	</div>
</div>
