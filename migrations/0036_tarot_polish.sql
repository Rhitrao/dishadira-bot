-- Tickets 83–84: the polish list. Counts only, no personal data, except the cancel reason a person chooses to give.
-- tarot_subs.cancel_reason: the optional answer to "What would have made it better?" after cancelling (one of four choices, plus up to
--   200 characters of their own words). Cleared when the person deletes their tarot account.
-- tarot_subs.reminded_cycle: the cycle whose "renews on …" WhatsApp note was sent (inside the 24-hour window only), so it goes once.
-- tarot_events: how many times a day the plan was shown (the card after a reading, the plan screen); for the owner's numbers.
ALTER TABLE tarot_subs ADD COLUMN cancel_reason TEXT;
ALTER TABLE tarot_subs ADD COLUMN reminded_cycle INTEGER NOT NULL DEFAULT 0;
CREATE TABLE tarot_events (day TEXT NOT NULL, what TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, what));
