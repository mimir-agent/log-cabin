<script lang="ts">
	import { resourceKey } from '#lib/editor/doc.js';
	import { editor as text } from '#lib/strings/editor.js';
	import { teams as teamText } from '#lib/strings/teams.js';
	import type { MentionItem } from './extensions.js';
	import SuggestionList from './SuggestionList.svelte';
	import type { SuggestionListExports } from './suggestion-render.js';

	const { onselect }: { onselect: (item: MentionItem) => void } = $props();

	let list: SuggestionListExports<MentionItem>;

	export const show: SuggestionListExports<MentionItem>['show'] = (items, rect, input) =>
		list.show(items, rect, input);
	export const keydown: SuggestionListExports<MentionItem>['keydown'] = (event) =>
		list.keydown(event);
</script>

<SuggestionList
	bind:this={list}
	label={text.mentionList}
	empty={text.mentionEmpty}
	key={(item) =>
		'team' in item ? `team:${item.id}` : 'kind' in item ? resourceKey(item) : item.id}
	divided={(item, previous) => 'team' in item && !!previous && !('team' in previous)}
	optionLabel={(item) =>
		'team' in item ? teamText.mention.option(item.name, item.count) : undefined}
	{onselect}
>
	{#snippet row(item)}
		{#if 'team' in item}
			{#if item.emoji}<span class="emoji" aria-hidden="true">{item.emoji}</span>{/if}{item.name}
			<span class="kind">{teamText.mention.count(item.count)}</span>
		{:else if 'kind' in item}
			{item.title} <span class="kind">{text.resourceMention.kind[item.kind]}</span>
		{:else}
			{item.name}
		{/if}
	{/snippet}
</SuggestionList>

<style>
	.kind {
		color: var(--hue-z2-muted);
	}

	.emoji {
		margin-inline-end: 0.375rem;
	}
</style>
