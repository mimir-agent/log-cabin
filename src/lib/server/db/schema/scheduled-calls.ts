import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';
import { users } from './core';
import { projects } from './posts';
import { chatThreads } from './chat';
import { notes } from './notes';

// Mirrors migrations/0049_scheduled_calls.sql, which also holds the CHECKs.

export const rsvps = ['yes', 'no', 'maybe'] as const;
export type Rsvp = (typeof rsvps)[number];

/** Exactly one of projectId and threadId is set. */
export const scheduledCalls = sqliteTable('scheduled_calls', {
	id: text('id').primaryKey(),
	projectId: text('project_id').references(() => projects.id, { onDelete: 'cascade' }),
	threadId: text('thread_id').references(() => chatThreads.id, { onDelete: 'cascade' }),
	organizerId: text('organizer_id')
		.notNull()
		.references(() => users.id),
	title: text('title').notNull(),
	description: text('description').notNull().default(''),
	/** 'YYYY-MM-DDTHH:mm', read in tzid. */
	dtstartLocal: text('dtstart_local').notNull(),
	tzid: text('tzid').notNull(),
	durationMin: integer('duration_min').notNull(),
	/** RFC 5545 RRULE value without DTSTART; UNTIL is UTC. */
	rrule: text('rrule'),
	sequence: integer('sequence').notNull().default(0),
	icsUid: text('ics_uid').notNull().unique(),
	cancelledAt: integer('cancelled_at'),
	createdAt: integer('created_at').notNull()
});

export const scheduledCallExceptions = sqliteTable(
	'scheduled_call_exceptions',
	{
		callId: text('call_id')
			.notNull()
			.references(() => scheduledCalls.id, { onDelete: 'cascade' }),
		/** The occurrence's original local start. */
		recurrenceId: text('recurrence_id').notNull(),
		kind: text('kind', { enum: ['cancelled', 'override'] }).notNull(),
		title: text('title'),
		description: text('description'),
		dtstartLocal: text('dtstart_local'),
		durationMin: integer('duration_min')
	},
	(t) => [primaryKey({ columns: [t.callId, t.recurrenceId] })]
);

export const scheduledCallInvitees = sqliteTable(
	'scheduled_call_invitees',
	{
		callId: text('call_id')
			.notNull()
			.references(() => scheduledCalls.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		rsvp: text('rsvp', { enum: rsvps }),
		rsvpAt: integer('rsvp_at')
	},
	(t) => [primaryKey({ columns: [t.callId, t.userId] })]
);

// Mirrors migrations/0050_call_agendas.sql.
export const scheduledCallAgendas = sqliteTable(
	'scheduled_call_agendas',
	{
		callId: text('call_id')
			.notNull()
			.references(() => scheduledCalls.id, { onDelete: 'cascade' }),
		recurrenceId: text('recurrence_id').notNull(),
		noteId: text('note_id').references(() => notes.id, { onDelete: 'set null' }),
		notesAddedAt: integer('notes_added_at')
	},
	(t) => [primaryKey({ columns: [t.callId, t.recurrenceId] })]
);
