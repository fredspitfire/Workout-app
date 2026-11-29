<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, children }: { title: string; children: Snippet } = $props();

	let dlg: HTMLDialogElement;
	let closing = $state(false);
	let dragY = $state(0);
	let dragging = $state(false);

	export function open() {
		closing = false;
		dragY = 0;
		if (!dlg.open) dlg.showModal();
	}
	export function close() {
		if (!dlg.open || closing) return;
		closing = true;
	}
	function onAnimEnd(e: AnimationEvent) {
		if (closing && e.target === dlg) {
			closing = false;
			dragY = 0;
			dlg.close();
		}
	}
	function onCancel(e: Event) {
		e.preventDefault(); // Esc / back: animate out instead of vanishing
		close();
	}
	function onBackdrop(e: MouseEvent) {
		if (e.target === dlg) close(); // the dialog box itself is the scrim area
	}

	// Drag the handle down to dismiss, like a native bottom sheet.
	let startY = 0;
	function down(e: PointerEvent) {
		dragging = true;
		startY = e.clientY;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function move(e: PointerEvent) {
		if (dragging) dragY = Math.max(0, e.clientY - startY);
	}
	function up() {
		if (!dragging) return;
		dragging = false;
		if (dragY > 90) close();
		else dragY = 0;
	}
</script>

<dialog
	bind:this={dlg}
	class="sheet"
	class:closing
	aria-label={title}
	oncancel={onCancel}
	onclick={onBackdrop}
	onanimationend={onAnimEnd}
>
	<div
		class="panel"
		style:transform={dragY ? `translateY(${dragY}px)` : undefined}
		style:transition={dragging ? 'none' : undefined}
	>
		<div class="grip" role="button" tabindex="-1" aria-label="Drag down to close" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
			<span class="handle"></span>
			<h2 class="title-l">{title}</h2>
		</div>
		<div class="body">{@render children()}</div>
	</div>
</dialog>

<style>
	.sheet {
		position: fixed;
		inset: auto 0 0 0;
		width: 100%;
		max-width: 640px;
		max-height: 100dvh;
		margin: 0 auto;
		padding: 0;
		border: none;
		background: transparent;
		color: var(--md-on-surface);
		overflow: visible;
		animation: sheet-in 0.4s var(--ease-emph-decel);
	}
	.sheet::backdrop {
		background: rgb(0 0 0 / 0.6);
		animation: scrim-in 0.3s linear;
	}
	.sheet.closing {
		animation: sheet-out 0.2s var(--ease-emph-accel) forwards;
	}
	.sheet.closing::backdrop {
		animation: scrim-out 0.2s linear forwards;
	}
	.panel {
		background: var(--c-raised);
		border-radius: var(--shape-xl) var(--shape-xl) 0 0;
		max-height: 90dvh;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding-bottom: calc(24px + env(safe-area-inset-bottom));
		transition: transform 0.25s var(--ease-emph-decel);
	}
	/* on the Graphite sheet, controls step up to Control Charcoal */
	.panel :global(.chip:not(.selected)) {
		background: var(--c-control);
	}
	.grip {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: 0 24px 8px;
		background: inherit;
		touch-action: none;
		cursor: grab;
	}
	.handle {
		display: block;
		width: 32px;
		height: 4px;
		margin: 0 auto;
		border-radius: var(--shape-full);
		background: var(--md-on-surface-variant);
		opacity: 0.4;
		position: relative;
		top: 22px;
	}
	.grip h2 {
		padding-top: 44px;
	}
	.body {
		padding: 8px 24px 0;
	}
	@keyframes sheet-in {
		from {
			transform: translateY(100%);
		}
	}
	@keyframes sheet-out {
		to {
			transform: translateY(100%);
		}
	}
	@keyframes scrim-in {
		from {
			opacity: 0;
		}
	}
	@keyframes scrim-out {
		to {
			opacity: 0;
		}
	}
</style>
