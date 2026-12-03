-- Ticket 95: where the channel's readers came from, counts only (no number, no conversation): kind 'today' (asked "Today's card" in the
-- chat) or 'link' (opened /tarot from a post's link or /tarot/today; ref = ch-<day> or today-<day>).
CREATE TABLE IF NOT EXISTS channel_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS channel_events_at ON channel_events (at);
