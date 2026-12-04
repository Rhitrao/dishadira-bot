// Ticket 77 (CONTRACT v45): a warmer first contact, and knowing where each woman came from.
//  - Where she came from (not behind a flag): the website and the ads pre-fill a first message such as "Book a call · web", "Book a call · A1"
//    or "TAROT · web". A trailing "· <code>" (the middle dot only our links write) is taken off ANY message (ticket 98: a woman who
//    already chatted that day tapped "TAROT · web" and got "can't answer typed questions"); " - <code>" or " | <code>" only on the first
//    message of a conversation (nothing from her in the last 24 hours). A code is 1 to 12 letters and digits, at least one letter; the rest of the message is handled exactly as before, and the
//    code is kept on the conversation (conversations.source) and copied onto the call or session she then starts (intros.source,
//    sessions.source). The owner sees "Came from: web" and a count by code (src/today.ts).
//  - Behind KARMIC_FRONT_DOOR "true" (the rest; with it off nothing here sends or changes a word):
//    * Amma's recorded welcome (WELCOME_AUDIO_URL_EN / _HI, unset by default): once per person, before "What would you like help with?" on Book,
//      as a WhatsApp audio message by link, inside the 24-hour window only. Nothing is recorded or made here: Rohit uploads her own recording.
//    * Her photo (/coach/shantha.jpg) right before a call's or session's confirmation inside the 24-hour window, and "How to prepare: …" under
//      the confirmation text. Outside the window the approved templates go exactly as before.
//    * CALLER_NUMBER_DISPLAY (unset by default): the confirmations and reminders the bot writes itself say "Shantha Rao will call you from
//      <number>. Save it as Shantha Rao." instead of "may come from a number you don't know".
import type { D1Database } from "@cloudflare/workers-types";
import { config } from "./config";
import { BRAND_LINE, copyFor, type Lang } from "./copy";
import type { Env } from "./env";
import { frontDoorOn } from "./frontdoor";
import { sendMessage } from "./send";
import { iso } from "./slots";

type WarmEnv = Pick<Env, "KARMIC_FRONT_DOOR" | "PUBLIC_URL" | "WELCOME_AUDIO_URL_EN" | "WELCOME_AUDIO_URL_HI" | "CALLER_NUMBER_DISPLAY">;

// ---- where she came from ----
// "Book a call · web", "TAROT·A3", "Book a call - A1", "Book a call | web". A "-" or "|" needs a space before it, so "self-care" is not a code.
const SOURCE_TAIL = /^(.*?\S)(?:\s*(·)|\s+[-–—|])\s*([A-Za-z0-9]{1,12})\s*$/su;
export function splitSource(text: string): { text: string; source: string | null; dot: boolean } {
  const m = SOURCE_TAIL.exec(text);
  if (!m || !/[A-Za-z]/.test(m[3])) return { text, source: null, dot: false };
  return { text: m[1], source: m[3], dot: m[2] === "·" };
}

// The first message of a conversation: nothing else from this person in the 24 hours before it (WhatsApp's own idea of a conversation).
export async function firstOfConversation(db: D1Database, convId: number, waMessageId: string, atIso: string): Promise<boolean> {
  const earlier = await db
    .prepare("SELECT 1 FROM messages WHERE conversation_id = ?1 AND direction = 'IN' AND wa_message_id != ?2 AND created_at > ?3 LIMIT 1")
    .bind(convId, waMessageId, iso(Date.parse(atIso) - config.windowHours * 3_600_000))
    .first();
  return earlier === null;
}

// The code is kept on the conversation; a later conversation that carries one replaces it (the code nearest a booking counts).
export const keepSource = (db: D1Database, convId: number, source: string, atIso: string) =>
  db.prepare("UPDATE conversations SET source = ?2, source_at = ?3 WHERE id = ?1").bind(convId, source, atIso).run();

// What a call or session started now copies (like the topic, src/frontdoor.ts pickedTopic). null before migration 0032.
export async function currentSource(db: D1Database, convId: number): Promise<string | null> {
  const row = await db.prepare("SELECT source FROM conversations WHERE id = ?1").bind(convId).first<{ source: string | null }>().catch(() => null);
  return row?.source ?? null;
}

// What the owner sees next to "Came for" (Today, the calendar's day view, the person page).
export const cameFrom = (source: string | null | undefined, lang: Lang): string | null =>
  source ? (lang === "hi" ? `कहाँ से आए: ${source}` : `Came from: ${source}`) : null;

// ---- inside the 24-hour window ----
async function inWindow(db: D1Database, convId: number, nowMs = Date.now()): Promise<boolean> {
  const c = await db.prepare("SELECT last_user_at AS at FROM conversations WHERE id = ?1").bind(convId).first<{ at: string | null }>();
  return !!c?.at && nowMs - Date.parse(c.at) < config.windowHours * 3_600_000;
}

// ---- Amma's recorded welcome ----
export function welcomeAudioUrl(env: WarmEnv, lang: Lang): string | null {
  const url = (lang === "hi" ? env.WELCOME_AUDIO_URL_HI : env.WELCOME_AUDIO_URL_EN)?.trim();
  return url && /^https:\/\/\S+$/.test(url) ? url : null;
}

// Before the topic list on Book: once per person ever (the dedupe key), only with the front door on, a link set for their language, and
// inside the window (so it never raises an "outside the window" item).
export async function sendWelcomeAudio(env: Env, convId: number, lang: Lang): Promise<void> {
  const url = frontDoorOn(env) ? welcomeAudioUrl(env, lang) : null;
  if (!url || !(await inWindow(env.DB, convId))) return;
  await sendMessage(env, convId, { type: "audio", url }, `welcome-audio:${convId}`);
}

// ---- her photo and the small ritual with a confirmation ----
export const coachPhotoUrl = (env: WarmEnv): string | null => (env.PUBLIC_URL?.startsWith("https://") ? `${env.PUBLIC_URL.replace(/\/+$/, "")}/coach/shantha.jpg` : null);

// Right before the confirmation `key` (its own key, so a replay sends neither twice). Inside the window only; nothing with the flag off.
export async function sendCoachPhoto(env: Env, convId: number, key: string): Promise<void> {
  const url = frontDoorOn(env) ? coachPhotoUrl(env) : null;
  if (!url || !(await inWindow(env.DB, convId))) return;
  await sendMessage(env, convId, { type: "image", url, caption: BRAND_LINE }, `${key}:photo`);
}

// ---- the calling number ----
export function callerNumber(env: WarmEnv): string | null {
  const n = env.CALLER_NUMBER_DISPLAY?.trim();
  return n && /^\+?\d[\d -]{5,18}\d$/.test(n) ? n : null;
}

// The sentence the bot's own confirmations use today; with a calling number set, it is replaced by the number (or the number is added).
export const UNKNOWN_NUMBER: Record<Lang, string> = {
  en: "The call may come from a number you don't know, so please keep your phone nearby.",
  hi: "कॉल किसी अनजान नंबर से आ सकती है, इसलिए कृपया फ़ोन पास रखें।",
};
export function withCaller(env: WarmEnv, lang: Lang, text: string): string {
  const n = frontDoorOn(env) ? callerNumber(env) : null;
  if (!n) return text;
  const line = copyFor(lang).callerLine(n);
  return text.includes(UNKNOWN_NUMBER[lang]) ? text.replace(UNKNOWN_NUMBER[lang], line) : `${text} ${line}`;
}

// A confirmation's text with the front door on: the calling number, then "How to prepare: …". Unchanged with the flag off.
export const warmConfirmation = (env: WarmEnv, lang: Lang, text: string): string =>
  frontDoorOn(env) ? `${withCaller(env, lang, text)}\n\n${copyFor(lang).prepLine}` : text;

// ---- the owner's count by code (Today) ----
// The last 7 days, per code: new conversations that carried it (chats), ₹99 calls started from it (a time held), and of those, paid.
// Counts only, no names. null while no code has been seen in those days (or before migration 0032).
export const SOURCE_DAYS = 7;
const PAID_STATES = "('PAID','REFUND_PENDING','REFUNDED','REFUND_FAILED')";
export type SourceCount = { source: string; chats: number; calls: number; paid: number };
export async function sourceCounts(db: D1Database, nowMs = Date.now()): Promise<SourceCount[]> {
  const since = iso(nowMs - SOURCE_DAYS * 86_400_000);
  const { results } = await db
    .prepare(
      `SELECT source, SUM(chats) AS chats, SUM(calls) AS calls, SUM(paid) AS paid FROM (
         SELECT source, 1 AS chats, 0 AS calls, 0 AS paid FROM conversations WHERE source IS NOT NULL AND source_at >= ?1
         UNION ALL
         SELECT i.source, 0, 1, EXISTS (SELECT 1 FROM payments p WHERE p.purpose = 'INTRO' AND p.target_id = i.id AND p.state IN ${PAID_STATES})
           FROM intros i WHERE i.source IS NOT NULL AND i.created_at >= ?1)
       GROUP BY source ORDER BY paid DESC, calls DESC, chats DESC, source LIMIT 8`,
    )
    .bind(since)
    .all<SourceCount>();
  return results;
}
export async function sourceLine(db: D1Database, lang: Lang, nowMs = Date.now()): Promise<string | null> {
  const rows = await sourceCounts(db, nowMs).catch(() => []);
  if (!rows.length) return null;
  const one = (r: SourceCount) =>
    lang === "hi" ? `${r.source}: ${r.chats} चैट, ${r.calls} कॉल बुक, ${r.paid} पेड` : `${r.source}: ${r.chats} ${r.chats === 1 ? "chat" : "chats"}, ${r.calls} ${r.calls === 1 ? "call" : "calls"} booked, ${r.paid} paid`;
  return (lang === "hi" ? `कहाँ से आए (पिछले ${SOURCE_DAYS} दिन): ` : `Came from (last ${SOURCE_DAYS} days): `) + rows.map(one).join(" · ");
}
