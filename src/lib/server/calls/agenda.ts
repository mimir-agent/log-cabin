// The agenda doc of each scheduled call's occurrence: made before the occurrence starts, with
// the open tasks of the series' last doc carried over, and given the call's summary and next
// steps once the call has ended and been summarized.
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { db, schema } from '../db';
import { newId } from '../id';
import { docText, sanitizeDoc, taskItems, type DocNode } from '../../editor/doc';
import { appendLiveBlocks } from '../realtime/publish';
import type { CallSummary } from '../recordings/transcripts';
import { appUrl } from '../notifications/email';
import { schedule as s } from '../../strings/schedule';
import { activeSeries, exceptionsOf, occurrencesOf } from './scheduled';

type Series = typeof schema.scheduledCalls.$inferSelect;

const day = 24 * 60 * 60_000;

const text = (value: string, href?: string): DocNode => ({
	type: 'text',
	text: value,
	...(href ? { marks: [{ type: 'link', attrs: { href } }] } : {})
});
const paragraph = (...content: DocNode[]): DocNode => ({ type: 'paragraph', content });
const heading = (level: number, value: string): DocNode => ({
	type: 'heading',
	attrs: { level },
	content: [text(value)]
});
const task = (content: DocNode[]): DocNode => ({
	type: 'taskItem',
	attrs: { checked: false },
	content
});

/** "Dec 8", with the year when it isn't this one; the recurrence id's own date. */
function dateOf(recurrenceId: string, now: number): string {
	const date = new Date(`${recurrenceId.slice(0, 10)}T00:00:00Z`);
	const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', timeZone: 'UTC' };
	if (date.getUTCFullYear() !== new Date(now).getUTCFullYear()) options.year = 'numeric';
	return new Intl.DateTimeFormat('en-US', options).format(date);
}

/** The unchecked tasks of the series' latest earlier agenda, each linked back to where it was. */
async function openItems(env: Env, series: Series, recurrenceId: string, now: number) {
	const { scheduledCallAgendas: a, notes } = schema;
	const previous = await db(env)
		.select({ noteId: a.noteId, recurrenceId: a.recurrenceId, body: notes.body })
		.from(a)
		.innerJoin(notes, eq(notes.id, a.noteId))
		.where(and(eq(a.callId, series.id), lt(a.recurrenceId, recurrenceId)))
		.orderBy(desc(a.recurrenceId))
		.get();
	if (!previous) return null;
	const items = taskItems(JSON.parse(previous.body)).filter((item) => item.attrs?.checked !== true);
	if (items.length === 0) return null;
	const from = dateOf(previous.recurrenceId, now);
	const link = text(`↩ ${from}`, `${appUrl(env)}/notes/${previous.noteId}`);
	return {
		from,
		items: items.map((item) => {
			// An item already carried over keeps the link to where it first came from.
			const carried = docText(item).includes('↩');
			const [first, ...rest] = item.content ?? [];
			return task(
				carried
					? (item.content ?? [])
					: [paragraph(...(first.content ?? []), text(' '), link), ...rest]
			);
		})
	};
}

async function agendaBody(env: Env, series: Series, recurrenceId: string, now: number) {
	const carried = await openItems(env, series, recurrenceId, now);
	return {
		type: 'doc',
		content: [
			paragraph(
				text(s.agenda.madeFor, `${appUrl(env)}/calls/scheduled/${series.id}?o=${recurrenceId}`)
			),
			...(carried
				? [heading(2, s.agenda.carried(carried.from)), { type: 'taskList', content: carried.items }]
				: []),
			heading(2, s.agenda.heading),
			{ type: 'bulletList', content: [{ type: 'listItem', content: [paragraph()] }] }
		]
	} satisfies DocNode;
}

/** Everyone who can see the call's place can open the doc, and edit it. */
async function shareLikeCall(env: Env, noteId: string, series: Series, now: number) {
	const { notes, noteShares, chatThreadMembers } = schema;
	if (series.projectId) {
		await db(env)
			.update(notes)
			.set({ projectId: series.projectId, projectPermission: 'edit' })
			.where(eq(notes.id, noteId));
		return;
	}
	const people = await db(env)
		.select({ userId: chatThreadMembers.userId })
		.from(chatThreadMembers)
		.where(eq(chatThreadMembers.threadId, series.threadId!));
	for (const { userId } of people) {
		if (userId === series.organizerId) continue;
		await db(env).insert(noteShares).values({ noteId, userId, permission: 'edit', createdAt: now });
	}
}

/** Makes the doc of one occurrence, once; false when it already has one. */
async function ensureAgenda(
	env: Env,
	series: Series,
	occurrence: { recurrenceId: string; title: string },
	now: number
) {
	const { scheduledCallAgendas: a, notes } = schema;
	const existing = await db(env)
		.select({ callId: a.callId })
		.from(a)
		.where(and(eq(a.callId, series.id), eq(a.recurrenceId, occurrence.recurrenceId)))
		.get();
	if (existing) return;
	const body = sanitizeDoc(
		JSON.stringify(await agendaBody(env, series, occurrence.recurrenceId, now))
	);
	const noteId = newId(now);
	await db(env)
		.insert(notes)
		.values({
			id: noteId,
			authorId: series.organizerId,
			title: s.agenda.title(occurrence.title, dateOf(occurrence.recurrenceId, now)),
			body: JSON.stringify(body),
			bodyText: docText(body),
			createdAt: now,
			updatedAt: now,
			updatedBy: series.organizerId
		});
	await shareLikeCall(env, noteId, series, now);
	await db(env)
		.insert(a)
		.values({ callId: series.id, recurrenceId: occurrence.recurrenceId, noteId });
}

/** Makes the doc of a series' next date that isn't cancelled, which may be the one under way. */
export async function ensureNextAgenda(env: Env, seriesId: string, now: number) {
	const series = await db(env)
		.select()
		.from(schema.scheduledCalls)
		.where(eq(schema.scheduledCalls.id, seriesId))
		.get();
	if (!series) throw new Error(`ensureNextAgenda: no scheduled call ${seriesId}`);
	const next = occurrencesOf(
		series,
		await exceptionsOf(env, eq(schema.scheduledCalls.id, series.id)),
		now - day,
		now + 400 * day,
		10
	).find((o) => !o.cancelled && o.end > now);
	if (next) await ensureAgenda(env, series, next, now);
}

/** Every 5 minutes: each series has the doc of its next date, so the next one appears as a call ends. */
export async function ensureAgendas(env: Env, now: number) {
	for (const series of await db(env).select().from(schema.scheduledCalls).where(activeSeries(now)))
		await ensureNextAgenda(env, series.id, now);
}

const bulletsOf = (summary: CallSummary, kind: CallSummary['sections'][number]['kind']) =>
	summary.sections.find((section) => section.kind === kind)?.summary.bullets ?? [];

/**
 * Adds the call's summary and next steps to its occurrence's doc, once. Nothing is added when
 * the call isn't one of a series, has no doc, or has no summary.
 */
export async function appendCallNotes(env: Env, callId: string, now = Date.now()) {
	const { calls, scheduledCallAgendas: a, notes, scheduledCalls } = schema;
	const call = await db(env).select().from(calls).where(eq(calls.id, callId)).get();
	if (!call?.scheduledCallId || !call.summary) return;
	const agenda = await db(env)
		.select()
		.from(a)
		.where(and(eq(a.callId, call.scheduledCallId), eq(a.recurrenceId, call.scheduledFor!)))
		.get();
	if (!agenda?.noteId || agenda.notesAddedAt !== null) return;
	const series = await db(env)
		.select({ organizerId: scheduledCalls.organizerId })
		.from(scheduledCalls)
		.where(eq(scheduledCalls.id, call.scheduledCallId))
		.get();
	const summary: CallSummary = JSON.parse(call.summary);
	const nextSteps = bulletsOf(summary, 'nextSteps');
	const blocks: DocNode[] = [
		{ type: 'horizontalRule' },
		heading(2, s.agenda.notesHeading),
		paragraph(text(s.agenda.byline)),
		heading(3, s.agenda.summaryHeading),
		{
			type: 'bulletList',
			content: bulletsOf(summary, 'summary').map((bullet) => ({
				type: 'listItem',
				content: [paragraph(text(bullet.text))]
			}))
		},
		...(nextSteps.length > 0
			? [
					heading(3, s.agenda.nextStepsHeading),
					{
						type: 'taskList',
						content: nextSteps.map((bullet) => task([paragraph(text(bullet.text))]))
					}
				]
			: []),
		paragraph(text(s.agenda.transcript, `${appUrl(env)}/calls/${callId}`))
	];
	const live = await appendLiveBlocks(env, agenda.noteId, blocks, series!.organizerId);
	if (!live) {
		const note = await db(env)
			.select({ body: notes.body })
			.from(notes)
			.where(eq(notes.id, agenda.noteId))
			.get();
		const body = JSON.parse(note!.body) as DocNode;
		body.content = [...(body.content ?? []), ...blocks];
		await db(env)
			.update(notes)
			.set({
				body: JSON.stringify(body),
				bodyText: docText(body),
				version: sql`${notes.version} + 1`,
				updatedAt: now,
				updatedBy: series!.organizerId
			})
			.where(eq(notes.id, agenda.noteId));
	}
	await db(env)
		.update(a)
		.set({ notesAddedAt: now })
		.where(and(eq(a.callId, agenda.callId), eq(a.recurrenceId, agenda.recurrenceId)));
}
