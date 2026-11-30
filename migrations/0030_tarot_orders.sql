-- Ticket 62: buying a tarot pass on the website through a Razorpay payment link.
-- tarot_orders: one row per pass someone starts to buy. link_id is our own reference ("tp_" and 16 letters), sent to Razorpay as the
--   link's reference_id, so a webhook or a status read finds the order. PAID adds one tarot_passes row (source razorpay, ref = link_id),
--   once. Orders are payment records: kept when the person deletes their tarot account (the pass itself goes); they hold no name or number.
CREATE TABLE tarot_orders (
  id INTEGER PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id),
  plan TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  link_id TEXT NOT NULL UNIQUE,
  url TEXT,
  state TEXT NOT NULL DEFAULT 'CREATING' CHECK (state IN ('CREATING', 'PENDING', 'PAID', 'FAILED')),
  payment_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX tarot_orders_conv ON tarot_orders (conversation_id, created_at);
CREATE INDEX tarot_orders_open ON tarot_orders (state, created_at);
