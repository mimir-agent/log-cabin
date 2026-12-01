import { describe, expect, it } from 'vitest';
import { db, schema } from '../db';
import { localToEpoch } from '../../recurrence';
import { liveCalls } from './history';
import {
	cancelScheduledCall,
	openDueCalls,
	sendReminders,
	setRsvp,
	updateScheduledCall,
	upcomingCalls,
	type ScheduleInput
} from './scheduled';
import { callsWorld, status } from './testing';

const minute = 60_000;
const LA = 'America/Los_Angeles';
const tuesday = localToEpoch('2026-12-08T15:00', LA);
const origin = 'https://cabin.example.com';

async function world() {
	const w = await callsWorld({
		EMAIL_TRANSPORT: 'log',
		EMAIL_FROM: 'Log Cabin <campfire@example.com>'
	} as Partial<Env>);
	w.sqlite.exec("INSERT INTO org (id, name, created_at) VALUES (1, 'Log Cabin', 0)");
	const ada = await w.person('Ada', 'member');
	const bo = await w.person('Bo', 'member');
	const gus = await w.person('Gus', 'guest');
	const place = await w.privateProject(ada, bo);
	const input: ScheduleInput = {
		title: 'Committee',
		description: 'Weekly sync',
		place,
		start: '2026-12-08T15:00',
		tzid: LA,
		durationMin: 30,
		rrule: 'FREQ=WEEKLY;BYDAY=TU',
		userIds: [bo.user.id, gus.user.id],
		teamIds: []
	};
	const now = tuesday - 7 * 24 * 60 * minute;
	const id = await (
		await import('./scheduled')
	).createScheduledCall(w.env, ada, input, origin, now);
	const mail = () =>
		w.sqlite
			.prepare('SELECT to_address, subject, text_body FROM dev_mail ORDER BY created_at')
			.all() as {
			to_address: string;
			subject: string;
			text_body: string;
		}[];
	return { ...w, ada, bo, gus, place, id, now, mail };
}

describe('scheduled calls', () => {
	it('lists a series once at its next date, only to people who can see the place', async () => {
		const { env, ada, bo, gus, now } = await world();
		const [row] = await upcomingCalls(env, ada, null, now);
		expect(row).toMatchObject({
			title: 'Committee',
			start: tuesday,
			rrule: 'FREQ=WEEKLY;BYDAY=TU'
		});
		expect(row.invitees.map((i) => i.name)).toEqual(['Ada', 'Bo']);
		expect((await upcomingCalls(env, bo, null, now)).length).toBe(1);
		expect(await upcomingCalls(env, gus, null, now)).toEqual([]);
	});

	it('mails the invitation with an .ics to invitees who can see the place, not the organizer', async () => {
		const { mail } = await world();
		const [sent, ...rest] = mail();
		expect(rest).toEqual([]);
		expect(sent.to_address).toBe('bo@example.com');
		expect(sent.text_body).toContain('METHOD:REQUEST');
		expect(sent.text_body).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU');
		expect(sent.text_body).toContain('DTSTART;TZID=America/Los_Angeles:20261208T150000');
		expect(sent.text_body).toContain('SEQUENCE:0');
	});

	it('reminds invitees 10 minutes before, once, and not someone who said no', async () => {
		const { env, sqlite, ada, bo, id } = await world();
		const reminded = () =>
			(
				sqlite.prepare("SELECT user_id FROM notifications WHERE kind = 'follow_up'").all() as {
					user_id: string;
				}[]
			).map((r) => r.user_id);
		await sendReminders(env, tuesday - 11 * minute);
		expect(reminded()).toEqual([]);
		await setRsvp(env, bo, id, 'no');
		await sendReminders(env, tuesday - 9 * minute);
		await sendReminders(env, tuesday - 4 * minute);
		expect(reminded()).toEqual([ada.user.id]);
	});

	it('opens the room at the start time, once, and moves to the next date', async () => {
		const { env, ada, now } = await world();
		await openDueCalls(env, tuesday - minute);
		expect(await liveCalls(env, ada)).toEqual([]);
		await openDueCalls(env, tuesday + minute);
		await openDueCalls(env, tuesday + 2 * minute);
		expect((await liveCalls(env, ada, tuesday + 2 * minute)).length).toBe(1);
		const [next] = await upcomingCalls(env, ada, null, tuesday + 2 * minute);
		expect(next.start).toBe(localToEpoch('2026-12-15T15:00', LA));
		void now;
	});

	it('cancels one date with an EXDATE and a higher sequence, and splits "this and following"', async () => {
		const { env, ada, bo, id, mail, now } = await world();
		expect(
			await status(cancelScheduledCall(env, bo, id, 'this', '2026-12-15T15:00', origin, now))
		).toBe(403);
		await cancelScheduledCall(env, ada, id, 'this', '2026-12-15T15:00', origin, now);
		const update = mail().at(-1)!;
		expect(update.text_body).toContain('EXDATE;TZID=America/Los_Angeles:20261215T150000');
		expect(update.text_body).toContain('SEQUENCE:1');
		const rows = await upcomingCalls(env, bo, null, tuesday + 31 * minute);
		expect(rows[0].start).toBe(localToEpoch('2026-12-22T15:00', LA));

		const split = await updateScheduledCall(
			env,
			ada,
			id,
			'following',
			'2026-12-22T15:00',
			{
				title: 'Committee',
				description: '',
				start: '2026-12-22T16:00',
				durationMin: 45,
				rrule: 'FREQ=WEEKLY;BYDAY=TU'
			},
			origin,
			now
		);
		expect(split).not.toBe(id);
		const old = await db(env).select().from(schema.scheduledCalls);
		expect(old.find((r) => r.id === id)!.rrule).toMatch(/^FREQ=WEEKLY;BYDAY=TU;UNTIL=/);
		const next = await upcomingCalls(env, bo, null, tuesday + 31 * minute);
		expect(next.map((r) => [r.id === split, r.durationMin])).toEqual([[true, 45]]);
	});

	it('refuses a start in the past', async () => {
		const { env, ada, place } = await world();
		const { createScheduledCall } = await import('./scheduled');
		const past = {
			title: 'x',
			description: '',
			place,
			start: '2020-01-01T10:00',
			tzid: LA,
			durationMin: 30,
			rrule: null,
			userIds: [],
			teamIds: []
		};
		expect(await status(createScheduledCall(env, ada, past, origin, tuesday))).toBe(400);
	});

	it('refuses a rule on create that would break the list, and the list still loads', async () => {
		const { env, ada, place, now } = await world();
		const { createScheduledCall } = await import('./scheduled');
		for (const rrule of ['FREQ=DAILY;INTERVAL=1000000000', 'FREQ=MONTHLY;BYDAY=9MO']) {
			const input = {
				title: 'x',
				description: '',
				place,
				start: '2026-12-08T15:00',
				tzid: LA,
				durationMin: 30,
				rrule,
				userIds: [],
				teamIds: []
			};
			expect(await status(createScheduledCall(env, ada, input, origin, now))).toBe(400);
		}
		expect((await upcomingCalls(env, ada, null, now)).length).toBe(1);
	});

	it('refuses an edit with a bad rule, a long title or a bad length, and the list still loads', async () => {
		const { env, ada, id, now } = await world();
		const change = {
			title: 'Committee',
			description: '',
			start: '2026-12-08T15:00',
			durationMin: 30,
			rrule: 'FREQ=WEEKLY;BYDAY=TU'
		};
		for (const bad of [
			{ rrule: 'FREQ=YEARLY' },
			{ rrule: 'FREQ=DAILY;INTERVAL=1000000000' },
			{ rrule: 'FREQ=MONTHLY;BYMONTHDAY=32' },
			{ rrule: 'FREQ=MONTHLY;BYDAY=9MO' },
			{ rrule: 'FREQ=DAILY;COUNT=abc' },
			{ title: 'x'.repeat(121) },
			{ durationMin: 4 },
			{ start: 'tomorrow' }
		]) {
			const edit = updateScheduledCall(
				env,
				ada,
				id,
				'all',
				'2026-12-08T15:00',
				{ ...change, ...bad },
				origin,
				now
			);
			expect(await status(edit)).toBe(400);
		}
		expect((await upcomingCalls(env, ada, null, now)).length).toBe(1);
	});

	it('keeps the first date when "all" is edited from a later date, and keeps cancelled dates cancelled', async () => {
		const { env, ada, id, now } = await world();
		await cancelScheduledCall(env, ada, id, 'this', '2026-12-15T15:00', origin, now);
		await updateScheduledCall(
			env,
			ada,
			id,
			'all',
			'2026-12-22T15:00',
			{
				title: 'Committee',
				description: '',
				start: '2026-12-22T16:00',
				durationMin: 30,
				rrule: 'FREQ=WEEKLY;BYDAY=TU'
			},
			origin,
			now
		);
		const [row] = await db(env).select().from(schema.scheduledCalls);
		expect(row.dtstartLocal).toBe('2026-12-08T16:00');
		const [cancelled] = await db(env).select().from(schema.scheduledCallExceptions);
		expect(cancelled.recurrenceId).toBe('2026-12-15T16:00');
	});

	it('keeps a started date in Upcoming until it is over, before its room opens', async () => {
		const { env, ada } = await world();
		const [row] = await upcomingCalls(env, ada, null, tuesday + 2 * minute);
		expect(row.start).toBe(tuesday);
		expect(row.joinable).toBe(true);
		expect(await upcomingCalls(env, ada, null, tuesday + 31 * minute)).toMatchObject([
			{ start: localToEpoch('2026-12-15T15:00', LA) }
		]);
	});

	it('lists and opens more than 100 series', async () => {
		const { env, ada, place, now } = await world();
		const { createScheduledCall } = await import('./scheduled');
		for (let i = 0; i < 101; i++) {
			await createScheduledCall(
				env,
				ada,
				{
					title: `Call ${i}`,
					description: '',
					place,
					start: '2026-12-09T10:00',
					tzid: LA,
					durationMin: 30,
					rrule: i % 2 ? null : 'FREQ=DAILY',
					userIds: [],
					teamIds: []
				},
				origin,
				now
			);
		}
		expect((await upcomingCalls(env, ada, null, now)).length).toBe(102);
		await openDueCalls(env, localToEpoch('2026-12-09T10:01', LA));
		await sendReminders(env, localToEpoch('2026-12-09T09:55', LA));
	}, 60_000);

	it('sends no reminder or update to someone who lost access to the place', async () => {
		const { env, sqlite, ada, bo, id, mail, now } = await world();
		const before = mail().length;
		sqlite.prepare('DELETE FROM project_members WHERE user_id = ?').run(bo.user.id);
		await cancelScheduledCall(env, ada, id, 'this', '2026-12-15T15:00', origin, now);
		await sendReminders(env, tuesday - 9 * minute);
		expect(mail().length).toBe(before);
		const reminded = sqlite
			.prepare("SELECT user_id FROM notifications WHERE kind = 'follow_up'")
			.all() as { user_id: string }[];
		expect(reminded.map((r) => r.user_id)).toEqual([ada.user.id]);
	});
});
