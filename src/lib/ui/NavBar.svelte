<script lang="ts">
	import { page } from '$app/state';
	import Icon, { type IconName } from './Icon.svelte';

	const tabs: { href: string; label: string; icon: IconName; iconOn: IconName; match: (p: string) => boolean }[] = [
		{ href: '/', label: 'Today', icon: 'home_outline', iconOn: 'home', match: (p) => p === '/' },
		{ href: '/plan', label: 'Plan', icon: 'calendar', iconOn: 'calendar', match: (p) => p.startsWith('/plan') },
		{ href: '/progress', label: 'Progress', icon: 'trending', iconOn: 'trending', match: (p) => p.startsWith('/progress') || p.startsWith('/body') },
		{ href: '/history', label: 'History', icon: 'history', iconOn: 'history', match: (p) => p.startsWith('/history') },
		{ href: '/setup', label: 'Setup', icon: 'tune', iconOn: 'tune', match: (p) => p.startsWith('/setup') }
	];
</script>

<nav class="navbar" aria-label="Main">
	{#each tabs as t}
		{@const on = t.match(page.url.pathname)}
		<a href={t.href} class="dest" class:on aria-current={on ? 'page' : undefined}>
			<span class="pill"><Icon name={on ? t.iconOn : t.icon} /></span>
			<span class="lbl">{t.label}</span>
		</a>
	{/each}
</nav>

<style>
	.navbar {
		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 30;
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		height: calc(var(--nav-h) + env(safe-area-inset-bottom));
		padding: 10px max(8px, calc((100% - 640px) / 2)) calc(12px + env(safe-area-inset-bottom));
		background: rgb(0 0 0 / 0.92);
		backdrop-filter: saturate(1.8) blur(20px);
		-webkit-backdrop-filter: saturate(1.8) blur(20px);
		border-top: 1px solid var(--c-line);
		view-transition-name: navbar;
	}
	.dest {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		color: var(--md-on-surface-variant);
		text-decoration: none;
		-webkit-user-select: none;
		user-select: none;
	}
	.pill {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 64px;
		height: 32px;
		border-radius: var(--shape-full);
		isolation: isolate;
	}
	.lbl {
		font-size: 12px;
		line-height: 16px;
	}
	.dest {
		transition: color 0.15s ease;
	}
	.dest:hover {
		color: var(--c-ink);
	}
	.dest.on {
		color: var(--c-ink);
	}
	.dest.on .lbl {
		font-weight: 600;
	}
</style>
