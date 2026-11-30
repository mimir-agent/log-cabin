<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import TeamEditor from '#lib/components/teams/TeamEditor.svelte';
	import TeamChips from '#lib/components/teams/TeamChips.svelte';
	import TeamFilter from '#lib/components/teams/TeamFilter.svelte';
	import { enhance } from '$app/forms';
	import TeamsView from '#lib/components/teams/TeamsView.svelte';
	import type { Team } from '#lib/server/teams.js';
	import { teams } from '#lib/strings/teams.js';
	import JoinRequests from '#lib/components/invites/JoinRequests.svelte';
	import Avatar from '#lib/components/shell/Avatar.svelte';
	import Badge from '#lib/components/shell/Badge.svelte';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import ListRow from '#lib/components/shell/ListRow.svelte';
	import PageColumns from '#lib/components/shell/PageColumns.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import SegmentedControl from '#lib/components/ui/SegmentedControl.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import StatusLine from '#lib/components/people/StatusLine.svelte';
	import { isActive } from '#lib/people/seen.js';
	import { auth } from '#lib/strings/auth.js';
	import { core } from '#lib/strings/core.js';
	import { invites } from '#lib/strings/invites.js';
	import { people } from '#lib/strings/people.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const s = auth.members;
	const views = $derived([
		{ value: 'members' as const, label: s.title },
		{ value: 'teams' as const, label: teams.title },
		...(data.isAdmin
			? [{ value: 'requests' as const, label: invites.requests.nav, count: data.requests.length }]
			: [])
	]);
	function show(view: 'members' | 'teams' | 'requests') {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- the path is resolved; ?view is its query
		if (view !== 'members') goto(`${resolve('/members')}?view=${view}`);
		else goto(resolve('/members'));
	}

	// The editor is made afresh for each team, so its draft starts from that team.
	let editing = $state<{ team: Team | null; key: number } | null>(null);
	let editorOpen = $state(false);
	let opened = 0;
	function edit(team: Team | null) {
		editing = { team, key: opened++ };
		editorOpen = true;
	}
	const action = (name: string) => `${resolve('/members')}?/${name}`;

	const team = $derived(data.teams.find((t) => t.handle === data.teamHandle));
	const isIn = $derived(team?.people.some((p) => p.userId === data.viewerUserId) ?? false);
	function filterBy(handle: string) {
		const query = [
			handle && `team=${encodeURIComponent(handle)}`,
			data.query && `q=${encodeURIComponent(data.query)}`
		].filter(Boolean);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- the path is resolved; the query follows it
		goto(`${resolve('/members')}${query.length ? `?${query.join('&')}` : ''}`);
	}
</script>

<svelte:head>
	<title>{s.title} · {core.appName}</title>
</svelte:head>

<PageHeader title={s.title}>
	{#snippet actions()}
		{#if data.isAdmin}
			{#if data.view === 'teams'}
				<Button variant="primary" onclick={() => edit(null)}>{teams.new}</Button>
			{:else}
				<Button href={resolve('/settings/invites')} variant="primary">{s.invite}</Button>
			{/if}
		{/if}
	{/snippet}
</PageHeader>

<PageColumns>
	<div class="views">
		<SegmentedControl
			label={invites.requests.views}
			value={data.view}
			options={views}
			onValueChange={show}
		/>
	</div>
	{#if data.view === 'teams'}
		<TeamsView
			teams={data.teams}
			viewerUserId={data.viewerUserId}
			isAdmin={data.isAdmin}
			guestsInTeams={data.guestsInTeams}
			{action}
			onEdit={edit}
		/>
	{:else if data.view === 'requests'}
		<JoinRequests requests={data.requests} />
	{:else}
		<div class="filters">
			<form method="GET" role="search" class="search">
				{#if team}<input type="hidden" name="team" value={team.handle} />{/if}
				<label>
					<span class="u:visually-hidden">{s.search}</span>
					<input name="q" type="search" placeholder={s.search} value={data.query} />
				</label>
			</form>
			{#if data.teams.length}
				<TeamFilter
					teams={data.teams.map((t) => ({ ...t, count: t.people.length }))}
					value={data.teamHandle}
					onValueChange={filterBy}
				/>
			{/if}
		</div>
		{#if team}
			<div class="banner">
				<span class="tile" aria-hidden="true">{team.emoji ?? team.name.charAt(0)}</span>
				<div class="about">
					<h2>{team.name}</h2>
					<p>{teams.subtitle(team.handle, team.people.length, isIn)}</p>
					{#if team.description}<p>{team.description}</p>{/if}
				</div>
				{#if data.isAdmin}
					<Button size="sm" variant="ghost" onclick={() => edit(team)}>
						{teams.editor.editTitle}
					</Button>
				{/if}
				{#if team.open}
					<form method="POST" action={action(isIn ? 'removeMember' : 'addMember')} use:enhance>
						<input type="hidden" name="teamId" value={team.id} />
						<input type="hidden" name="userId" value={data.viewerUserId} />
						<Button type="submit" size="sm">{isIn ? teams.leave : teams.join}</Button>
					</form>
				{/if}
			</div>
		{/if}
		{#if data.members.length === 0}
			<EmptyState title={team ? teams.filter.empty : s.empty} />
		{:else}
			<ul role="list" class="list">
				{#each data.members as member (member.id)}
					{@const active = isActive(member.lastSeenAt, Date.now())}
					<li>
						<ListRow href={resolve('/people/[username]', { username: member.username })}>
							{#snippet leading()}
								<Avatar
									name={member.name}
									src={member.avatarUrl}
									presence={active ? 'online' : null}
									presenceLabel={active ? people.seen.activeNow : undefined}
								/>
							{/snippet}
							{member.name}
							{#snippet description()}
								{#if member.status}<StatusLine status={member.status} />{/if}
								<TeamChips
									teams={data.teams.filter((t) => t.people.some((p) => p.userId === member.userId))}
								/>
							{/snippet}
							{#snippet meta()}
								{core.roles[member.role]}
								{#if member.deactivatedAt}<Badge>{s.deactivated}</Badge>{/if}
							{/snippet}
						</ListRow>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
	{#if editing}
		{#key editing.key}
			<TeamEditor
				bind:open={editorOpen}
				team={editing.team}
				teams={data.teams}
				roster={data.roster}
				guestsInTeams={data.guestsInTeams}
				{action}
			/>
		{/key}
	{/if}
</PageColumns>

<style>
	.views {
		padding: var(--gap-md) var(--gap-lg) 0;
	}

	.filters {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
		padding: var(--gap-md) var(--gap-lg);
	}

	.search {
		flex: 1;
		min-inline-size: 0;
	}

	.search input[type='search'] {
		inline-size: 100%;
		block-size: 2rem;
	}

	@media (pointer: coarse) {
		.search input[type='search'] {
			block-size: 2.75rem;
		}

		.list :global(.row) {
			min-block-size: 2.75rem;
		}
	}

	.banner {
		display: flex;
		gap: var(--gap-md);
		align-items: center;
		padding: var(--gap-md) var(--gap-lg);
		border-block-end: var(--border-w-hairline) solid var(--hue-z0-border);
	}

	.tile {
		display: grid;
		flex: none;
		place-items: center;
		inline-size: 3rem;
		block-size: 3rem;
		border-radius: var(--radius-control);
		background-color: var(--hue-hover);
		font-size: 1.5rem;
		line-height: 1;
	}

	.about {
		flex: 1;
		min-inline-size: 0;
	}

	.about h2,
	.about p {
		margin: 0;
	}

	.about p {
		color: var(--hue-z0-muted);
		font-size: var(--type-caption);
	}

	.list {
		padding: 0;
		margin: 0;
	}
</style>
