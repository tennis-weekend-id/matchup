CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  prefs_json TEXT NOT NULL,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_uid
  ON push_subscriptions(uid);

CREATE TABLE IF NOT EXISTS scheduled_meets (
  meet_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  club_name TEXT NOT NULL,
  sport TEXT NOT NULL,
  date_str TEXT NOT NULL,
  start_hour INTEGER NOT NULL,
  duration_hours INTEGER NOT NULL,
  starts_at_ms INTEGER NOT NULL,
  status TEXT NOT NULL,
  host_id TEXT NOT NULL,
  participant_uids_json TEXT NOT NULL,
  reminded_24h INTEGER NOT NULL DEFAULT 0,
  reminded_1h INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scheduled_meets_status_start
  ON scheduled_meets(status, starts_at_ms);
