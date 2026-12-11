PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS prospects (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  niche TEXT NOT NULL,
  state TEXT NOT NULL,
  municipality TEXT NOT NULL,
  neighborhood TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  source_kind TEXT NOT NULL CHECK (source_kind IN ('manual','business','licensed')),
  source_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (source_confirmed IN (0,1)),
  stage TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new','qualified','contacted','proposal','won','lost')),
  whatsapp_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (whatsapp_opt_in IN (0,1)),
  whatsapp_consent_note TEXT NOT NULL DEFAULT '',
  whatsapp_consent_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_prospects_region ON prospects(state, municipality, neighborhood);
CREATE INDEX IF NOT EXISTS idx_prospects_niche_stage ON prospects(niche, stage);
CREATE INDEX IF NOT EXISTS idx_prospects_updated ON prospects(updated_at);

CREATE TABLE IF NOT EXISTS prospect_drafts (
  id TEXT PRIMARY KEY,
  prospect_id TEXT NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  content_json TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  share_token_hash TEXT NOT NULL DEFAULT '',
  share_expires_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_prospect_drafts_prospect ON prospect_drafts(prospect_id, created_at);
CREATE INDEX IF NOT EXISTS idx_prospect_drafts_share ON prospect_drafts(share_token_hash, share_expires_at);

CREATE TABLE IF NOT EXISTS prospecting_insights (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL DEFAULT '',
  municipality TEXT NOT NULL DEFAULT '',
  niche TEXT NOT NULL DEFAULT '',
  sample_size INTEGER NOT NULL DEFAULT 0,
  insight_json TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS prospect_activity (
  id TEXT PRIMARY KEY,
  prospect_id TEXT NOT NULL REFERENCES prospects(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_prospect_activity_prospect ON prospect_activity(prospect_id, created_at);
