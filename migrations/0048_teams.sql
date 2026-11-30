-- Teams: named groups of members. A person is in any number of teams. Adds only.
-- A team is soft-deleted (deleted_at) so old mentions of it can still show its name; its
-- handle and name are free to reuse once it is.
CREATE TABLE teams (
	id TEXT PRIMARY KEY,
	handle TEXT NOT NULL CHECK (length(handle) BETWEEN 2 AND 32),
	name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
	emoji TEXT,
	description TEXT CHECK (description IS NULL OR length(description) <= 140),
	-- 1: members may add and remove themselves.
	open INTEGER NOT NULL DEFAULT 0 CHECK (open IN (0, 1)),
	created_by TEXT NOT NULL REFERENCES users (id),
	created_at INTEGER NOT NULL,
	deleted_at INTEGER
);

CREATE UNIQUE INDEX teams_handle ON teams (handle) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX teams_name ON teams (lower(name)) WHERE deleted_at IS NULL;

CREATE TABLE team_members (
	team_id TEXT NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- The admin who added them, or the person themselves for a join.
	added_by TEXT NOT NULL REFERENCES users (id),
	added_at INTEGER NOT NULL,
	PRIMARY KEY (team_id, user_id)
);

CREATE INDEX team_members_user ON team_members (user_id);

-- Off: guests can be mentioned, but an admin can't add one to a team.
ALTER TABLE org ADD COLUMN guests_in_teams INTEGER NOT NULL DEFAULT 0 CHECK (guests_in_teams IN (0, 1));
