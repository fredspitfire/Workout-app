<script lang="ts">
	import { page } from '$app/state';

	let { withNav = true }: { withNav?: boolean } = $props();

	/** Every form-action result that carries a message for the user. */
	const KEYS = ['savedMsg', 'checkinMsg', 'gameNote', 'gameError', 'rideMsg', 'syncMsg', 'notifyMsg', 'wahooMsg', 'error'] as const;
	const ERR_KEYS = new Set(['gameError', 'error']);

	function extract(f: Record<string, unknown> | null | undefined): { text: string; error: boolean } | null {
		if (!f) return null;
		const t = f.tweak as { summary?: string; ok?: boolean } | undefined;
		if (t?.summary) return { text: t.summary, error: t.ok === false };
		for (const k of KEYS) if (typeof f[k] === 'string' && f[k]) return { text: f[k] as string, error: ERR_KEYS.has(k) };
		return null;
	}

	let msg = $state<{ text: string; error: boolean } | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		const m = extract(page.form as Record<string, unknown> | null);
		clearTimeout(timer);
		msg = m;
		if (m) timer = setTimeout(() => (msg = null), Math.min(10000, 4000 + m.text.length * 40));
		return () => clearTimeout(timer);
	});
</script>

{#if msg}
	<div class="snackbar" class:withNav class:error={msg.error} role={msg.error ? 'alert' : 'status'}>
		<p class="body-m">{msg.text}</p>
		<button class="btn text dismiss" type="button" onclick={() => (msg = null)}>OK</button>
	</div>
{/if}

<style>
	.snackbar {
		position: fixed;
		left: 12px;
		right: 12px;
		bottom: calc(12px + env(safe-area-inset-bottom));
		z-index: 40;
		max-width: 616px;
		margin: 0 auto;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 48px;
		padding: 6px 8px 6px 16px;
		border-radius: 12px;
		border: 1px solid var(--s-graphite);
		background: var(--s-carbon);
		color: var(--s-chalk);
		animation: snack-in 0.3s var(--ease-emph-decel);
	}
	.snackbar.withNav {
		bottom: calc(var(--nav-h) + 12px + env(safe-area-inset-bottom));
	}
	.snackbar p {
		flex: 1;
		padding: 8px 0;
	}
	.snackbar.error {
		border-color: var(--s-alert);
		color: var(--s-alert);
	}
	.dismiss {
		flex: 0 0 auto;
	}
	@keyframes snack-in {
		from {
			opacity: 0;
			transform: translateY(16px);
		}
	}
</style>
