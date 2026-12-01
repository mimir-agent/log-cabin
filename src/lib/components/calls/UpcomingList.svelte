<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import FacePile from '#lib/components/ui/FacePile.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import type { UpcomingCall } from '#lib/server/calls/scheduled.js';
	import { schedule as s } from '#lib/strings/schedule.js';

	let {
		rows,
		scheduleHref,
		showPlace = true
	}: { rows: UpcomingCall[]; scheduleHref: string; showPlace?: boolean } = $props();

	const time = (ms: number) =>
		new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(ms);
	const day = (ms: number) =>
		new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(
			ms
		);
</script>

<section class="section" aria-label={s.upcoming}>
	<header class="head">
		<h2>{s.upcoming}</h2>
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the caller resolves the path -->
		<a class="schedule" href={scheduleHref}>{s.title}</a>
	</header>
	{#if rows.length === 0}
		<p class="empty">{s.noUpcoming}</p>
	{:else}
		<ul class="rows">
			{#each rows as row (row.id)}
				<li class="row" data-declined={row.myRsvp === 'no' ? '' : undefined}>
					<div class="when">
						<span class="time">{time(row.start)}</span>
						<span class="length">{s.length(row.durationMin)}</span>
					</div>
					<div class="text">
						<p class="line">
							<a class="title" href={resolve('/calls/scheduled/[id]', { id: row.id })}
								>{row.title}</a
							>
							{#if row.rrule}
								<span class="repeat"><Icon name="refresh" size={16} label={s.repeats} /></span>
							{/if}
							{#if row.agendaNoteId}
								<a class="agenda" href={resolve('/notes/[id]', { id: row.agendaNoteId })}
									><Icon name="note-filled" size={16} label={s.agenda.link} /></a
								>
							{/if}
						</p>
						<p class="meta">
							{day(row.start)}{row.rrule ? ` · ${s.sentence(row.rrule, row.dtstartLocal)}` : ''}
							{#if showPlace}
								·
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the server builds the place's path -->
								<a href={row.place.href}>{row.place.name}</a>
							{/if}
						</p>
					</div>
					<div class="faces">
						<FacePile
							people={row.invitees}
							limit={5}
							size="xs"
							label={s.page.invited(row.invitees.length)}
						/>
					</div>
					<div class="slot">
						{#if row.joinable}
							<form method="POST" action="/calls/scheduled/{row.id}?/join" use:enhance>
								<input type="hidden" name="occurrence" value={row.recurrenceId} />
								<Button type="submit" variant="primary" size="sm">{s.join}</Button>
							</form>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.section {
		display: grid;
		gap: var(--gap-xs);
		margin-block-end: var(--gap-xl);
	}
	h2 {
		margin: 0;
		font-size: 0.9375rem;
		font-weight: var(--fw-semibold);
		line-height: 1.375rem;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	.schedule {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--tap-min);
		color: var(--hue-accent-subtle-fg);
		font-size: var(--type-body);
		text-decoration: none;
	}
	.empty {
		margin: 0;
		color: var(--hue-z0-muted);
	}
	.rows {
		display: grid;
		gap: var(--gap-xs);
		margin: 0 calc(var(--gap-sm) * -1);
		padding: var(--gap-sm) 0;
		list-style: none;
	}
	/* A row leads with its time, not its faces: a day's calls then read as a column of times. */
	.row {
		position: relative;
		display: grid;
		grid-template-columns: 4.5rem minmax(0, 1fr) 6rem 6.25rem;
		grid-template-areas: 'when text faces slot';
		align-items: center;
		column-gap: 0.75rem;
		padding: 0.625rem 0.5rem 0.625rem 0.75rem;
		border-radius: var(--radius-surface);
		transition: background-color var(--motion-fast) var(--motion-ease);
	}
	.row:hover {
		background-color: var(--hue-hover);
	}
	.row:has(.title:focus-visible) {
		outline: var(--focus-ring-width, 2px) solid var(--hue-focus-ring);
		outline-offset: calc(var(--focus-ring-width, 2px) * -1);
	}
	.when {
		grid-area: when;
		align-self: start;
		display: grid;
		font-variant-numeric: tabular-nums;
	}
	.time {
		font-size: 0.9375rem;
		font-weight: var(--fw-medium);
		line-height: 1.375rem;
		white-space: nowrap;
	}
	.length {
		color: var(--hue-text-quaternary);
		font-size: var(--type-caption);
		line-height: 1rem;
	}
	.text {
		grid-area: text;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		min-inline-size: 0;
	}
	.line {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin: 0;
		font-size: 0.9375rem;
		line-height: 1.375rem;
	}
	.title {
		overflow: hidden;
		min-inline-size: 0;
		color: var(--hue-z0-fg);
		font-weight: var(--fw-medium);
		text-decoration: none;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* The title link covers the row. */
	.title::after {
		position: absolute;
		inset: 0;
		border-radius: inherit;
		content: '';
	}
	.title:focus-visible {
		outline: none;
	}
	.repeat {
		display: inline-flex;
		flex: none;
		color: var(--hue-text-quaternary);
	}
	/* Above the title's cover: opens the agenda. */
	.agenda {
		position: relative;
		display: inline-flex;
		flex: none;
		color: var(--hue-text-quaternary);
	}
	.agenda:hover {
		color: var(--hue-z0-fg);
	}
	.meta {
		overflow: hidden;
		margin: 0;
		color: var(--hue-z0-muted);
		font-size: var(--type-body);
		line-height: 1.25rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* Above the title's cover: opens the channel. */
	.meta a {
		position: relative;
		color: inherit;
		text-decoration: none;
	}
	.meta a:hover {
		color: var(--hue-z0-fg);
	}
	.faces {
		grid-area: faces;
		justify-self: end;
		display: flex;
		align-items: center;
	}
	.slot {
		grid-area: slot;
		justify-self: end;
		position: relative;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		min-block-size: 2rem;
	}
	.row[data-declined] .title {
		color: var(--hue-z0-muted);
	}
	@media (max-width: 39.99rem) {
		.row {
			grid-template-columns: 4.5rem minmax(0, 1fr) auto;
			grid-template-areas: 'when text text' 'when faces slot';
			row-gap: 0.25rem;
		}
		.faces {
			justify-self: start;
			padding-block-start: 0.125rem;
		}
		.meta {
			display: -webkit-box;
			-webkit-line-clamp: 2;
			-webkit-box-orient: vertical;
			white-space: normal;
		}
		/* A channel name wraps whole or not at all. */
		.meta a {
			white-space: nowrap;
		}
		.slot {
			min-block-size: var(--tap-min, 2.75rem);
		}
	}
</style>
