// Ticket 95: the channel in the chat. With TAROT_CHANNEL "true":
// - "Today's card" (the ads' prefilled text; also "daily card", "card of the day", "आज का कार्ड") gets today's channel post as the card's
//   picture with the words as its caption, then "Open your cards" for their own reading and, when CHANNEL_URL is set, the Channel's link.
//   A reply to their own message, so free inside the 24-hour window.
// - At 6:25 am IST each poster (the TAROT_CHANNEL_POSTERS secret, numbers with country code) whose 24-hour window is open gets the post,
//   ready to forward or copy into the Channel, with a "Posted" button that marks it posted (and, being a reply, keeps their window open).
// - channel_events counts where people came from, with no one's number: "today" (asked in the chat), "link" (/tarot?ref=ch-… or today-…).
import type { D1Database } from "@cloudflare/workers-types";
import { config } from "../config";
import type { Lang } from "../copy";
import type { Env } from "../env";
import { normalize } from "../safety";
import { sendMessage, type Out } from "../send";
import { istDay } from "../slots";
import { dayPlan } from "./channel";
import { cardImageUrl, channelOn } from "./channelpost";
import { todayPost } from "./channeltoday";
import { tarotOut } from "./bot";

const TODAY_WORDS = new Set(["today's card", "todays card", "today card", "card of the day", "daily card", "send me today's card", "today's tarot", "todays tarot", "आज का कार्ड", "आज का टैरो", "आज का कार्ड भेजिए"].map(normalize));
export const isTodayWord = (text: string): boolean => TODAY_WORDS.has(normalize(text.replace(/[’`]/g, "'")));

// WhatsApp takes at most 1,024 characters under a picture: a longer post loses its link lines (the next message has the buttons anyway).
export const caption = (text: string) => (text.length <= 1024 ? text : text.split("\n").filter((l) => !/https?:\/\//.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").slice(0, 1024));

const MORE: Record<Lang, (channel: string | undefined, daily: boolean) => string> = {
  en: (ch, daily) => `That is everyone's card for today. Want your own cards, for your own question? Tap below.${ch ? `\n\nGet this card every morning: follow the Disha Dira Channel ${ch}` : ""}${daily ? "\n\nYour own card every morning, drawn for you alone: send DAILY." : ""}`,
  hi: (ch, daily) => `यह आज सबके लिए कार्ड है। अपने सवाल के लिए अपने कार्ड चाहिए? नीचे दबाइए।${ch ? `\n\nहर सुबह यह कार्ड पाने के लिए Disha Dira Channel फ़ॉलो कीजिए: ${ch}` : ""}${daily ? "\n\nहर सुबह सिर्फ़ आपके लिए आपका अपना कार्ड: DAILY भेजिए।" : ""}`,
};

// The two messages for "Today's card", or null (no plan for today, or no public address): the word then goes the usual way.
export async function todayOut(env: Env, db: D1Database, convId: number, lang: Lang, nowMs = Date.now()): Promise<Out[] | null> {
  const day = istDay(nowMs);
  const t = await todayPost(env, db, day);
  const plan = dayPlan(day);
  const login = await tarotOut(env, db, convId, lang, nowMs);
  if (!t || !plan || !login || login.type !== "cta") return null;
  await countEvent(db, "today", day, nowMs);
  return [{ type: "image", url: cardImageUrl(env, plan.card.id), caption: caption(t.text) }, { ...login, body: MORE[lang](env.CHANNEL_URL, env.TAROT_DAILY === "true") }];
}

export async function countEvent(db: D1Database, kind: "today" | "link", ref: string, nowMs = Date.now()): Promise<void> {
  await db.prepare("INSERT INTO channel_events (at, kind, ref) VALUES (?1, ?2, ?3)").bind(new Date(nowMs).toISOString(), kind, ref.slice(0, 40)).run().catch(() => undefined);
}
// /tarot?ref=…: only our own refs are counted.
export const channelRef = (ref: string | undefined) => (ref && /^(ch|today)-\d{4}-\d{2}-\d{2}$/.test(ref) ? ref : null);

// The last 7 days, for the owner's Channel posts page: counts only.
export async function channelCounts(db: D1Database, nowMs = Date.now()): Promise<{ link: number; today: number; ads: number }> {
  const since = new Date(nowMs - 7 * 86_400_000).toISOString();
  const ev = await db.prepare("SELECT kind, COUNT(*) AS n FROM channel_events WHERE at >= ?1 GROUP BY kind").bind(since).all<{ kind: string; n: number }>();
  const n = (k: string) => ev.results.find((r) => r.kind === k)?.n ?? 0;
  const ads = await db.prepare("SELECT COUNT(*) AS n FROM conversations WHERE source_ad_id IS NOT NULL AND created_at >= ?1").bind(since.replace(/\.\d{3}Z$/, "Z")).first<{ n: number }>().catch(() => null);
  return { link: n("link"), today: n("today"), ads: ads?.n ?? 0 };
}

// ---------- the posters ----------
const digits = (s: string) => s.replace(/\D/g, "");
export const posterNumbers = (secret: string | undefined) => new Set((secret ?? "").split(",").map(digits).filter((d) => d.length >= 10));
const isPoster = async (env: Env, convId: number) => {
  const set = posterNumbers(env.TAROT_CHANNEL_POSTERS);
  if (!set.size) return false;
  const r = await env.DB.prepare("SELECT wa_id FROM conversations WHERE id = ?1").bind(convId).first<{ wa_id: string | null }>();
  return !!r?.wa_id && set.has(digits(r.wa_id));
};

// The 6:25 am job. Free-form, so only to a poster who wrote to the bot in the last 24 hours; the others see the post on the console.
export async function nudgePosters(env: Env, nowMs = Date.now()): Promise<number> {
  if (!channelOn(env)) return 0;
  const set = posterNumbers(env.TAROT_CHANNEL_POSTERS);
  if (!set.size) return 0;
  const day = istDay(nowMs);
  const t = await todayPost(env, env.DB, day);
  const plan = dayPlan(day);
  if (!t || !plan || t.post?.posted_at) return 0;
  const since = new Date(nowMs - config.windowHours * 3_600_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const convs = await env.DB.prepare("SELECT id, wa_id FROM conversations WHERE last_user_at >= ?1").bind(since).all<{ id: number; wa_id: string }>();
  let sent = 0;
  for (const c of convs.results.filter((r) => set.has(digits(r.wa_id)))) {
    await sendMessage(env, c.id, { type: "image", url: cardImageUrl(env, plan.card.id), caption: caption(t.text) }, `chpost:${day}:${c.id}`);
    const r = await sendMessage(env, c.id, {
      type: "buttons",
      body: `Today's Channel post is above: hold it and Forward to the Channel, or copy the words and post them with the picture.${env.CHANNEL_URL ? `\n\n${env.CHANNEL_URL}` : ""}\n\nTap Posted when it is up.`,
      buttons: [{ id: `ch_posted_${day}`, title: "Posted" }],
    }, `chnudge:${day}:${c.id}`);
    if (r === "SENT") sent++;
  }
  return sent;
}

// "Posted" from a poster: the day's post is marked posted. True when the tap was ours (handled).
export async function channelChoice(env: Env, choice: string | null, convId: number, reply: (out: Out) => Promise<unknown>): Promise<boolean> {
  const m = /^ch_posted_(\d{4}-\d{2}-\d{2})$/.exec(choice ?? "");
  if (!m) return false;
  if (!(await isPoster(env, convId))) return true; // not a poster: nothing to do, and nothing to say
  await env.DB.prepare("UPDATE channel_posts SET posted_at = ?2 WHERE day = ?1 AND posted_at IS NULL").bind(m[1], new Date().toISOString()).run();
  await reply({ type: "text", text: "Thank you. Marked as posted." });
  return true;
}
