-- Ticket 93: the daily card channel's posts, one per IST day, written ahead by the 5 am job (src/tarot/channelpost.ts). by: 'ai' (the
-- assistant wrote the body), 'rules' (built from the card library) or 'person' (edited on the console; never written over). No customer data.
CREATE TABLE IF NOT EXISTS channel_posts (
  day TEXT PRIMARY KEY,
  card_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  by TEXT NOT NULL DEFAULT 'rules',
  edited_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  posted_at TEXT
);
