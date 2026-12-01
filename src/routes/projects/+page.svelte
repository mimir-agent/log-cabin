<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Avatar from '#lib/components/shell/Avatar.svelte';
	import Badge from '#lib/components/shell/Badge.svelte';
	import EmptyState from '#lib/components/shell/EmptyState.svelte';
	import ListRow from '#lib/components/shell/ListRow.svelte';
	import PageColumns from '#lib/components/shell/PageColumns.svelte';
	import PageHeader from '#lib/components/shell/PageHeader.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import SuedeButton from '#lib/components/ui/SuedeButton.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import { core } from '#lib/strings/core.js';
	import { chat } from '#lib/strings/chat.js';
	import { posts } from '#lib/strings/posts.js';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const s = posts.projects;
	const title = $derived(data.archived ? s.archivedTitle : s.title);
	// A refused form comes back with its message.
	let creating = $state(!!form?.message);
	// The sidebar's New channel links here with ?new. The page stays mounted when that link is
	// followed from /projects, so watch the URL, then drop ?new so a reload doesn't reopen it.
	$effect(() => {
		if (!page.url.searchParams.has('new')) return;
		creating = true;
		void goto(resolve('/projects'), { replaceState: true });
	});
	let query = $state('');
	const shown = $derived(
		data.projects.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
	);
</script>

<svelte:head>
	<title>{title} · {core.appName}</title>
</svelte:head>

<PageHeader {title}>
	{#snippet actions()}
		{#if data.canCreate && !data.archived}
			<Button variant="ghost" onclick={() => (creating = true)}>{s.create}</Button>
		{/if}
	{/snippet}
</PageHeader>
<PageColumns>
	<div class="bar">
		{#if data.projects.length > 0}
			<input
				class="search"
				type="search"
				aria-label={s.search}
				placeholder={s.search}
				bind:value={query}
			/>
		{/if}
		{#if data.archived}
			<a class="quiet" href={resolve('/projects')}>{s.showOpen}</a>
		{:else}
			<a class="quiet" href={resolve('/projects?archived=1')}>{s.showArchived}</a>
		{/if}
	</div>
	{#if data.projects.length === 0}
		<EmptyState title={s.empty} size="index">
			{#snippet icon()}<Icon name="project" size={32} />{/snippet}
		</EmptyState>
	{:else}
		{#if shown.length === 0}
			<p class="none">{s.noMatches}</p>
		{/if}
		<ul class="list" role="list">
			{#each shown as project (project.id)}
				<li>
					<ListRow href={resolve('/projects/[id]', { id: project.id })}>
						{#snippet leading()}<Avatar
								name={project.name}
								accessory={project.accessory}
								shape="square"
							/>{/snippet}
						{#snippet description()}{project.description}{/snippet}
						{#snippet meta()}
							{#if project.private}<Badge>{s.privateBadge}</Badge>{/if}
							{#if project.isMember}<Badge>{s.joinedBadge}</Badge>{/if}
						{/snippet}
						{project.name}
					</ListRow>
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.canCreate && !data.archived}
		<Dialog bind:open={creating} title={s.create} sheet>
			<form id="new-project" method="POST" action="?/create" class="create" use:enhance>
				{#if form?.message}
					<p role="alert">{form.message}</p>
				{/if}
				<label class="field">
					<span>{s.name}</span>
					<input name="name" required maxlength="80" value={form?.name ?? ''} />
				</label>
				<label class="field">
					<span>{s.description}</span>
					<textarea name="description" rows="3" value={form?.description ?? ''}></textarea>
				</label>
				<label class="check">
					<input type="checkbox" name="private" checked={form?.private ?? false} />
					<span>{s.private}</span>
				</label>
				<label class="check">
					<input type="checkbox" name="chat" checked={form?.chat ?? false} />
					<span>{chat.channel.option}</span>
				</label>
			</form>
			{#snippet actions()}
				<Button onclick={() => (creating = false)}>{s.cancel}</Button>
				<SuedeButton type="submit" form="new-project">{s.submitCreate}</SuedeButton>
			{/snippet}
		</Dialog>
	{/if}
</PageColumns>

<style>
	.quiet {
		display: inline-flex;
		align-items: center;
		block-size: var(--control-h-sm);
		padding-inline: var(--gap-sm);
		border-radius: var(--radius-control);
		color: var(--hue-z0-muted);
		font-size: var(--type-body);
		text-decoration: none;
		white-space: nowrap;
	}

	.quiet:hover {
		background-color: var(--hue-hover);
		color: var(--hue-z0-fg);
	}

	.bar {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
		justify-content: flex-end;
		padding: var(--gap-md);
	}

	.search {
		flex: 1;
		min-inline-size: 0;
		min-block-size: var(--control-h-md);
		padding: var(--gap-xs) var(--gap-sm);
		border: var(--border-w-hairline) solid var(--hue-z0-border);
		border-radius: var(--radius-control);
		background-color: var(--hue-z0-bg);
		color: inherit;
		font: inherit;
		font-size: var(--type-control);
	}

	.none {
		margin: 0;
		padding: var(--gap-md);
		color: var(--hue-z0-muted);
		font-size: var(--type-body);
	}

	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.list > li {
		border-block-end: var(--border-w-hairline) solid var(--hue-z0-border);
	}

	.create {
		display: grid;
		gap: var(--gap-md);
		font-size: var(--type-body);
	}

	.create p {
		margin: 0;
	}

	.field {
		display: grid;
		gap: var(--gap-xs);
	}

	.field > span {
		color: var(--hue-z2-muted);
		font-size: var(--type-caption);
	}

	.field input,
	.field textarea {
		min-block-size: var(--control-h-md);
		padding: var(--gap-xs) var(--gap-sm);
		border: var(--border-w-hairline) solid var(--hue-z2-border);
		border-radius: var(--radius-control);
		background-color: var(--hue-z2-bg);
		color: inherit;
		font: inherit;
		font-size: var(--type-control);
	}

	.check {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
	}
</style>
