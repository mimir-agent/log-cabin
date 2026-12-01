import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// A person's name or face is a link to their profile (PersonLink). This reads every component
// and fails on a person's name written out as text, so a new one can't skip the link.
//
// `unlinked` lists the files that still write a name as text because their markup is a link
// already (a row that opens a post, a chat) or builds the name into a sentence. Remove a file
// from it once it uses PersonLink; adding one needs a reason.

const root = join(import.meta.dirname, '../../..');

const personName =
	/(?<![=\w])\{\s*[\w.]*(?:authorName|actorName|person\.name|member\.name|request\.name|share\.name|invitation\.name)\s*\}/;

const unlinked = new Set([
	'lib/components/calls/InviteDialog.svelte', // a checkbox label
	'lib/components/chat/Message.svelte', // text for a screen reader
	'lib/components/notes/NoteSharing.svelte', // a checkbox label
	'lib/components/people/ProfileHeader.svelte', // the profile itself
	'routes/calls/[id]/+page.svelte', // a guest, who has no profile
	'routes/people/[username]/+page.svelte', // the profile itself
	'routes/projects/[id]/people/+page.svelte', // a select's option
	'lib/components/chat/PeoplePicker.svelte', // a checkbox label
	'lib/components/chat/ThreadPreview.svelte', // inside a hover card
	'lib/components/notes/NoteLinkCard.svelte', // inside a popover
	'lib/components/posts/AskFeedbackDialog.svelte', // a checkbox label
	'lib/components/teams/TeamChip.svelte', // inside a hover card and a sheet
	'lib/components/teams/TeamEditor.svelte', // an editor: a link would leave unsaved edits
	'lib/components/shell/PeopleRail.svelte', // a row that is already a link to the profile
	'routes/members/+page.svelte', // a row that is already a link to the profile
	'routes/p/[token]/+page.svelte', // signed out: no profile to open
	'routes/p/notes/[token]/+page.svelte' // signed out: no profile to open
]);

function svelteFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return svelteFiles(path);
		return entry.name.endsWith('.svelte') && !entry.name.endsWith('.stories.svelte') ? [path] : [];
	});
}

describe('the 1:1 DM header', () => {
	const page = readFileSync(join(root, 'routes/chat/[id]/+page.svelte'), 'utf8');

	it('links the face and the title to the other person', () => {
		expect(page).toContain("thread.kind === 'dm' ? otherPeople[0] : undefined");
		expect(page.match(/<PersonLink\s+userId=\{dmPartner\.id\}/g)).toHaveLength(2);
	});
});

describe('person names', () => {
	const found = svelteFiles(root)
		.filter((path) => personName.test(readFileSync(path, 'utf8')))
		.map((path) => relative(root, path))
		.sort();

	it('are written as text only in the files listed as unlinked', () => {
		expect(found.filter((file) => !unlinked.has(file))).toEqual([]);
	});

	it('leave no file listed as unlinked that has since been fixed', () => {
		expect([...unlinked].filter((file) => !found.includes(file))).toEqual([]);
	});
});
