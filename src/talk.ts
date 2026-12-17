// Ticket 108: "Just talk" (JUST_TALK "true"; Rohit, 17 Dec 2026: "The bot should only have a basic conversation and handover to Shantha, no
// pushing for booking. Shantha will decide if she wants to move forward. We will not encourage calling." and "remove all the other flows for
// now"). While it is on, the WhatsApp bot does three things only:
//  1. a short first message ("hi", "Book a call · web", a photo): one warm welcome that says it is an automated assistant and asks what she
//     would like to share with Shantha. No menu, no language buttons, no price, no call.
//  2. her next message (or a first message that already says something): "I've passed your message to Shantha" and the chat goes to HUMAN
//     mode, so the bot is quiet and Shantha replies from the console's Inbox. Shantha (and the owner) get a phone alert that names no one.
//  3. while Shantha has the chat, each new message alerts her again (one per chat every 10 minutes), and if she has not replied 18 hours after
//     the person's last message, one more alert says until when WhatsApp still lets her reply (the 24-hour window).
// What stays exactly as before: safety (crisis, emergency), opt-out, the noise rules (abuse, sexual messages, spam: src/noise.ts), the tarot
// game's own words (TAROT, a TAROT code, Today's card), anything for someone with a booking or payment open (their reminders' buttons, a
// step they are in), and the team's tools in the console (a session link they send by hand, book for them). The chat never goes back to the
// bot by itself (src/watch.ts), and the automatic follow-ups that ask people to book are off (src/followup.ts, src/social.ts).
// The words are fixed here, in English and Hindi (Hindi speaks as "we", docs/KNOWLEDGE.md §1); nothing is written by the assistant.
import type { Env } from "./env";
import { config } from "./config";
import { isAckWord, isBookingWord, isMenuWord, plainWord } from "./gate";
import { requestHuman } from "./handoff";
import { normalize, hasPhrase } from "./safety";
import { sendMessage, type SendResult } from "./send";
import { iso } from "./slots";
import { queueTalkAlert } from "./alerts";

export const justTalkOn = (env: Pick<Env, "JUST_TALK">) => env.JUST_TALK === "true";

type Lang = "en" | "hi";
export const TALK_WORDS = {
  en: {
    welcome:
      "Namaste 🙏 Thank you for writing to Disha Dira.\n\nThis is Shantha Rao's automated assistant. Shantha reads every message herself.\n\nWhat would you like to share with her? Write as much or as little as you like.",
    passed: "Thank you for sharing this. I've passed your message to Shantha, and she will reply to you here herself. She replies Monday to Saturday.",
    firstPassed:
      "Namaste 🙏 Thank you for writing to Disha Dira. This is Shantha Rao's automated assistant.\n\nI've passed your message to Shantha, and she will reply to you here herself. She replies Monday to Saturday.",
    again: "Thank you for writing again. I've passed your message to Shantha, and she will reply to you here herself.",
  },
  hi: {
    welcome:
      "नमस्ते 🙏 दिशा दिरा को लिखने के लिए धन्यवाद।\n\nयह शांता राव जी का ऑटोमैटिक असिस्टेंट है। शांता जी हर संदेश ख़ुद पढ़ती हैं।\n\nआप उनसे क्या कहना चाहेंगे? जितना चाहें, उतना लिखिए।",
    passed: "अपनी बात बताने के लिए धन्यवाद। हमने आपका संदेश शांता जी तक पहुँचा दिया है, और वे ख़ुद यहीं आपको जवाब देंगी। वे सोमवार से शनिवार जवाब देती हैं।",
    firstPassed:
      "नमस्ते 🙏 दिशा दिरा को लिखने के लिए धन्यवाद। यह शांता राव जी का ऑटोमैटिक असिस्टेंट है।\n\nहमने आपका संदेश शांता जी तक पहुँचा दिया है, और वे ख़ुद यहीं आपको जवाब देंगी। वे सोमवार से शनिवार जवाब देती हैं।",
    again: "फिर से लिखने के लिए धन्यवाद। हमने आपका संदेश शांता जी तक पहुँचा दिया है, और वे ख़ुद यहीं आपको जवाब देंगी।",
  },
} as const satisfies Record<Lang, Record<string, string>>;

// A short message that doesn't yet say anything: no text (a photo, a voice note, a tap), a greeting or menu word, "ok", "Book a call",
// or three words at most ("Hi Shantha ji"). It gets the welcome question; anything longer is passed to Shantha straight away.
export function saysNothingYet(text: string | null): boolean {
  if (text === null) return true;
  const t = text.trim();
  if (plainWord(t) === "" || isMenuWord(t) || isAckWord(t) || isBookingWord(t)) return true;
  return normalize(t).split(" ").filter(Boolean).length <= config.talk.shortWords;
}

// Hindi when she writes in Devanagari or Roman Hindi, or came from the Hindi website; otherwise the conversation's language.
export function talkLang(locale: string | null, text: string | null, source: string | null): Lang {
  if (text && (/[ऀ-ॿ]/.test(text) || hasPhrase(text, config.social.hinglish))) return "hi";
  if (source === "webhi") return "hi";
  return locale === "hi" ? "hi" : "en";
}

export type TalkConv = { id: number; mode: string; locale: string; greeted_at: string | null };

const wentOut = (r: SendResult) => r === "SENT" || r === "UNKNOWN";

// One incoming message, in BOT mode (or a HUMAN chat, see below). `msgId`: Meta's id of the message, for the reply's dedupe key.
export async function talk(env: Env, conv: TalkConv, msgId: string, text: string | null, nowMs = Date.now()): Promise<void> {
  const db = env.DB;
  if (conv.mode === "HUMAN") return stillWithShantha(env, conv.id, nowMs);
  const src = await db.prepare("SELECT source FROM conversations WHERE id = ?1").bind(conv.id).first<{ source: string | null }>().catch(() => null);
  const lang = talkLang(conv.locale, text, src?.source ?? null);
  // A first contact who writes in Hindi gets the console and every later message in Hindi too.
  if (lang === "hi" && conv.locale !== "hi" && !conv.greeted_at) await db.prepare("UPDATE conversations SET locale = 'hi' WHERE id = ?1").bind(conv.id).run();
  const w = TALK_WORDS[lang];
  const welcomed = await db
    .prepare("SELECT created_at AS at FROM messages WHERE conversation_id = ?1 AND direction = 'OUT' AND dedupe_key = ?2 AND status NOT IN ('SKIPPED', 'FAILED')")
    .bind(conv.id, `talk-welcome:${conv.id}`)
    .first<{ at: string }>();

  if (!welcomed && saysNothingYet(text)) {
    const r = await sendMessage(env, conv.id, { type: "text", text: w.welcome }, `talk-welcome:${conv.id}`);
    if (wentOut(r)) await db.prepare("UPDATE conversations SET greeted_at = COALESCE(greeted_at, ?2) WHERE id = ?1").bind(conv.id, iso(nowMs)).run();
    return;
  }
  // Something to pass on (or "ok" after the welcome, which needs nothing).
  if (welcomed && text !== null && isAckWord(text)) return;
  await requestHuman(env, conv.id, nowMs, "talk");
  const h = await db.prepare("SELECT mode, human_since AS since FROM conversations WHERE id = ?1").bind(conv.id).first<{ mode: string; since: string | null }>();
  if (h?.mode !== "HUMAN") return; // blocked meanwhile, or the team took it: nothing more to say
  // Two messages handled at once agree on the key, so only one "passed" goes. A welcome long ago (a person back after a while): "again".
  const fresh = !welcomed || nowMs - Date.parse(welcomed.at) < config.talk.welcomeFreshHours * 3_600_000;
  const words = !welcomed ? w.firstPassed : fresh ? w.passed : w.again;
  const r = await sendMessage(env, conv.id, { type: "text", text: words }, `talk-passed:${conv.id}:${h.since}`);
  if (wentOut(r)) {
    // That message is the acknowledgement: the usual "Got it, this is with our team" is not sent on top of it (src/whatsapp.ts HUMAN_WAIT).
    await db.prepare("UPDATE conversations SET greeted_at = COALESCE(greeted_at, ?2), last_ack_at = ?2 WHERE id = ?1").bind(conv.id, iso(nowMs)).run();
  }
  await queueTalkAlert(env, conv.id, nowMs);
}

// A message while Shantha has the chat: nothing is sent to the person; Shantha's phone is told (at most once per chat every 10 minutes).
export async function stillWithShantha(env: Env, convId: number, nowMs = Date.now()): Promise<void> {
  await queueTalkAlert(env, convId, nowMs);
}

// The 2-minute cron: a chat Shantha has, whose person wrote config.talk.remindAfterHours ago and has had no reply from the team since, gets
// one more alert, while WhatsApp still lets her reply (the 24-hour window). One per message she is waiting on.
export async function talkReminders(env: Env, nowMs = Date.now()): Promise<number> {
  if (!justTalkOn(env)) return 0;
  const { results } = await env.DB
    .prepare(
      `SELECT c.id, c.last_user_at AS lastUserAt FROM conversations c
       WHERE c.mode = 'HUMAN' AND c.last_user_at IS NOT NULL AND c.last_user_at <= ?1 AND c.last_user_at > ?2
         AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.direction = 'OUT' AND m.created_at >= c.last_user_at
                           AND (m.dedupe_key LIKE 'admin-reply:%' OR m.dedupe_key LIKE 'app-reply:%') AND m.status NOT IN ('SKIPPED', 'FAILED'))
       LIMIT 50`,
    )
    .bind(iso(nowMs - config.talk.remindAfterHours * 3_600_000), iso(nowMs - config.windowHours * 3_600_000))
    .all<{ id: number; lastUserAt: string }>();
  let n = 0;
  for (const r of results) n += await queueTalkAlert(env, r.id, nowMs, r.lastUserAt);
  return n;
}
