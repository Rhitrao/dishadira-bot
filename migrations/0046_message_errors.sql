-- Ticket 110: why WhatsApp didn't deliver a message. Meta's error code and title, from its answer when it refuses a message at once or from
-- the "failed" delivery status it sends later (e.g. "131026 Message undeliverable"). Empty for every message that went through.
ALTER TABLE messages ADD COLUMN error TEXT;
