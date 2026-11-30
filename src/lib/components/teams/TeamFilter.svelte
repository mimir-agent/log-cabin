<!--
@component
`All teams ⌄`: a button that opens a menu of the teams, each with its emoji and count, the
current one checked. `value` is a team's handle, or '' for all.
-->
<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import Icon from '#lib/components/ui/Icon.svelte';
	import Menu from '#lib/components/ui/Menu.svelte';
	import { teams as s } from '#lib/strings/teams.js';

	type Props = {
		teams: { id: string; handle: string; name: string; emoji: string | null; count: number }[];
		value: string;
		onValueChange: (handle: string) => void;
	};

	let { teams, value, onValueChange }: Props = $props();
	const current = $derived(teams.find((t) => t.handle === value));
</script>

<Menu align="end">
	{#snippet trigger({ props })}
		<button {...props} type="button" class="filter" aria-label={s.filter.label}>
			{current ? `${current.emoji ?? ''} ${current.name}` : s.filter.all}
			<Icon name="chevron-down" />
		</button>
	{/snippet}
	<DropdownMenu.RadioGroup {value} onValueChange={(handle) => onValueChange(handle)}>
		<DropdownMenu.RadioItem value="">{s.filter.all}</DropdownMenu.RadioItem>
		<DropdownMenu.Separator />
		{#each teams as team (team.id)}
			<DropdownMenu.RadioItem value={team.handle}>
				{team.emoji ?? ''}
				{team.name}
				<span data-menu-hint>{team.count}</span>
			</DropdownMenu.RadioItem>
		{/each}
	</DropdownMenu.RadioGroup>
</Menu>

<style>
	.filter {
		display: inline-flex;
		flex: none;
		gap: var(--gap-xs);
		align-items: center;
		block-size: 2rem;
		padding-inline: var(--gap-md);
		border: var(--border-w-hairline) solid var(--hue-z0-border);
		border-radius: var(--radius-control);
		background: none;
		color: var(--hue-z0-fg);
		font: inherit;
		font-size: var(--type-control);
		white-space: nowrap;
		cursor: pointer;
	}

	@media (pointer: coarse) {
		.filter {
			block-size: 2.75rem;
		}
	}
</style>
