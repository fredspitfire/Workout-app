<script lang="ts">
	import { enhance } from '$app/forms';
	import Sheet from './Sheet.svelte';
	import Icon from './Icon.svelte';

	let sheet = $state<Sheet>();
	let text = $state('');
	let busy = $state(false);
	let area = $state<HTMLTextAreaElement>();

	export function open() {
		sheet?.open();
		setTimeout(() => area?.focus(), 350);
	}

	const examples = ['Only 30 minutes tonight', 'Kid was up all night', 'Legs are sore', 'My shoulder’s tweaky', 'Swap the leg press'];
</script>

<Sheet bind:this={sheet} title="Adjust your plan">
	<p class="body-m variant intro">Say what’s going on. The coach changes the plan, and the engine still sets the weights.</p>
	<form
		method="POST"
		action="?/tweak"
		use:enhance={() => {
			busy = true;
			return async ({ update, result }) => {
				await update();
				busy = false;
				if (result.type === 'success') {
					text = '';
					sheet?.close();
				}
			};
		}}
	>
		<label class="field">
			<textarea name="tweak" rows="3" bind:value={text} bind:this={area} maxlength="400" required></textarea>
			<span class="label">What’s up today?</span>
		</label>
		<div class="examples">
			{#each examples as ex}
				<button type="button" class="chip" onclick={() => (text = ex)}>{ex}</button>
			{/each}
		</div>
		<button class="btn filled large block with-icon" type="submit" disabled={busy || !text.trim()}>
			{#if busy}<span class="spinner" aria-hidden="true"></span>Adjusting…{:else}<Icon name="sparkle" size={20} />Adjust{/if}
		</button>
	</form>
</Sheet>

<style>
	.intro {
		margin-bottom: 20px;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	textarea {
		resize: none;
	}
	.examples {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.spinner {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 2px solid currentColor;
		border-right-color: transparent;
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(1turn);
		}
	}
</style>
