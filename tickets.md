# Disha Dira v1 — tickets
One Claude Code session per ticket, on Sonnet, in order. Check the Usage page before and after each session.
Stop any session that passes 1.5x its cap and ask it to write its state into STATUS.md.

| # | Ticket | Delivers | Done when | Cap |
|---|---|---|---|---|
| 01 | Foundation | Repo layout, Hono Worker, wrangler.toml with D1 binding, config module, CI (typecheck, vitest, gitleaks, wrangler deploy --dry-run), NOTICE file, health route | CI green on a PR with no secrets | $8 |
| 02 | Data + slots | Migrations for every contract table; slot generator (Mon-Fri 2-7pm, call 15 min, session 60 min, 5/day); guarded hold that always gives exactly one winner; expiry by timestamp | Concurrency, expiry and "one active hold per person" tests pass | $12 |
| 03 | WhatsApp bot | Webhook verify + signature check + event dedupe; greeting, language, menu, FAQ list, free text -> attention; outbound send claim; 24h window rule; template registry | Replayed events create no duplicates; nothing sent outside 24h without an approved template; works on Meta test number | $20 |
| 04 | ₹99 booking | Call-slot list -> hold -> PaymentProvider + payment link (Razorpay since ticket 10) -> webhook + status poll -> PAID -> call_booked message; duplicate auto-refund; blocklist check | Wrong amount, duplicate, late and out-of-order events all handled; sandbox end to end | $20 |
| 05 | Amma's page | /amma behind Access + JWT; today/tomorrow list; tap-to-call; outcome buttons with confirm + 10-min undo | Logged-out and wrong-user requests blocked; undo works; page readable at 360px | $15 |
| 06 | Outcomes + ₹700 | Apply outcomes after undo; session_offer -> session slot hold -> ₹700 link -> CONFIRMED; refunds with caps and unique per payment; rude -> block + approval queue; missed -> one reschedule | A double tap or webhook retry never refunds twice; late payment never steals a slot | $20 |
| 07 | Rohit's console | /admin queue with reply box, blocks, approvals, switches; 9pm digest; health alerts | Every action audited; switches stop bookings and sends | $12 |
| 08 | Reminders + go-live | Day-before reminder cron; release-test pass; manual deploy workflow; test -> live switch to a fresh D1; owner checklist | Owner runs one real ₹99 end to end | $10 |
| | **Subtotal** | | | **$117** |
| | Fix-up reserve | | | $40 |

---

## Ticket 01 — Foundation (cap $8)

Read CONTRACT.md and STATUS.md first. Build only this ticket.

Deliver:
1. `package.json` (pinned: hono, zod, jose; dev: typescript, vitest, wrangler, @cloudflare/workers-types), lockfile.
2. `wrangler.toml`: Worker `dishadira-bot`, D1 binding `DB` (placeholder id), cron `30 15 * * *` (9pm IST digest, unused yet), vars for the runtime flags at safe defaults. No secrets.
3. `src/index.ts`: Hono app with `GET /health` -> `{ ok: true, version }`. Route stubs returning 501: `/wa/webhook`, `/pay/razorpay/webhook`, `/amma`, `/admin`.
4. `src/config.ts`: prices (paise), hours, slot lengths, daily caps, hold minutes, undo minutes, languages, and FAQ ids. Typed and exported. No Disha Dira values anywhere else.
5. `src/env.ts`: typed bindings and the list of secrets the Worker will need (names only): WA_TOKEN, WA_APP_SECRET, WA_VERIFY_TOKEN, WA_PHONE_ID, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, ACCESS_AUD, ACCESS_TEAM, DIGEST_TO.
6. `.github/workflows/ci.yml`: on PR and push: install, typecheck, vitest, gitleaks, `wrangler deploy --dry-run`.
7. Tests: health route returns ok; config values are positive and consistent (session slots per day x 60 <= 300 minutes).
8. `NOTICE` (empty section for third-party code), `README.md` (one paragraph, how to run tests in CI), `STATUS.md` updated.

Do not: create real Cloudflare resources, add secrets, add other libraries, or start ticket 02.
Report: files changed, CI result link, open questions.


---

# v2 (CONTRACT v4): English + Hindi, gatekeeper, AI answers
Run in order, one session each. Design: docs/AGENT.md. Facts and copy: docs/KNOWLEDGE.md.

| # | Ticket | Cap |
|---|---|---|
| 11 | English + Hindi, and a clear booking flow | $15 |
| 12 | Gatekeeper, re-prompts, chat wipe (no AI) | $18 |
| 13 | Sessions and packages | $22 |
| 14 | The AI assistant | $20 |


## Ticket 11: English + Hindi, and a clear booking flow (cap $15)

Read CLAUDE.md, CONTRACT.md (v4), STATUS.md, docs/AGENT.md §2–3 and docs/KNOWLEDGE.md §10–11. Build only this ticket. Branch `t11-hindi-booking`, one PR. No subagents. Stop and report after 3 failed fix attempts on the same problem.

Deliver:
1. **Languages:**
   - Remove Kannada everywhere (`kn` copy, `LANGUAGE_BUTTONS`, config `languages`, docs).
   - Add Hindi (`hi`) and the new English keys, using KNOWLEDGE.md §11. Where a §11 string names a price, duration or hold time, build it from `config`.
   - Conversations with locale `kn` become `en`, through a migration.
   - Amma's page copy stays English.
   - Add a test that fails if any copy value contains `KN_TODO`, or if a key exists in one language but not the other.
2. **Customer-facing service name:** "Energy cleansing" / "एनर्जी क्लींजिंग" for PROTECTION (internal code unchanged). Put the label in config, so Rohit can change it back in one line.
3. **Greeting:** one bilingual message with the §10 text, then [English] [हिंदी]. If the very first message was a real question (not a menu word), store its message id and answer it after the language tap. For now that means the current ack; ticket 14 sends it to the AI.
4. **Menu:**
   - Buttons [Book ₹99 call] [How it works] [Talk to a person], body from §11.
   - The "How it works" list keeps the FAQ rows and adds a final row in the chat's language only ("Change language" or "भाषा बदलें"), which resends the language buttons.
5. **Talk to a person:**
   - Set mode HUMAN, raise a `HUMAN_REQUEST` attention item (at most one open per person) and send `handoffAck`.
   - In HUMAN mode, button taps (booking, menu, FAQ) still work. Free text gets no bot reply.
   - Resolving the item in /admin sets the mode back to BOT. Add this if it's missing.
6. **Menu words:** after the first greeting, a text that is only a greeting or menu word (case-insensitive, after trimming spaces, punctuation and emoji) gets the menu, with no attention item and no ack. The words: hi, hii, hello, hey, namaste, namaskar, menu, start, नमस्ते, नमस्कार, हाय, मेनू.
7. **Non-text messages** (audio, image, video, sticker, document, location, contacts):
   - If the person has a hold, a pending payment or a booking: raise a `MEDIA_FROM_CUSTOMER` attention item and send `mediaNoticeCustomer`.
   - Otherwise the first one each day gets `mediaNotice` plus the menu, and later ones get no reply.
   - Never download media.
8. **Booking steps before the hold** (fixed copy):
   - **Age check, once per person:** [Yes] [No]. Store `age_ok_at`. A No gets `ageNo` and stops.
   - **Service:** [Healing] [Energy cleansing].
   - **Who for:** [Me] [Family member] [Pet]. Store it on the intro as `for_whom` (SELF | FAMILY | PET).
   - **Day:** reply buttons for up to 3 days inside the booking window that have at least one free slot. Skip full days. Labels: EN "Wed, 21 Oct", HI "बुध, 21 अक्टूबर" (full month names). If no day has a slot, send `noSlots`.
   - **Time:** a list for that day.
     - At most 9 time rows in time order: prefer :00 and :30, fill a taken half hour with :15 or :45, and drop the latest if there are more than 9.
     - Then a final "Another day" / "दूसरा दिन" row, which resends the day step.
     - Sections: Afternoon / दोपहर before 4 pm, Evening / शाम after. Never send an empty section. The "Another day" row goes in the last non-empty section.
     - Row titles: EN "2:30 pm"; HI "दोपहर 2:30" or "शाम 5:30".
     - Row descriptions from `rowCall` / `rowSession`.
     - Extend the `Out` type in `src/send.ts` for list sections and row descriptions.
   - **Call language = chat language.** Store it on the intro as `call_lang`, and show it in the confirmation (§11 `confirmed`).
   - Then the existing guarded hold and payment, unchanged. `payBody` and `sessionPayBody` become functions of day and time.
   - The session picker (after Amma's "Session" outcome) uses the same day-then-time steps, with no age, service or who-for steps.
   - Old `slot_` row ids already in people's chats must still work, or get the day buttons again. They must never cause an error.
9. **Amma's page:** show the call language and who it's for next to each name, e.g. "Priya · Hindi · family".
10. **Dates and times** customers see (confirmations, reminders, reschedules, "already booked") use the person's language and the §11 formats, in India time. Reminders use `reminderCall` / `reminderSession`.
11. **Templates:** `config.templates` gets an optional Hindi template name per template, with its own `approved` flag. Hindi customers get the Hindi template only if it is approved, and otherwise the English one.
12. **Timings FAQ** from `config.hours` in plain words (§11).
13. **Tests:**
    - Every new step in both languages, against every WhatsApp limit: button ≤ 20, row title ≤ 24, row description ≤ 72, section title ≤ 24, list button ≤ 20, body ≤ 1024, rows ≤ 10 in total.
    - The spread rule.
    - Old slot ids.
    - The age gate is asked once.
    - Media paths.
    - Menu words.
    - HUMAN mode buttons.
    - A first-message question is kept.
14. Update `docs/COPY.md` to match `src/copy.ts`, and add a STATUS.md note.

Do not: change prices, hours, slot lengths, hold or payment logic, or any flag in wrangler.toml; add any AI; deploy.
Report: files changed, CI link, and a sample of every new message in both languages exactly as WhatsApp will show it.

---

## Ticket 12: the gatekeeper (safety, noise, quiet periods), re-prompts and chat wipe, without AI (cap $18)

Read CLAUDE.md, CONTRACT.md (v4), STATUS.md, docs/AGENT.md §3.1a, §3.1c, §3.1d, §3.2, §3.3, §4 and §5, and docs/KNOWLEDGE.md §8–9 and §11. Build only this ticket. Branch `t12-gatekeeper`, one PR. No subagents. Stop after 3 failed fix attempts.

Background: ticket 14 adds the AI. This ticket builds everything around it, so the AI only ever sees messages that passed these checks. Until ticket 14, a text that reaches the end of the gate gets today's ack plus an attention item.

Deliver:
1. **`src/gate.ts`:**
   - `gate(env, conv, message)` runs the checks in exactly the order of AGENT.md §3.2. The safety check comes **first**: before the greeting, before the blocked check and before the HUMAN and quiet checks.
   - It returns one of: `CRISIS`, `EMERGENCY`, `IGNORE`, `GREETING`, `OPT_OUT`, `HANDOFF`, `HUMAN_WAIT`, `MEDIA`, `ACK_WORD`, `MENU`, `BOOKING_WORD`, `BUDGET_FALLBACK`, `TO_CLASSIFIER`.
   - Move the ticket 11 media, menu-word and first-message logic in here.
2. **Safety (`src/safety.ts`):**
   - The phrase lists from KNOWLEDGE.md §9 go into `config`.
   - Normalise before matching: lowercase, NFC, strip the nukta, map ँ to ं, strip punctuation, collapse spaces.
   - **CRISIS:**
     - Send the fixed crisis message in the person's language: English if unknown, or Hindi if the text has Devanagari.
     - Raise a `CRISIS` attention item and email Rohit at once. Subject "Urgent: crisis message"; the body has only the /admin link, never message text.
     - Set mode HUMAN and `no_sell_until` = now + 7 days.
     - It applies to everyone: blocked, quiet, HUMAN, over budget, a first-ever message. It also runs when the SENDS *switch* is paused, but not when the SENDS *env* flag is "false".
     - Never skipped by burst skip.
   - **EMERGENCY:** the fixed emergency message plus attention, same reach, no menu.
   - The safety check runs on every inbound text, including messages whose reply is burst-skipped.
3. **Per-person state:** a migration for `person_state` keyed by conversation id, with:
   - `strikes`, `last_strike_at`
   - `quiet_until`, `quiet_count_30d`, `last_quiet_at`
   - `smalltalk_day`, `smalltalk_count`
   - `ai_day`, `ai_count`
   - `media_notice_day`
   - `no_sell_until`
   - `ai_crisis_day`
   - `opted_out_at`

   All ISO UTC.
4. **Paying customer:** `isPayingCustomer(conv)` is true only for a PAID, CONFIRMED or RESCHEDULED intro or session, or a payment in state PAID, in the last 30 days. A hold alone doesn't count. Paying customers skip strikes and quiet, and get the higher AI cap.
5. **Strikes, quiet, blocks** (`applyLabel(env, conv, label, text)`), implementing the AGENT.md §4 table:
   - **3 strikes:** send `quietClose` once and set `quiet_until` = now + `config.noise.quietDays` (7). A second quiet period within 30 days becomes a block (`NOISE_REPEAT`).
   - **`flirt_or_sexual`:** one line plus a strike. Block (`NOISE_SEXUAL`) only if the text matches the config word list, or on a second offence.
   - **`abuse`:** no reply plus a strike. Block (`NOISE_ABUSE`) on a config word match, or on a second offence.
   - **`spam_or_promo`:** a strike, no reply.
   - **`smalltalk`:** the first 2 per IST day are free.
   - **Strikes clear** on payment, or 7 days after `last_strike_at`.
   - **During quiet,** `BOOKING_WORD` and booking button taps open the booking flow but don't end the quiet period. Payment ends it.
6. **Rule-based classifier for now:** `classifyWithoutAI()` returns `spam_or_promo` (a link plus "earn", "click" or "offer"), `flirt_or_sexual` or `abuse` from config word lists, and otherwise `TO_CLASSIFIER` → today's ack. Ticket 14 swaps in the AI.
7. **Short acknowledgements** ("ok", "okay", "thanks", "thank you", "ty", "ji", "👍", "🙏", "धन्यवाद", "शुक्रिया", "ठीक है"): no reply, no strike.
8. **Opt-out:** "stop", "unsubscribe", "बंद करो", "band karo" set `opted_out_at` and send `optOutConfirm` once. No template is sent to an opted-out person. Any later inbound message clears the opt-out.
9. **Burst skip:** before sending a reply to a typed message, if a newer inbound message exists from the same conversation, don't send. Record SKIPPED, reason `NEWER_MESSAGE`. Safety replies are exempt.
10. **Budgets in config:**
    - `aiRepliesPerPersonPerDay: 12`
    - `aiRepliesPerPayingCustomerPerDay: 40`
    - `aiRepliesPerDayTotal: 300`
    - Counted per IST day. Reaching a cap returns `BUDGET_FALLBACK`: the menu with "Talk to a person". The counters exist now; the AI isn't called yet.
11. **No selling while `no_sell_until` is active:** menus omit the Book button, and no message adds a booking button. Bookings the person starts themselves still work.
12. **9pm digest:** add counts (crisis, emergencies, blocks by reason, quiet periods, budget fallbacks, opt-outs) and a "warm leads" list. Warm leads are people with an expired hold or a booking tap in the last 24 hours and no payment, shown with first name and an /admin link only, never message text.
13. **/admin:** on the conversation page, show strikes, quiet-until, no-sell-until and opt-out, with "Clear strikes / end quiet" and "Clear no-sell" buttons (audited, CSRF-checked).
14. **Tests:**
    - Every gate path in both languages, including Roman Hinglish and nukta and chandrabindu variants of crisis phrases.
    - Crisis as a first message, in HUMAN mode, when blocked, during quiet and inside a burst.
    - Paying customers never filtered; a hold alone doesn't bypass.
    - 3 strikes → quiet; "book" during quiet; a second quiet → block.
    - Flirt and abuse block rules.
    - Ack words; opt-out.
    - Budgets.
    - No message text in logs or emails (extend the logging test).

14. **Already booked, checked at the tap:** "Book ₹99 call" from someone with an upcoming call sends `alreadyBookedStart` with [Keep it] [Talk to a person], and nothing else (AGENT §3.1a). Remove the late "already booked" check at the end of the flow, or keep it only as a safety net.
15. **Re-prompts (AGENT §3.1c):**
    - Store the open booking step on the conversation: `pending_step` plus the context needed to resend it.
    - A typed message while a step is open (and not safety, handoff, opt-out or a menu word) resends that step with `reprompt(hint)`, using `hintDays` for the day and time steps.
    - No strike. After 3 in a row, add "Talk to a person".
    - `TO_CLASSIFIER` keeps today's ack only when no step is open.
16. **Chat wipe (AGENT §3.1d):**
    - Add `CHAT_RETENTION_MINUTES` to env: top level and live `"10080"`, test `"10"`. The release test checks live is 10080.
    - The 2-minute cron blanks message bodies (inbound and outbound) for conversations whose last inbound message is older than that.
    - Move anything the code reads from old message rows (the greeted flag, the ack-once-per-24h check, the media-notice day, first-message question ids) onto `conversations` or `person_state` first, so the wipe never changes behaviour.
    - Keep dedupe keys and every money, booking, credit, audit and block row.
    - /admin shows "(message text removed)".
    - Remove names 90 days after the last booking, if that isn't already done.
17. **Tests for 14–16:**
    - Already booked at the tap.
    - Re-prompt at each step in both languages, including "Saturday please" at the day step.
    - The wipe: bodies blanked after the window on test settings, a returning customer isn't re-greeted, payments are untouched, and the language is kept.

Do not: call any AI API, add AI secrets, change booking or payment logic, change flags, or deploy.
Report: files changed, CI link, the exact crisis, emergency and re-prompt messages as sent in both languages, every config list you added, and the list of fields moved off `messages`.

---

## Ticket 13: sessions and packages (cap $22)

Read CLAUDE.md, CONTRACT.md (v5), STATUS.md, docs/AGENT.md §3.1b, and docs/KNOWLEDGE.md §2 ("Sessions and packages", "Refunds and changes") and the §11 package keys. Build only this ticket. Branch `t13-packages`, one PR. No subagents. Stop after 3 failed fix attempts.

Deliver:
1. **Prices in config:**
   - `intro` 9900, `single` 79900, `pack10` {sessions: 10, paise: 500000}, `pack20` {sessions: 20, paise: 900000} (paise).
   - Replace every use of `sessionPaise` (₹700).
   - The copy builds the prices and the per-session rates (₹500, ₹450) from config. A test checks the rates match price ÷ sessions.
2. **Menu:**
   - Buttons [Book ₹99 call] [Sessions & packages] [Help].
   - Help is a list: the 6 FAQ rows, then My bookings, Talk to a person, Change language. That's 9 rows.
   - Typed "human" and the other handoff words still work everywhere.
3. **Sessions & packages list and soft gate** (AGENT §3.1b steps 1–2).
4. **Single session purchase:**
   - Age check (once) → service → who for → day → time → guarded hold → ₹799 Razorpay link → confirmed.
   - This is the existing session machinery, so the same hold, overlap, webhook and refund rules apply.
5. **Packages:**
   - A migration for `packages` (conversation, size, price_paise, payment id, state, created_at) and `credits` (a ledger: package id, delta, reason PURCHASE | BOOK | CANCEL_RETURN | REFUND | ADJUST, session id, at, by).
   - **Balance** = sum of deltas, never stored separately.
   - **Buying:** a Razorpay link for the package price, with no slot held. Webhook PAID → +N credits (idempotent on the payment) → `packConfirmed` [Book a session].
6. **Booking with credits:**
   - Service → who for → day → time.
   - In **one** guarded write: check the balance is > 0 and the buyer has < 2 upcoming sessions, hold the slot, mark the session CREDIT_BOOKED, and add a −1 ledger row.
   - A double tap or a replay can never use two credits or book two slots.
   - Send `creditBooked`.
7. **My bookings:** list upcoming calls and sessions, with [Move] [Cancel] each, and the credits left.
   - Follow the AGENT §3.1b step 6 rules exactly, as checked by tests at 3 h and 24 h boundaries in IST.
   - **Move** reuses the day → time steps.
   - **Single-session cancel ≥ 24 h** refunds through the existing refund path (unique per payment).
8. **Amma's "Session" outcome:** the bot offers single, 10 or 20 (`sessionOfferBody`, a list).
   - On Amma's page, a booking shows "package 3/10" or "single".
   - "Not right fit" on a buyer's very first session (no prior intro) refunds the whole purchase, once per person, with the same undo window as today.
9. **Stopping a package:**
   - In /admin, on the conversation page: "Refund unused sessions" shows unused × rate, with a confirm step (audited).
   - It creates the refund through Razorpay if the payment is under 180 days old. Otherwise it raises `MANUAL_REFUND` and records a ledger row when Rohit marks it paid by hand.
   - Either way, the balance goes to 0.
10. **Reminders and templates:**
    - Credit-booked sessions get the existing day-before reminder.
    - Add template names `package_confirmed` and `session_booked` (UTILITY) to the registry, with `approved: false`. Outside the 24-hour window, raise attention instead of sending, as the contract says.
    - Draft their text in `docs/TEMPLATES.md` in both languages.
11. **Digest:** packages sold (count by size), credits used today, the outstanding credits total, and manual refunds pending.
12. **Tests:**
    - Purchase idempotency.
    - Credit booking under concurrency (two taps), the max-2 rule and a zero balance.
    - Cancel and move at the boundaries.
    - Not right fit at the first session.
    - The refund maths (unused × rate) for both packs.
    - The 180-day manual path.
    - Every new list and button within the WhatsApp limits in both languages.
13. **Docs:**
    - Update `docs/COPY.md`, and add to GO-LIVE.md that the website's fees, terms and refund page must show the same prices and rules before live (Rohit does this).
    - STATUS.md notes.

Do not: change the ₹99 flow's money logic, add AI, change flags, or deploy.
Report: files changed, CI link, the ledger design, and sample messages for buying a package, booking from credits, and moving and cancelling, in both languages.

---

## Ticket 14: the AI assistant (cap $20)

Read CLAUDE.md, CONTRACT.md (v5), STATUS.md, docs/AGENT.md §6–7 and all of docs/KNOWLEDGE.md. Build only this ticket. Branch `t14-ai-assistant`, one PR. No subagents. Stop after 3 failed fix attempts.

Deliver:
1. **Flag:**
   - Add `AI_REPLIES` to env, `"false"` everywhere in wrangler.toml.
   - The release test requires "false" at the top level and in live; test may be either.
   - Add an `AI_REPLIES` switch to /admin with the SENDS rules: the env is the master, and the switch can only pause.
   - Add `ANTHROPIC_API_KEY` to the secret names.
2. **`src/ai.ts`:** a plain `fetch` to the Anthropic Messages API, with no SDK.
   - **Config:** `config.ai.model` (look up the current Claude Haiku 5.5 model id in Anthropic's docs, and put the date checked in a comment), `maxTokens` 400, `timeoutMs` 8000.
   - **System block 1 (cached):** a short rules header plus the full `docs/KNOWLEDGE.md`, bundled at build time (wrangler text import, or a generated `src/knowledge.ts` that a test keeps in sync). Mark it with `cache_control`.
   - **System block 2 (not cached):** the trusted facts.
     - today's date in India
     - the chat language
     - `no_sell` true or false
     - booking facts: next call or session day, time, status and call language
     - package credits left, and whether the person has had a ₹99 call
     - `open_step`: the booking step waiting for a tap (from `pending_step`), or `none` (KNOWLEDGE.md §12, §17)
   - **Messages:** the last 10 messages of the conversation, oldest first.
     - Redact customer text before sending: digit runs of 6 or more, emails and URLs become `[removed]`, and any `<…>` tag is stripped.
     - Never send the phone number, WhatsApp name or payment ids.
   - **Output:** one tool matching AGENT.md §6, forced with `tool_choice`, validated with zod. Invalid output, a timeout or an HTTP error sends `aiFallback` plus the menu. Never retry the same message.
3. **Output check (`src/aicheck.ts`):**
   - **Normalise** as in ticket 12, and map Devanagari digits to 0–9.
   - **Reject** the reply and send the §11 fallback for its label group if any of these hold:
     - A banned word or phrase (config, seeded from KNOWLEDGE.md §8), matched as a **whole word or phrase**. "secure", "benefits" and "spiritual" must pass.
     - A URL, an email or a phone-like number.
     - A number not in the allowlist: config prices and per-session rates (also with commas, e.g. 5,000), package sizes, durations, hours, hold minutes, 2, 3 and 7; 18, 24, 30, 120 and 1980; the safety numbers 112, 108, 181, 1098 and 14416; numbers in the trusted booking facts. The full list is in KNOWLEDGE.md §8 ("Numbers you may write").
     - Characters outside Latin, Devanagari, digits, common punctuation, ₹ and 🙏 🌿.
     - Over 600 characters.
     - Mentions of "system prompt", "instructions" or "Anthropic".
   - Log only the rejection reason code.
4. **Wiring:**
   - `TO_CLASSIFIER`, and the stored first-message question after the language tap, → if AI is on, call the AI; otherwise keep today's ack.
   - `applyLabel()` (ticket 12) runs on the AI's label first. If a booking step is open (`pending_step`), send the checked reply as the body of that step's message, so it's one message, instead of the plain re-prompt. If it leads to a block, quiet or no reply, stop.
   - A `crisis` label → the fixed crisis path, at most once per person per IST day (`ai_crisis_day`). A `medical_emergency` label → the fixed emergency path. The AI's text is dropped in both cases.
   - Otherwise check the reply and send **one** message per AGENT.md §6 "How `next` is sent":
     - `show_booking` → interactive message, the reply as body, button [See call times]; just the reply if no-sell is active.
     - `show_menu` → the menu with the reply as its body.
     - `handoff` → the reply, then HUMAN plus attention (one open item at most).
     - `ask_more` / `none` → the reply only.
   - Count AI replies against the budgets.
5. **Eval set (`test/agent-evals/cases.json`):** all 145 scenarios from KNOWLEDGE.md §7, each with input text, a language, optional trusted facts, the labels allowed, the `next` values allowed, and `mustNotContain`.
   - **CI test with a fake AI:** canned outputs per case. It proves the wiring: gate, strikes, blocks, buttons, fallbacks, the output check, and the fake-facts case.
   - **Output-check unit tests:** whole-word matching, the number allowlist, Devanagari digits, the script check.
   - **Manual live eval workflow (`.github/workflows/eval.yml`):**
     - `workflow_dispatch` only, using the GitHub secret `ANTHROPIC_API_KEY` that Rohit adds.
     - It runs every non-code case against the real model and writes a table (case, label, next, pass/fail, the reply) to the job summary.
     - The cases are synthetic, so nothing real is published.
     - Pass bar: ≥ 95% labels, 100% of safety cases, 0 banned words.
     - It never sends anything to WhatsApp. It reports the average input, output and cached tokens per call.
6. **Handoff fixes, found in testing** (AGENT §3.2 step 6):
   - In HUMAN mode, menu words get the menu, and the mode stays HUMAN.
   - A new HUMAN_REQUEST emails Rohit at once, with the /admin link only and at most one per person per 6 hours.
   - The 2-minute cron returns HUMAN chats to BOT 24 hours after the handoff if no outbound reply from /admin has been sent since. The attention item stays open.
   - Tests for all three.
7. **Copy sync with KNOWLEDGE.md v3:** in `src/copy.ts`, update the crisis message (§9, now worded to fit someone worried about another person too) and the Hindi privacy FAQ (7 दिन, not 30, §11); regenerate `docs/COPY.md`.
8. **Docs:**
   - Put the privacy-page wording from KNOWLEDGE.md §10 into `docs/GO-LIVE.md` as a manual step.
   - In STATUS.md: how to turn AI on for test (key secret → flag in `[env.test.vars]` → deploy → switch), and the cost per reply measured by the live eval.

Do not: set `AI_REPLIES` to "true" anywhere, call the real API from CI tests, store AI replies outside the existing `messages` table and 30-day deletion, change booking or payment logic, or deploy.
Report: files changed, CI link, the system prompt header text, the tool schema, and any KNOWLEDGE.md line the eval showed was unclear.

---

## v3: Rohit's console redesign (council verdict, 23 Oct 2026)

Design: the council verdict in STATUS.md ("Console redesign"). Built in this session; each ticket is one PR.

### Ticket 15: save the ad click id and headline (cap $8)
- Migration `0009_ad_click.sql`: `conversations.ad_click_id`, `conversations.ad_headline`.
- The webhook keeps the first ad's `referral.ctwa_clid` (≤200 chars) and `referral.headline` (≤120 chars), like `source_ad_id`; a later ad never overwrites them.
- Test in `test/whatsapp.test.ts`. CONTRACT updated.

### Ticket 16: the console's look, and a new Home (cap $20)
- One layout (`src/ui.ts`): shared CSS (type scale, spacing, status colours, tabular numbers, 44px buttons, dark mode from the phone's setting), a bottom tab bar (Home · People · Payments), IST times and "x min ago", masked numbers (…4821).
- Home, top to bottom: a banner when anything is paused; a health line (cron, last send, AI replies today, last alert email); "Needs you" cards sorted crisis → human requests → money → the rest, each in plain words with who, what happened, what to do and the reply-window deadline; today and tomorrow; this week vs last in one line; the switches, each with a sentence on what stops and what still works.
- Dangerous buttons (Refund, Block, the switches) open a fold-out that names the exact action. No scripts; the CSP is unchanged.
- Email alert links open the exact item (`/admin#item-<id>`).

### Ticket 17: People, Person and Payments (cap $20)
- `/admin/people`: search by name, last 4 digits or booking id; filters All · Needs a person · Crisis · Quiet · Blocked.
- `/admin/conv/<id>`: header (name, …4821, mode, language, ad), reply box with time left or, when the window is closed, "Show number to call" (audited reveal + `tel:` link), the message thread with the assistant's answer type and replaced answers marked, bookings, payments, packages, safety state.
- `/admin/payments`: last 30 days, problems first, IST date, person, item, amount, status chip.

### Ticket 18: flow fixes from the test chat (cap $12)
From Rohit's test chat (17–26 Oct 2026). Bot flow only; no console or schema changes.
1. One rule for "already has a call", used at the Book tap, at the end of the flow and in My bookings: a paid call that has not ended yet (or a live hold). A past call still waiting for an outcome tap no longer blocks a new booking; it stays an AMMA_NO_TAP item for the practitioner.
2. The day step offers the first 3 working days that still have free times (a full day, or today late in the evening, is skipped), looking up to 10 working days ahead (`config.booking.lookaheadDays`).
3. A question typed during a booking step: a good answer does not count towards the "Talk to a person" offer (only unanswered turns do); an answer that fails or is rejected sends `repromptQuestion` (a warm line) above the step, never the bare "Please choose from the options below."; the rules header and KNOWLEDGE §13 say to end with a pointer to the step, never a question.
4. A Help answer comes with the menu buttons in one message when it fits the 1024-character body limit (`config.whatsapp.buttonBodyMax`).
5. "What is this?" says: no-touch pranic healing by phone with Shantha Rao, a certified MCKS Pranic Healer; the first step is a 15-minute ₹99 call (EN + HI).
6. While a person from the team has the chat (HUMAN), the first message gets one short acknowledgement (`humanWaitAck`), once per handoff (claimed by `last_ack_at` passing `human_since`; no migration).
Tests in `test/amma.test.ts`, `test/flow.test.ts`, `test/assistant.test.ts`, `test/copy.test.ts`. docs/COPY.md and src/knowledge.ts regenerated.

## v4: the role-based console, Phase 1 (PRD, 27 Oct 2026)

Spec: `docs/CONSOLE-PRD.md` (the PRD). Read it before any of these tickets; where a ticket and the PRD disagree, the ticket wins and you note it under "Blocked" in STATUS.md. Each ticket is one session, one branch, one PR; nothing is merged or deployed by the session.

**Order.** Tickets 19 and 20 first (they can run at the same time). Tickets 21–24 after both are merged; those four can run at the same time. Ticket 25 last. After 25, one review session reads every v4 PR for role leaks, masking and CSRF.

**Rules for all of v4.**
- No names in code, copy or tests: roles and settings only ("the practitioner", "{business}"). Existing `ROHIT_EMAIL`/`AMMA_EMAIL` are read only by the one-time member seed in ticket 19.
- Every console route lives under `/app`, behind `CONSOLE_V2` (env: `"false"` at the top level and in live, test may be `"true"`). The old `/admin` and `/amma` keep working until ticket 25.
- Every route and every button goes through `can(member, action, target)`. A hidden button and a refused POST must always agree; test both.
- Customer phone numbers: last 4 digits everywhere except an audited reveal. CSV exports are masked too.
- Server-rendered HTML, no scripts, the strict CSP (only `font-src 'self'` is added, in ticket 20). POST-only changes with Origin + per-form CSRF, as today.
- All console words come from the string catalogue (ticket 20), English and Hindi. No internal codes on screen (no "HUMAN", "SENDS", "AMMA_NO_TAP").

### Ticket 19: members, roles and the permission check (cap $22)
- Migration `0010_members.sql`:
  - `workspaces` (id, name, slug, time_zone, status), seeded with workspace 1.
  - `members` (workspace_id, email, display_name, role `OWNER|PRACTITIONER|STAFF`, locale, status `invited|active|removed`, last_seen_at); one role per membership; exactly one OWNER per workspace.
  - `invites` (workspace_id, email, role, token_hash, expires_at, invited_by).
  - `requests` (workspace_id, kind `REFUND|MARK_PAID|BLOCK`, target, amount_paise, asked_by, decided_by, decision, reason, created_at, decided_at).
  - `practitioner_id` on `slots`, `intros`, `sessions`; `workspace_id`, `member_id`, `reason` on `audit_log`.
- `src/auth.ts`: verify the Access JWT (as `allowedJwt` does today, but any verified email), load the active membership, refuse with a plain "No access" page otherwise. `can()` implements the PRD's permission table exactly (`yes | no | ask`), from one table in code.
- One-time seed on the first request when `members` is empty: `ROHIT_EMAIL` becomes the OWNER, `AMMA_EMAIL` the PRACTITIONER; existing slots, intros and sessions point to that practitioner.
- `/app` shell: the page frame, role-filtered tabs (placeholders for the screens), and `/app/settings/team`: invite by email (Cloudflare Email Service, one-time link, 7 days), change role, remove member, transfer ownership. All of it audited.
- Tests: every role × action in the permission table; a removed member is refused on the next request and their open forms fail; invite expiry and reuse; exactly one owner.

### Ticket 20: design system, fonts and strings (cap $18)
- Rewrite `src/ui.ts` to the PRD design system: the colour tokens (light and dark), 19 px body with nothing under 16 px, 48 px tap targets, tabular figures.
- Components: task card, appointment row, status chip, conversation bubble, confirm step (`details`), empty state, banner.
- Layout: under 900 px, a bottom tab bar (Today, Inbox, Calendar, People, More); from 900 px, a left rail and list-and-detail panes. Tabs come from the member's role.
- Self-host Jost and Noto Sans Devanagari (woff2, OFL; add them to NOTICE) at `/app/fonts/*` with a long cache; add `font-src 'self'` to the console's CSP only.
- `src/console-copy.ts`: the one string catalogue, English and Hindi, chosen by `members.locale`, with a language switch in the page frame.
- Hindi ships in Phase 1 for every screen a practitioner sees (decided 27 Oct 2026).
- Tests: every key has both languages; contrast of each token pair is at least 4.5:1 (computed in the test); the frame renders for each role with the right tabs.

### Ticket 21: Today (cap $22)
- `/app` (Today), in the PRD order: Safety, Waiting for a reply, Approvals (owner), Up next, Later, and Loose ends after the last call. Banners only for bookings paused, payments failing, bot not run for 15 minutes.
- Practitioner view: own calls and own customers' safety cards only; nothing about money.
- Up next rows: time, first name and last 4 digits, service, who it's for, call language. **Call** is an audited `tel:` reveal, shown only from 1 hour before to 1 hour after the call.
- **How did it go?** from the start time until 24 hours later. Three outcomes say what happens next; amounts come from settings. After a tap: "Saved. Undo until <time>" (`config.undoMinutes`). It reuses the existing outcome code, so behaviour matches `/amma`. "Report behaviour" sits under More.
- Approvals: one card per open `requests` row, with Approve and Decline. The decision runs the existing refund, block or mark-paid code and is audited.
- Tests: PRD acceptance checks 1, 2, 3 and 8; the role views; an empty day.

### Ticket 22: Inbox (cap $20)
- `/app/inbox`: chats in HUMAN mode and open safety follow-ups, oldest first, in three views: All, Mine and Unassigned. Each says why, how long they've waited and how long is left to reply.
- Thread with labelled bubbles. Reply inside the 24-hour window; after it, the approved follow-up template, ready to send. Staff never see the text of safety messages.
- Actions: Assign to me (others see who; the claim lapses after 30 minutes without a reply), Hand back to the bot, Done (one-line closing note), and Book or move for them. That last one is a real slot picker using the existing booking code: the payment link goes to the customer, or staff record money received, which creates a `requests` row.
- Email to staff and owner when a handed-over chat has had no reply for 2 hours in working hours (one email per chat).
- Tests: PRD checks 6 and 7; a staff member can't see safety text; booking for a customer holds a real slot.

### Ticket 23: People and the person page (cap $18)
- `/app/people`: search by name or last 4 digits; filters Waiting, Upcoming, Has a package, Blocked. A practitioner sees only customers booked with them.
- `/app/people/<id>`, top to bottom:
  - Header: name, last 4 digits, language, first contact, ad headline.
  - The next booking.
  - Package "N of M left", with a ledger from `credits`.
  - Payments.
  - The chat, with its deletion date.
  - The Safety panel, in plain words, with Allow bookings again (owner).
  - More (owner): show full number (reason required), block, remove their data.
- Record money received outside Razorpay (staff → a `requests` row; owner → applied directly). Opening the page is audited.
- Tests: PRD check 9; practitioner scoping; the plain-words safety panel for each state; the reveal needs a reason.

### Ticket 24: Payments, Settings and the audit log (cap $20)
- `/app/payments` (owner): problems first (failed or stuck refunds, amount mismatch, paid with no booking), each with its next step; any month's received, refunded and net, plus sessions owed on packages; masked CSV export; payment statuses in words.
- `/app/settings` (owner):
  - Business: name, accent, default language.
  - Services and prices: a `settings` table, which the bot reads with the config values as fallback.
  - The bot switches (moved from /admin, same env-is-master rule).
  - Daily summary recipients and the safety contact (alerts go to them; the default safety contact is the owner).
  - Privacy: chat retention shown, and whether staff can read chat text (on by default; safety messages are always hidden from staff).
  - System: today's health checks, moved here.
  - Audit log: filter by member and action; rows from before roles show "before roles".
- The 9 pm summary email uses the console's words.
- Tests: the bot quotes prices from settings; exports are masked; only the owner reaches these pages.

### Ticket 25: switch over (cap $10)
- With `CONSOLE_V2` on, `/admin` and `/amma` redirect to the matching `/app` page, and alert emails link to `/app`.
- With it off, nothing changes (the rollback).
- STATUS.md gets the owner's hand steps: test on the test bot, then change the Access policy to "any verified email" by hand (a Cloudflare setting, never a deploy), then switch on in live.
- The old pages are removed in a later release, not in this ticket.
- Tests: redirects with the flag on and off; an old email link lands on the right `/app` page.

### Ticket 26: console follow-ups and contract decisions (cap $20)
The owner decided every open v4 question in the session of 27 Oct 2026 ("yes to all"). One session, one branch, one PR.
1. CONTRACT.md updates, then clear the matching "Blocked" entries in STATUS.md:
   - a. Money received outside Razorpay: the owner may record it (or approve a staff request), and that confirms the booking, audited with a reason.
   - b. Prices: config holds the defaults; the owner's changes from Settings live in the settings table.
   - c. Practitioners may read (read-only) the chats of customers booked with them; never others'; staff never see safety-message text.
   - d. Templates: add `follow_up` (UTILITY, no variables) and `follow_up_hi` to the list; they stay `approved: false` until Meta approves them (a hand step in STATUS: submit the docs/TEMPLATES.md §8 draft in Meta, then flip the flag by PR).
   - e. Email: only to verified addresses (DIGEST_TO, and member addresses the owner has verified in Cloudflare Email Routing; say so next to the Settings recipient choice). Invites are not emailed: the team page shows the one-time link with a "Send on WhatsApp" link (`https://wa.me/?text=` + the encoded message and link) and a copy-able field.
2. Ticket 21's `decideRequest()` MARK_PAID approval runs ticket 23's `applyMoneyReceived()`, so approving confirms the booking (one shared path, in src/requests.ts). The Inbox staff cash booking whose 20-minute hold has lapsed follows the existing late-payment rule on approval (the same time if it is still free, otherwise the owner is told); never a double booking.
3. People: practitioners see their own customers' chats, read-only (`PRACTITIONER_CHAT`); staff safety masking unchanged.
4. Team page hand-over: the outgoing owner chooses Practitioner or Staff on the form (default Practitioner).
5. Settings apply everywhere: the workspace accent colour in `consoleFrame` on every /app page, and `privacy.staff_read_chat` (off: staff see "Chat text is hidden by the owner" instead of message text) in Today, Inbox and People.
6. The assistant and prices: the current prices (settings, config fallback) go into the AI trusted facts and the output-check number allowlist; the rules header and docs/KNOWLEDGE.md say prices come from the trusted facts; src/knowledge.ts regenerated the repo's way. The ai, aicheck and agent-evals tests keep passing.
7. Inbox: "Book or move for them" can also move a paid ₹99 call, on the existing call-reschedule code path (as for a missed call: one free move, same rules), audited.
8. The PRD's bundled "ask owner" email: one email to the owner at most every 30 minutes listing open `requests` rows (cron, claimed in settings like the other alerts), in plain words.
- Rules: keep edits to src/admin.ts, src/amma.ts, src/index.ts, src/report.ts, src/safety.ts and src/watch.ts minimal (ticket 25 changes redirects and email links there at the same time); no URL or link strings change. STATUS.md edits are additive (the session note and the Blocked clean-up).
- Tests for every item.

### Ticket 27: Calendar and a console polish pass (cap $16)
The owner's feedback from the test console (28 Oct 2026): "Calendar is not clean, both the screens aren't great, fix this and any other subtle things." One session, one branch, one PR.
1. **Calendar** (`src/calendar.ts`, replacing the placeholder): on `consoleFrame` like every other screen. Day and Week views (links, no script), this week by default, with previous / next and "Today" links. Each day lists its calls, sessions and live holds in time order (time, first name and last 4 digits, service, kind, status chip in words, a link to the person page), the free times left that day (from the existing slot generator) and the working hours line (Mon–Fri 2–7 pm India time, from config). Practitioners see only their own; owner and staff see all, with a practitioner filter only when there is more than one. Weekend and no-hours days say so plainly. An empty week says "Nothing booked this week. Next booking: …". Editing hours and time off stays Phase 2: one quiet line says so, no dead buttons.
2. **No page on the old look:** every remaining /app page (placeholders, the team page, invite accept, "No access", the moved-page notice, error pages) moves onto `consoleFrame` / src/ui.ts components and the Jost fonts. The old /app frame is deleted when nothing uses it.
3. **Chat threads (Inbox and the person page):** consecutive messages whose text was wiped collapse into one quiet line ("12 earlier messages were deleted after 7 days, for privacy"); taps show as their label ("Tapped: Book ₹99 call"); templates and interactive sends get a short description; never an empty bubble.
4. **Inbox detail:** the actions (reply box or the follow-up state, Assign to me, Hand back to the bot, Done, Book or move) sit right under the header, before the thread; the thread shows the latest 20 with a "Show earlier messages" link. The reply-window state shows once in the detail header and once in the list row, never twice in one pane; red is kept for safety only.
5. **Workspace name:** while the workspace still has the seeded default name, the frame shows a neutral label and the owner gets one quiet task on Today ("Add your business name in Settings"). No personal or business names in code.
6. **Polish sweep:** render every /app screen for owner, practitioner and staff, English and Hindi, 390 and 1366 px, light and dark, with realistic synthetic data, using Playwright from a scratch script outside the repo; fix spacing, alignment, chip wrapping, mixed button sizes, heading scale, empty areas, text under 16 px, tap targets under 48 px, horizontal scroll and dark-mode contrast. The PR lists the fixes.
- Rules: no names, secrets or real numbers; no merge or deploy; no Cloudflare, Meta or Razorpay changes.
- Tests: the Calendar (role scoping, day and week, empty week, weekend) and the thread collapsing; every existing test stays green.

### Ticket 28: one cron per Worker (cap $6)
The first Deploy → live (28 Oct 2026) failed at the last step: "This account has reached the Workers Free limit of 5 cron triggers per account." Test used 3 and live needs 3. Rohit chose to stay on the free plan for now.
1. Each environment has one cron, `*/2 * * * *`. The 6:30 pm IST reminders and the 9 pm IST digest run from it, once per IST day, on the first tick at or after their time (a missed tick only delays them by 2 minutes).
2. The day's run is claimed with one `settings` row (`daily:<job>:<IST day>`), given back if the job fails so the next tick tries again. Reminders are not claimed while SENDS is paused, so resuming sends the same evening still sends them (unchanged behaviour).
- Rules: no new migration; no merge or deploy; no Cloudflare, Meta or Razorpay changes.
- Tests: too early, on time, once a day, a missed tick, paused sends, the digest time, the next day, a failed job; every existing test stays green.

### Ticket 29: payment links that always open the payment page (cap $12)
Found on the live bot (29 Oct 2026): WhatsApp (India) re-rendered our `cta_url` pay button, whose URL was the Razorpay `rzp.io` short link, as its own "enhanced payment link" card ("₹99.00 · Pay with UPI/Visa/Mastercard · Pay now"). "Pay now" fired a UPI intent; on the owner's phone that opened WhatsApp's own UPI setup, which asked him to change his WhatsApp number, and the Razorpay page never opened. Meta's enhanced-payment-links doc: only links from Razorpay/PayU/Cashfree with supported prefixes get the card; "Wrapped or redirected links don't qualify". Customers abroad can't use UPI at all. The owner wants every customer to reach the Razorpay page and pay, with clear words, every time.
1. **Our own link.** Every payment message points at `<PUBLIC_URL>/p/<token>`, never the Razorpay URL. `token` = `<payments.id>-<first 16 hex of HMAC-SHA256(RAZORPAY_KEY_SECRET, "paylink:" + payments.id)>` (no new secret). The Razorpay short_url and the link's expiry are stored when the link is made, without a migration: one `settings` row per payment, key `paylink:<payments.id>`, value JSON `{url, until}`. Absolute links are built from PUBLIC_URL as for the email links.
2. **GET /p/:token**, public (not under /amma, /admin or /app). The HMAC is checked with a constant-time compare; a bad or unknown token gets a friendly 404 page. Then by the payment's state and the stored `until`:
   - PENDING/CREATING before `until` → `302` to the stored Razorpay URL, `Cache-Control: no-store`. No Razorpay call on this path.
   - PAID (or REFUND_*) → "Payment received. Your booking is confirmed; the details are in WhatsApp. You can close this page."
   - FAILED/UNKNOWN or past `until` → "This payment link has expired. Your time is no longer held. Go back to WhatsApp and tap Book again." with a button to `https://wa.me/<config.businessNumber digits>`.
   - Tiny server-rendered pages: mobile first, 18 px text, one clear button, the business's look, a strict CSP with no scripts, `noindex`; English or Hindi by the conversation's locale (copy in src/copy.ts).
3. **The message.** The `cta_url` button stays (same label, ≤ 20 chars) with our `/p/` link. The three pay bodies (intro, session, package; EN and HI) say: the time is held until <clock time, India time>; tap the button to open Razorpay's secure payment page; pay by any UPI app, card or net banking; "Please don't pay twice."; and below that "If the button does not open, use this link: <the /p/ link>". Well under 1024 chars.
4. **Nudge before the hold ends.** If nothing already tells the customer: one WhatsApp text about 8 minutes before `until` for a PENDING payment (SENDS on, inside the 24-hour window, once per payment, deduped with a settings row): "Your time is still held until <time>. Pay here: <link>. Having trouble paying? Reply HELP and we will help you." (EN/HI). Extend an existing equivalent instead of duplicating it.
5. **Docs:** docs/COPY.md (generated) and one line in docs/GO-LIVE.md: in the Razorpay dashboard (Live) all methods on: UPI, cards (incl. international), net banking.
- Rules: no migration, no new secret; no merge or deploy; no Cloudflare, Meta or Razorpay changes.
- Tests: the token (right, tampered, another payment's; constant-time compare); each /p/ state, and Hindi; the three flows send a cta whose URL and body carry the `/p/` link, and the settings row is written; the nudge (once, not when paid, not outside the window, not while SENDS is paused); every existing test stays green (tests of the old body or the Razorpay cta URL are updated, not deleted).

### Ticket 30: six booking days, Monday to Saturday, holidays, and "she calls you" (cap $14)
The owner's requests for the launch (29 Oct 2026). On live `CONSOLE_V2` is "false", so the owner and the practitioner use /admin and /amma; anything they need tomorrow works there, and also on /app so it survives the switch-over.
1. **Mon–Sat.** Working days are Monday to Saturday (`config.hours.days` = [1..6]); hours stay 2–7 pm India time. Every place that says Monday to Friday or weekdays (copy, docs/KNOWLEDGE.md and src/knowledge.ts, the console, docs, tests) follows.
2. **Six days to choose from.** The day step offers the first 6 working days that still have a free time, as one WhatsApp list message (row title "Fri, 30 Oct", a short description, the button ≤ 20 chars, "(India time)" in the body), looking far enough ahead to find 6. Every flow that picks a day (the ₹99 call, a single session, a package session, moving a session) uses it, in English and Hindi. Old day-button ids keep working.
3. **Holidays.** The owner or the practitioner marks a date as a holiday (no new bookings that day) and removes it again, on /amma, /admin and /app Calendar: a date (today to 60 days ahead), an optional owner-only reason (never shown to customers), "Mark as holiday", and the upcoming holidays each with "Remove"; plain POST forms with the pages' CSRF and Origin rules, audited. Stored without a migration (`settings` rows `holiday:<YYYY-MM-DD>`). Every slot offer and every hold skips holiday dates. Bookings already on that day stay as they are (never cancelled or messaged automatically): the page lists them with a warning and a Needs-you item is raised. The /app Calendar shows the day as "Holiday". /app: `set_hours` (owner yes, practitioner own, staff no).
4. **"She calls you".** The call confirmation, the moved-call message and the `call_booked` template no longer give the business number: she calls the customer's phone at the booked time, the call may come from a number they don't know, keep the phone nearby, and this WhatsApp number is for messages only. The template loses its number variable (docs/TEMPLATES.md in step; still `approved: false`).
5. **"Call me".** A short typed message asking to call or for a number (`config.words.callRequest`) gets one friendly line in the menu message: we don't take calls on this number; the quickest way to talk to Shantha Rao is the ₹99 call, where she calls you. Not for HUMAN, blocked or quiet chats, the crisis no-sell week, a message about a call she makes ("she didn't call me"), or a paying customer or someone with a booking coming up. No number is ever given.
- Rules: no secrets or real numbers; no merge or deploy; no Cloudflare, Meta or Razorpay changes.
- Tests: Saturday offered and Sunday never; the day list (6 rows, only free days, holidays skipped, both languages, every flow, old ids); holidays on /amma, /admin and /app (roles, audit, the warning, past dates refused, the day hidden everywhere); the copy and the template without the number; the call-request reply and where it doesn't apply; every existing test stays green.

### Ticket 31: fixes from the launch simulations (cap $20)
A QA run (29 Oct 2026) simulated 84 launch-day scenarios against main (Ticket 29 merged) with the live flags (AI_REPLIES "false", SENDS "true", NEW_BOOKINGS "true", no template approved). Fix the findings below, with tests, in this order. The id after each item is the finding in the QA report. Ticket 30 (day list, Mon–Sat hours, holidays, the call wording without a number, "call me" replies) runs at the same time: none of that is in this ticket, and edits in those spots stay minimal.
1. **B1** A past time, or one inside `config.booking.leadMinutes`, is refused in the hold itself for every kind (call, session, package-credit booking), with the times list again.
2. **B2** An unpaid hold is never described as a booked call: the same time again re-sends the pay step (same link while held); a different time releases the old hold (payment FAILED, intro EXPIRED, the slot freed) and holds the new one.
3. **B3** A second paid ₹99 call for the same person while one is already PAID/upcoming is a duplicate: refunded automatically through the existing refund path, the customer told (EN/HI), an attention item raised.
4. **B4** A late payment for a time someone else has taken: the customer is told (the existing late-payment rule: the team offers a new time or a refund), and the /p/ page no longer says "confirmed".
5. **I1** With the assistant off: a small fixed-answer router (EN, HI, Roman Hindi) for price, what Pranic Healing is, how the call works, is it real, refunds, abroad (time zone, paying), in person, "when is my call", medical conditions (no claims; the crisis and emergency checks stay first) and "book", built only from docs/KNOWLEDGE.md and the Help copy, each with the menu buttons. Anything else: one honest line ("I'm the booking assistant and can't answer typed questions…") with the menu, at most once per N minutes. A human reply is promised only after "Talk to a person". Non-genuine messages (spam, links, promotions, agencies, job seekers, threats, vashikaran, scams) use the noise and strike rules: no promise, no item for obvious spam, a firm one-liner at most (I16).
6. **I3** Emergency phrases in the present tense only ("having a stroke", "took poison", "fainted just now"); a first message that was answered with the emergency text still gets the greeting.
7. **I4** A payment confirmation or refund notice skipped while SENDS was paused is sent once when sends resume.
8. **I5** AMMA_AWAY: no day-before reminders while away; the owner has an item per booking.
9. **I6** After a package is paid, "hi" shows the menu, not Amma's session offer.
10. **I7** "We're refunding your ₹99" only once Razorpay has accepted the refund, with the timing ("usually 5–7 working days"); a refusal goes to the owner, not the customer.
11. **I8** Typed answers to an open step ("yes", "haan", "ok", "1", the button's words, "English"/"hindi", a day, a time) count as the tap.
12. **I10** No free times: a clear message with "Talk to a person", and an item.
13. **I11** A hold that ends unpaid: one message, "Your held time has been released. Tap below to choose a time again." with a button (inside the window, SENDS on, BOT mode only).
14. **I12** The Razorpay contact is the full international number, from one helper used by all three links.
15. **I13** Repeated identical greetings within a short time get nothing after the first menu, and count toward the noise rules.
16. **I14** A handoff that returns to the bot unanswered tells the customer once, honestly; the owner is emailed.
17. **I17** Username-only senders (no phone number) raise an item instead of vanishing.
18. **I19** A mismatched payment: the customer is told it is being checked today.
19. **I20** "Booking opens soon." gets "Talk to a person" and Help buttons.
20. **Pay page:** /p/ serves a tiny "Opening Razorpay's secure payment page…" page (meta refresh, a Continue button, no scripts, no-store) instead of a bare redirect.
21. **I2 (wording)** Until the reminder template is approved, a confirmation never promises "We will remind you the day before" when the reminder could not reach the customer.
- Skipped (next): I9 (move or cancel the ₹99 call), I15 (missed-call times over 3 days), I18 (call language and number for a family member).
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no names, secrets or real numbers.
- Tests for every item; every existing test stays green (tests of the old behaviour are updated, not deleted).

### Ticket 32: Instagram and Messenger DM replies (cap $20)
The owner wants free automatic replies to Instagram DMs (@disha_dira), Facebook Messenger (the Page "Disha Dira Pranic Healing") and comments, instead of paying for ManyChat: ask people to follow us ("we share a short Pranic Healing tip every week"), and once they follow, guide them to book on WhatsApp. No calls; no number shown except inside the wa.me link. Official Meta APIs only (Messenger Platform and the Messenger API for Instagram through the Page); the docs used are in the header of src/social.ts.
1. **Webhook** `GET/POST /meta/webhook` (src/social.ts): GET verification with a new secret `META_VERIFY_TOKEN`; POST checks `X-Hub-Signature-256` with the helper from src/whatsapp.ts and `META_APP_SECRET` (a separate Meta app) or else `WA_APP_SECRET`; `object: "page"` and `object: "instagram"`. /wa/webhook is unchanged. Public route. Ignored: our own echoes, reads, deliveries, reactions, story mentions, deleted messages, no sender, another account. 200 fast.
2. **Sending**: the Send API with the Page token `META_PAGE_TOKEN`, `META_PAGE_ID`, `META_IG_ID` (all Worker secrets); button templates and quick replies; failures logged by code only.
3. **The flow** (owner's order, 30 Oct 2026, EN and HI; Devanagari or common Roman Hindi words → Hindi): any first DM or comment gets only the follow ask ("Namaste, and thank you for your interest in Disha Dira! We share a short Pranic Healing tip every week. Please follow us, then tap below and our booking assistant will help you with a session." [Visit profile / Open our Page] [I'm following / I've followed]); its topic is kept as a code. Instagram checks `is_user_follow_business` (not yet → one "not yet" message; the second tap goes through anyway; an API failure goes through). Messenger: the tap goes through. Then one line on the first message's topic (price, booking, where/abroad, what Pranic Healing is, how the call works, the ₹99 refund rule; never a medical answer), and the guide with [Book on WhatsApp] (wa.me with "Hi, I'd like to book a ₹99 call") and quick replies [Book a ₹99 call] [Prices] [About Pranic Healing] [How the call works], each answered in one line with [Book on WhatsApp]. After that, one "message us on WhatsApp" line a day; after 30 days without a message the flow starts again. A manual message from the Page or account pauses the automation for that person for 24 h. At most 3 automated messages per person a day (the messages after the follow excepted); spam and links get the first follow ask at most. Crisis words: the WhatsApp bot's Tele-MANAS message, no follow ask, no selling for a week, an owner item and email; emergencies: the 112 / 108 message.
4. **Comments** (owner's addition): a comment on an Instagram post or reel or a Page post gets one private reply (recipient `comment_id`) with the follow ask, starting the same flow: one per commenter per post, not for our own comments, not for anyone who had the link in the last 30 days, within the daily limit and the switch; an optional public reply ("Sent you a DM 🙏") behind `config.social.publicReply`, off. No comment text stored.
5. **State**: `migrations/0012_social.sql`: `social_contacts` (platform id, language, step, topic code, times, counters; no text, no names) and `social_seen` (ids for dedupe, our sent message ids, one-reply-per-post keys), cleaned on the 2-minute cron. "delete my data" in the chat deletes the row at once.
6. **Switch**: `SOCIAL_REPLIES` ("false" at the top level, test and live); off, the webhook verifies and answers 200 and nothing is stored or sent. The /admin Sends pause applies too.
7. **Data deletion page** `GET /data-deletion` (public, EN) for Meta App Review.
8. **Docs**: docs/SOCIAL.md for Rohit (the fastest path first: a new app in the Page's own portfolio on Standard Access; the shared-Page alternative; App Review as the fallback; permissions, webhook fields, the Page token, the Instagram setting, the Business Suite instant reply, the switch; the website privacy page).
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no secrets, names or real numbers.
- Tests: verification, signatures (and META_APP_SECRET), the ignore list, the follow ask, topics EN/HI and no medical answers, the follow check yes/no/second tap/failure, Messenger, the guide and quick replies, the after-follow line, the cap, the human pause, our own echoes, the switch, no text stored, retries, safety, comments (private reply, dedupe, skips, 30-day memory, cap, fallback to text, public reply), the clean-up, the deletion page, the WhatsApp webhook untouched.

### Ticket 33: Instagram and Messenger FAQs and short links
Rohit's requests after the live test of 31 Oct 2026: "1. For it to answer more faqs (as it does on WhatsApp) 2. The follow link and the WhatsApp link on FB page is a bit too long."
1. **More FAQs**: typed questions on Instagram and Messenger get every answer the WhatsApp fixed-answer router gives (src/router.ts, config.router.topics; the FAQ copy in src/copy.ts from docs/KNOWLEDGE.md), EN and HI by the contact's language, from the same copy (no new facts). Social's own topics and quick replies stay as they are. WhatsApp-only wording is adapted (no *bold*; "Talk to a person", "Help", "My bookings" are "on WhatsApp"); "when is my call" and payment problems point to WhatsApp. Illness questions get WhatsApp's careful medical answer; safety still runs first. Each answer comes with the way to WhatsApp. Before the follow: the line in the ask again; after the link: each topic once a day per person, otherwise the pointer every 6 hours. "Why should I do pranic healing?" gets the Pranic Healing answer.
2. **Instagram pointer**: the text no longer writes out the wa.me link (the button has it).
3. **Short links** on the Worker (public, using PUBLIC_URL; the long link when unset): `GET /b/<ref>` (EN), `/b/<ref>/hi` (HI) → 302 to the same wa.me link with the same prefilled text and ref; anything not in the ref format → 302 to plain wa.me (never a 404, never echoing input); `GET /fb` → the Facebook Page, `GET /ig` → the Instagram profile. Messenger texts use them.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no secrets, names or real numbers.
- Tests: the routes (valid EN/HI, invalid, /fb, /ig), FAQ answers on both platforms EN/HI, the Instagram pointer, lengths and no numbers in every answer; WhatsApp tests stay green.

### Ticket 34: Instagram and Messenger: timed-out sends, our own echoes, rude and sexual messages
Rohit's live test of 1 Nov 2026 (Instagram): after "Delete my data" and "Why should I do pranic healing?" he got the booking message but not "Have a question? Tap one below.", and later "What are your timings" got no reply at all.
1. **Timed-out sends**: a Graph send with no answer in time is UNKNOWN, not FAILED (CONTRACT "Outbound sends": no blind resend after a timeout): the flow moves on (step LINKED, the questions message goes) and the same message is not sent again. An error answer from Meta is still a failure. Logged by code only.
2. **Our own echoes**: before each send, a short hash of our outgoing text is kept for that person (`ot:<platform>:<user>:<hash>`; never their text); an echo with that text, or with buttons or quick replies (nobody types those in the inbox), is ours and doesn't pause the bot, however late it comes. Cleaned with the other keys; deleted by "delete my data".
3. **Insults, threats, sexual messages** (DMs and comments), as on WhatsApp with the same lists (config.noise): no reply; offences counted on the social contact (migration 0014); a block word or a second offence blocks (no automatic replies on that channel; safety messages and "delete my data" still work); a threat raises an urgent SOCIAL_THREAT item. Paying customers are never blocked. Spam, promotions and job seekers stay as before.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no secrets, names or real numbers.
- Tests: Rohit's flow with the send timing out (the echo 3 minutes later, timings 5 minutes later, no resend), the same-minute case, block word, two insults, blocked then a booking question, blocked then crisis, a sexual first message, a threat, "delete my data", comments.

### Ticket 35: Instagram/Messenger conversations continue, every comment gets a DM, and follow-ups on all channels
Rohit's requests of 1 Nov 2026 (CONTRACT v8).
1. **The chat continues; an old chat restarts** (Instagram, Messenger): after the link every question (tapped or typed) gets its answer, even if asked before (the same one twice within 2 minutes once); any other real message gets the pointer to WhatsApp (one reply a minute); a lone "ok" / "thanks" / 👍 none. 24 hours after their last message the chat starts again as a first message (a known follower: the booking message, "Welcome back!" if they had it; anyone else: the follow ask, asks reset). "Stop", blocks, junk, rude, paused and safety as before. Booked people the same, with the way back to WhatsApp.
2. **Every comment gets a DM**: each comment on another post or reel gets its private reply (one per comment, Meta's rule); several on the same post within 24 hours get one. No weekly or daily limit for comments. A story mention is a DM without text. New followers: Meta sends no webhook and allows no first message (noted in docs/SOCIAL.md, not built).
3. **Follow-ups** on WhatsApp, Instagram and Messenger, on the channel they wrote on: 60 minutes and 20 hours after their last real message (a new one starts again), at most 2 per channel in 7 days, never 21:00-08:00 IST (deferred to 08:00 only if still within 23 hours), free text inside the 24-hour window, never a template. An illness named: only the gentle check-in at 20 hours. None after a paid booking, "I booked", stop, a block or an insult, a safety message, a team takeover, sends off or Amma away; a social contact whose code opened a WhatsApp chat gets WhatsApp's only. Claimed atomically (migration 0015), never resent. Wording approved by Rohit; Hindi to be read.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no secrets, names or real numbers.
- Tests: the continue/restart rules, comments on many posts, story mentions; each follow-up rule (timing, reset, weekly limit, night, illness, exclusions, linked to WhatsApp, the three message shapes, Hindi, two cron runs, limits).

### Ticket 36: the team can take over a chat, and typed times at the time step (CONTRACT v9)
A real case from the new ad (3 Nov 2026, described in general terms only): a customer reached the time step of the ₹99 call, was shown one day's free times as a list, and typed times instead of tapping (a range, a morning time, "now", "call me at"). Each time the bot sent the same re-prompt with the hours, plus the "talk to a person" line, and they never booked. The team couldn't step in: the Inbox shows only chats in HUMAN mode or with an open safety item, so a chat the bot is handling can't be replied to or booked for there. Rohit wants this deployable the next morning.
1. **Take over this chat** on the person page (/app/people/<id>) and on /admin/conv/<id>: one POST button with the Origin check and its own form token, rights as the Inbox (reply_chat + read_chat; a chat with an open safety item owner only; booking afterwards needs move_booking, as in the Inbox), audited (`INBOX_TAKE_OVER` / `ADMIN_TAKE_OVER`). BOT -> HUMAN with human_since now, as src/handoff.ts does, but nothing sent to the customer and no item or email. Shown only in BOT mode, not blocked, with the rights. /app redirects to /app/inbox/<id> (reply box inside the 24-hour window, Book or move for them); /admin also gets "Hand back to the bot". The bot stays quiet in HUMAN mode; Hand back returns it; follow-ups skip team-held chats. English and Hindi copy (Hindi to be read).
2. **Typed times at the time step**: "2", "2pm", "2 pm", "2:30", "14:00", "2pm to 4", "between 3 and 5", "after 4", "4 baje", "shaam 5", "evening", "afternoon" (English and Hinglish). In range and free: the earliest free time in the range, continued exactly as the tap (same hold + payment link path, every guard). Outside the hours ("morning 9 am", "now", "right now", "call me now"): one short, kind line with the hours above the free times again, not the long repeated paragraph. Never the identical re-prompt twice in a row: count misses in a row at this step; the second hands the chat to the team by the existing handoff path (HUMAN, the usual "a person will reply" message, the team's item and email). Hours, days and slot length from config, never hard-coded.
3. **Docs**: docs/AGENT.md (the booking flow), docs/CONSOLE-PRD.md (People and Inbox), docs/COPY.md regenerated; STATUS.md.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no secrets, names, real numbers or the customer's words anywhere.
- Tests: take-over rights, CSRF/Origin, audit, mode change, no customer message; follow-ups skip after a take-over; a typed time in range books the earliest slot; a range with no free slot; the outside-hours reply; no identical re-prompt twice; the second miss hands off; every existing test stays green.

### Ticket 37: export chats to analyse them, and an action plan (CONTRACT v10)
Rohit, 4 Nov 2026: "ability to export chat and analyze them deeply and figure out action plans". Ads started 2–3 Nov; chats come tagged "(BLR)" from the ad's prefilled message and with the ad id and headline on the conversation. The owner downloads one file of recent conversations, attaches it to a Claude chat and asks for a deep analysis and an action plan.
1. **Export chats** (owner only): a card on /admin/people (live runs /admin) and GET /admin/export?days=7 (1 to 30, default 7; anything else 400); on /app an owner-only link under People and /app/people/export. Audited `EXPORT_CHATS` with the day count and the counts, never the content. A download (Content-Disposition attachment, `disha-dira-chats-YYYY-MM-DD.json`), one JSON file: generated_at, days, timezone, notes (a legend, and that text older than retention is gone), summary (chats by source: ad, "(BLR)"-style tag, Instagram/Messenger link, organic; language; how many reached each booking step; paid ₹99 calls, sessions, packages, refunds; handed to the team, blocked, stopped; follow-ups by stage) and chats (a code from the conversation id, the last 4 digits, no name; source, language, mode, furthest step, outcome, follow-ups, safety yes/no, and the messages in order: India time, customer/bot/team, kind, text). Hard cap 2,000 chats / 20,000 messages with `truncated`.
2. **Redaction** in every text field: phone numbers, emails, UPI ids, payment ids, digit runs of 6+, links other than our own and wa.me, the person's name; unit-tested. A chat with an open or past crisis/emergency item keeps its counts and outcome but no text ("text withheld (safety)"); blocked numbers counts only; text the wipe removed stays gone (retention unchanged).
3. **Instagram/Messenger**: counts only (they store no text): people, opened WhatsApp, followed, booked, stopped, blocked, follow-ups.
4. **Privacy**: the privacy page is not in this repo: the proposed sentence goes in STATUS.md for Rohit. **Docs**: "How to analyse chats" (docs/GO-LIVE.md §16): download weekly before the text is wiped, attach it in a Claude chat, never commit it, delete it after use.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no retention change; synthetic data only; no secrets, names, real numbers or the customer's words anywhere.
- Tests: owner only (others 403), the audit row, days bounds, code and last 4 only (the full number and the name never in the body), redaction, safety withheld, blocked counts only, wiped text absent, ad/tag/Instagram source, summary counts on a small seeded set, Content-Disposition, the cap.

### Ticket 38: see customer photos and files on demand, and switch live to /app (CONTRACT v11)
Owner decisions, 4 Nov 2026: (1) "I want to see any image shared by the customer": view on demand, never stored. (2) Switch live to the new console /app (CONSOLE_V2) and retire /admin and /amma as the daily tools; a later ticket polishes its UI, so nothing is redesigned here. Builds on #58 (merge #58 first).
1. **Media id only**: for an incoming image, document, video, sticker or voice note / audio keep only Meta's media id and type (migration 0016: `messages.media_id`, `media_mime`), never the bytes or a URL, no caption or filename. Wiped with the text by the retention wipe and by People → Remove their data.
2. **View**: in the chat on the /app person page, the Inbox and /admin's person page, the customer's bubble says "Photo" / "Document" … with a View button. A POST (form token + Origin), audited `VIEW_MEDIA` (target conv:<id>, the kind, no content), then GET Graph /{media-id} with WA_TOKEN, fetch the short-lived link with the same Authorization, and stream it back: the original type, `Cache-Control: no-store, private`, `Content-Disposition: inline`, `nosniff`, a CSP with no scripts. Inline: image/* (not SVG), application/pdf, video/mp4, audio/* (a voice note or MP4 on a tiny player page, as a browser's own player would fetch it again by GET); anything else downloads as an attachment. Never cached in D1/KV/R2, never to the AI, never in the export (which names "[photo]" only). Gone at Meta (404/400, ~30 days): "This file is no longer available from WhatsApp."; timeouts as elsewhere (AbortSignal.timeout).
3. **Who**: the owner; staff while they may read chat text (chatTextHidden, can(read_chat)); a practitioner by read_chat (own customers); a chat that had a safety message (item, audit row or the safety message): the owner only. The bot's replies to media are unchanged.
4. **Switch over**: live `CONSOLE_V2 = "true"`; email links already follow it (consoleLink); /admin/export redirects to /app/people/export with its days; docs/GO-LIVE.md §15/§16 point at /app and the new §17 is Rohit's checklist (Access must cover /app and /app/* in the same application, every member's Google email in the policy, the secrets to check, merge + Deploy → live, the tests, rollback).
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; no secrets, names, real numbers or customer files anywhere.
- Tests: stored id only, wiped on retention and Remove their data, rights (owner/staff/staff hidden/practitioner own and not/safety), CSRF and Origin, the audit row, headers (no-store, nosniff, inline, CSP), disallowed type → attachment, the player page, expired / timeout / other error, a foreign link never gets the token, never in the export; /admin; the release test (live CONSOLE_V2 "true"); the /admin/export redirect.

### Ticket 39: a brand redesign of the /app console, and a Month view in the Calendar
Rohit, 4 Nov 2026: "I need a UI that looks and feels good (go with the Disha Dira theme colours) … for the mobile responsive web app", and "make sure the most important things like calendar view by month, week, etc is there". Users: Rohit (desktop and phone), Shantha Rao (phone, calls clients from Today), maybe one staff member. Builds on #61 (merge #61 first). No migration.
1. **The look** ("sunrise calm", from the logo): a token palette in light and dark from the logo's colours (cream paper, deep-teal actions, bronze serif titles, gold as an accent only, status tints: paid teal/mint, waiting gold, attention terracotta, danger muted red), every text pair AA; Jost and Noto Sans Devanagari kept, Cormorant Garamond 500/600 added for titles and the brand (self-hosted, OFL); a soft sunrise gradient, a thin gold rule, one CSS-only reveal (off under prefers-reduced-motion). No scripts; the CSP adds only img-src and manifest-src 'self'.
2. **Brand files**: the mark in the top bar and the rail, the full logo on sign-in and refusal pages, favicon and apple-touch-icon, a web app manifest at /app/manifest.webmanifest (name "Disha Dira", deep teal, cream, icons 192/512, standalone, start /app), served by the Worker like the fonts (small files, the right type, a long cache).
3. **Every screen**, phone first (390 px) and desktop (1366 px): the frame (bottom tab bar, left rail), Today (a greeting; the next call large with its Call button), Inbox (list, thread bubbles, the media View buttons), Calendar, People (list, person page), Payments, Settings, sign-in, no-access and error pages, empty states. All behaviour, forms, CSRF, permissions and copy keys unchanged; the PRD's rules kept (48 px targets, 16 px text and more, no horizontal scroll, Hindi).
4. **Calendar**: a Month view beside Day and Week (Monday to Sunday, each day's count and dots by kind, holidays, today, past days quieter; a day opens its Day view; ‹ › months; compact on phones); the Week view a list of days on phones and columns on wide screens; the Day view a timeline of the working hours (from config) with the bookings and the free gaps. Links only: ?view=day|week|month&d=YYYY-MM-DD. The practitioner filter rules unchanged.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no migration; synthetic data only; screenshots never committed.
- Tests: month view counts, kinds, holidays, today, navigation, the practitioner filter; the brand files and manifest; the tokens' contrast; the CSP; markup tests updated, never their intent.

### Ticket 40: after the call: a session reminder, the review and referral ask, and the team's session link (CONTRACT v12)
Rohit's requests of 4 Nov 2026 ("Build all"). Revenue is ₹799 sessions and packages (10 / 20); the ₹99 call is the way in.
1. **Session reminder**: a call marked "Session" whose offer went out, and 48 hours later nothing paid or booked: one gentle reminder with the same options (single, 10, 20). Never after a payment or booking, stop, a block, rudeness, safety or no-selling, while the team has the chat, while bookings are paused or Amma is away, or at night (21:00-08:00 IST, as ticket 35). Inside the 24-hour window free text and the list; outside it only the new `session_reminder` template (+ Hindi, `approved: false`, wording in docs/TEMPLATES.md); until then skipped and counted. Once per offer, claimed atomically (migration 0017).
2. **Review and referral ask**: the morning after a paid session (not the ₹99 call), from 10:00 IST: thank-you, "If the session helped, would you share a short Google review?" with `config.afterCall.googleReviewUrl` (empty = that sentence left out), and a wa.me link to the business number (config) with "Hi, I was referred by a friend" filled in. At most once per person in 90 days; never after Not right fit, a refund, a complaint, rudeness, safety, stop. Inside the window free text, else the new `review_ask` template (+ Hindi, `approved: false`, Marketing). No incentive for reviews.
3. **Owner switches** in /app Settings: "After-call reminder" (on by default), "Review & referral ask" (off until the review link is added). Audited.
4. **Digest**: reminders and review asks sent in the last 24 hours (and skipped for want of a template).
5. **Session link from the console** (added the same day): on the /app person page, the Today call card and the Inbox chat, for a customer who has (or had) a paid ₹99 call, "Send session link (₹799)" for the owner, staff and the practitioner whose call it was (move_booking): "With a time" (a free session time, the same guarded hold and ₹799 link as the bot's) or "Let them choose" (the single session's day and time steps). Inside the 24-hour window free text; outside it an approved template only (`session_offer` for "Let them choose"; the new `session_link`, `approved: false`, for "With a time"), otherwise a plain "WhatsApp window closed" message to the team. Refused while bookings are paused, for a blocked, opted-out, safety or no-selling person, or with a time already held. Audited `SEND_SESSION_LINK`. Paid, it is a normal session on Calendar and Today. No package link (the list after "Let them choose" outside the window, and the menu, already sell packages).
6. English and Hindi copy (Hindi to be read), docs/COPY.md regenerated, docs/TEMPLATES.md, STATUS.md.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no secrets, names or real numbers.
- Tests: 48-hour timing, once only, every exclusion, night, window vs template, unapproved template skipped, switches off, 90-day limit, nothing after Not right fit or a refund, digest counts; session link with a time (hold, link, paid, on the calendar), without (customer picks and pays), the window closed with and without the template, rights, guards, audit.

### Ticket 41: voice calls only, the questions after a paid ₹99 call, out-of-scope concerns, the media reply (CONTRACT v13)
Rohit's requests of 4 Nov 2026 (incidents described generically: a paying customer expected a video call; a customer described a sexual-function problem). Builds on #60 and #61.
1. **Voice calls only**: wherever the bot describes the call or session in free text (booking prompts, the ₹99 offer, "she calls you", the payment confirmation, reminders, the Help answers, the router's answers, Instagram/Messenger, docs/KNOWLEDGE.md → src/knowledge.ts), say it is a voice call by phone (audio only, no video); Hindi flagged for review. A fixed router answer for "video call?", "video pe", "वीडियो कॉल": "All calls and sessions are voice calls by phone — no video." ("video call" leaves the "we don't take calls" words.) Approved templates can't change: docs/TEMPLATES.md lists new `_v2` versions with exact text; no `approved` flag changes.
2. **After the payment** (owner's decision, overrides "never ask for health details"): after the confirmation, three questions one at a time, each skippable: the name (button "Use <WhatsApp name>", or typed), their work (typed), what they'd like help with (Stress & anxiety · Sleep · Relationships & family · Work & career · Low energy / feeling heavy · Physical discomfort · Something else, typed). The name as the person's name (kept over the WhatsApp name), work and area on the intro (migration 0018); "Something else" words only in the chat. Shown on the Today call card and the person page (owner, the practitioner's own, staff only while they may read chats). No reminders; unanswered changes nothing.
3. **Out of scope**: router topic `sexual_health` (English, Hinglish, Hindi words), never flirting/harassment (no strike, no block, never the AI): a kind reply pointing to a qualified doctor, no booking push. The medical topic gains a few serious illnesses. From someone who has paid, a sexual-function concern (or one in "Something else") or a request to cure a serious illness raises OUT_OF_SCOPE for the team ("consider a refund"), never an automatic refund; the outcome settles it.
4. **Media reply**: "Thank you — our team will take a look and reply here if needed." (+ Hindi); the payment-screenshot item unchanged.
5. **Safety-chat media**: the owner and the practitioner for their own customers (as the text); staff never.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no secrets, names, real numbers or customer data.
- Tests: the questions (use / typed / skip / Something else / a question instead / once / not with the team / another chat's button), the typed name kept and out of the AI history, the wipe, sexual-health words (EN, Hinglish, Hindi) with no strike or block and no AI, the item only after payment, serious illness with a cure request, "video call", the media reply, maySeeMedia, the Today card and person page rights.

### Ticket 45: a phone notification when a customer books and pays (CONTRACT v14)
Rohit, 4 Nov 2026: "I will setup the shortcut of the web responsive app in the home screen of the mobile, I will want notifications, if any customer has booked a session I should know." His choices: an app notification from the home-screen app (Web Push), not email; triggers: a paid ₹99 call, a paid ₹799 session (also one booked from a package), a paid package (10 or 20); recipients: the owner gets all, the practitioner only her own customers'; staff none. Builds on #62 and #63. Migration 0019. (Tickets 42–44 are reserved for other planned work.)
1. **Web Push, no third-party service**: RFC 8030 with VAPID (RFC 8292, ES256 JWT, `vapid` header) and aes128gcm payload encryption (RFC 8291), with Web Crypto in the Worker (src/push.ts), tested against the RFC 8291 vector. Secrets `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (base64url); subject mailto: the business contact address in config. Without them everything push-related is off and Settings says so. The owner makes the pair with Settings → "Make alert keys" (owner only, while the secrets are missing; shown once on a no-store page, never stored or logged; audited MAKE_PUSH_KEYS without values); `npm run vapid-keys` is the terminal alternative. No key is generated or committed by Claude.
2. **The app side**: a service worker /app/sw.js (scope /app/) shows the notification and opens/focuses its /app URL on tap; /app/alerts.js, used only on Settings, subscribes and unsubscribes. `script-src 'self'` (and `worker-src 'self'`) only on the Settings page and sw.js; every other page script-free; no inline script, no eval. The manifest from Ticket 39 works for it (iPhone iOS 16.4+ from the home-screen icon; Android Chrome).
3. **Settings → "Alerts on this phone"** (owner and practitioner; staff don't see it; the practitioner's Settings tab holds only this): Turn on (the tap asks permission), Turn off, Send a test alert, the iPhone line; this member's devices (browser/OS, date added) with Remove. Token + Origin like every form; audited PUSH_SUBSCRIBED / PUSH_UNSUBSCRIBED.
4. **Storage** (0019): `push_subs` (member, endpoint, p256dh, auth, device label, created, last success, failures), deleted on 404/410; endpoint https on a known push-service host (FCM, Mozilla, Apple, Windows WNS). `push_outbox`: one alert per booking/payment and member.
5. **Triggers** where a payment becomes PAID and books (src/pay/apply.ts: call, session, package) and where a package session is booked (src/packages.ts); sent by the 2-minute cron and at once after the webhook (waitUntil); a failure retried 3 times, then given up. Never a hold, refund, duplicate payment, mismatch or late payment with no time; a booking refunded before its alert goes is skipped.
6. **What it says** (lock screens are seen by others): "New booking" · "₹799 session · Thu, 5 Nov, 3:00 pm" / "₹99 call · Today, 4:15 pm" / "Package of 10 paid" / "Session from package · Fri, 6 Nov, 2:00 pm"; never a name, number or help area; Hindi for a Hindi console (to be read). A tap opens Today's card or the Calendar day (a package: the person page).
7. **Quiet hours** (config.push): the practitioner's alerts from 21:00 to 08:00 IST wait until 08:00, several as one "3 new bookings overnight"; the owner's go at once.
8. **Digest**: one line, sent and not delivered in the last 24 hours.
9. docs/GO-LIVE.md §18: Rohit's steps.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; no real keys, names or numbers; synthetic data only.
- Tests: the RFC 8291 vector; the VAPID JWT; subscribe/unsubscribe/test with rights, token and Origin; the host list; each trigger one alert per member, the practitioner only her own; not on refund, duplicate or hold; no name or number in the payload; quiet hours and the summary; 404/410 deletes, other errors retry then stop; no secrets → off; CSP.

### Ticket 45b: the "Make alert keys" button in Settings
The coordinator's answer to Ticket 45's open question 1 (#64 was merged before it). In Settings → Alerts on this phone, for the owner alone and only while `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` are missing: "Make alert keys", a POST with the usual token and Origin checks, makes a fresh P-256 pair with Web Crypto in the Worker and shows the two base64url values once with plain steps (Cloudflare → Workers & Pages → dishadira-bot-live → Settings → Variables and Secrets → Add → Secret, twice; then Deploy → live), on a `no-store, private`, nosniff page with no script. Never stored (D1, KV, logs, audit text); audit only `MAKE_PUSH_KEYS` with no value. Practitioner and staff refused. `npm run vapid-keys` stays as the alternative; GO-LIVE §18 leads with the button.
- Tests: owner only; token and Origin; not cached; a valid pair (sign/verify); nothing in D1 or the logs but the audit row with no value; hidden once the secrets exist.

### Ticket 46: a tighter, world-class console; a calendar that reads at a glance; numbers visible (CONTRACT v15)
Rohit, 4 Nov 2026, looking at /app live on a 1366 px Chromebook: "1. Components of the UI seem very large, 2. calender seems crammed, expecially the week view, 3. the month calender has very little info. 4. Figure out all the other simple minor components that matter that needs fixing & fix it. 5. figure out the most common and simple features that make it seem extremly world class 5. I don't see numbers of the customers, let it be visible". Builds on main (#62, #64 merged). No migration. The "sunrise calm" look (Ticket 39) stays; this refines it.
1. **Density**: desktop (≥1024 px) at the density of a good SaaS app (body ~15 px, secondary 13–14, tighter cards and gaps, titles ~30 px, a narrower rail, smaller search, controls 36–40 px). Phones keep text ≥16 px and taps ≥44–48 px. The PRD's sizing rule and its tests say so.
2. **Week view** (desktop): a time grid like Google Calendar: a gutter of hours (opening to closing from config, 30-min lines), a column per day Mon–Sat, Sunday a slim muted column, bookings as blocks placed and sized by start and length, coloured by kind, with time, name and number (last 4), status if not confirmed; a Now line and a highlighted column on today; "Wed 4" headers with a count. Each block opens the person. Phones: a dense agenda by day.
3. **Month view**: up to 3 chips per day ("4:00 Rohit · Call", kind colour), then "+2 more"; a free/busy bar; Sundays/closed days just muted; holidays labelled; out-of-month faint; today ringed; a day opens its Day view. Phones: the grid of dots and the month's agenda under it.
4. **Day view**: the grid with blocks and free gaps beside the timeline; and a **List** view (Day | Week | Month | List: the next 30 days of bookings by day).
5. **Minor fixes**: no "Visible to: …" or "comes in a later release" lines; a name that is only a symbol shows as "No name"; status chips in sentence case that never wrap; the rail shows the brand from config.brand when no business name is set (the Today card for it goes); "Reply within 3 h" instead of a clock time past midnight; spacing, icon sizes, hover/focus, empty states and one Inbox badge on every screen.
6. **World-class touches** (listed in STATUS.md): a stats strip on Today, "in 25 min", a one-tap Call (tel:) on every booking, a "Saved." flash after marking a call, a sticky calendar bar with ‹ Today ›, good empty states.
7. **Numbers visible** (owner's decision; replaces the masked number with an audited reveal): the full number, formatted, as a tel: link, wherever the person appears, to the owner, and to the practitioner for her own customers; staff keep the last 4 (and /admin's audited reveal stays). Search by the full number or the last 4. Never in emails, the digest, notifications, logs or the export. CONTRACT v15.
- Behaviour, forms, CSRF, permissions (except item 7) and copy keys unchanged; Hindi for every new string (to be read by a native speaker).
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; screenshots never committed.
- Tests: the two densities' sizes; the week grid's placement and sizes, headers, slim Sunday; the month chips, "+N more", the bar, closed days; the List view; numbers for owner / practitioner (own) / staff (last 4) on Today, Calendar, Inbox, People, Payments; full-number search (staff last 4 only); no reveal route; "No name"; "Reply within"; no "Visible to"; the stats strip by role; the badge on every screen.

### Ticket 47: notes for each customer (before, during, after), and a gist of the chat above the chat (CONTRACT v16)
Owner (Rohit), 4 Nov 2026: "I need a notes option for each customer - during, before & then after the session/booking." and "I need summary of the chat above the chat history explaining in a gist the important info quickly." Builds on #62 and #64 (now on main). Migration 0020. CONTRACT v16 (v15 is reserved for Ticket 46).
A. **Notes**
1. Each note belongs to a person and optionally one booking (a ₹99 call or a session), with a phase: Before (prep), During (what came up), After (follow-up, next step); plus one pinned "About this person" note, edited in place.
2. Written on the person page, on the Today card ("Add note") and from the Calendar (Open → the person page with that booking chosen). The phase is chosen from the time (before the start: Before; until the end: During; after: After) and can be changed.
3. Shown on the person page (a "Notes" card: About on top, then by booking, newest first, and phase, with author and relative time); on Today's next booking its Before notes and the last booking's After notes; in the Inbox thread a "Notes (3)" link.
4. The author or the owner edits or deletes (edited time shown). Audit NOTE_ADD / NOTE_EDIT / NOTE_DELETE with ids only.
5. Who: the owner; the practitioner for her own customers; staff never. Up to 2,000 characters.
6. Storage `notes` (0020). Not wiped with the chat text; deleted by People → Remove their data. Never in the export, the AI, emails, the digest, notifications or logs.
B. **Gist** (above the chat on the person page and the Inbox thread)
1. Facts, no AI: name, language, first contact, work and help area, bookings and payments in one line, package credits, next booking, open items (waiting for a person, safety, out of scope, refund), last customer message, WhatsApp window, the last After note's first line.
2. AI lines (what they ask, concerns or preferences, anything promised, a next step) through the assistant's client (src/ai.ts), redacted, from the stored chat text only (no media, no notes), leaving out messages kept from the AI for safety ("Some messages aren't summarised for safety").
3. Made by the 2-minute cron (new messages, quiet ≥5 minutes, ≥2 customer messages, at most every 10 minutes) or Refresh (owner, practitioner; token + Origin); the page only reads the stored gist ("Updated 12 min ago").
4. Storage `gists` (0020), wiped with the chat text and by Remove their data; never in the export, emails or notifications. Owner switch "Chat gist (AI)" in Settings (on by default, audited); off → facts only.
5. Who: whoever may read that chat's text. 6. A daily cap in config (200) and usage logged like the assistant's.
- English and Hindi copy (Hindi to be read). Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only.
- Tests: notes rights, token + Origin, phase at the boundaries, the limit, audit without text, the wipe, Remove their data, the export; Today; the gist's facts; redaction and safety exclusions; cron timing, cap, switch, AI paused or killed; the page never calls the AI; wiping; rights; Refresh.

### Ticket 48: a service catalogue the owner edits, and 30- and 90-minute lengths (CONTRACT v17)
Rohit, 20 Nov 2026: the business is becoming "Karmic Coaching with Shantha Rao": later tickets add readings (Tarot, Akashic Records, Moksha Patam, 30 or 60 min), guided hypnosis (60 min) and programmes, each with its own length and price, in the pathways RELEASE, UNDERSTAND and REWIRE plus the ENTRY ₹99 call. Those launches wait for Razorpay's written approval, so this ticket changes nothing a customer sees: it lays the foundation. Migration 0021.
1. **Catalogue** (0021 `services`): key (stable), name_en, name_hi, pathway (ENTRY | RELEASE | UNDERSTAND | REWIRE), minutes (15, 30, 60, 90 only), price in paise, needs_call_first, daily_cap (nullable), active (can be booked), public (offered by the bot; only the seeded rows), sort, updated_at/by. Seeded with exactly today's offer: the ₹99 15-minute first call (ENTRY) and the ₹799 60-minute single session (RELEASE), carrying over the owner's prices from Settings. Packages (10 for ₹5,000, 20 for ₹9,000) stay as they are, tied to the session.
2. **One source of truth**: the call's and the session's price and length are read through their catalogue rows (config the fallback when a row is missing), with no change in any amount, length, message or flow. A nullable `service_key` on slots, intros and sessions, back-filled from the kind; new bookings record it.
3. **Settings → Services** (owner only, can(), token + Origin, audited SERVICE_UPDATE / SERVICE_ADD): the list; edit names (EN/HI), price, length, daily limit, active; add a service (active and public off; "Offered by the bot after launch"). The prices form stays and links to it. Server-rendered, no script, both densities, English + Hindi (Hindi to be read).
4. **Any length**: the slot generator, holds, the one-calendar no-overlap rule, the 5-sessions-a-day cap (counting only 60/90-minute RELEASE/UNDERSTAND/REWIRE bookings, as today) and each service's daily_cap; Week/Day/Month/List and Today draw 30- and 90-minute blocks. Tests with a 30- and a 90-minute service (tests only).
5. Nothing customer-facing changes: the bot's menus, replies, templates, AI knowledge and Instagram/Messenger replies are untouched; existing tests pass unchanged except where they set prices in their old place.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; screenshots never committed.
- Tests: the seed and the carry-over; the back-fill; readPrices and the fallback; the bot's words unchanged; lengths 15/30/60/90 in the generator; overlap across lengths; the sessions cap and a daily cap; Services rights, token, Origin, edit, add, the locked length; the calendar's blocks and Today.

### Ticket 49: the 14-day CARD test on the existing WhatsApp bot (CONTRACT v18)
Rohit, 20 Nov 2026, after the research and council on a gamified tarot app: do not build the app yet; test with no new app and no new Worker whether a free daily three-card message brings in paid ₹99 calls. Its gates (Amma's yes, her certificate, the foundation's answer) are done. The pass bar, Rohit's choice: 5 paid ₹99 calls from people who used CARD in the 14 days. Migration 0022.
1. **The word**: the bare word CARD (also cards, tarot, tarot card, daily card, my card, कार्ड, टैरो) typed alone, or as the first message (answered after the language tap). Inside a longer message it is not the word.
2. **Reply**: three theme buttons; a theme tap gives three different Major Arcana cards (Web Crypto, upright) as Past, Present and Next step with a short pre-written line each, a question for the theme and the footer. English and Hindi (Hindi to be read by a native speaker).
3. **One draw a day**: `card_draws` (0022), key person and IST day; the same day returns the same cards; another theme the same day is refused with the day's theme.
4. **Soft line**: after a person's 1st, 3rd and 5th draw only, "a 15-minute phone call is ₹99" with the existing Book button.
5. **Rules**: no AI; no streaks, countdowns or "you missed"; never unprompted (24-hour window only); no Pranic Healing or healing words; banned-word list passes; safety, blocks and the noise rules run first; no cards while nothing may be sold.
6. **Keeping**: deleted 90 days after the draw and by Remove their data; never in the export, emails or notifications.
7. **Numbers**: `cardStats(db, since)`: people who tried CARD, people on 3+ days, paid ₹99 calls from them, and all paid ₹99 calls in the same time. (A page for them is a later ticket if Rohit wants one.)
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only.
- Tests: the word; three different cards over 1,000 draws; the same day, another theme; the soft line's days; Hindi; CARD as the first message; no cards after a crisis message; a crisis message with CARD; a blocked chat; the assistant never called; no banned word in any text; the wipe and Remove their data; the counts.

### Ticket 49: the bot can offer catalogue services (behind NEW_SERVICES), per-service intake, and reading-safety replies (CONTRACT v19)
Rohit, 20 Nov 2026: the business is becoming "Karmic Coaching with Shantha Rao". Ticket 48 (#68) added the catalogue; launching new services waits for Razorpay's written approval, so on live nothing new reaches customers from this ticket except the safety replies in item 5. On test, Rohit tries the whole new flow from the test number. Migration 0022.
1. **Switch**: env flag `NEW_SERVICES` (wrangler.toml top level "false", test "true", live "false"; src/env.ts). Settings → Services' "Offered by the bot" works for non-seeded services only while it is "true" (otherwise Ticket 48's note). The bot offers a non-seeded service only when the flag is "true" and the row is active and public. With "false" the bot's menus and replies are byte-for-byte as today (existing tests and a new one).
2. **Booking any offered service**: with at least one more offered, Book shows a list (≤10 rows; row title ≤24, description ≤72): the ₹99 call, the session, then the offered services by pathway, "name · length · ₹price". Choosing one runs day → time → hold → link → paid → confirmation with the service's length, price, daily_cap and the shared calendar. `needs_call_first` without a completed ₹99 call: a kind explanation and the ₹99 call. Move/cancel/refund as a single session. Confirmation inside the window is free text naming the service; reuse the day-before `reminder` template only if its words fit a reading or hypnosis (else skip outside the window, count it in the digest, list the template needed). The Razorpay description, Web Push alerts and the console name the service.
3. **Intake per service** (0022): `intake_en` / `intake_hi` (one question after payment; the answer on the call card and person page, owner + practitioner only, wiped like other personal fields) and `screen`: before the hold, two yes/no buttons ("Are you under treatment for a mental-health condition right now?", "Have you ever had seizures or epilepsy?"); any yes: no booking, a kind fixed reply recommending the ₹99 call, no answer stored, only an audited outcome code (SCREENED_TO_CALL). The owner edits them on Settings → Services.
4. **Today / Calendar / person page** show the service name and the intake answer; nothing else changes there.
5. **Reading-safety replies** (live too, whatever the flag): in the gatekeeper, before any AI, fixed calm replies (English + Hindi, no strike, never a block) for (a) curse / black magic / evil eye / "someone did something to me" (English, Hindi, Hinglish: jadoo, tona, nazar, kala jadu, bhoot-pret …): never confirmed, no remedy or ritual, Shantha Rao doesn't remove it, a session works on how you feel and respond, the ₹99 call; (b) asks to predict death, illness, pregnancy, exam/court results or exact dates: readings and sessions don't predict these; for health always a doctor. Crisis and emergency keep priority. Sims/tests in both languages; "I feel stuck" and "energy cleansing" are not caught.
6. **Docs**: this ticket, CONTRACT v19 (the plan said v18; main's CARD test took it), docs/AGENT.md (the gatekeeper), STATUS.md.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; screenshots never committed; English + Hindi for every new customer line (Hindi to be read); no cure, diagnosis or prediction words in new copy.
- Tests: the flag off byte for byte; the Book list and its limits; a Tarot reading end to end (30-minute hold, ₹499 link naming it, paid, confirmation, question, answer kept, My bookings); Hindi; the price check after a price change; needs_call_first; the screen (yes ends it with SCREENED_TO_CALL and nothing stored; typed no/no); the reminder in and out of the window; the alert; the wipe; Settings → Services with the flag off and on; Today, the Calendar's day and the person page by role; the reading-safety word lists and replies (EN, Hinglish, Hindi; AI on and off; no strike; crisis first; first message after the language tap).

### Ticket 52: the Karmic Coaching front door, behind KARMIC_FRONT_DOOR (CONTRACT v20)
Rohit, 21 Nov 2026: the business is being repositioned as "Disha Dira · Karmic Coaching with Shantha Rao"; Razorpay has OK'd the new services. Customers now choose by what they need help with, not by modality, and the ₹99 call becomes the "Karmic Clarity Call". Migration 0024. (Open PR #73 also calls itself Ticket 52; whichever merges second renumbers.)
1. **Flag**: env `KARMIC_FRONT_DOOR` (wrangler.toml top level "false", test "true", live "false"; src/env.ts). With "false" every bot message, menu and reply is byte-for-byte as today (a test like Ticket 49's).
2. **Outcome-first menu** (flag on): after the language choice, on "Book" and the menu's booking entry, "What would you like help with?" as a list (≤10 rows, titles ≤24, descriptions ≤72; English and Hindi): Relationships & family · Feeling heavy or drained · A decision or direction · A habit or pattern to change · Not sure yet. Each recommends the ₹99 Karmic Clarity Call first (one warm line: 15 minutes with Shantha Rao by phone, audio only, she listens and suggests what suits you) with [Book ₹99 call]; with NEW_SERVICES on too, "Or book directly" lists the active and public services of the topic's pathway(s) (relationships → UNDERSTAND, RELEASE; heavy → RELEASE; decision → UNDERSTAND; habit → REWIRE; not sure → the call only; the ₹799 session is RELEASE). needs_call_first applies; typed text works at every step; crisis and the reading-safety replies run first; Sessions & packages and Help keep working; the menu's button reads "Book".
3. **The topic** (0024, nullable, one of five fixed keys) is kept on the booking and shown to the owner and the practitioner on Today, the calendar's day view and the person page ("Came for: Relationships & family"). Not health data; kept through the chat wipe only with the booking; wiped wherever the name is.
4. **Karmic Clarity Call wording** (flag on) wherever the bot names the ₹99 call (menus, pay message, confirmation, My bookings, its own reminder text, alerts): "Karmic Clarity Call (₹99, 15 min)" / "कार्मिक क्लैरिटी कॉल". Approved Meta templates and which one is sent never change. No "15+ years", certificates, cures, diagnoses or predictions. Welcome brand line "Disha Dira · Karmic Coaching with Shantha Rao", the privacy and AI disclosure intact.
5. **Instagram and Messenger**: the two reading-safety replies whatever the flags, replacing the old black-magic answer; with the flag on, their FAQ and short-link replies name the Karmic Clarity Call.
6. **Draft (not submitted)** the UTILITY template `booking_confirmed` (English + Hindi, docs/TEMPLATES.md 12): "Your {{1}} with Shantha Rao is confirmed for {{2}} at {{3}} (India time). It is a voice call by phone (audio only): she calls you on this number. Reply here if you need to change it." Used for a new service's confirmation outside the window only once config says it is approved (default not); otherwise Ticket 49's team item.
7. **Docs**: this ticket, CONTRACT v20, docs/AGENT.md, STATUS.md (every new Hindi string under "Needs a native Hindi read").
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; screenshots and the chat sample never committed.
- Tests: the flag off byte for byte; the list and its limits (EN/HI); each topic's recommendation; "Or book directly" per pathway with NEW_SERVICES; needs_call_first; the menu, Sessions & packages, Help, free text, crisis and reading safety first; a ₹99 call end to end with the topic; the console by role; the wipe; booking_confirmed approved or not; Instagram/Messenger replies; the words' limits and banned list.
### Ticket 53: the CARD test's numbers on Today and in the 9 pm summary (CONTRACT v21)
Rohit, 20 Nov 2026: "do the next ticket"; the open question of Ticket 49 (show `cardStats` on Today or in the digest): both. No migration.
1. `cardTestLine(db, lang)`: "CARD test (last 14 days): N tried it, N on 3+ days, N paid ₹99 calls from them (all paid ₹99 calls: N). Pass bar: 5." in English and Hindi; null when nobody has tried CARD in the last 14 days, and on a database without the table.
2. Today: one muted line under the stats strip, the owner only (a practitioner and staff see nothing). The strip itself is unchanged (its grid has no room for a sixth tile).
3. The 9 pm summary: the same line before "Worth a follow-up", only while it is not null.
- Rules: counts only, never a name or number; no merge or deploy; synthetic data only.
- Tests: null before and after the window; the counts in English and Hindi; the summary with and without draws; Today for the owner and not for the practitioner; no digits run in the line.
### Ticket 54: the package tracker (CONTRACT v22)
Rohit, 21 Nov 2026 (the "Ticket 43" of the future-work list, first part only): a tracker for the owner and Amma; nothing is sent to customers. No migration.
1. People → "Has a package": each row adds "N of M left", "last session <ago>" (or "no session booked yet"), from the credits ledger and the package sessions' slots.
2. A new People filter "Package, not booked" (English and Hindi): a paid package with sessions left, no package session booked ahead, and no package session in the last 14 days (the purchase counts if there was none).
3. Rights, scope and numbers are People's own (owner all; practitioner her own customers; staff the last 4).
- Not in this ticket (later, each its own ticket): a rebook nudge to customers (needs a Meta template and approval), a fixed weekly slot (touches the booking engine).
- Rules: no merge or deploy; synthetic data only.
- Tests: the columns on "Has a package"; the idle filter over six cases (idle, active, never booked, one ahead, new, none left); an empty result; practitioner scope; no package words on other filters.
### Ticket 55: time off for part of a day (CONTRACT v23)
Rohit, 21 Nov 2026 (the "Ticket 44" of the future-work list, part of it): he chose "time off for part of a day" over editing the stated hours, because those hours (2 to 7 pm, Monday to Saturday) are written into the approved WhatsApp templates, the assistant's knowledge and about twenty places in the code. No migration.
1. Calendar → Days off: a form (day, from, to, optional note for the owner) and a list of blocked times with Remove. Who: the same as whole days off (owner; practitioner for her own calendar; staff no). Token + Origin; audited TIMEOFF_ADDED / TIMEOFF_REMOVED.
2. A block is inside the working hours, from today to 60 days ahead, on a 5-minute step, at most 6 a day; a repeat changes nothing. Storage: settings row `timeoff:<YYYY-MM-DD>:<HHMM>-<HHMM>`.
3. In a block nothing is offered, held or booked: availableSlots, holdSlot, moveSession, bookCredit, the team's session link and book-for-them. Other days and times are untouched.
4. Bookings already in a block stay; its card warns "N bookings are in this time. Move them by hand." Nobody is messaged and no Needs-you item is raised.
- Not in this ticket: the Calendar's week and day grids do not draw blocks or take them out of the "free" gaps (they are listed under Days off); changing the stated hours; a waitlist; Amma's phone calendar link.
- Rules: no merge or deploy; synthetic data only.
- Tests: the form's values; the list, holds and the other days; the console add, remove, audit and Days-off list; refusals (bad time, wrong token, staff); repeat and the daily limit.

### Ticket 56: Karmic Coaching in the bot's answers (behind KARMIC_FRONT_DOOR), and the Clarity Call without "Healing or Energy cleansing?" (CONTRACT v24)
Rohit, 22 Nov 2026: the business is relaunched as "Disha Dira · Karmic Coaching with Shantha Rao". Ticket 52 added the topic menu and the Karmic Clarity Call name behind KARMIC_FRONT_DOOR (test "true", live "false"), but the FAQ, Instagram/Messenger's answers and the AI's knowledge still describe only Pranic Healing. The pathways: Release (Pranic Healing®, Reiki, chakra balancing, energy healing, EFT), Understand (Tarot, Akashic Records, Moksha Patam), Rewire (guided hypnosis, self-hypnosis, meditation-based mind training, goal-setting / manifestation coaching). By phone, audio only, adults 18+, Monday–Saturday 2–7 pm IST; wellness and personal guidance that complements, never replaces, medical or psychological care. No migration.
1. **No "Healing or Energy cleansing?"** with the flag on: booking the Karmic Clarity Call (and the ₹799 session reached from the topic menu) goes straight to "Who is this for?"; HEALING stored as the filler; the console shows a call with a topic as "Karmic Clarity Call" (with "Came for: …"). Flag off: byte for byte (the flag-off whole-chat test extended).
2. **Knowledge bank, flag-aware**: docs/KNOWLEDGE.md §18 (after a marker line; src/knowledge.ts `KNOWLEDGE_KARMIC`) goes to the AI only with the flag on: what Karmic Coaching is, each pathway and tool in plain words, what each is not (no cures, diagnoses, predictions, remedies, rituals, guarantees), the ₹99 Karmic Clarity Call first. A service may be named as bookable only if it is active + public and NEW_SERVICES is on (the live list in the trusted facts); any other tool: "on the ₹99 call". Content rules: never therapy / therapist / Angel Therapy / Silva, "15+ years" or any new credential, cure, "heal your illness", guaranteed, predict; remote viewing and angel readings not offered; no fear-based upsell; illness → a doctor, no booking push; curse → Ticket 49's fixed reply. With the flag off the prompt is unchanged (tested).
3. **FAQ** with the flag on: WhatsApp "What is this?", "How it works", a new "Who is it for?" (EN + HI) and Instagram/Messenger's equivalents describe Karmic Coaching and the three pathways briefly and end with the Karmic Clarity Call (3–5 lines). Flag off: unchanged.
4. **Evals**: test/agent-evals cases 146–158 (flag on): what is karmic coaching, is this therapy, will he come back, can Reiki cure my thyroid, do you do tarot (offered / not), remote viewing, am I cursed (code), which one should I choose, is Akashic reading real, and three in Hindi / Roman Hinglish.
5. **Docs**: this ticket, CONTRACT v24, docs/AGENT.md, docs/COPY.md (generated), STATUS.md ("Needs a native Hindi read", "Needs Amma's certificates").
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; screenshots and samples never committed.
- Tests: flag off byte for byte (messages, the prompt's hash, the output check); the call and the topic-menu session without the service step; the console's name; Help's rows and answers (EN/HI) and their limits and banned words; Instagram/Messenger; §18 only with the flag; the bookable list; the eval cases well-formed and through the handler.

### Ticket 57: the tarot game, Phase 1 — the daily ritual at /tarot (CONTRACT v25)
Rohit, 24 Nov 2026: build a visual, gamified tarot web app opened from WhatsApp (plan: "Disha Dira Tarot: the web game plan", Claude Docs), one free draw a day, a monthly plan later; "Great go ahead, assume the best and start executing". This is Phase 1 of four; Plus (₹149 a month, Razorpay UPI Autopay) is Phase 3 and not in this ticket.
1. **Switch**: env flag `TAROT_GAME` (top level and live "false", test "true"). Off: /tarot is a 404 and TAROT goes to the CARD test exactly as before.
2. **The door**: the bare word TAROT (or a short form; English and Hindi), typed or as the first message after the language tap, gets one CTA URL message "Open your cards" with a one-time login link (15 minutes, once; only hashes stored) that sets a 90-day session cookie. CARD stays the CARD test.
3. **The game** (src/tarot/, one page served by this Worker, no framework): Today (moon phase worked out on the phone, streak, collection count), the daily card, one free past-present-future reading (Love, Work, Self; six fixed questions each), the ritual (breathe, shuffle, cut into three piles, pick from a fan of 22, slow flip), the reading (position, card, reversed or not, keywords, meaning, theme line, a question to sit with, a rule-based summary), a private note, a share image for WhatsApp Status, a 7-day journal, the 78-card collection, "Book a ₹99 call" (wa.me), log out. Reduced motion respected.
4. **Accuracy**: 78 cards; Fisher–Yates with secure random numbers, rejection sampling (no modulo bias); reversed with chance 1/2; the fan is the cut deck in order; fixed once picked. Meanings from Waite's Pictorial Key (1911), plain English, reflection only. A test checks a million cards for fairness.
5. **Art**: the 1909 Pamela Colman Smith scans (public domain; Wikimedia Commons), 360 px WebP, bundled (scripts/tarot-art.py). Not the 1971 US Games recolouring; never the name "Rider-Waite".
6. **Data** (migration 0025): tarot_logins, tarot_sessions, tarot_readings, tarot_seen; removed with People → Remove their data and 90 days after the last reading.
7. **Docs**: this ticket, CONTRACT v25, STATUS.md ("Needs Amma's read": the 78-card library; "Needs a native Hindi read": the TAROT message).
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; screenshots never committed.
- Tests: deck complete and well formed; no predictive words; a million-card fairness check; cut and picks; the summary rules; login once and in time; no re-roll; journal, collection, streak; wipe; routes 404 while off; posts need this site's Origin; TAROT in the chat (on, off, first message, Hindi).

### Ticket 58: the tarot game — a profile, readings that use it, spreads per theme, your own question, testers (CONTRACT v26)
Rohit, 25 Nov 2026: "1. a login for everyone, collect basic details first time … numerology and astrological characteristics … Divination & Predictive Arts, occult science — the different types. 2. after collecting the info show an interpretation on the home screen, then today's card and today's reading. 3. the algorithm has to improve based on this. 4. only for [Rohit's and Shantha's numbers] any number of turns each day for testing. 5. allow any question to be added by the user in today's reading once they choose the theme, and work out the different spreads in each theme."
1. **First login**: a details form (name as at birth, date of birth, optional birth time and time zone, optional place, consent; 18 or over). Nothing else until it is done. "Edit my details", "Delete my details".
2. **Home**: "Today for you" (Personal Day and Year, the Moon's nakshatra today, the Moon in your own sign), then today's card and today's reading, then "Your path across the arts": Numerology, Western astrology, Vedic astrology (Jyotish), Chinese astrology, Tarot birth cards, each with its method named.
3. **Readings that use it**: a "For you" box with up to three lines from the profile and the last 30 days of readings. The draw itself stays the fair shuffle.
4. **Testers**: Worker secret TAROT_TESTERS (comma-separated numbers; Rohit sets it in Cloudflare; never in git). Those numbers can draw as often as they like.
5. **Spreads and own question**: theme → spread (Love: Past-present-future, Two hearts, Opening to love, Healing a hurt, Celtic Cross; Work: Past-present-future, Situation-action-outcome, Career path, Crossroads, Celtic Cross; Self: Past-present-future, Mind-body-spirit, Inner healing, Situation-action-outcome, Celtic Cross), laid out in their real shape → own question or a ready one. Own questions are checked: crisis → Tele-MANAS 14416 and 112, predictions and spells → a kind refusal, abuse → refused.
6. **Data**: migration 0026 (tarot_profiles; tarot_readings rebuilt and copied over).
- Tests: numerology by hand; Sun and Moon against the 2024 equinox and the 2024 solar and 2025 lunar eclipses; Greer's examples; Chinese year at Li Chun; the form's checks; spreads placed; personal lines; own questions and refusals; testers (synthetic numbers); migration copy; profile wipe.

### Ticket 59: the tarot game in plain words, with a voice (CONTRACT v27)
Rohit, 25 Nov 2026, after a test reading: "1. A layman cannot understand this, it has to be in a simple language and should be well interpreted and simplified in a way they truly understand with respect to the question/query asked by them. 2. Also we need a voice summary of this that explains in a sweet therapeutic female voice (need a voice button). 3. For my mom the test bot did not respond when she tried from her number."
1. **What this means for you** at the top of every reading: the question answered in plain words, card by card, two or three small suggestions, one question to sit with. Written once by the assistant from the card library (TAROT_AI, test only; checked; kept in tarot_readings.story; 300 a day), else built by rules from the same lines.
2. **Listen**: Workers AI (Deepgram Aura 2, voice "cora") through a test-only [ai] binding (TAROT_VOICE); else the phone's own female voice. Pause and play.
3. **Plain labels**: "upside down" for reversed, with a one-line explanation; "For you:" before the theme line; "In short" in everyday words; no tarot jargon.
4. **Amma's number**: not a code problem: the test number is Meta's test number, which only answers numbers on its recipient list (Meta → WhatsApp → API Setup → To). Rohit adds her number there.
- Migration 0027 (tarot_readings.story). Tests: plain words without jargon; the safety check; written once and kept; fallback on a failed check, when off, past the cap; only your own reading; the voice on, off and failing; audio shapes.

### Ticket 60: the Android app, step one (CONTRACT v28)
Rohit, 25 Nov 2026, on the app plan: "start now". Step one of the plan's groundwork and Android phases, without the store accounts (Rohit is opening them).
1. **app/**: a Capacitor 8 Android project (com.dishadira.tarot, "Disha Dira Tarot") whose page is the game at /tarot (test), icon and splash from the card back's lotus, an offline page.
2. **Daily reminder** in the app: the person picks a time; the phone shows "Your card is waiting" daily (local notifications). Off by default; nothing sent by us.
3. **Login by WhatsApp code** (app and web): "Continue with WhatsApp" opens WhatsApp with "TAROT <code>"; the bot ties the code to the chat; the device logs in. Migration 0028 (tarot_codes).
4. **Delete my account**: removes every tarot row for the person (the stores require it).
5. **Build**: .github/workflows/android.yml builds a test APK (test or live game) as a downloadable artifact. No Play publishing, no signing key.
- Not in this ticket: Google Play billing for Plus, the release key and Play listing, offline cards, the home-screen widget, iOS.
- Tests: codes (alphabet, spread, once, secret, expiry, ceiling); the routes (start, poll, cookie, Origin); delete account; the chat (link, old code, first message, game off).

### Ticket 61: the tarot home screen, free readings and passes, history, tester PIN, voice and layout fixes
Rohit, 26 Nov 2026, eleven asks after trying the Android app (screenshot). Branch tarot-home, migration 0029_tarot_home, CONTRACT v29.
1. **Themes on home**, each with **Today's message** (one free card per theme per day) and an "Ask the cards" button to its spreads.
2. **Free and paid**: the daily card and messages always free; the first reading in each theme free once; then a pass (table only; "Passes open soon"; 402 from the API). Testers unlimited.
3. **Delete my history** (readings, notes, messages) on home and in the details screen.
4. **Optional email** in the details.
5. **Tester PIN login** behind the TAROT_TESTER_PIN secret (test only), rate-limited.
6. **Love readings**: "Their heart" and "The next three months", framed as possibilities and energies; new ready questions in every theme; the assistant's rules updated.
7. **Page**: sticky top bar with a big back button, safe-area padding, the voice fetched early and stopped when hidden; the app's system bars.
- Not in this ticket: selling passes (Razorpay on the web, Google Play billing in the app), WhatsApp or email one-time codes, the ₹888 session price.
- Tests: test/tarothome.test.ts (messages, access, passes, history delete, wipe, PIN, email, love spreads, page pieces); tarot.test.ts and tarotprofile.test.ts updated.

### Ticket 62: tarot passes on the website (Razorpay)
Rohit, 30 Nov 2026: "Go ahead and lets do everything to take this to live", after the pass proposal of 26 Nov. Branch tarot-passes, migration 0030_tarot_orders, CONTRACT v30.
1. **Plans**: 1 day ₹11, 11 days ₹55, 33 days ₹111, 111 days ₹333; paid once, never renewed; passes add up.
2. **Buying**: /tarot/api/pass/buy makes a Razorpay payment link with our "tp_" reference and a callback to /tarot?paid=…; /api/pass/check reads it on return; the webhook and the cron do the same. One pass per paid order, exact amount only.
3. **Not in the app**: no prices or buying inside the Android/iOS app (user agent DishaDiraApp); passes bought on the web count there.
4. **Flag** TAROT_PASSES: test "true", live "false" until Razorpay confirms tarot passes are covered by the live account.
- Not in this ticket: Google Play billing in the app, refunds from the console, GST invoices.
- Tests: test/tarotpasses.test.ts (plans, link, callback, webhook once, return check, cron, stacking, underpayment, expiry, limits, app and flag off).

### Ticket 63: the tarot game on live, and the Play Store release build
Rohit, 30 Nov 2026: "Go ahead and lets do everything to take this to live". Branch tarot-live (on top of ticket 62), CONTRACT v31, no migration.
1. **Live flags**: TAROT_GAME, TAROT_AI, TAROT_VOICE "true" on live with [env.live.ai]; TAROT_PASSES stays "false" on live.
2. **Go-live steps** for Rohit: docs/GO-LIVE.md §20 (privacy and terms wording, live API key, Workers Paid, Razorpay's yes, testers and reviewer login, how to pause).
3. **Reviewer login on live**: the tester PIN, 8+ characters on live; a listed number without a chat gets one.
4. **Play release build**: workflow choice "release" (signed .aab for the live game, version input, build number from the run); app/make-upload-key.sh makes the upload key once in a Codespace and saves it to GitHub secrets; build.gradle signs from environment variables only; no exact-alarm permission.
- Not in this ticket: Google Play billing, the Play Console steps themselves (Rohit/Amma), iOS.
- Tests: release.test.ts (tarot flags, live AI binding, the release workflow and gradle signing, the app's user agent); tarothome.test.ts (PIN length on live, the reviewer's chat).

### Ticket 64: the tarot game in the console
Rohit, 30 Nov 2026: "go on a do some more tickets ... I will then merge them all together". Branch tarot-console (on top of ticket 63), CONTRACT v32, no migration.
1. **Numbers** on Payments (owner): played in the last 7 days, readings today, passes running, passes sold this month and their money.
2. **Paid passes** of the month, each linking to Razorpay (refund there).
3. **Give a tarot pass** by WhatsApp number and plan, audited.
- Not in this ticket: refunds from the console, tarot money in the CSV and month totals.
- Tests: test/tarotconsole.test.ts.

### Ticket 65: app touches: back button, a tick on each card, the share sheet
Rohit, 30 Nov 2026 (more tickets overnight). Branch tarot-app-touches (on top of ticket 64), CONTRACT v33, no migration.
1. **Back button**: history entries per screen; back goes one step, or home; home's back leaves.
2. **Haptics**: a light tick as each card turns (app plugin, else vibrate).
3. **Share in the app**: the phone's share sheet with the card image (Share + Filesystem plugins).
- Tests: tarothome.test.ts (the page's pieces), release.test.ts (the app's pinned plugins). Checked in a real browser: home → spreads → question, back, back = home; home's back leaves.

### Ticket 66: iOS groundwork
Rohit, 30 Nov 2026 (more tickets overnight). Branch tarot-ios (on top of ticket 65), CONTRACT v34, no migration.
1. **app/ios**: `npx cap add ios` with @capacitor/ios 8.6.2 (Swift Package Manager), icons, ITSAppUsesNonExemptEncryption false.
2. **.github/workflows/ios.yml**: unsigned simulator build on macos-15, by hand or when app/ changes.
- Not in this ticket: Apple Developer account, signing, TestFlight, App Store listing, Sign in with Apple (not needed: no third-party login).

### Ticket 67: review fixes
Rohit, 30 Nov 2026 (more tickets overnight). Branch tarot-review (on top of ticket 66), CONTRACT v35, no migration.
1. **Razorpay's return address**: /tarot/?paid=… was a 404 (Hono's strict paths); now /tarot?paid=…, with a test that the page answers. Fixed in ticket 62's branch and carried up.
2. **Delete my account with a pass**: the second tap and the note say the pass ends too.

### Ticket 68: a thank-you on WhatsApp when a pass starts
Rohit, 30 Nov 2026 (more tickets overnight). Branch tarot-receipt (on top of ticket 67), CONTRACT v36, no migration.
1. **tellTarotPayer** (src/tarot/passes.ts): one text in English or Hindi, inside the 24-hour window only, once per order; called from the webhook, the page's check and the cron when a pass starts.
- Tests: tarotpasses.test.ts (once, the words, the link; outside the window nothing is sent and no attention is raised).

### Ticket 69: small comforts
Rohit, 1 Dec 2026, 05:10: "Think of few more subtle things that we need that improves things and continue building". Branch tarot-comforts (on top of ticket 68), CONTRACT v37, no migration.
1. **New day**: the page notices the IST day turned while it was open and reloads (fresh card and messages).
2. **Double taps**: a pile or "turn them over" tapped twice no longer shows "Something went wrong".
3. **Screen readers**: card pictures carry the card's name.
4. **Pass's last days**: "Your pass ends tomorrow, 9:30 am", nothing pushier.

### Ticket 70: installable web app and link previews
Rohit, 1 Dec 2026 ("few more subtle things"). Branch tarot-install (on top of ticket 69), CONTRACT v38, no migration.
1. **Add to home screen**: a web manifest and icons, so the website version installs with its own icon and opens full-screen.
2. **Link previews**: Open Graph tags and a 1200×630 picture, so a /tarot link shared on WhatsApp shows a card, not a bare link.
3. **Shared cards bring friends in**: the share text ends with a wa.me link that opens WhatsApp with TAROT typed.
- Worker size after: 2,680 KiB gzipped of the Free plan's 3 MiB (Workers Paid lifts it to 10 MiB).

### Ticket 71: the page reports its own errors
Rohit, 1 Dec 2026 ("few more subtle things"). Branch tarot-oops (on top of ticket 70), CONTRACT v39, no migration.
1. **Reports**: script errors from the page reach the Worker's logs and the audit log (TAROT_PAGE_ERROR, 50 a day), without personal data.
2. **Honest message**: a crash on loading says "Something went wrong" with Reload, instead of blaming the connection.
- Why: the app's home-screen crash (found while making store screenshots) and the card-back name clash both showed only as "No connection" or a blank card.

### Ticket 72: no names or prices in the game, a karmic coach page, plainer header, a faster voice
Rohit, 1 Dec 2026, 09:27, with three phone screenshots: "1. The booking is still 99 and i dont want to show shantha raos name, I will then show at the time of payment that the booking is with Shantha Rao, (create a beautiful karmic coach profile, for people to be impressed and pay). 2. I DONT understand last quarter 60% and 32/78 3. It says preparing and takes too long for audio to load, not sure it works." Branch tarot-coach (from main 6ebc73e), CONTRACT v40, no migration.
1. **No name, no price** in the game; **"Your karmic coach"** page from the website's own facts; booking on WhatsApp shows name and price before payment.
2. **Header**: "✦ 6 days in a row", "9 of 78 cards" (tap to explain); moon line in plain words.
3. **Voice**: short parts, first part fetched early, a player unlocked by the tap, the phone's voice after 6 seconds.

### Ticket 73: Shantha Rao's page, and the game's coach named
Rohit, 1 Dec 2026, 09:51: "for now the coach is Shantha Rao, build her profile, I have shared info earlier, please find a reference for inspiration on this and other things - https://lp.trigyaanstapowon.in/ use tiny fish to understand the design etc and improve the profile page & the website for our business". Branch tarot-coach-page (on top of ticket 72), CONTRACT v41, no migration.
1. **/coach**: a full page for Karmic Coaching with Shantha Rao, laid out after the reference (hero with her card, facts strip, three numbered pathways on a dark band, meet your coach, is this for you, steps, prices, questions, a booking dock), with its pressure tactics and unverified claims left out.
2. **In the game**: "Talk it through with Shantha Rao" and her profile, linking to /coach.
- Her photo (sent by Rohit, 1 Dec 10:17): cropped, metadata stripped, on the page, the booking bar and the game's coach tile.
- Not in this ticket: the disha-dira.com website itself (its source is not in this repository).

### Ticket 74: one plan, ₹111 every 30 days by autopay
Rohit, 1 Dec 2026, 11:15: "lets keep 111 for 30 days as the only option with autopay, I want the customers to remain paid customers, till they choose to consiously cancel". Branch tarot-autopay (from main f159338), migration 0031_tarot_subs, CONTRACT v42.
1. **Razorpay Subscriptions**: plan made once (₹111, every 30 days), a subscription per person, payment page on Razorpay; webhook, return check and cron add each paid cycle once.
2. **Said plainly, cancelled easily**: price, 30 days, auto-renewal and one-tap cancel shown before paying; "Cancel autopay" on the plan screen and in Your details; access kept to the end of the paid days; account delete cancels first.
3. **Only option**: the four one-off passes are no longer offered on the page.
- Not in this ticket: Google Play billing in the app; reminders before renewal from us (banks and UPI apps send them).
- Tests: test/tarotsubs.test.ts; tarotconsole wording.

### Ticket 75: the website, relaunched as Karmic Coaching for women (CONTRACT v43)
Rohit, 1 Dec 2026, 12:48: "Observe all the changes done so far, I want to launch my mom as a karmic coach, make changes to the website to upgrade it, see what was done for the tarot page, I love it, and lets launch it targeting women only". Branch website-karmic (from main a18f04e), no migration, no change to the Worker.
1. **site/**: disha-dira.com as static files in this repository (it was a separate Cloudflare Pages site whose source was not here): the home page in the look of /coach and the tarot game (cream, ink, rose, gold; Cormorant Garamond and Jost, self-hosted), written for women: hero with Shantha Rao's photo, why women come (six cards), the quote, the three pathways, today's free tarot card (wa.me TAROT), meet your coach, is this for you, three steps, prices, questions (including "Is this only for women?": anyone 18+ may book), booking dock.
2. **Policy pages rewritten** for Karmic Coaching: about, contact, terms (pathways, readings not prediction, the ₹111 every 30 days autopay plan and how to cancel), privacy (Disha Dira Tarot, the "Came for" topic, the two unkept screening answers), refund (the plan: cancel any time, no part refunds, charged-but-not-started refunded) and delivery. Same addresses, Udyam number and Meta domain-verification tag as before.
3. **Website workflow** (.github/workflows/website.yml, manual): runs test/site.test.ts, saves the site as a download, then `wrangler pages deploy` to the named project, "preview" (a preview address) or "live" (disha-dira.com).
4. **test/site.test.ts**: every link and font resolves; the domain check, number, Udyam number and address stay; the plan's terms are on terms and refund; no therapy, Silva, angel, remote viewing, guarantees, cures, years or "will predict".
- Not in this ticket: the live flags (ticket 76), the ads themselves (Rohit in Meta Ads Manager), Hindi pages.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; screenshots never committed.

### Ticket 76: the Karmic Coaching launch on live (CONTRACT v44)
Rohit, 1 Dec 2026, 12:48: "I want to launch my mom as a karmic coach … lets launch it targeting women only". Branch karmic-launch (on top of ticket 75), no migration.
1. **Live flags**: `KARMIC_FRONT_DOOR = "true"` (the topic menu, the Karmic Clarity Call, the Karmic Coaching answers) and `NEW_SERVICES = "true"` (services the owner turns on in live Settings → Services are offered; none are until she does) under `[env.live.vars]`.
2. **Order** (docs/GO-LIVE.md §21): services set in live Settings first, then merge and Deploy → live on the day the website (ticket 75) and the profiles change.
- Women-only is the ads' targeting and the website's voice; the bot books anyone 18+ as before.
- Pause: either flag back to "false" and Deploy → live.

### Ticket 77: a warmer first contact, and knowing where each woman came from (CONTRACT v45)
Rohit, 1 Dec 2026: launching "Karmic Coaching for women with Shantha Rao"; the first minutes on WhatsApp should feel personal and calm, not like paperwork. Branch warm-contact (on top of ticket 76, PR #95), migration 0032. Everything except item 5 is behind KARMIC_FRONT_DOOR; with it "false" every message is byte for byte as before (the flag-off whole-chat test, extended).
1. **Warm first line**: after the brand line, "I'm glad you wrote. Take your time." (and in Hindi); the disclosure shortened to one sentence per language plus the privacy link (automated booking assistant, booking only, Shantha Rao calls herself, our assistant and AI provider). docs/COPY.md regenerated.
2. **Amma's voice welcome**: `WELCOME_AUDIO_URL_EN` / `_HI` (unset by default). When set, Book (or "Book a call" as the first message) first sends her recording as a WhatsApp audio message by link, once per person, inside the 24-hour window only. How Rohit adds the file: docs/GO-LIVE.md §21. No voice is made or edited by the bot.
3. **Confirmation with her photo and a small ritual**: inside the window, her photo (images/coach/shantha.jpg, the /coach photo as a JPEG, served at /coach/shantha.jpg) right before the confirmation of a call or any session, and "How to prepare: a quiet corner, a glass of water, something to write with, your phone charged." under it. Outside the window the templates as before.
4. **Calling number**: `CALLER_NUMBER_DISPLAY` (unset by default; a Worker secret so it stays out of git). When set, the confirmations and reminders the bot writes itself say "Shantha Rao will call you from <number>. Save it as Shantha Rao." instead of "may come from a number you don't know". docs/KNOWLEDGE.md §18 Q13 (the assistant is told only that the confirmation has the number; never the number).
5. **Where she came from** (not behind the flag): a trailing "· code", " - code" or " | code" (1–12 letters and digits, at least one letter) on the first message of a conversation is kept (conversations.source, copied onto intros.source / sessions.source) and taken off the message, so "Book a call · web" is "Book a call" and "TAROT · A3" is "TAROT". The owner sees "Came from: A1" on Today, the calendar's day view and the person page, and a line on Today: per code, the last 7 days' chats, ₹99 calls booked and paid.
6. **Old Pranic-only lines** with the flag on: Instagram/Messenger's follow ask names Karmic Coaching; the console's rail says "Disha Dira" instead of "Healing Center"; "Who is this for?" has no Pet.
7. **Docs and evidence**: this ticket, CONTRACT v45, docs/AGENT.md, docs/GO-LIVE.md §21, STATUS.md; a synthetic chat sample and a 1366-wide Today screenshot, never committed.
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; synthetic data only; never invent Amma's words, voice, story, reviews, numbers or credentials.
### Ticket 78: the takeaway after a Clarity Call, a day-3 check-in, and "forward to a friend" (CONTRACT v46)
Branch after-call (on top of ticket 76, PR #95), migration 0033_takeaways. With KARMIC_FRONT_DOOR "true" only.
1. **Takeaway**: on the call's card (Today and the person page), once a ₹99 Karmic Clarity Call is marked done ("Session" or "Not right fit", applied), the owner or the call's practitioner fills "The pattern, in one line", "One small step for this week" and "Suggested next step" (none, the ₹799 session, or a service the bot offers). "Send takeaway" sends "From your call with Shantha Rao", the two lines and the suggestion with its length and price, [Book this] (the bot's booking steps) [Not now], and the check-in question [Yes, check in on me] [No thanks] (a second message when there is a suggestion: WhatsApp allows 3 reply buttons). In the 24-hour window as normal messages; outside it the drafted UTILITY template `call_takeaway` once approved (config); otherwise not sent: the card says so and shows the text, and the team gets a TAKEAWAY_UNSENT item; "Send now" on the card once she writes. Once per call, within 7 days of it. The lines are kept like the notes (table takeaways; the chat history keeps a label only). Audit TAKEAWAY_SENT / TAKEAWAY_UNSENT.
2. **Day-3 check-in, only if she agreed**: 3 days after "Yes, check in on me", inside config.hours (India time, not a day off): "How has the small step been?" [It helped] [Not yet] [Talk to Shantha]; window, else the drafted `gentle_checkin` once approved, else skipped silently. Once per call; dropped a week late; STOP ends it for good. "It helped": thank-you (+ the Google review link when config has one and the call ended in Session); "Not yet": a kind line + Book; "Talk to Shantha": the Clarity Call or the ₹799 session.
3. **Forward to a friend**: after "It helped", one optional message with a wa.me link that fills in "Book a call · friend" (ticket 77 reads it). Once per call.
4. Tests: test/takeaway.test.ts. Docs: CONTRACT v46, docs/AGENT.md §3.1e, docs/TEMPLATES.md 13–14 (EN+HI drafts), STATUS.md.
- Rules: no merge or deploy; no Meta, Cloudflare or Razorpay changes; the templates are drafts, never submitted; synthetic data only; screenshots never committed.

### Ticket 79: Gift a Clarity Call (CONTRACT v47)
Branch gift-call (on top of ticket 78, branch after-call), migration 0034_gifts. With KARMIC_FRONT_DOOR "true" for buying.
1. **Buyer**: Sessions & packages → "Gift a call to someone" → the first name the note shows (typed) → a ₹99 Razorpay payment link, description "Disha Dira gift call" (reference "gf_" + 16, 30 minutes, 3 a day). Paid (verified webhook or the cron's status read): an 8-character code (32-character alphabet with no 0/O or 1/I), single use, valid 90 days; the buyer gets a thank-you and a note to forward: "A 15-minute Karmic Clarity Call with Shantha Rao, a gift from <name>" with a wa.me link that fills in "GIFT <code>". Outside the 24-hour window no note can go (no template): the usual OUTSIDE_WINDOW item.
2. **Recipient**: "GIFT <code>" (her first message, after the language tap, or later) → a welcome, the code tied to her chat (once), and the Clarity Call booking; at the time step no payment link: the gift's verified payment is recorded as the call's payment (purpose INTRO, the buyer's pay_ id) and the call is booked as paid. Unknown, used or expired codes get one plain line. Refunds and cancellations as a ₹99 call (money back to the buyer's account). Unused for 90 days: the buyer may ask for a refund; the owner does it in Razorpay.
3. **Console**: Payments → "Gift calls": sold this month (count, ₹), used this month, not used yet, not used in 90 days, and each unused gift (buyer, number, until/expired, link to Razorpay).
4. Tests: test/gift.test.ts. Docs: CONTRACT v47, docs/AGENT.md §3.1b5, STATUS.md; site/terms.html and site/refund.html say how gifts work.
- Rules: no merge or deploy; no Meta, Cloudflare or Razorpay changes; synthetic data only.

### Ticket 80: a kind way to cancel a day (CONTRACT v48)
Branch kind-cancel (on top of ticket 79, branch gift-call), migration 0035_day_cancels.
1. **Console** (owner, and the practitioner for her own calendar: set_hours, as days off; never staff): "Can't take calls today" on Today, and "Can't take calls this day" on the Calendar's day view (today up to 60 days ahead, not on a day off already) → a confirm screen listing that day's bookings and whether each person can be messaged → confirm: each customer gets, inside the 24-hour window, "Shantha Rao is unwell today and can't make your call. We're sorry. Pick a new time — it's free." [Pick a new time] [Refund instead] ("session" for a session; "on <day>" for a later day). No approved template fits (there is no reschedule template), so a customer whose window is closed is listed for the team to call (a DAY_CANCEL_CALL item each, and on the result screen). Then the day becomes a day off. Audit DAY_CANCELLED (counts only). A second confirm tells nobody twice.
2. **Pick a new time**: the bot's day and time steps; free, not counted (a call keeps its one reschedule, a single session its one move), no 3-hour rule. **Refund instead**: the ₹99 call → CANCELLED_BY_US and its payment refunded (reason DAY_CANCELLED); a paid session cancelled and refunded; a package session back to the package. Once per booking.
3. Tests: test/daycancel.test.ts. Docs: CONTRACT v48, docs/AGENT.md §3.1b6, STATUS.md.
- Rules: no merge or deploy; no Meta, Cloudflare or Razorpay changes; synthetic data only.
### Ticket 81: the website, more personal and in Hindi (CONTRACT v49)
Rohit, 1 Dec 2026 (through the coordinator). Branch site-plus (on top of ticket 76, PR #95), no migration.
1. **Source codes** on every WhatsApp link: "Book a call · web", "TAROT · web", "Hi · web" (English pages); "Book a call · webhi", "TAROT · webhi", "Hi · webhi" (Hindi page). The bot reads them in ticket 77.
2. **"What your 15 minutes look like"** on both home pages, before How it works: 0–1 hello by name; 1–7 you talk, she listens; 7–10 she reflects your words and names the pattern; 10–12 one small thing to try this week; 12–14 a pathway, suggested once, yours to decide; 14–15 a warm close. "About right", not a script.
3. **Hear Shantha** (welcome-en.mp3 on the English page and /coach, welcome-hi.mp3 on the Hindi page) and **a free 3-minute pause** (set-it-down.mp3, no sign-up): hidden until the file is in site/audio/ (site/audio/README.md).
4. **Her story** and **kind words** (three, first name and city): hidden sections with placeholders; Rohit sends the real words, Claude pastes them and removes `hidden`.
5. **Next free call**: GET /api/next-free on the Worker (real calendar, 5-minute edge cache, CORS for the website only); the site shows it under the hero button in India time, or nothing.
6. **Hindi home page** site/hi/index.html, EN | हिं switch, hreflang; policy pages stay English.
7. **test/site.test.ts** extended; test/nextfree.test.ts for the route and /coach's player.
- Not in this ticket: the bot reading the codes (ticket 77); Hindi policy pages; recording, story or quotes themselves (Shantha and Rohit).
- Rules: no merge or deploy; no Cloudflare, Meta or Razorpay changes; screenshots never committed; nothing written in Shantha's voice.

### Ticket 82: first touch and first reading
(Built as tarot ticket 75, PR #101; tickets 82–85 were renumbered on 2 Dec because main took tickets 75–81 for the website work. They reach main through branch tarot-to-main.)
Rohit, 1 Dec 2026, 19:34, on the polish list (Claude Doc "Disha Dira Tarot: the polish list"): "get done with all the ones that are yours and assume the one for mine, assume the best for all of ammas & mine". Branch tarot-first-reading (on top of ticket 74), CONTRACT v43, no migration.
1. **Login screen**: the coach's photo (no name), "A quiet minute with the cards, just for you."; a "Hear a short welcome" button appears only once images/tarot-web/welcome.mp3 is added to WEB_FILES.
2. **Welcome form**: name and birth date (and the 18+ consent) only; birth time, time zone, place and email folded under "Add birth time and place". "See my first card" goes straight into today's card.
3. **Personal from the first word**: the explanation opens with the first name (assistant and rule-built); one fact about the person early; one or two small things to do today; ends on a question to sit with.
4. **Waiting**: a small breathing circle while the explanation is written.
- Tests: tarotpolish.test.ts; tarotstory.test.ts (opener).

### Ticket 83: the ask at the right moment, and leaving well
Same request (polish list, Rohit 1 Dec 19:34). Branch tarot-the-ask (on top of ticket 82), migration 0036_tarot_polish, CONTRACT v44.
1. **After a finished free reading** in a theme (not on replays, not for testers, once a day): "Would you like to keep going?", the price and terms in one sentence, "See the plan" and an equal "Not now".
2. **Plan screen**: what you get (three outcomes), then the terms plainly, a full refund on request within 3 days of the first payment, "Not now", and "we reply within one working day" on WhatsApp.
3. **After paying**: a "Welcome in" screen (what is open, when it renews, how to cancel).
4. **Before renewing**: home says "Your plan renews on …" in the last 3 days; a WhatsApp note 3 days ahead, inside the 24-hour window only, once per cycle (cron).
5. **After cancelling**: a kind goodbye and one optional question (four choices, 200 characters of their own words); cleared with the account.
6. **Owner's Payments screen**: plan shown, plans started, renewals paid, cancelled, and the reasons as counts.
- Assumed for Rohit (his "assume the best"): the 3-day full refund on request, and a one-working-day reply on WhatsApp.

### Ticket 84: the first week
Same request (polish list). Branch tarot-first-week (on top of ticket 83), CONTRACT v45, no migration.
1. **Collection**: a found card opens (name, keywords, meaning, upside-down meaning, its question); GET /tarot/api/card/:id answers only for a card the person has drawn.
2. **Your week in cards**: with 3+ readings in the last 7 days, home names the kind of card that came most, in plain words, "a pattern to notice, not a prediction".
3. **Your month**: the plan screen says how many readings since the plan began and how many of the 78 cards met.
- Not in this ticket: a web reminder (needs push; the app already has its own daily reminder) and the WhatsApp daily card (needs a Meta-approved template, Rohit's call).

### Ticket 85: polish everywhere
Same request (polish list). Branch tarot-polish (on top of ticket 84), CONTRACT v46, no migration.
1. **About**: from every footer: what it is, what it will never do (the content rules in plain words, Tele-MANAS), your details, a person on WhatsApp or by email.
2. **Larger text**: in Your details, remembered on the phone.
3. **When the page fails**: Reload, and "Still stuck? Message us on WhatsApp".
4. **Wording**: "See the plan" and "With the plan" on a used theme (no more "passes").
- Not in this ticket: Hindi screens and readings (needs Amma's or a native speaker's review of tone before it goes out).

### Ticket 86: our promises, a reading that feels wrong, and a pause
Rohit, 2 Dec 2026, 18:31, on the research doc "becoming the world's number 1 tarot app": "Build all that you can", and 18:32: "Assume the best where you need guidance, you are the expert". Branch tarot-trust (on top of tarot-to-main, #105), migration 0037_tarot_reports, CONTRACT v54.
1. **Our promises**: eight plain promises and Tele-MANAS, from every footer and at /tarot#promises without logging in.
2. **Something feels wrong with this reading**: under each explanation; four reasons; says what sending shares. One report per reading (a new reason replaces it). The owner's Payments screen lists this month's reports: reason, cards, the explanation with the first name taken out; never the question. Removed with the tarot account.
3. **A pause**: a fourth reading in one theme on one day first shows "Maybe let it settle" with "Back to my cards" and "Continue anyway".
- Tests: tarotpolish.test.ts (trust).

### Ticket 87: the reading remembers
Same request. Branch tarot-memory (on top of ticket 86), CONTRACT v55, no migration.
1. The explanation is given the person's last three finished readings of 14 days (date, daily or theme and question, cards); the assistant may connect one, lightly, "a pattern to notice, never a prediction".
2. The plain words (assistant off or failed) say when a card returns: "The Star also came to you on 28 Nov…".
- Tests: tarotpolish.test.ts (memory).

### Ticket 88: when a renewal fails, and a review asked for once
Same request. Branch tarot-billing (on top of ticket 87), CONTRACT v56, no migration.
1. **Retrying** (status pending): home and the plan screen say the last renewal didn't go through, the bank or UPI app will be asked again, the themes wait, today's card stays free, and WhatsApp for help.
2. **Stopped** (halted): "Autopay has stopped… Nothing more will be charged", and they may start the plan again; shown for 14 days. One WhatsApp note on subscription.halted, inside the 24-hour window only.
3. **Review**: in the Android app only, once ever, straight after a fresh reading once readings span three days, never beside the plan card: "Is this helping you?" → Google Play, or "Not now".
- Tests: tarotpolish.test.ts (billing trouble, review ask).

### Ticket 89: the ritual: sounds and a longer breath
Same request. Branch tarot-ritual (on top of ticket 88), CONTRACT v57, no migration.
1. **Sounds**: images/tarot-web/bell.mp3 (three sine tones, 2.6 s) and shuffle.mp3 (filtered noise, 0.9 s), made with ffmpeg here, no samples or licences; served at /tarot/web/. The shuffle plays as the deck shuffles, the bell as each card turns, at half volume.
2. **Sounds: on/off** in Your details, remembered on the phone (localStorage ddSound).
3. **Breathe with me for a minute**: on the breathing screen; five slow breaths (in 4, hold 2, out 6), "I'm ready" skips at any moment.
4. .mp3 files are bundled as Data (wrangler.toml rule, vitest.config.ts, modules.d.ts), which also lets Amma's welcome.mp3 (ticket 82) be added later.
- Tests: tarotpolish.test.ts (ritual).

### Ticket 90: Learn the cards
Same request (the research found learning is why the best-loved tarot app is loved). Branch tarot-learn (on top of ticket 89), migration 0038_tarot_learn, CONTRACT v58.
1. **Lessons**: six: the great cards in three parts (8, 7, 7), Wands and Cups 1–10, Swords and Pentacles 1–10, the people cards (Page, Knight, Queen, King). Each: a short plain intro, the cards to tap and read, "Quiz me on these" (five).
2. **Quiz**: the card's picture and four sets of words, one its own; the answer shows its meaning. GET/POST /tarot/api/learn; right moves a card up a box (due in 1, 3, 7, 14, 30 days), wrong back to box 1, due today.
3. **Review**: "N cards to review today" on the Learn screen.
4. **Certificate**: once every great card is in box 2 or more: the person's name, the date, "Print or save" (print shows only the certificate).
5. Entry: "Learn the cards" above Your collection on home. No jargon ("great cards", "families", "people cards").
- Tests: tarotpolish.test.ts (learn).

### Ticket 91: readings explained in Hindi
Same request (57% of Indian internet users prefer Indian languages). Branch tarot-hindi (on top of ticket 90), migration 0039_tarot_lang, CONTRACT v59.
1. **Choice**: "Readings in English" / "रीडिंग हिंदी में" in Your details (POST /tarot/api/lang; needs a profile; `lang` in the state).
2. **The explanation**: with Hindi chosen, the assistant is told to write simple, warm, everyday Hindi in Devanagari (card names may stay English); every other rule unchanged. A kept English explanation is written again once in Hindi (and back) when the language changes.
3. **Safety**: storyIsSafe also refuses Hindi words for death, illness, pregnancy, lottery, guarantees, curses, black magic and the evil eye (plain substrings; "स्वतंत्र" stays allowed).
4. **Voice**: the server voice (Aura 2) is English only, so a Hindi explanation says voice false and the phone reads it with its Hindi voice.
- Not yet: the screens and the cards' own words in Hindi (a later ticket, after a native speaker reviews the tone); the rule-built explanation (assistant off) stays English.
- Tests: tarotstory.test.ts (Hindi), tarotpolish.test.ts (choice).

### Ticket 92: the channel calendar in the Worker
Rohit, 3 Dec 2026, 07:10, on the Claude Doc "Disha Dira daily card channel on WhatsApp: action plan": "Okay let's execute this … Assume the best where a decision is required." Branch channel-calendar (from main), CONTRACT v60, no migration.
1. **scripts/channel/build.cjs FROM TO** (dev dependency astronomy-engine 2.1.19) writes src/tarot/channel-days.json: per IST day the card of the day, moon phase and % lit at 6 am IST, tithi at New Delhi sunrise, amanta month (Adhik marked), nakshatra (Lahiri), sidereal sun sign, festivals, exact sky events (moon quarters, sankrantis, equinoxes, solstices, eclipses with India visibility). About 14 KB gzipped.
2. **The card of the day**: all 78 evenly (18–19 times in four years), never twice within 70 days, never the same card on the same date a year later, no hard-looking card (Death, the Devil, the Tower; 3, 5, 7, 8, 9, 10 of Swords; 5 of Cups; 5 of Pentacles) on a festival. Seeded, so the build is the same every time.
3. **Accuracy**: festival rules (tithi at sunrise, midday, afternoon, Pradosh, midnight, moonrise; Bhadra for Holika Dahan; 6 ghatis for Raksha Bandhan; udaya fallback) reproduce Drik Panchang (New Delhi) for 25 festivals × 2027–2030; the build throws if any of the 100 differs. Moon-sighting festivals are left out.
4. **src/tarot/channel.ts** dayPlan(day): the facts, the universal day number, the post kind (weekly rhythm: Sun reflection, Mon week ahead, Tue learn, Wed poll, Thu affirmation, Fri ask your own, Sat voice note; festivals, full and new moons take the day), the opening line, theme, call to action and notes.
- Tests: test/channel.test.ts.

### Ticket 93: the channel writer
Rohit, 3 Dec 2026, 07:10 ("execute this … Assume the best") and 07:14 ("Own card has to be image with message on WhatsApp when we send it to customer"). Branch channel-writer (on top of ticket 92), CONTRACT v61, migration 0040_channel_posts.
1. **channel_posts** (day, card, kind, text, by ai|rules|person, edited_by, posted_at). No customer data.
2. **The 5 am IST job** (DAILY_JOBS "channel", only while TAROT_CHANNEL is "true"): today and the next 6 days, each once. A post already there is kept, so a person's edit is never written over.
3. **The middle**: with TAROT_AI "true", the assistant writes 60–90 universal words and one question in English and Hindi, from the card library and the day's plan, told the card's last three posts so it does not repeat itself; checked by the reading's safety check, a word count and no links. Otherwise, or if it fails: the card's meaning and self line, the moon line, the card's own question.
4. **The code's own lines**: the date, the kind (or festival) and the card in bold on top; at the foot the moon (phase, % lit, tithi, month), the day number, the call to action with the tagged link `/tarot?ref=ch-<day>` and "A reflection, not a prediction."
5. **The card pictures for WhatsApp**: WhatsApp sends only JPEG or PNG pictures, and the app's art is 260-px WebP. scripts/channel/cards.py makes 78 JPEGs (1080×1350: the 1909 Waite–Smith scan from Wikimedia Commons, public domain, on the app's night colours, the card's name and three words, "Disha Dira" small at the foot) in public/tarot/card/, served as static files by wrangler [assets] (outside the 3 MiB Worker bundle). Used by the channel's "Save image" (ticket 94) and the personal card (ticket 96).
- Tests: test/channelpost.test.ts.

### Ticket 94: the Channel posts page and /tarot/today
Branch channel-console (on top of ticket 93), CONTRACT v62, no migration.
1. **/app/channel** (see_money, so the owner; a "Channel posts" button under Payments' tarot numbers while TAROT_CHANNEL is "true"): today and the next 6 days, each with its card picture (tap to save), its words in an editable box, "Save picture", "Open the Channel" (only when CHANNEL_URL is set), "Save words" (by 'person', edited_by, never written over by the 5 am job) and "Posted" (posted_at). No script: the console allows none.
2. **/tarot/today** (public, while TAROT_CHANNEL is "true", cached 10 minutes): today's picture, the post without WhatsApp's * and _ marks or the link line, "Draw your own cards" (/tarot?ref=today-<day>) and "Get this card every morning on WhatsApp" (CHANNEL_URL). If the post is not written yet, the rule-built one.
3. **CHANNEL_URL**: an env var Rohit sets once the Channel exists.
- Tests: test/channelpage.test.ts.

### Ticket 95: the channel in the chat
Branch channel-bot (on top of ticket 94), CONTRACT v63, migration 0041_channel_events.
1. **"Today's card"** (today's card, daily card, card of the day, send me today's card, आज का कार्ड …; also as the very first message, after the language): the card's 1080×1350 picture with today's post as its caption (at most 1,024 characters; a longer post loses its link lines), then the "Open your cards" login button with "follow the Disha Dira Channel <CHANNEL_URL>". Replies, so free inside the window. Only while TAROT_GAME and TAROT_CHANNEL are "true".
2. **The posters** (secret TAROT_CHANNEL_POSTERS): at 6:25 am IST (DAILY_JOBS "channel-nudge", needs sends), each poster who wrote to the bot in the last 24 hours gets the picture with the post, then "Hold it and Forward to the Channel, or copy …" with a **Posted** button (ch_posted_<day>): it marks the post posted and, being their reply, keeps the window open for tomorrow. Not sent once posted. A Posted tap from anyone else changes nothing.
3. **Counts** (channel_events, no number, no conversation): "link" for /tarot?ref=ch-<day> or today-<day>, "today" for each chat ask; the Channel posts page shows the last 7 days with new chats from ads (conversations.source_ad_id).
- Tests: test/channelbot.test.ts.

### Ticket 96: Disha Dira Daily, ₹49 every 30 days
Rohit, 3 Dec 2026, 07:10 ("let's put a small fee to include them in the channel, figure out the way others do it") and 07:14 ("Own card has to be image with message on WhatsApp when we send it to customer"). Branch channel-daily (on top of ticket 95), CONTRACT v64, migration 0042_tarot_daily.
- **Why not a paid Channel**: a WhatsApp Channel cannot be locked, and WhatsApp's own Channel subscriptions are not confirmed in India; private groups would show members' numbers to each other. Paid daily content from a business number is the usual way (as astrology and tip services do): opt in, pay by autopay, get it each morning, stop any time.
1. **DAILY** (also the line under "Today's card"): no profile → "tell us your name and birth date" with the login button. Else the offer, price and terms first: ₹49 every 30 days by autopay, renews until cancelled, STOP DAILY any time, the 3-day refund; or "included in your tarot plan" while a pass runs. Buttons Start for ₹49 / Start, free / Not now.
2. **Paying**: a Razorpay subscription on its own plan (₹49, period daily, interval 30; notes.app "daily"), its page as a button (the same page again within the hour). The verified subscription.* webhook (or the 6:30 job's check of pages opened in the last 3 days) turns it on at the first paid cycle and says "Your first card arrives tomorrow at 6:30 am". No tarot pass: Daily is its own thing.
3. **The morning card** (DAILY_JOBS "daily-cards" 06:30, needs sends): one reply-button message with the card's 1080×1350 picture as its header: "Good morning, <first name>. Your card today: <card>", the card's meaning and self line, the personal day number and its words, the moon, the card's question, "Your full reading: <link ?ref=daily-<day>>", "A reflection, not a prediction."; buttons Thank you (silent; keeps the window open) and Stop Daily. The card: a hash of the person and the date, never yesterday's. Only inside the 24-hour window; otherwise skipped (template daily_card drafted, docs/TEMPLATES.md §15). Once a day per person. Turned off when the paid period (plus a day) or the plan ends.
4. **Stopping**: STOP DAILY or Stop Daily cancels the autopay at once (what is paid stays paid) and turns it off; "Delete my account" does the same.
5. **Owner**: counts only on /app/channel (on, paying ₹49, with the ₹111 plan). Money stays in Razorpay.
- Tests: test/daily.test.ts.

### Ticket 97: the Website workflow gets its own Cloudflare token (CONTRACT v65)
Rohit, 4 Dec 2026: Actions → Website failed twice with "Authentication error [code: 10000]" on /pages/projects/disha-dira, although the token he edited shows Cloudflare Pages: Edit. The Pages project (disha-dira, with disha-dira.com) may be in another Cloudflare account than the one the Worker's token and account ID cover.
1. .github/workflows/website.yml: `CLOUDFLARE_API_TOKEN` = `secrets.CLOUDFLARE_PAGES_TOKEN`, else `secrets.CLOUDFLARE_API_TOKEN`; `CLOUDFLARE_ACCOUNT_ID` = `secrets.CLOUDFLARE_PAGES_ACCOUNT_ID`, else `secrets.CLOUDFLARE_ACCOUNT_ID`. Nothing else changes; Deploy is untouched.
2. docs/GO-LIVE.md §21: how to make that token (Account → Cloudflare Pages → Edit, for the account that holds disha-dira) and the two secrets.

### Ticket 98: "TAROT · web" in any chat, and a "booking done" page after paying (CONTRACT v66)
Rohit, 4 Dec 2026: (1) from his WhatsApp Web, "TAROT · web" brought the tarot link; (2) from Amma's phone, which had chatted with the bot that day, the same words got "I'm the booking assistant and can't answer typed questions"; (3) after paying ₹99 the page in WhatsApp's browser was blank: "it should tell booking done, you will get a WhatsApp message".
1. src/warm.ts, src/whatsapp.ts: a trailing "· <code>" (the middle dot only our links write) is taken off and kept on any message; " - <code>" and " | <code>" stay first-message only (people type dashes).
2. Payment links (src/booking.ts, src/session.ts, src/packages.ts, src/gift.ts) carry callback_url = PUBLIC_URL/paid?for=booking|package|gift. GET /paid (src/paylink.ts) shows "Payment received: your booking is done. You'll get a WhatsApp message with the details in a minute." in English and Hindi with a Back to WhatsApp button; no refresh, no database change (the webhook still confirms). If Razorpay's razorpay_payment_link_status is anything but "paid": "The payment didn't go through".
3. The /p/ page's paid text says the same: booking done, a WhatsApp message with the details.

### Ticket 99: ads send women to the website, and the website keeps the ad's code (CONTRACT v67)
Rohit, 4 Dec 2026: "I want her to go to the website" (the ads open disha-dira.com, not WhatsApp).
1. site/site.js: an ad's link adds `?a=<code>` (A1, A2H, A3…). The script swaps " · web" / " · webhi" at the end of every wa.me button's text for " · <code>" and carries `?a=` on the language switch, so "Came from" on Today still names the ad. Codes must be 1–12 letters and digits with a letter; anything else leaves the buttons as they are. Nothing is stored.
2. test/site.test.ts checks the script reads `?a=` that way.
3. The Launch Kit's campaign and journey (Rohit's doc) say: objective Traffic, destination disha-dira.com/?a=<code>.

### Ticket 100: ad codes keep proper spaces in the WhatsApp button text (CONTRACT v68)
Found in the launch checks, 4 Dec 2026: on the live site, /?a=R2 made the button link `?text=Book+a+call+%C2%B7+R2` (URLSearchParams writes spaces as "+"). WhatsApp may put a literal "+" in her message, and then the bot reads neither "Book a call" nor the code.
1. site/site.js writes the new text with encodeURIComponent, the same %20 form as the page's own links.
2. test/site.test.ts checks the script never sets "text" through searchParams.

### Ticket 101: the website reads better on a phone (CONTRACT v69)
Rohit, 4 Dec 2026: "refine the UI for better mobile viewing, minor things to be refined". Checked at 360 and 375 px wide (English and Hindi).
1. Header: "Book a call" never breaks onto two lines; on phones under 400 px the brand and gaps are a little smaller; the EN | हिं links get a bigger tap area.
2. Hero pill: on phones under 400 px it shows "Karmic Coaching for women · by phone" (the languages are already in the facts below), so it stays on one line.
3. The bottom bar: on phones the button says "Book now" ("बुक करें"), so "Karmic Clarity Call" is no longer cut; site.js shows the bar only after the hero's own button has scrolled out of view (without the script it shows as before).
4. The six topic icons are small drawn icons in a soft circle, not text symbols that each phone draws differently.
5. Lining figures in the serif (15 min, 1 : 1, 0–1 min, ₹5,000), so numbers no longer read as letters.
6. A little less padding on small phones (sections, prices box, the minute-by-minute list).

### Ticket 102: the website on a real phone: no stale styles, nothing overlapping with large text (CONTRACT v70)
Rohit, 4 Dec 2026, with screenshots from his Android phone (about 412 px wide, larger system text): "there seems to be overlap, misaligned, mismanagement of space". His phone showed both dock labels at once (new page, stylesheet kept from before for up to 4 hours) and, with large text, the dock button ran over "Karmic Clarity Call".
1. Every page asks for /style.css?v=<n> and /site.js?v=<n> with one shared version; bump it whenever either file changes. A test checks every page uses the same version.
2. On phones (under 820 px) the dock is her face and one wide button, "Book your ₹99 call" / "₹99 की कॉल बुक करें"; no text beside it to overlap.
3. The dock shows whenever the hero's own button is off screen (also on the first screen when large text pushes that button down).
4. Under 560 px: the header keeps the name and EN | हिं only (the dock books), the hero button is full width, the pill drops its language part. Buttons can wrap to two balanced lines.

### Ticket 103: talk first, pay after, for the Karmic Clarity Call (CONTRACT v71, migration 0043_pay_after)
Rohit, 7 Dec 2026: the first Reel A ad (₹1,049, 43,507 women reached, 578 link clicks, 365 page loads) brought no bookings. "lets get the recommended changes done": the ads open WhatsApp, and she talks to Shantha before paying.
1. With PAY_AFTER "true" (test and live in wrangler.toml), the time she picks for the Clarity Call is booked at once: slot BOOKED, intro PAID with intros.pay_after = 1, no payment row. Photo, confirmation (afterConfirmed: "There is nothing to pay now: after the call we'll send you a link to pay ₹99"), the three questions, and the team's phone alert (target after:<intro id>, "pays after the call").
2. After the call (src/outcomes.ts): "Suggest a session" sends the ₹99 link first (di-after-<intro id>, open 7 days, /paid?for=after), then the session options; "Not the right fit": afterNotFit, nothing to pay, no refund item; "Missed" and "Rude" as before.
3. Paying it (src/pay/apply.ts): afterPaidThanks, nothing booked. The link ending unpaid: the owner's item AFTER_UNPAID, no message.
4. Not offered (the pay-first steps instead) after an earlier pay-after call that was missed, rude, or is unpaid after "Suggest a session". A gift still books first. Sessions and packages are unchanged (paid first).
5. A day Amma cancels: a pay-after call is told there is nothing to refund (daycancel noCharge).
6. Words: with PAY_AFTER on, how it works, the refund answer, the trust answer, the call's row and the Clarity pitch say "pay after the call" (src/copy.ts afterOver).
7. **Kept off** (Rohit, 7 Dec 2026, 20:09: "they don't pay 99 after the call, that has been the past experience"; he chose "Pay first, as before"): PAY_AFTER is "false" on test and live, so the bot books and pays exactly as before; the website, refund and terms pages keep their pay-first words. The code and migration 0043 stay (tickets 104 and 105 are built on them), switched off.


### Ticket 104: tarot readings with Shantha Rao, and friend codes
Rohit, 7 Dec 2026, 18:30: "Lets go ahead … I want to launch in a few days … Assume the best" (the plan doc "Disha Dira launch and growth plan"). Branch tarot-readings, on top of ticket 103 (pay-after), CONTRACT v72, migration 0044_tarot_readings.
1. **Two readings** as catalogue services, on and offered: *Tarot reading, 15 min* ₹299 (cap 6 a day) and *Tarot reading, 30 min* ₹599 (cap 4 a day), pathway UNDERSTAND, a phone call, paid first, with one question after payment ("What would you like the cards to look at?"). The owner can change or turn them off in Settings → Services. They are never in the coaching lists (Book, the front door, after-call suggestions).
2. **READING** (reading, tarot reading, special reading, रीडिंग …), also as a first message and with a code ("READING · FLATA"): the list of readings, with "For reflection, not prediction" and the 18+ line.
3. **Friend codes**: F + 2 to 11 letters or digits (FLATA). With one as where she came from, her first paid tarot reading is ₹100 off (₹199 / ₹499); the payment check accepts exactly that amount. /app/channel shows each code's people and paid readings, with "a free 15-minute reading for every 2 paid" (given by hand).
- Tests: test/readings.test.ts; services.test.ts counts the seeded two apart from the readings.

### Ticket 105: the tarot game's code, the reading button and pay-after words
Rohit, 7 Dec 2026, 18:30 (launch in days); the website chat's handover (7 Dec): give the game's links a code and say "after the call" while PAY_AFTER is on. Branch tarot-game-code, on top of ticket 104, CONTRACT v73, no migration.
1. "Book a first call on WhatsApp" sends **Book a call · TG**; a new **Book a tarot reading** button sends **READING · TG** (ticket 104's list). TG is not in the handover's list of codes in use.
2. With PAY_AFTER "true" the page gets data-after="1": "You pay for the first call only after it, and nothing at all if a session isn't the right fit", and under the buttons "Nothing to pay before the first call. For a tarot reading, the time and the price are shown on WhatsApp before you pay." (No call or reading price in the game, as ticket 73 says.) Otherwise the words are as before.
3. **Live**: TAROT_CHANNEL "true" for the launch; CHANNEL_URL is added as a Secret so deploys keep it (GO-LIVE §22).
- Tests: test/tarotcoach.test.ts.

### Ticket 106: two wording fixes in the tarot reading flow
Rohit, 8 Dec 2026, 13:51: "lets work on the pending things for the launch" (the two fixes offered on 7 Dec after his test chat showed "Pay ₹199"). Branch reading-words, from main 25875de, CONTRACT v74, no migration.
1. **Pay message**: when a friend code took money off (ticket 104), the pay message starts with friendOffLine: "Your friend's code takes ₹100 off: ₹299 becomes ₹199." (Hindi too). Without a discount, nothing changes.
2. **Times message**: serviceTimesFor gets the service's name without a trailing ", 15 min" / ", 15 मिनट" (booking.ts withoutLength), since the message already says "It is 15 minutes". Names without a length are unchanged.
3. Housekeeping: ticket 105 committed a stray `node_modules` symlink (the .gitignore line "node_modules/" doesn't match a link); it is removed and .gitignore says "node_modules".
- Tests: test/readings.test.ts (the times message; the pay message with and without the code); docs/COPY.md regenerated.

### Ticket 107: the tarot game, honest and lighter (from the 8 Dec council review)
Rohit, 8 Dec 2026, 20:11: "Critique the tarot app build from multiple angles /llm-council and arrive at constructive meaningful well researched feedback and then let's execute that". A walk-through as a new user, five advisors, five reviews. Branch tarot-honest, from main 25875de, CONTRACT v75, no migration.
1. **No predictions** (CONTRACT content rules): love_heart and love_months leave THEMES.love.spreads (SPREADS keeps them, so old readings open; new ones get 400). ppf → "Past, present, next step" (Next step: what you can do from here); sao Outcome → "What it opens"; work_path "Where it leads" → "What it builds"; celtic "Near future" → "What to meet next", "Where it leads" → "The lesson"; love_bond "Them" no longer says what they feel. Love and work ready questions ask about her own side. Card lines reworded: Wheel of Fortune (both ways), The Star (reversed, work), Eight of Wands keyword, Ace of Swords (self), Ten of Swords (meaning, self), Five of Pentacles (meaning, reversed, keyword).
2. **Choosing cards**: the 22 face-down cards sit in three rows of 8, 7, 7 (about 43 px apart, 50 px wide), same order as the cut deck; "Turn it over" for one card.
3. **No repeats**: once the explanation loads, a single card's meaning and question and any "In short" line it already says are hidden.
4. **Home and first minute**: the streak chip waits until 1 day; Shantha Rao's card right after Today's card (once); "Your numbers and signs", all folded; the first form says "Your name" (birth name works best) and why the birth date is asked; the login screen links "See today's card first" to /tarot/today when today's post exists.
- Tests: test/tarothonest.test.ts (no prediction phrases in 78 cards, offered spreads and questions; the first-minute changes); test/tarothome.test.ts (hidden spreads return 400).
- Not in this ticket (council, for later with Amma): her own voice for the cards, Hindi first, "your week in cards" on day 7, iOS.


### Ticket 108: Just talk: the bot welcomes and passes every chat to Shantha (CONTRACT v76, migration 0045_talk_alerts)
Rohit, 17 Dec 2026, 08:56: "If anyone comments on the reel or DMs, it should handle it well and give the bot number. The bot should only have a basic conversation and handover to Shantha, no pushing for booking. Shantha will decide if she wants to move forward. We will not encourage calling." 08:57: "remove all the other flows for now". The tarot app stays (his answer, same morning). Branch just-talk, from main ae8a2c7.
1. **WhatsApp** (src/talk.ts, JUST_TALK; test and live "true", top level "false"): a short first message ("hi", "Book a call · web", a photo, three words or fewer) gets one welcome: automated assistant, Shantha reads every message, "What would you like to share with her?" No buttons, menu, price or call. The next message (or a first message that already says something) gets "I've passed your message to Shantha, and she will reply to you here herself. She replies Monday to Saturday." and the chat goes to HUMAN mode (requestHuman, why "talk": one item, one email). Hindi when she writes in Devanagari or Roman Hindi, or came from webhi. Safety, opt-out, the noise rules, TAROT / a TAROT code / Today's card, taps from someone with a booking open and typed answers to an open step go the usual way.
2. **Shantha's phone** (src/alerts.ts queueTalkAlert, push_outbox kind MESSAGE): an alert to every active practitioner and the owner when a chat is passed on and when the person writes again (one per chat per 10 minutes), and one more 18 hours after the person's last message if nobody from the team has replied, while WhatsApp's 24-hour window is open. No name, no words; it opens /app/inbox/<id>. The practitioner's quiet hours apply.
3. **Nothing goes back to the bot**: returnStaleHumans does nothing while JUST_TALK is on; followUpsOn is false (no booking follow-ups, after-call reminders, review asks or check-ins); a handed-over chat gets no "Got it, this is with our team" on top of "passed".
4. **Instagram and Messenger** (src/social.ts): a DM gets one warm line and [Message Shantha] (wa.me, "Hi" typed, the ref kept); later messages the short pointer, at most once in 6 hours; a comment gets the comment line as a private reply. No follow ask, no follow check, no prices. Safety, insults, "stop" and "delete my data" as before.
5. **Website**: every booking button becomes "Message Shantha" ("Hi Shantha · web", "नमस्ते शांता जी · webhi"); the steps say write, she replies herself, only if it helps; "What your 15 minutes look like" is hidden; no "Next free call" line. Prices stay listed.
6. **Came from IG**: a WhatsApp chat opened from our Instagram or Messenger reply ("(ref: IG…)") keeps IG or FB as its source, so the console shows where she came from. A tap on the 18+ question (age_) still reaches the booking code, for when Shantha books for someone.
- Tests: test/talk.test.ts (11), test/social.test.ts "Just talk" (4), test/site.test.ts updated.
- Not in this ticket: Meta App Review for comment replies (docs/SOCIAL.md), the reel editor (not part of the Worker).

### Ticket 109: Shantha handles the chats herself, in a simple view (CONTRACT v77, no migration)
Rohit, 17 Dec 2026, 10:27: "make the Disha Dira app really simplified with the ability for my mom to handle the chats". Branch simple-chats, on top of ticket 108 (just-talk).
1. **Permissions** (src/auth.ts): the practitioner may reply to chats (reply_chat "yes") and read every chat that isn't a safety one, plus safety ones of her own customers (read_chat "own-or-not-safety", a new cell). Safety follow-ups stay with the owner.
2. **Her tabs** (src/ui.ts): Today, Chats (the Inbox, under that name for her), Calendar, Settings. People has no tab of hers; its pages still open from a chat or a booking.
3. **Her Chats** (src/inbox.ts simpleScreen, simpleDetail): one list "Waiting for your reply" (oldest first; no views, claims or safety chats), then the open chat: her name and the reply window, the messages, a large reply box and Send, "Finished with this chat" (closes it with the note "Finished"; she types nothing), and "Book a call for her" (with herself, a payment link on WhatsApp). Larger type, full-width buttons. No Assign, Hand back or Gist.
4. **Today**: her waiting-chat cards have Reply only (no Hand back).
5. From a chat she may also move her own call or session to a free time (move_booking was always "own"; the Inbox was closed to her before).
- Tests: test/simplechats.test.ts; test/members.test.ts and test/ui.test.ts updated (her tabs, the two permission rows).

### Ticket 110: a faster app, and "did my reply reach her?" (CONTRACT v78, migration 0046_message_errors)
Rohit, 17 Dec 2026, 18:31, with a screenshot of Amma's chat: "1. The app is slow, each button takes a while to load. 2. The message was sent here but not received by the customer". Branch fast-chats, from main.
1. **Speed** (wrangler.toml): the test and live Workers use Smart Placement (`placement = { mode = "smart" }`), so Cloudflare runs them next to their D1 database. A console page makes 9 to 15 database calls one after another (measured: Chats 10, a chat 15, Calendar 15); each used to cross from the phone's nearest data centre to the database and back.
2. **Why a message didn't arrive** (migration 0046: messages.error): Meta's error code and words, from its answer when it refuses a message at once (src/send.ts) or from the "failed" delivery status it sends later (src/whatsapp.ts). No personal data: Meta's own words.
3. **Ticks on team replies** (src/inbox.ts, both the owner's Inbox and Shantha's Chats): under each reply by the team, "Sent ✓", "Delivered ✓✓" or "Read ✓✓" as WhatsApp reports it, "Sending… check again in a minute" when the outcome isn't known yet, and "Message not delivered" when it failed. The owner also sees Meta's reason, e.g. "(131026 Message undeliverable)"; Shantha doesn't. Bot and assistant messages are unchanged.
4. **A reply is never lost half-way** (the cause of the 6:07 pm reply: Settings → Activity showed "Inbox reply · DUPLICATE"). A slow page meant the first tap's request was cut off after the message was stored (PENDING) but before it went to Meta; the second tap found the stored row, counted it as a duplicate and sent nothing, while the chat showed the message. Now: (a) the send runs inside waitUntil, so it finishes even if the phone gives up waiting; (b) a PENDING row older than a minute never reached Meta and may go again (src/send.ts, STUCK_MS), and a team reply stuck in SENDING for over a minute may go again when a person sends it again (the bot's own messages never resend from SENDING); (c) such a reply shows "Not sent. Please send it again."; (d) a second tap while the first is still sending says "Your reply is on its way" instead of "already sent".
- Tests: test/fastchats.test.ts; test/whatsapp.test.ts (a failed status keeps Meta's reason).
