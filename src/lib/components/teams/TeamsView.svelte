<script lang="ts">
	import { tick } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import ListRow from '#lib/components/shell/ListRow.svelte';
	import Badge from '#lib/components/shell/Badge.svelte';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import FacePile from '#lib/components/ui/FacePile.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { toast } from '#lib/components/ui/Toast.svelte';
	import type { Team } from '#lib/server/teams.js';
	import { teams as s } from '#lib/strings/teams.js';

	type Props = {
		teams: Team[];
		viewerUserId: string;
		isAdmin: boolean;
		guestsInTeams: boolean;
		/** The page's form action URL for `name`, which keeps the page on this view. */
		action: (name: string) => string;
		onEdit: (team: Team) => void;
	};

	let { teams, viewerUserId, isAdmin, guestsInTeams, action, onEdit }: Props = $props();

	let guests = $state(guestsInTeams);
	let guestsForm = $state<HTMLFormElement>();

	// Join and Leave show at once; the answer from the server either keeps them or puts them back.
	const joined = $state<Record<string, boolean>>({});

	const isIn = (team: Team) =>
		joined[team.id] ?? team.people.some((p) => p.userId === viewerUserId);
	const count = (team: Team) =>
		team.people.length +
		(isIn(team) ? 1 : 0) -
		(team.people.some((p) => p.userId === viewerUserId) ? 1 : 0);

	function change(team: Team, joining: boolean): SubmitFunction {
		return () => {
			joined[team.id] = joining;
			return async ({ result, update }) => {
				if (result.type !== 'success') toast((joining ? s.joinFailed : s.leaveFailed)(team.name));
				await update({ reset: false });
				delete joined[team.id];
			};
		};
	}
</script>

{#if teams.length === 0}
	<EmptyState title={isAdmin ? s.emptyAdmin : s.emptyMember} />
{:else}
	<ul role="list" class="list" aria-label={s.list}>
		{#each teams as team (team.id)}
			<li>
				<ListRow>
					{#snippet leading()}
						<span class="tile" aria-hidden="true">{team.emoji ?? team.name.charAt(0)}</span>
					{/snippet}
					<span class="name">{team.name}</span>
					{#if team.open}<Badge>{s.open}</Badge>{/if}
					{#snippet description()}
						{s.subtitle(team.handle, count(team), isIn(team))}
					{/snippet}
					{#snippet meta()}
						<span class="faces"
							><FacePile
								people={team.people.map((p) => ({ id: p.userId, name: p.name, src: p.avatarUrl }))}
								label={s.faces(team.name)}
							/></span
						>
						{#if isAdmin}
							<Button size="sm" variant="ghost" onclick={() => onEdit(team)}>
								{s.editor.editTitle}
							</Button>
						{/if}
						{#if team.open}
							{@const joining = !isIn(team)}
							<form
								method="POST"
								action={action(joining ? 'addMember' : 'removeMember')}
								use:enhance={change(team, joining)}
							>
								<input type="hidden" name="teamId" value={team.id} />
								<input type="hidden" name="userId" value={viewerUserId} />
								<Button type="submit" size="sm">{joining ? s.join : s.leave}</Button>
							</form>
						{/if}
					{/snippet}
				</ListRow>
			</li>
		{/each}
	</ul>
{/if}

{#if isAdmin}
	<form
		class="guests"
		method="POST"
		action={action('guestsInTeams')}
		bind:this={guestsForm}
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<input type="hidden" name="on" value={guests ? '1' : '0'} />
		<Switch
			label={s.guests.label}
			description={guests ? s.guests.on : s.guests.off}
			bind:checked={guests}
			onCheckedChange={async () => {
				await tick();
				guestsForm?.requestSubmit();
			}}
		/>
	</form>
{/if}

<style>
	.list {
		padding: var(--gap-sm) 0 0;
		margin: 0;
		list-style: none;
	}

	.tile {
		display: grid;
		place-items: center;
		inline-size: 2rem;
		block-size: 2rem;
		border-radius: var(--radius-control);
		background-color: var(--hue-hover);
		font-size: 1.125rem;
		line-height: 1;
	}

	.name {
		font-weight: var(--fw-regular);
	}

	/* The name and the button need the room. */
	@media (max-width: 30rem) {
		.faces {
			display: none;
		}
	}

	.guests {
		padding: var(--gap-lg);
		border-block-start: var(--border-w-hairline) solid var(--hue-z0-border);
	}
</style>
