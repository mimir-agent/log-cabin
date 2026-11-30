// Teams: named groups of people.

const people = (count: number) => (count === 1 ? '1 person' : `${count} people`);

export const teams = {
	mention: {
		option: (name: string, count: number) => `${name}, team, ${people(count)}`,
		count: people,
		gone: 'This team was deleted.'
	},
	card: {
		sub: (handle: string, count: number, open: boolean) =>
			`@${handle} · ${people(count)}${open ? ' · open' : ''}`,
		you: 'you',
		more: (count: number) => `and ${count} more`,
		openTeam: 'Open team',
		empty: 'No one is in this team yet.',
		error: 'Couldn’t load who’s in this team.',
		retry: 'Try again'
	},
	notice: {
		mentionIn: (actor: string, team: string, title: string) =>
			`${actor} mentioned your team ${team} in ${title}`,
		mentionInComment: (actor: string, team: string) =>
			`${actor} mentioned your team ${team} in a comment`,
		mentionInReply: (actor: string, team: string) =>
			`${actor} mentioned your team ${team} in a reply`
	},
	title: 'Teams',
	filter: {
		all: 'All teams',
		label: 'Filter by team',
		more: (count: number) => `+${count}`,
		empty: 'No one is in this team yet.'
	},
	new: 'New team',
	open: 'Open',
	join: 'Join',
	leave: 'Leave',
	subtitle: (handle: string, count: number, mine: boolean) =>
		`@${handle} · ${people(count)}${mine ? ' · you' : ''}`,
	emptyAdmin: 'No teams yet. Make one to group people.',
	emptyMember: 'No teams yet.',
	list: 'Teams',
	faces: (name: string) => `People in ${name}`,
	guests: {
		label: 'Guests in teams',
		off: 'Off: guests can’t be added to a team.',
		on: 'On: admins can add guests to a team.'
	},
	joinFailed: (name: string) => `Couldn’t join ${name}. Try again.`,
	leaveFailed: (name: string) => `Couldn’t leave ${name}. Try again.`,
	editor: {
		newTitle: 'New team',
		editTitle: 'Edit team',
		name: 'Name',
		emoji: 'Choose an emoji',
		handle: 'Handle',
		handleHint: 'People type this to mention the team. Letters, numbers and dashes.',
		description: 'Description',
		optional: 'optional',
		open: 'Anyone can join or leave',
		openOff: 'Off: only admins change who is in the team.',
		openOn: 'On: anyone can join or leave.',
		people: (count: number) => `People · ${count}`,
		add: 'Add people…',
		addLabel: 'Add people to the team',
		guest: 'guest',
		remove: (name: string) => `Remove ${name}`,
		cancel: 'Cancel',
		save: 'Save',
		create: 'Create team',
		delete: 'Delete team',
		discardTitle: 'Discard changes?',
		discardBody: 'What you changed in this team isn’t saved.',
		discard: 'Discard',
		keepEditing: 'Keep editing',
		deleteTitle: (name: string) => `Delete ${name}?`,
		deleteBody: 'Past mentions of the team stay as plain text. Its members stay in the org.',
		saveFailed: 'Couldn’t save the team. Try again.'
	},
	errors: {
		nameRequired: 'Give the team a name.',
		nameTooLong: (max: number) => `Use ${max} characters or fewer for the name.`,
		nameTaken: 'Another team already has this name.',
		handleTooShort: (min: number) => `Use at least ${min} characters for the handle.`,
		handleTooLong: (max: number) => `Use ${max} characters or fewer for the handle.`,
		handleNotAllowed: 'This handle isn’t allowed. Use lowercase letters, numbers and dashes.',
		handleTaken: 'Another team already has this handle.',
		descriptionTooLong: (max: number) => `Use ${max} characters or fewer for the description.`,
		guestNotAllowed: (name: string) =>
			`${name} is a guest. Turn on Guests in teams to add guests to a team.`,
		notMember: 'That person isn’t an active member of the org.',
		notOpen: 'Only an admin can change who is in this team.',
		adminOnly: 'Only an admin can do this.',
		gone: 'This team no longer exists.'
	}
};
