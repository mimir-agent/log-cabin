<script lang="ts">
	import { enhance } from '$app/forms';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import IndexColumn from '#lib/components/shell/IndexColumn.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { schedule as s } from '#lib/strings/schedule.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const tzid = Intl.DateTimeFormat().resolvedOptions().timeZone;
	let repeat = $state('none');
	let end = $state('never');
	const f = s.form;
</script>

<svelte:head><title>{s.title}</title></svelte:head>

<PageHeader title={s.title} />

<IndexColumn>
	<form method="POST" use:enhance class="schedule">
		{#if form?.message}<p role="alert">{form.message}</p>{/if}
		<input name="tzid" type="hidden" value={tzid} />
		<label>{f.titlePlaceholder}<input name="title" required maxlength="120" /></label>
		<label
			>{f.where}
			<select name="place" required>
				<optgroup label={f.channels}>
					{#each data.projects as p (p.id)}
						<option value="project:{p.id}" selected={`project:${p.id}` === data.place}
							>{p.name}</option
						>
					{/each}
				</optgroup>
				<optgroup label={f.chats}>
					{#each data.threads as t (t.id)}
						<option value="thread:{t.id}" selected={`thread:${t.id}` === data.place}
							>{t.name}</option
						>
					{/each}
				</optgroup>
			</select>
		</label>
		<label>{f.date}<input name="date" type="date" required /></label>
		<label>{f.time}<input name="time" type="time" required /></label>
		<p>{f.zone(tzid)}</p>
		<label
			>{f.length}
			<select name="length">
				{#each f.lengths as minutes (minutes)}
					<option value={minutes} selected={minutes === 30}>{s.length(minutes)}</option>
				{/each}
			</select>
		</label>
		<label
			>{f.repeat}
			<select name="repeat" bind:value={repeat}>
				<option value="none">{s.repeat.none}</option>
				<option value="daily">{s.repeat.daily}</option>
				<option value="weekdays">{s.repeat.weekdays}</option>
				<option value="weekly">{f.units.week}</option>
				<option value="monthly-date">{f.units.month}</option>
				<option value="monthly-nth">{f.units.month} (nth weekday)</option>
			</select>
		</label>
		{#if repeat !== 'none' && repeat !== 'weekdays'}
			<label>{f.every}<input name="interval" type="number" min="1" max="99" value="1" /></label>
		{/if}
		{#if repeat === 'weekly'}
			<fieldset>
				{#each s.weekdays as day, i (day)}
					<label><input type="checkbox" name="days" value={i} />{day}</label>
				{/each}
			</fieldset>
		{/if}
		{#if repeat !== 'none'}
			<label
				>{f.ends}
				<select name="end" bind:value={end}>
					<option value="never">{f.endNever}</option>
					<option value="on">{f.endOn}</option>
					<option value="after">{f.endAfter}</option>
				</select>
			</label>
			{#if end === 'on'}<input name="endOn" type="date" required />{/if}
			{#if end === 'after'}<input name="endAfter" type="number" min="1" value="10" />{f.times}{/if}
		{:else}
			<input name="end" type="hidden" value="never" />
		{/if}
		<fieldset>
			<legend>{f.teams}</legend>
			{#each data.teams as t (t.id)}
				<label><input type="checkbox" name="teams" value={t.id} />{t.name}</label>
			{/each}
		</fieldset>
		<fieldset>
			<legend>{f.people}</legend>
			{#each data.people as p (p.id)}
				<label><input type="checkbox" name="people" value={p.id} />{p.name}</label>
			{/each}
		</fieldset>
		<p>{f.whoHelp}</p>
		<label
			>{f.description}<textarea name="description" placeholder={f.descriptionPlaceholder}
			></textarea></label
		>
		<Button type="submit" variant="primary">{s.button}</Button>
	</form>
</IndexColumn>
