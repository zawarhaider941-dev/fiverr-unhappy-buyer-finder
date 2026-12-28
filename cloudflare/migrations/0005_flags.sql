-- CommentRadar: flag tools per lead.
-- flag_reason: hot-lead | follow-up | bad-fit | duplicate | spam | contacted | won | lost
-- flag_color:  red | amber | lime | blue | purple | rose | gray
ALTER TABLE signals ADD COLUMN flag_reason TEXT;
ALTER TABLE signals ADD COLUMN flag_color TEXT;
ALTER TABLE signals ADD COLUMN flag_note TEXT DEFAULT '';
ALTER TABLE signals ADD COLUMN flagged_at TEXT;
CREATE INDEX IF NOT EXISTS idx_signals_flag ON signals(owner_id, flag_reason, is_sample);
