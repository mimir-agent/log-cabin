<!--
@component
A person's teams as small chips: the first two, then `+N`. The rail and the People page show it
under a name.
-->
<script lang="ts">
	import { teams as s } from '#lib/strings/teams.js';

	type Props = { teams: { id: string; name: string; emoji: string | null }[] };

	let { teams }: Props = $props();
	const shown = 2;
</script>

{#if teams.length}
	<span class="chips">
		{#each teams.slice(0, shown) as team (team.id)}
			<span class="chip">{team.emoji ?? ''} {team.name}</span>
		{/each}
		{#if teams.length > shown}
			<span class="chip" title={teams.map((t) => t.name).join(', ')}>
				{s.filter.more(teams.length - shown)}
			</span>
		{/if}
	</span>
{/if}

<style>
	.chips {
		display: flex;
		gap: var(--gap-xs);
		min-inline-size: 0;
	}

	.chip {
		overflow: hidden;
		padding: 0 var(--gap-xs);
		border-radius: var(--radius-control);
		background-color: var(--hue-hover);
		color: var(--hue-z0-muted);
		font-size: var(--type-caption);
		line-height: 1.25rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
