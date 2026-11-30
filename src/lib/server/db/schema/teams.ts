import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';
import { users } from './core';

// Mirrors migrations/0048_teams.sql. The SQL file is the source of truth; keep both in step.
// Its partial unique indexes (live teams only, by handle and by lower(name)) live there alone.

export const teams = sqliteTable('teams', {
	id: text('id').primaryKey(),
	handle: text('handle').notNull(),
	name: text('name').notNull(),
	emoji: text('emoji'),
	description: text('description'),
	open: integer('open', { mode: 'boolean' }).notNull().default(false),
	createdBy: text('created_by')
		.notNull()
		.references(() => users.id),
	createdAt: integer('created_at').notNull(),
	deletedAt: integer('deleted_at')
});

export const teamMembers = sqliteTable(
	'team_members',
	{
		teamId: text('team_id')
			.notNull()
			.references(() => teams.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		addedBy: text('added_by')
			.notNull()
			.references(() => users.id),
		addedAt: integer('added_at').notNull()
	},
	(table) => [primaryKey({ columns: [table.teamId, table.userId] })]
);
