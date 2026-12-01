<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { DropdownMenu } from 'bits-ui';
	import Icon from '#lib/components/ui/Icon.svelte';
	import IconButton from '#lib/components/ui/IconButton.svelte';
	import Menu from '#lib/components/ui/Menu.svelte';
	import { calls } from '#lib/strings/calls.js';
	import { schedule } from '#lib/strings/schedule.js';

	/** The place the call is for, as the schedule form names it: "project:ID" or "thread:ID". */
	let { place }: { place: string } = $props();
</script>

<!-- The call button of a channel or chat: start one now, or put one in the calendar. -->
<Menu align="end">
	{#snippet trigger({ props })}
		<IconButton {...props} icon="video-camera" label={calls.place.callMenu} />
	{/snippet}
	<form method="POST" action="?/startCall" use:enhance>
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<button {...props} type="submit"><Icon name="video-camera" />{calls.place.startNow}</button>
			{/snippet}
		</DropdownMenu.Item>
	</form>
	<DropdownMenu.Item>
		{#snippet child({ props })}
			<a {...props} href="{resolve('/calls/scheduled/new')}?place={place}">
				<Icon name="calendar" />{schedule.title}
			</a>
		{/snippet}
	</DropdownMenu.Item>
</Menu>
