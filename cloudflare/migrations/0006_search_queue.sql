-- CommentRadar: Search Leads queue (priority categories for next bot run).
CREATE TABLE IF NOT EXISTS search_queue(
  id TEXT PRIMARY KEY, category_id TEXT NOT NULL, subcategory TEXT,
  status TEXT NOT NULL DEFAULT 'queued', priority INTEGER NOT NULL DEFAULT 1,
  requested_at TEXT NOT NULL, note TEXT DEFAULT '',
  UNIQUE(category_id, subcategory));
