-- Ticket 78 (src/takeaway.ts): the takeaway after a Karmic Clarity Call, the day-3 check-in she agreed to, and the forward-to-a-friend
-- message. One row per call. The two lines are the practice's record, kept like the team's notes (owner and the call's practitioner only;
-- not wiped with the chat text; deleted by People -> Remove their data). Never in the export, the AI, emails, the digest or logs.
--   suggest: NONE | single_session | a catalogue service's key; its price and length as they were when the takeaway was sent
--   state: UNSENT (saved; WhatsApp's window was closed and the template isn't approved) | SENT | FAILED
--   checkin: NULL (not answered) | YES ("Yes, check in on me") | NO ("No thanks") | STOPPED (she wrote STOP)
--   checkin_state: NULL until the check-in is due; then SENDING -> SENT | FAILED | UNKNOWN, or SKIPPED (window closed, no template)
--   reply: her tap on the check-in: HELPED | NOT_YET | TALK (the first one counts)
CREATE TABLE takeaways (
  id INTEGER PRIMARY KEY,
  intro_id INTEGER NOT NULL UNIQUE REFERENCES intros (id),
  conversation_id INTEGER NOT NULL REFERENCES conversations (id),
  pattern TEXT NOT NULL,
  step TEXT NOT NULL,
  suggest TEXT NOT NULL DEFAULT 'NONE',
  suggest_paise INTEGER,
  suggest_minutes INTEGER,
  state TEXT NOT NULL CHECK (state IN ('UNSENT', 'SENT', 'FAILED')),
  author_id INTEGER,
  created_at TEXT NOT NULL,
  sent_at TEXT,
  checkin TEXT CHECK (checkin IN ('YES', 'NO', 'STOPPED')),
  checkin_at TEXT,
  checkin_state TEXT CHECK (checkin_state IN ('SENDING', 'SENT', 'FAILED', 'UNKNOWN', 'SKIPPED')),
  checkin_sent_at TEXT,
  reply TEXT CHECK (reply IN ('HELPED', 'NOT_YET', 'TALK')),
  reply_at TEXT,
  forward_at TEXT
);
CREATE INDEX takeaways_conv ON takeaways (conversation_id);
CREATE INDEX takeaways_checkin ON takeaways (checkin, checkin_state, checkin_at);
