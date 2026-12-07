-- Ticket 104: tarot readings with Shantha Rao, as two catalogue services the bot offers (src/offer.ts books them like any service: a day,
-- a time, a hold, a payment link, the confirmation, then the one question). Both are phone calls (audio only), paid first; the owner can
-- change the names, prices, lengths or turn them off in /app Settings → Services. The word READING lists them (src/tarot/readings.ts).
INSERT OR IGNORE INTO services (key, name_en, name_hi, pathway, minutes, price_paise, needs_call_first, daily_cap, active, public, sort, intake_en, intake_hi, screen) VALUES
  ('tarot_quick', 'Tarot reading, 15 min', 'टैरो रीडिंग, 15 मिनट', 'UNDERSTAND', 15, 29900, 0, 6, 1, 1, 30,
   'What would you like the cards to look at? A few words are enough; Shantha Rao reads them before the call.',
   'आप कार्ड से किस बारे में देखना चाहेंगी? कुछ शब्द काफ़ी हैं; शांता राव कॉल से पहले पढ़ लेंगी।', 0),
  ('tarot_full', 'Tarot reading, 30 min', 'टैरो रीडिंग, 30 मिनट', 'UNDERSTAND', 30, 59900, 0, 4, 1, 1, 31,
   'What would you like the cards to look at? A few words are enough; Shantha Rao reads them before the call.',
   'आप कार्ड से किस बारे में देखना चाहेंगी? कुछ शब्द काफ़ी हैं; शांता राव कॉल से पहले पढ़ लेंगी।', 0);
