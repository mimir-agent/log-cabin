<!--
@component
A team named in text, as a chip on a faint plate: the team's current name (the text stores only
its id), blue for people in it. On a pointer it opens a card of who is in it; on touch, a sheet.
A deleted team stays as the word it was written with.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Avatar from '#lib/components/shell/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import HoverCard from '#lib/components/ui/HoverCard.svelte';
	import { teams as s } from '#lib/strings/teams.js';
	import type { TeamOption } from '#lib/editor/extensions.js';

	type Summary = TeamOption & { description: string | null; open: boolean };
	type Person = { userId: string; name: string; avatarUrl: string | null };
	/** The card's list is this many people; the sheet shows them all. */
	const cardLimit = 6;

	let { id, label }: { id: string; label: string } = $props();

	const team = $derived((page.data.teams as Summary[]).find((t) => t.id === id));
	const viewerId = $derived(page.data.user?.id);
	let people = $state<Person[] | null>(null);
	let failed = $state(false);
	let sheetOpen = $state(false);

	async function load(open: boolean) {
		if (!open || people) return;
		failed = false;
		const response = await fetch(`/teams/${encodeURIComponent(id)}/people`);
		if (!response.ok) {
			failed = true;
			return;
		}
		people = ((await response.json()) as { people: Person[] }).people;
	}

	function tap(event: MouseEvent) {
		if (!matchMedia('(hover: none)').matches) return;
		event.preventDefault();
		sheetOpen = true;
		void load(true);
	}
</script>

{#snippet face(person: Person, size: 'sm' | 'md')}
	<li class="member">
		<Avatar name={person.name} src={person.avatarUrl} {size} />
		<span class="who">{person.name}</span>
		{#if person.userId === viewerId}<span class="you">{s.card.you}</span>{/if}
	</li>
{/snippet}

{#snippet head(t: NonNullable<typeof team>)}
	<div class="head">
		<span class="tile" aria-hidden="true">{t.emoji ?? t.name.charAt(0)}</span>
		<span class="titles">
			<span class="name">{t.name}</span>
			<span class="sub">{s.card.sub(t.handle, t.count, t.open)}</span>
		</span>
	</div>
	{#if t.description}<p class="desc">{t.description}</p>{/if}
{/snippet}

{#snippet list(size: 'sm' | 'md', shown: Person[])}
	{#if failed}
		<p class="none">
			{s.card.error}
			<button type="button" class="retry" onclick={() => load(true)}>{s.card.retry}</button>
		</p>
	{:else if !people}
		<ul class="members" aria-hidden="true">
			{#each [0, 1, 2, 3, 4] as row (row)}<li class="member skeleton"></li>{/each}
		</ul>
	{:else if people.length === 0}
		<p class="none">{s.card.empty}</p>
	{:else}
		<ul class="members">
			{#each shown as person (person.userId)}{@render face(person, size)}{/each}
		</ul>
	{/if}
{/snippet}

{#if !team}
	<span class="team-mention" data-gone title={s.mention.gone}>@{label}</span>
{:else}
	<HoverCard onOpenChange={load} width="20rem">
		{#snippet trigger({ props })}
			<button
				{...props}
				type="button"
				class="team-mention"
				data-mine={team.mine || undefined}
				aria-haspopup="dialog"
				onclick={tap}
			>
				@{team.name}
			</button>
		{/snippet}
		{@render head(team)}
		{@render list('sm', people?.slice(0, cardLimit) ?? [])}
		{#if people && people.length > 0}
			<p class="more">
				{#if people.length > cardLimit}{s.card.more(people.length - cardLimit)} ·
				{/if}
				<a href="{resolve('/members')}?team={team.handle}">{s.card.openTeam}</a>
			</p>
		{/if}
	</HoverCard>
	<Dialog bind:open={sheetOpen} title={team.name} sheet size="sm">
		{@render head(team)}
		<div class="scroll">{@render list('md', people ?? [])}</div>
		{#snippet actions()}
			{#if team.open && viewerId}
				<form
					method="POST"
					action="/members?/{team.mine ? 'removeMember' : 'addMember'}"
					use:enhance={() =>
						async ({ update }) =>
							update({ reset: false })}
				>
					<input type="hidden" name="teamId" value={team.id} />
					<input type="hidden" name="userId" value={viewerId} />
					<Button type="submit">{team.mine ? s.leave : s.join}</Button>
				</form>
			{/if}
		{/snippet}
	</Dialog>
{/if}

<style>
	.head {
		display: flex;
		gap: var(--gap-md);
		align-items: center;
		min-inline-size: 0;
	}

	.tile {
		display: grid;
		flex: none;
		place-items: center;
		inline-size: 2.5rem;
		block-size: 2.5rem;
		border-radius: var(--radius-control);
		background-color: var(--hue-hover);
		font-size: 1.375rem;
		line-height: 1;
	}

	.titles {
		display: grid;
		min-inline-size: 0;
	}

	.name,
	.sub,
	.who {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.name {
		font-weight: var(--fw-semibold);
	}

	.sub,
	.you,
	.more {
		color: var(--hue-z2-muted);
		font-size: var(--type-caption);
	}

	.desc,
	.none,
	.more {
		margin: 0;
	}

	.desc,
	.none {
		color: var(--hue-z2-muted);
	}

	.desc {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.members {
		display: grid;
		margin: 0;
		padding: var(--gap-xs) 0 0;
		list-style: none;
		border-block-start: var(--border-w-hairline) solid var(--hue-z2-border);
	}

	.member {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
		block-size: 2rem;
		min-inline-size: 0;
	}

	.skeleton {
		margin-block: var(--gap-xs);
		border-radius: var(--radius-control);
		background-color: var(--hue-hover);
	}

	.more a,
	.retry {
		color: inherit;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	.retry {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		cursor: pointer;
	}

	/* On the sheet the list is the part that scrolls, with 44px rows. */
	.scroll {
		overflow-y: auto;
		max-block-size: 70dvb;
		overscroll-behavior: contain;
	}

	.scroll .member {
		block-size: 2.75rem;
		gap: var(--gap-md);
		font-size: var(--type-control);
	}
</style>
