-- Ticket 77 (CONTRACT v45): where each woman came from. The website and the ads pre-fill a first message such as "Book a call · web",
-- "Book a call · A1" or "TAROT · web"; the bot reads the trailing code (1 to 12 letters and digits, at least one letter) off the first
-- message of a conversation, keeps it here, and treats the rest of the message as before (src/warm.ts).
-- A code names a campaign or a page, never a person: it is not personal data, and like the ad fields (source_ad_id, ad_headline) it is not
-- wiped with the name. The owner sees "Came from: web" on Today, the calendar's day view and the person page, and a count by code.

-- The code of the latest conversation that carried one, and when (a later one replaces it: the code nearest the booking counts).
ALTER TABLE conversations ADD COLUMN source TEXT CHECK (source IS NULL OR length(source) BETWEEN 1 AND 12);
ALTER TABLE conversations ADD COLUMN source_at TEXT;

-- Copied onto a call or session when it is started, like the topic (ticket 52).
ALTER TABLE intros ADD COLUMN source TEXT CHECK (source IS NULL OR length(source) BETWEEN 1 AND 12);
ALTER TABLE sessions ADD COLUMN source TEXT CHECK (source IS NULL OR length(source) BETWEEN 1 AND 12);
