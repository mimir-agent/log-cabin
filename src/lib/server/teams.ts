import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { teamProblem, type TeamProblem } from '../teams';
import { teams as s } from '../strings/teams';
import { db, schema } from './db';
import type { Role } from './db/schema';
import { newId } from './id';
import { getOrg } from './org';
import { getObjectUrl } from './storage';

export type TeamPerson = {
	userId: string;
	name: string;
	avatarUrl: string | null;
	role: Role;
};

export type Team = {
	id: string;
	handle: string;
	name: string;
	emoji: string | null;
	description: string | null;
	open: boolean;
	people: TeamPerson[];
};

export type TeamInput = {
	name: string;
	handle: string;
	emoji: string | null;
	description: string;
	open: boolean;
	userIds: string[];
};

/** Who is asking: the signed-in user and their role. */
export type Actor = { userId: string; role: Role };

export type TeamOutcome = { ok: true; id: string } | ({ ok: false } & TeamProblem);

const refused = (message: string): TeamOutcome => ({ ok: false, field: 'people', message });

/**
 * Every live team with its active members, A to Z by name and then by person. The rail, the
 * People page and the Teams view all read this one query. Deactivated people keep their rows
 * but are left out here.
 */
export async function listTeams(env: Env): Promise<Team[]> {
	const { teams, teamMembers, members, users } = schema;
	const rows = await db(env)
		.select({
			id: teams.id,
			handle: teams.handle,
			name: teams.name,
			emoji: teams.emoji,
			description: teams.description,
			open: teams.open,
			userId: users.id,
			personName: users.name,
			avatarKey: users.avatarKey,
			role: members.role
		})
		.from(teams)
		.leftJoin(teamMembers, eq(teamMembers.teamId, teams.id))
		.leftJoin(members, and(eq(members.userId, teamMembers.userId), isNull(members.deactivatedAt)))
		.leftJoin(users, eq(users.id, members.userId))
		.where(isNull(teams.deletedAt))
		.orderBy(asc(sql`lower(${teams.name})`), asc(sql`lower(${users.name})`))
		.all();
	const byId = new Map<string, Team>();
	for (const row of rows) {
		let team = byId.get(row.id);
		if (!team) {
			const { id, handle, name, emoji, description, open } = row;
			team = { id, handle, name, emoji, description, open, people: [] };
			byId.set(id, team);
		}
		if (row.userId !== null) {
			team.people.push({
				userId: row.userId,
				name: row.personName!,
				avatarUrl: row.avatarKey ? getObjectUrl(row.avatarKey) : null,
				role: row.role!
			});
		}
	}
	return [...byId.values()];
}

/** Active members' roles by user id, for the guest rule. */
async function activeRoles(env: Env): Promise<Map<string, { role: Role; name: string }>> {
	const rows = await db(env)
		.select({ userId: schema.members.userId, role: schema.members.role, name: schema.users.name })
		.from(schema.members)
		.innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
		.where(isNull(schema.members.deactivatedAt))
		.all();
	return new Map(rows.map((r) => [r.userId, r]));
}

/** What stops `userIds` joining a team: not an active member, or a guest while guests aren't allowed. */
async function whyNotJoin(env: Env, userIds: string[]): Promise<string | null> {
	if (userIds.length === 0) return null;
	const [roles, org] = await Promise.all([activeRoles(env), getOrg(env)]);
	for (const userId of userIds) {
		const person = roles.get(userId);
		if (!person) return s.errors.notMember;
		if (person.role === 'guest' && !org.guestsInTeams) return s.errors.guestNotAllowed(person.name);
	}
	return null;
}

const isAdmin = (actor: Actor) => actor.role === 'admin';

export async function createTeam(
	env: Env,
	actor: Actor,
	input: TeamInput,
	now = Date.now()
): Promise<TeamOutcome> {
	if (!isAdmin(actor)) return refused(s.errors.adminOnly);
	const clean = tidy(input);
	const problem = teamProblem(clean, await listTeams(env));
	if (problem) return { ok: false, ...problem };
	const notJoin = await whyNotJoin(env, input.userIds);
	if (notJoin) return refused(notJoin);
	const d = db(env);
	const id = newId(now);
	await d.batch([
		d.insert(schema.teams).values({
			id,
			handle: clean.handle,
			name: clean.name,
			emoji: input.emoji,
			description: clean.description || null,
			open: input.open,
			createdBy: actor.userId,
			createdAt: now
		}),
		...input.userIds.map((userId) =>
			d
				.insert(schema.teamMembers)
				.values({ teamId: id, userId, addedBy: actor.userId, addedAt: now })
		)
	]);
	return { ok: true, id };
}

/**
 * Saves a team's details and its member list as given: people missing from `userIds` are
 * removed, new ones added. Anyone already in the team stays, even a guest while guests aren't
 * allowed.
 */
export async function updateTeam(
	env: Env,
	actor: Actor,
	id: string,
	input: TeamInput,
	now = Date.now()
): Promise<TeamOutcome> {
	if (!isAdmin(actor)) return refused(s.errors.adminOnly);
	const all = await listTeams(env);
	const current = all.find((t) => t.id === id);
	if (!current) return refused(s.errors.gone);
	const clean = tidy(input);
	const problem = teamProblem(
		clean,
		all.filter((t) => t.id !== id)
	);
	if (problem) return { ok: false, ...problem };
	const had = new Set(current.people.map((p) => p.userId));
	const wanted = new Set(input.userIds);
	const added = [...wanted].filter((userId) => !had.has(userId));
	const notJoin = await whyNotJoin(env, added);
	if (notJoin) return refused(notJoin);
	const d = db(env);
	const { teams, teamMembers } = schema;
	await d.batch([
		d
			.update(teams)
			.set({
				handle: clean.handle,
				name: clean.name,
				emoji: input.emoji,
				description: clean.description || null,
				open: input.open
			})
			.where(eq(teams.id, id)),
		...[...had]
			.filter((userId) => !wanted.has(userId))
			.map((userId) =>
				d.delete(teamMembers).where(and(eq(teamMembers.teamId, id), eq(teamMembers.userId, userId)))
			),
		...added.map((userId) =>
			d.insert(teamMembers).values({ teamId: id, userId, addedBy: actor.userId, addedAt: now })
		)
	]);
	return { ok: true, id };
}

/** Soft delete: the row stays so old mentions can still show the name. */
export async function deleteTeam(
	env: Env,
	actor: Actor,
	id: string,
	now = Date.now()
): Promise<TeamOutcome> {
	if (!isAdmin(actor)) return refused(s.errors.adminOnly);
	const { teams } = schema;
	const gone = await db(env)
		.update(teams)
		.set({ deletedAt: now })
		.where(and(eq(teams.id, id), isNull(teams.deletedAt)))
		.returning({ id: teams.id });
	return gone.length ? { ok: true, id } : refused(s.errors.gone);
}

/** An admin changes anyone; anyone else changes only themselves, and only in an open team. */
async function mayChangeMembership(env: Env, actor: Actor, teamId: string, userId: string) {
	const team = await db(env)
		.select({ open: schema.teams.open })
		.from(schema.teams)
		.where(and(eq(schema.teams.id, teamId), isNull(schema.teams.deletedAt)))
		.get();
	if (!team) return s.errors.gone;
	if (isAdmin(actor)) return null;
	return team.open && userId === actor.userId ? null : s.errors.notOpen;
}

export async function addTeamMember(
	env: Env,
	actor: Actor,
	teamId: string,
	userId: string,
	now = Date.now()
): Promise<TeamOutcome> {
	const denied =
		(await mayChangeMembership(env, actor, teamId, userId)) ?? (await whyNotJoin(env, [userId]));
	if (denied) return refused(denied);
	await db(env)
		.insert(schema.teamMembers)
		.values({ teamId, userId, addedBy: actor.userId, addedAt: now })
		.onConflictDoNothing();
	return { ok: true, id: teamId };
}

export async function removeTeamMember(
	env: Env,
	actor: Actor,
	teamId: string,
	userId: string
): Promise<TeamOutcome> {
	const denied = await mayChangeMembership(env, actor, teamId, userId);
	if (denied) return refused(denied);
	const { teamMembers } = schema;
	await db(env)
		.delete(teamMembers)
		.where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId)));
	return { ok: true, id: teamId };
}

function tidy(input: TeamInput) {
	return {
		name: input.name.trim(),
		handle: input.handle,
		description: input.description.trim()
	};
}

/**
 * The people a mention of `teamIds` reaches now, each with the team that reached them: current
 * members of live teams, active in the org, other than the author. A person in several of the
 * teams is told through the first, A to Z.
 */
export async function teamMentionTargets(
	env: Env,
	teamIds: string[],
	authorId: string
): Promise<Map<string, string>> {
	if (teamIds.length === 0) return new Map();
	const { teams, teamMembers, members } = schema;
	const rows = await db(env)
		.select({ userId: teamMembers.userId, teamId: teams.id })
		.from(teamMembers)
		.innerJoin(teams, eq(teams.id, teamMembers.teamId))
		.innerJoin(members, eq(members.userId, teamMembers.userId))
		.where(and(inArray(teams.id, teamIds), isNull(teams.deletedAt), isNull(members.deactivatedAt)))
		.orderBy(asc(sql`lower(${teams.name})`))
		.all();
	const via = new Map<string, string>();
	for (const { userId, teamId } of rows) {
		if (userId !== authorId && !via.has(userId)) via.set(userId, teamId);
	}
	return via;
}

/**
 * Who a document's mentions name: the people written in it, and the other members of the teams
 * written in it (`viaTeam`, by team id). Someone named both ways is only named, so they get one
 * item, as a direct mention.
 */
export async function mentionRecipients(
	env: Env,
	mentioned: string[],
	teamIds: string[],
	authorId: string
) {
	const direct = mentioned.filter((id) => id !== authorId);
	const viaTeam = await teamMentionTargets(env, teamIds, authorId);
	for (const id of direct) viaTeam.delete(id);
	return { ids: [...direct, ...viaTeam.keys()], viaTeam };
}

/** A team's name and emoji, deleted or not; undefined for an id that never existed. */
export async function teamLabel(env: Env, id: string) {
	return db(env)
		.select({ name: schema.teams.name, emoji: schema.teams.emoji })
		.from(schema.teams)
		.where(eq(schema.teams.id, id))
		.get();
}
