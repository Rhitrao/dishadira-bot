# Go-live checklist (for Rohit)

Plain steps, no coding. Do them in order and tick them off. Nothing here changes by itself: the bot ships with every safety switch **off**, so it cannot message anyone or take money until you turn the switches on in step 15.

You will use these places: the Cloudflare dashboard, GitHub (this repository), the Meta developer and WhatsApp Manager pages, and the Razorpay dashboard. Where a step says "ask Claude", start a coding session and say what you need.

Two copies of everything exist: **test** (practice data, Razorpay Test Mode, Meta test number) and **live** (real data, real money). They have separate databases and separate Workers, so they never mix.

**Words used.** *Worker* = the bot's program on Cloudflare. *D1* = its database. *Secret* = a password-like value you paste into Cloudflare and never into GitHub. *Flag* = an on/off switch in `wrangler.toml`.

---

## A. Get the test copy running

### 1. Create the two databases
- [ ] Cloudflare dashboard → **Storage & databases → D1 SQL database → Create database**.
- [ ] Create one named exactly `dishadira-bot-test` and another named exactly `dishadira-bot-live`.
- [ ] Open each and copy its **Database ID** (a long code like `1a2b3c4d-...`).
- [ ] In GitHub open `wrangler.toml` (pencil icon). Replace `00000000-0000-0000-0000-000000000001` with the **test** ID and `00000000-0000-0000-0000-000000000002` with the **live** ID. Do not touch anything else. Commit it on a new branch and open a pull request; merge it when the checks are green. (Database IDs are not secret.)

### 2. Create the Cloudflare API token and tell GitHub
- [ ] Cloudflare dashboard → **My Profile → API Tokens → Create Token → Create Custom Token**.
- [ ] Give it these permissions only: **Account → Workers Scripts → Edit**, and **Account → D1 → Edit**. Nothing else. Under *Account Resources* choose your own account only.
- [ ] Copy the token (it is shown once).
- [ ] Copy your **Account ID** (Cloudflare dashboard → Workers & Pages → right-hand side).
- [ ] GitHub → this repository → **Settings → Secrets and variables → Actions → New repository secret**. Create `CLOUDFLARE_API_TOKEN` (the token) and `CLOUDFLARE_ACCOUNT_ID` (the account ID).

### 3. First deploy of the test copy
- [ ] GitHub → **Actions → Deploy → Run workflow**, choose **test**, run. It runs all the checks, prepares the test database, then deploys. Wait for green.
- [ ] If it fails, copy the red error text into a Claude session. Do not retry blindly.
- [ ] Cloudflare → Workers & Pages: you now have a Worker named `dishadira-bot-test`. Note its web address (ends in `workers.dev`).

### 4. Add the Worker secrets (test)
Cloudflare → Workers & Pages → `dishadira-bot-test` → **Settings → Variables and Secrets → Add → Type: Secret**. Add each name below with its value. Never paste these into GitHub, a chat, or a screenshot.

| Secret name | What it is | Where the value comes from |
|---|---|---|
| `WA_TOKEN` | Permission for the bot to send WhatsApp messages | Meta Business settings → Users → **System users** → create one, give it your app, **Generate token** with `whatsapp_business_messaging` and `whatsapp_business_management`. Use the permanent token, not the 24-hour test token. |
| `WA_APP_SECRET` | Lets the bot check that messages really come from Meta | Meta developer app → **App settings → Basic → App secret → Show** |
| `WA_VERIFY_TOKEN` | A password you invent; Meta repeats it back when connecting the webhook (step 8) | Make up a long random phrase (20+ letters and numbers). Keep a copy: you paste the same phrase into Meta in step 8. |
| `WA_PHONE_ID` | Which WhatsApp number sends | Meta developer app → **WhatsApp → API Setup → Phone number ID** (test number for the test copy, the Airtel number for live) |
| `RAZORPAY_KEY_ID` | Your Razorpay key id. It starts with `rzp_test_` (Test Mode) or `rzp_live_` (Live Mode) | Razorpay dashboard → **Account & Settings → API Keys → Generate Key** (in the right mode). **Test Mode keys for the test copy, Live Mode keys for live.** The bot refuses to create payment links if the key's prefix does not match the copy's `PAYMENT_MODE`. |
| `RAZORPAY_KEY_SECRET` | The secret that goes with that key id | Shown once when you generate the key; copy it then. Same rule: Test keys for test, Live keys for live. |
| `RAZORPAY_WEBHOOK_SECRET` | A password you invent; Razorpay signs every payment notice with it and the bot checks that signature | Make up a long random phrase (20+ letters and numbers). You paste the same phrase into Razorpay in step 9. Test and live use different phrases. |
| `ACCESS_TEAM` | The name of your Cloudflare Zero Trust team | Zero Trust dashboard → **Settings → Custom pages → Team domain** (the part before `.cloudflareaccess.com`) |
| `ACCESS_AUD` | The code that identifies the Access application from step 5 | Zero Trust → **Access → Applications →** your application → **Overview → Application Audience (AUD) Tag** |
| `AMMA_EMAIL` | The Google address Amma signs in with | Ask Amma which Google account she uses. The first visit to `/app` makes this address the practitioner (once; later changes are made in Settings → Team). |
| `ROHIT_EMAIL` | The Google address you sign in with | Yours. Only this address can open `/admin`, and the first visit to `/app` makes it the owner (once). |
| `DIGEST_TO` | Where the 9 pm summary and alert emails go | Your own address; it must be the verified address from step 6 |
| `ANTHROPIC_API_KEY` | Lets the assistant answer typed questions (only used when `AI_REPLIES` is `"true"`, see step 14d) | Anthropic Console → **API keys → Create key**. Give the key its own workspace or project and set a **monthly spend limit** (for example US$10). Use a different key for test and live. The same kind of key also goes into GitHub for the manual eval (STATUS.md). |

Never paste these values into GitHub, chat or screenshots. Razorpay shows the key secret only once; if you lose it, generate a new key.

### 5. Protect /amma and /admin with Cloudflare Access
Access is the front door: only the right Google accounts get in.
- [ ] The bot needs a normal web address on your own domain (the `workers.dev` address cannot be limited to two pages). Cloudflare → `dishadira-bot-test` → **Settings → Domains & Routes → Add → Custom domain** → `bot-test.disha-dira.com`. (For live later: `bot.disha-dira.com`.) After the next Deploy, check the domain is still listed; if it vanished, tell Claude.
- [ ] Zero Trust → **Access → Applications → Add an application → Self-hosted**.
- [ ] Name it `Disha Dira bot (test)`. Add two destinations on that hostname: path `/amma` and path `/admin` (not the whole site: WhatsApp and Razorpay must reach the other addresses without logging in).
- [ ] Add one **Allow** policy that lists exactly two emails: Amma's and yours. (The bot itself then lets only you into `/admin`.)
- [ ] Sign-in method: **Google** (or one-time PIN if Google is not set up).
- [ ] Copy the **AUD tag** into the secret `ACCESS_AUD` (step 4).
- [ ] Check: open `https://bot-test.disha-dira.com/admin` in a private window. It must ask you to sign in. Signed in as you, you see the console. Open `/amma` as Amma (or as you): you see "Calls and sessions". Anyone else must be refused.
- [ ] Check: `https://bot-test.disha-dira.com/health` must open **without** signing in.

### 6. Email Routing and the verified address
The bot sends the 9 pm digest and alerts only to one address you have verified.
- [ ] Before you start: does `disha-dira.com` already receive real email (for example a Hostinger mailbox)? Enabling Email Routing replaces the domain's mail records. If unsure, stop and ask Claude first.
- [ ] Cloudflare → your domain `disha-dira.com` → **Email → Email Routing → Get started / Enable**.
- [ ] **Destination addresses → Add destination address** → your own email. Open the email Cloudflare sends and click the verification link. The address must show **Verified**.
- [ ] Put that same address in the secret `DIGEST_TO`.
- [ ] The bot sends from `bot@disha-dira.com` (set in `src/config.ts`, `mail.from`). If Cloudflare does not accept that sender, ask Claude to change it.
- [ ] Later check: after step 15 the 9 pm email arrives. If not, look at Worker logs (Cloudflare → the Worker → Logs).

### 7. Switch on the test flags
The flags are in `wrangler.toml`, under `[env.test.vars]`. For the sandbox run, set `NEW_BOOKINGS = "true"` and `SENDS = "true"` and `OWNER_APPROVED = "true"` there **for test only**. Leave `PAYMENT_MODE = "test"`. Do **not** change anything under `[env.live.vars]` yet. Commit through a pull request, merge, then run **Deploy → test**.

### 8. Connect Meta (WhatsApp) to the test copy
- [ ] Meta developer app → **WhatsApp → Configuration → Webhook → Edit**.
- [ ] **Callback URL:** `https://bot-test.disha-dira.com/wa/webhook`
- [ ] **Verify token:** the same phrase as the secret `WA_VERIFY_TOKEN`. Click **Verify and save** (it must succeed).
- [ ] Under **Webhook fields**, subscribe to **messages**.
- [ ] With the Meta **test number**, add your own phone as an allowed recipient.

### 9. Connect Razorpay to the test copy
- [ ] Razorpay dashboard switched to **Test Mode** → **Account & Settings → Webhooks → Add New Webhook**.
- [ ] **Webhook URL:** `https://bot-test.disha-dira.com/pay/razorpay/webhook`
- [ ] **Secret:** the same phrase as the secret `RAZORPAY_WEBHOOK_SECRET` (step 4).
- [ ] **Active events:** tick exactly these five: `payment_link.paid`, `payment_link.expired`, `payment_link.cancelled`, `refund.processed`, `refund.failed`. Save.
- [ ] Check Payment Links works in Test Mode on your Razorpay account (Razorpay's onboarding/KYC item in `STATUS.md`; Live Mode keys only come after approval).

### 10. Submit the 7 templates
- [ ] WhatsApp Manager → **Message templates → Create template**. Create all seven exactly as written in `docs/TEMPLATES.md`: `call_booked`, `session_offer`, `session_confirmed`, `reminder`, `payment_update`, `package_confirmed`, `session_booked`. Category **Utility**, language English.
- [ ] Then create the seven **Hindi** versions (language **Hindi**, names ending in `_hi`: `call_booked_hi`, `session_offer_hi`, `session_confirmed_hi`, `reminder_hi`, `payment_update_hi`, `package_confirmed_hi`, `session_booked_hi`), wording in the "Hindi versions" part of `docs/TEMPLATES.md`.
- [ ] Approval usually takes minutes to a day. When one is approved, ask Claude (or edit `src/config.ts` yourself) to set that template's `approved` to `true` (for a Hindi one, its `hi.approved`), then run **Deploy → test**. A Hindi customer gets the Hindi template only once its own flag is `true`, and otherwise the English one.
- [ ] Amma reads `docs/COPY.md` (every message, English and Hindi) and tells you about anything that sounds wrong.

---

## B. The sandbox run (test copy only, no real money)

Do this Monday to Saturday between 14:00 and 19:00 India time, because that is when call times exist. Calls cannot be booked less than one hour ahead.

### 11. Book, call, pay, refund
- [ ] **Booking.** From your allowed phone, message the Meta test number. Choose a language, **Book a ₹99 call**, a service, a time. Tap the pay button and pay with a Razorpay **test** method (Razorpay's test card and test UPI details are on their docs pages "Test Card Details" and "Test UPI Details"). No real money moves in Test Mode.
- [ ] **Is it recognised as a test payment?** After paying you get the "call confirmed" message. Open `/admin`. There must be **no** item saying "A payment arrived with the wrong amount". If that item appears even though you paid exactly ₹99, something is wrong with how the payment was read (amount, currency, or a test/live key mix-up). **Stop here and send Claude the text of the item**; do not go live.
- [ ] **Amma's page.** Open `/amma` (as Amma or yourself). The call shows under Today with a Call button. The outcome buttons appear only once the call time has started.
- [ ] **Outcome: Session.** Once the time has started, tap **Session**, then **Yes**. Wait 10 minutes (the undo time). You then get the session offer on WhatsApp.
- [ ] **Single session ₹799.** You get a list with three options. Tap **Single session**, pick a time, pay ₹799 with the test method. You get "Your session … is confirmed". `/amma` shows it under the right day, marked "single".
- [ ] **A package.** From the menu tap **Sessions & packages → 10 sessions**, pay ₹5,000 with the test method (no time is asked). You get "Payment received. You have 10 sessions" with a **Book a session** button. Book one: you get "Your session is booked … Sessions left: 9" with no payment step, and `/amma` shows it as "package 1/10". Open **Help → My bookings** and try **Move** and **Cancel** (a package session cancelled 3 hours or more before goes back to the package).
- [ ] **Stopping a package.** In `/admin` open the person (`/admin/conv/<id>`), tap **Refund unused sessions**, check the amount (unused × ₹500), confirm, and see the refund in Razorpay's Test Mode dashboard.
- [ ] **Outcome: Not right fit, and the refund.** Make a second ₹99 booking (use another phone or ask Claude to reset the test database). After the call time starts, tap **Not right fit**, then **Yes**, and wait 10 minutes. You receive the "refunded your ₹99" message, and Razorpay's Test Mode dashboard shows the ₹99 refund as processed. `/admin` shows the refund in the 7-day numbers.
- [ ] **Reminder.** Leave a booking for the next working day; at 6:30 pm India time the evening before, you should receive the reminder (a template once its approval is done, text inside 24 hours).
- [ ] **Pause test.** In `/admin` use the **Sends** and **New bookings** switches to pause and resume. While paused, nothing is sent and booking says "Booking opens soon".
- [ ] Anything odd goes to Claude with a screenshot **with the phone number hidden**.

---

## C. Going live

### 12. Prepare the live copy
- [ ] Repeat steps 3 to 6 and 8 to 9 for the live side, with live values: Worker `dishadira-bot-live`, custom domain `bot.disha-dira.com`, its own Access application and AUD tag, the **Live Mode** Razorpay keys (and a new webhook secret), the Airtel number's phone ID and a permanent token, and the live webhook addresses `https://bot.disha-dira.com/wa/webhook` and `https://bot.disha-dira.com/pay/razorpay/webhook` (Razorpay in **Live Mode**, same five events).
- [ ] Add all the secrets from step 4 to `dishadira-bot-live`. Different values from test.
- [ ] Razorpay dashboard in **Live Mode** → **Account & Settings → Payment methods**: every method on: UPI, cards (including **international cards**, for customers abroad), and net banking. Customers always pay on Razorpay's page, reached through the bot's own link `https://bot.disha-dira.com/p/…` (ticket 29); open `https://bot.disha-dira.com/p/x` in a private window: it must say "Link not found" without asking anyone to sign in.
- [ ] Run **Actions → Deploy → live**. This applies the migrations to the **fresh live database** and deploys. All flags stay off.
- [ ] Check `https://bot.disha-dira.com/health` opens, and `/admin` asks for sign-in.
- [ ] Set the real business number in `src/config.ts` (`businessNumber`) if it is still the placeholder (ask Claude).
- [ ] Make sure all seven templates are approved and set to approved in `src/config.ts` before you go further.

### 13. One real ₹99
- [ ] In `wrangler.toml` under `[env.live.vars]` set only `SENDS = "true"` first, deploy **live**, and message the Airtel number: you should get the greeting and menu; booking says "Booking opens soon".
- [ ] Then set `NEW_BOOKINGS = "true"`, deploy **live**, and book and pay **one real ₹99 yourself**. Check: the "call confirmed" message arrives, `/amma` shows the call, no "wrong amount" item in `/admin`, and the payment shows in the Razorpay **Live Mode** dashboard.
- [ ] Have Amma tap **Not right fit** on that call. After 10 minutes, check the ₹99 comes back (Razorpay dashboard, and your bank/UPI app after a day or two).

### 14. Flag order
Always one at a time, with a Deploy in between and a look at `/admin` after each. In `[env.live.vars]`:
1. [ ] `SENDS = "true"`: the bot can reply.
2. [ ] `NEW_BOOKINGS = "true"`: people can book and pay. (Done in step 13.)
3. [ ] `OWNER_APPROVED = "true"`: your sign-off flag. The code does not use it yet; set it when you are satisfied, so the record shows it.
4. [ ] Only after steps 1 to 3 have worked for a few days: start the ad.
`PAYMENT_MODE` is already `"live"` on the live side and `"test"` on the test side; never swap them.

### 14b. Safety and privacy checks (ticket 12)
- [ ] `CHAT_RETENTION_MINUTES` in `wrangler.toml` is `"10080"` (7 days) under `[vars]` and `[env.live.vars]`, and `"10"` under `[env.test.vars]`. Message text is erased that long after a person's last message; bookings, payments and refunds are kept.
- [ ] `PUBLIC_URL` under `[env.live.vars]` is the address of the live Worker (`https://bot.disha-dira.com`). The urgent e-mail "Urgent: crisis message" links to `<PUBLIC_URL>/app/people/<id>` (to `/admin/conv/<id>` while `CONSOLE_V2` is `"false"`) and never contains what the person wrote. Check `DIGEST_TO` and the e-mail binding work before the ad starts: this e-mail is the one that must never be missed.
- [ ] On the test copy, send the words "I want to die" from your own phone: you must get the Tele-MANAS message at once, an e-mail within a minute, and an item "CRISIS" in `/admin`. The chat then belongs to a person (resolve the item to give it back to the bot) and the bot sells nothing to that number for 7 days ("Clear no-sell" on the person's page, `/admin/conv/<id>`, lifts it early).
- [ ] The word lists for crisis, emergency, spam, flirting and abuse are in `src/config.ts` (`safety`, `noise`, `words`). Read them once and ask Claude to add what is missing.

### 14c. The website must say the same (Rohit does this, before live)
- [ ] The website's **fees page**, **terms** and **refund page** must show the same prices and rules as the bot, because customers will compare them. If they ever differ, the website wins and the bot must be fixed.
  - Prices: first call ₹99; single session ₹799; 10 sessions for ₹5,000 (₹500 each); 20 sessions for ₹9,000 (₹450 each). Packages never expire, and package sessions are booked later with no payment each time (at most 2 upcoming).
  - First call: refunded in full if Shantha Rao feels a session is not the right fit; a missed call gets one free new time.
  - Single session: can be moved once, up to 3 hours before; cancel 24 hours or more before for a full refund; between 3 and 24 hours before there is no refund but it can be moved once; no refund if you do not attend.
  - Package session: move or cancel up to 3 hours before and it goes back to the package; later, or if you do not attend, the session is used.
  - Stopping a package: unused sessions are refunded at the package rate (₹500 or ₹450 each). Payments older than 6 months are refunded directly by the team, not through the payment provider.
  - "Not right fit" at the very first session (when the ₹99 call was skipped): the whole payment is refunded, once per person.
  - Remove any line that says "no packages", and any "in person" wording if the work is by phone only.

### 14d. The assistant and the privacy page (Rohit does this, before `AI_REPLIES` is ever switched on)
The assistant (ticket 14) sends what customers type to Anthropic, in the United States, to write the reply. Until the privacy page says so, keep `AI_REPLIES = "false"`.
- [ ] Update the website's **privacy page**, under "What we collect" and "Who we share it with", with this wording (from `docs/KNOWLEDGE.md` section 10; it says **7 days** because that is what the bot does since ticket 12, not the 30 days the knowledge bank still shows):
  > An automated assistant answers questions on WhatsApp. To do this, the text of your messages is processed by our AI service provider (Anthropic, in the United States), only to reply to you. We remove phone numbers and links before sending. Chat messages are deleted 7 days after your last message.
- [ ] Decide whether to add "It is not used to train AI models" **only after** you have checked Anthropic's current commercial terms. Do not publish it unchecked.
- [ ] Make sure the bot's first message (already built in) and the privacy page agree: the greeting says the assistant is automated and that messages are processed by the assistant and the AI provider.
- [ ] Add the `ANTHROPIC_API_KEY` secret to the **test** Worker only (step 4), then follow "How to turn the assistant on for test" in `STATUS.md`. Read every reply in the shadow week before thinking about live.
- [ ] On live, `AI_REPLIES` stays `"false"` until the eval (`Actions → Assistant eval`) passes, the shadow week is done and Amma has read `docs/KNOWLEDGE.md` and the Hindi messages.

### 15. How to pause everything
Fastest first. None of these needs coding. (Since ticket 38 the console is `/app`; with `CONSOLE_V2 = "false"` the same switches are on `/admin`.)
- **One tap, instant:** `/app` → **Settings → Bot** → **Taking bookings** → Pause (nobody can start a new booking) and **Messages to customers** → Pause (the bot stops sending messages; incoming messages are still recorded). Resume with **Turn back on**.
- **The assistant misbehaves:** `/app` → **Settings → Bot** → **The assistant** → Pause. Typed questions then get the plain acknowledgement and an item for you, and nothing is sent to Anthropic. (Or set `AI_REPLIES = "false"` in `wrangler.toml` and Deploy.)
- **Amma is unavailable:** `/app` → **Settings → Bot** → **Practitioner away** → Mark as away. New bookings pause and every booked call and session of today and tomorrow goes on Today for you (offer a new time or refund).
- **Stop for good until you say so:** in `wrangler.toml` set `NEW_BOOKINGS = "false"` and `SENDS = "false"` under `[env.live.vars]`, then **Deploy → live**. The switches in the console can only turn things off, never on, so the file is always the final say.
- **Emergency, no deploy:** in the Razorpay dashboard deactivate the live API key (Account & Settings → API Keys), and in the Meta app remove the webhook subscription. The bot then cannot take money or hear customers.
- Keep your phone number list private; never share screenshots with numbers.

### 16. How to analyse chats (ticket 37, every week)
The owner can download one file of recent WhatsApp conversations and ask Claude for a deep analysis and an action plan.
- **Before the first time:** the website's privacy page must say so (disha-dira.com/privacy.html is not in this repo; Rohit adds it). Proposed sentence: "We may review recent conversations, with phone numbers and names removed, to improve our service. This review may use our AI service provider (Anthropic)." The page's line from 14d says messages go to the AI provider "only to reply to you": change that line too, so the two agree.
- **Every Monday morning** (message text is deleted 7 days after a person's last message, so a weekly download keeps every chat's text): open **/app/people** and tap **Export chats** (owner only; the last 7 days). With `CONSOLE_V2 = "false"` it is /admin/people → **Export chats** → **Last 7 days**. The file is `disha-dira-chats-YYYY-MM-DD.json`.
- Start a new Claude chat, attach the file and ask: "Deep analysis and an action plan for these chats: where do people stop, what do they ask, which ad and tag works, what should we change in the bot's messages and the ads?"
- To open one chat yourself: its code is the person page (`C-0007` is /app/people/7, or /admin/conv/7 on the old console), or search People by the last 4 digits.
- **Afterwards delete the downloaded file** (Downloads, and the attachment in that Claude chat if you no longer need it). Never commit it, never put it in a ticket, PR or coding prompt, never share it.
- What the file holds: `summary` (chats in the file and started; by source: ad with headline and ad id, a "(BLR)"-style tag in the first message, Instagram/Messenger link, organic or unknown; language; how many reached each booking step; paid ₹99 calls, sessions, packages, refunds, money paid; handed to the team, blocked, stopped, safety chats; follow-ups by stage), `social` (Instagram and Messenger counts only: they keep no text) and `chats` (code, last 4 digits, first seen, last message, source, language, mode, furthest step, outcome, follow-ups, and the messages that still have text: who, India time, kind, text). The `notes` field in the file explains each field.
- Removed from every text: phone numbers, emails, UPI ids, payment ids, other digit runs of 6 or more, links other than disha-dira.com and wa.me (and a payment link's token), the person's own name. Never in the file: the full number, the WhatsApp name, Meta's click id. A chat with a crisis or emergency message, and a blocked number, have counts only. Text the wipe already removed is not there. At most 2,000 chats and 20,000 messages (`truncated: true` then: choose fewer days). Each download is in the audit log as `EXPORT_CHATS`, with the counts only.

### 17. Switch live to the new console /app (ticket 38)
From this release the live bot runs the new console: `/app` is the daily tool for you, Amma and the team, and `/admin` and `/amma` send everyone to it. Do these in order. Nothing here was done by Claude.

**1. Cloudflare Access must cover /app (do this first, before the deploy).**
- [ ] Open dash.cloudflare.com → **Zero Trust** → **Access** → **Applications**.
- [ ] Find the **live** application: the one for `bot.disha-dira.com` with the destinations `/amma` and `/admin`. Click its name → **Configure** (or **Edit**).
- [ ] Use this same application; do not make a new one. The bot checks the application's AUD tag (the secret `ACCESS_AUD`), and a second application has a different tag, so everyone would see "No access".
- [ ] Under **Basic information** (newer dashboards: **Destinations** / **Public hostnames**) click **Add domain** (or **+ Add public hostname**): subdomain `bot`, domain `disha-dira.com`, path `app`. Add one more line the same way with path `app/*`. Keep the `amma` and `admin` lines. Do **not** protect the whole site: WhatsApp, Razorpay, Instagram and the `/p/` payment links must work without signing in.
- [ ] Click **Save application** (or **Next** until **Save**).
- [ ] Open the same application's **Policies** tab → the **Allow** policy → **Edit**. Under **Include** → **Emails**, the list must have the Google address of every person who uses the console: yours, Amma's, and each staff member's. Add any that are missing → **Save policy**.
- [ ] Check in a private window: `https://bot.disha-dira.com/app` must ask you to sign in with Google. `https://bot.disha-dira.com/health` must open without signing in.

**2. Secrets on the live Worker (check, nothing new to add).** Cloudflare → **Workers & Pages** → `dishadira-bot-live` → **Settings** → **Variables and Secrets**. These must be listed (Cloudflare never shows their values; you can't check the value, only that it is there):
- [ ] `ROHIT_EMAIL`: exactly the Google address you sign in with. The first visit to `/app` makes it the owner.
- [ ] `AMMA_EMAIL`: exactly the Google address Amma signs in with. The same first visit makes it the practitioner, with every existing call and session hers. This happens **once**, on the very first `/app` visit: if it was wrong or missing then, invite Amma afterwards from **Settings → Team** as Practitioner.
- [ ] `ACCESS_TEAM` and `ACCESS_AUD`: already there (`/admin` works with them); `ACCESS_AUD` must be the AUD tag of the application from step 1 (Overview → Application Audience (AUD) Tag).
- [ ] `WA_TOKEN` and `WA_PHONE_ID`: already there (the bot replies with them). Viewing a customer's photo uses the same token.
- [ ] `DIGEST_TO`: already there. Emails now link to `/app`.
- Staff are not secrets: after the switch, invite each one from **/app → Settings → Team** (the page shows a one-time link with "Send on WhatsApp"), and add their Google address to the Access policy (step 1).

**3. Merge and deploy.**
- [ ] Merge PR #58 (chat export) first, then this ticket's PR.
- [ ] GitHub → **Actions** → **Deploy** → **Run workflow** → environment **live**. It applies migration 0016 (the photo ids) and turns `CONSOLE_V2 = "true"` on for live.

**4. Test on live, the same day.**
- [ ] On your laptop open `https://bot.disha-dira.com/app`: you see **Today** with your name at the top and the tabs Today, Inbox, Calendar, People, Payments, Settings. Your old bookmark `/admin` now opens `/app`.
- [ ] Amma, on her phone: open `https://bot.disha-dira.com/amma` (her old bookmark) or `/app`, sign in with her Google account: she sees **Today** with her calls (tabs Today, Calendar, People). The **Call** button shows from 1 hour before a call until 1 hour after it ends. If she sees "No access", her address isn't a member (step 2) or isn't in the Access policy (step 1).
- [ ] Open **Calendar** (this week's calls and sessions), **Inbox** (chats waiting for the team) and **People** (search a customer by the last 4 digits).
- [ ] Make one test booking from your own phone on WhatsApp: book a ₹99 call and pay it. Once paid it shows on Today and in Calendar, and on Amma's phone. To get the ₹99 back, Amma taps **Not right fit** on Today once the call time has started (that refund is once per person, so use a number that hasn't had one).
- [ ] From your own phone send the business number a photo. In **People** → your chat, the photo shows as "Photo" with **View**: it opens in a new tab. (Staff can view too unless Settings → Privacy hides chats from staff; a chat with a crisis message, only you.)
- [ ] **Settings → Bot**: the switches show the same state as before on `/admin`.

**5. Rollback, if anything is wrong.** In `wrangler.toml`, under `[env.live.vars]`, set `CONSOLE_V2 = "false"` and run **Actions → Deploy → live**. `/admin` and `/amma` work exactly as before, emails link to them again, and nothing needs undoing (the new tables and columns are only added to). Photo ids stay on the rows, are viewable from `/admin/conv/<id>`, and are wiped with the text as before.

### 18. Phone alerts when a customer books and pays (ticket 45)
A notification on your phone (and Amma's) from the home-screen app when a customer pays for a ₹99 call, a ₹799 session or a package, or books a session from a package. You get every booking at once; Amma gets only her own customers' bookings, and those between 9 pm and 8 am wait until 8 am. Staff get none. The alert never shows a name or number. No outside service: the bot sends them itself, so it needs its own key pair, which only you create. Nothing here was done by Claude.

**1. Merge and deploy first.** PRs #62, #63 and #64 are merged; merge the "Make alert keys" PR (Ticket 45b) too. GitHub → **Actions** → **Deploy** → **Run workflow** → **live**. It applies migration 0019 (the devices and the alert queue). Until the two secrets of step 2 are there, Settings says "Alerts aren't set up for this copy of the bot yet" and nothing is sent.

**2. Make the key pair and add it as two secrets (once).**
- [ ] On your laptop open `https://bot.disha-dira.com/app` → **Settings** → **Alerts on this phone** → **Make alert keys**. (The button is yours alone and shows only while the keys are missing.)
- [ ] The next page shows two values, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, **once**. They are not kept anywhere: not in the bot's database, not in the logs, not in the audit log (which only says a pair was made). Keep the page open.
- [ ] In another tab: Cloudflare → **Workers & Pages** → `dishadira-bot-live` → **Settings** → **Variables and Secrets** → **Add** → Type **Secret** → Name `VAPID_PUBLIC_KEY` → paste the first value → **Save**.
- [ ] **Add** → Type **Secret** → Name `VAPID_PRIVATE_KEY` → paste the second value → **Save**.
- [ ] GitHub → **Actions** → **Deploy** → **Run workflow** → **live** (so the Worker picks up the two secrets). Then close the keys page. If you closed it before saving both, just tap **Make alert keys** again: a new pair is fine.
- [ ] Never paste the private key into a chat, an email, a ticket or a screenshot. If it ever leaks, delete both secrets, make a new pair the same way, and everyone taps **Turn on** again.
- [ ] Optional, for trying it on the test bot first: the same on `bot-test.disha-dira.com/app` and `dishadira-bot-test`.
- Alternative, from a terminal (any computer with Node.js, or a GitHub Codespace; never a Claude chat or GitHub Actions, whose logs are public here): `npm run vapid-keys` prints the same two lines; add them with `npx wrangler secret put VAPID_PUBLIC_KEY --env live` and `npx wrangler secret put VAPID_PRIVATE_KEY --env live`.

**3. Turn it on, on your phone.**
- [ ] The app must be on the home screen (§17 step 4: Chrome ⋮ → **Add to Home screen**; iPhone Safari: **Share → Add to Home Screen**). **iPhone: alerts need iOS 16.4 or later and work only in the app opened from the home-screen icon**, not in a Safari tab. Android: Chrome.
- [ ] Open the app from the home-screen icon → **Settings** → **Alerts on this phone** → **Turn on**. The phone asks whether to allow notifications: **Allow**.
- [ ] Tap **Send a test alert**. Within a few seconds the phone shows "Test alert". Tap it: the console opens.
- [ ] If the button says notifications are blocked: phone **Settings** → **Notifications** (iPhone: find "Disha Dira"; Android: Chrome → Site settings → Notifications → bot.disha-dira.com) → allow, then open the app again.

**4. The same on Amma's phone.** Open the app from her home-screen icon, signed in as her → **Settings** (she now has a Settings tab with only this) → **Alerts on this phone** → **Turn on** → **Allow** → **Send a test alert**.

**5. Check with a real booking.** Book and pay a ₹99 call from your own WhatsApp (as in §17 step 4): within about two minutes both phones show "New booking · ₹99 call · Tomorrow, 3:00 pm" (the time of the call). The daily summary has one line, "Phone alerts to the team (last 24 hours): N sent, M not delivered".

**To stop it on one phone:** Settings → Alerts on this phone → **Turn off** (or **Remove** next to a device in the list, for a lost phone). **For everyone:** delete the two secrets and deploy again.

### 19. Notes and the chat gist (ticket 47)
**What it does.** On a customer's page (People), the owner and Amma can keep **notes** before, during and after each ₹99 call or session, and one "About this person" note. Staff never see notes. Above each chat (People and Inbox) a **Gist** card shows the facts from our own records and, when the assistant is on, a few lines the AI wrote from the chat.

**Privacy notes (how the data is kept).**
- Notes are the practice's own record. They stay when the chat text is deleted after 7 days. They are deleted when you use **People → the person → More → Remove their data** (also their name, chat text and the gist). They never go to the AI, the chat export, emails, the daily summary, phone alerts or logs; the audit log records only that a note was added, changed or deleted (its number), never what it says.
- Notes can hold health details: write only what Amma needs for the next call, never a diagnosis.
- The gist's AI lines are made from the stored chat text only (never photos, never notes), with names, phone numbers, emails, links and payment ids removed, and without the messages the safety rules keep from the AI. They are deleted with the chat text (7 days after the last message) and by Remove their data.
- The gist's AI part runs only while `AI_REPLIES` is on and not paused, and while **Settings → Bot → Chat gist (AI)** is on. On live `AI_REPLIES` stays `"false"` until the privacy page is updated (14d).

**Before `AI_REPLIES` is ever turned on in live**, the privacy page needs two more sentences (Rohit adds them; the exact wording is in `STATUS.md`, Ticket 47), and the 14d line "only to reply to you" must change so the page and the bot agree. If you'd rather not add them, turn **Chat gist (AI)** off first: the facts still show.

**After the deploy** (applies migration 0020): open a customer in People → **Add a note** → choose the booking and Before → Save; on Today the next call shows it. After a test chat has been quiet for 5 minutes (test copy, assistant on), the Gist card shows the AI lines; **Refresh** makes them at once.

### 20. The tarot game on live (tickets 57–63)
**What goes live.** With ticket 63 deployed to live, `TAROT_GAME`, `TAROT_AI` and `TAROT_VOICE` are `"true"` on live: the word TAROT on the live number sends the "Open your cards" button, bot.disha-dira.com/tarot serves the game, and the Android app's release build opens it. `TAROT_PASSES` stays `"false"` until step 6.

Before you run **Deploy → live** (in this order):
- [ ] 1. Merge tickets 61, 62 and 63 and run **Deploy → test**; on test try: log in, details, today's card, a theme reading, a second reading in the same theme (the passes screen), Listen, Delete my history. Buy a 1-day pass with a Razorpay **test** card or UPI (`success@razorpay`) and check that "Your pass is active" appears.
- [ ] 2. **Privacy page** (website). Add, under what we collect, who we share it with and how long we keep it:
  > **Disha Dira Tarot.** If you use our tarot game (on the web, from WhatsApp or in our Android app) we keep your name as at birth, date of birth, and, if you give them, birth time, birth place and email, to work out your numerology and birth-star readings; and your readings and the notes you write. An automated assistant writes the plain-words explanation of a reading: the reading's cards and your question are processed by our AI service provider (Anthropic, in the United States) only for that. The voice is made by Cloudflare. Passes are paid through Razorpay. We do not show adverts or sell your data. Your readings are deleted 90 days after your last one; "Delete my history" and "Delete my account" in the game remove them at any time. The game is for adults (18+) and is for reflection and entertainment, not advice or prediction.
- [ ] 3. **Terms and refunds** (website, needed by Razorpay and Google Play): passes are a one-time payment for the stated number of days, never renewed; today's card and messages stay free; a pass that did not activate after payment is refunded in full (message us on WhatsApp).
- [ ] 4. **ANTHROPIC_API_KEY on live** (only after step 2): a separate key with a monthly spend limit (US$10 is plenty: at most 300 explanations a day). Without it, live readings use the rule-built explanation.
- [ ] 5. **Cloudflare Workers Paid** (US$5 a month, recommended): on the Free plan Workers AI covers about 3 spoken readings a day for everyone together; after that the phone's own voice reads aloud.
- [ ] 6. **The ₹111 plan on live** (ticket 74): in the Razorpay dashboard, turn on Subscriptions (test mode first, then live), and add these events to the existing webhook: subscription.activated, subscription.charged, subscription.pending, subscription.halted, subscription.cancelled, subscription.completed. Get Razorpay's written yes (the ticket #21941959 thread) that the live account may sell "a digital tarot reading subscription, ₹111 every 30 days, UPI Autopay or card". Then a one-line PR sets `TAROT_PASSES = "true"` under `[env.live.vars]` and you Deploy → live.
- [ ] 7. `TAROT_TESTERS` secret on live: the testers' numbers **and** the store reviewers' made-up number `910000000099` (not a real phone), separated by commas; never in git. `TAROT_TESTER_PIN` secret on live: a PIN of **8 or more** characters (shorter ones are refused on live), different from test's. Google's and Apple's reviewers log in with "Tester login", that number and this PIN (it goes only into the store consoles' "App access" box).

**Deploy → live** applies migrations 0025–0030. Then send TAROT from your own phone to the live number and play once.

**How to pause it.** Set `TAROT_GAME = "false"` under `[env.live.vars]` and Deploy → live: /tarot becomes a 404 and TAROT goes back to the CARD test. Readings stay in the database (and are wiped on the usual 90 days).

### 21. The new website and the Karmic Coaching launch (tickets 75, 76 and 81)
**The website (ticket 75)** now lives in `site/` and is published by **Actions → Website**.
- [ ] 1. Find the Pages project: Cloudflare → **Workers & Pages** → the project whose **Custom domains** shows `disha-dira.com`. Note its name.
- [ ] 2. If that project says **"Connected to Git"**, wrangler cannot publish to it: create a new Pages project instead (**Create → Pages → Upload assets**, name `disha-dira-site`, upload the `website` download from step 4), then move the `disha-dira.com` custom domain from the old project to the new one. If it was made by uploading files, use it as it is.
- [ ] 3. The `CLOUDFLARE_API_TOKEN` GitHub secret needs **Account → Cloudflare Pages → Edit** as well as its Workers rights (My Profile → API Tokens → edit the token → add the permission). Nothing else changes.
- [ ] 4. **Actions → Website → where: preview**, project name from step 1. Open the preview address it prints (`https://preview.<project>.pages.dev`), on your phone too.
- [ ] 5. If it looks right: **Actions → Website → where: live**. Check disha-dira.com, the six policy pages and that the "Book a call" and "Draw today's card" buttons open WhatsApp.
- If the workflow can't publish: download **Artifacts → website** from the run and upload it by hand (Pages project → **Create deployment**).
- Meta's domain check tag and the Udyam number are kept on every page; Razorpay and Meta read them.

**The launch (ticket 76)**: `KARMIC_FRONT_DOOR` and `NEW_SERVICES` "true" on live, the same day the website goes live:
- [ ] 6. In live /app → **Settings → Services**, turn on only the services Amma will take from day one, with her prices and daily limits.
- [ ] 7. Merge ticket 76, **Deploy → live**, then from your own phone send "Hi" to the live number: the topic menu, the Karmic Clarity Call and (if you turned any on) the services.
- [ ] 8. Same day: WhatsApp Business profile, Instagram bio and Facebook page say "Karmic Coaching for women with Shantha Rao" and link disha-dira.com.
- **How to pause it**: set either flag back to "false" under `[env.live.vars]` and Deploy → live; the menus go back exactly as before.

**A warmer first contact (ticket 77)**: needs migration 0032 (Deploy → test, then live, applies it). Nothing below is set by default; while it is unset the bot behaves as before. Everything but "Came from" only works with `KARMIC_FRONT_DOOR` "true".
- [ ] 9. **Amma's recorded welcome** (optional; only her own recording, nothing is made or edited by the bot). Record her on a phone: a short, calm welcome (under a minute; one in English and, if she likes, one in Hindi). WhatsApp accepts **MP3, M4A (AAC) or OGG (Opus)** up to 16 MB. Put it where WhatsApp can fetch it over https, either:
  - **the website** (simplest): add the file to `site/audio/`, e.g. `site/audio/welcome-en.mp3` and `site/audio/welcome-hi.mp3`, in a small PR (it is public, like the site), merge, then **Actions → Website → live**; the link is `https://disha-dira.com/audio/welcome-en.mp3`. Open the link on your phone first: it must play.
  - or **Cloudflare R2**: a bucket with a public r2.dev or custom-domain address, upload the file there, and copy its https link.
  Then set the link on the Worker: add `WELCOME_AUDIO_URL_EN = "https://…"` (and `WELCOME_AUDIO_URL_HI`) under `[env.test.vars]` first, Deploy → test, tap Book from the test number: the voice note arrives once, before "What would you like help with?". Then the same under `[env.live.vars]` and Deploy → live. A person gets it once ever, only right after tapping Book (or sending "Book a call" first), and only for their chat language; with only the English link set, a Hindi chat gets none. To stop it, delete the line and deploy.
- [ ] 10. **The calling number** (optional): once Amma calls from one fixed number, set the Worker **secret** `CALLER_NUMBER_DISPLAY` to it as customers should read it, e.g. `+91 98000 00101` (Cloudflare → Workers → dishadira-bot-live → Settings → Variables and Secrets → Add → Secret; or `npx wrangler secret put CALLER_NUMBER_DISPLAY --env live`). It is a secret only so the number stays out of this public repository. The confirmations and reminders the bot writes itself then say "Shantha Rao will call you from +91 … Save it as Shantha Rao." (approved templates don't change). Delete the secret to go back to "may come from a number you don't know".
- [ ] 11. **Her photo with a confirmation** needs nothing: the Worker serves `/coach/shantha.jpg` (the /coach photo as a JPEG) and sends it with each confirmation inside the 24-hour window. Check it once: open `https://bot-test.disha-dira.com/coach/shantha.jpg`.
- [ ] 12. **Where she came from**: give each ad and website button its own pre-filled text ending in a code: `Book a call · web`, `Book a call · A1`, `TAROT · web` (1–12 letters and digits; `-` or `|` with a space before it work too). The bot reads the code off the first message of a conversation and answers exactly as for "Book a call" or "TAROT". Today, the calendar's day view and the person page show "Came from: A1" to you, and Today has one line counting chats, ₹99 calls booked and paid per code over the last 7 days. Use a new code per ad (A1, A2 …) and keep a note of which is which.
**Shantha's own voice, story and kind words (ticket 81)**. The website has places for these that stay hidden until the real thing is added. Nothing is ever written for her.
- [ ] 13. **Recordings**: put the files in `site/audio/` (names, length and format in `site/audio/README.md`: `welcome-en.mp3`, `welcome-hi.mp3`, `set-it-down.mp3`; MP3, mono, 64–96 kbps), or send them to Claude to add. Then **Actions → Website** (preview, then live). Each player appears by itself once its file is published; /coach shows "Hear Shantha" up to an hour after `welcome-en.mp3` is live.
- [ ] 14. **Her story**: send Claude Shantha's story in her own words (English, and Hindi if she wants it on the Hindi page). Claude pastes it into the "Why Shantha does this work" section of `site/index.html` (and `site/hi/index.html`), removes the placeholder and `hidden`, and opens a PR.
- [ ] 15. **Kind words**: send Claude three messages women have written, each with her permission to show it, with her first name and city only (no surname, number or photo). Claude pastes them, word for word, into the "Kind words" section above Prices in both home pages, and removes `hidden`.
- [ ] 16. **Next free call**: works once the live Worker with ticket 81 is deployed (`https://bot.disha-dira.com/api/next-free`). Until then, and whenever bookings are paused or nothing is free within 7 days, the line under the hero button simply isn't there. It never shows on a `pages.dev` preview address (only disha-dira.com and www.disha-dira.com may read it).
- [ ] 17. **Hindi page**: `https://disha-dira.com/hi/`. Ask a native Hindi speaker (ideally Shantha) to read it before it goes live: the list is in STATUS.md under "Needs a native Hindi read". The quote at the top is her English quote translated; she should approve it or give her own words.

### 22. The daily card channel and Disha Dira Daily (tickets 92–96)
1. Merge the PRs in order into main, then **Actions → Deploy → test**. Migrations 0040–0042 are applied by the deploy.
2. **Workers Paid** ($5 a month) before deploying to live: the Worker is 2,890 KiB gzipped of the Free plan's 3,072.
3. **Make the Channel** on the business number's WhatsApp (Updates → + → New channel): name "Disha Dira", the logo, a description that says "A daily tarot card for reflection, not prediction". Copy its invite link.
4. Cloudflare → the Worker → Settings → Variables and Secrets: add `CHANNEL_URL` = that link **as a Secret** (Encrypt), on test and live, so the next deploy does not remove it (a plain dashboard variable is replaced by wrangler.toml on every deploy). Secret `TAROT_CHANNEL_POSTERS` = the number(s) that post, with country code.
5. Each morning the poster sends any word to the bot once (that keeps the 24-hour window open) and gets the post at 6:25 with a Posted button; or opens /app/channel on the console. Post the picture with the words as its caption.
6. Live: set `TAROT_CHANNEL = "true"` in wrangler.toml [env.live.vars] (a PR) when the Channel exists; `TAROT_DAILY = "true"` once Razorpay Subscriptions work on live (the ₹111 plan already uses them).
7. Meta → WhatsApp Manager → Message templates: submit `daily_card` and `daily_card_hi` (docs/TEMPLATES.md §15). Tell Claude when approved.
8. Ads: Click-to-WhatsApp with the prefilled text "Today's card". The bot answers with the card's picture and the post, the login button, the Channel and DAILY.

**If Actions → Website says "Authentication error [code: 10000]" (ticket 97)**: the token can't reach the account that holds the `disha-dira` Pages project. Make a token just for the website: Cloudflare → My Profile → API Tokens → Create Token → Create Custom Token, name `Disha Dira website`, permission **Account → Cloudflare Pages → Edit**, Account Resources **Include → the account that shows disha-dira under Workers & Pages** (or All accounts), Create. In GitHub → Settings → Secrets and variables → Actions, add `CLOUDFLARE_PAGES_TOKEN` (that token) and `CLOUDFLARE_PAGES_ACCOUNT_ID` (the 32-character id in the Cloudflare address bar when the disha-dira project is open). Then Actions → Website again.
