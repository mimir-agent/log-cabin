import { error, json } from '@sveltejs/kit';
import { requireMember } from '#lib/server/auth/guard.js';
import { getEnv } from '#lib/server/platform.js';
import { listTeams } from '#lib/server/teams.js';
import { teams as s } from '#lib/strings/teams.js';
import type { RequestHandler } from './$types';

/** Who is in a team, the viewer first and the rest A to Z, for the card on its mention. */
export const GET: RequestHandler = async (event) => {
	const who = requireMember(event, 'viewer');
	const team = (await listTeams(getEnv())).find((t) => t.id === event.params.id);
	if (!team) error(404, s.errors.gone);
	const people = team.people.map(({ userId, name, avatarUrl }) => ({ userId, name, avatarUrl }));
	people.sort((a, b) => Number(b.userId === who.user.id) - Number(a.userId === who.user.id));
	return json({ people });
};
