CREATE TABLE IF NOT EXISTS tracking_sessions (
  id TEXT PRIMARY KEY,
  owner_hash TEXT NOT NULL UNIQUE CHECK (length(owner_hash) = 64),
  viewer_hash TEXT NOT NULL UNIQUE CHECK (length(viewer_hash) = 64),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'ended')),
  latitude REAL CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude REAL CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  accuracy REAL CHECK (accuracy IS NULL OR accuracy BETWEEN 0 AND 100000),
  created_at INTEGER NOT NULL,
  updated_at INTEGER,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS tracking_sessions_expiry_idx
  ON tracking_sessions (expires_at);
