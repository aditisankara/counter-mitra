-- The app's diary on Cloudflare D1 (server/diary.mjs).
CREATE TABLE IF NOT EXISTS diary (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, device TEXT NOT NULL, build TEXT, entries TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS diary_at ON diary (at);
CREATE INDEX IF NOT EXISTS diary_device ON diary (device, at);
