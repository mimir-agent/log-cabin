import { teams as s } from './strings/teams';

export const handleMin = 2;
export const handleMax = 32;
export const nameMax = 40;
export const descriptionMax = 140;

/** Words a handle can't be: `@everyone` and the rest are kept for the app's own use. */
export const reservedHandles = [
	'everyone',
	'here',
	'channel',
	'all',
	'team',
	'teams',
	'admin',
	'admins'
];

export type TeamField = 'name' | 'handle' | 'description' | 'people';
export type TeamProblem = { field: TeamField; message: string };

/** The handle a name suggests: lowercase, each run of other characters a single dash. */
export function handleFromName(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '')
		.slice(0, handleMax)
		.replace(/-$/, '');
}

/**
 * The first thing wrong with a team's name, handle and description, or null. `others` are the
 * other live teams, which hold the names and handles it can't take. A handle is checked as typed:
 * `Committee ` is refused, not tidied.
 */
export function teamProblem(
	input: { name: string; handle: string; description: string },
	others: { name: string; handle: string }[]
): TeamProblem | null {
	const { name, handle, description } = input;
	if (!name) return { field: 'name', message: s.errors.nameRequired };
	if (name.length > nameMax) return { field: 'name', message: s.errors.nameTooLong(nameMax) };
	if (others.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
		return { field: 'name', message: s.errors.nameTaken };
	}
	if (handle.length < handleMin) {
		return { field: 'handle', message: s.errors.handleTooShort(handleMin) };
	}
	if (handle.length > handleMax) {
		return { field: 'handle', message: s.errors.handleTooLong(handleMax) };
	}
	if (!/^[a-z0-9-]+$/.test(handle) || reservedHandles.includes(handle)) {
		return { field: 'handle', message: s.errors.handleNotAllowed };
	}
	if (others.some((t) => t.handle === handle)) {
		return { field: 'handle', message: s.errors.handleTaken };
	}
	if (description.length > descriptionMax) {
		return { field: 'description', message: s.errors.descriptionTooLong(descriptionMax) };
	}
	return null;
}
