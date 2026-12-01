import { error, fail, isHttpError, redirect } from '@sveltejs/kit';
import { asc, eq, isNull } from 'drizzle-orm';
import { getEnv } from '#lib/server/platform.js';
import { getObjectUrl } from '#lib/server/storage.js';
import { db, schema } from '#lib/server/db/index.js';
import { requireMember } from '#lib/server/auth/guard.js';
import { createScheduledCall } from '#lib/server/calls/scheduled.js';
import { ensureNextAgenda } from '#lib/server/calls/agenda.js';
import { listProjects } from '#lib/server/posts/projects.js';
import { listThreads } from '#lib/server/chat/threads.js';
import { ruleFromForm, type RepeatForm } from '#lib/recurrence.js';
import { schedule as s } from '#lib/strings/schedule.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const who = requireMember(event);
	const env = getEnv();
	const [projects, threads, people] = await Promise.all([
		listProjects(env, who, false),
		listThreads(env, who),
		db(env)
			.select({ id: schema.users.id, name: schema.users.name, avatarKey: schema.users.avatarKey })
			.from(schema.users)
			.innerJoin(schema.members, eq(schema.members.userId, schema.users.id))
			.where(isNull(schema.members.deactivatedAt))
			.orderBy(asc(schema.users.name))
	]);
	return {
		projects: projects.map((p) => ({ id: p.id, name: p.name })),
		people: people
			.filter((p) => p.id !== who.user.id)
			.map((p) => ({
				id: p.id,
				name: p.name,
				src: p.avatarKey ? getObjectUrl(p.avatarKey) : null
			})),
		threads: threads.map((t) => ({ id: t.id, name: t.name })),
		place: event.url.searchParams.get('place')
	};
};

const field = (form: FormData, name: string) => {
	const value = form.get(name);
	if (typeof value !== 'string') error(400, s.errors.badForm(name));
	return value;
};

export const actions: Actions = {
	default: async (event) => {
		const who = requireMember(event);
		const form = await event.request.formData();
		const start = `${field(form, 'date')}T${field(form, 'time')}`;
		const tzid = field(form, 'tzid');
		const repeat = {
			repeat: field(form, 'repeat'),
			interval: Number(form.get('interval') ?? 1) || 1,
			days: form.getAll('days').map(Number),
			end: field(form, 'end'),
			endOn: String(form.get('endOn') ?? ''),
			endAfter: Number(form.get('endAfter') ?? 1) || 1
		} as RepeatForm;
		const [kind, placeId] = field(form, 'place').split(':');
		if (kind !== 'project' && kind !== 'thread') error(400, s.errors.badForm('place'));
		let id: string;
		try {
			id = await createScheduledCall(
				getEnv(),
				who,
				{
					title: field(form, 'title'),
					description: field(form, 'description'),
					place: { kind, id: placeId },
					start,
					tzid,
					durationMin: Number(field(form, 'length')),
					rrule: ruleFromForm(repeat, start, tzid),
					userIds: form.getAll('people').map(String),
					teamIds: form.getAll('teams').map(String)
				},
				event.url.origin
			);
		} catch (e) {
			if (isHttpError(e) && e.status === 400) return fail(400, { message: e.body.message });
			throw e;
		}
		await ensureNextAgenda(getEnv(), id, Date.now());
		redirect(303, `/calls/scheduled/${id}`);
	}
};
