-- Ticket 91: the language the person wants their tarot explanations in: 'en' (English) or 'hi' (Hindi). Part of the profile, so it goes
-- with "Delete my details" and the account.
ALTER TABLE tarot_profiles ADD COLUMN lang TEXT NOT NULL DEFAULT 'en';
