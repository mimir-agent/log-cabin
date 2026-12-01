<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import IndexColumn from '#lib/components/shell/IndexColumn.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { schedule as s } from '#lib/strings/schedule.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const call = $derived(data.call);
	const p = s.page;
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const at = (ms: number) =>
		new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'short' }).format(ms);
	const time = (ms: number) =>
		new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(ms);
	const day = (ms: number) => new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(ms);
	/** The next date that isn't cancelled, and whether Join is open for it. */
	const next = $derived(call.dates.find((o) => !o.cancelled));
	const open = $derived(!!next && (!!next.roomId || data.now >= next.start - 5 * 60_000));
	const mine = $derived(call.invitees.find((i) => i.userId === call.me)?.rsvp);
</script>

<svelte:head><title>{call.title}</title></svelte:head>

<PageHeader title={call.title} />

<IndexColumn>
	<div class="cols">
		<div class="col">
			{#if next}
				<section class="lobby">
					<p class="day">{day(next.start)}</p>
					<p class="range">
						{time(next.start)} – {time(next.end)}<small>{zone}</small>
					</p>
					<ul class="facts">
						<li>
							<Icon name="refresh" size={16} />
							{s.sentence(call.rrule, call.dtstartLocal)} · {s.length(call.durationMin)}
						</li>
						<li><Icon name="speech-bubble-plus" size={16} />{call.place.name}</li>
						{#if next.agenda?.noteId}
							<li>
								<Icon name="note-filled" size={16} />
								<a href={resolve('/notes/[id]', { id: next.agenda.noteId })}>{s.agenda.open}</a>
							</li>
						{/if}
					</ul>
					<div class="join">
						{#if open}
							<form method="POST" action="?/join" use:enhance>
								<input type="hidden" name="occurrence" value={next.recurrenceId} />
								<Button type="submit" variant="primary">{s.join}</Button>
							</form>
						{:else}
							<Button variant="primary" disabled>{s.join}</Button>
							<p class="why">
								{p.joinFrom(`${day(next.start - 5 * 60_000)} ${time(next.start - 5 * 60_000)}`)}
							</p>
						{/if}
					</div>
				</section>
			{/if}
			{#if call.description}<p class="prose">{call.description}</p>{/if}

			<h2>{p.comingUp}</h2>
			{#each call.dates as o (o.recurrenceId)}
				<div class="occurrence">
					<span>{at(o.start)} ({zone})</span>
					{#if o.cancelled}
						<span>{p.cancelled}</span>
						{#if call.canEdit}
							<form method="POST" action="?/restore" use:enhance>
								<input type="hidden" name="occurrence" value={o.recurrenceId} />
								<Button type="submit" variant="ghost" size="sm">{p.restore}</Button>
							</form>
						{/if}
					{:else}
						{#if o.roomId || data.now >= o.start - 5 * 60_000}
							<form method="POST" action="?/join" use:enhance>
								<input type="hidden" name="occurrence" value={o.recurrenceId} />
								<Button type="submit" variant="primary" size="sm">{s.join}</Button>
							</form>
						{/if}
						{#if call.canEdit}
							<details>
								<summary>{p.edit}</summary>
								<form method="POST" action="?/edit" use:enhance>
									<input type="hidden" name="occurrence" value={o.recurrenceId} />
									<input type="hidden" name="rrule" value={call.rrule ?? ''} />
									<input name="title" value={o.title} required maxlength="120" />
									<textarea name="description">{o.description}</textarea>
									<input name="date" type="date" value={o.recurrenceId.slice(0, 10)} required />
									<input name="time" type="time" value={o.recurrenceId.slice(11, 16)} required />
									<select name="length">
										{#each s.form.lengths as minutes (minutes)}
											<option value={minutes} selected={minutes === o.durationMin}
												>{s.length(minutes)}</option
											>
										{/each}
									</select>
									<select name="scope">
										<option value="this">{p.scopeThis}</option>
										{#if call.rrule}<option value="following">{p.scopeFollowing}</option>{/if}
										<option value="all">{p.scopeAll}</option>
									</select>
									<Button type="submit" variant="primary" size="sm">{s.form.done}</Button>
								</form>
							</details>
							<form method="POST" action="?/cancel" use:enhance>
								<input type="hidden" name="occurrence" value={o.recurrenceId} />
								<select name="scope">
									<option value="this">{p.scopeThis}</option>
									{#if call.rrule}<option value="following">{p.scopeFollowing}</option>{/if}
									<option value="all">{p.scopeAll}</option>
								</select>
								<Button type="submit" variant="ghost" size="sm">{p.cancelCall}</Button>
							</form>
						{/if}
					{/if}
				</div>
			{/each}
		</div>
		<aside class="rail">
			<form method="POST" action="?/rsvp" use:enhance>
				<h3>{p.going}</h3>
				<div class="rsvp">
					{#each ['yes', 'maybe', 'no'] as answer (answer)}
						<Button
							type="submit"
							name="answer"
							value={answer}
							variant={mine === answer ? 'primary' : 'ghost'}
							>{p[answer as 'yes' | 'maybe' | 'no']}</Button
						>
					{/each}
				</div>
			</form>
			<h3>{p.invited(call.invitees.length)}</h3>
			<ul class="guests">
				{#each call.invitees as i (i.userId)}
					<li>
						<span>{i.name}</span>
						<span class="status">
							{i.userId === call.organizerId ? p.organizer : (i.rsvp ?? p.noReply)}
						</span>
					</li>
				{/each}
			</ul>
		</aside>
	</div>
</IndexColumn>

<style>
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 18rem;
		gap: var(--gap-2xl);
		align-items: start;
	}
	.col {
		display: grid;
		gap: var(--gap-xl);
		min-inline-size: 0;
		align-content: start;
	}
	.lobby {
		display: grid;
		gap: var(--gap-md);
		padding: var(--gap-lg);
		border: var(--border-w-hairline) solid var(--hue-z0-border);
		border-radius: var(--radius-surface);
		background: var(--hue-z1-bg);
	}
	.day {
		margin: 0;
		color: var(--hue-z0-muted);
		font-size: var(--type-body);
		font-weight: var(--fw-medium);
	}
	.range {
		margin: 0;
		font-size: 1.75rem;
		font-weight: var(--fw-semibold);
		line-height: 2rem;
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.01em;
	}
	.range small {
		margin-inline-start: 0.375rem;
		color: var(--hue-z0-muted);
		font-size: var(--type-body);
		font-weight: var(--fw-medium);
		letter-spacing: 0;
	}
	.facts {
		display: grid;
		gap: 0.25rem;
		margin: 0;
		padding: 0;
		list-style: none;
		color: var(--hue-z0-muted);
		font-size: var(--type-body);
	}
	.facts li {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
	}
	.join {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap-md);
		align-items: center;
	}
	.why {
		margin: 0;
		color: var(--hue-z0-muted);
		font-size: var(--type-caption);
		font-variant-numeric: tabular-nums;
	}
	.prose {
		margin: 0;
		max-inline-size: var(--measure, 40rem);
		font-size: var(--type-prose, 1rem);
		line-height: 1.5rem;
	}
	h2,
	h3 {
		margin: 0 0 var(--gap-sm);
		font-size: 0.9375rem;
		font-weight: var(--fw-semibold);
		line-height: 1.375rem;
	}
	.occurrence {
		display: flex;
		flex-wrap: wrap;
		gap: var(--gap-sm);
		align-items: center;
		min-block-size: 2.75rem;
		border-block-start: var(--border-w-hairline) solid var(--hue-z0-border);
		font-variant-numeric: tabular-nums;
	}
	.rail {
		display: grid;
		gap: var(--gap-lg);
		align-content: start;
	}
	.rsvp {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 2px;
		padding: 2px;
		border-radius: var(--radius-control);
		background: var(--hue-hover);
	}
	.guests {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.guests li {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
		justify-content: space-between;
		min-block-size: 2.25rem;
		font-size: var(--type-body);
	}
	.status {
		color: var(--hue-z0-muted);
		font-size: var(--type-caption);
	}
	@media (max-width: 63.99rem) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--gap-xl);
		}
	}
</style>
