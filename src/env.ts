import type { D1Database } from "@cloudflare/workers-types";

// Names only. Values are set by Rohit in Cloudflare, never in git.
export const SECRET_NAMES = [
  "WA_TOKEN",
  "WA_APP_SECRET",
  "WA_VERIFY_TOKEN",
  "WA_PHONE_ID",
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "ACCESS_AUD",
  "ACCESS_TEAM",
  "DIGEST_TO",
  "AMMA_EMAIL",
  "ROHIT_EMAIL",
  "ANTHROPIC_API_KEY",
  // Instagram DMs and Messenger (ticket 32, docs/SOCIAL.md). With the same Meta app as WhatsApp the signature uses WA_APP_SECRET.
  "META_VERIFY_TOKEN", // the verify token typed into the app's Messenger / Instagram webhook settings (not the WhatsApp one)
  "META_PAGE_TOKEN", // the long-lived Page access token of the Page "Disha Dira Pranic Healing"
  "META_PAGE_ID", // that Page's id (not secret, but kept with the token so a deploy never wipes it)
  "META_IG_ID", // the id of the Instagram professional account linked to the Page
  "META_APP_SECRET", // only if Instagram / Messenger use a different Meta app from WhatsApp: that app's secret (unset: WA_APP_SECRET)
  // The team's phone alerts (ticket 45, src/push.ts): a VAPID key pair, base64url, made with `npm run vapid-keys`. Unset: alerts are off.
  "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  // Ticket 58: the tarot game's testers, who may draw as often as they like each day: phone numbers with country code, comma-separated.
  // Unset: no one. Never in git (the repo is public).
  "TAROT_TESTERS",
  // Ticket 61: a short PIN those testers may log in with (number + PIN) on the test Worker, instead of the WhatsApp link. Unset (live): no PIN
  // login at all. Never in git.
  "TAROT_TESTER_PIN",
  // Ticket 95: who posts to the WhatsApp Channel: numbers with country code, comma-separated. At 6:25 am IST each of them whose 24-hour window
  // is open gets the day's post from the bot, with a "Posted" button. Unset: no one. Never in git.
  "TAROT_CHANNEL_POSTERS",
] as const;

export type SecretName = (typeof SECRET_NAMES)[number];

export type Env = {
  DB: D1Database;
  OWNER_APPROVED: string;
  NEW_BOOKINGS: string;
  SENDS: string;
  // "true" lets the assistant (src/ai.ts) answer typed questions; "false" everywhere until Rohit switches it on. /admin can pause it, never enable it.
  AI_REPLIES: string;
  PAYMENT_MODE: string;
  // "true" opens the role-based console under /app (src/console.ts); "false" at the top level and in live: /app is then a plain 404.
  CONSOLE_V2?: string;
  // "true" lets the bot answer Instagram DMs and Messenger (src/social.ts); anything else: /meta/webhook checks and answers 200, and sends nothing.
  SOCIAL_REPLIES?: string;
  // Ticket 49 (CONTRACT v19): "true" lets the bot offer catalogue services other than the ₹99 call and the ₹799 session (src/offer.ts), and
  // Settings → Services offer them; anything else: the bot's menus and replies are exactly as before. Top level and live "false", test "true".
  NEW_SERVICES?: string;
  // Ticket 52 (CONTRACT v20): "true" opens the Karmic Coaching front door (src/frontdoor.ts): Book asks what the person would like help with and
  // recommends the ₹99 Karmic Clarity Call, which the bot's own words then name so; anything else: every message exactly as before.
  // Top level and live "false", test "true".
  KARMIC_FRONT_DOOR?: string;
  // Ticket 103: "true": the Karmic Clarity Call is booked at once and paid after the call (src/payafter.ts). Off unless set.
  PAY_AFTER?: string;
  JUST_TALK?: string; // ticket 108: the WhatsApp bot only welcomes and passes chats to Shantha (src/talk.ts)
  // Ticket 57 (CONTRACT v25): "true" opens the tarot game at /tarot and lets the word TAROT in the chat send the "Open your cards" login
  // button; anything else: /tarot is a 404 and TAROT goes to the CARD test as before. Top level and live "false", test "true".
  TAROT_GAME?: string;
  // Ticket 59 (CONTRACT v27): "true" lets the assistant write each tarot reading's plain-words explanation (src/tarot/story.ts); anything else:
  // the rule-built explanation. Top level and live "false", test "true".
  TAROT_AI?: string;
  // Ticket 59: "true" reads that explanation aloud with Workers AI (Deepgram Aura 2) through the AI binding; anything else: the page uses the
  // phone's own voice. Top level and live "false", test "true".
  TAROT_VOICE?: string;
  // Ticket 93 (CONTRACT v61): "true" writes the daily card channel's posts at 5 am IST, today and 6 days ahead (src/tarot/channelpost.ts);
  // anything else: no posts are written. Top level and live "false", test "true".
  TAROT_CHANNEL?: string;
  // Ticket 94: the Disha Dira WhatsApp Channel's invite link (https://whatsapp.com/channel/…), set by Rohit once the Channel exists; unset:
  // no "Open the Channel" or "Follow the channel" buttons.
  CHANNEL_URL?: string;
  // Ticket 96 (CONTRACT v64): "true" (with TAROT_CHANNEL) offers Disha Dira Daily (DAILY in the chat: ₹49 every 30 days by autopay, or free
  // with the ₹111 plan) and sends each subscriber their own card at 6:30 am IST inside the 24-hour window. Top level and live "false", test "true".
  TAROT_DAILY?: string;
  // Ticket 62 (CONTRACT v30): "true" sells tarot passes on the website through Razorpay payment links (never inside the Android or iOS
  // app); anything else: the passes screen says "Passes open soon". Top level and live "false", test "true".
  TAROT_PASSES?: string;
  // Ticket 77 (CONTRACT v45), used only while KARMIC_FRONT_DOOR is "true" (src/warm.ts); unset by default, and then nothing changes.
  // Amma's own recorded welcome, an https link to an audio file WhatsApp accepts (MP3, M4A/AAC, OGG Opus), per language (docs/GO-LIVE.md §21).
  WELCOME_AUDIO_URL_EN?: string;
  WELCOME_AUDIO_URL_HI?: string;
  // The number Shantha Rao calls from, as customers should read it ("+91 98000 00101"). Set as a Worker secret, never in git (the repo is public).
  CALLER_NUMBER_DISPLAY?: string;
  // Ticket 59: the Workers AI binding ([ai] in wrangler.toml), used only for the tarot voice.
  AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  // Minutes after a person's last message that their chat text is wiped: live "10080" (7 days), test "10".
  CHAT_RETENTION_MINUTES: string;
  // The Worker's public address, for links in emails to Rohit (https://bot.disha-dira.com); unset: a relative /admin link.
  PUBLIC_URL?: string;
  // Ticket 81: the website's address (https://disha-dira.com). /coach shows "Hear Shantha" once site/audio/welcome-en.mp3 is published
  // there (src/coach.ts asks at most once an hour); unset: /coach never asks.
  SITE_URL?: string;
  // Cloudflare send_email binding (optional: without it, emails are logged and skipped).
  EMAIL?: { send(message: { to: string; from: string; subject: string; text: string }): Promise<unknown> };
} & Record<SecretName, string>;
