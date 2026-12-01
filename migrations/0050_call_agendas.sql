-- One agenda doc per occurrence of a scheduled call, made before the occurrence starts.
-- note_id goes null when someone deletes the doc, so it is not made again.
CREATE TABLE scheduled_call_agendas (
	call_id TEXT NOT NULL REFERENCES scheduled_calls (id) ON DELETE CASCADE,
	-- The occurrence's recurrence_id.
	recurrence_id TEXT NOT NULL,
	note_id TEXT REFERENCES notes (id) ON DELETE SET NULL,
	-- When the summary and next steps were appended; null until then.
	notes_added_at INTEGER,
	PRIMARY KEY (call_id, recurrence_id)
);
