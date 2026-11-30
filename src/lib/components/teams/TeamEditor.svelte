<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Emoji from '#lib/components/posts/Emoji.svelte';
	import EmojiPicker from '#lib/components/posts/EmojiPicker.svelte';
	import SettingsField from '#lib/components/settings/SettingsField.svelte';
	import Avatar from '#lib/components/shell/Avatar.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import Dialog from '#lib/components/ui/Dialog.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';
	import Popover from '#lib/components/ui/Popover.svelte';
	import Switch from '#lib/components/ui/Switch.svelte';
	import { toast } from '#lib/components/ui/Toast.svelte';
	import type { Role } from '#lib/server/db/schema/index.js';
	import type { Team } from '#lib/server/teams.js';
	import { core } from '#lib/strings/core.js';
	import { teams as s } from '#lib/strings/teams.js';
	import {
		descriptionMax,
		handleFromName,
		teamProblem,
		type TeamField,
		type TeamProblem
	} from '#lib/teams.js';

	type Person = { userId: string; name: string; role: Role; avatarUrl: string | null };

	type Props = {
		open?: boolean;
		/** The team being edited; null makes a new one. */
		team: Team | null;
		/** Every live team, for the names and handles this one can't take. */
		teams: Team[];
		/** Everyone an admin may add. */
		roster: Person[];
		guestsInTeams: boolean;
		/** The page's form action URL for `name`, which keeps the page on this view. */
		action: (name: string) => string;
	};

	let { open = $bindable(false), team, teams, roster, guestsInTeams, action }: Props = $props();

	const editing = $derived(team !== null);
	const formId = $props.id();
	const phone = new MediaQuery('max-width: 39.99rem');
	const customEmoji = $derived(page.data.orgEmoji.custom);
	const limit = 6;

	// The draft starts from the team opened; a new editor is made for each one.
	const initial = fromTeam(team);
	let name = $state(initial.name);
	let handle = $state(initial.handle);
	let handleEdited = $state(editing);
	let emoji = $state(initial.emoji);
	let description = $state(initial.description);
	let isOpen = $state(initial.open);
	let userIds = $state(initial.userIds);
	let query = $state('');
	let emojiOpen = $state(false);
	const blurred = $state<Partial<Record<TeamField, true>>>({});
	let submitted = $state(false);
	let serverProblem = $state<TeamProblem | null>(null);
	let busy = $state(false);
	let discardOpen = $state(false);
	let deleteOpen = $state(false);

	function fromTeam(t: Team | null) {
		return {
			name: t?.name ?? '',
			handle: t?.handle ?? '',
			emoji: t?.emoji ?? null,
			description: t?.description ?? '',
			open: t?.open ?? false,
			userIds: t?.people.map((p) => p.userId) ?? []
		};
	}

	const draft = $derived({ name, handle, emoji, description, open: isOpen, userIds });
	const dirty = $derived(JSON.stringify(draft) !== JSON.stringify(initial));
	const problem = $derived(
		teamProblem(
			{ name: name.trim(), handle, description },
			teams.filter((t) => t.id !== team?.id)
		)
	);
	const people = $derived(
		userIds.flatMap((id) => roster.find((p) => p.userId === id) ?? []).sort(byName)
	);
	const matches = $derived(
		query.trim()
			? roster
					.filter(
						(p) =>
							!userIds.includes(p.userId) &&
							(p.role !== 'guest' || guestsInTeams) &&
							p.name.toLowerCase().includes(query.trim().toLowerCase())
					)
					.slice(0, limit)
			: []
	);

	function byName(a: Person, b: Person) {
		return a.name.localeCompare(b.name);
	}

	/** An error shows once its field is left or a save was tried; a taken handle shows as it is typed. */
	function errorFor(field: TeamField) {
		const found = serverProblem?.field === field ? serverProblem : problem;
		if (found?.field !== field) return undefined;
		const typedTaken = field === 'handle' && handle && found.message === s.errors.handleTaken;
		return blurred[field] || submitted || typedTaken ? found.message : undefined;
	}

	function typeName() {
		serverProblem = null;
		if (!handleEdited) handle = handleFromName(name);
	}

	function typeHandle() {
		serverProblem = null;
		handleEdited = true;
	}

	function close(next: boolean) {
		if (next || !dirty) {
			open = next;
			return;
		}
		// Esc, the backdrop or Cancel with edits asks first.
		open = true;
		discardOpen = true;
	}

	function add(userId: string) {
		userIds = [...userIds, userId];
		query = '';
	}
</script>

{#snippet fields()}
	<SettingsField label={s.editor.name} error={errorFor('name')}>
		{#snippet children({ id, hintId })}
			<div class="nameline">
				<Popover
					bind:open={emojiOpen}
					padding="none"
					width="20.125rem"
					label={s.editor.emoji}
					sheet
				>
					{#snippet trigger({ props })}
						<button {...props} type="button" class="emoji" aria-label={s.editor.emoji}>
							{#if emoji}<Emoji value={emoji} {customEmoji} />{:else}<Icon
									name="face-smile-plus"
									size={20}
								/>{/if}
						</button>
					{/snippet}
					<EmojiPicker
						orgEmoji={page.data.orgEmoji}
						onPick={(picked) => {
							emoji = picked;
							emojiOpen = false;
						}}
					/>
				</Popover>
				<!-- svelte-ignore a11y_autofocus -->
				<input
					{id}
					bind:value={name}
					oninput={typeName}
					onblur={() => (blurred.name = true)}
					aria-invalid={errorFor('name') ? 'true' : undefined}
					aria-describedby={hintId}
					autocomplete="off"
					autofocus
				/>
			</div>
		{/snippet}
	</SettingsField>
	<SettingsField label={s.editor.handle} hint={s.editor.handleHint} error={errorFor('handle')}>
		{#snippet children({ id, hintId })}
			<span class="affix">
				<span aria-hidden="true">@</span>
				<input
					{id}
					bind:value={handle}
					oninput={typeHandle}
					onblur={() => (blurred.handle = true)}
					aria-invalid={errorFor('handle') ? 'true' : undefined}
					aria-describedby={hintId}
					autocapitalize="none"
					autocomplete="off"
					spellcheck="false"
				/>
			</span>
		{/snippet}
	</SettingsField>
	<SettingsField
		label="{s.editor.description} ({s.editor.optional})"
		error={errorFor('description')}
	>
		{#snippet children({ id, hintId })}
			<textarea
				{id}
				bind:value={description}
				onblur={() => (blurred.description = true)}
				aria-invalid={errorFor('description') ? 'true' : undefined}
				aria-describedby={hintId}
				rows="2"
			></textarea>
			{#if description.length >= descriptionMax - 20}
				<span class="counter">{description.length}/{descriptionMax}</span>
			{/if}
		{/snippet}
	</SettingsField>
	<Switch
		label={s.editor.open}
		description={isOpen ? s.editor.openOn : s.editor.openOff}
		bind:checked={isOpen}
	/>
	<div class="people">
		<SettingsField label={s.editor.people(people.length)} error={errorFor('people')}>
			{#snippet children({ id, hintId })}
				<input
					{id}
					type="search"
					bind:value={query}
					placeholder={s.editor.add}
					aria-label={s.editor.addLabel}
					aria-describedby={hintId}
					autocomplete="off"
				/>
			{/snippet}
		</SettingsField>
		{#if matches.length}
			<ul role="list" class="matches">
				{#each matches as person (person.userId)}
					<li>
						<button type="button" class="match" onclick={() => add(person.userId)}>
							<Avatar name={person.name} src={person.avatarUrl} size="sm" />
							<span class="who">{person.name}</span>
							{#if person.role === 'guest'}<span class="role">{s.editor.guest}</span>{/if}
						</button>
					</li>
				{/each}
			</ul>
		{/if}
		<ul role="list" class="members">
			{#each people as person (person.userId)}
				<li class="member">
					<Avatar name={person.name} src={person.avatarUrl} size="sm" />
					<span class="who">{person.name}</span>
					<span class="role"
						>{person.role === 'guest' ? s.editor.guest : core.roles[person.role]}</span
					>
					<button
						type="button"
						class="remove"
						aria-label={s.editor.remove(person.name)}
						onclick={() => (userIds = userIds.filter((id) => id !== person.userId))}
					>
						<Icon name="close" size={16} />
					</button>
				</li>
			{/each}
		</ul>
	</div>
{/snippet}

<form
	id={formId}
	method="POST"
	action={action('saveTeam')}
	hidden
	use:enhance={({ cancel }) => {
		submitted = true;
		serverProblem = null;
		if (problem) return cancel();
		busy = true;
		return async ({ result, update }) => {
			busy = false;
			if (result.type === 'failure') serverProblem = result.data?.problem as TeamProblem;
			else if (result.type !== 'success') toast(s.editor.saveFailed);
			else {
				await update({ reset: false });
				open = false;
			}
		};
	}}
>
	{#if team}<input type="hidden" name="id" value={team.id} />{/if}
	<input type="hidden" name="name" value={name.trim()} />
	<input type="hidden" name="handle" value={handle} />
	<input type="hidden" name="emoji" value={emoji ?? ''} />
	<input type="hidden" name="description" value={description.trim()} />
	<input type="hidden" name="open" value={isOpen ? '1' : '0'} />
	{#each userIds as userId (userId)}<input type="hidden" name="userId" value={userId} />{/each}
</form>

{#if team}
	<form
		id="{formId}-delete"
		method="POST"
		action={action('deleteTeam')}
		hidden
		use:enhance={() =>
			async ({ result, update }) => {
				if (result.type !== 'success') return toast(s.editor.saveFailed);
				await update({ reset: false });
				deleteOpen = false;
				open = false;
			}}
	>
		<input type="hidden" name="id" value={team.id} />
	</form>
{/if}

<Dialog
	{open}
	onOpenChange={close}
	title={editing ? s.editor.editTitle : s.editor.newTitle}
	fill
	sheet
	bare={phone.current}
	actions={phone.current ? undefined : footer}
>
	{#if phone.current}
		<div class="bar">
			<button type="button" onclick={() => close(false)}>{s.editor.cancel}</button>
			<h2>{editing ? s.editor.editTitle : s.editor.newTitle}</h2>
			<button type="submit" form={formId} data-primary disabled={busy}>
				{editing ? s.editor.save : s.editor.create}
			</button>
		</div>
		<div class="sheet">
			{@render fields()}
			{#if editing}
				<button type="button" class="delete" onclick={() => (deleteOpen = true)}>
					{s.editor.delete}
				</button>
			{/if}
		</div>
	{:else}
		<div class="fields">{@render fields()}</div>
	{/if}
</Dialog>

{#snippet footer()}
	{#if editing}
		<Button variant="ghost" class="delete-button" onclick={() => (deleteOpen = true)}>
			{s.editor.delete}
		</Button>
	{/if}
	<span class="spacer"></span>
	<Button onclick={() => close(false)}>{s.editor.cancel}</Button>
	<Button type="submit" form={formId} variant="primary" disabled={busy}>
		{editing ? s.editor.save : s.editor.create}
	</Button>
{/snippet}

<Dialog
	bind:open={discardOpen}
	size="sm"
	title={s.editor.discardTitle}
	description={s.editor.discardBody}
>
	{#snippet actions()}
		<Button onclick={() => (discardOpen = false)}>{s.editor.keepEditing}</Button>
		<Button
			variant="primary"
			onclick={() => {
				discardOpen = false;
				open = false;
			}}
		>
			{s.editor.discard}
		</Button>
	{/snippet}
</Dialog>

<Dialog
	bind:open={deleteOpen}
	size="sm"
	title={s.editor.deleteTitle(team?.name ?? '')}
	description={s.editor.deleteBody}
>
	{#snippet actions()}
		<Button onclick={() => (deleteOpen = false)}>{s.editor.cancel}</Button>
		<Button type="submit" form="{formId}-delete" variant="danger">{s.editor.delete}</Button>
	{/snippet}
</Dialog>

<style>
	.fields,
	.sheet {
		display: grid;
		gap: var(--gap-lg);
		min-inline-size: 0;
	}

	.nameline {
		display: flex;
		gap: var(--gap-sm);
	}

	.nameline input {
		flex: 1;
		min-inline-size: 0;
	}

	.emoji {
		display: grid;
		flex: none;
		place-items: center;
		inline-size: 2.25rem;
		block-size: 2.25rem;
		border: var(--border-w-hairline) solid var(--hue-z2-border);
		border-radius: var(--radius-control);
		background: none;
		color: var(--hue-z2-muted);
		font-size: 1.25rem;
		cursor: pointer;
	}

	.affix {
		position: relative;
		display: block;
	}

	.affix > span {
		position: absolute;
		inset-block: 0;
		inset-inline-start: var(--gap-md);
		display: grid;
		align-items: center;
		color: var(--hue-z2-muted);
		pointer-events: none;
	}

	.affix > input {
		inline-size: 100%;
		padding-inline-start: 1.625rem;
	}

	input[aria-invalid='true'],
	textarea[aria-invalid='true'] {
		border-color: var(--hue-danger);
	}

	textarea {
		inline-size: 100%;
		resize: none;
	}

	.counter {
		margin-block-start: var(--gap-xs);
		color: var(--hue-z2-muted);
		font-size: var(--type-caption);
		text-align: end;
	}

	.people {
		display: grid;
		gap: var(--gap-sm);
	}

	.people input {
		inline-size: 100%;
	}

	.members,
	.matches {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.members {
		max-block-size: 14rem;
		overflow-y: auto;
	}

	.member,
	.match {
		display: flex;
		gap: var(--gap-sm);
		align-items: center;
		min-block-size: 2.5rem;
	}

	.match {
		inline-size: 100%;
		padding: 0 var(--gap-sm);
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}

	.match:hover {
		background-color: var(--hue-hover);
	}

	.who {
		flex: 1;
		min-inline-size: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.role {
		color: var(--hue-z2-muted);
		font-size: var(--type-caption);
	}

	.remove {
		display: grid;
		flex: none;
		place-items: center;
		inline-size: 2rem;
		block-size: 2rem;
		border: 0;
		border-radius: var(--radius-control);
		background: none;
		color: var(--hue-text-quaternary);
		cursor: pointer;
	}

	.remove:hover {
		background-color: var(--hue-hover);
		color: var(--hue-text-secondary);
	}

	.spacer {
		flex: 1;
	}

	:global(.delete-button) {
		color: var(--hue-danger);
	}

	.bar {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
		block-size: 3.5rem;
		padding-inline: var(--gap-sm);
		border-block-end: var(--border-w-hairline) solid var(--hue-z2-border);
	}

	.bar h2 {
		margin: 0;
		font-size: 1rem;
		font-weight: var(--fw-semibold);
	}

	.bar button {
		min-inline-size: 2.75rem;
		block-size: 2.75rem;
		padding-inline: var(--gap-md);
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-size: 1rem;
		cursor: pointer;
	}

	.bar button[data-primary] {
		font-weight: var(--fw-semibold);
	}

	.sheet {
		align-content: start;
		padding: var(--gap-lg);
		overflow-y: auto;
	}

	.delete {
		justify-self: start;
		min-block-size: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
		color: var(--hue-danger);
		font: inherit;
		font-size: 1rem;
		cursor: pointer;
	}

	@media (pointer: coarse) {
		input,
		textarea {
			font-size: 1rem;
		}

		input,
		.emoji {
			block-size: 2.75rem;
		}

		.emoji {
			inline-size: 2.75rem;
		}

		.remove {
			inline-size: 2.75rem;
			block-size: 2.75rem;
		}

		.member,
		.match {
			min-block-size: 2.75rem;
		}
	}
</style>
