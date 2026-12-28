CREATE TABLE IF NOT EXISTS signals(
 id TEXT PRIMARY KEY, signature TEXT NOT NULL, buyer_name TEXT NOT NULL, buyer_avatar_url TEXT,
 buyer_profile_url TEXT, category_id TEXT, subcategory TEXT, bot_category TEXT, seller_name TEXT NOT NULL,
 gig_name TEXT, gig_url TEXT, price_text TEXT, price_value REAL, rating REAL, complaint_type TEXT,
 comment TEXT NOT NULL, commented_at TEXT, first_seen_at TEXT, repeat_evidence TEXT, score REAL,
 strength TEXT, status TEXT NOT NULL DEFAULT 'pending', is_new INTEGER NOT NULL DEFAULT 1,
 is_sample INTEGER NOT NULL DEFAULT 0, done_at TEXT, note TEXT DEFAULT '', follow_up_date TEXT,
 lead_stage TEXT DEFAULT 'new', source TEXT, created_at TEXT, updated_at TEXT,
 UNIQUE(signature,is_sample));
CREATE INDEX IF NOT EXISTS idx_signals_status ON signals(status,is_sample);
CREATE TABLE IF NOT EXISTS contacts(
 id TEXT PRIMARY KEY, business TEXT, domain TEXT, email TEXT UNIQUE, source_url TEXT, found_at TEXT, opted_out INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS runs(
 id TEXT PRIMARY KEY, ran_at TEXT, status TEXT, categories_checked TEXT, new_signals INTEGER DEFAULT 0, note TEXT);
CREATE TABLE IF NOT EXISTS saved_filters(
 id TEXT PRIMARY KEY, name TEXT, filters_json TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
INSERT OR IGNORE INTO saved_filters(id,name,filters_json,created_at) VALUES
 ('sf-high','Hot Score 80+','{"search":"","categoryId":"all","subcategory":"all","rating":"all","date":"all","score":"80","sort":"score"}','2026-12-28T00:00:00Z'),
 ('sf-low-rating','Unhappy ≤ 3.5★','{"search":"","categoryId":"all","subcategory":"all","rating":"3.5","date":"all","score":"all","sort":"score"}','2026-12-28T00:00:00Z');
