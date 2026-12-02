// Ticket 59: "What this means for you": a finished reading explained in plain, warm words, answering the person's own question, and read
// aloud in a calm female voice.
// The words: with TAROT_AI "true" and the Anthropic key set, the assistant (config.ai.model) writes them once from the card library's own
// lines (src/tarot/deck.ts), the spread's positions and the question; they are checked and kept in tarot_readings.story, so the reading says
// the same thing every time. It may only explain the cards it is given: never predict health, death, pregnancy, exams, court or money, never
// speak of spells, never promise. If the assistant is off, over the day's cap, fails, or writes anything that trips those checks, the page
// shows plainStory(): the same explanation built by rules from the same library lines (not stored).
// The voice: with TAROT_VOICE "true" and the Workers AI binding, Deepgram Aura 2 on Workers AI reads the words (config below); the MP3 is
// cached at the edge for a day. Otherwise the page reads them with the phone's own voice.
import type { D1Database } from "@cloudflare/workers-types";
import { postToModel, toolInput, usageUsd } from "../ai";
import type { Env } from "../env";
import { detectSafety, botAudit } from "../safety";
import { dayStartUtc, istDay } from "../slots";
import { BY_ID } from "./deck";
import { personalLines, type Insights } from "./profile";
import { SPREADS, summarize, THEMES, type Drawn } from "./reading";
import type { Recent } from "./store";
import type { JournalEntry } from "./store";

export const STORY = {
  maxChars: 1400,
  perDayTotal: 300, // assistant-written explanations across everyone, per IST day
  maxTokens: 900,
  voiceModel: "@cf/deepgram/aura-2-en",
  voice: "cora", // Aura 2: "smooth, melodic, caring"; others to try: "luna", "athena", "helena"
};

// Words the explanation must never contain, whoever wrote it: predictions of the things we do not read for, and fear.
const FORBIDDEN = /\b(you will die|death of|will die|cancer|pregnan\w*|miscarriage|divorce will|lottery|jackpot|guarantee\w*|definitely will|curse\w*|black magic|evil eye|jadu|jadoo)\b/i;
// Ticket 91: the same, in Hindi (Devanagari has no \b word edges, so these are plain substrings).
const FORBIDDEN_HI = /(मौत|मृत्यु|मर जा|मरेंगे|कैंसर|गर्भ|प्रेगनें|लॉटरी|जैकपॉट|गारंटी|पक्का होगा|ज़रूर होगा|जरूर होगा|श्राप|शाप|काला जादू|जादू-टोना|जादू टोना|टोना|बुरी नज़र|बुरी नजर|नज़र दोष|नजर दोष|तंत्र-मंत्र|तंत्र मंत्र)/;
export const hasDevanagari = (text: string) => /[\u0900-\u097F]/.test(text);
export const storyIsSafe = (text: string) => text.length >= 80 && text.length <= STORY.maxChars + 200 && !FORBIDDEN.test(text) && !FORBIDDEN_HI.test(text) && detectSafety(text) === null;

const upright = (d: Drawn) => (d.r ? "upside down" : "upright");

// The rule-built explanation: plain words from the same library, in the same order a reader would speak.
// (The "For you" lines are shown in their own box under it, so they are not repeated here.)
// Ticket 82: it opens with the person's first name, so the first words are theirs.
// Ticket 87: a short date for a past reading ("28 Nov").
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
// Ticket 87: a card in this reading that also came in one of the last few: the most recent such meeting.
function returning(e: JournalEntry, recent: Recent[]): { name: string; day: string } | null {
  for (const r of recent) for (const d of r.cards) if (e.cards.some((x) => x.id === d.id)) return { name: BY_ID.get(d.id)!.name, day: r.day };
  return null;
}
export function plainStory(e: JournalEntry, ins: Insights | null, _past: Drawn[], recent: Recent[] = []): string {
  const s = SPREADS[e.spread];
  const parts: string[] = [];
  const hi = ins?.firstName ? `${ins.firstName}, ` : "";
  if (e.kind === "daily") parts.push(`${hi ? hi + "here" : "Here"} is your card for today, in simple words.`);
  else parts.push(`${hi ? hi + "you" : "You"} asked: "${e.question}". Here is what your cards are saying, in simple words.`);
  e.cards.forEach((d, i) => {
    const c = BY_ID.get(d.id)!;
    const lead = e.kind === "daily" ? `${c.name}${d.r ? ", upside down" : ""}.` : `${s.positions[i].frame}: ${c.name}${d.r ? ", upside down" : ""}.`;
    const theme = e.theme ? ` For you: ${c[e.theme].charAt(0).toLowerCase()}${c[e.theme].slice(1)}` : "";
    parts.push(`${lead} ${d.r ? c.reversed : c.meaning}${theme}`);
  });
  const sum = summarize(e.cards)[0];
  if (e.cards.length > 1 && sum) parts.push(`Taken together: ${sum.charAt(0).toLowerCase()}${sum.slice(1)}`);
  const back = returning(e, recent);
  if (back) parts.push(`${back.name} also came to you on ${shortDay(back.day)}. When a card returns, it may be asking for a little more of your attention.`);
  parts.push(`Something to sit with: ${BY_ID.get(e.cards[e.cards.length - 1].id)!.ask}`);
  return parts.join("\n\n");
}

const SYSTEM = `You are the gentle voice of Disha Dira Tarot, a reflection tool from Disha Dira, a karmic coaching practice in Bengaluru.
Explain one finished tarot reading to a person who knows nothing about tarot, so that they truly understand what it says about THEIR question.
Rules:
- Use only the card meanings given below. Do not add other tarot lore, astrology, or anything you were not given.
- Speak to them as "you", warmly and simply: short sentences, everyday words, like a kind elder sister. No jargon: never say "Major Arcana", "suit", "court card", "reversed" or "spread". If a card is upside down, say "upside down" and what that means in plain words.
- If you are given their recent readings, you may connect this one to them once, lightly, where it truly fits (for example a card that returns, or a theme they keep coming back to): a pattern to notice, never a prediction.
- Begin with their first name, if you are given it, and answer their question directly in one or two sentences (for a daily card, say what the card brings to their day). If one of the facts about this person fits, weave it in early, lightly, so they feel the reading is theirs. Then walk through each card in its place, one or two sentences each, saying how it touches their question. Then give one or two small, practical, kind things they could do today. End with one gentle question for them to sit with, so they leave calm and thoughtful.
- This is reflection, never prediction. Never say what will happen. Never speak of health, illness, death, pregnancy, exams, court cases, money won or lost. Never mention spells, curses, black magic or the evil eye. Never promise anything. Never frighten.
- When a place in the reading is about another person (their feelings, their intention, their message), say what the card suggests about them as a gentle possibility ("the card suggests", "it may be that"), never as a fact, and always bring it back to what the person themselves can feel, say or do. Never tell them whether someone will come back, leave, marry or cheat.
- When a place is a month or a stretch of time, speak of the energy to work with in that time, never of events that will happen or exact dates.
- Never name any real person, and never suggest booking, buying or paying for anything.
- 120 to 220 words. Plain text only: no headings, no lists, no bullet points, no emoji. It will also be read aloud.`;
// Ticket 91: for a person who chose Hindi.
const HINDI = `
- Write the whole explanation in simple, warm, everyday Hindi, in Devanagari script, the way people speak it at home in India (no heavy Sanskrit words). Card names may stay in English. Every rule above still applies.`;

const TOOL = {
  name: "write_explanation",
  description: "The plain-words explanation of the reading.",
  input_schema: { type: "object", properties: { text: { type: "string", description: "120 to 220 words, plain text, paragraphs separated by a blank line." } }, required: ["text"] },
};

export function readingFacts(e: JournalEntry, ins: Insights | null, past: Drawn[], recent: Recent[] = []): string {
  const s = SPREADS[e.spread];
  const lines = [
    ...(ins?.firstName ? [`Their first name: ${ins.firstName}`] : []),
    e.kind === "daily" ? "This is their card for the day (no question)." : `Their question: ${e.question}`,
    e.theme ? `Theme: ${THEMES[e.theme].label}` : "",
    `Layout: ${s.label}`,
    "",
    "The cards, in order:",
    ...e.cards.map((d, i) => {
      const c = BY_ID.get(d.id)!;
      return [
        `${i + 1}. Place: ${s.positions[i].name} (${s.positions[i].frame})`,
        `   Card: ${c.name}, ${upright(d)}`,
        `   Meaning: ${d.r ? c.reversed : c.meaning} Keywords: ${(d.r ? c.rev : c.up).join(", ")}.`,
        e.theme ? `   For this theme: ${c[e.theme]}` : "",
        `   A question it asks: ${c.ask}`,
      ].filter(Boolean).join("\n");
    }),
    "",
    "What the cards say together:",
    ...summarize(e.cards).map((l) => `- ${l}`),
    ...(ins ? ["", "About this person (you may weave in one of these, lightly):", ...personalLines(e.cards, ins, past).map((l) => `- ${l}`)] : []),
    ...(recent.length
      ? ["", "Their recent readings (newest first; connect at most one, lightly):", ...recent.map((r) => `- ${shortDay(r.day)}: ${r.kind === "daily" ? "card of the day" : `${r.theme && r.theme in THEMES ? THEMES[r.theme as keyof typeof THEMES].label : "a"} reading, asking "${r.question ?? ""}"`}: ${r.cards.map((d) => `${BY_ID.get(d.id)!.name}${d.r ? " (upside down)" : ""}`).join(", ")}`)]
      : []),
  ];
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}

async function aiStoriesToday(db: D1Database, nowMs: number): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'TAROT_STORY' AND at >= ?1").bind(dayStartUtc(istDay(nowMs))).first<{ n: number }>();
  return r?.n ?? 0;
}

export const tarotAiOn = (env: Env) => env.TAROT_AI === "true";

// The kept explanation, or a new one from the assistant (kept), or null: the caller then shows plainStory().
export async function aiStory(env: Env, db: D1Database, convId: number, e: JournalEntry & { story?: string | null }, ins: Insights | null, past: Drawn[], nowMs = Date.now(), recent: Recent[] = [], lang: "en" | "hi" = "en"): Promise<string | null> {
  if (e.story && hasDevanagari(e.story) === (lang === "hi")) return e.story; // ticket 91: written again once if they changed language
  if (!tarotAiOn(env) || !env.ANTHROPIC_API_KEY) return null;
  if ((await aiStoriesToday(db, nowMs)) >= STORY.perDayTotal) return null;
  const r = await postToModel(
    env.ANTHROPIC_API_KEY,
    {
      system: lang === "hi" ? SYSTEM + HINDI : SYSTEM,
      messages: [{ role: "user", content: readingFacts(e, ins, past, recent) }],
      tools: [TOOL],
      tool_choice: { type: "tool", name: TOOL.name },
    },
    STORY.maxTokens,
  );
  if (!r.ok) {
    await botAudit(db, "TAROT_STORY_FAILED", `conv:${convId}`, r.code);
    return null;
  }
  const text = (toolInput(r.body, TOOL.name) as { text?: unknown } | undefined)?.text;
  await botAudit(db, "TAROT_STORY", `conv:${convId}`, `in ${r.usage.input} out ${r.usage.output} usd ${usageUsd(r.usage).toFixed(6)}`);
  if (typeof text !== "string") return null;
  const clean = text.replace(/\r/g, "").replace(/[*#_`]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (!storyIsSafe(clean)) {
    await botAudit(db, "TAROT_STORY_REJECTED", `conv:${convId}`, "failed the safety check");
    return null;
  }
  await db.prepare("UPDATE tarot_readings SET story = ?3 WHERE id = ?1 AND conversation_id = ?2").bind(e.id, convId, clean.slice(0, 2000)).run();
  return clean;
}

// ---------- the voice ----------
export type AiBinding = { run(model: string, input: Record<string, unknown>): Promise<unknown> };
export const tarotVoiceOn = (env: Env) => env.TAROT_VOICE === "true" && !!env.AI;

// What Workers AI hands back for a text-to-speech model, as bytes: a stream, raw bytes, or { audio: base64 }.
export async function audioBytes(out: unknown): Promise<Uint8Array | null> {
  if (out instanceof ReadableStream) return new Uint8Array(await new Response(out).arrayBuffer());
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  if (out instanceof Uint8Array) return out;
  const b64 = (out as { audio?: unknown } | null)?.audio;
  if (typeof b64 === "string") return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
  return null;
}

// Text as it should be spoken: no quotation marks read out, pauses at paragraph breaks.
export const speakable = (text: string) => text.replace(/["“”]/g, "").replace(/\n\n+/g, " … ").replace(/\s+/g, " ").trim().slice(0, 1900);

// Ticket 72: the reading is spoken in short parts (a paragraph or two, about 400 characters), so the first part is ready in a moment and
// the next is made while the first plays. A long paragraph is cut at sentence ends.
export const VOICE_PART_CHARS = 420;
export function voiceParts(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  const push = (s: string) => {
    if (cur && cur.length + s.length + 2 > VOICE_PART_CHARS) (out.push(cur), (cur = ""));
    cur = cur ? `${cur}\n\n${s}` : s;
  };
  for (const para of text.split(/\n\n+/).map((p) => p.trim()).filter(Boolean)) {
    if (para.length <= VOICE_PART_CHARS) push(para);
    else for (const s of para.match(/[^.!?]+[.!?]+["”’]?\s*|[^.!?]+$/g) ?? [para]) push(s.trim());
  }
  if (cur) out.push(cur);
  return out.slice(0, 12);
}
// A third of a second of silence: played straight from the tap, it lets the phone play the real voice when it arrives a moment later.
export const SILENCE_MP3 = Uint8Array.from(atob("SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//NwwAAAAAAAAAAAAEluZm8AAAAPAAAADgAAA5IAQUFBQUFBQVBQUFBQUFBeXl5eXl5ebW1tbW1tbXx8fHx8fHyKioqKioqKmZmZmZmZmaioqKioqKiotra2tra2tsXFxcXFxcXU1NTU1NTU4uLi4uLi4vHx8fHx8fH/////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQDaQAAAAAAAAOSa0I+rwAAAAAAAAAAAAAAAAD/8yDEAAAAA0gAAAAATEFNRTMuMTAwVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVV//MixCcAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVX/8yDETwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVV//MgxHYAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVf/zIMSdAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVX/8yLExAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVf/zIMTYAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVX/8yDE2AAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVV//MgxNgAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zIsTXAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//MgxNgAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zIMTYAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/8yDE2AAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//MixNcAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU="), (ch) => ch.charCodeAt(0));

export async function voiceMp3(env: Env, text: string): Promise<Uint8Array | null> {
  if (!tarotVoiceOn(env)) return null;
  try {
    return await audioBytes(await (env.AI as AiBinding).run(STORY.voiceModel, { text: speakable(text), speaker: STORY.voice, encoding: "mp3" }));
  } catch {
    return null;
  }
}
