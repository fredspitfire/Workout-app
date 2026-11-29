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
		padding: 12px max(8px, calc((100% - 640px) / 2)) calc(16px + env(safe-area-inset-bottom));
		background: var(--md-surface-container);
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
	.pill::before {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: var(--md-secondary-container);
		transform: scaleX(0.4);
		opacity: 0;
		z-index: -1;
		transition:
			transform 0.3s var(--ease-emph-decel),
			opacity 0.15s linear;
	}
	.pill::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
		background: currentColor;
		opacity: 0;
		z-index: -1;
		transition: opacity 0.15s;
	}
	.dest:hover .pill::after {
		opacity: 0.08;
	}
	.dest:active .pill::after {
		opacity: 0.12;
	}
	.lbl {
		font-size: 12px;
		line-height: 16px;
		font-weight: 500;
		letter-spacing: 0.5px;
	}
	.dest.on {
		color: var(--md-on-surface);
	}
	.dest.on .pill {
		color: var(--md-on-secondary-container);
	}
	.dest.on .pill::before {
		transform: scaleX(1);
		opacity: 1;
	}
	.dest.on .lbl {
		font-weight: 700;
	}
</style>
