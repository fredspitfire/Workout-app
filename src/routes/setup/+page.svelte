<script lang="ts">
	import { page } from '$app/state';
	let { data, form } = $props();
	const wahooParam = $derived(page.url.searchParams.get('wahoo'));
	const toHm = (m: number | null | undefined, fb: string) =>
		m === null || m === undefined ? fb : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
	const busySet = new Set<string>(data.busyCalendars);
	const syncedAgo = (t: number | null | undefined) => {
		if (!t) return 'never';
		const min = Math.round((Date.now() - t) / 60000);
		return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
	};

	const goals = [
		{ id: 'strength', label: 'Strength', blurb: 'Heavier, lower reps' },
		{ id: 'hypertrophy', label: 'Size', blurb: 'Moderate reps, more volume' },
		{ id: 'general', label: 'General', blurb: 'Balanced fitness' },
		{ id: 'hockey', label: 'Hockey support', blurb: 'Power, manage in-season' }
	];

	const splits = [
		{ id: 'auto', label: 'Auto', blurb: 'Engine picks from your days' },
		{ id: 'fullbody', label: 'Full body', blurb: 'Whole body each session' },
		{ id: 'upper_lower', label: 'Upper / Lower', blurb: 'Alternate upper & lower' },
		{ id: 'ppl', label: 'Push / Pull / Legs', blurb: 'Classic 3-way split' }
	];

	const equipmentOptions = [
		{ type: 'barbell', label: 'Barbell + plates' },
		{ type: 'dumbbell', label: 'Dumbbells' },
		{ type: 'machine', label: 'Machines' },
		{ type: 'cable', label: 'Cable machine' },
		{ type: 'band', label: 'Resistance bands' }
	];
	const ownedTypes = new Set<string>(data.equipment.filter((e) => e.available).map((e) => e.type));

	const weekdays = [
		{ n: 0, label: 'Sun' },
		{ n: 1, label: 'Mon' },
		{ n: 2, label: 'Tue' },
		{ n: 3, label: 'Wed' },
		{ n: 4, label: 'Thu' },
		{ n: 5, label: 'Fri' },
		{ n: 6, label: 'Sat' }
	];

	const p = data.profile;
	const checkedDays = new Set(data.commitments.map((c) => c.weekday));
	const existingLabel = data.commitments[0]?.label ?? 'Hockey';
</script>

<main>
	<header>
		<h1>{p ? 'Edit setup' : "Let's set up your coach"}</h1>
		<p class="sub">Tell the engine your goal, time, and fixed commitments. You can change all of this later.</p>
	</header>

	<form method="POST" action="?/save">
		<section class="card">
			<h2>Goal</h2>
			<div class="goals">
				{#each goals as g}
					<label class="goal">
						<input type="radio" name="goal" value={g.id} checked={(p?.currentGoal ?? 'strength') === g.id} />
						<span class="goal-body">
							<span class="goal-label">{g.label}</span>
							<span class="goal-blurb">{g.blurb}</span>
						</span>
					</label>
				{/each}
			</div>
		</section>

		<section class="card">
			<h2>Plan structure</h2>
			<div class="goals">
				{#each splits as s}
					<label class="goal">
						<input type="radio" name="splitType" value={s.id} checked={(p?.splitType ?? 'auto') === s.id} />
						<span class="goal-body">
							<span class="goal-label">{s.label}</span>
							<span class="goal-blurb">{s.blurb}</span>
						</span>
					</label>
				{/each}
			</div>
		</section>

		<section class="card">
			<h2>Equipment</h2>
			<p class="hint">What you can train with — exercises get matched to this.</p>
			<div class="equip">
				{#each equipmentOptions as eq}
					<label class="chip">
						<input type="checkbox" name="equipment" value={eq.type} checked={ownedTypes.has(eq.type)} />
						<span>{eq.label}</span>
					</label>
				{/each}
			</div>
			<p class="subtle">Bodyweight is always available.</p>
		</section>

		<section class="card">
			<h2>Training</h2>
			<div class="row">
				<label class="field">
					<span>Sessions / week</span>
					<input type="number" name="sessionsPerWeek" min="1" max="7" value={p?.sessionsPerWeek ?? 3} />
				</label>
				<label class="field">
					<span>Time / session (min)</span>
					<input type="number" name="timeBudgetMin" min="20" max="180" step="5" value={p?.timeBudgetMin ?? 60} />
				</label>
			</div>
			<label class="field">
				<span>Experience</span>
				<select name="experience">
					{#each ['beginner', 'intermediate', 'advanced'] as e}
						<option value={e} selected={(p?.experience ?? 'intermediate') === e}>{e}</option>
					{/each}
				</select>
			</label>
		</section>

		<section class="card">
			<h2>You</h2>
			<p class="hint">Used to set your heart-rate zones until a 30-minute zone test gives the real numbers.</p>
			<div class="row">
				<label class="field">
					<span>Age</span>
					<input type="number" name="age" min="10" max="100" value={p?.age ?? ''} placeholder="e.g. 36" />
				</label>
				<label class="field">
					<span>Resting HR (optional)</span>
					<input type="number" name="restingHr" min="30" max="120" value={p?.restingHr ?? ''} />
				</label>
			</div>
		</section>

		<section class="card">
			<h2>Cardio</h2>
			<p class="hint">Bike rides go on their own days, never on lift days, and get scheduled around your games.</p>
			<div class="row">
				<label class="field">
					<span>Bike rides / week</span>
					<input type="number" name="ridesPerWeek" min="0" max="5" value={p?.ridesPerWeek ?? 2} />
				</label>
				<label class="field">
					<span>Tested LTHR (optional)</span>
					<input type="number" name="lthr" min="100" max="210" value={p?.lthr ?? ''} placeholder="from a zone test" />
				</label>
			</div>
			<label class="field">
				<span>Wahoo app package (Android)</span>
				<input type="text" name="wahooPackage" value={p?.wahooPackage ?? 'com.wahoofitness.fitness'} />
			</label>
		</section>

		<section class="card">
			<h2>Fixed weekly games</h2>
			<p class="hint">Days you play every week (e.g. Sunday). Other games come from your calendar. Lifting stays off the day before, and recovery is protected around them.</p>
			<label class="field">
				<span>Label</span>
				<input type="text" name="commitmentLabel" value={existingLabel} placeholder="Hockey" />
			</label>
			<div class="days">
				{#each weekdays as d}
					<label class="day">
						<input type="checkbox" name="commitmentDays" value={d.n} checked={checkedDays.has(d.n)} />
						<span>{d.label}</span>
					</label>
				{/each}
			</div>
		</section>

		<section class="card">
			<h2>Calendar (Home Assistant)</h2>
			{#if !data.ha}
				<p class="hint">Not connected to Home Assistant from here. This works inside the add-on. Games can still be added by hand on Today.</p>
			{:else}
				<input type="hidden" name="calendarSection" value="1" />
				<p class="hint">Games come from your calendar. Events on the busy calendars that overlap your training time block that evening.</p>
				{#if data.haError}<p class="err">Couldn’t read calendars: {data.haError}</p>{/if}
				<label class="field">
					<span>Calendar with your games</span>
					<select name="gamesCalendar">
						<option value="">— none —</option>
						{#each data.calendars as c}<option value={c.entity_id} selected={p?.gamesCalendar === c.entity_id}>{c.name}</option>{/each}
					</select>
				</label>
				<label class="field">
					<span>Game titles start with (pattern)</span>
					<input type="text" name="gameMatch" value={p?.gameMatch ?? '^hockey'} />
				</label>
				<p class="label">Busy calendars</p>
				<div class="equip">
					{#each data.calendars as c}
						<label class="chip">
							<input type="checkbox" name="busyCalendars" value={c.entity_id} checked={busySet.has(c.entity_id)} />
							<span>{c.name}</span>
						</label>
					{/each}
				</div>
				<div class="row tight">
					<label class="field"><span>Weekday training from</span><input type="time" name="weekdayWindowStart" value={toHm(p?.weekdayWindowStart, '20:00')} /></label>
					<label class="field"><span>to</span><input type="time" name="weekdayWindowEnd" value={toHm(p?.weekdayWindowEnd, '22:00')} /></label>
				</div>
				<div class="row tight">
					<label class="field"><span>Weekend training from</span><input type="time" name="weekendWindowStart" value={toHm(p?.weekendWindowStart, '13:00')} /></label>
					<label class="field"><span>to</span><input type="time" name="weekendWindowEnd" value={toHm(p?.weekendWindowEnd, '18:00')} /></label>
				</div>
				<label class="field">
					<span>Ignore events shorter than (min)</span>
					<input type="number" name="minBusyMinutes" min="0" max="240" value={p?.minBusyMinutes ?? 30} />
				</label>
				<p class="subtle">Last sync: {syncedAgo(p?.lastCalendarSync)}{#if p?.lastCalendarError} · <span class="errtxt">{p.lastCalendarError}</span>{/if}</p>
			{/if}
		</section>

		<section class="card">
			<h2>Session reminders</h2>
			{#if !data.ha}
				<p class="hint">Reminders go through the Home Assistant app, so they work inside the add-on.</p>
			{:else}
				<input type="hidden" name="notifySection" value="1" />
				<p class="hint">A notification on training days with Tired / Short on time / Can’t today buttons. Ignore it to go as planned.</p>
				<label class="field">
					<span>Phone</span>
					<select name="notifyTarget">
						<option value="">— off —</option>
						{#each data.notifyTargets as t}<option value={t} selected={p?.notifyTarget === t}>{t.replace('mobile_app_', '')}</option>{/each}
					</select>
				</label>
				<div class="row tight">
					<label class="field"><span>Weekdays at</span><input type="time" name="notifyWeekday" value={p?.notifyWeekday ?? '20:00'} /></label>
					<label class="field"><span>Weekends at</span><input type="time" name="notifyWeekend" value={p?.notifyWeekend ?? '12:30'} /></label>
				</div>
				<label class="field">
					<span>“Short on time” means (min)</span>
					<input type="number" name="shortCapMin" min="10" max="120" value={p?.shortCapMin ?? 30} />
				</label>
			{/if}
		</section>

		<button class="primary save" type="submit">Save &amp; continue</button>
	</form>

	<section class="card wahoo">
		<h2>Wahoo rides</h2>
		{#if !data.wahoo.configured}
			<p class="hint">
				To pull your rides automatically, create a personal app at developers.wahooligan.com (sandbox is fine), with the
				redirect URI <code>{data.wahoo.redirectUri}</code> and scopes user_read, workouts_read, offline_data. Then put its
				client id and secret in the add-on’s options and restart it.
			</p>
		{:else if !data.wahoo.connected}
			<p class="hint">
				Connect once and the app imports each ride you record in the Wahoo app, with its heart-rate data.
				{#if data.wahoo.needsPaste}
					After you approve on Wahoo, the browser lands on a page that won’t load — that’s expected. Copy its whole
					address (it contains <code>code=</code>) and paste it below.
				{/if}
			</p>
			<a class="btnlink" href="/wahoo/connect">Connect Wahoo</a>
			<form method="POST" action="?/wahooCode" class="inline">
				<input type="text" name="code" placeholder="…or paste the code / redirect URL" autocomplete="off" />
				<button type="submit">Use code</button>
			</form>
		{:else}
			<p class="hint">
				Connected · {data.wahoo.imported} ride{data.wahoo.imported === 1 ? '' : 's'} imported · last sync {syncedAgo(p?.lastWahooSync)}
				{#if p?.lastWahooError}<br /><span class="errtxt">{p.lastWahooError}</span>{/if}
			</p>
			<div class="tools">
				<form method="POST" action="?/wahooSync"><button type="submit">Sync rides now</button></form>
				<form method="POST" action="?/wahooDisconnect"><button type="submit">Disconnect</button></form>
			</div>
		{/if}
		{#if form?.wahooMsg}<p class="msg">{form.wahooMsg}</p>{/if}
		{#if wahooParam === 'connected'}<p class="msg">Wahoo connected.</p>{:else if wahooParam === 'failed'}<p class="errtxt">Wahoo didn’t connect. Try again, or paste the code.</p>{/if}
	</section>

	{#if data.ha}
		<div class="tools">
			<form method="POST" action="?/syncNow"><button type="submit">Sync calendar now</button></form>
			<form method="POST" action="?/testNotify"><button type="submit">Send test notification</button></form>
		</div>
		{#if form?.syncMsg}<p class="msg">{form.syncMsg}</p>{/if}
		{#if form?.notifyMsg}<p class="msg">{form.notifyMsg}</p>{/if}
	{/if}
</main>

<style>
	main {
		max-width: 640px;
		margin: 0 auto;
		padding: 20px 16px 40px;
	}
	header h1 {
		font-size: 26px;
	}
	.sub {
		color: var(--muted);
		font-size: 14px;
		margin: 6px 0 16px;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.card {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
		padding: 16px;
	}
	h2 {
		font-size: 16px;
		margin-bottom: 12px;
	}
	.goals {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}
	.goal {
		display: flex;
		position: relative;
		cursor: pointer;
	}
	.goal input {
		position: absolute;
		opacity: 0;
	}
	.goal-body {
		flex: 1;
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 12px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-height: var(--tap);
	}
	.goal input:checked + .goal-body {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 14%, var(--surface));
	}
	.goal-label {
		font-weight: 600;
	}
	.goal-blurb {
		color: var(--muted);
		font-size: 12px;
	}
	.row {
		display: flex;
		gap: 10px;
	}
	.row .field {
		flex: 1;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: 12px;
	}
	.field:last-child {
		margin-bottom: 0;
	}
	.field span {
		font-size: 13px;
		color: var(--muted);
	}
	input[type='number'],
	input[type='text'],
	select {
		min-height: var(--tap);
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 10px;
		color: var(--text);
		padding: 0 12px;
		font: inherit;
	}
	.hint {
		color: var(--muted);
		font-size: 13px;
		margin: 0 0 12px;
	}
	.days {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.day {
		position: relative;
		cursor: pointer;
	}
	.day input {
		position: absolute;
		opacity: 0;
	}
	.day span {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 52px;
		min-height: var(--tap);
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 14px;
	}
	.day input:checked + span {
		border-color: var(--accent);
		color: var(--accent-2);
		background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
	}
	.equip {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chip {
		position: relative;
		cursor: pointer;
	}
	.chip input {
		position: absolute;
		opacity: 0;
	}
	.chip span {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 14px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 14px;
	}
	.chip input:checked + span {
		border-color: var(--accent);
		color: var(--accent-2);
		background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
	}
	.subtle {
		color: var(--muted);
		font-size: 12px;
		margin: 10px 0 0;
	}
	.save {
		height: 56px;
		font-size: 17px;
	}
	.label {
		font-size: 13px;
		color: var(--muted);
		margin: 0 0 8px;
	}
	.row.tight {
		margin-top: 12px;
	}
	input[type='time'] {
		min-height: var(--tap);
		background: var(--surface-2);
		border: 1px solid var(--border);
		border-radius: 10px;
		color: var(--text);
		padding: 0 12px;
		font: inherit;
	}
	.err,
	.errtxt {
		color: var(--danger);
		font-size: 13px;
	}
	.tools {
		display: flex;
		gap: 8px;
		margin-top: 14px;
		flex-wrap: wrap;
	}
	.msg {
		color: var(--accent-2);
		font-size: 14px;
	}
	.wahoo {
		margin-top: 14px;
	}
	.btnlink {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 16px;
		border-radius: 12px;
		background: var(--accent);
		color: white;
		font-weight: 600;
		text-decoration: none;
	}
	.inline {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}
	.inline input {
		flex: 1;
		min-width: 0;
	}
	code {
		font-size: 12px;
		word-break: break-all;
	}
</style>
