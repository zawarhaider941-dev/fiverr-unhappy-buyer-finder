-- CommentRadar: public business website intelligence (OpenTechalyzer-inspired).
-- Store only details found on the business's own public website, with source URLs.
CREATE TABLE IF NOT EXISTS website_intel (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL,
  business TEXT,
  company_name TEXT,
  company_name_source TEXT,
  company_name_confidence INTEGER DEFAULT 0,
  description TEXT,
  emails_json TEXT NOT NULL DEFAULT '[]',
  phones_json TEXT NOT NULL DEFAULT '[]',
  whatsapp_json TEXT NOT NULL DEFAULT '[]',
  socials_json TEXT NOT NULL DEFAULT '[]',
  technologies_json TEXT NOT NULL DEFAULT '[]',
  source_pages_json TEXT NOT NULL DEFAULT '[]',
  scanned_at TEXT,
  owner_id TEXT NOT NULL DEFAULT 'owner',
  UNIQUE(owner_id, domain)
);
CREATE INDEX IF NOT EXISTS idx_website_intel_domain ON website_intel(owner_id, domain);
