<script lang="ts">
	import { page } from '$app/state';
	import Icon, { type IconName } from './Icon.svelte';

	const tabs: { href: string; label: string; icon: IconName; iconOn: IconName; match: (p: string) => boolean }[] = [
		{ href: '/', label: 'Today', icon: 'home_outline', iconOn: 'home', match: (p) => p === '/' },
		{ href: '/plan', label: 'Plan', icon: 'calendar', iconOn: 'calendar', match: (p) => p.startsWith('/plan') },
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
		grid-template-columns: repeat(4, 1fr);
		height: calc(var(--nav-h) + env(safe-area-inset-bottom));
		padding: 10px max(8px, calc((100% - 640px) / 2)) calc(12px + env(safe-area-inset-bottom));
		background: var(--s-abyss);
		border-top: 1px solid var(--s-graphite);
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
		position: relative;
		padding-bottom: 7px;
		font-size: 12px;
		line-height: 16px;
		letter-spacing: 0.05em;
	}
	.lbl::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: 0;
		width: 100%;
		height: 3px;
		background: var(--s-mint);
		transform: translateX(-50%) scaleX(0);
		transition: transform 0.25s var(--ease-emph-decel);
	}
	.dest {
		transition: color 0.15s ease;
	}
	.dest:hover {
		color: var(--s-chalk);
	}
	.dest.on {
		color: var(--s-chalk);
	}
	.dest.on .lbl {
		font-weight: 500;
	}
	.dest.on .lbl::after {
		transform: translateX(-50%) scaleX(1);
	}
</style>
