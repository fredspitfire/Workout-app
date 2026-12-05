<script lang="ts">
	import { enhance } from '$app/forms';
	import { PLATE_SIZES, parsePlates } from '#lib/plates.ts';
	import { page } from '$app/state';
	import AppBar from '#lib/ui/AppBar.svelte';
	import Icon from '#lib/ui/Icon.svelte';

	let { data, form } = $props();
	const wahooParam = $derived(page.url.searchParams.get('wahoo'));
	const toHm = (m: number | null | undefined, fb: string) =>
		m === null || m === undefined ? fb : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
	const busySet = $derived(new Set<string>(data.busyCalendars));
	const syncedAgo = (t: number | null | undefined) => {
		if (!t) return 'never';
		const min = Math.round((Date.now() - t) / 60000);
		return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
	};

	const goals = [
		{ id: 'strength', label: 'Strength', blurb: 'Heavier, lower reps' },
		{ id: 'hypertrophy', label: 'Size', blurb: 'Moderate reps, more volume' },
		{ id: 'general', label: 'General', blurb: 'Balanced fitness' },
		{ id: 'hockey', label: 'Hockey support', blurb: 'Power, managed around the season' }
	];
	const splits = [
		{ id: 'auto', label: 'Auto (recommended)', blurb: 'Each week: as many lift days as fit around games and busy days, and the split that suits them' },
		{ id: 'fullbody', label: 'Full body', blurb: 'Whole body each session, alternating A and B' },
		{ id: 'upper_lower', label: 'Upper / Lower', blurb: 'Alternate upper and lower' },
		{ id: 'ppl', label: 'Push / Pull / Legs', blurb: 'Classic 3-way split' }
	];
	const equipmentOptions = [
		{ type: 'barbell', label: 'Barbell + plates' },
		{ type: 'dumbbell', label: 'Dumbbells' },
		{ type: 'machine', label: 'Machines' },
		{ type: 'cable', label: 'Cable machine' },
		{ type: 'band', label: 'Bands' }
	];
	const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

	const p = $derived(data.profile);
	const ownedTypes = $derived(new Set<string>(data.equipment.filter((e) => e.available).map((e) => e.type)));
	const owned = $derived(new Map(parsePlates(p?.plates).map((x) => [x.weight, x.pairs])));
	const checkedDays = $derived(new Set(data.commitments.map((c) => c.weekday)));
	const existingLabel = $derived(data.commitments[0]?.label ?? 'Hockey');

	let saving = $state(false);
	let formEl = $state<HTMLFormElement>();
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	/** Android-style settings: every change saves on its own (after first run). */
	function autosave(e: Event) {
		if (!p || (e.target as HTMLElement).closest('[data-no-autosave]')) return;
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => formEl?.requestSubmit(), 350);
	}
</script>

<svelte:head><title>Setup · Coach</title></svelte:head>

<AppBar title={p ? 'Setup' : 'Set up your coach'} subtitle={p ? undefined : 'You can change all of this later'} />

<main>
	<form
		method="POST"
		action="?/save"
		bind:this={formEl}
		onchange={autosave}
		use:enhance={() => {
			saving = true;
			return async ({ update }) => {
				await update({ reset: false });
				saving = false;
			};
		}}
	>
		<h2 class="section-title">Goal</h2>
		<div class="radios">
			{#each goals as g}
				<label class="list-item radio">
					<span class="li-text"><span class="li-head">{g.label}</span><span class="li-sup">{g.blurb}</span></span>
					<input type="radio" name="goal" value={g.id} checked={(p?.currentGoal ?? 'strength') === g.id} />
				</label>
			{/each}
		</div>

		<h2 class="section-title">Plan structure</h2>
		<div class="radios">
			{#each splits as s}
				<label class="list-item radio">
					<span class="li-text"><span class="li-head">{s.label}</span><span class="li-sup">{s.blurb}</span></span>
					<input type="radio" name="splitType" value={s.id} checked={(p?.splitType ?? 'auto') === s.id} />
				</label>
			{/each}
		</div>

		<h2 class="section-title">Equipment</h2>
		<div class="pad chips">
			{#each equipmentOptions as eq}
				<label>
					<input class="chip-input" type="checkbox" name="equipment" value={eq.type} checked={ownedTypes.has(eq.type)} />
					<span class="chip"><span class="chip-check"><Icon name="check" size={18} /></span>{eq.label}</span>
				</label>
			{/each}
		</div>
		<p class="pad body-s variant hint">Exercises are matched to this. Bodyweight is always available.</p>

		{#if ownedTypes.has('barbell') || ownedTypes.has('cable')}
			<h2 class="section-title">Plates</h2>
			<input type="hidden" name="platesSection" value="1" />
			<div class="pad grid2">
				<label class="field span2"><input type="number" inputmode="decimal" name="barWeight" min="0" max="100" step="0.5" value={p?.barWeight ?? 45} /><span class="label">Bar weight (lb)</span></label>
				{#each PLATE_SIZES as w}
					<label class="field"><input type="number" inputmode="numeric" name="plate_{w}" min="0" max="10" value={owned.get(w) ?? 0} /><span class="label">{w} lb pairs</span></label>
				{/each}
			</div>
			<p class="pad body-s variant hint">How many pairs of each plate you own. The workout screen shows what to load on each side of the bar, or on the cable pin.</p>
		{/if}

		<h2 class="section-title">Training</h2>
		<div class="pad grid2">
			<label class="field"><input type="number" inputmode="numeric" name="sessionsPerWeek" min="1" max="7" value={p?.sessionsPerWeek ?? 3} /><span class="label">{(p?.splitType ?? 'auto') === 'auto' ? 'Most lift days / week' : 'Lift days / week'}</span></label>
			<label class="field"><input type="number" inputmode="numeric" name="timeBudgetMin" min="20" max="180" step="5" value={p?.timeBudgetMin ?? 60} /><span class="label">Minutes / session</span></label>
			<label class="field span2">
				<select name="experience">
					{#each [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced']] as [v, l]}
						<option value={v} selected={(p?.experience ?? 'intermediate') === v}>{l}</option>
					{/each}
				</select>
				<span class="label">Experience</span>
			</label>
		</div>

		<h2 class="section-title">You</h2>
		<div class="pad grid2">
			<label class="field"><input type="number" inputmode="numeric" name="age" min="10" max="100" value={p?.age ?? ''} /><span class="label">Age</span></label>
			<label class="field"><input type="number" inputmode="numeric" name="restingHr" min="30" max="120" value={p?.restingHr ?? ''} /><span class="label">Resting HR (optional)</span></label>
		</div>
		<p class="pad body-s variant hint">Age sets your heart-rate zones until a 30-minute zone test gives the real numbers.</p>

		<h2 class="section-title">Cardio</h2>
		<div class="pad grid2">
			<label class="field"><input type="number" inputmode="numeric" name="ridesPerWeek" min="0" max="5" value={p?.ridesPerWeek ?? 2} /><span class="label">Bike rides / week</span></label>
			<label class="field"><input type="number" inputmode="numeric" name="lthr" min="100" max="210" value={p?.lthr ?? ''} /><span class="label">Tested threshold HR</span></label>
			<label class="field span2"><input type="text" name="wahooPackage" value={p?.wahooPackage ?? 'com.wahoofitness.fitness'} autocapitalize="off" spellcheck="false" /><span class="label">Wahoo app package (Android)</span></label>
		</div>
		<p class="pad body-s variant hint">Rides get their own days, never a lift day, and are planned around your games.</p>

		<h2 class="section-title">Fixed weekly games</h2>
		<div class="pad">
			<label class="field"><input type="text" name="commitmentLabel" value={existingLabel} maxlength="40" /><span class="label">Name</span></label>
			<div class="days" role="group" aria-label="Game days">
				{#each weekdays as d, n}
					<label>
						<input class="chip-input" type="checkbox" name="commitmentDays" value={n} checked={checkedDays.has(n)} />
						<span class="chip day">{d}</span>
					</label>
				{/each}
			</div>
		</div>
		<p class="pad body-s variant hint">Days you play every week. Other games come from your calendar. No lifting the day before a game.</p>

		<h2 class="section-title">Calendar</h2>
		{#if !data.ha}
			<p class="pad body-m variant">Home Assistant isn’t reachable from here (it works inside the add-on). Games can still be added on the Plan tab.</p>
		{:else}
			<input type="hidden" name="calendarSection" value="1" />
			{#if data.haError}<p class="pad body-m err">Couldn’t read calendars: {data.haError}</p>{/if}
			<div class="pad stack">
				<label class="field">
					<select name="gamesCalendar">
						<option value="">None</option>
						{#each data.calendars as c}<option value={c.entity_id} selected={p?.gamesCalendar === c.entity_id}>{c.name}</option>{/each}
					</select>
					<span class="label">Calendar with your games</span>
				</label>
				<label class="field">
					<input type="text" name="gameMatch" value={p?.gameMatch ?? '^hockey'} autocapitalize="off" spellcheck="false" />
					<span class="label">Game titles match</span>
					<span class="supporting">A pattern; “^hockey” means titles starting with Hockey.</span>
				</label>
				<div>
					<p class="title-s sublabel">Busy calendars</p>
					<div class="chips">
						{#each data.calendars as c}
							<label>
								<input class="chip-input" type="checkbox" name="busyCalendars" value={c.entity_id} checked={busySet.has(c.entity_id)} />
								<span class="chip"><span class="chip-check"><Icon name="check" size={18} /></span>{c.name}</span>
							</label>
						{/each}
					</div>
					<p class="body-s variant hint flush">Events on these that overlap your training time block that evening.</p>
				</div>
				<div class="grid2">
					<label class="field"><input type="time" name="weekdayWindowStart" value={toHm(p?.weekdayWindowStart, '20:00')} /><span class="label">Weekdays from</span></label>
					<label class="field"><input type="time" name="weekdayWindowEnd" value={toHm(p?.weekdayWindowEnd, '22:00')} /><span class="label">until</span></label>
					<label class="field"><input type="time" name="weekendWindowStart" value={toHm(p?.weekendWindowStart, '13:00')} /><span class="label">Weekends from</span></label>
					<label class="field"><input type="time" name="weekendWindowEnd" value={toHm(p?.weekendWindowEnd, '18:00')} /><span class="label">until</span></label>
					<label class="field span2"><input type="number" inputmode="numeric" name="minBusyMinutes" min="0" max="240" value={p?.minBusyMinutes ?? 30} /><span class="label">Ignore events shorter than (min)</span></label>
				</div>
				<div class="inline-status">
					<p class="body-s variant">
						Last sync {syncedAgo(p?.lastCalendarSync)}{#if p?.lastCalendarError} · <span class="err">{p.lastCalendarError}</span>{/if}
					</p>
					<button class="btn text with-icon" formaction="?/syncNow" formnovalidate><Icon name="sync" size={18} />Sync now</button>
				</div>
			</div>
		{/if}

		<h2 class="section-title">Session reminders</h2>
		{#if !data.ha}
			<p class="pad body-m variant">Reminders go through the Home Assistant app, so they work inside the add-on.</p>
		{:else}
			<input type="hidden" name="notifySection" value="1" />
			<div class="pad stack">
				<p class="body-m variant">A notification on training days with Tired / Short on time / Can’t today buttons. Ignore it to go as planned.</p>
				<label class="field">
					<select name="notifyTarget">
						<option value="">Off</option>
						{#each data.notifyTargets as t}<option value={t} selected={p?.notifyTarget === t}>{t.replace('mobile_app_', '').replaceAll('_', ' ')}</option>{/each}
					</select>
					<span class="label">Phone</span>
				</label>
				<div class="grid2">
					<label class="field"><input type="time" name="notifyWeekday" value={p?.notifyWeekday ?? '20:00'} /><span class="label">Weekdays at</span></label>
					<label class="field"><input type="time" name="notifyWeekend" value={p?.notifyWeekend ?? '12:30'} /><span class="label">Weekends at</span></label>
					<label class="field span2"><input type="number" inputmode="numeric" name="shortCapMin" min="10" max="120" value={p?.shortCapMin ?? 30} /><span class="label">“Short on time” means (min)</span></label>
				</div>
				<div class="inline-status">
					<p class="body-s variant">Uses the phone saved above.</p>
					<button class="btn text with-icon" formaction="?/testNotify" formnovalidate><Icon name="bell" size={18} />Send a test</button>
				</div>
			</div>
		{/if}

		{#if !p}
			<div class="savebar">
				<button class="btn filled large block" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save and continue'}</button>
			</div>
		{:else}
			<p class="pad body-s variant autosaved">Changes save as you make them.</p>
		{/if}
	</form>

	<h2 class="section-title">Can’t do at home</h2>
	<div class="pad stack">
		<p class="body-m variant">These never get planned. Anything here in this week’s plan is swapped for something you can do.</p>
		{#if data.blocked.length}
			<ul class="blocklist">
				{#each data.blocked as b}
					<li>
						<span class="body-l">{b.name}</span>
						<form method="POST" action="?/blockRemove" use:enhance>
							<input type="hidden" name="id" value={b.id} />
							<button class="icon-btn" type="submit" aria-label="Allow {b.name} again"><Icon name="close" /></button>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
		<form method="POST" action="?/blockAdd" class="blockadd" use:enhance>
			<label class="field"><input type="text" name="name" list="exercise-library" autocomplete="off" required /><span class="label">Exercise</span></label>
			<button class="btn tonal" type="submit">Add</button>
		</form>
		<datalist id="exercise-library">
			{#each data.library as name}<option value={name}></option>{/each}
		</datalist>
		{#if form?.blockError}<p class="body-m err" role="alert">{form.blockError}</p>{/if}
		{#if form?.blockNote}<p class="body-m variant" role="status">{form.blockNote}</p>{/if}
		<p class="body-s variant">Mid-workout, the Swap button can add one too.</p>
	</div>

	{#if data.androidApp}
		<h2 class="section-title">Android app</h2>
		<div class="pad stack">
			<p class="body-m variant">
				The coach as an app: the screen stays on during workouts and your phone buzzes when a rest is over, even when it’s
				locked. Open this page on the phone, download, and allow the install when Android asks.
			</p>
			<a class="btn tonal with-icon fit" href="/android.apk" download><Icon name="open" size={20} />Download the app</a>
		</div>
	{/if}

	<h2 class="section-title">Wahoo rides</h2>
	<div class="pad stack">
		{#if !data.wahoo.configured}
			<p class="body-m variant">
				To pull rides in automatically, create a personal app at developers.wahooligan.com (sandbox is fine) with the redirect URI
				<code>{data.wahoo.redirectUri}</code> and the scopes user_read, workouts_read and offline_data. Then put its client ID and
				secret in the add-on’s options and restart it.
			</p>
		{:else if !data.wahoo.connected}
			<p class="body-m variant">
				Connect once and every ride you record in the Wahoo app comes in with its heart-rate data.
				{#if data.wahoo.needsPaste}
					After you approve on Wahoo, the browser lands on a page that won’t load. That’s expected: copy its whole address
					(it contains <code>code=</code>) and paste it below.
				{/if}
			</p>
			<a class="btn filled with-icon fit" href="/wahoo/connect"><Icon name="link" size={20} />Connect Wahoo</a>
			<form method="POST" action="?/wahooCode" class="pastecode" use:enhance>
				<label class="field"><input type="text" name="code" autocomplete="off" autocapitalize="off" spellcheck="false" required /><span class="label">Paste the code or address</span></label>
				<button class="btn tonal" type="submit">Use code</button>
			</form>
		{:else}
			<div class="list-item flush-item">
				<span class="lead kind-ride"><Icon name="ride" size={20} /></span>
				<span class="li-text">
					<span class="li-head">Connected</span>
					<span class="li-sup">{data.wahoo.imported} ride{data.wahoo.imported === 1 ? '' : 's'} imported · last sync {syncedAgo(p?.lastWahooSync)}</span>
					{#if p?.lastWahooError}<span class="li-sup err">{p.lastWahooError}</span>{/if}
				</span>
			</div>
			{@const h = data.wahoo.history}
			{#if h?.status === 'running'}
				<p class="body-m variant">
					Importing your past rides: <span class="num">{h.imported}</span> so far{h.pausedUntil && h.pausedUntil > Date.now()
						? ` · paused until ${new Date(h.pausedUntil).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} (Wahoo's hourly limit)`
						: ''}. It keeps going in the background.
				</p>
			{:else if h?.status === 'done'}
				<p class="body-m variant">Past rides imported: <span class="num">{h.imported}</span>.</p>
			{/if}
			<div class="row">
				<form method="POST" action="?/wahooSync" use:enhance><button class="btn tonal with-icon" type="submit"><Icon name="sync" size={18} />Sync rides now</button></form>
				{#if !h || h.status === 'done'}
					<form method="POST" action="?/wahooHistory" use:enhance><button class="btn tonal" type="submit">{h ? 'Re-import past rides' : 'Import all past rides'}</button></form>
				{/if}
				<form method="POST" action="?/wahooDisconnect" use:enhance><button class="btn text danger" type="submit">Disconnect</button></form>
			</div>
		{/if}
		{#if wahooParam === 'connected'}<p class="body-m ok">Wahoo connected.</p>{:else if wahooParam === 'failed'}<p class="body-m err">Wahoo didn’t connect. Try again, or paste the code.</p>{/if}
	</div>
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
	}
	.pad {
		padding-left: var(--gutter);
		padding-right: var(--gutter);
	}
	.blocklist {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.blocklist li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 4px 4px 4px 16px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
	}
	.blockadd {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.blockadd .field {
		flex: 1;
	}
	.section-title {
		padding-top: 28px;
	}
	form > .section-title:first-child {
		padding-top: 8px;
	}
	.radios {
		display: flex;
		flex-direction: column;
		margin: 0 var(--gutter);
		border-radius: var(--shape-lg);
		background: var(--c-card);
		overflow: hidden;
	}
	.radio + .radio {
		box-shadow: inset 0 1px 0 var(--c-line);
	}
	.pad.grid2,
	.pad.stack {
		margin: 0 var(--gutter);
		padding: 18px 16px;
		border-radius: var(--shape-lg);
		background: var(--c-card);
	}
	.radio {
		position: relative;
		cursor: pointer;
		min-height: 64px;
		isolation: isolate;
	}
	.radio::after {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--c-ink);
		opacity: 0;
		z-index: -1;
		transition: opacity 0.15s;
	}
	.radio:hover::after {
		opacity: 0.04;
	}
	.radio input {
		appearance: none;
		-webkit-appearance: none;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		margin: 0 4px 0 0;
		flex: 0 0 auto;
		border: 2px solid var(--c-muted-2);
		border-radius: 50%;
		cursor: pointer;
	}
	.radio input::before {
		content: '';
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--c-ink);
		transform: scale(0);
		transition: transform 0.2s var(--ease-emph-decel);
	}
	.radio input:checked {
		border-color: var(--c-ink);
	}
	.radio input:checked::before {
		transform: scale(1);
	}
	.chips,
	.days {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.days {
		margin-top: 16px;
	}
	.chip.day {
		min-width: 52px;
		min-height: 40px;
		justify-content: center;
	}
	input:checked + .chip.day {
		padding-left: 16px;
	}
	.hint {
		margin-top: 8px;
	}
	.hint.flush {
		padding: 0;
	}
	.grid2 {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 20px 12px;
		padding-top: 8px;
	}
	.span2 {
		grid-column: span 2;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding-top: 8px;
	}
	.sublabel {
		margin-bottom: 8px;
	}
	.inline-status {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: -8px;
	}
	.err {
		color: var(--md-error);
	}
	.ok {
		color: var(--c-ink);
	}
	.savebar {
		position: sticky;
		bottom: calc(var(--nav-h) + env(safe-area-inset-bottom));
		z-index: 10;
		margin-top: 28px;
		padding: 12px var(--gutter);
		background: var(--c-bg);
	}
	.autosaved {
		margin-top: 24px;
	}
	code {
		font-size: 13px;
		word-break: break-all;
		padding: 1px 4px;
		border-radius: var(--shape-xs);
		background: var(--md-surface-container-high);
	}
	.fit {
		align-self: flex-start;
	}
	.pastecode {
		display: flex;
		gap: 8px;
		align-items: center;
	}
	.pastecode .field {
		flex: 1;
	}
	.pastecode .btn {
		min-height: 56px;
	}
	.flush-item {
		padding: 0;
	}
	.lead {
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		flex: 0 0 auto;
		border-radius: var(--shape-full);
		background: var(--k-c);
		color: var(--k);
	}
	.row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
</style>
