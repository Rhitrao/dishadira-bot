-- Ticket 108 (Just talk): a phone alert to Shantha (and the owner) when the bot passes a chat to her, when a person writes again while she
-- has it, and one reminder before WhatsApp's 24-hour window closes. push_outbox gets a fifth kind, MESSAGE (target talk:<conversation id>:<10-
-- minute slot> or talk:<conversation id>:late:<their last message time>). SQLite can't change a CHECK, so the table is copied as it was, with
-- the new kind allowed; nothing else changes.
CREATE TABLE push_outbox_new (
  id INTEGER PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members (id),
  kind TEXT NOT NULL CHECK (kind IN ('CALL', 'SESSION', 'PACKAGE', 'CREDIT_SESSION', 'MESSAGE')),
  target TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED')),
  due_at TEXT NOT NULL,
  held INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  claim TEXT,
  claimed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  sent_at TEXT,
  UNIQUE (target, member_id)
);
INSERT INTO push_outbox_new (id, member_id, kind, target, state, due_at, held, attempts, claim, claimed_at, created_at, updated_at, sent_at)
  SELECT id, member_id, kind, target, state, due_at, held, attempts, claim, claimed_at, created_at, updated_at, sent_at FROM push_outbox;
DROP TABLE push_outbox;
ALTER TABLE push_outbox_new RENAME TO push_outbox;
CREATE INDEX push_outbox_due ON push_outbox (state, due_at);
CREATE INDEX push_outbox_claim ON push_outbox (claim);
