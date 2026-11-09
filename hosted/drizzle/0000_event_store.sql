CREATE TABLE agency_state (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, contents TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE boss_sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
