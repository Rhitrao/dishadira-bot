-- Ticket 86: "Something feels wrong with this reading". The person chooses a reason; the team then sees that reading's explanation
-- (not their question) on the owner's Payments screen, to fix how readings are written. Removed with the person's tarot account.
CREATE TABLE tarot_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  reading_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (reading_id)
);
