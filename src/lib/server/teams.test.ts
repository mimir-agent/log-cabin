import { describe, expect, it } from 'vitest';
import { createMember, listMembers } from './members';
import { updateOrg } from './org';
import { createOrgAndAdmin } from './setup';
import {
	addTeamMember,
	createTeam,
	deleteTeam,
	listTeams,
	removeTeamMember,
	updateTeam,
	type Actor,
	type TeamInput
} from './teams';
import { fakeD1 } from './testing/fake-d1';

async function org() {
	const { DB, sqlite } = fakeD1();
	const env = { DB } as unknown as Env;
	await createOrgAndAdmin(env, { orgName: 'Acme', adminName: 'Ada', email: 'ada@example.com' });
	const [admin] = await listMembers(env, { query: '', includeDeactivated: false });
	const person = async (name: string, role: 'member' | 'guest' = 'member') => {
		const { userId } = await createMember(env, {
			email: `${name.toLowerCase()}@example.com`,
			name,
			role
		});
		const actor: Actor = { userId, role };
		return { userId, actor };
	};
	const ada: Actor = { userId: admin.userId, role: 'admin' };
	return { env, sqlite, ada, person };
}

const committee = (over: Partial<TeamInput> = {}): TeamInput => ({
	name: 'Committee',
	handle: 'committee',
	emoji: null,
	description: '',
	open: false,
	userIds: [],
	...over
});

async function made(env: Env, actor: Actor, input: TeamInput) {
	const outcome = await createTeam(env, actor, input);
	if (!outcome.ok) throw new Error(`createTeam refused: ${outcome.message}`);
	return outcome.id;
}

describe('creating, renaming and deleting a team', () => {
	it('lists the team with its people, A to Z', async () => {
		const { env, ada, person } = await org();
		const ben = await person('Ben');
		const cleo = await person('Cleo');
		await made(env, ada, committee({ userIds: [cleo.userId, ben.userId] }));

		const [team] = await listTeams(env);
		expect(team).toMatchObject({ handle: 'committee', name: 'Committee', open: false });
		expect(team.people.map((p) => p.name)).toEqual(['Ben', 'Cleo']);
	});

	it('renames, changes the handle and swaps a member in one save', async () => {
		const { env, ada, person } = await org();
		const ben = await person('Ben');
		const cleo = await person('Cleo');
		const id = await made(env, ada, committee({ userIds: [ben.userId] }));

		const saved = await updateTeam(
			env,
			ada,
			id,
			committee({ name: 'Board', handle: 'board', userIds: [cleo.userId] })
		);

		expect(saved).toEqual({ ok: true, id });
		const [team] = await listTeams(env);
		expect(team).toMatchObject({ id, name: 'Board', handle: 'board' });
		expect(team.people.map((p) => p.name)).toEqual(['Cleo']);
	});

	it('deletes softly, and the handle and name can be used again', async () => {
		const { env, sqlite, ada } = await org();
		const id = await made(env, ada, committee());

		expect(await deleteTeam(env, ada, id)).toEqual({ ok: true, id });
		expect(await listTeams(env)).toEqual([]);
		expect(sqlite.prepare('SELECT deleted_at FROM teams').get()).toMatchObject({
			deleted_at: expect.any(Number)
		});
		expect(await createTeam(env, ada, committee())).toMatchObject({ ok: true });
	});
});

describe('what a team may be called', () => {
	it.each([
		['a reserved handle', { handle: 'everyone' }, 'handle'],
		['a one-character handle', { handle: 'c' }, 'handle'],
		['a handle with a space', { handle: 'committee ' }, 'handle'],
		['a handle in capitals', { handle: 'Committee' }, 'handle'],
		['a name over 40 characters', { name: 'x'.repeat(41) }, 'name'],
		['a description over 140 characters', { description: 'x'.repeat(141) }, 'description']
	])('refuses %s', async (_, over, field) => {
		const { env, ada } = await org();
		expect(await createTeam(env, ada, committee(over))).toMatchObject({ ok: false, field });
	});

	it('refuses a handle or a name another live team has, whatever the name’s case', async () => {
		const { env, ada } = await org();
		await made(env, ada, committee());

		expect(await createTeam(env, ada, committee({ name: 'Other' }))).toMatchObject({
			ok: false,
			field: 'handle'
		});
		expect(
			await createTeam(env, ada, committee({ name: 'COMMITTEE', handle: 'other' }))
		).toMatchObject({ ok: false, field: 'name' });
	});
});

describe('who may change a team', () => {
	it('lets only an admin create, edit or delete', async () => {
		const { env, ada, person } = await org();
		const ben = await person('Ben');
		const id = await made(env, ada, committee({ open: true }));

		expect(
			await createTeam(env, ben.actor, committee({ handle: 'mine', name: 'Mine' }))
		).toMatchObject({ ok: false });
		expect(await updateTeam(env, ben.actor, id, committee({ name: 'Hers' }))).toMatchObject({
			ok: false
		});
		expect(await deleteTeam(env, ben.actor, id)).toMatchObject({ ok: false });
		expect((await listTeams(env)).map((t) => t.name)).toEqual(['Committee']);
	});

	it('lets a member join and leave an open team, themselves only', async () => {
		const { env, ada, person } = await org();
		const ben = await person('Ben');
		const cleo = await person('Cleo');
		const id = await made(env, ada, committee({ open: true }));

		expect(await addTeamMember(env, ben.actor, id, ben.userId)).toMatchObject({ ok: true });
		expect(
			await addTeamMember(env, ben.actor, id, cleo.userId),
			'adding someone else is refused'
		).toMatchObject({ ok: false });
		expect((await listTeams(env))[0].people.map((p) => p.name)).toEqual(['Ben']);

		expect(
			await removeTeamMember(env, cleo.actor, id, ben.userId),
			'removing someone else is refused'
		).toMatchObject({ ok: false });
		expect(await removeTeamMember(env, ben.actor, id, ben.userId)).toMatchObject({ ok: true });
		expect((await listTeams(env))[0].people).toEqual([]);
	});

	it('keeps a member out of a closed team', async () => {
		const { env, ada, person } = await org();
		const ben = await person('Ben');
		const id = await made(env, ada, committee({ open: false }));

		expect(await addTeamMember(env, ben.actor, id, ben.userId)).toMatchObject({ ok: false });
		expect(await addTeamMember(env, ada, id, ben.userId)).toMatchObject({ ok: true });
		expect(await removeTeamMember(env, ben.actor, id, ben.userId)).toMatchObject({ ok: false });
	});
});

describe('guests and deactivated people', () => {
	it('adds a guest only while the org allows guests in teams', async () => {
		const { env, ada, person } = await org();
		const gus = await person('Gus', 'guest');
		const id = await made(env, ada, committee());

		expect(await addTeamMember(env, ada, id, gus.userId)).toMatchObject({ ok: false });
		expect(await updateTeam(env, ada, id, committee({ userIds: [gus.userId] }))).toMatchObject({
			ok: false
		});

		await updateOrg(env, { guestsInTeams: true });
		expect(await addTeamMember(env, ada, id, gus.userId)).toMatchObject({ ok: true });
		expect((await listTeams(env))[0].people).toMatchObject([{ name: 'Gus', role: 'guest' }]);
	});

	it('keeps a deactivated person’s row but leaves them off the list', async () => {
		const { env, sqlite, ada, person } = await org();
		const ben = await person('Ben');
		await made(env, ada, committee({ userIds: [ben.userId] }));

		sqlite.prepare('UPDATE members SET deactivated_at = 1 WHERE user_id = ?').run(ben.userId);

		expect((await listTeams(env))[0].people).toEqual([]);
		expect(sqlite.prepare('SELECT user_id FROM team_members').all()).toHaveLength(1);
	});
});
