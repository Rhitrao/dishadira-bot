-- Ticket 96: Disha Dira Daily, a person's own card each morning on WhatsApp. One row per person: state 'pay' (waiting for the first ₹49
-- autopay payment), 'on' or 'off'; via 'paid' (₹49 every 30 days, Razorpay subscription sub_id) or 'plan' (included in the ₹111 plan);
-- last_day = the IST day of the last card. Set to 'off' with "Delete my account".
CREATE TABLE IF NOT EXISTS tarot_daily (
  conversation_id INTEGER PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'off',
  via TEXT,
  sub_id TEXT,
  short_url TEXT,
  sub_status TEXT,
  paid_count INTEGER NOT NULL DEFAULT 0,
  current_end TEXT,
  started_at TEXT,
  stopped_at TEXT,
  last_day TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tarot_daily_sub ON tarot_daily (sub_id);
