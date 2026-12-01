-- Ticket 80 (src/daycancel.ts): "Can't take calls today". One row per booking on a day the team cancelled, so each customer is told once
-- and her [Pick a new time] / [Refund instead] work once. Ids and states only, no text.
--   state: TOLD (the WhatsApp message went) | TO_CALL (her window was closed: listed for the team, a DAY_CANCEL_CALL item)
--          | MOVED (she picked a new time, free) | REFUNDED (refund started, or a package session returned)
CREATE TABLE day_cancels (
  id INTEGER PRIMARY KEY,
  ymd TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('CALL', 'SESSION')),
  booking_id INTEGER NOT NULL,
  conversation_id INTEGER NOT NULL REFERENCES conversations (id),
  state TEXT NOT NULL CHECK (state IN ('TOLD', 'TO_CALL', 'MOVED', 'REFUNDED')),
  member_id INTEGER,
  created_at TEXT NOT NULL,
  done_at TEXT,
  UNIQUE (kind, booking_id, ymd)
);
CREATE INDEX day_cancels_day ON day_cancels (ymd);
