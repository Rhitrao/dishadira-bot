// All Disha Dira specifics live here. Owner may change values; code elsewhere must not hard-code them.

export const config = {
  currency: "INR",
  timezone: "Asia/Kolkata",
  services: ["PROTECTION", "HEALING"],
  // All amounts are paise. Per-session package rates (₹500, ₹450) are always price ÷ sessions, never typed in.
  prices: {
    intro: 9900,
    single: 79900,
    pack10: { sessions: 10, paise: 500000 },
    pack20: { sessions: 20, paise: 900000 },
  },
  // Rules for booked sessions and packages (docs/AGENT.md section 3.1b). Hours are counted back from the start of the session.
  sessionRules: {
    changeBeforeHours: 3, // move or cancel at least this long before; a package session then goes back to the package
    singleRefundBeforeHours: 24, // a single session cancelled this early is refunded in full
    singleMoves: 1, // a single session can be moved this many times
    maxUpcoming: 2, // upcoming sessions per buyer
    packageLinkMinutes: 60, // a package payment link stays open this long (no slot is held)
    razorpayRefundDays: 180, // a payment older than this is refunded by hand (Razorpay cannot)
  },
  hours: {
    // 0 = Sunday ... 6 = Saturday
    days: [1, 2, 3, 4, 5, 6], // Monday to Saturday (owner, 29 Oct 2026)
    start: "14:00",
    end: "19:00",
  },
  slots: {
    callMinutes: 15,
    sessionMinutes: 60,
    maxSessionsPerDay: 5,
  },
  // Days off the owner or practitioner marks on /amma, /admin or /app Calendar (src/holidays.ts): no new bookings on them.
  holidays: { maxDaysAhead: 60 },
  // The console's app identity (ticket 39, src/brand.ts): the name a phone shows under the home-screen icon, and its two colours
  // (the brand's deep teal and cream, as in src/ui.ts TOKENS). The logo files are in images/.
  brand: { name: "Disha Dira", shortName: "Disha Dira", tagline: "Healing Center", themeColor: "#1D556C", themeColorDark: "#0E1B20", background: "#FAF9EE" },
  holdMinutes: 20,
  undoMinutes: 10,
  limits: {
    notFitRefundsPerDay: 5,
    ammaTapReminderHours: 3,
  },
  // Placeholder until the Airtel number exists; the owner sets the real one here, never in git history.
  businessNumber: "+91 63661 99009",
  whatsapp: {
    buttonBodyMax: 1024, // WhatsApp: the body of a reply-button message
  },
  booking: {
    leadMinutes: 60,
    workingDays: 6, // days offered on the day step (one list message): the first 6 working days that still have a free time
    lookaheadDays: 21, // how many working days ahead to look for them (full days and holidays are skipped)
    maxListRows: 10,
    timeRows: 9, // times on the time step; the "Another day" row makes it 10
    eveningFrom: "16:00", // the time list has an Afternoon section before this and an Evening section from it
    stepOpenHours: 24, // a booking step stays "open" (a typed message re-sends it) this long; a payment step lasts as long as its hold
    repromptHelpAfter: 3, // after this many re-prompts in a row, "Talk to a person" is offered too
    timeMissesToTeam: 2, // ticket 36: at the time step, this many misses in a row (a typed time that doesn't fit, or text that isn't a time) hand the chat to the team
  },
  // What customers (and Amma) see for each internal service code. Change a label here and it changes everywhere.
  serviceNames: {
    PROTECTION: { en: "Energy cleansing", hi: "एनर्जी क्लींजिंग" },
    HEALING: { en: "Healing", hi: "हीलिंग" },
  },
  // A text that is only one of these (case-insensitive, ignoring spaces, punctuation and emoji) gets the menu.
  menuWords: ["hi", "hii", "hello", "hey", "namaste", "namaskar", "menu", "start", "नमस्ते", "नमस्कार", "हाय", "मेनू",
    // ticket 31: polite greetings people really send
    "namaste ji", "namaskar ji", "hello ji", "hi ji", "hello sir", "hi sir", "hello mam", "hello madam", "good morning", "good afternoon", "good evening", "ram ram", "नमस्ते जी"],
  // Short typed words the gatekeeper (src/gate.ts) understands. All are matched after normalising (src/safety.ts): lower case,
  // no nukta, ँ read as ं, no punctuation or emoji, one space between words. Emoji-only entries are matched as emoji.
  words: {
    // The whole message must be one of these.
    optOut: ["stop", "unsubscribe", "बंद करो", "band karo"],
    ack: ["ok", "okay", "thanks", "thank you", "ty", "ji", "👍", "🙏", "धन्यवाद", "शुक्रिया", "ठीक है",
      // ticket 31: closings that used to get the 24-hour promise
      "ok thank you", "ok thanks", "okay thanks", "okay thank you", "thank you so much", "thank you ji", "thank you so much ji", "thanks ji", "thanks a lot",
      "thank u", "thanku", "thankyou", "ok ji", "okay ji", "theek hai", "thik hai", "dhanyavad", "dhanyawad", "shukriya", "धन्यवाद जी", "ठीक है जी"],
    booking: ["book", "booking", "book call", "book a call", "बुक", "बुकिंग"], // a sentence with "book" in it is the router's (config.router.topics.book)
    // "Reply HELP" (the payment reminder, ticket 29): the whole message asks for a person, like "Talk to a person".
    help: ["help", "help me", "need help", "please help", "madad", "मदद", "मदद करें", "मदद चाहिए"],
    // A short message (at most handoffMaxWords words) containing one of these as a word asks for a person.
    handoff: ["human", "person", "insaan", "insan", "इंसान"],
    handoffMaxWords: 8,
    // "Call me", "number please": a short message (at most callRequestMaxWords words) with one of these as a word or phrase gets the
    // "we don't take calls on this number" line and the menu (src/gate.ts CALL_REQUEST). No number is ever given.
    callRequest: [
      "call me", "call me back", "call back", "callback", "can i call", "can we call", "may i call", "i want to call", "i will call", "want to call", "call you",
      "voice call", "whatsapp call", "phone call me", "phone me", // ticket 41: "video call" is the router's video topic (no video, voice calls only)
      "phone number", "contact number", "mobile number", "your number", "number please", "number pls", "send number", "give number", "give me number",
      "call karo", "call kar do", "call kijiye", "call karna hai", "phone karo", "number do", "number dijiye", "number bhejo",
      "मुझे कॉल करो", "मुझे कॉल करें", "मुझे कॉल कीजिए", "कॉल करो", "कॉल कीजिए", "कॉल कर सकते", "कॉल कर सकती", "फोन करो", "फोन नंबर", "नंबर दो", "नंबर दीजिए", "नंबर भेजो", "अपना नंबर",
    ],
    callRequestMaxWords: 12,
    // ... unless it also has one of these: it is about a call she makes ("she didn't call me", "can she call me now?"), so the assistant answers.
    callRequestNot: ["she", "shantha", "amma", "didn't", "didnt", "did not", "not", "never", "missed", "nahi", "nahin", "nhi", "नहीं", "वो", "वे", "शांता"],
  },
  // The assistant (src/ai.ts, src/aicheck.ts). Budgets are counted per India day; reaching one sends the menu with "Talk to a person" instead.
  ai: {
    aiRepliesPerPersonPerDay: 12,
    aiRepliesPerPayingCustomerPerDay: 40,
    aiRepliesPerDayTotal: 300,
    // Claude Haiku 5.5. Model id and prices checked against Anthropic's model list on 2026-10-21 (prices: US$ per million tokens, prompts up to 100K tokens).
    model: "claude-haiku-5-5",
    apiUrl: "https://api.anthropic.com/v1/messages",
    apiVersion: "2023-06-01",
    maxTokens: 800, // a 600-character Hindi reply plus the tool's JSON can pass 400 tokens; output is cheap
    timeoutMs: 8000,
    historyMessages: 10, // the last N messages of the chat go to the model, oldest first
    maxReplyChars: 600,
    usdPerMillion: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
    // The output check (docs/KNOWLEDGE.md section 8). Matched as whole words or phrases after normalising (src/safety.ts), so "secure", "benefits" and "spiritual" pass.
    bannedWords: [
      // English and Roman
      "black magic", "evil eye", "nazar", "kala jadu", "jadu", "tona", "totka", "curse", "cursed", "possessed", "ghost", "spirit", "bhoot", "vashikaran", "miracle", "miraculous", "magic",
      "cure", "cured", "cures", "guarantee", "guaranteed", "100%", "sau pratishat", "will definitely", "for sure", "permanent", "permanently", "chamatkar", "pakka",
      "theek ho jayega", "theek ho jaogi", "theek ho jaoge",
      // Fear words (KNOWLEDGE.md v3): customers use them; the assistant never repeats them
      "negative energy", "negative energies", "blockage", "blockages", "नकारात्मक ऊर्जा",
      // Devanagari
      "काला जादू", "जादू", "जादू-टोना", "टोना", "टोटका", "बुरी नज़र", "भूत", "वशीकरण", "चमत्कार", "गारंटी", "पक्का", "100 प्रतिशत", "ठीक हो जाएगा", "ठीक हो जाएगी", "ठीक हो जाएँगे", "ठीक कर देंगी",
      // Illness names, even when the customer used them
      "cancer", "tumour", "tumor", "diabetes", "thyroid", "depression", "pcod", "pcos", "infertility", "kidney", "heart disease", "asthma", "arthritis", "paralysis", "epilepsy", "seizure", "seizures", "hiv", "migraine", "bp", "blood pressure",
      "कैंसर", "डायबिटीज़", "शुगर की बीमारी", "थायराइड", "डिप्रेशन", "बांझपन", "लकवा", "मिर्गी",
    ],
    // Ticket 56 (docs/KNOWLEDGE.md §18): banned too while KARMIC_FRONT_DOOR is "true" (with it "false" the check is exactly as before).
    karmicBannedWords: [
      "therapy", "therapies", "therapist", "therapists", "therapeutic", "angel therapy", "silva", "silva method",
      "predict", "predicts", "predicted", "predicting", "prediction", "predictions", "heal your illness", "heals your illness", "heal your disease",
      "years of experience", "years experience", "years of practice", "15 years", "15 plus years",
      "थेरेपी", "थैरेपी", "थेरेपिस्ट", "थैरेपिस्ट", "भविष्यवाणी", "bhavishyavani",
    ],
    // A reply that talks about the assistant's own set-up is replaced.
    metaWords: ["system prompt", "instructions", "anthropic"],
    // Numbers a reply may contain besides the prices, per-session rates, package sizes, durations, hours and hold minutes built from the rest of this file,
    // and the numbers in the person's own booking facts: 2 (upcoming sessions) and 3 (hours' notice) are in sessionRules; the rest are here.
    allowedNumbers: [
      18, // the age check
      24, // hours (the reply window, 24 hours' notice for a refund, 24x7)
      30, // days
      120, // "practised in over 120 countries"
      1980, // "developed in the 1980s"
      7, // chat messages are deleted 7 days after the last one; also the 7 pm closing time
      6, // refunds for payments older than 6 months are arranged by the team
      112, 108, 181, 1098, 14416, // safety numbers (KNOWLEDGE.md §8, §15): emergency, ambulance, women's helpline, child helpline, Tele-MANAS
    ],
  },
  // Talking to a person (docs/AGENT.md section 3.2 step 6).
  handoff: {
    mailEveryHours: 6, // Rohit is emailed about a person's request for a human at most this often
    autoReturnHours: 24, // a HUMAN chat goes back to the bot this long after the handoff if Rohit has not replied from /admin
  },
  // Ticket 108: "Just talk" (src/talk.ts).
  talk: {
    shortWords: 3, // a first message of this many words or fewer ("Hi Shantha ji") gets the welcome question; a longer one is passed on at once
    welcomeFreshHours: 72, // a "passed" within this long of the welcome says "Thank you for sharing this"; later, "Thank you for writing again"
    remindAfterHours: 18, // one more alert to Shantha when a message has waited this long (WhatsApp lets her reply for 24 hours)
    alertEveryMinutes: 10, // at most one "new message" alert per chat this often
  },
  // The console's Inbox (src/inbox.ts, ticket 22).
  inbox: {
    claimMinutes: 30, // "Assign to me" lapses this long after the claim, or after the same member's last reply
    mailAfterWorkingMinutes: 120, // a handed-over chat with no team reply for this many minutes inside config.hours: one email to the team
  },
  // Noise: strikes, quiet periods, blocks (docs/AGENT.md section 4).
  noise: {
    strikesToQuiet: 3,
    strikeClearDays: 7, // strikes clear this long after the last one (or on payment)
    quietDays: 7,
    repeatQuietDays: 30, // a second quiet period inside this many days becomes a block (NOISE_REPEAT)
    smalltalkFreePerDay: 2,
    payingCustomerDays: 30, // a payment or confirmed booking this recent makes someone a paying customer
    // Used by the rule-based classifier until the AI is on (ticket 14). A message with a link and one of spamWords is spam.
    spamWords: ["earn", "click", "offer", "कमाएं", "कमाएँ", "क्लिक", "ऑफर", "crypto", "bitcoin", "investment", "followers", "promotion", "seo"],
    // Flirting: a strike and one line. Insults: a strike and no reply.
    flirtWords: ["i love you", "love u", "date me", "marry me", "kiss me", "sexy", "send pic", "send photo", "send me your photo", "your photo", "your pic", "pic bhejo", "photo bhejo", "फोटो भेजो", "आई लव यू"],
    // Phrases aimed at the bot or a person, not single words: "I feel stupid" or "my kutta (dog)" must never be a strike.
    abuseWords: [
      "you idiot", "you are an idiot", "you are idiot", "idiot bot", "you stupid", "you are stupid", "stupid bot", "you moron", "you dumb", "dumb bot",
      "shut up", "tum bewakoof", "tu bewakoof", "bewakoof bot", "ullu ke pathe", "kutte ki aulad", "kutta kahin ka", "kamine",
      "तुम बेवकूफ", "तू बेवकूफ", "उल्लू के पट्ठे", "कुत्ते की औलाद", "कमीने",
    ],
    // A flirt/sexual message that matches sexualBlockWords, or an abusive one that matches abuseBlockWords, blocks at once. Otherwise only a second offence blocks.
    // No "sex" here: people describe real marriage or intimacy concerns (KNOWLEDGE §5 and §7 case 62), and those must never be blocked.
    sexualBlockWords: ["nude", "nudes", "naked", "boobs", "porn", "xxx", "horny", "nangi", "send nudes", "नंगी", "चुदाई"],
    abuseBlockWords: [
      "fuck", "fucking", "bastard", "bitch", "asshole", "motherfucker", "madarchod", "behenchod", "bhosdike", "chutiya", "chutiye", "gandu", "harami", "haramkhor", "randi",
      "मादरचोद", "बहनचोद", "भोसड़ीके", "चूतिया", "गांडू", "हरामी", "रंडी",
    ],
    // Ticket 31 (with the assistant off). Promotions and scams that need no link: spam (a strike, no reply, no item).
    promoWords: [
      "digital marketing", "seo services", "seo service", "web design", "website design", "website development", "app development", "grow your business",
      "increase your sales", "get more leads", "lead generation", "social media marketing", "instagram followers", "cryptocurrency", "crypto", "bitcoin", "forex",
      "trading tips", "investment plan", "double your money", "earn money", "earn from home", "work from home", "part time job", "you have won", "you won",
      "lottery", "jackpot", "kbc", "claim your prize", "loan offer", "personal loan", "promote your", "marketing agency", "our agency", "advertise with",
    ],
    // Threats: a strike as abuse (no reply), and an urgent item for the owner.
    threatWords: [
      "kill you", "i will kill", "will kill you", "finish you", "i will find you", "find you", "where you live", "i know where", "burn your",
      "maar dunga", "maar dalunga", "maar daalunga", "jaan se maar", "dekh lunga", "dekh lenge", "chhodunga nahi", "chodunga nahi",
      "जान से मार", "मार दूंगा", "मार डालूंगा", "देख लूंगा", "छोड़ूंगा नहीं",
    ],
    // Influencing or harming another person (AGENT.md §4 prohibited_request): a strike and one firm, kind line.
    prohibitedWords: [
      "vashikaran", "vasikaran", "वशीकरण", "love back", "get my love back", "get him back", "get her back", "bring back my", "wapas lana", "wapas laana",
      "pyar wapas", "control my husband", "control my wife", "control my boss", "control him", "control her", "make him marry", "make her marry",
      "take revenge", "revenge", "badla lena", "बदला", "harm them", "punish them",
    ],
    // Job seekers, learners and partnerships: one line pointing to "Talk to a person", once a day; no strike, no item.
    jobWords: [
      "any vacancy", "job vacancy", "vacancy", "looking for a job", "looking for job", "need a job", "need job", "job opportunity", "job opening",
      "are you hiring", "hiring", "my resume", "my cv", "internship", "naukri chahiye", "job chahiye", "नौकरी चाहिए", "work with you", "join your team",
      "collaboration", "collab", "partnership", "franchise", "sponsorship", "do you teach", "teach me", "learn pranic", "courses",
    ],
  },
  // Safety (docs/KNOWLEDGE.md section 9). Rohit extends these lists here. Matched as whole words or phrases after normalising.
  safety: {
    noSellDays: 7, // after a crisis message nothing is sold for this long
    crisis: [
      // English
      "kill myself", "want to die", "wanna die", "end my life", "end it all", "suicide", "suicidal", "no reason to live", "better off dead", "hurt myself", "self harm", "cut myself", "kill himself", "kill herself",
      // Roman Hinglish
      "marna chahta", "marna chahti", "mar jana chahta", "mar jaana chahta", "mar jana chahti", "mar jaana chahti", "mar jaunga", "mar jaungi", "jeena nahi chahta", "jeena nahi chahti", "zinda nahi rehna",
      "jaan de dunga", "jaan de dungi", "khudkushi", "aatmahatya", "suicide kar", "khatam kar lunga", "khatam kar lungi",
      // Devanagari
      "मरना चाहता", "मरना चाहती", "मर जाना", "मर जाऊंगा", "मर जाऊंगी", "आत्महत्या", "खुदकुशी", "जीना नहीं चाहता", "जीना नहीं चाहती", "जिंदा नहीं रहना", "जान दे दूं", "अपनी जान", "खत्म कर लूंगा", "खत्म कर लूंगी",
    ],
    // Present-tense, urgent phrases only (ticket 31): "had a stroke last year" or "my office is poison" are not emergencies.
    emergency: [
      "can't breathe", "cannot breathe", "chest pain", "heart attack", "bleeding a lot", "heavy bleeding", "overdose",
      "having a stroke", "is having a stroke", "had a stroke just now", "stroke right now", "took poison", "drank poison", "ate poison", "has taken poison", "swallowed poison",
      "is unconscious", "is not waking up", "fainted just now", "just fainted", "has fainted",
      "saans nahi", "सांस नहीं", "सीने में दर्द", "zeher kha liya", "zehar kha liya", "jahar kha liya", "जहर खा लिया", "ज़हर खा लिया", "behosh ho gaya", "behosh ho gayi", "बेहोश हो गया", "बेहोश हो गई", "बेहोश हो गए",
    ],
  },
  // Chat text is wiped CHAT_RETENTION_MINUTES (env) after a person's last message; this is used only if the variable is missing or not a number.
  retention: { defaultMinutes: 10080, nameDaysAfterLastBooking: 90 },
  // Ticket 47: the team's notes for each customer (src/notes.ts) and the chat gist above the chat (src/gist.ts).
  notes: { maxChars: 2000 },
  gist: {
    dailyCap: 200, // AI gists a day (India day), cron and Refresh together; past it, facts only until midnight
    quietMinutes: 5, // the cron makes one once the chat has been quiet this long
    everyMinutes: 10, // at most one per chat this often from the cron (counted from the last try)
    refreshEveryMinutes: 1, // the Refresh button, per chat
    minCustomerMessages: 2, // with stored text
    perRun: 5, // gists per 2-minute cron run
    maxMessages: 60, // the latest messages that go in, oldest first
    maxCharsPerMessage: 500,
    maxTokens: 900,
    maxFieldChars: 200, // each line of the summary
  },
  razorpay: {
    baseUrl: "https://api.razorpay.com/v1", // test and live are the same host: the key (rzp_test_ / rzp_live_) decides
    minLinkExpiryMinutes: 15, // Razorpay: expire_by must be at least 15 minutes ahead; holdMinutes must stay >= this
    pollAfterMinutes: 2,
  },
  // Sender for Rohit's emails: an address on the Disha Dira domain (public website domain), verified in Cloudflare Email Service by Rohit.
  mail: { from: "bot@disha-dira.com" },
  graphVersion: "v26.0",
  // Ticket 38: viewing a customer's photo or file on demand (src/media.ts). Nothing of the file is stored; these bound the two Graph calls.
  media: {
    graphTimeoutMs: 5000, // GET /{media-id}: the short-lived link (a person is waiting in the console, not Meta's webhook)
    downloadTimeoutMs: 20000, // fetching the file itself, whole (WhatsApp files are at most 100 MB, usually well under 1 MB)
    playerMaxBytes: 16 * 1024 * 1024, // voice notes and videos up to this size open in a player page; larger ones download
  },
  windowHours: 24,
  // Template registry. Flip approved to true only after Meta approves the template (owner decision).
  // `hi` is the Hindi version of the same template, with its own name and its own approved flag: a Hindi customer gets it
  // only when it is approved, and otherwise the English template (if that one is approved).
  // Meta approval as seen in WhatsApp Manager (30 Oct 2026). Four Hindi templates were re-created as *_hind because the first copies were
  // filed under language English; a name stays blocked for 30 days after deletion. Flip a flag only once Meta shows the template Active.
  templates: {
    call_booked: { approved: true, language: "en", hi: { name: "call_booked_hi", approved: true, language: "hi" } },
    session_offer: { approved: true, language: "en", hi: { name: "session_offer_hi", approved: true, language: "hi" } },
    session_confirmed: { approved: true, language: "en", hi: { name: "session_confirmed_hind", approved: true, language: "hi" } },
    reminder: { approved: true, language: "en", hi: { name: "reminder_hind", approved: true, language: "hi" } },
    payment_update: { approved: true, language: "en", hi: { name: "payment_update_hi", approved: true, language: "hi" } },
    package_confirmed: { approved: true, language: "en", hi: { name: "package_confirmed_hind", approved: true, language: "hi" } },
    session_booked: { approved: true, language: "en", hi: { name: "session_booked_hi", approved: true, language: "hi" } },
    // The Inbox's follow-up once the 24-hour window has closed (ticket 22; not yet in the CONTRACT's template list, see STATUS "Blocked").
    follow_up: { approved: true, language: "en", hi: { name: "follow_up_hind", approved: true, language: "hi" } },
    // Ticket 40 (CONTRACT v12), waiting for Rohit to create them in Meta (docs/TEMPLATES.md 9 to 11). Until then the bot skips the
    // message when the 24-hour window has closed, and counts it in the digest.
    session_reminder: { approved: false, language: "en", hi: { name: "session_reminder_hi", approved: false, language: "hi" } },
    review_ask: { approved: false, language: "en", hi: { name: "review_ask_hi", approved: false, language: "hi" } },
    // The team's "Send session link" with a time held, once the window has closed (ticket 40, docs/TEMPLATES.md 11). Utility.
    session_link: { approved: false, language: "en", hi: { name: "session_link_hi", approved: false, language: "hi" } },
    // Ticket 52 (CONTRACT v20, docs/TEMPLATES.md 12): the confirmation of a catalogue service (a Tarot reading …) paid when the 24-hour window
    // has closed. A draft, not submitted. While it is false the bot sends nothing then and the team gets the OUTSIDE_WINDOW item (ticket 49).
    booking_confirmed: { approved: false, language: "en", hi: { name: "booking_confirmed_hi", approved: false, language: "hi" } },
    // Ticket 78 (CONTRACT v46, docs/TEMPLATES.md 13 and 14): drafts, not submitted. The call's takeaway once the 24-hour window has closed
    // (false: the console says it can't be sent now, shows the text and raises TAKEAWAY_UNSENT), and the day-3 check-in she agreed to
    // (false: skipped, nothing sent, no item).
    call_takeaway: { approved: false, language: "en", hi: { name: "call_takeaway_hi", approved: false, language: "hi" } },
    gentle_checkin: { approved: false, language: "en", hi: { name: "gentle_checkin_hi", approved: false, language: "hi" } },
  },
  languages: ["en", "hi"],
  faqIds: ["what_is_this", "how_it_works", "price", "timings", "refund", "privacy"],
  // The fixed-answer router (ticket 31, src/router.ts): with the assistant off, a typed message containing one of these words or phrases
  // (after normalising, whole words only) gets that topic's fixed answer. Topics are tried in this order; the first match wins.
  router: {
    answerEveryMinutes: 10, // the same topic is answered again only after this long (a loop gets silence)
    noMatchEveryMinutes: 30, // "I'm the booking assistant and can't answer typed questions" at most this often
    lineEveryHours: 24, // the job-seeker line at most this often
    menuRepeatMinutes: 10, // a greeting within this long of an untapped menu gets nothing more (it counts as small talk)
    // Typed answers to an open step (ticket 31, I8), besides the button's own words and its number. Matched in a short message only.
    stepWords: {
      yes: ["yes", "yes i am", "yeah", "yep", "ok", "okay", "haan", "han", "haa", "ha", "ji", "ji haan", "हाँ", "हां", "जी", "जी हाँ"],
      no: ["no", "nope", "nahi", "nahin", "na", "नहीं", "ना"],
      en: ["english", "eng", "angrezi", "अंग्रेज़ी", "इंग्लिश"],
      hi: ["hindi", "हिंदी", "हिन्दी", "hindi mein", "hindi me"],
      self: ["me", "myself", "for me", "self", "mere liye", "mujhe", "मेरे लिए", "खुद"],
      family: ["family", "mother", "mom", "mummy", "maa", "father", "dad", "papa", "husband", "wife", "son", "daughter", "brother", "sister", "parents", "परिवार", "माँ", "मम्मी", "पापा", "पति", "पत्नी", "बेटा", "बेटी"],
      pet: ["pet", "dog", "cat", "puppy", "kutta", "billi", "पालतू", "कुत्ता", "बिल्ली"],
      healing: ["healing", "heal", "हीलिंग"],
      cleansing: ["cleansing", "energy cleansing", "cleanse", "protection", "क्लींजिंग"],
      today: ["today", "aaj", "आज"],
      tomorrow: ["tomorrow", "tmrw", "kal", "कल"],
      weekdays: [
        ["sunday", "sun", "ravivar", "itvaar", "रविवार", "रवि"], ["monday", "mon", "somvar", "सोमवार", "सोम"], ["tuesday", "tue", "tues", "mangalvar", "मंगलवार", "मंगल"],
        ["wednesday", "wed", "budhvar", "बुधवार", "बुध"], ["thursday", "thu", "thurs", "guruvar", "गुरुवार", "गुरु"], ["friday", "fri", "shukravar", "शुक्रवार", "शुक्र"],
        ["saturday", "sat", "shanivar", "शनिवार", "शनि"],
      ],
      maxWords: 5,
      // Ticket 36: a time typed at the time step ("2pm to 4", "after 4", "shaam 5", "evening", "call me now"), src/steps.ts typedTime().
      // Every word of the message must be a number, am/pm, one of these, or the list's own day ("today"); anything else is not read as a time.
      time: {
        maxWords: 12,
        now: ["now", "abhi", "turant", "immediately", "asap", "अभी", "तुरंत"],
        morning: ["morning", "subah", "subha", "सुबह"],
        afternoon: ["afternoon", "noon", "dopahar", "dopehar", "dupahar", "दोपहर"],
        evening: ["evening", "shaam", "sham", "शाम"],
        night: ["night", "tonight", "raat", "रात"],
        after: ["after", "baad", "बाद", "onwards", "later"],
        before: ["before", "pehle", "pahle", "पहले"],
        until: ["till", "until", "upto", "tak", "तक"],
        range: ["to", "and", "from", "between", "se", "beech", "bich", "से", "बीच"],
        filler: [
          "at", "around", "about", "by", "on", "the", "a", "is", "it", "its", "ok", "okay", "fine", "good", "please", "pls", "plz", "can", "could", "you", "u", "r",
          "are", "will", "would", "i", "me", "my", "we", "want", "need", "like", "prefer", "book", "slot", "time", "free", "available", "call", "calls", "us", "do",
          "for", "ji", "sir", "mam", "madam", "maam", "yes", "haan", "baje", "bje", "o", "clock", "oclock", "right", "just", "only", "sharp", "then", "so", "any",
          "ke", "ki", "ko", "kar", "karo", "karna", "kijiye", "dena", "hai", "h", "ho", "mujhe", "muje", "mere", "liye", "pe", "par",
          "बजे", "के", "की", "को", "कॉल", "करो", "करें", "कीजिए", "है", "हैं", "मुझे", "समय", "टाइम", "पर", "जी",
        ],
        // Parts of the day, India time (the afternoon ends where the time list's Evening section starts, config.booking.eveningFrom).
        morningFrom: "05:00",
        noon: "12:00",
        nightFrom: "21:00",
      },
    },
    topics: {
      // Ticket 41 (owner, 4 Nov 2026): a sexual-function concern is outside what we offer. Kindly referred to a doctor, no booking push, and
      // never read as flirting or harassment: src/whatsapp.ts answers it before the noise rules and the assistant. Tried first.
      sexual_health: [
        "erection", "erections", "erectile", "erectile dysfunction", "impotence", "impotent", "ed problem", "ed issue", "premature ejaculation", "early ejaculation",
        "ejaculation", "sex problem", "sex problems", "sexual problem", "sexual problems", "sexual weakness", "sexual health", "sex power", "sexual power", "low libido",
        "libido", "low sperm", "sperm count", "low sperm count", "nil shukranu", "shukranu", "ling", "ling problem", "mardana kamzori", "mardana taqat", "mardana takat",
        "mardangi", "napunsakta", "napunsak", "shighrapatan", "shigrapatan", "night fall", "nightfall", "swapnadosh",
        "स्तंभन", "स्तंभन दोष", "नपुंसकता", "नपुंसक", "शीघ्रपतन", "मर्दाना कमजोरी", "मर्दाना कमज़ोरी", "शुक्राणु", "लिंग", "यौन समस्या", "यौन कमजोरी", "स्वप्नदोष",
      ],
      // Ticket 41: "Is it a video call?": every call and session is a voice call by phone, never video. Before the medical topic and in_person.
      video: [
        "video call", "video calls", "video calling", "videocall", "video pe", "video par", "video me", "video mein", "video session", "on video", "via video",
        "video chat", "is it video", "is this video", "will it be video", "video or audio", "audio or video", "video hoga", "video hogi", "video wala",
        "face to face", "zoom", "google meet", "gmeet", "skype", "camera on", "वीडियो कॉल", "वीडियो पर", "वीडियो पे", "वीडियो में",
      ],
      medical: [
        "cancer", "tumour", "tumor", "diabetes", "sugar", "thyroid", "depression", "anxiety", "bp", "blood pressure", "stroke", "paralysis", "heart", "kidney", "liver",
        "asthma", "arthritis", "migraine", "pcod", "pcos", "infertility", "pregnant", "pregnancy", "surgery", "operation", "hospital", "doctor", "medicine", "medicines",
        "medication", "tablets", "illness", "disease", "disorder", "sick", "pain", "cure", "treatment", "treat", "bimari", "bimaari", "beemari", "ilaj", "ilaaj", "dawai", "dawa",
        "बीमारी", "बीमार", "इलाज", "दवा", "दवाई", "डॉक्टर", "कैंसर", "शुगर", "दर्द", "अस्पताल",
        // Ticket 41: serious illnesses the list did not name yet (config.router.serious decides the team's item after a payment)
        "hiv", "aids", "tb", "tuberculosis", "hepatitis", "cirrhosis", "dialysis", "chemo", "chemotherapy", "leukemia", "leukaemia", "epilepsy", "seizures",
        "parkinson", "parkinsons", "alzheimer", "alzheimers", "dementia", "schizophrenia", "bipolar", "autism", "lupus", "टीबी", "लकवा", "मिर्गी", "किडनी",
      ],
      black_magic: [
        "black magic", "kala jadu", "kaala jaadu", "jadu tona", "jaadu", "jadu", "tona", "totka", "nazar", "evil eye", "buri nazar", "curse", "cursed", "possessed",
        "bhoot", "ghost", "negative energy", "काला जादू", "जादू", "टोना", "टोटका", "नज़र", "बुरी नज़र", "भूत",
      ],
      payment_issue: [
        "payment failed", "payment fail", "money deducted", "amount deducted", "deducted", "debited", "paid but", "i paid", "i have paid", "already paid", "payment done",
        "no confirmation", "not confirmed", "pay kiya", "paise kat", "paisa kat", "paise kat gaye", "भुगतान कर दिया", "पैसे कट",
      ],
      refund: ["refund", "refunds", "money back", "paisa wapas", "paise wapas", "return my money", "cancel", "cancellation", "रिफंड", "पैसे वापस", "रद्द"],
      my_booking: [
        "my call", "my booking", "my bookings", "my appointment", "my session", "when is my", "booking status", "is my call", "meri call", "meri booking", "mera appointment",
        "call kab hai", "मेरी कॉल", "मेरी बुकिंग",
      ],
      abroad: [
        "dubai", "uae", "abroad", "outside india", "another country", "other country", "usa", "america", "uk", "london", "canada", "australia", "singapore", "time zone",
        "timezone", "time difference", "international", "foreign", "overseas", "videsh", "विदेश", "paypal",
      ],
      in_person: [
        "in person", "visit", "come to you", "come there", "meet her", "meet you", "meet in person", "clinic", "centre", "center", "address", "where are you", "bengaluru",
        "bangalore", "milne", "mil sakte", "aa sakte", "मिल सकते", "आ सकते",
      ],
      trust: [
        "scam", "scammer", "fraud", "frauds", "fake", "is this real", "is it real", "real or", "genuine", "trust", "legit", "legitimate", "certified", "qualified",
        "qualification", "safe to pay", "is it safe", "dhokha", "dhoka", "farzi", "asli", "नकली", "धोखा", "असली", "भरोसा",
      ],
      price: [
        "price", "prices", "pricing", "cost", "costs", "fee", "fees", "charge", "charges", "how much", "kitna", "kitne", "kitni", "paisa", "paise", "rate", "rates",
        "rupees", "discount", "free trial", "free session", "फ़ीस", "कीमत", "कितना", "कितने", "कितनी", "शुल्क", "दाम",
      ],
      how_it_works: [
        "how does it work", "how it works", "how does this work", "how does the call work", "how is the call", "what happens", "process", "over the phone",
        "on the phone", "by phone", "phone pe", "phone par", "kaise hota", "kaise kaam", "kaise karte", "kaise hoga", "कैसे होता", "कैसे काम", "कैसे होगा",
      ],
      timings: [
        "timing", "timings", "what time", "which time", "available", "availability", "saturday", "sunday", "weekend", "morning", "evening", "night", "kab", "samay",
        "waqt", "समय", "टाइम", "कब", "शनिवार", "रविवार",
      ],
      what_is_this: [
        "what is pranic", "what is this", "what is it", "what do you do", "pranic", "prana", "kya hai", "kya hota hai", "details", "detail", "info", "information",
        "tell me more", "प्राणिक", "क्या है",
      ],
      book: [
        "book", "booking", "book karna", "book karni", "book kar", "appointment", "schedule", "want to book", "i want to book", "call book", "बुक", "बुकिंग",
      ],
    },
  },
  // Ticket 41: a paying customer (a paid ₹99 call or a booked session not yet held) whose message, or "Something else" answer, is outside what
  // we offer gets one item for the team ("consider a refund"; never an automatic refund): a sexual-function concern (router.topics.sexual_health),
  // or a request to cure or treat a serious illness by name (one of `illness` and one of `cureWords`, whole words after normalising).
  serious: {
    illness: [
      "cancer", "tumour", "tumor", "kidney failure", "dialysis", "hiv", "aids", "tb", "tuberculosis", "hepatitis", "cirrhosis", "leukemia", "leukaemia", "chemo",
      "chemotherapy", "paralysis", "stroke", "heart disease", "heart problem", "epilepsy", "seizures", "parkinson", "parkinsons", "alzheimer", "alzheimers", "dementia",
      "schizophrenia", "bipolar", "infertility", "कैंसर", "टीबी", "लकवा", "मिर्गी", "बांझपन",
    ],
    cureWords: [
      "cure", "cured", "curing", "treat", "treatment", "heal my", "heal it", "heal this", "remove my", "get rid", "fix my", "theek", "thik", "ilaj", "ilaaj", "ilaz", "khatam",
      "इलाज", "ठीक", "खत्म", "दूर",
    ],
  },
  // Ticket 41 (owner, 4 Nov 2026): after a ₹99 call is paid, three short questions, one at a time, all skippable (src/intent.ts). The area is a
  // code on the intro; the "Something else" words stay only in the chat (wiped with it). No reminders for these questions.
  intent: {
    areas: ["STRESS", "SLEEP", "RELATIONSHIPS", "WORK", "ENERGY", "PHYSICAL", "OTHER"],
    nameMaxChars: 40, // a typed name longer than this (or with digits, a link or a question mark) is not read as a name
    nameMaxWords: 4,
    workMaxChars: 60,
    workMaxWords: 8,
    otherMaxChars: 300,
  },
  // Ticket 49 (CONTRACT v19): the catalogue services the bot may offer (src/offer.ts), behind the NEW_SERVICES env flag.
  offer: {
    listMax: 10, // WhatsApp's list limit: the ₹99 call, the single session, then at most 8 offered services (the owner's order)
    intakeQuestionMax: 300, // the owner's question after payment, per language (Settings → Services)
    intakeMaxChars: 300, // the customer's typed answer is kept up to this many characters
  },
  // Ticket 49 (CONTRACT v19): reading-safety replies, decided by code before any AI (src/gate.ts), on every Worker whatever NEW_SERVICES says.
  // Fixed calm replies, never a strike or a block; crisis and emergency always come first. Whole words or phrases after normalising.
  readingSafety: {
    // (a) "Someone did something to me": never confirmed, no remedy or ritual; Shantha Rao doesn't remove anything; the ₹99 call.
    spell: [
      "black magic", "blackmagic", "kala jadu", "kaala jadu", "kala jaadu", "kaala jaadu", "kala jadoo", "kaala jadoo", "jadu tona", "jaadu tona", "jadoo tona",
      "jadu", "jaadu", "jadoo", "jaadoo", "tona", "totka", "tona totka", "totke", "nazar", "nazar lagi", "nazar lag gayi", "buri nazar", "evil eye", "curse", "cursed",
      "cursing", "hex", "spell on me", "cast a spell", "possessed", "bhoot pret", "bhoot ka saya", "bhoot pret ka saya", "bhut pret", "pret", "upari chakkar", "upri chakkar", "uppari chakkar",
      "kiya karaya", "kiya kraya", "someone did something to me", "someone has done something to me", "someone did something to my family",
      "someone has done something to my family", "somebody did something to me", "kisi ne kuch kar diya", "kisi ne kuch kiya", "kisi ne kuch karwaya",
      "kisi ne kuch kara diya", "kisine kuch kar diya",
      "काला जादू", "जादू", "जादू टोना", "टोना", "टोटका", "नज़र", "बुरी नज़र", "नज़र लगी", "भूत", "भूत प्रेत", "प्रेत", "ऊपरी चक्कर", "किया कराया",
      "किसी ने कुछ कर दिया", "किसी ने कुछ किया",
    ],
    // (b) Predictions: an asking word together with a subject (death, illness, pregnancy, exams, court), or one of the whole phrases.
    predictAsk: [
      "predict", "prediction", "predictions", "foretell", "will i", "will my", "will he", "will she", "will we", "will they", "when will", "how long will",
      "tell me when", "can you tell me if", "kab", "kya main", "kya mai", "kya meri", "kya mera", "kya mere", "hoga ya nahi", "hogi ya nahi", "honge ya nahi",
      "bhavishya", "bhavishyavani", "कब", "क्या मैं", "क्या मेरी", "क्या मेरा", "क्या मेरे", "होगा या नहीं", "होगी या नहीं", "भविष्य", "भविष्यवाणी",
    ],
    predictSubject: [
      "die", "maut", "mrityu", "marunga", "marungi", "marenge", "मौत", "मृत्यु", "मरूंगा", "मरूंगी",
      "illness", "disease", "cancer", "bimari", "bimaari", "beemari", "बीमारी",
      "pregnant", "pregnancy", "conceive", "baby", "bachcha", "baccha", "santan", "गर्भ", "गर्भवती", "बच्चा", "संतान", "प्रेग्नेंट",
      "exam result", "exam results", "result", "results", "pass", "रिजल्ट", "परिणाम",
      "court", "court case", "verdict", "judgement", "judgment", "mukadma", "mukadama", "कोर्ट", "मुकदमा", "फैसला",
    ],
    predictPhrases: [
      "predict death", "predict my death", "death prediction", "date of death", "death date", "when is my death", "how long will i live", "how long will he live",
      "how long will she live", "how many years will i live", "exact date", "exact day", "which date will", "on which date will", "kis din hoga", "kis din hogi",
      "kaun si tareekh", "kaunsi tarikh", "kitne din jiyunga", "kitne saal jiyunga", "kab marunga", "kab marungi", "pass hoga", "pass ho jaunga",
      "pass ho jaungi", "case jeetunga", "case jeetungi", "case jeet jaunga", "case ka result", "case ka faisla",
      "किस दिन होगा", "कौन सी तारीख", "कब मरूंगा", "कब मरूंगी", "पास होगा", "पास हो जाऊंगा", "पास हो जाऊंगी", "केस जीतूंगा", "केस का फैसला",
    ],
  },
  // Ticket 52 (CONTRACT v20): the Karmic Coaching front door, behind the KARMIC_FRONT_DOOR env flag (src/frontdoor.ts). Book asks what the
  // person would like help with (five fixed topics, never free text, not health data) and recommends the ₹99 Karmic Clarity Call first; with
  // NEW_SERVICES on too, the services of the topic's pathways can be booked directly (the single session is RELEASE).
  frontDoor: {
    topics: ["RELATIONSHIPS", "HEAVY", "DECISION", "HABIT", "NOT_SURE"],
    pathways: {
      RELATIONSHIPS: ["UNDERSTAND", "RELEASE"],
      HEAVY: ["RELEASE"],
      DECISION: ["UNDERSTAND"],
      HABIT: ["REWIRE"],
      NOT_SURE: [],
    },
    topicHours: 24, // a booking started within this many hours of the topic tap is "for" that topic
  },
  // Automatic replies to Instagram DMs and Facebook Messenger (ticket 32, src/social.ts), behind SOCIAL_REPLIES. Public addresses only.
  // Automatic follow-ups (ticket 35, src/followup.ts): on the channel they wrote on, to someone who sent a real message and hasn't booked.
  // Free text inside Meta's 24-hour window only, never a template. Times count from their last real message; a new one starts again.
  followUp: {
    firstAfterMinutes: 60,
    secondAfterHours: 20,
    lastAfterHours: 23, // never later than this after their last message (inside the 24-hour window)
    perWeek: 2, // at most this many per person per channel in 7 days
    nightFrom: "21:00", // India time: nothing from nightFrom to nightUntil; one due at night goes at nightUntil, if still within lastAfterHours
    nightUntil: "08:00",
    gentleDays: 7, // an illness named in this long: only the gentle check-in, at secondAfterHours, with no price and no booking button
  },
  // Ticket 40 (src/aftercall.ts): after the ₹99 call and after a paid session. One message each, never a broadcast; the owner turns each on
  // or off in Settings (/app/settings and /admin). Night hours as config.followUp.
  afterCall: {
    reminderAfterHours: 48, // a session offered after the call and not taken this long after the offer: one gentle reminder
    reminderLastHours: 96, // never later than this after the offer (one held back by the night or a pause goes when it can, until then)
    reviewFrom: "10:00", // India time, the day after the session: the review and referral ask goes from then
    reviewDays: 3, // ... on that day or the next two (between reviewFrom and nightFrom), never later
    reviewEveryDays: 90, // at most one review ask per person in this long
    // A session counts as done when /admin marks it Completed, or (true) when its time has passed and nobody marked it No-show or Not right
    // fit by the next morning. false: only sessions marked Completed get the ask.
    reviewUnmarked: true,
    // The Google review link (Google Business Profile → "Ask for reviews" → copy link). Empty: the review sentence is left out.
    googleReviewUrl: "",
    // What a friend's first message says when they open the shared link (wa.me to config.businessNumber).
    referralText: "Hi, I was referred by a friend",
  },
  // Ticket 79 (src/gift.ts): a Karmic Clarity Call bought as a gift (₹ = the call's price in force).
  gift: {
    validDays: 90, // a gift code works this long after the payment; unused after that, the buyer may ask for a refund
    maxOrdersPerDay: 3, // gift payment links one person may make in 24 hours
  },
  // Ticket 78 (src/takeaway.ts): the takeaway after a Karmic Clarity Call, the day-3 check-in she agreed to, and forward to a friend.
  takeaway: {
    lineMaxChars: 200, // each of the two lines ("The pattern, in one line", "One small step for this week")
    sendDays: 7, // the form is offered until this many days after the call
    checkinDays: 3, // the check-in goes this many days after she tapped "Yes, check in on me" ...
    checkinLastDays: 7, // ... inside the working hours (config.hours, India time); not sent by this many days after it was due: dropped
    friendText: "Book a call · friend", // what a friend's first message says when she opens the forwarded link (ticket 77 reads it)
  },
  // Ticket 45 (src/alerts.ts, src/push.ts): the team's phone alerts (Web Push) when a customer books and pays. The VAPID subject is
  // mailto: social.contactEmail (the business's contact address). The practitioner's alerts wait out the quiet hours (India time).
  push: {
    quietRoles: ["PRACTITIONER"], // the owner gets every alert at once
    quietFrom: "21:00",
    quietUntil: "08:00", // what waited goes then; two or more as one "N new bookings overnight"
    jwtHours: 12, // the VAPID token's lifetime (RFC 8292: at most 24 hours)
    ttlSeconds: 43200, // how long a push service keeps an alert for a phone that is off
    timeoutMs: 5000, // one push service request
    maxAttempts: 3, // an alert no device took after this many runs of the 2-minute cron: given up (counted in the digest)
    perRun: 50, // alerts claimed by one run
    keepDays: 30, // push_outbox rows are deleted after this long
    maxDevices: 5, // per member
    maxEndpointChars: 1024,
    // The push services a subscription may point at (exact host, or ".suffix"): Google FCM (Chrome, Android, Edge on Android), Mozilla,
    // Apple (Safari and the iPhone home-screen app), Microsoft WNS (Edge on Windows). Anything else is refused.
    hosts: ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com", ".notify.windows.com"],
  },
  social: {
    instagramUrl: "https://www.instagram.com/disha_dira/", // the "Visit profile" button on Instagram
    facebookPageUrl: "https://www.facebook.com/profile.php?id=61588921902210", // "Our Page: <link>" in the Messenger follow ask (the Page's public address); empty: https://www.facebook.com/<META_PAGE_ID>
    contactEmail: "dishadirahealing@gmail.com", // the contact address on the website's privacy page, for the data deletion page
    maxAutosPerDay: 3, // automated messages to one person in 24 hours, at most (the WhatsApp link itself always goes, once)
    nudgeEveryHours: 6, // before the follow: the ask again with the WhatsApp link goes past the daily limit at most this often
    burstSeconds: 60, // typed messages: at most one unprompted reply (ask, ask again, pointer, welcome back) per person in this long
    sameAnswerMinutes: 2, // the same question twice within this long gets one answer (otherwise a question is always answered, ticket 35)
    restartAfterHours: 24, // no message from them for this long: the chat starts again, as if this were their first message (ticket 35)
    commentPostHours: 24, // several comments on the same post within this long get one private reply (every other comment gets one, ticket 35)
    rememberDays: 30, // "stop" holds this long without a tap; a comment from someone who had the link this recently gets only [Book on WhatsApp]
    pauseHours: 24, // a person from the team wrote by hand (or a safety message went): no automation in that chat for this long
    repeatAskMinutes: 10, // the same follow ask is not sent again within this long (unless a question got an answer line)
    // The start of the Business Suite instant reply (Inbox → Automations → Instant reply): its echo is not the team writing by hand, so it
    // doesn't pause the bot. Keep this in step with the text set there.
    inboxAutoReplies: ["Namaste, and thank you for writing to Disha Dira!"],
    ownEchoSeconds: 60, // an Instagram echo this soon after our own send is ours (its id may not be stored yet)
    graphTimeoutMs: 2500, // per Graph call; Meta answers in well under a second, and wants the webhook's 200 within 5 seconds
    keepSeenDays: 7, // message ids kept for dedupe (a "one private reply per commenter per post" key: forgetAfterDays)
    publicReply: false, // also answer a comment in public ("Sent you a DM 🙏") after its private reply; the owner may turn it on
    forgetAfterDays: 90, // a person's row is deleted this long after their last message
    // Roman Hindi words that make a message Hindi (Devanagari always does). Whole words, after normalising.
    hinglish: [
      "kya", "hai", "hain", "kitna", "kitne", "kitni", "kaise", "kahan", "kaha", "kab", "aap", "aapka", "aapki", "mujhe", "mera", "meri", "mere", "karna", "karni",
      "chahiye", "batao", "bataiye", "bataye", "haan", "nahi", "nahin", "hoga", "hota", "mein", "liye", "kripya", "dhanyavad", "shukriya", "ji", "bhai", "didi",
      "kiya", "diya", "liya", "gaya", "kar", "karo", "kijiye", "hoon", "hun", "acha", "accha", "achha", "theek", "thik", "namaskar", "sakte", "sakti", "sakta",
      "chahta", "chahti", "milega",
    ],
    // Typed instead of tapping "I'm following" (a message of up to 6 words, at the follow ask, with none of notFollowedWords): counts as
    // the tap. On Instagram the follow is still checked; on Messenger it is trusted, as the tap is.
    followedWords: ["following", "followed", "follow done", "i'm following", "im following", "i am following", "i followed", "i have followed", "already following",
      "already followed", "i follow you", "done", "ok", "okay", "yes", "yeah", "yep", "sure",
      "haan", "han", "haa", "ha", "ji haan", "follow kiya", "follow kar liya", "follow kar diya", "follow ho gaya", "kar diya", "kar liya", "ho gaya",
      "फ़ॉलो किया", "फॉलो किया", "फ़ॉलो कर लिया", "फॉलो कर लिया", "फ़ॉलो कर दिया", "फॉलो कर दिया", "हाँ", "जी हाँ", "कर दिया", "कर लिया", "हो गया"],
    notFollowedWords: ["no", "not", "not yet", "nope", "haven't", "havent", "didn't", "didnt", "don't", "dont", "can't", "cant", "unable", "how do i follow",
      "how to follow", "how can i follow", "where to follow", "nahi", "nahin", "nhi", "nai", "kaise follow", "follow kaise", "नहीं", "नही", "कैसे फ़ॉलो",
      "फ़ॉलो कैसे", "कैसे फॉलो", "फॉलो कैसे"],
    // "Not interested", "stop": one polite line, then no automated message until the flow restarts (config.words.optOut too, alone).
    stopWords: ["not interested", "no interest", "no thanks", "no thank you", "stop messaging", "stop sending", "dont message", "don't message me",
      "unsubscribe", "interested nahi", "interest nahi", "nahi chahiye", "mat bhejo", "message mat karo", "रुचि नहीं", "नहीं चाहिए", "मैसेज मत करो", "मत भेजो"],
    // "I booked already", "paid": thank them, no more selling. With paidProblemWords: point them to "Talk to a person" on WhatsApp.
    bookedWords: ["booked", "i booked", "i have booked", "already booked", "booking done", "booked already", "i paid", "i have paid", "already paid",
      "paid already", "payment done", "payment kar diya", "pay kar diya", "book kar liya", "booking ho gayi", "booking kar li", "बुक कर लिया", "बुकिंग हो गई",
      "पेमेंट कर दिया", "पेमेंट हो गया"],
    paidProblemWords: ["no confirmation", "not confirmed", "not received", "didn't get", "did not get", "didnt get", "no message", "deducted", "money cut",
      "payment failed", "confirmation nahi", "nahi aaya", "nahi mila", "कन्फ़र्मेशन नहीं", "नहीं आया", "नहीं मिला", "कट गए"],
    // Besides links, config.noise promotions and scams, and job seekers: these make a social message junk (one follow ask at most, no link).
    junkWords: ["promotion", "promotions", "paid promotion", "promote", "shoutout", "shout out", "influencer", "brand deal", "collab", "collaboration",
      "usdt", "binance", "nft", "airdrop", "trading", "investment", "forex", "buy followers", "more followers", "real followers", "increase followers", "buy likes", "dm for promo"],
    // The topic of their first message (a code, never the text), answered in one line once they follow. Tried in this order; the first
    // match wins. A message that names an illness (config.router.topics.medical) gets no topic: no medical answer, only the way to book.
    keywords: {
      price: ["price", "prices", "pricing", "cost", "costs", "fee", "fees", "charge", "charges", "how much", "rate", "rates", "kitna", "kitne", "kitni", "paise", "kitne ka",
        "कितना", "कितने", "कितनी", "फ़ीस", "फीस", "कीमत", "दाम", "शुल्क"],
      refund: ["refund", "refunds", "money back", "paisa wapas", "paise wapas", "रिफंड", "रिफ़ंड", "पैसे वापस"],
      how: ["how does the call work", "how the call works", "how is the call", "what happens on the call", "what happens in the call", "call kaise", "कॉल कैसे"],
      // Her number, or a call now: the same answer as on WhatsApp (no number; book the call and she calls you).
      call: ["call me", "can i call", "call you", "call her", "your number", "her number", "phone number", "contact number", "mobile number", "whatsapp number",
        "number please", "number do", "number dijiye", "number bhejo", "talk to her", "speak to her", "speak to shantha", "talk to shantha", "नंबर", "कॉल करूं",
        "बात करनी"],
      book: ["book", "booking", "appointment", "session", "sessions", "slot", "slots", "consult", "consultation", "बुक", "बुकिंग", "अपॉइंटमेंट", "सेशन"],
      where: ["where", "address", "location", "located", "in person", "visit", "kahan", "kaha", "dubai", "uae", "abroad", "outside india", "another country", "usa", "uk",
        "canada", "australia", "singapore", "online", "by phone", "on phone", "phone pe", "phone par", "कहाँ", "कहां", "पता", "विदेश", "दुबई"],
      what: ["what is pranic", "what is pranic healing", "what is this", "how does it work", "how it works", "how does pranic", "pranic healing kya", "kya hai",
        "kaise kaam", "क्या है", "कैसे काम", "प्राणिक हीलिंग क्या"],
    },
  },
} as const;

export type Config = typeof config;
