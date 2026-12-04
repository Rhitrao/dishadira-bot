// Builds docs/COPY.md from src/copy.ts, so the review document can never drift from what the bot sends.
// test/copy.test.ts fails when the file is out of date; regenerate it with:  UPDATE_COPY_DOC=1 npx vitest run test/copy.test.ts
import { allCopy, karmicCopy, type Copy, type Lang } from "../src/copy";

type Entry = [path: string, where: string];

const sample: Record<string, (c: Copy, lang: Lang) => string> = {
  timesFor: (c) => c.timesFor("{day}"),
  sessionTimesFor: (c) => c.sessionTimesFor("{day}"),
  callAlreadyBooked: (c) => c.callAlreadyBooked("{day}", "{time}"),
  payBody: (c) => c.payBody("{day}", "{time}", "{until}", "{link}"),
  confirmed: (c, lang) => c.confirmed("{day}", "{time}", lang),
  sessionPayBody: (c) => c.sessionPayBody("{day}", "{time}", "{until}", "{link}"),
  sessionConfirmed: (c) => c.sessionConfirmed("{day}", "{time}"),
  rescheduled: (c) => c.rescheduled("{day}", "{time}"),
  reminderCall: (c) => c.reminderCall("{day}", "{time}"),
  reminderSession: (c) => c.reminderSession("{day}", "{time}"),
  alreadyBookedStart: (c) => c.alreadyBookedStart("{day}", "{time}"),
  reprompt: (c) => c.reprompt("{hint}"),
  timeNoneThen: (c) => c.timeNoneThen("{day}"),
  packPayBody: (c) => c.packPayBody(10, "{price}", "{until}", "{link}"),
  payNudge: (c) => c.payNudge("{until}", "{link}"),
  packPayLabel: (c) => c.packPayLabel("{price}"),
  packConfirmed: (c) => c.packConfirmed(10),
  creditBooked: (c) => c.creditBooked("{day}", "{time}", 9),
  callerLine: (c) => c.callerLine("{number}"),
  creditsLeft: (c) => c.creditsLeft(9),
  myBookingsBody: (c) => c.myBookingsBody("{list}", 9),
  myBookingsNoPack: (c) => c.myBookingsNoPack("{list}"),
  bookingItem: (c) => c.bookingItem("{call or session}", "{day}", "{time}"),
  sessionActions: (c) => c.sessionActions("{day}", "{time}"),
  moved: (c) => c.moved("{day}", "{time}"),
  cancelledCredit: (c) => c.cancelledCredit(9),
  notFitRefundSession: (c) => c.notFitRefundSession("{amount}"),
  packRefunded: (c) => c.packRefunded("{amount}"),
  stillHeld: (c) => c.stillHeld("{day}", "{time}", "{until}", "{link}"),
  dupRefund: (c) => c.dupRefund("{amount}"),
  dupKeeps: (c) => c.dupKeeps("{day}", "{time}"),
  latePaidTaken: (c) => c.latePaidTaken("{amount}"),
  reviewAsk: (c) => c.reviewAsk("{Google review link}", "{WhatsApp link}"),
  intentName: (c) => `${c.intentName("{WhatsApp name}")} — with no WhatsApp name: ${c.intentName(null)}`,
  btnUseName: (c) => c.btnUseName("{name}"),
  offerRowDesc: (c) => `${c.offerRowDesc(30, "{price}", false)} — only after the first call: ${c.offerRowDesc(30, "{price}", true)}`,
  offerCallFirst: (c) => c.offerCallFirst("{name}"),
  screenToCall: (c) => c.screenToCall("{name}"),
  serviceTimesFor: (c) => c.serviceTimesFor("{name}", 30, "{day}"),
  rowService: (c) => c.rowService(30),
  servicePayLabel: (c) => c.servicePayLabel("{price}"),
  servicePayBody: (c) => c.servicePayBody("{name}", c.servicePayLabel("{price}"), "{day}", "{time}", "{until}", "{link}"),
  serviceConfirmed: (c) => c.serviceConfirmed("{name}", "{day}", "{time}"),
  reminderService: (c) => c.reminderService("{name}", "{day}", "{time}"),
  intakeAsk: (c) => c.intakeAsk("{question}"),
};

// `karmic`: the section shows the words while KARMIC_FRONT_DOOR is "true" (ticket 52), from karmicCopy.
const sections: { title: string; intro?: string; entries: Entry[]; karmic?: boolean }[] = [
  {
    title: "1. First message and menu",
    intro: "What a customer sees first. The greeting is one message in both languages, followed by two buttons: English and हिंदी.",
    entries: [
      ["greeting", "Greeting (then the buttons English / हिंदी)"],
      ["chooseLanguage", "Language buttons again, after \"Change language\""],
      ["menuBody", "Menu question"],
      ["btnBook", "Menu button 1 (max 20 letters)"],
      ["btnPackages", "Menu button 2 (max 20 letters)"],
      ["btnHelp", "Menu button 3 (max 20 letters)"],
      ["btnPerson", "\"Talk to a person\" (a row in the Help list; also a button in the fallback menu and while nothing may be sold) (max 20 letters)"],
      ["handoffAck", "After \"Talk to a person\""],
      ["humanWaitAck", "The first message typed while a person from the team has the chat (once per handoff)"],
      ["bookSoon", "Shown instead of booking while booking is closed"],
      ["askPrompt", "An old \"Ask a question\" button still in an older chat"],
      ["ack", "A typed message the bot has no fixed answer for (at most once every 30 minutes; with Book, Help and Talk to a person). Also a question in the very first message, after the language tap"],
      ["mediaNotice", "A voice note, photo, video, sticker, file, location or contact from someone with no booking (first one each day)"],
      ["mediaNoticeCustomer", "The same, from someone with a held time, a payment in progress or a booking"],
    ],
  },
  {
    title: "2. Help list",
    intro: "The list behind \"Help\": the six answers, then My bookings, Talk to a person and Change language (nine rows).",
    entries: [
      ["helpListBody", "List heading"],
      ["faqButton", "List button (max 20 letters)"],
      ["rowMyBookings", "Row: My bookings (max 24 letters)"],
      ["changeLanguageRow", "Row: Change language (max 24 letters)"],
      ...(["what_is_this", "how_it_works", "price", "timings", "refund", "privacy"] as const).flatMap((id): Entry[] => [
        [`faqTitles.${id}`, `Topic title "${id}" (max 24 letters)`],
        [`faqAnswers.${id}`, `Answer "${id}"`],
      ]),
    ],
  },
  {
    title: "3. Booking the first call",
    intro: "The steps before the payment: age check (once per person), service, who it is for, day, time, then pay. Words in {curly brackets} are filled in automatically.",
    entries: [
      ["ageCheck", "Age question (once per person)"],
      ["btnYes", "Age button (max 20 letters)"],
      ["btnNo", "Age button (max 20 letters)"],
      ["ageNo", "After \"No\""],
      ["chooseService", "Which service?"],
      ["btnHealing", "Service button (max 20 letters)"],
      ["btnCleansing", "Service button (max 20 letters); the name comes from config.serviceNames"],
      ["whoFor", "Who is it for?"],
      ["btnMe", "Button (max 20 letters)"],
      ["btnFamily", "Button (max 20 letters)"],
      ["btnPet", "Button (max 20 letters)"],
      ["chooseDay", "Which day? One list with up to 6 days that still have a free time (row titles e.g. \"Wed, 21 Oct\" / \"बुध, 21 अक्टूबर\"); holidays are left out"],
      ["listButtonDays", "Day list: button (max 20 letters)"],
      ["rowDayBoth", "Day list: line under a day with afternoon and evening times (max 72 letters)"],
      ["rowDayAfternoon", "Day list: line under a day with afternoon times only (max 72 letters)"],
      ["rowDayEvening", "Day list: line under a day with evening times only (max 72 letters)"],
      ["timesFor", "Time list: message"],
      ["listButtonTimes", "Time list: button (max 20 letters)"],
      ["sectionAfternoon", "Time list: section before 4 pm (max 24 letters)"],
      ["sectionEvening", "Time list: section from 4 pm (max 24 letters)"],
      ["rowCall", "Time list: line under each time (max 72 letters)"],
      ["anotherDay", "Time list: last row, shows the days again (max 24 letters)"],
      ["noSlots", "No call times free"],
      ["slotTaken", "The chosen time was just taken"],
      ["alreadyHolding", "Customer already has a time held"],
      ["callAlreadyBooked", "Customer already has a booked call"],
      ["payBody", "Pay message (above the pay button). {until} is when the hold ends (India time); {link} is our own payment link, the same one the button opens (section 8)"],
      ["payLabel", "Pay button (max 20 letters)"],
      ["payFailed", "Payment link could not be made"],
      ["payNudge", "About 8 minutes before a held call or session time ends, if it is still unpaid (once; only inside the 24-hour window). \"HELP\" or \"मदद\" on its own reaches a person"],
      ["confirmed", "Payment received: call confirmed (the call language is the language of the chat when booking). No number is given: she calls the customer's own phone"],
    ],
  },
  {
    title: "4. After Amma's call",
    intro: "What the customer gets, depending on what Amma tapped. After \"Session\" the customer chooses a single session, 10 or 20 (a list; section 5). A single session uses the same day and time steps, without the age, service and who-for steps.",
    entries: [
      ["sessionOfferBody", "Session offer: message (above the list of options)"],
      ["btnChooseTime", "Template button \"Choose a time\" (max 20 letters)"],
      ["sessionTimesFor", "Session time list: message"],
      ["rowSession", "Session time list: line under each time (max 72 letters)"],
      ["noSessionSlots", "No session times free"],
      ["sessionNotAvailable", "Session cannot be booked from this message"],
      ["sessionPayBody", "Session pay message ({until}, {link}: as for the call)"],
      ["sessionPayLabel", "Session pay button (max 20 letters)"],
      ["sessionConfirmed", "Session paid and confirmed. Until the reminder template is approved, the last sentence is \"Please note the time; we'll message you here if anything changes.\" when the day-before reminder could not reach them"],
      ["notFitRefund", "\"Not right fit\": refund"],
      ["missedOffer", "\"Missed\": choose a new time"],
      ["rescheduled", "New time chosen after a missed call (also a call moved by the team)"],
      ["rescheduleNotAvailable", "A call that cannot be moved again"],
      ["missedFinal", "Missed a second time"],
    ],
  },
  {
    title: "5. Sessions, packages and My bookings",
    intro:
      "Prices and the per-session rates are built from `src/config.ts` (price ÷ sessions). Buying a single session uses the same steps as the first call (age check once, service, who for, day, time, pay). A package has no time step: pay, then book each session from the credits.",
    entries: [
      ["packagesBody", "Sessions & packages: list heading"],
      ["packagesButton", "Sessions & packages: list button (max 20 letters)"],
      ["rowIntroTitle", "Row 1: the first call (max 24 letters)"],
      ["rowIntroDesc", "Row 1: line under it (max 72 letters)"],
      ["rowSingleTitle", "Row 2: single session (max 24 letters)"],
      ["rowSingleDesc", "Row 2: line under it (max 72 letters)"],
      ["rowPack10Title", "Row 3: the 10-pack (max 24 letters)"],
      ["rowPack10Desc", "Row 3: line under it (max 72 letters)"],
      ["rowPack20Title", "Row 4: the 20-pack (max 24 letters)"],
      ["rowPack20Desc", "Row 4: line under it (max 72 letters)"],
      ["softGate", "Soft gate: shown when someone who never had the first call picks a session or package (buttons: Book call / Continue)"],
      ["btnContinue", "Soft gate: Continue (max 20 letters)"],
      ["packPayBody", "Package: pay message (above the pay button); the link is open for an hour"],
      ["packPayLabel", "Package: pay button (max 20 letters)"],
      ["packPending", "Package: a payment link is already open"],
      ["packConfirmed", "Package paid: the credits are added (button below: Book a session)"],
      ["btnBookSession", "Button under it (max 20 letters)"],
      ["creditBooked", "A session booked from a package credit"],
      ["maxUpcoming", "Two sessions are already booked"],
      ["noCredits", "No sessions left in the package"],
      ["creditsLeft", "Sessions left (added when there is nothing booked)"],
      ["myBookingsBody", "My bookings: the list and the sessions left, for someone with a package"],
      ["myBookingsNoPack", "My bookings: the list, for someone without a package"],
      ["myBookingsNone", "My bookings: nothing booked"],
      ["bookingItem", "My bookings: one entry (the word is call or session)"],
      ["sessionActions", "My bookings: one session, with the buttons Move and Cancel (when there is more than one booking)"],
      ["btnMove", "Button (max 20 letters)"],
      ["btnCancel", "Button (max 20 letters)"],
      ["bookingNotFound", "A booking that no longer exists or has changed"],
      ["moveTooLate", "Less than 3 hours before: it can no longer be moved or cancelled"],
      ["moveOnlyOnce", "A single session that was already moved once (button: Talk to a person)"],
      ["moved", "A session moved to a new time"],
      ["cancelledCredit", "A package session cancelled in time: the credit is back"],
      ["cancelledSingleRefund", "A single session cancelled 24 hours or more before: refund"],
      ["cancelledSingleNoRefund", "A single session cancelled 3 to 24 hours before: no refund, move instead (buttons: Move / Keep it)"],
      ["notFitRefundSession", "\"Not right fit\" on a first session: the whole purchase is refunded"],
      ["packRefunded", "Unused package sessions refunded"],
    ],
  },
  {
    title: "6. Reminders",
    intro: "Sent the evening before a call or a session. The two words are the first value of the reminder template.",
    entries: [
      ["reminderCall", "Reminder for a call"],
      ["reminderSession", "Reminder for a session"],
      ["wordCall", "The word \"call\" (template value)"],
      ["wordSession", "The word \"session\" (template value)"],
    ],
  },
  {
    title: "7. Safety, noise and re-prompts",
    intro:
      "Sent by code, never by the AI. The crisis and emergency messages go to everyone, whatever their state. When someone types while a booking step is open, the step is sent again with the re-prompt line and, on the day and time steps, the hint.",
    entries: [
      ["crisis", "A message that talks of ending one's life (fixed text; Tele-MANAS 14416 or 1-800-891-4416, and 112)"],
      ["emergency", "A message that describes a medical emergency (fixed text)"],
      ["quietClose", "After the third strike: the last line before 7 quiet days"],
      ["optOutConfirm", "After \"stop\""],
      ["flirtLine", "One line after a flirting message"],
      ["aiFallback", "Menu heading when the AI cannot answer or the day's AI budget is used up"],
      ["aiFallbackNoSell", "The same, while selling is paused after a crisis message"],
      ["btnSeeTimes", "Button under an assistant answer that leads to booking"],
      ["fallbackQuestion", "Sent instead of an assistant answer that failed the output check: questions, objections, booking wishes"],
      ["fallbackConcern", "The same, for a personal concern"],
      ["fallbackBooking", "The same, for a question about an existing booking (the team is told)"],
      ["fallbackOffTopic", "The same, for off-topic, astrology, prohibited, repeated and small-talk messages"],
      ["reprompt", "Re-prompt: added above the step when someone types instead of tapping ({hint} is the next row, or nothing)"],
      ["hintDays", "Hint on the day and time steps (from config.hours)"],
      ["repromptHelp", "From the third re-prompt in a row: a second message with the Talk to a person button"],
      ["callRequest", "A short typed \"call me\", \"can I call\", \"number please\" (config.words.callRequest): the body of the menu message. Not in a chat with a person, while quiet, after a crisis message, or with a booking coming up"],
      ["repromptQuestion", "Above the step again, when the assistant could not answer a question typed in the middle of a booking"],
      ["timeNow", "Ticket 36: above the time list again, once, when someone at the time step types \"now\", \"call me now\" or \"call me\" (a second miss in a row goes to the team with the Talk to a person message instead)"],
      ["timeOutside", "Ticket 36: the same, when the time they typed is outside the hours (\"morning 9 am\"; hours from config.hours)"],
      ["timeNoneThen", "Ticket 36: the same, when the time they typed is inside the hours but nothing is free then ({day} is the list's day)"],
      ["alreadyBookedStart", "Book tapped by someone who already has a call (with the buttons below)"],
      ["btnKeep", "Button under it (max 20 letters); the other button is Talk to a person"],
    ],
  },
  {
    title: "8. The payment page (our own link)",
    intro:
      "Every pay button and pay message opens our own link (bot.disha-dira.com/p/…), never Razorpay's link directly: WhatsApp turns a Razorpay link into its own \"Pay now\" card, which opens WhatsApp's UPI setup instead of Razorpay's page. While the time is held, our link goes straight on to Razorpay's secure payment page (UPI, cards, net banking). Otherwise it shows one of these small pages, in the chat's language, with one button back to WhatsApp. A link we did not make shows the \"not found\" page in both languages.",
    entries: [
      ["pageBrand", "The name at the top of the page"],
      ["pageBtnWhatsApp", "The button (opens the chat on WhatsApp)"],
      ["pagePaidTitle", "Already paid: heading"],
      ["pagePaidBody", "Already paid: text (a call or a session)"],
      ["pagePaidPackBody", "Already paid: text (a package)"],
      ["pageExpiredTitle", "The hold or the link has ended: heading"],
      ["pageDoneTitle", "Ticket 98: /paid, the page Razorpay sends her to after paying: heading"],
      ["pageDoneBody", "Ticket 98: /paid after paying for a call or session: what happens next"],
      ["pageDonePackBody", "Ticket 98: /paid after paying for a package"],
      ["pageDoneGiftBody", "Ticket 98: /paid after paying for a gift call"],
      ["pageNotPaidTitle", "Ticket 98: /paid when Razorpay says the payment didn't go through: heading"],
      ["pageNotPaidBody", "Ticket 98: /paid when the payment didn't go through: text"],
      ["pageExpiredBody", "The hold has ended: text (a call or a session)"],
      ["pageExpiredPackBody", "The link has ended: text (a package)"],
      ["pageNotFoundTitle", "A link we did not make: heading"],
      ["pageNotFoundBody", "A link we did not make: text"],
      ["pageErrorTitle", "The page could not be opened just now: heading"],
      ["pageErrorBody", "The page could not be opened just now: text"],
      ["pageOpeningTitle", "While the time is held: the short page before Razorpay's (it moves on by itself): heading"],
      ["pageOpeningBody", "The same: text (the button is Continue, to Razorpay's page)"],
      ["pageBtnContinue", "The same: button"],
      ["pageLateBody", "Paid after the hold ended, and the time went to someone else: text (under \"Payment received\")"],
      ["pageCheckTitle", "A payment we must check (the wrong amount): heading"],
      ["pageCheckBody", "The same: text"],
    ],
  },
  {
    title: "8b. Typed questions, payments and other fixes (ticket 31)",
    intro:
      "With the assistant off, a typed question that names a common topic gets a fixed answer (src/router.ts) with the menu buttons: the Help answers (section 2) for the price, what it is, how it works, timings and refunds, and the answers below. Illness: only Help and Talk to a person under it. Anything else gets the \"booking assistant\" line (section 1).",
    entries: [
      ["answerCall", "\"How does the call work?\" (after the How it works answer)"],
      ["answerTrust", "\"Is this real? Is it a scam?\""],
      ["answerAbroad", "Abroad: time zone and paying (with Talk to a person)"],
      ["answerInPerson", "\"Can I come in person?\""],
      ["answerMedical", "An illness or medicine is named (buttons: Help, Talk to a person)"],
      ["answerConcern", "\"Someone did something to me\" (black magic, nazar…), never repeating those words"],
      ["answerPayment", "\"I paid but got no confirmation\" / money deducted (buttons: Talk to a person, My bookings)"],
      ["prohibitedLine", "Influencing or harming another person (vashikaran, \"get my love back\"): one line, as a strike"],
      ["jobsLine", "Job seekers, learners, partnerships: one line a day, with Talk to a person"],
      ["timePassed", "An old time row whose time has passed or is too soon (then the times again)"],
      ["stillHeld", "The same time tapped again while its hold is unpaid (with the same pay button and link)"],
      ["dupRefund", "A second payment by mistake: refunded automatically"],
      ["dupKeeps", "… and the booking that stays (added after it)"],
      ["latePaidTaken", "Paid after the hold ended, and someone else has the time (the team then offers a new time or a refund)"],
      ["checkingPayment", "A payment with the wrong amount"],
      ["holdReleased", "A held time that ended unpaid (button: Book the call, or Choose a time for a session)"],
      ["handbackNotice", "A \"Talk to a person\" request nobody answered in 24 hours (with the menu)"],
      ["autoFollowUp1", "Automatic follow-up, 60 minutes after their last message, if they haven't booked (with the Book button; never 9 pm to 8 am)"],
      ["autoFollowUp2", "Automatic follow-up, 20 hours after their last message (with the Book button; at most 2 a week)"],
      ["autoFollowUpGentle", "The only follow-up after an illness is named, at 20 hours (no button, no price)"],
    ],
  },
  {
    title: "8c. After the call (ticket 40)",
    intro:
      "Each goes once, to one person, never at night (9 pm to 8 am), and never to anyone who said stop, is blocked, is with the team, or sent a safety message. Outside the 24-hour window only the approved template goes (docs/TEMPLATES.md 9 to 11); until Meta approves it, nothing is sent.",
    entries: [
      ["sessionReminderBody", "48 hours after the session offer, if nothing is paid or booked: one reminder, above the same list (single session, 10 or 20). Owner switch: After-call reminder"],
      ["reviewAsk", "The morning after a paid session (from 10 am): thank-you, review and referral ask, at most once in 90 days. The review sentence is left out while no Google review link is set; the WhatsApp link opens a chat with us with \"Hi, I was referred by a friend\" filled in. Owner switch: Review & referral ask (off by default)"],
      ["sessionLinkBody", "The team's \"Send session link\", Let them choose (with the button \"Choose a time\", then the session's day and time steps)"],
    ],
  },
  {
    title: "8d. Voice calls only, out of scope, and the questions after paying (ticket 41)",
    intro:
      "Every call and session is a voice call by phone, never video (owner, 4 Nov 2026). Right after a ₹99 call is paid (after the confirmation, inside the 24-hour window), three short questions, one at a time, each with Skip; nothing is ever chased. The owner decided (4 Nov 2026) that the bot may ask what they'd like help with, from this short list. The Hindi is for review.",
    entries: [
      ["answerVideo", "\"Is it a video call?\", \"video pe\", \"वीडियो कॉल\" (with the menu buttons)"],
      ["answerSexualHealth", "A sexual-function concern (never treated as flirting; buttons: Help, Talk to a person). From someone who has paid, the team also gets an item: consider a refund"],
      ["intentName", "Question 1: the name (buttons: Use {name} when there is a WhatsApp name, and Skip)"],
      ["btnUseName", "Button (max 20 letters; a long name is shortened)"],
      ["btnSkip", "Skip button on each question (max 20 letters)"],
      ["intentWork", "Question 2: their work (typed; button: Skip)"],
      ["intentArea", "Question 3: what they'd like help with (a list)"],
      ["intentAreaButton", "The list's button (max 20 letters)"],
      ...(["STRESS", "SLEEP", "RELATIONSHIPS", "WORK", "ENERGY", "PHYSICAL", "OTHER"] as const).map((a): Entry => [`intentAreas.${a}`, `List row (max 24 letters)`]),
      ["intentAreaDesc.ENERGY", "Line under \"Low energy\" (max 72 letters)"],
      ["intentAreaDesc.OTHER", "Line under \"Something else\" (max 72 letters)"],
      ["rowSkip", "The list's last row (max 24 letters)"],
      ["intentOther", "After \"Something else\": their own words (button: Skip; the words stay only in the chat)"],
      ["intentThanks", "After the last answer or Skip"],
    ],
  },
  {
    title: "8e. Catalogue services and reading-safety replies (ticket 49)",
    intro:
      "The services the owner adds in Settings → Services (a Tarot reading, guided hypnosis …) are offered only while the `NEW_SERVICES` env flag is \"true\" (the test bot), and each only while it can be booked and is marked \"Offered by the bot\". {name} is the service's name in Settings; {question} is its own question after payment. The two reading-safety replies are sent on every bot (test and live), by code, before any AI. The two health questions are asked only for a service marked so in Settings, and the answers are never kept (one more exception to \"never asks for health details\", the owner's decision, CONTRACT v18).",
    entries: [
      ["offerBody", "\"Book\", when at least one more service is offered: a list (button below)"],
      ["offerButton", "The list's button (max 20 letters)"],
      ["offerSectionStart", "The list's first section: the ₹99 call and the single session (max 24 letters)"],
      ["offerPathway.RELEASE", "A section of offered services (max 24 letters)"],
      ["offerPathway.UNDERSTAND", "A section of offered services (max 24 letters)"],
      ["offerPathway.REWIRE", "A section of offered services (max 24 letters)"],
      ["offerRowDesc", "The line under a service's row (max 72 letters); the row's title is the service's name"],
      ["offerNotAvailable", "An old button of a service that isn't offered any more (with the menu)"],
      ["offerCallFirst", "A service offered only after the first call, to someone who hasn't had one (buttons: Book ₹99 call, Help)"],
      ["screenQ1", "Health question 1, before a time is held (buttons Yes / No)"],
      ["screenQ2", "Health question 2 (buttons Yes / No)"],
      ["screenToCall", "Any \"Yes\": no booking (buttons: Book ₹99 call, Help)"],
      ["serviceTimesFor", "The service's free times on one day (list)"],
      ["rowService", "The line under each time (max 72 letters)"],
      ["noServiceSlots", "No free times for the service in the next days"],
      ["servicePayLabel", "Pay button (max 20 letters)"],
      ["servicePayBody", "Pay message (the button above)"],
      ["serviceConfirmed", "Confirmation after payment (inside the 24-hour window only)"],
      ["reminderService", "Day-before reminder (outside the window: the `reminder` template with the service's name as {{1}})"],
      ["intakeAsk", "The service's question after payment (button: Skip)"],
      ["intakeThanks", "After their answer"],
      ["readingSpell", "\"Someone did something to me\" (black magic, nazar, jadoo, tona …): buttons Book ₹99 call, Help"],
      ["readingPredict", "A request to predict death, illness, pregnancy, exam or court results, or an exact date: buttons Help, Talk to a person"],
    ],
  },
  {
    title: "8f. The Karmic Coaching front door (ticket 52)",
    intro:
      "Only while the `KARMIC_FRONT_DOOR` env flag is \"true\" (the test bot). After the language choice, and on Book, the bot asks what the person would like help with (a list: five topics, then Sessions & packages and Help). Every topic recommends the Karmic Clarity Call first; with `NEW_SERVICES` on too, a second message lists the services that can be booked directly for that topic. The topic is kept on the booking for the team (\"Came for: …\"); it is not health data. The Hindi is for review.",
    entries: [
      ["topicBody", "\"What would you like help with?\" (a list; button below)"],
      ["topicButton", "The list's button (max 20 letters)"],
      ["topicSection", "The list's first section (max 24 letters)"],
      ...(["RELATIONSHIPS", "HEAVY", "DECISION", "HABIT", "NOT_SURE"] as const).flatMap((t): Entry[] => [
        [`topicTitles.${t}`, "List row (max 24 letters)"],
        [`topicDescs.${t}`, "The line under it (max 72 letters)"],
      ]),
      ["topicMoreSection", "The list's second section, with the rows Sessions & packages and Help (max 24 letters)"],
      ...(["RELATIONSHIPS", "HEAVY", "DECISION", "HABIT", "NOT_SURE"] as const).map((t): Entry => [`topicLines.${t}`, `After the tap on "${allCopy.en.topicTitles[t]}": this line, then the next one`]),
      ["clarityPitch", "Below the line above, in the same message (buttons: Book ₹99 call, Help)"],
      ["btnBookCall", "The button that books the ₹99 call itself (max 20 letters; also under the reading-safety reply and \"only after the first call\")"],
      ["directBody", "Only with NEW_SERVICES on: the topic's services, to book directly (a list; button below; rows as in 8e)"],
      ["directButton", "That list's button (max 20 letters)"],
      ["myCallWord", "My bookings: a booked ₹99 call (with the flag on, see 8g)"],
      ["faqWhoTitle", "Ticket 56: Help's row \"Who is it for?\", after \"How it works\", only while the flag is on (max 24 letters)"],
      ["faqWhoAnswer", "Ticket 56: its answer (with the menu buttons)"],
    ],
  },
  {
    title: "8g. With the front door on: the words that change (ticket 52)",
    karmic: true,
    intro:
      "While `KARMIC_FRONT_DOOR` is \"true\", these messages read as below instead of as in the sections above: the brand line above the greeting (ticket 77: then one warm line, and the disclosure in one sentence per language), \"Book\" on the menu, and the ₹99 call named the Karmic Clarity Call wherever the bot's own words name it. Approved Meta templates never change. Instagram and Messenger name it the same way in their price, booking and short-link replies.",
    entries: [
      ["greeting", "Greeting (then the buttons English / हिंदी)"],
      ["btnBook", "Menu button (max 20 letters): opens \"What would you like help with?\""],
      ["payBody", "Pay message for the call"],
      ["stillHeld", "The same time tapped again while it is still held"],
      ["confirmed", "Call confirmed (inside the 24-hour window; outside it the approved call_booked template, unchanged)"],
      ["reminderCall", "Day-before reminder (inside the window; outside it the approved reminder template, unchanged)"],
      ["myCallWord", "My bookings: a booked call"],
      ["callRequest", "\"Call me\", \"number please\""],
      ["fallbackQuestion", "The assistant's safe fallback for a question"],
      ["faqAnswers.what_is_this", "Help → What is this? (ticket 56: Karmic Coaching and its three pathways)"],
      ["faqAnswers.how_it_works", "Help → How it works (ticket 56)"],
      ["answerCall", "Under \"How it works\" when it is typed (ticket 56)"],
      ["faqAnswers.price", "Help → Price"],
      ["packagesBody", "Sessions & packages (list)"],
      ["rowIntroTitle", "Its first row (max 24 letters)"],
      ["rowIntroDesc", "The line under it (max 72 letters)"],
      ["softGate", "Soft nudge before a session or package (buttons: Book ₹99 call, Continue)"],
      ["autoFollowUp1", "Automatic follow-up, 60 minutes"],
      ["autoFollowUp2", "Automatic follow-up, 20 hours"],
      ["offerBody", "The Book list of ticket 49 (not shown while the front door is on)"],
      ["offerRowDesc", "The line under a service's row"],
      ["offerCallFirst", "A service offered only after the first call"],
      ["screenToCall", "A \"Yes\" to a health question"],
      ["readingSpell", "\"Someone did something to me\""],
    ],
  },
  {
    title: "8h. A warmer first contact (ticket 77)",
    intro:
      "Only while `KARMIC_FRONT_DOOR` is \"true\". The greeting (section 8g) has one warm line after the brand line and a one-sentence disclosure. When a call or session is confirmed inside the 24-hour window, Shantha Rao's photo goes right before the confirmation (caption: the brand line), and the confirmation ends with the line below. With `CALLER_NUMBER_DISPLAY` set, the confirmations and reminders the bot writes itself say the second line instead of \"may come from a number you don't know\". With `WELCOME_AUDIO_URL_EN` / `_HI` set, Book first sends Shantha Rao's own recorded welcome (once per person). The Hindi is for review.",
    entries: [
      ["prepLine", "Under the confirmation of a call or session (inside the 24-hour window)"],
      ["callerLine", "Only with CALLER_NUMBER_DISPLAY set: in the confirmations and reminders, with the number"],
    ],
  },
];

const get = (c: Copy, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], c);
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ⏎ ");

export function copyKeys(): string[] {
  return sections.filter((s) => !s.karmic).flatMap((s) => s.entries.map(([path]) => path));
}
// The keys section 8g shows with the flag on: every key whose words change with it.
export const karmicKeys = (): string[] => sections.filter((s) => s.karmic).flatMap((s) => s.entries.map(([path]) => path));

export function renderCopyDoc(): string {
  const out: string[] = [
    "# Message copy for review",
    "",
    "Every message the bot sends to customers on WhatsApp, in English and Hindi, exactly as it is in the code (`src/copy.ts`). **This file is generated** from the code by `test/copydoc.ts`; a test fails when it is out of date. To change a message, change `src/copy.ts` (or ask Claude), then regenerate: `UPDATE_COPY_DOC=1 npx vitest run test/copy.test.ts`.",
    "",
    "Words in {curly brackets} are filled in automatically (a day, a time, a number). Prices, call lengths, the hold time, the opening hours and the name of the \"Energy cleansing\" service come from `src/config.ts`.",
    "",
    "Rules the copy follows: it never names an illness, never promises a result, never asks for health details (one exception, the owner's decision of 4 Nov 2026: after a paid ₹99 call, what they'd like help with, from a short list; section 8d). Amma's page (section 9) is English only.",
    "",
    "Dates and times customers see are in India time: English `Wed, 21 Oct` and `2:30 pm`; Hindi `बुध, 21 अक्टूबर` and `दोपहर 2:30` (`सुबह` before noon, `शाम` from 4 pm).",
  ];
  for (const sec of sections) {
    out.push("", `## ${sec.title}`, "");
    if (sec.intro) out.push(sec.intro, "");
    out.push("| Where it appears | English | हिंदी |", "|---|---|---|");
    for (const [path, where] of sec.entries) {
      const text = (lang: Lang) => {
        const c = (sec.karmic ? karmicCopy : allCopy)[lang];
        const v = get(c, path);
        const key = path.split(".").pop()!;
        if (typeof v === "function") return sample[key](c, lang);
        return String(v);
      };
      out.push(`| ${cell(where)} | ${cell(text("en"))} | ${cell(text("hi"))} |`);
    }
  }
  out.push("", "## 9. Amma's page", "", "English only. No chat text and no health details are ever shown here.", "", "| Label | Text |", "|---|---|");
  const amma = allCopy.en.amma as unknown as Record<string, unknown>;
  for (const key of Object.keys(amma)) {
    const v = amma[key];
    if (typeof v === "function") continue;
    out.push(`| ${key} | ${cell(typeof v === "object" ? JSON.stringify(v) : String(v))} |`);
  }
  out.push("");
  return out.join("\n");
}
