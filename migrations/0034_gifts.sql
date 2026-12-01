-- Ticket 79 (src/gift.ts): a Karmic Clarity Call bought as a gift. One row per gift order.
--   buyer_conv: who paid; from_name: the first name they typed for the note (wiped with the buyer's name)
--   link_id: our Razorpay reference ("gf_" + 16); payment_id: Razorpay's pay_ id once paid
--   code: 8 characters, made when the payment is verified; single use; expires_at = paid_at + 90 days
--   used_by / used_at: the chat that sent "GIFT <code>"; intro_id: the call booked with it (its payment row records this gift's payment)
-- Kept as a payment record. Never in the export, emails or the digest.
CREATE TABLE gifts (
  id INTEGER PRIMARY KEY,
  buyer_conv INTEGER NOT NULL REFERENCES conversations (id),
  from_name TEXT,
  amount_paise INTEGER NOT NULL,
  link_id TEXT NOT NULL UNIQUE,
  url TEXT,
  payment_id TEXT,
  code TEXT UNIQUE,
  state TEXT NOT NULL DEFAULT 'CREATING' CHECK (state IN ('CREATING', 'PENDING', 'PAID', 'FAILED')),
  paid_at TEXT,
  expires_at TEXT,
  used_by INTEGER REFERENCES conversations (id),
  used_at TEXT,
  intro_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX gifts_buyer ON gifts (buyer_conv, created_at);
CREATE INDEX gifts_used ON gifts (used_by, intro_id);
CREATE INDEX gifts_open ON gifts (state, updated_at);
