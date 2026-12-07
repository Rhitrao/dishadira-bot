-- Ticket 103: the Karmic Clarity Call booked now and paid after the call ("talk first, pay after"), while PAY_AFTER is "true".
-- 1 on a call booked that way: it is booked (state PAID) with no payment yet; the ₹99 link goes out after the call (src/payafter.ts).
ALTER TABLE intros ADD COLUMN pay_after INTEGER NOT NULL DEFAULT 0;
