import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { taskItems, type DocNode } from '../../editor/doc';
import { localToEpoch } from '../../recurrence';
import { appendCallNotes, ensureAgendas, ensureNextAgenda } from './agenda';
import {
	cancelScheduledCall,
	createScheduledCall,
	openDueCalls,
	updateScheduledCall,
	type ScheduleInput
} from './scheduled';
import { callsWorld } from './testing';

const minute = 60_000;
const LA = 'America/Los_Angeles';
const tuesday = localToEpoch('2026-12-08T15:00', LA);
const origin = 'https://cabin.example.com';

async function world() {
	const w = await callsWorld({
		APP_URL: origin,
		EMAIL_TRANSPORT: 'log',
		EMAIL_FROM: 'Log Cabin <campfire@example.com>'
	} as Partial<Env>);
	w.sqlite.exec("INSERT INTO org (id, name, created_at) VALUES (1, 'Log Cabin', 0)");
	const ada = await w.person('Ada', 'member');
	const bo = await w.person('Bo', 'member');
	const place = await w.privateProject(ada, bo);
	const input: ScheduleInput = {
		title: 'Committee',
		description: '',
		place,
		start: '2026-12-08T15:00',
		tzid: LA,
		durationMin: 30,
		rrule: 'FREQ=WEEKLY;BYDAY=TU',
		userIds: [bo.user.id],
		teamIds: []
	};
	const now = tuesday - 7 * 24 * 60 * minute;
	const id = await createScheduledCall(w.env, ada, input, origin, now);
	return { ...w, ada, bo, place, id, now };
}

const summary = (steps: string[]) =>
	JSON.stringify({
		sections: [
			{
				kind: 'summary',
				summary: { bullets: [{ text: 'We priced tents.', cites: [] }], sources: [] }
			},
			{
				kind: 'nextSteps',
				summary: { bullets: steps.map((text) => ({ text, cites: [] })), sources: [] }
			}
		]
	});

const titles = (env: Env) =>
	db(env)
		.select({ title: schema.notes.title })
		.from(schema.notes)
		.all()
		.then((rows) => rows.map((r) => r.title).sort());

/** The call that opened at `at`, ended, with these next steps as its summary. */
async function endCall(w: Awaited<ReturnType<typeof world>>, at: number, steps: string[]) {
	await openDueCalls(w.env, at + minute);
	w.sqlite
		.prepare('UPDATE calls SET ended_at = ?, summary = ? WHERE scheduled_call_id = ?')
		.run(at + 30 * minute, summary(steps), w.id);
	const call = w.sqlite.prepare('SELECT id FROM calls WHERE scheduled_call_id = ?').get(w.id) as {
		id: string;
	};
	await appendCallNotes(w.env, call.id, at + 31 * minute);
	return call.id;
}

describe('agenda docs', () => {
	it('makes the first doc when the call is scheduled, shared with the place, once', async () => {
		const w = await world();
		await ensureNextAgenda(w.env, w.id, w.now);
		await ensureAgendas(w.env, w.now + minute);
		expect(await titles(w.env)).toEqual(['Committee, Dec 8']);
		const [note] = await db(w.env).select().from(schema.notes).all();
		expect(note).toMatchObject({ projectId: w.place.id, projectPermission: 'edit' });
	});

	it('adds the summary and next steps once, as open tasks, after the call', async () => {
		const w = await world();
		await ensureNextAgenda(w.env, w.id, w.now);
		await endCall(w, tuesday, ['Ada books the hall']);
		await endCall(w, tuesday, ['Ada books the hall']);
		const [note] = await db(w.env).select().from(schema.notes).all();
		const body: DocNode = JSON.parse(note.body);
		const headings = (body.content ?? []).filter((n) => n.type === 'heading');
		expect(headings.map((h) => h.content?.[0].text)).toEqual([
			'Agenda',
			'Notes from the call',
			'Summary',
			'Next steps'
		]);
		expect(taskItems(body).map((t) => t.attrs?.checked)).toEqual([false]);
	});

	it('adds nothing to the doc of a call that has no summary', async () => {
		const w = await world();
		await ensureNextAgenda(w.env, w.id, w.now);
		await openDueCalls(w.env, tuesday + minute);
		const call = w.sqlite.prepare('SELECT id FROM calls').get() as { id: string };
		await appendCallNotes(w.env, call.id);
		const [note] = await db(w.env).select().from(schema.notes).all();
		expect(note.body).not.toContain('Notes from the call');
	});

	it('makes the next doc as the call ends, carrying over only what is still open', async () => {
		const w = await world();
		await ensureNextAgenda(w.env, w.id, w.now);
		await endCall(w, tuesday, ['Ada books the hall', 'Bo sends the minutes']);
		const [first] = await db(w.env).select().from(schema.notes).all();
		const done: DocNode = JSON.parse(first.body);
		taskItems(done)[1].attrs = { checked: true };
		await db(w.env)
			.update(schema.notes)
			.set({ body: JSON.stringify(done) })
			.where(eq(schema.notes.id, first.id));

		await ensureAgendas(w.env, tuesday + 40 * minute);

		expect(await titles(w.env)).toEqual(['Committee, Dec 15', 'Committee, Dec 8']);
		const second = (await db(w.env).select().from(schema.notes).all()).find(
			(n) => n.title === 'Committee, Dec 15'
		)!;
		expect(second.bodyText).toContain('Carried over from Dec 8');
		expect(second.bodyText).toContain('Ada books the hall ↩ Dec 8');
		expect(second.bodyText).not.toContain('Bo sends the minutes');
		expect(second.body).toContain(`"${origin}/notes/${first.id}"`);
	});

	it('makes no doc for a cancelled date', async () => {
		const w = await world();
		await cancelScheduledCall(w.env, w.ada, w.id, 'this', '2026-12-08T15:00', origin, w.now);
		await ensureAgendas(w.env, w.now + minute);
		expect(await titles(w.env)).toEqual(['Committee, Dec 15']);
	});

	it('keeps the doc already made when the series moves to another time of day', async () => {
		const w = await world();
		await ensureNextAgenda(w.env, w.id, w.now);
		const [before] = await db(w.env).select().from(schema.scheduledCallAgendas).all();
		await updateScheduledCall(
			w.env,
			w.ada,
			w.id,
			'all',
			'2026-12-08T15:00',
			{
				title: 'Committee',
				description: '',
				start: '2026-12-08T16:00',
				durationMin: 30,
				rrule: 'FREQ=WEEKLY;BYDAY=TU'
			},
			origin,
			w.now
		);
		await ensureNextAgenda(w.env, w.id, w.now);
		expect(await db(w.env).select().from(schema.scheduledCallAgendas).all()).toEqual([
			{ ...before, recurrenceId: '2026-12-08T16:00' }
		]);
		expect(await titles(w.env)).toEqual(['Committee, Dec 8']);
	});

	it('hands the doc already made to the new series when this and the following are edited', async () => {
		const w = await world();
		const later = tuesday + 60 * minute;
		await ensureNextAgenda(w.env, w.id, later);
		const [before] = await db(w.env).select().from(schema.scheduledCallAgendas).all();
		const next = await updateScheduledCall(
			w.env,
			w.ada,
			w.id,
			'following',
			'2026-12-15T15:00',
			{
				title: 'Committee',
				description: '',
				start: '2026-12-15T15:30',
				durationMin: 30,
				rrule: 'FREQ=WEEKLY;BYDAY=TU'
			},
			origin,
			later
		);
		expect(next).not.toBe(w.id);
		await ensureNextAgenda(w.env, w.id, later);
		await ensureNextAgenda(w.env, next, later);
		expect(await db(w.env).select().from(schema.scheduledCallAgendas).all()).toEqual([
			{ ...before, callId: next, recurrenceId: '2026-12-15T15:30' }
		]);
		expect(await titles(w.env)).toEqual(['Committee, Dec 15']);
	});
});
