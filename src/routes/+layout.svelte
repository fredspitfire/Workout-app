<script lang="ts">
	import '../app.css';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import NavBar from '#lib/ui/NavBar.svelte';
	import Snackbar from '#lib/ui/Snackbar.svelte';

	let { children } = $props();

	/** Full-screen task screens (lifting, riding) hide the tab bar like a native app. */
	const immersive = $derived((/^\/(workout|ride|wahoo)/).test(page.url.pathname));

	// M3 fade-through between destinations, where the browser supports it.
	onNavigate((nav) => {
		if (nav.shallow && nav.type === 'goto') return;
		if (!document.startViewTransition || nav.from?.url.pathname === nav.to?.url.pathname) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await nav.complete;
			});
		});
	});
</script>

<div class="app" class:immersive>
	{@render children()}
</div>
{#if !immersive}<NavBar />{/if}
<Snackbar withNav={!immersive} />

<style>
	.app {
		min-height: 100dvh;
		padding-bottom: calc(var(--nav-h) + env(safe-area-inset-bottom) + 24px);
	}
	.app.immersive {
		padding-bottom: env(safe-area-inset-bottom);
	}
</style>
