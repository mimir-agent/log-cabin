<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteDate } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { DropdownMenu } from 'bits-ui';
	import InviteePicker from '#lib/components/calls/InviteePicker.svelte';
	import type { Invitee } from '#lib/components/calls/invitee.js';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import Menu from '#lib/components/ui/Menu.svelte';
	import {
		expand,
		nthWeekdayOf,
		ruleFromForm,
		weekdayOf,
		type RepeatForm
	} from '#lib/recurrence.js';
	import { schedule as s } from '#lib/strings/schedule.js';
	import type { TeamOption } from '#lib/editor/extensions.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const f = s.form;
	const tzid = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const clock = (at: string | Date) =>
		new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(new Date(at));

	// The next half hour that is at least 15 minutes away.
	function nextSlot() {
		const at = new SvelteDate(Date.now() + 15 * 60_000);
		at.setMinutes(Math.ceil(at.getMinutes() / 30) * 30, 0, 0);
		const pad = (n: number) => String(n).padStart(2, '0');
		return {
			date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
			time: `${pad(at.getHours())}:${pad(at.getMinutes())}`
		};
	}

	let title = $state('');
	let date = $state('');
	let time = $state('');
	let length = $state(30);
	let place = $state(data.place ?? `project:${data.projects[0]?.id}`);
	let chosen = $state<Invitee[]>([]);
	let details = $state(false);
	let kind = $state<RepeatForm['repeat'] | 'custom'>('none');
	let customOpen = $state(false);
	const custom = $state<RepeatForm>({
		repeat: 'weekly',
		interval: 1,
		days: [],
		end: 'never',
		endOn: '',
		endAfter: 10
	});
	onMount(() => ({ date, time } = nextSlot()));

	const places = $derived([
		...data.projects.map((p) => ({ value: `project:${p.id}`, name: p.name })),
		...data.threads.map((t) => ({ value: `thread:${t.id}`, name: t.name }))
	]);
	const placeName = $derived(places.find((p) => p.value === place)?.name ?? '');
	const options = $derived<Invitee[]>([
		...(page.data.teams as TeamOption[]).map((t) => ({
			kind: 'team' as const,
			id: t.id,
			name: t.name,
			emoji: t.emoji,
			count: t.count
		})),
		...data.people.map((p) => ({ kind: 'person' as const, ...p }))
	]);

	const start = $derived(`${date}T${time}`);
	const weekday = $derived(date ? weekdayOf(start) : 0);
	const nth = $derived(date ? nthWeekdayOf(start) : 0);
	const repeat = $derived<RepeatForm>(
		kind === 'custom'
			? { ...custom, days: custom.days.length ? custom.days : [weekday] }
			: { repeat: kind, interval: 1, days: [], end: 'never', endOn: '', endAfter: 1 }
	);
	const rule = $derived(date ? ruleFromForm(repeat, start, tzid) : null);
	const preview = $derived(rule ? f.repeatAt(s.sentence(rule, start), clock(start)) : '');
	const shortDate = new Intl.DateTimeFormat(undefined, {
		weekday: 'short',
		month: 'short',
		day: 'numeric'
	});
	const nextDates = $derived(
		rule
			? expand(rule, start, tzid, Date.now(), Number.MAX_SAFE_INTEGER, 4).map((o) =>
					shortDate.format(o.start)
				)
			: []
	);
	const endsAt = $derived(
		date ? f.endsAt(clock(new SvelteDate(Date.parse(start) + length * 60_000))) : ''
	);

	let kindBefore: typeof kind = 'none';
	let customBefore: RepeatForm = custom;
	function pickRepeat(value: string) {
		if (value === 'custom') {
			kindBefore = kind;
			customBefore = $state.snapshot(custom);
		}
		kind = value as typeof kind;
		if (kind === 'custom') {
			customOpen = true;
			if (custom.days.length === 0) custom.days = [weekday];
		}
	}
	function cancelCustom() {
		kind = kindBefore;
		Object.assign(custom, customBefore);
		customOpen = false;
	}
	function toggleDay(day: number) {
		const next = custom.days.includes(day)
			? custom.days.filter((d) => d !== day)
			: [...custom.days, day];
		if (next.length > 0) custom.days = next;
	}
	const close = () =>
		goto(
			place.startsWith('project:')
				? resolve('/projects/[id]', { id: place.slice(8) })
				: place.startsWith('thread:')
					? resolve('/chat/[id]', { id: place.slice(7) })
					: resolve('/calls')
		);
</script>

<svelte:head><title>{s.title}</title></svelte:head>

<Dialog open sheet title={s.title} onOpenChange={(open) => !open && close()}>
	<form
		id="schedule"
		method="POST"
		class="form"
		use:enhance={({ formData }) => {
			if (!title.trim()) formData.set('title', f.titleFor(placeName));
			return ({ update }) => update({ reset: false });
		}}
	>
		{#if form?.message}<p class="help" data-error role="alert">{form.message}</p>{/if}
		<input name="tzid" type="hidden" value={tzid} />
		<input name="place" type="hidden" value={place} />
		<input name="length" type="hidden" value={length} />
		<input name="repeat" type="hidden" value={repeat.repeat} />
		<input name="interval" type="hidden" value={repeat.interval} />
		{#each repeat.days as day (day)}<input name="days" type="hidden" value={day} />{/each}
		<input name="end" type="hidden" value={repeat.end} />
		<input name="endOn" type="hidden" value={repeat.endOn} />
		<input name="endAfter" type="hidden" value={repeat.endAfter} />

		<input
			class="title"
			name="title"
			maxlength="120"
			aria-label={f.titlePlaceholder}
			placeholder={f.titleFor(placeName)}
			bind:value={title}
		/>

		<div class="row">
			<Icon name="clock" size={20} />
			<div class="stack">
				<div class="pair">
					<input name="date" type="date" required bind:value={date} aria-label={f.date} />
					<input name="time" type="time" required bind:value={time} aria-label={f.time} />
				</div>
				<div class="chips" role="radiogroup" aria-label={f.length}>
					{#each f.lengths.filter((m) => m <= 90) as minutes (minutes)}
						<button
							type="button"
							role="radio"
							aria-checked={length === minutes}
							class="chip"
							onclick={() => (length = minutes)}>{f.chipLength(minutes)}</button
						>
					{/each}
				</div>
				<p class="help">{endsAt} · {tzid}</p>
			</div>
		</div>

		<div class="row">
			<Icon name="refresh" size={20} />
			<div class="stack">
				<select
					aria-label={f.repeat}
					value={kind}
					onchange={(e) => pickRepeat(e.currentTarget.value)}
				>
					<option value="none">{s.repeat.none}</option>
					<option value="daily">{s.repeat.daily}</option>
					<option value="weekdays">{s.repeat.weekdays}</option>
					<option value="weekly">{s.repeat.weekly(s.weekdays[weekday])}</option>
					<option value="monthly-date"
						>{s.repeat.monthlyDate(s.ordinalDay(Number(date.slice(8, 10))))}</option
					>
					<option value="monthly-nth"
						>{s.repeat.monthlyNth(s.ordinals[nth], s.weekdays[weekday])}</option
					>
					<option value="custom">{f.custom}</option>
				</select>
				{#if preview}<p class="help">{preview}</p>{/if}
			</div>
		</div>

		<div class="row">
			<Icon name="users" size={20} />
			<div class="stack">
				<InviteePicker {options} bind:chosen />
				<p class="help">{f.emailLine}</p>
			</div>
		</div>

		<div class="row">
			<Icon name="speech-bubble-plus" size={20} />
			<div class="stack">
				<Menu>
					{#snippet trigger({ props })}
						<button {...props} type="button" class="place" aria-label={f.changePlace}>
							{placeName}<Icon name="chevron-down" size={16} />
						</button>
					{/snippet}
					{#each places as p (p.value)}
						<DropdownMenu.Item onSelect={() => (place = p.value)}>{p.name}</DropdownMenu.Item>
					{/each}
				</Menu>
			</div>
		</div>

		<div class="row">
			<Icon name="note" size={20} />
			<div class="stack">
				{#if details}
					<!-- svelte-ignore a11y_autofocus -->
					<textarea name="description" rows="3" placeholder={f.descriptionPlaceholder} autofocus
					></textarea>
				{:else}
					<button type="button" class="more" onclick={() => (details = true)}>{f.addDetails}</button
					>
					<input name="description" type="hidden" value="" />
				{/if}
			</div>
		</div>
	</form>

	{#snippet actions()}
		<div class="actions">
			<Button variant="ghost" onclick={close}>{s.cancel}</Button>
			<Button type="submit" form="schedule" variant="primary">{s.button}</Button>
		</div>
	{/snippet}
</Dialog>

<Dialog bind:open={customOpen} sheet size="sm" title={f.repeat}>
	<div class="form">
		<p class="sentence">{preview}</p>
		{#if nextDates.length}<p class="next">{f.next(nextDates)}</p>{/if}
		<div class="pair">
			<label class="inline"
				>{f.every}
				<input type="number" min="1" max="99" bind:value={custom.interval} class="num" />
			</label>
			<select
				aria-label={f.repeat}
				value={custom.repeat.startsWith('monthly') ? 'monthly-date' : custom.repeat}
				onchange={(e) => (custom.repeat = e.currentTarget.value as RepeatForm['repeat'])}
			>
				{#each ['daily', 'weekly', 'monthly-date'] as unit (unit)}
					<option value={unit}>{f.unitsOf[unit as keyof typeof f.unitsOf]}</option>
				{/each}
			</select>
		</div>
		{#if custom.repeat === 'weekly'}
			<div class="days">
				{#each s.weekdays as day, i (day)}
					<button
						type="button"
						class="day"
						aria-pressed={repeat.days.includes(i)}
						aria-label={day}
						onclick={() => toggleDay(i)}>{day[0]}</button
					>
				{/each}
			</div>
		{/if}
		{#if custom.repeat.startsWith('monthly')}
			<label class="inline"
				><input type="radio" bind:group={custom.repeat} value="monthly-date" />{f.monthOnDate(
					Number(date.slice(8, 10))
				)}</label
			>
			<label class="inline"
				><input type="radio" bind:group={custom.repeat} value="monthly-nth" />{f.monthOnNth}</label
			>
		{/if}
		<fieldset class="ends">
			<legend>{f.ends}</legend>
			<label class="inline"
				><input type="radio" bind:group={custom.end} value="never" />{f.endNever}</label
			>
			<label class="inline"
				><input type="radio" bind:group={custom.end} value="on" />{f.endOn}
				<input type="date" bind:value={custom.endOn} onfocus={() => (custom.end = 'on')} /></label
			>
			<label class="inline"
				><input type="radio" bind:group={custom.end} value="after" />{f.endAfter}
				<input
					type="number"
					min="1"
					class="num"
					bind:value={custom.endAfter}
					onfocus={() => (custom.end = 'after')}
				/>{f.times}</label
			>
		</fieldset>
	</div>
	{#snippet actions()}
		<Button variant="ghost" onclick={cancelCustom}>{s.cancel}</Button>
		<Button variant="primary" onclick={() => (customOpen = false)}>{f.done}</Button>
	{/snippet}
</Dialog>

<style>
	.form {
		display: grid;
		gap: var(--gap-lg);
		align-content: start;
	}
	.title {
		inline-size: 100%;
		padding: var(--gap-xs) 0 var(--gap-sm);
		border: 0;
		border-block-end: var(--border-w-hairline) solid var(--hue-border-secondary);
		outline: none;
		background: transparent;
		color: inherit;
		font: inherit;
		font-size: 1.25rem;
		font-weight: var(--fw-semibold);
		line-height: 1.75rem;
	}
	.title::placeholder {
		color: var(--hue-text-quaternary);
	}
	.title:focus {
		border-block-end-color: var(--hue-field-edge-focus, var(--hue-accent));
	}
	.row {
		display: grid;
		grid-template-columns: 1.25rem minmax(0, 1fr);
		column-gap: var(--gap-md);
		align-items: start;
	}
	.row > :global(svg) {
		margin-block-start: 0.5rem;
		color: var(--hue-text-quaternary);
	}
	.stack {
		display: grid;
		gap: var(--gap-sm);
		min-inline-size: 0;
	}
	.pair {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--gap-sm);
	}
	input[type='date'],
	input[type='time'],
	input[type='number'],
	select,
	textarea,
	.place {
		box-sizing: border-box;
		max-inline-size: 100%;
		min-block-size: var(--control-h-md, 2.25rem);
		padding: 0 var(--gap-md);
		border: var(--border-w-hairline) solid var(--hue-border-secondary);
		border-radius: var(--radius-control);
		background: var(--hue-field-bg, transparent);
		color: inherit;
		font: inherit;
		font-size: var(--type-control, 0.875rem);
	}
	select,
	textarea {
		inline-size: 100%;
	}
	textarea {
		padding-block: 0.5rem;
		resize: vertical;
	}
	.chips {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 0.375rem;
	}
	.chip {
		block-size: 1.75rem;
		padding: 0;
		border: var(--border-w-hairline) solid var(--hue-border-secondary);
		border-radius: 999px;
		background: var(--hue-field-bg, transparent);
		color: inherit;
		font: inherit;
		font-size: var(--type-control, 0.875rem);
		font-variant-numeric: tabular-nums;
	}
	.chip[aria-checked='true'] {
		border-color: transparent;
		background: var(--hue-accent);
		color: var(--hue-accent-fg);
	}
	.help {
		margin: 0;
		color: var(--hue-z2-muted);
		font-size: var(--type-caption);
		line-height: 1.25rem;
	}
	.help[data-error] {
		color: var(--hue-danger);
	}
	.place {
		display: inline-flex;
		gap: var(--gap-sm);
		align-items: center;
		justify-self: start;
		border-radius: 999px;
		background: var(--hue-hover);
		font-weight: var(--fw-medium);
	}
	.more {
		justify-self: start;
		min-block-size: var(--control-h-md, 2.25rem);
		padding: 0;
		border: 0;
		background: none;
		color: var(--hue-accent-subtle-fg);
		font: inherit;
		font-size: var(--type-control, 0.875rem);
	}
	.actions {
		display: flex;
		flex: 1;
		gap: var(--gap-sm);
		justify-content: flex-end;
	}
	@media (pointer: coarse) {
		input[type='date'],
		input[type='time'],
		select,
		.place,
		.chip {
			min-block-size: var(--tap-min);
		}
	}
	.sentence {
		margin: 0;
		font-size: 1rem;
		font-weight: var(--fw-semibold);
	}
	.next {
		margin: 0;
		color: var(--hue-text-secondary);
		font-size: var(--type-caption, 0.8125rem);
		font-variant-numeric: tabular-nums;
	}
	.inline {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
	}
	.num {
		inline-size: 4rem;
		text-align: center;
	}
	.days {
		display: flex;
		gap: 0.375rem;
	}
	.day {
		display: grid;
		flex: 1;
		place-items: center;
		max-inline-size: 2.5rem;
		min-inline-size: 2.25rem;
		aspect-ratio: 1;
		border: var(--border-w-hairline) solid var(--hue-border-secondary);
		border-radius: 50%;
		background: none;
		color: inherit;
		font: inherit;
		font-weight: var(--fw-medium);
	}
	.day[aria-pressed='true'] {
		border-color: transparent;
		background: var(--hue-accent);
		color: var(--hue-accent-fg);
	}
	.ends {
		display: grid;
		gap: var(--gap-sm);
		margin: 0;
		padding: 0;
		border: 0;
	}
	.ends legend {
		padding: 0;
		color: var(--hue-z2-muted);
		font-size: var(--type-caption);
	}

	/* On a phone the button stays at the bottom of the sheet while the form scrolls. */
	@media (max-width: 39.99rem) {
		.actions {
			position: sticky;
			inset-block-end: 0;
			padding-block: var(--gap-md) env(safe-area-inset-bottom);
			background: var(--hue-z2-bg);
		}
		.actions > :global(*) {
			flex: 1;
		}
	}
</style>
