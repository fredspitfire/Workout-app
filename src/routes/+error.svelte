<script lang="ts">
	import { page } from '$app/state';
	import AppBar from '#lib/ui/AppBar.svelte';
	import Icon from '#lib/ui/Icon.svelte';

	const isServer = $derived(page.status >= 500);
	const heading = $derived(page.status === 404 ? 'Page not found' : isServer ? 'Something broke' : 'That didn’t work');
</script>

<svelte:head><title>{heading} · Coach</title></svelte:head>

<AppBar title="Coach" />

<main>
	<span class="icon"><Icon name="error" size={36} /></span>
	<h2 class="headline-s">{heading}</h2>
	<p class="body-l variant">{page.error?.message ?? 'Unexpected error.'}</p>
	{#if page.error?.id}<p class="body-s variant">Reference <code>{page.error.id}</code> · error {page.status}</p>{/if}
	<a class="btn filled large" href="/">Back to Today</a>
</main>

<style>
	main {
		max-width: 480px;
		margin: 0 auto;
		padding: 48px var(--gutter);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		text-align: center;
	}
	.icon {
		display: grid;
		place-items: center;
		width: 72px;
		height: 72px;
		margin-bottom: 8px;
		border-radius: var(--shape-full);
		background: var(--md-error-container);
		color: var(--md-on-error-container);
	}
	.btn {
		margin-top: 16px;
	}
	code {
		padding: 1px 4px;
		border-radius: var(--shape-xs);
		background: var(--md-surface-container-high);
	}
</style>
