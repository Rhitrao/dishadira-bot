-- Ticket 74: the tarot game's one paid plan, ₹111 every 30 days by Razorpay Subscriptions (UPI Autopay or card), until the person cancels.
-- tarot_subs: one row per subscription we start; sub_id is Razorpay's sub_ id. Each paid cycle adds one tarot_orders row (plan 'sub30',
--   link_id '<sub_id>#<cycle>', state PAID) and one tarot_passes row (ref the same), so the console's numbers and the access rules work
--   as for passes. Kept as a payment record when the tarot account is deleted (the subscription is cancelled first).
CREATE TABLE tarot_subs (
  id INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id),
  sub_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  short_url TEXT,
  current_end TEXT,
  paid_count INTEGER NOT NULL DEFAULT 0,
  cancelled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX tarot_subs_conv ON tarot_subs (conversation_id, created_at);
CREATE INDEX tarot_subs_open ON tarot_subs (status, updated_at);
-- Small settings the game keeps for itself: the Razorpay plan id it made (one per database, so test and live keep their own).
CREATE TABLE tarot_kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
