import { error } from '@sveltejs/kit';
import { and, asc, eq, gte, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '../db';
import type { Rsvp } from '../db/schema';
import type { SignedIn } from '../auth/session';
import { newId } from '../id';
import { renderEmail } from '../email/layout';
import { sendEmailOnce } from '../email';
import { getOrg } from '../org';
import { notify } from '../notifications/notify';
import { visibleProjectIds } from '../posts/access';
import { canSeePlace, openCall } from './calls';
import { buildIcs } from './ics';
import { placeLink, type CallPlace } from './places';
import { endBefore, expand, localToEpoch, parseRrule } from '../../recurrence';
import { schedule as s } from '../../strings/schedule';

// Scheduled calls. A series is one scheduled_calls row, read in its organizer's zone; the
// list, the reminders and the invitation all expand it through recurrence.ts. An occurrence
// becomes a row in calls (its room) when it opens.

type Row = typeof schema.scheduledCalls.$inferSelect;
type Exception = typeof schema.scheduledCallExceptions.$inferSelect;

const minute = 60_000;
/** Join opens this long before the start. */
export const joinLeadMs = 5 * minute;
const reminderLeadMs = 10 * minute;
/** How far back and ahead a series is expanded when looking for what's next. */
const lookBackMs = 2 * 24 * 60 * minute;
const lookAheadMs = 400 * 24 * 60 * minute;

export const placeOfScheduled = (row: Row): CallPlace =>
	row.projectId ? { kind: 'project', id: row.projectId } : { kind: 'thread', id: row.threadId! };

export type ScheduledOccurrence = {
	recurrenceId: string;
	start: number;
	end: number;
	title: string;
	description: string;
	durationMin: number;
	cancelled: boolean;
};

/** A series' occurrences that start in [from, to) once its exceptions are applied, by start. */
export function occurrencesOf(
	row: Row,
	exceptions: Exception[],
	from: number,
	to: number,
	limit = 400
): ScheduledOccurrence[] {
	const byId = new Map(exceptions.map((e) => [e.recurrenceId, e]));
	return expand(row.rrule, row.dtstartLocal, row.tzid, from - lookBackMs, to + lookBackMs, limit)
		.map(({ recurrenceId, start }) => {
			const exception = byId.get(recurrenceId);
			const override = exception?.kind === 'override' ? exception : null;
			const durationMin = override?.durationMin ?? row.durationMin;
			const at = override?.dtstartLocal ? localToEpoch(override.dtstartLocal, row.tzid) : start;
			return {
				recurrenceId,
				start: at,
				end: at + durationMin * minute,
				title: override?.title ?? row.title,
				description: override?.description ?? row.description,
				durationMin,
				cancelled: exception?.kind === 'cancelled'
			};
		})
		.filter((o) => o.start >= from && o.start < to)
		.sort((a, b) => a.start - b.start);
}

/** The ids of the series a condition picks, as a subquery: D1 binds at most 100 parameters, so never a list. */
const seriesIds = (env: Env, where: SQL | undefined) =>
	db(env).select({ id: schema.scheduledCalls.id }).from(schema.scheduledCalls).where(where);

export const exceptionsOf = (env: Env, where: SQL | undefined) =>
	db(env)
		.select()
		.from(schema.scheduledCallExceptions)
		.where(inArray(schema.scheduledCallExceptions.callId, seriesIds(env, where)));

const agendasOf = (env: Env, where: SQL | undefined) =>
	db(env)
		.select()
		.from(schema.scheduledCallAgendas)
		.where(inArray(schema.scheduledCallAgendas.callId, seriesIds(env, where)));

/** Series that can still have a date: repeating ones, and one-offs from two days ago on. */
export function activeSeries(now: number): SQL {
	const { scheduledCalls: sc } = schema;
	const cutoff = new Date(now - 2 * 24 * 60 * minute).toISOString().slice(0, 16);
	return and(
		isNull(sc.cancelledAt),
		or(sql`${sc.rrule} is not null`, gte(sc.dtstartLocal, cutoff))
	)!;
}

/** The invitee table takes 4 values a row; D1 binds at most 100 parameters a statement. */
async function insertInvitees(
	env: Env,
	rows: (typeof schema.scheduledCallInvitees.$inferInsert)[]
) {
	for (let at = 0; at < rows.length; at += 20) {
		await db(env)
			.insert(schema.scheduledCallInvitees)
			.values(rows.slice(at, at + 20));
	}
}

async function roleOf(env: Env, userId: string) {
	const { members } = schema;
	const member = await db(env)
		.select({ role: members.role })
		.from(members)
		.where(and(eq(members.userId, userId), isNull(members.deactivatedAt)))
		.get();
	return member ?? null;
}

/** Whether this person is an active member who can see the place, and so the call. */
async function canSee(env: Env, userId: string, place: CallPlace) {
	const member = await roleOf(env, userId);
	return !!member && (await canSeePlace(env, userId, member, place));
}

async function loadRow(env: Env, who: SignedIn, id: string) {
	const row = await db(env)
		.select()
		.from(schema.scheduledCalls)
		.where(eq(schema.scheduledCalls.id, id))
		.get();
	if (
		!row ||
		row.cancelledAt ||
		!(await canSeePlace(env, who.user.id, who.member, placeOfScheduled(row)))
	) {
		error(404, s.errors.notFound);
	}
	return row;
}

export type ScheduleInput = {
	title: string;
	description: string;
	place: CallPlace;
	/** 'YYYY-MM-DDTHH:mm' in tzid. */
	start: string;
	tzid: string;
	durationMin: number;
	rrule: string | null;
	userIds: string[];
	teamIds: string[];
};

/** The invitees who can see the place: the people asked, their teams' members, and a chat's own people. */
async function inviteesFor(env: Env, organizerId: string, input: ScheduleInput) {
	const { teamMembers, chatThreadMembers } = schema;
	const members = input.teamIds.length
		? await db(env)
				.select({ userId: teamMembers.userId })
				.from(teamMembers)
				.where(inArray(teamMembers.teamId, input.teamIds))
		: [];
	const chat =
		input.place.kind === 'thread'
			? await db(env)
					.select({ userId: chatThreadMembers.userId })
					.from(chatThreadMembers)
					.where(eq(chatThreadMembers.threadId, input.place.id))
			: [];
	const ids = new Set([
		organizerId,
		...input.userIds,
		...members.map((m) => m.userId),
		...chat.map((m) => m.userId)
	]);
	const seen: string[] = [];
	for (const id of ids) if (await canSee(env, id, input.place)) seen.push(id);
	return seen;
}

/** What a call must satisfy, on create and on every edit; the database CHECKs are the backstop. */
function assertValid(
	call: { title: string; start: string; durationMin: number; rrule: string | null },
	tzid: string
) {
	if (!call.title.trim()) error(400, s.errors.noTitle);
	if (call.title.trim().length > 120) error(400, s.errors.titleTooLong);
	if (!Number.isInteger(call.durationMin) || call.durationMin < 5 || call.durationMin > 1440)
		error(400, s.errors.badLength);
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(call.start))
		error(400, s.errors.badStart(call.start));
	try {
		Intl.DateTimeFormat('en-US', { timeZone: tzid });
		if (call.rrule) {
			parseRrule(call.rrule);
			// Read once from the start, as the list and both jobs do, so a rule that breaks them is refused here.
			const dates = expand(call.rrule, call.start, tzid, 0, Date.UTC(3000, 0, 1), 1);
			if (!dates.length) throw new Error(`rrule "${call.rrule}" has no date from ${call.start}`);
		}
	} catch (cause) {
		error(400, s.errors.badRecurrence(String(cause)));
	}
}

export async function createScheduledCall(
	env: Env,
	who: SignedIn,
	input: ScheduleInput,
	origin: string,
	now = Date.now()
): Promise<string> {
	assertValid(input, input.tzid);
	if (localToEpoch(input.start, input.tzid) <= now) error(400, s.errors.pastStart);
	if (!(await canSeePlace(env, who.user.id, who.member, input.place)))
		error(404, s.errors.notFound);
	const id = newId(now);
	const { scheduledCalls } = schema;
	await db(env)
		.insert(scheduledCalls)
		.values({
			id,
			projectId: input.place.kind === 'project' ? input.place.id : null,
			threadId: input.place.kind === 'thread' ? input.place.id : null,
			organizerId: who.user.id,
			title: input.title.trim(),
			description: input.description.trim(),
			dtstartLocal: input.start,
			tzid: input.tzid,
			durationMin: input.durationMin,
			rrule: input.rrule,
			icsUid: `${id}@${new URL(origin).host}`,
			createdAt: now
		});
	const invitees = await inviteesFor(env, who.user.id, input);
	await insertInvitees(
		env,
		invitees.map((userId) => ({
			callId: id,
			userId,
			rsvp: userId === who.user.id ? ('yes' as const) : null,
			rsvpAt: userId === who.user.id ? now : null
		}))
	);
	await sendInvitation(env, id, 'REQUEST', origin, now);
	return id;
}

export const scopes = ['this', 'following', 'all'] as const;
export type Scope = (typeof scopes)[number];
export type Change = {
	title: string;
	description: string;
	/** The occurrence's new start; for 'all' the series' first start. */
	start: string;
	durationMin: number;
	/** The series' rule from here on; ignored for 'this'. */
	rrule: string | null;
};

async function loadOrganized(env: Env, who: SignedIn, id: string) {
	const row = await loadRow(env, who, id);
	if (row.organizerId !== who.user.id && who.member.role !== 'admin')
		error(403, s.errors.notOrganizer);
	return row;
}

/** The doc already made for a date follows the date when an edit moves it. */
async function moveAgenda(
	env: Env,
	from: { callId: string; recurrenceId: string },
	to: typeof from
) {
	const a = schema.scheduledCallAgendas;
	await db(env)
		.update(a)
		.set(to)
		.where(and(eq(a.callId, from.callId), eq(a.recurrenceId, from.recurrenceId)));
}

async function setSequence(env: Env, row: Row, set: Partial<Row>) {
	await db(env)
		.update(schema.scheduledCalls)
		.set({ ...set, sequence: row.sequence + 1 })
		.where(eq(schema.scheduledCalls.id, row.id));
}

/** Changes a series, one date of it, or a date and every one after it. Returns the series the change lives in. */
export async function updateScheduledCall(
	env: Env,
	who: SignedIn,
	id: string,
	scope: Scope,
	occurrence: string,
	change: Change,
	origin: string,
	now = Date.now()
): Promise<string> {
	const row = await loadOrganized(env, who, id);
	assertValid(change, row.tzid);
	const { scheduledCalls, scheduledCallExceptions: ex, scheduledCallInvitees: inv } = schema;
	const first = occurrence === row.dtstartLocal || row.rrule === null;
	if (scope === 'this' && row.rrule !== null) {
		await db(env)
			.insert(ex)
			.values({
				callId: id,
				recurrenceId: occurrence,
				kind: 'override',
				title: change.title,
				description: change.description,
				dtstartLocal: change.start,
				durationMin: change.durationMin
			})
			.onConflictDoUpdate({
				target: [ex.callId, ex.recurrenceId],
				set: {
					kind: 'override',
					title: change.title,
					description: change.description,
					dtstartLocal: change.start,
					durationMin: change.durationMin
				}
			});
		await setSequence(env, row, {});
		await sendInvitation(env, id, 'REQUEST', origin, now);
		return id;
	}
	if (scope === 'all' || first) {
		// From a later date, "all" moves the time of day, not the series' first date.
		const start = first
			? change.start
			: `${row.dtstartLocal.slice(0, 11)}${change.start.slice(11)}`;
		if (start.slice(0, 10) !== row.dtstartLocal.slice(0, 10)) {
			await db(env).delete(ex).where(eq(ex.callId, id));
		} else {
			// Cancelled dates stay cancelled, at the new time of day; moved dates return to the series.
			await db(env)
				.delete(ex)
				.where(and(eq(ex.callId, id), eq(ex.kind, 'override')));
			await db(env)
				.update(ex)
				.set({ recurrenceId: sql`substr(${ex.recurrenceId}, 1, 11) || ${start.slice(11)}` })
				.where(eq(ex.callId, id));
		}
		const moved = first ? start : `${occurrence.slice(0, 11)}${start.slice(11)}`;
		await moveAgenda(
			env,
			{ callId: id, recurrenceId: occurrence },
			{ callId: id, recurrenceId: moved }
		);
		await setSequence(env, row, {
			title: change.title.trim(),
			description: change.description.trim(),
			dtstartLocal: start,
			durationMin: change.durationMin,
			rrule: change.rrule
		});
		await sendInvitation(env, id, 'REQUEST', origin, now);
		return id;
	}
	// This and the dates after it become a series of their own; the old one stops before.
	const newId_ = newId(now);
	await setSequence(env, row, {
		rrule: endBefore(row.rrule!, localToEpoch(occurrence, row.tzid) - 1000)
	});
	await db(env)
		.delete(ex)
		.where(and(eq(ex.callId, id), gte(ex.recurrenceId, occurrence)));
	await db(env)
		.insert(scheduledCalls)
		.values({
			id: newId_,
			projectId: row.projectId,
			threadId: row.threadId,
			organizerId: row.organizerId,
			title: change.title.trim(),
			description: change.description.trim(),
			dtstartLocal: change.start,
			tzid: row.tzid,
			durationMin: change.durationMin,
			rrule: change.rrule,
			icsUid: `${newId_}@${new URL(origin).host}`,
			createdAt: now
		});
	await moveAgenda(
		env,
		{ callId: id, recurrenceId: occurrence },
		{ callId: newId_, recurrenceId: change.start }
	);
	const people = await db(env).select().from(inv).where(eq(inv.callId, id));
	await insertInvitees(
		env,
		people.map((p) => ({ ...p, callId: newId_ }))
	);
	await sendInvitation(env, id, 'REQUEST', origin, now);
	await sendInvitation(env, newId_, 'REQUEST', origin, now);
	return newId_;
}

/** Cancels the series, one date, or a date and every one after it. */
export async function cancelScheduledCall(
	env: Env,
	who: SignedIn,
	id: string,
	scope: Scope,
	occurrence: string,
	origin: string,
	now = Date.now()
) {
	const row = await loadOrganized(env, who, id);
	const { scheduledCallExceptions: ex } = schema;
	if (scope === 'this' && row.rrule !== null) {
		await db(env)
			.insert(ex)
			.values({ callId: id, recurrenceId: occurrence, kind: 'cancelled' })
			.onConflictDoUpdate({
				target: [ex.callId, ex.recurrenceId],
				set: {
					kind: 'cancelled',
					title: null,
					description: null,
					dtstartLocal: null,
					durationMin: null
				}
			});
		await setSequence(env, row, {});
		return sendInvitation(env, id, 'REQUEST', origin, now);
	}
	if (scope === 'following' && row.rrule !== null && occurrence !== row.dtstartLocal) {
		await setSequence(env, row, {
			rrule: endBefore(row.rrule, localToEpoch(occurrence, row.tzid) - 1000)
		});
		return sendInvitation(env, id, 'REQUEST', origin, now);
	}
	await setSequence(env, row, { cancelledAt: now });
	await sendInvitation(env, id, 'CANCEL', origin, now);
}

export async function restoreOccurrence(
	env: Env,
	who: SignedIn,
	id: string,
	occurrence: string,
	origin: string,
	now = Date.now()
) {
	const row = await loadOrganized(env, who, id);
	const { scheduledCallExceptions: ex } = schema;
	await db(env)
		.delete(ex)
		.where(and(eq(ex.callId, id), eq(ex.recurrenceId, occurrence), eq(ex.kind, 'cancelled')));
	await setSequence(env, row, {});
	await sendInvitation(env, id, 'REQUEST', origin, now);
}

export async function setRsvp(env: Env, who: SignedIn, id: string, rsvp: Rsvp, now = Date.now()) {
	await loadRow(env, who, id);
	const { scheduledCallInvitees: inv } = schema;
	const changed = await db(env)
		.update(inv)
		.set({ rsvp, rsvpAt: now })
		.where(and(eq(inv.callId, id), eq(inv.userId, who.user.id)))
		.returning({ userId: inv.userId });
	if (changed.length === 0) error(403, s.errors.notInvited);
}

const when = (at: number, timeZone: string) =>
	new Intl.DateTimeFormat('en-US', {
		timeZone,
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZoneName: 'short'
	}).format(at);

/** Mails each invitee but the organizer, with the .ics: an invitation, an update or a cancellation. */
async function sendInvitation(
	env: Env,
	id: string,
	method: 'REQUEST' | 'CANCEL',
	origin: string,
	now: number
) {
	const { scheduledCalls, scheduledCallInvitees: inv, users } = schema;
	const row = (await db(env).select().from(scheduledCalls).where(eq(scheduledCalls.id, id)).get())!;
	const exceptions = await exceptionsOf(env, eq(scheduledCalls.id, id));
	const invited = await db(env)
		.select({ id: users.id, name: users.name, email: users.email, timezone: users.timezone })
		.from(inv)
		.innerJoin(users, eq(users.id, inv.userId))
		.where(eq(inv.callId, id));
	const organizer = invited.find((p) => p.id === row.organizerId)!;
	// Whoever lost access to the place since being invited hears nothing more about it.
	const people = [];
	for (const p of invited) if (await canSee(env, p.id, placeOfScheduled(row))) people.push(p);
	const url = `${origin}/calls/scheduled/${id}`;
	const placeName = (
		await placeLink(env, { user: { id: row.organizerId } } as SignedIn, placeOfScheduled(row))
	).name;
	const ics = buildIcs(
		{
			icsUid: row.icsUid,
			title: row.title,
			description: row.description,
			dtstartLocal: row.dtstartLocal,
			tzid: row.tzid,
			durationMin: row.durationMin,
			rrule: row.rrule,
			sequence: row.sequence,
			url,
			place: placeName,
			organizer,
			attendees: people,
			cancelled: exceptions.filter((e) => e.kind === 'cancelled').map((e) => e.recurrenceId),
			overrides: exceptions
				.filter((e) => e.kind === 'override')
				.map((e) => ({
					recurrenceId: e.recurrenceId,
					title: e.title ?? row.title,
					description: e.description ?? row.description,
					dtstartLocal: e.dtstartLocal ?? e.recurrenceId,
					durationMin: e.durationMin ?? row.durationMin
				}))
		},
		method,
		now
	);
	const org = await getOrg(env);
	const kind = method === 'CANCEL' ? 'cancel' : row.sequence === 0 ? 'new' : 'update';
	const start = localToEpoch(row.dtstartLocal, row.tzid);
	for (const person of people.filter((p) => p.id !== row.organizerId)) {
		const text = s.mail.when(when(start, person.timezone), row.rrule, row.dtstartLocal);
		const rsvpLink = (answer: Rsvp) => `${url}?rsvp=${answer}`;
		await sendEmailOnce(env, {
			to: person.email,
			...renderEmail(
				{
					subject: s.mail.subject(kind, row.title, text),
					blocks: [
						{ paragraph: s.mail.intro(kind, organizer.name, row.title) },
						{
							paragraph: [text, s.mail.where(placeName), row.description].filter(Boolean).join('\n')
						},
						...(kind === 'cancel'
							? []
							: [
									{ button: { label: s.mail.open, url } },
									{ paragraph: s.mail.going },
									{
										paragraph: `${s.mail.yes}: ${rsvpLink('yes')}\n${s.mail.maybe}: ${rsvpLink('maybe')}\n${s.mail.no}: ${rsvpLink('no')}`
									},
									{ note: s.mail.note }
								])
					]
				},
				org.name
			),
			attachments: [
				{
					filename: 'invite.ics',
					type: `text/calendar; method=${method}; charset=utf-8`,
					content: ics
				}
			]
		});
	}
}

/** The calls this person can see, as SQL over scheduled_calls. */
function visibleScheduled(env: Env, who: SignedIn) {
	const { scheduledCalls: sc, projects, chatThreadMembers } = schema;
	return or(
		inArray(
			sc.projectId,
			db(env).select({ id: projects.id }).from(projects).where(visibleProjectIds(who))
		),
		inArray(
			sc.threadId,
			db(env)
				.select({ id: chatThreadMembers.threadId })
				.from(chatThreadMembers)
				.where(eq(chatThreadMembers.userId, who.user.id))
		)
	)!;
}

function invitedNames(env: Env, where: SQL | undefined) {
	const { scheduledCallInvitees: inv, users } = schema;
	return db(env)
		.select({ callId: inv.callId, userId: inv.userId, name: users.name, rsvp: inv.rsvp })
		.from(inv)
		.innerJoin(users, eq(users.id, inv.userId))
		.where(inArray(inv.callId, seriesIds(env, where)))
		.orderBy(asc(users.name));
}

/** Each visible series' next date that isn't over and has no room yet, soonest first; a series shows once. */
export async function upcomingCalls(
	env: Env,
	who: SignedIn,
	place: CallPlace | null,
	now = Date.now()
) {
	const { scheduledCalls: sc, calls } = schema;
	const where = place
		? eq(place.kind === 'project' ? sc.projectId : sc.threadId, place.id)
		: visibleScheduled(env, who);
	const active = and(activeSeries(now), where);
	const rows = await db(env).select().from(sc).where(active);
	const [exceptions, opened, people, agendas] = await Promise.all([
		exceptionsOf(env, active),
		db(env)
			.select({ id: calls.scheduledCallId, at: calls.scheduledFor })
			.from(calls)
			.where(inArray(calls.scheduledCallId, seriesIds(env, active))),
		invitedNames(env, active),
		agendasOf(env, active)
	]);
	const places = new Map<string, Awaited<ReturnType<typeof placeLink>>>();
	const out = [];
	for (const row of rows) {
		const next = occurrencesOf(
			row,
			exceptions.filter((e) => e.callId === row.id),
			now - lookBackMs,
			now + lookAheadMs,
			400
		).find(
			(o) =>
				!o.cancelled &&
				o.end > now &&
				!opened.some((c) => c.id === row.id && c.at === o.recurrenceId)
		);
		if (!next) continue;
		const key = `${row.projectId ?? row.threadId}`;
		if (!places.has(key)) places.set(key, await placeLink(env, who, placeOfScheduled(row)));
		const invited = people.filter((p) => p.callId === row.id);
		out.push({
			id: row.id,
			recurrenceId: next.recurrenceId,
			title: next.title,
			start: next.start,
			durationMin: next.durationMin,
			rrule: row.rrule,
			dtstartLocal: row.dtstartLocal,
			place: places.get(key)!,
			organizerId: row.organizerId,
			invitees: invited.map((p) => ({ id: p.userId, name: p.name })),
			joinable: now >= next.start - joinLeadMs,
			agendaNoteId:
				agendas.find((a) => a.callId === row.id && a.recurrenceId === next.recurrenceId)?.noteId ??
				null,
			myRsvp: invited.find((p) => p.userId === who.user.id)?.rsvp ?? null
		});
	}
	return out.sort((a, b) => a.start - b.start);
}

export type UpcomingCall = Awaited<ReturnType<typeof upcomingCalls>>[number];

/** One scheduled call as its page shows it: the dates ahead, and who answered what. */
export async function scheduledCallPage(env: Env, who: SignedIn, id: string, now = Date.now()) {
	const row = await loadRow(env, who, id);
	const exceptions = await exceptionsOf(env, eq(schema.scheduledCalls.id, id));
	const dates = occurrencesOf(row, exceptions, now - lookBackMs, now + lookAheadMs, 400)
		.filter((o) => o.end > now)
		.slice(0, 40);
	const agendas = await agendasOf(env, eq(schema.scheduledCalls.id, id));
	const opened = await db(env)
		.select({ id: schema.calls.id, at: schema.calls.scheduledFor })
		.from(schema.calls)
		.where(eq(schema.calls.scheduledCallId, id));
	const place = await placeLink(env, who, placeOfScheduled(row));
	return {
		id,
		title: row.title,
		description: row.description,
		tzid: row.tzid,
		dtstartLocal: row.dtstartLocal,
		durationMin: row.durationMin,
		rrule: row.rrule,
		organizerId: row.organizerId,
		canEdit: row.organizerId === who.user.id || who.member.role === 'admin',
		place,
		dates: dates.map((o) => ({
			...o,
			roomId: opened.find((c) => c.at === o.recurrenceId)?.id ?? null,
			agenda: agendas.find((a) => a.recurrenceId === o.recurrenceId) ?? null
		})),
		invitees: await invitedNames(env, eq(schema.scheduledCalls.id, id)),
		me: who.user.id
	};
}

/** Opens the room of an occurrence from five minutes before it starts, and says where it is. */
export async function joinOccurrence(
	env: Env,
	who: SignedIn,
	id: string,
	recurrenceId: string,
	now = Date.now()
): Promise<string> {
	const row = await loadRow(env, who, id);
	const exceptions = await exceptionsOf(env, eq(schema.scheduledCalls.id, id));
	const found = occurrencesOf(row, exceptions, now - lookBackMs, now + lookAheadMs).find(
		(o) => o.recurrenceId === recurrenceId && !o.cancelled
	);
	if (!found) error(404, s.errors.notFound);
	if (now < found.start - joinLeadMs) error(409, s.errors.tooEarly);
	return openOccurrence(env, row, found, now);
}

async function openOccurrence(env: Env, row: Row, occurrence: ScheduledOccurrence, now: number) {
	const { calls } = schema;
	const existing = await db(env)
		.select({ id: calls.id })
		.from(calls)
		.where(and(eq(calls.scheduledCallId, row.id), eq(calls.scheduledFor, occurrence.recurrenceId)))
		.get();
	if (existing) return existing.id;
	return openCall(env, placeOfScheduled(row), row.organizerId, Math.min(occurrence.start, now), {
		scheduledCallId: row.id,
		scheduledFor: occurrence.recurrenceId
	});
}

/** Every 5 minutes: opens the room of each occurrence that has started and isn't over. */
export async function openDueCalls(env: Env, now: number) {
	const active = activeSeries(now);
	const rows = await db(env).select().from(schema.scheduledCalls).where(active);
	const exceptions = await exceptionsOf(env, active);
	for (const row of rows) {
		const started = occurrencesOf(
			row,
			exceptions.filter((e) => e.callId === row.id),
			now - 24 * 60 * minute,
			now + 1
		).filter((o) => !o.cancelled && o.start <= now && now < o.end);
		for (const occurrence of started) await openOccurrence(env, row, occurrence, now);
	}
}

/** Every 5 minutes: a notification, through quiet hours, for each occurrence that starts within 10 minutes. */
export async function sendReminders(env: Env, now: number) {
	const { scheduledCallInvitees: inv } = schema;
	const active = activeSeries(now);
	const rows = await db(env).select().from(schema.scheduledCalls).where(active);
	const exceptions = await exceptionsOf(env, active);
	for (const row of rows) {
		const soon = occurrencesOf(
			row,
			exceptions.filter((e) => e.callId === row.id),
			now + 1,
			now + reminderLeadMs + 1
		).filter((o) => !o.cancelled);
		if (soon.length === 0) continue;
		const invited = [];
		for (const p of await db(env)
			.select({ userId: inv.userId, rsvp: inv.rsvp })
			.from(inv)
			.where(eq(inv.callId, row.id))) {
			if (await canSee(env, p.userId, placeOfScheduled(row))) invited.push(p);
		}
		const place = await placeLink(
			env,
			{ user: { id: row.organizerId } } as SignedIn,
			placeOfScheduled(row)
		);
		for (const o of soon) {
			const source = `scheduled_call:${row.id}:${o.recurrenceId}`;
			await notify(
				env,
				invited.filter((p) => p.rsvp !== 'no').map((p) => p.userId),
				{
					actorId: row.organizerId,
					kind: 'follow_up',
					itemKey: `follow_up:${source}`,
					url: `/calls/scheduled/${row.id}?o=${o.recurrenceId}`,
					title: s.reminder.line(place.name),
					facts: { about: 'follow_up', title: s.reminder.title(o.title) },
					source
				},
				now,
				{ anyway: true }
			);
		}
	}
}
