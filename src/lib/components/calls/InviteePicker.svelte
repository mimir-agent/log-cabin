<script lang="ts">
	import type { Invitee } from './invitee.js';
	import Avatar from '#lib/components/shell/Avatar.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { schedule } from '#lib/strings/schedule.js';

	let { options, chosen = $bindable([]) }: { options: Invitee[]; chosen: Invitee[] } = $props();
	const s = schedule.form;

	let query = $state('');
	let focused = $state(false);
	// Closed by a pick, opened again by typing.
	let listOpen = $state(false);
	// "@" narrows the list to teams, as it does in a post.
	const matches = $derived.by(() => {
		const typed = query.trim().replace(/^@/, '').toLowerCase();
		const teamsOnly = query.trim().startsWith('@');
		return options.filter(
			(o) =>
				!chosen.some((c) => c.kind === o.kind && c.id === o.id) &&
				(!teamsOnly || o.kind === 'team') &&
				o.name.toLowerCase().includes(typed)
		);
	});

	function add(option: Invitee) {
		chosen = [...chosen, option];
		query = '';
		listOpen = false;
	}
	function remove(option: Invitee) {
		chosen = chosen.filter((c) => c !== option);
	}
	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && matches[0]) {
			event.preventDefault();
			add(matches[0]);
		}
		if (event.key === 'Backspace' && query === '' && chosen.length > 0) {
			remove(chosen[chosen.length - 1]);
		}
	}
</script>

<div class="picker">
	<div class="field" data-focus={focused || undefined}>
		{#each chosen as c (`${c.kind}:${c.id}`)}
			<span class="chip" data-team={c.kind === 'team' || undefined}>
				{@render face(c)}
				{c.kind === 'team' ? c.name : c.name.split(' ')[0]}
				<button
					type="button"
					class="x"
					aria-label={s.removeInvitee(c.name)}
					onclick={() => remove(c)}
				>
					<Icon name="x" size={16} />
				</button>
			</span>
			<input type="hidden" name={c.kind === 'team' ? 'teams' : 'people'} value={c.id} />
		{/each}
		<input
			class="query"
			role="combobox"
			aria-expanded={focused && matches.length > 0}
			aria-controls="invitee-list"
			aria-label={s.invitees}
			autocomplete="off"
			placeholder={chosen.length ? '' : s.inviteePlaceholder}
			bind:value={query}
			oninput={() => (listOpen = true)}
			{onkeydown}
			onfocus={() => ((focused = true), (listOpen = true))}
			onblur={() => (focused = false)}
		/>
	</div>
	{#if focused && listOpen}
		<ul id="invitee-list" class="list" role="listbox" aria-label={s.invitees}>
			{#each matches.slice(0, 6) as o (`${o.kind}:${o.id}`)}
				<li role="option" aria-selected="false">
					<!-- mousedown, not click: the input's blur would close the list first -->
					<button type="button" onmousedown={(e) => (e.preventDefault(), add(o))}>
						{@render face(o)}{o.name}
						{#if o.kind === 'team'}<span class="count">{s.teamCount(o.count ?? 0)}</span>{/if}
					</button>
				</li>
			{:else}
				<li class="none">{s.inviteeNone}</li>
			{/each}
		</ul>
	{/if}
</div>

{#snippet face(o: Invitee)}
	{#if o.kind === 'person'}
		<Avatar name={o.name} src={o.src} size="xs" />
	{:else}
		<span class="team-face" aria-hidden="true">
			{#if o.emoji}{o.emoji}{:else}<Icon name="users" size={16} />{/if}
		</span>
	{/if}
{/snippet}

<style>
	.picker {
		position: relative;
	}
	.field {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		align-items: center;
		min-block-size: var(--control-h-md, 2.25rem);
		padding: 0.25rem var(--gap-md);
		border: var(--border-w-hairline) solid var(--hue-border-secondary);
		border-radius: var(--radius-control);
		background: var(--hue-field-bg, transparent);
	}
	.field[data-focus] {
		outline: var(--focus-ring-width, 2px) solid var(--hue-focus-ring);
		outline-offset: 1px;
	}
	.chip {
		display: inline-flex;
		gap: 0.375rem;
		align-items: center;
		block-size: 1.75rem;
		padding: 0 0.375rem 0 0.25rem;
		border-radius: 999px;
		background: var(--hue-hover);
		font-size: var(--type-control, 0.875rem);
		font-weight: var(--fw-medium);
	}
	.x {
		display: grid;
		place-items: center;
		inline-size: 1.25rem;
		block-size: 1.25rem;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: inherit;
	}
	.query {
		flex: 1;
		min-inline-size: 6rem;
		border: 0;
		outline: none;
		background: none;
		color: inherit;
		font: inherit;
	}
	.list {
		position: absolute;
		inset-inline: 0;
		z-index: 2;
		margin: 0.25rem 0 0;
		padding: var(--gap-xs);
		list-style: none;
		border-radius: var(--radius-surface);
		background: var(--hue-z2-bg);
		box-shadow: var(--elevation-popover);
	}
	.list button {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
		inline-size: 100%;
		min-block-size: 2.25rem;
		padding: 0 var(--gap-sm);
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
	}
	.list button:hover {
		background: var(--hue-hover);
	}
	.team-face {
		display: grid;
		place-items: center;
		inline-size: 1.25rem;
		block-size: 1.25rem;
		border-radius: 50%;
		background: var(--hue-accent-subtle);
		color: var(--hue-accent-subtle-fg);
		font-size: 0.75rem;
	}
	.count {
		margin-inline-start: auto;
		color: var(--hue-z2-muted);
		font-size: var(--type-caption);
	}
	.none {
		padding: var(--gap-sm);
		color: var(--hue-z2-muted);
	}
	@media (pointer: coarse) {
		.field {
			gap: var(--gap-sm);
			min-block-size: var(--tap-min);
		}
		.x {
			position: relative;
		}
		.x::after {
			content: '';
			position: absolute;
			inset: -0.75rem;
		}
		.list button {
			min-block-size: var(--tap-min);
		}
	}
</style>
