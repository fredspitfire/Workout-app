<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	let {
		title,
		subtitle,
		nav,
		navLabel = 'Back',
		navIcon = 'back',
		actions
	}: {
		title: string;
		subtitle?: string;
		/** href for the leading navigation icon (back / close) */
		nav?: string;
		navLabel?: string;
		navIcon?: 'back' | 'close';
		actions?: Snippet;
	} = $props();

	let scrolled = $state(false);
	$effect(() => {
		const on = () => (scrolled = window.scrollY > 4);
		on();
		window.addEventListener('scroll', on, { passive: true });
		return () => window.removeEventListener('scroll', on);
	});
</script>

<header class="appbar" class:scrolled>
	{#if nav}
		<a class="icon-btn lead" href={nav} aria-label={navLabel}><Icon name={navIcon} /></a>
	{/if}
	<div class="titles" class:inset={!nav}>
		<h1 class="title-l">{title}</h1>
		{#if subtitle}<p class="body-m variant sub">{subtitle}</p>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
	.appbar {
		position: sticky;
		top: 0;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 64px;
		padding: calc(env(safe-area-inset-top) + 8px) max(4px, calc((100% - 640px) / 2)) 8px;
		background: var(--s-abyss);
		border-bottom: 1px solid transparent;
		transition: border-color 0.2s ease;
		view-transition-name: appbar;
	}
	.appbar.scrolled {
		border-bottom-color: var(--s-graphite);
	}
	.lead {
		color: var(--md-on-surface);
	}
	.titles {
		flex: 1;
		min-width: 0;
		padding: 0 4px;
	}
	.titles.inset {
		padding-left: 12px;
	}
	h1 {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.sub {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.actions {
		display: flex;
		align-items: center;
		padding-right: 4px;
	}
</style>
