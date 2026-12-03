// Ticket 93: the daily card channel's post for each IST day, written ahead. With TAROT_CHANNEL "true", the 5 am IST job (DAILY_JOBS in
// src/index.ts) makes sure today and the next 6 days have a post in channel_posts. The plan for each day (card, moon, festival, kind of post)
// is src/tarot/channel.ts. The middle of the post (60 to 90 words and one question, also in Hindi) is written by the assistant when TAROT_AI
// is "true" and the key is set, from the card library's own lines; it is checked like a reading's explanation, and anything that fails
// (or the assistant being off) gives the rule-built middle instead. The code adds the top line and the footer (moon, day number, link,
// "A reflection, not a prediction."), so those are always right. A post edited on the console (by 'person') is never written over.
import type { D1Database } from "@cloudflare/workers-types";
import { postToModel, toolInput, usageUsd } from "../ai";
import type { Env } from "../env";
import { botAudit } from "../safety";
import { istDay } from "../slots";
import { dayPlan, type DayPlan } from "./channel";
import { storyIsSafe } from "./story";

export const CHANNEL = { aheadDays: 7, maxTokens: 600, minWords: 40, maxWords: 120 };
export const channelOn = (env: Env) => env.TAROT_CHANNEL === "true";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const longDate = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const base = (env: Env) => (env.PUBLIC_URL ?? "").replace(/\/$/, "");
// The tagged link on every post: the app counts visits by ref (ticket 95).
export const postLink = (env: Env, day: string) => `${base(env)}/tarot?ref=ch-${day}`;
// The card's picture as a JPEG WhatsApp accepts (public/tarot/card/<id>.jpg, served as a static file; ticket 93).
export const cardImageUrl = (env: Env, cardId: string) => `${base(env)}/tarot/card/${cardId}.jpg`;

const KIND_LINE: Record<string, string> = {
  "Week's reflection": "Looking back on the week", "Week ahead": "Card for the week ahead", "Learn this card": "Learn this card",
  Poll: "Card of the day", Affirmation: "Card of the day", "Ask your own question": "Card of the day", "Voice note": "Card of the day",
  "Full Moon": "Full Moon", "New Moon": "New Moon",
};
export function headerLine(p: DayPlan): string {
  const what = p.kind === "Festival" ? p.festival! : KIND_LINE[p.kind];
  return `*${p.weekday}, ${longDate(p.day)}*\n${what}: *${p.card.name}*`;
}
const CTA_LINE: Record<DayPlan["cta"], string> = {
  reading: "Ask your own question and draw your own cards:",
  learn: "Learn all 78 cards, free:",
  share: "Know someone who would like this? Send them this post. Your own cards:",
  journal: "Write your week in your tarot journal:",
};
export function footerLines(env: Env, p: DayPlan): string {
  return [
    `Moon: ${p.phase}, ${p.lit}% lit · ${p.tithi}, ${p.month}`,
    `Day number ${p.number}: ${p.numberWords}`,
    "",
    `${CTA_LINE[p.cta]} ${postLink(env, p.day)}`,
    "",
    "_A reflection, not a prediction._",
  ].join("\n");
}
// The question at the end of the middle: the moon's on moon days, otherwise the card's own.
export const dayQuestion = (p: DayPlan) =>
  p.kind === "Full Moon" ? "What am I ready to let go of?" : p.kind === "New Moon" ? "What would I like to begin?" : p.card.ask;

// The rule-built middle, from the card library and the plan.
export function rulesBody(p: DayPlan): string {
  const c = p.card;
  const lead = p.kind === "Festival" ? `On ${p.festival}, ${c.name} sits with us.` : p.kind === "Learn this card" ? `${c.name} speaks of ${c.up.join(", ")}.` : "";
  const moon = p.kind === "Full Moon" ? "The full moon is a time to see clearly and let go." : p.kind === "New Moon" ? "The new moon is a quiet time to set one intention." : "";
  return [lead, c.meaning, c.self, moon].filter(Boolean).join(" ");
}
export function composePost(env: Env, p: DayPlan, body: string, question: string, questionHi?: string): string {
  const q = `_${question}_${questionHi ? `\n_${questionHi}_` : ""}`;
  return `${headerLine(p)}\n\n${body.trim()}\n\n${q}\n\n${footerLines(env, p)}`;
}

const TOOL = {
  name: "write_post",
  description: "The middle of today's card post for the Disha Dira channel.",
  input_schema: {
    type: "object",
    properties: {
      body: { type: "string", description: "60 to 90 words, plain text, no emoji, no hashtags, no links." },
      question: { type: "string", description: "One short question for the reader to sit with today, in English." },
      questionHi: { type: "string", description: "The same question in simple, natural Hindi (Devanagari)." },
    },
    required: ["body", "question", "questionHi"],
  },
};
const SYSTEM = `You write the daily card post for the Disha Dira Tarot channel on WhatsApp, read by thousands of people in India each morning.
It is one card for everyone, so it must be universal: speak to "you", warmly and simply, like a kind elder sister, and say what the card brings to the day for anyone.
Rules:
- Use only the card lines and the day's facts given. No other tarot lore. You may mention the festival or the moon in one light line if given; no rituals, pujas, remedies, mantras, muhurat or do's and don'ts.
- Reflection, never prediction. Never say what will happen. Never speak of health, illness, death, pregnancy, exams, court, money won or lost, or whether someone will come back. Never mention spells, curses, black magic or the evil eye. Never frighten, never promise.
- If the card looks hard (Death, the Tower, the Devil, a painful Swords card), lead with its gentle meaning: an ending that makes room, a truth that frees.
- Do not repeat the openings or ideas of this card's earlier posts if you are given them.
- Never name a real person, never suggest buying or paying for anything, never mention the app or the channel.
- body: 60 to 90 words, plain text, no headings, lists, emoji or hashtags. The card's name is already in the line above it, so do not start with it.
- question: one short question to sit with (under 15 words). questionHi: the same in simple Hindi.`;

export function planFacts(p: DayPlan, earlier: string[]): string {
  const c = p.card;
  return [
    `Date: ${p.weekday}, ${longDate(p.day)}. Kind of post: ${p.kind}${p.festival ? ` (${p.festival})` : ""}.`,
    `Card: ${c.name}. Words: ${c.up.join(", ")}. Meaning: ${c.meaning} Love: ${c.love} Work: ${c.work} Self: ${c.self} Its question: ${c.ask}`,
    `Moon: ${p.phase} (${p.lit}% lit), ${p.tithi} of ${p.month}. Theme: ${p.theme}`,
    p.notes.length ? `Notes: ${p.notes.join(" ")}` : "",
    earlier.length ? `This card's earlier posts (do not repeat them):\n${earlier.map((e) => `- ${e}`).join("\n")}` : "",
  ].filter(Boolean).join("\n");
}
const words = (s: string) => s.trim().split(/\s+/).length;
const clean = (s: unknown) => (typeof s === "string" ? s.replace(/\r/g, "").replace(/[*#_`]/g, "").replace(/\s+/g, " ").trim() : "");

async function aiBody(env: Env, db: D1Database, p: DayPlan): Promise<{ body: string; question: string; questionHi: string } | null> {
  if (env.TAROT_AI !== "true" || !env.ANTHROPIC_API_KEY) return null;
  const earlier = await db.prepare("SELECT text FROM channel_posts WHERE card_id = ?1 AND day < ?2 ORDER BY day DESC LIMIT 3").bind(p.card.id, p.day).all<{ text: string }>();
  const r = await postToModel(
    env.ANTHROPIC_API_KEY,
    { system: SYSTEM, messages: [{ role: "user", content: planFacts(p, earlier.results.map((e) => e.text.split("\n\n")[1] ?? "")) }], tools: [TOOL], tool_choice: { type: "tool", name: TOOL.name } },
    CHANNEL.maxTokens,
  );
  if (!r.ok) {
    await botAudit(db, "CHANNEL_POST_FAILED", `day:${p.day}`, r.code);
    return null;
  }
  await botAudit(db, "CHANNEL_POST", `day:${p.day}`, `in ${r.usage.input} out ${r.usage.output} usd ${usageUsd(r.usage).toFixed(6)}`);
  const t = toolInput(r.body, TOOL.name) as { body?: unknown; question?: unknown; questionHi?: unknown } | undefined;
  const body = clean(t?.body), question = clean(t?.question), questionHi = clean(t?.questionHi);
  const ok = words(body) >= CHANNEL.minWords && words(body) <= CHANNEL.maxWords && question.length > 5 && question.length < 140 && questionHi.length < 200
    && !/https?:|www\./i.test(body) && storyIsSafe(`${body} ${question} ${questionHi}`);
  if (!ok) {
    await botAudit(db, "CHANNEL_POST_REJECTED", `day:${p.day}`, "failed the checks");
    return null;
  }
  return { body, question, questionHi };
}

// Writes the day's post unless it is already there; gives who wrote it, "kept" or null (no plan for that day).
export async function writePost(env: Env, db: D1Database, day: string, nowMs = Date.now()): Promise<"ai" | "rules" | "kept" | null> {
  const p = dayPlan(day);
  if (!p) return null;
  const have = await db.prepare("SELECT 1 FROM channel_posts WHERE day = ?1").bind(day).first();
  if (have) return "kept";
  const ai = await aiBody(env, db, p).catch(() => null);
  const text = ai ? composePost(env, p, ai.body, ai.question, ai.questionHi) : composePost(env, p, rulesBody(p), dayQuestion(p));
  const at = new Date(nowMs).toISOString();
  await db.prepare("INSERT OR IGNORE INTO channel_posts (day, card_id, kind, text, by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)")
    .bind(day, p.card.id, p.kind === "Festival" ? `Festival: ${p.festival}` : p.kind, text, ai ? "ai" : "rules", at).run();
  return ai ? "ai" : "rules";
}

export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
// The 5 am job: today and the next 6 days.
export async function writeAhead(env: Env, nowMs = Date.now()): Promise<number> {
  if (!channelOn(env)) return 0;
  let wrote = 0;
  const today = istDay(nowMs);
  for (let i = 0; i < CHANNEL.aheadDays; i++) {
    const r = await writePost(env, env.DB, addDays(today, i), nowMs);
    if (r === "ai" || r === "rules") wrote++;
  }
  return wrote;
}

export type ChannelPost = { day: string; card_id: string; kind: string; text: string; by: string; edited_by: string | null; posted_at: string | null };
export async function postFor(db: D1Database, day: string): Promise<ChannelPost | null> {
  return db.prepare("SELECT day, card_id, kind, text, by, edited_by, posted_at FROM channel_posts WHERE day = ?1").bind(day).first<ChannelPost>();
}
