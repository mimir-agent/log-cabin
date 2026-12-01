-- Scheduled calls, one-off or recurring. A series is one row: its first start as local wall
-- time in the organizer's zone (so 3 PM Los Angeles stays 3 PM across DST), an RRULE, and
-- exceptions keyed by the occurrence's original local start. An occurrence becomes a row in
-- calls only when its room opens.
CREATE TABLE scheduled_calls (
	id TEXT PRIMARY KEY,
	project_id TEXT REFERENCES projects (id) ON DELETE CASCADE,
	thread_id TEXT REFERENCES chat_threads (id) ON DELETE CASCADE,
	organizer_id TEXT NOT NULL REFERENCES users (id),
	title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
	description TEXT NOT NULL DEFAULT '',
	-- 'YYYY-MM-DDTHH:mm', read in tzid.
	dtstart_local TEXT NOT NULL,
	tzid TEXT NOT NULL,
	duration_min INTEGER NOT NULL CHECK (duration_min BETWEEN 5 AND 1440),
	-- RFC 5545 RRULE value without DTSTART; UNTIL, when present, is UTC.
	rrule TEXT,
	-- Sent in the .ics; each update or cancel adds one.
	sequence INTEGER NOT NULL DEFAULT 0,
	ics_uid TEXT NOT NULL UNIQUE,
	cancelled_at INTEGER,
	created_at INTEGER NOT NULL,
	CHECK ((project_id IS NOT NULL) + (thread_id IS NOT NULL) = 1)
);

CREATE INDEX scheduled_calls_project ON scheduled_calls (project_id);
CREATE INDEX scheduled_calls_thread ON scheduled_calls (thread_id);

CREATE TABLE scheduled_call_exceptions (
	call_id TEXT NOT NULL REFERENCES scheduled_calls (id) ON DELETE CASCADE,
	-- The occurrence's original local start, 'YYYY-MM-DDTHH:mm'.
	recurrence_id TEXT NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('cancelled', 'override')),
	-- An override's own values; null keeps the series'.
	title TEXT,
	description TEXT,
	dtstart_local TEXT,
	duration_min INTEGER,
	PRIMARY KEY (call_id, recurrence_id)
);

CREATE TABLE scheduled_call_invitees (
	call_id TEXT NOT NULL REFERENCES scheduled_calls (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	rsvp TEXT CHECK (rsvp IN ('yes', 'no', 'maybe')),
	rsvp_at INTEGER,
	PRIMARY KEY (call_id, user_id)
);

ALTER TABLE calls ADD COLUMN scheduled_call_id TEXT REFERENCES scheduled_calls (id) ON DELETE SET NULL;
-- The occurrence's recurrence_id.
ALTER TABLE calls ADD COLUMN scheduled_for TEXT;
CREATE UNIQUE INDEX calls_scheduled_occurrence ON calls (scheduled_call_id, scheduled_for)
	WHERE scheduled_call_id IS NOT NULL;
