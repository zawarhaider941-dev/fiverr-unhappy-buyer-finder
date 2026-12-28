-- CommentRadar: per-owner isolation + optimistic concurrency version.
ALTER TABLE signals ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE signals ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE contacts ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE saved_filters ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX IF NOT EXISTS idx_signals_owner ON signals(owner_id,status,is_sample);
