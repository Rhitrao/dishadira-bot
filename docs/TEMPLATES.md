# WhatsApp templates to submit to Meta

Eight message templates for bookings and payments (1 to 8), plus three from ticket 40 (9 to 11), one drafted in ticket 52 (12, not submitted yet) and two drafted in ticket 78 (13 and 14, not submitted yet). Meta must approve them before the bot can message a customer more than 24 hours after their last message (day-before reminders, a booking confirmation after a late payment, and so on). Until a template is approved the bot does **not** send it; it raises an item in Rohit's queue instead.

How to submit (WhatsApp Manager → Message templates → Create template), for every template below:

- **Category:** Utility, except `review_ask` and `session_reminder` (Marketing; see each one for why).
- **Name:** exactly as written (lower case, underscores). **Language:** English.
- **Header and footer:** none. **Buttons:** none, except `session_offer`, `package_confirmed` and `session_reminder`, which have one Quick reply button each (see below).
- **Variables:** written `{{1}}`, `{{2}}`, `{{3}}`. Paste the sample values shown (Meta requires them; they are examples, not real data).
- Do not add offers, discounts, emojis or promotional words. Each text is a confirmation, reminder or account update about something the customer already did.

The wording matches what the code sends (free text inside 24 hours uses the same sentences, see `docs/COPY.md`). If you change a template, the code's wording in `src/copy.ts` and the parameters in the code must change together; ask Claude.

When Meta approves a template, set its `approved` flag to `true` in `src/config.ts` (section `templates`) through a pull request, then run the Deploy workflow. Do it per template; the others stay off until approved.

A Hindi customer gets the Hindi version of a template (see "Hindi versions" at the end) once Meta has approved it and its own `hi.approved` flag in `src/config.ts` is `true`. Until then the English template is sent.

---

## 1. call_booked

Sent when a ₹99 payment is received but the customer's 24-hour window has closed.

**Body**

```
Thank you, we have received your payment. Shantha Rao will call you on {{1}} at {{2}} (India time), on the number you are messaging from. The call may come from a number you don't know, so please keep your phone nearby. This WhatsApp number is for messages only, not calls.
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | Day of the call | Tue, 6 Oct |
| {{2}} | Time of the call (India time) | 2:00 pm |

No number is ever given: Amma calls from a different number, which is not shown (owner, 29 Oct 2026). Also sent when the team moves a paid call and the 24-hour window has closed.

## 2. session_offer

Sent after Amma taps "Session", when the 24-hour window has closed. No variables. One Quick reply button.

**Body**

```
Thank you for speaking with Shantha Rao. She would be glad to offer you a full session. Tap below to see your options.
```

**Button:** one **Quick reply**, text exactly `See options`. The bot treats a tap on it, or any reply, from someone with an open offer as "show me the options" and sends the list (a single session, or a package of 10 or 20). Header and footer stay empty.

No variables, so no sample values. (Prices are left out on purpose so a price change never needs a new template; the list in the chat shows them.)

## 3. session_confirmed

Sent when the ₹799 session payment is received and the 24-hour window has closed.

**Body**

```
Your session with Shantha Rao is confirmed for {{1}} at {{2}} (India time). It is a distance session: you stay where you are and she calls you at the booked time. Please keep your phone with you in a quiet place. We will remind you the day before.
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | Day of the session | Wed, 7 Oct |
| {{2}} | Time of the session (India time) | 3:00 pm |

## 4. reminder

Sent at 6:30 pm the evening before a call or a session (outside the 24-hour window; inside it the same sentence goes as normal text).

**Body**

```
Reminder: your {{1}} with Shantha Rao is tomorrow, {{2}} at {{3}} (India time). Please keep your phone with you.
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | The word "call" or "session" | call |
| {{2}} | Day | Tue, 6 Oct |
| {{3}} | Time (India time) | 2:00 pm |

Ticket 49: for a catalogue service (a Tarot reading, guided hypnosis …, only while `NEW_SERVICES` is "true") {{1}} is the service's name ("Tarot reading" / "टैरो रीडिंग"), which reads right in both wordings, so no new template is needed for the reminder. The paid confirmation of such a service goes as free text inside the 24-hour window only (`session_confirmed` says "session" and "distance session"); outside it nothing is sent and the team gets an item.

## 5. payment_update

Sent when a refund has been started and the 24-hour window has closed: the ₹99 after "not right fit", a whole purchase after "not right fit" on a first session, or the unused sessions of a package.

**Body**

```
Your refund of {{1}} has been started. It goes back to your original payment method, and how long it takes depends on your bank.
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | The amount refunded | ₹99 |

## 6. package_confirmed

Sent when a package payment is received and the 24-hour window has closed. One Quick reply button.

**Body**

```
Payment received. You have {{1}} sessions. Book your first one now?
```

**Button:** one **Quick reply**, text exactly `Book a session`. The bot treats a tap on it, from someone with sessions left in a package, as "start booking a session". Header and footer stay empty.

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | Number of sessions in the package | 10 |

## 7. session_booked

Sent when a session is booked from a package and the 24-hour window has closed.

**Body**

```
Your session is booked for {{1}} at {{2}} (India time). Shantha Rao will call you then. Sessions left: {{3}}.
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | Day of the session | Wed, 7 Oct |
| {{2}} | Time of the session (India time) | 2:00 pm |
| {{3}} | Sessions left in the package | 9 |

## 8. follow_up

Sent from the console's Inbox by a team member when a customer handed to the team has not written for 24 hours, so a normal reply can no longer go (ticket 22). No variables, no buttons. **Not in the CONTRACT's template list yet:** submit it only after Rohit has said yes (STATUS.md, "Blocked"). The bot's own automatic follow-ups (60 minutes and 20 hours after a message, ticket 35, docs/SOCIAL.md) never use this or any template: they are free text inside the 24-hour window only.

**Body**

```
We're following up on your message to our team. Please reply here when it suits you, and we'll carry on from there.
```

No variables, so no sample values.

## 9. session_reminder (ticket 40)

Sent once, 48 hours after the session offer (template 2 or the same list in the chat), when the customer has not paid or booked anything and their 24-hour window has closed. Never at night, never to anyone who said stop, is blocked, is with the team, or sent a safety message. The owner turns it off in Settings ("After-call reminder"). No variables. One Quick reply button.

**Category: Marketing.** Meta's Utility category is for a transaction the customer has already agreed to; this reminds them of an offer they have not taken up, which Meta counts as Marketing (it already filed `session_offer`, a very similar message, under Marketing). Submitting it as Utility would most likely be re-categorised or rejected. As a Marketing template it costs more per message in India, and customers see Meta's "Stop promotions" option; that is fine for a single message.

**Body**

```
A gentle reminder: after your call, Shantha Rao offered you a full session. If you'd like to go ahead, tap below to see your options. If now isn't the right time, that's completely fine.
```

**Button:** one **Quick reply**, text exactly `See options` (as `session_offer`: a tap on it, or any reply, shows the list of a single session, 10 or 20).

No variables, so no sample values. Until it is approved (`approved: false` in `src/config.ts`), a reminder whose window has closed is not sent; the 9pm summary counts it ("not sent (the WhatsApp template isn't approved yet)"), and it is never sent later for that offer.

## 10. review_ask (ticket 40)

Sent once, the morning after a paid session (from 10 am India time), when the 24-hour window has closed. At most once per person in 90 days; never after "Not right fit", a refund, rudeness, a "Talk to a person" request, a safety message, or "stop". The owner turns it on in Settings ("Review & referral ask"; off until the Google review link is in `src/config.ts`, `afterCall.googleReviewUrl`). No buttons.

**Category: Marketing.** It asks for a review and for a referral, which is promotional by Meta's rules (Utility must be about the customer's own transaction). No discount, gift or anything else is offered for a review (Google does not allow incentives for reviews), and the wording must stay that way.

**Body**

```
Thank you for your session with Shantha Rao. If the session helped, would you share a short Google review? {{1}} If someone you know might benefit, you can share this WhatsApp link: {{2}} With warm wishes, Disha Dira
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | The Google review link (`afterCall.googleReviewUrl`) | https://g.page/r/EXAMPLE/review |
| {{2}} | The WhatsApp link to pass on: wa.me to the business number, with "Hi, I was referred by a friend" filled in | https://wa.me/910000000000?text=Hi%2C%20I%20was%20referred%20by%20a%20friend |

Inside the 24-hour window the same sentences go as a normal message, with line breaks; without a review link the review sentence is left out there, and outside the window nothing is sent (this template always has the link).

## 11. session_link (ticket 40)

Sent when someone on the team uses **Send session link → With a time** in the console (/app) for a customer whose 24-hour window has closed: the time agreed on the call is held for them and this carries the ₹799 payment link. Inside the window the bot's usual pay message goes instead. Until it is approved the console says "WhatsApp window closed: this needs the template "session_link" approved in Meta" and nothing is held or sent. ("Let them choose" outside the window uses the approved `session_offer`, template 2.) No buttons.

**Category: Utility.** It is about a booking the customer asked for on their call: a time kept for them and how to pay for it.

**Body**

```
Shantha Rao has kept {{1}} at {{2}} (India time) for your full session, a voice call by phone (audio only, no video). To confirm it, please pay by {{3}}: {{4}} If the time doesn't suit you, just reply here.
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | Day of the session | Wed, 7 Oct |
| {{2}} | Time of the session (India time) | 3:00 pm |
| {{3}} | Pay by (the hold's end, India time; 20 minutes after it is sent) | 2:20 pm |
| {{4}} | The payment link (our own /p/ link) | https://bot.example.com/p/EXAMPLE |

---

## 12. booking_confirmed (ticket 52: a draft, not submitted)

The confirmation of a catalogue service (a Tarot reading, guided hypnosis …, the services the bot offers behind `NEW_SERVICES`) when it is paid after the customer's 24-hour window has closed: an owner-recorded payment, or a very late webhook. Inside the window the bot's own free-text confirmation goes instead (`serviceConfirmed`, docs/COPY.md 8e). The approved `session_confirmed` says "session" and "distance session", so it is not used for these. **Until this one is approved and its flag set, nothing is sent then and the team gets the usual "WhatsApp window closed" item (as in ticket 49).** No buttons.

To turn it on, after Meta approves it: set `booking_confirmed.approved` (and, for the Hindi one, `hi.approved`) to `true` in `src/config.ts` (section `templates`) through a pull request, then Deploy. Nothing else changes.

**Category: Utility.** It confirms a booking the customer has just paid for: what, when, and how it happens.

**Body**

```
Your {{1}} with Shantha Rao is confirmed for {{2}} at {{3}} (India time). It is a voice call by phone (audio only): she calls you on this number. Reply here if you need to change it.
```

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | The service's name, as in Settings → Services | Tarot reading |
| {{2}} | Day (India time) | Wed, 7 Oct |
| {{3}} | Time (India time) | 3:00 pm |

---

## 13. call_takeaway (ticket 78: a draft, not submitted)

The takeaway after a Karmic Clarity Call, when the team sends it from the console after the customer's 24-hour window has closed (the call is by phone, so this is the usual case). Inside the window the same words go as normal messages. **Until this is approved and its flag set, nothing is sent then: the console shows the text and the team gets a TAKEAWAY_UNSENT item.** The two lines are typed by Shantha Rao or the owner after the call; the bot adds nothing of its own.

**Category: Utility** (as the ticket asks): a summary of a call the customer paid for and had. Meta may file it as Marketing because the third line can name a paid next step with its price; if it is re-categorised, it still works (it costs more per message and shows "Stop promotions"). Submitting with the third line as "There is nothing more to book for now." as the sample may help.

**Body**

```
From your call with Shantha Rao

The pattern: {{1}}
One small step for this week: {{2}}

{{3}}

Would you like a short check-in from us in 3 days? It's up to you, and you can write STOP at any time.
```

**Buttons:** four **Quick reply** buttons, in this order: `Book this`, `Not now`, `Yes, check in on me`, `No thanks`. The bot sends each one's id as its payload with every message (`ta_book_<id>`, `ta_not_<id>`, `ta_yes_<id>`, `ta_no_<id>`), so a tap is matched to that takeaway.

| Variable | Meaning | Sample value |
|---|---|---|
| {{1}} | The pattern, in one line (typed after the call, one line, at most 200 characters) | Saying yes when you mean no |
| {{2}} | One small step for this week (as above) | Pause before one yes each day |
| {{3}} | The suggested next step with its length and price, or "There is nothing more to book for now." | Suggested next step: Single session (60 min, ₹799), a voice call by phone. |

To turn it on after Meta approves it: `call_takeaway.approved` (and `hi.approved` for the Hindi one) `true` in `src/config.ts` (section `templates`) through a pull request, then Deploy.

## 14. gentle_checkin (ticket 78: a draft, not submitted)

The day-3 check-in, sent only to someone who tapped "Yes, check in on me" under her takeaway, when her 24-hour window has closed. Never at night or outside the working hours, never after STOP. **Until it is approved, the check-in is skipped silently when the window is closed (no item, never tried again).** No variables.

**Category: Utility**: a follow-up the customer asked for, about her own call. (It sells nothing; the booking buttons come only after her answer.)

**Body**

```
Hello from Disha Dira. How has the small step been since your call with Shantha Rao? You can write STOP at any time.
```

**Buttons:** three **Quick reply** buttons: `It helped`, `Not yet`, `Talk to Shantha` (payloads `ta_ok_<id>`, `ta_ny_<id>`, `ta_talk_<id>`, sent by the bot).

---

## 15. daily_card (ticket 96: a draft, not submitted)

Disha Dira Daily's morning card for a subscriber whose 24-hour window has closed. Inside the window the bot sends the same card free (a reply-button message with the picture on top). **Until this is approved, a subscriber whose window is closed gets no card that morning** (counted in the audit log as "window closed"); each card asks them to tap Thank you, which keeps the window open.

**Category**: Meta decides. Submit as **Utility** (content the person paid for and asked to receive each day); if Meta moves it to Marketing it costs about ₹0.88–1.10 a message in India, which a ₹49 month can carry for a few days but not every day, so keep the Thank-you habit.

**Header**: Image (the card's picture, `https://<worker>/tarot/card/<id>.jpg`, sent by the bot).

**Body** (`{{1}}` first name, `{{2}}` the card's name, `{{3}}` one line for the day)

```
Good morning, {{1}}. Your Disha Dira Daily card today is {{2}}.

{{3}}

A reflection, not a prediction. Send STOP DAILY to stop.
```

**Buttons:** two **Quick reply** buttons: `Thank you`, `Stop Daily` (payloads `daily_ty`, `daily_stop`).

**Hindi** (`daily_card_hi`): "सुप्रभात, {{1}}। आज आपका Disha Dira Daily कार्ड {{2}} है।\n\n{{3}}\n\nयह चिंतन है, भविष्यवाणी नहीं। रोकने के लिए STOP DAILY भेजिए।" Buttons `Thank you`, `Stop Daily`.

---

## Ticket 41: new versions that say "voice call, no video" (for Rohit to submit)

Owner's request, 4 Nov 2026: every description of the call must say it is a **voice call by phone (audio only, no video)**. The bot's own messages inside the 24-hour window already say so (`docs/COPY.md`). An approved template can't be changed in place, so these four approved ones need a **new version under a new name**; until each is approved, the current one keeps going out unchanged (its `approved` flag stays as it is). `session_link` (11) is not submitted yet, so its wording above already says it. `session_offer`, `payment_update`, `package_confirmed`, `follow_up`, `session_reminder` and `review_ask` don't describe the call and stay as they are.

Submit each as a new template: same category, language, variables, samples and (no) buttons as the one it replaces; the name is the old name plus `_v2`. When Meta shows one Active, tell Claude: a small PR points `src/config.ts` at the `_v2` name (and its Hindi one) and turns it on; the old template can be deleted after that.

| New name (English) | Replaces | New name (Hindi) | Replaces |
|---|---|---|---|
| `call_booked_v2` | `call_booked` | `call_booked_hi_v2` | `call_booked_hi` |
| `session_confirmed_v2` | `session_confirmed` | `session_confirmed_hind_v2` | `session_confirmed_hind` |
| `reminder_v2` | `reminder` | `reminder_hind_v2` | `reminder_hind` |
| `session_booked_v2` | `session_booked` | `session_booked_hi_v2` | `session_booked_hi` |

**call_booked_v2** ({{1}} day, {{2}} time, as template 1)

```
Thank you, we have received your payment. Shantha Rao will call you on {{1}} at {{2}} (India time), on the number you are messaging from. It is a voice call by phone (audio only, no video). The call may come from a number you don't know, so please keep your phone nearby. This WhatsApp number is for messages only, not calls.
```

**session_confirmed_v2** ({{1}} day, {{2}} time, as template 3)

```
Your session with Shantha Rao is confirmed for {{1}} at {{2}} (India time). It is a distance session, a voice call by phone (audio only, no video): you stay where you are and she calls you at the booked time. Please keep your phone with you in a quiet place. We will remind you the day before.
```

**reminder_v2** ({{1}} "call" or "session", {{2}} day, {{3}} time, as template 4)

```
Reminder: your {{1}} with Shantha Rao is tomorrow, {{2}} at {{3}} (India time). It is a voice call by phone (audio only, no video). Please keep your phone with you.
```

**session_booked_v2** ({{1}} day, {{2}} time, {{3}} sessions left, as template 7)

```
Your session is booked for {{1}} at {{2}} (India time). Shantha Rao will call you then: a voice call by phone (audio only, no video). Sessions left: {{3}}.
```

**call_booked_hi_v2** (Hindi to be read by a native speaker before submitting)

```
हमें आपका भुगतान मिल गया है। शांता राव जी {{1}} को {{2}} बजे (भारतीय समय) आपको उसी नंबर पर कॉल करेंगी जिससे आप मैसेज कर रहे हैं। यह फ़ोन पर वॉइस कॉल होगी (सिर्फ़ आवाज़, वीडियो नहीं)। कॉल किसी अनजान नंबर से आ सकती है, इसलिए कृपया फ़ोन पास रखें। यह WhatsApp नंबर सिर्फ़ मैसेज के लिए है, कॉल के लिए नहीं।
```

**session_confirmed_hind_v2**

```
शांता राव जी के साथ आपका सेशन {{1}} को {{2}} बजे (भारतीय समय) तय हो गया है। यह दूर से होने वाला सेशन है, फ़ोन पर वॉइस कॉल (सिर्फ़ आवाज़, वीडियो नहीं): आप जहाँ हैं वहीं रहें, वे तय समय पर आपको कॉल करेंगी। कृपया किसी शांत जगह पर फ़ोन साथ रखें। एक दिन पहले हम आपको याद दिलाएँगे।
```

**reminder_hind_v2**

```
याद दिला दें: शांता राव जी के साथ आपकी बुकिंग ({{1}}) कल, {{2}} को {{3}} बजे (भारतीय समय) है। यह फ़ोन पर वॉइस कॉल है (सिर्फ़ आवाज़, वीडियो नहीं)। कृपया फ़ोन अपने पास रखें।
```

**session_booked_hi_v2**

```
आपका सेशन {{1}} को {{2}} बजे (भारतीय समय) बुक हो गया है। शांता राव जी उसी समय फ़ोन पर वॉइस कॉल करेंगी (सिर्फ़ आवाज़, वीडियो नहीं)। बचे हुए सेशन: {{3}}।
```

---

## Hindi versions

Seven more templates, one per template above, with the same variables in the same order. **Name:** the English name plus `_hi` (for example `reminder_hi`). **Language:** Hindi. Category, header, footer and buttons as for the English one. The values the bot sends are in Hindi too: the day as `मंगल, 6 अक्टूबर` and the time as `दोपहर 2:00` or `शाम 5:30`. These drafts are built from the sentences in `docs/KNOWLEDGE.md` §11; Amma should read them before they are submitted. Set the template's `hi.approved` flag in `src/config.ts` when Meta approves it.

**As submitted (30 Oct 2026):** `session_confirmed`, `reminder`, `package_confirmed` and `follow_up` are named with `_hind` (for example `reminder_hind`), because their first `_hi` copies were filed under language English and were deleted; a deleted name stays blocked for 30 days. `src/config.ts` uses these names. Meta filed `session_offer`, `package_confirmed`, `session_offer_hi`, `package_confirmed_hind` and `follow_up_hind` under Marketing rather than Utility.

### 1. call_booked_hi

```
हमें आपका भुगतान मिल गया है। शांता राव जी {{1}} को {{2}} बजे (भारतीय समय) आपको उसी नंबर पर कॉल करेंगी जिससे आप मैसेज कर रहे हैं। कॉल किसी अनजान नंबर से आ सकती है, इसलिए कृपया फ़ोन पास रखें। यह WhatsApp नंबर सिर्फ़ मैसेज के लिए है, कॉल के लिए नहीं।
```

Samples: {{1}} मंगल, 6 अक्टूबर · {{2}} दोपहर 2:00

### 2. session_offer_hi

```
शांता राव जी से बात करने के लिए धन्यवाद। वे आपको पूरा सेशन देना चाहेंगी। अपने विकल्प देखने के लिए नीचे टैप करें।
```

One Quick reply button, text `विकल्प देखें`. No variables.

### 3. session_confirmed_hind

```
शांता राव जी के साथ आपका सेशन {{1}} को {{2}} बजे (भारतीय समय) तय हो गया है। यह दूर से होने वाला सेशन है: आप जहाँ हैं वहीं रहें, वे तय समय पर आपको कॉल करेंगी। कृपया किसी शांत जगह पर फ़ोन साथ रखें। एक दिन पहले हम आपको याद दिलाएँगे।
```

Samples: {{1}} बुध, 7 अक्टूबर · {{2}} दोपहर 3:00

### 4. reminder_hind

```
याद दिला दें: शांता राव जी के साथ आपकी बुकिंग ({{1}}) कल, {{2}} को {{3}} बजे (भारतीय समय) है। कृपया फ़ोन अपने पास रखें।
```

{{1}} is the word `कॉल` or `सेशन` (the Hindi sentence is built around "बुकिंग" so that it reads right for both). Samples: {{1}} कॉल · {{2}} मंगल, 6 अक्टूबर · {{3}} दोपहर 2:00

### 5. payment_update_hi

```
आपके {{1}} के रिफ़ंड की प्रक्रिया शुरू हो गई है। यह राशि आपके भुगतान के तरीके में वापस जाएगी, और कितना समय लगेगा यह आपके बैंक पर निर्भर करता है।
```

Sample: {{1}} ₹99

### 6. package_confirmed_hind

```
भुगतान मिल गया। आपके पास {{1}} सेशन हैं। क्या अभी पहला सेशन बुक करें?
```

One Quick reply button, text `सेशन बुक करें`. Sample: {{1}} 10

### 7. session_booked_hi

```
आपका सेशन {{1}} को {{2}} बजे (भारतीय समय) बुक हो गया है। शांता राव जी उसी समय कॉल करेंगी। बचे हुए सेशन: {{3}}।
```

Samples: {{1}} बुध, 7 अक्टूबर · {{2}} दोपहर 2:00 · {{3}} 9

### 8. follow_up_hind

```
हमारी टीम को भेजे आपके संदेश के बारे में हम फिर से संपर्क कर रहे हैं। जब सुविधा हो, यहीं जवाब दें, हम वहीं से बात आगे बढ़ाएँगे।
```

No variables.

### 9. session_reminder_hi

```
एक छोटी-सी याद: कॉल के बाद शांता राव जी ने आपको पूरा सेशन देने की बात कही थी। अगर आप आगे बढ़ना चाहें, तो अपने विकल्प देखने के लिए नीचे टैप करें। अगर अभी सही समय नहीं है, तो कोई बात नहीं।
```

One Quick reply button, text `विकल्प देखें`. No variables. Category Marketing, as the English one.

### 10. review_ask_hi

```
शांता राव जी के साथ सेशन के लिए धन्यवाद। अगर सेशन से मदद मिली हो, तो क्या आप Google पर एक छोटा-सा रिव्यू लिखेंगे? {{1}} अगर आपके किसी जानने वाले को इससे फ़ायदा हो सकता है, तो आप उन्हें यह WhatsApp लिंक भेज सकते हैं: {{2}} शुभकामनाओं के साथ, दिशा दिरा
```

Samples as the English one. Category Marketing. 

### 11. session_link_hi

```
शांता राव जी ने आपके पूरे सेशन के लिए {{1}} को {{2}} बजे (भारतीय समय) का समय रखा है: फ़ोन पर वॉइस कॉल (सिर्फ़ आवाज़, वीडियो नहीं)। इसे पक्का करने के लिए कृपया {{3}} तक भुगतान करें: {{4}} अगर यह समय ठीक न हो, तो बस यहाँ जवाब दें।
```

Samples: {{1}} बुध, 7 अक्टूबर · {{2}} दोपहर 3:00 · {{3}} दोपहर 2:20 · {{4}} https://bot.example.com/p/EXAMPLE. Category Utility.

The Hindi of 9, 10 and 11 is a draft for a native speaker to read before it is submitted.

### 12. booking_confirmed_hi (ticket 52: a draft, not submitted)

```
शांता राव जी के साथ आपकी बुकिंग ({{1}}) {{2}} को {{3}} बजे (भारतीय समय) के लिए कन्फ़र्म हो गई है। यह फ़ोन पर वॉइस कॉल है (सिर्फ़ आवाज़): वे आपको इसी नंबर पर कॉल करेंगी। अगर इसे बदलना हो, तो यहाँ जवाब दें।
```

Samples: {{1}} टैरो रीडिंग · {{2}} बुध, 7 अक्टूबर · {{3}} दोपहर 3:00. Category Utility. "आपकी बुकिंग ({{1}})", as the Hindi `reminder`, so the sentence fits every service's name. A draft for a native speaker to read before it is submitted.

### 13. call_takeaway_hi (ticket 78: a draft, not submitted)

```
शांता राव जी के साथ आपकी कॉल से

पैटर्न: {{1}}
इस हफ़्ते का एक छोटा कदम: {{2}}

{{3}}

क्या आप चाहेंगे कि हम 3 दिन बाद एक छोटा-सा हालचाल पूछें? यह आपकी मर्ज़ी है, और आप कभी भी STOP लिख सकते हैं।
```

Quick reply buttons: `यह बुक करें`, `अभी नहीं`, `हाँ, हालचाल पूछें`, `नहीं, धन्यवाद`. {{1}} and {{2}} are the lines as typed (in the language they were written in); {{3}} e.g. `अगला सुझाया गया कदम: एक सेशन (60 मिनट, ₹799), फ़ोन पर वॉइस कॉल।` or `अभी और कुछ बुक करने की ज़रूरत नहीं है।`. Category as the English one. A draft for a native speaker to read before it is submitted.

### 14. gentle_checkin_hi (ticket 78: a draft, not submitted)

```
दिशा दिरा की ओर से नमस्ते। शांता राव जी के साथ कॉल के बाद से वह छोटा कदम कैसा रहा? आप कभी भी STOP लिख सकते हैं।
```

Quick reply buttons: `मदद मिली`, `अभी नहीं`, `शांता जी से बात`. No variables. A draft for a native speaker to read before it is submitted.
