import { getEnv } from '#lib/server/platform.js';
import { fail, type RequestEvent } from '@sveltejs/kit';
import { requireMember } from '#lib/server/auth/guard.js';
import {
	approveJoinRequest,
	approveJoinRequests,
	denyJoinRequest,
	listJoinRequests
} from '#lib/server/join-requests.js';
import { listMembers } from '#lib/server/members.js';
import { getOrg, updateOrg } from '#lib/server/org.js';
import { personCard } from '#lib/server/people/summary.js';
import { getObjectUrl } from '#lib/server/storage.js';
import {
	addTeamMember,
	createTeam,
	deleteTeam,
	listTeams,
	removeTeamMember,
	updateTeam,
	type Actor,
	type TeamOutcome
} from '#lib/server/teams.js';
import { invites } from '#lib/strings/invites.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const { user, member } = requireMember(event, 'viewer');
	const env = getEnv();
	const query = event.url.searchParams.get('q')?.trim() ?? '';
	const isAdmin = member.role === 'admin';
	const members = await listMembers(env, { query, includeDeactivated: isAdmin });
	const teams = await listTeams(env);
	// ?team=<handle> narrows the list to that team; a handle no team has shows everyone.
	const team = teams.find((t) => t.handle === event.url.searchParams.get('team')) ?? null;
	const inTeam = new Set(team?.people.map((p) => p.userId));
	// Only admins answer join requests, so only they see the Requests view.
	const requests = isAdmin ? await listJoinRequests(env) : [];
	const requested = event.url.searchParams.get('view');
	return {
		query,
		isAdmin,
		viewerUserId: user.id,
		view:
			requested === 'teams'
				? ('teams' as const)
				: isAdmin && requested === 'requests'
					? ('requests' as const)
					: ('members' as const),
		teams,
		teamHandle: team?.handle ?? '',
		guestsInTeams: (await getOrg(env)).guestsInTeams,
		// Only admins pick people for a team.
		roster: isAdmin
			? (await listMembers(env, { query: '', includeDeactivated: false })).map((m) => ({
					userId: m.userId,
					name: m.name,
					role: m.role,
					avatarUrl: m.avatarKey ? getObjectUrl(m.avatarKey) : null
				}))
			: [],
		members: members
			.filter((m) => !team || inTeam.has(m.userId))
			.map((m) => ({
				...personCard(m),
				id: m.id,
				userId: m.userId,
				role: m.role,
				deactivatedAt: m.deactivatedAt
			})),
		requests: requests.map(({ avatarKey, ...request }) => ({
			...request,
			avatarUrl: avatarKey ? getObjectUrl(avatarKey) : null
		}))
	};
};

const { requests: s } = invites;

function actor(event: RequestEvent): Actor {
	const { user, member } = requireMember(event, 'viewer');
	return { userId: user.id, role: member.role };
}

/** What a team action answers: done, or the one thing wrong with the form. */
function answer(outcome: TeamOutcome) {
	return outcome.ok ? { done: true } : fail(400, { problem: outcome });
}

async function membership(event: RequestEvent) {
	const form = await event.request.formData();
	return [String(form.get('teamId') ?? ''), String(form.get('userId') ?? '')] as const;
}

export const actions: Actions = {
	approve: async (event) => {
		requireMember(event, 'admin');
		const userId = String((await event.request.formData()).get('userId') ?? '');
		const name = await approveJoinRequest(getEnv(), userId, event.url.origin);
		if (!name) return fail(410, { message: s.gone });
		return { done: s.approved(name) };
	},
	approveAll: async (event) => {
		requireMember(event, 'admin');
		const count = await approveJoinRequests(getEnv(), event.url.origin);
		return { done: s.approvedAll(count) };
	},
	deny: async (event) => {
		requireMember(event, 'admin');
		const userId = String((await event.request.formData()).get('userId') ?? '');
		const name = await denyJoinRequest(getEnv(), userId);
		if (!name) return fail(410, { message: s.gone });
		return { done: s.denied(name) };
	},
	saveTeam: async (event) => {
		const form = await event.request.formData();
		const id = String(form.get('id') ?? '');
		const input = {
			name: String(form.get('name') ?? ''),
			handle: String(form.get('handle') ?? ''),
			emoji: String(form.get('emoji') ?? '') || null,
			description: String(form.get('description') ?? ''),
			open: form.get('open') === '1',
			userIds: form.getAll('userId').map(String)
		};
		const who = actor(event);
		return answer(
			id ? await updateTeam(getEnv(), who, id, input) : await createTeam(getEnv(), who, input)
		);
	},
	deleteTeam: async (event) => {
		const id = String((await event.request.formData()).get('id') ?? '');
		return answer(await deleteTeam(getEnv(), actor(event), id));
	},
	addMember: async (event) => {
		const [teamId, userId] = await membership(event);
		return answer(await addTeamMember(getEnv(), actor(event), teamId, userId));
	},
	removeMember: async (event) => {
		const [teamId, userId] = await membership(event);
		return answer(await removeTeamMember(getEnv(), actor(event), teamId, userId));
	},
	guestsInTeams: async (event) => {
		requireMember(event, 'admin');
		const on = (await event.request.formData()).get('on') === '1';
		await updateOrg(getEnv(), { guestsInTeams: on });
		return { done: true };
	}
};
