// Ticket 96: Disha Dira Daily, the small fee (Rohit, 3 Dec 2026, 07:10: "let's put a small fee to include them … Assume the best", and
// 07:14: "Own card has to be image with message on WhatsApp when we send it to customer"). The public Channel stays free; Daily is the paid
// step: ₹49 every 30 days by autopay (Razorpay Subscriptions, renews until cancelled), included at no cost while a person has the ₹111
// plan (any running tarot pass). Each morning at 6:30 IST the bot sends the person's own card: the card's picture at the top of the
// message, their first name, the card's lines, their personal day number and the moon, a link to their full reading, and two buttons
// ("Thank you", "Stop Daily"). Explicit opt-in only: the word DAILY (or the button under "Today's card") explains the price and terms
// first; STOP DAILY ends it and cancels the autopay.
// The message is free-form, so it goes only inside the 24-hour window; a tap on "Thank you" is a reply and keeps the window open. Outside
// it the daily_card template (docs/TEMPLATES.md §15, not yet approved) would be needed; until it is, a closed window means no card that
// day, and the person is told so in the first message ("tap Thank you to keep your mornings coming").
import type { D1Database } from "@cloudflare/workers-types";
import { config } from "../config";
import type { Lang } from "../copy";
import type { Env } from "../env";
import { contactFor } from "../pay/razorpay";
import { botAudit, normalize } from "../safety";
import { sendMessage, type Out } from "../send";
import { istDay } from "../slots";
import { dayPlan } from "./channel";
import { cardImageUrl, channelOn } from "./channelpost";
import { DECK } from "./deck";
import { numerology, PERSONAL_DAY_TEXT } from "./profile";
import { getLang, getProfile, isTester } from "./store";
import { rzp } from "./subs";
import { tarotOut } from "./bot";

export const DAILY = { paise: 4_900, days: 30, totalCycles: 120, at: "06:30" } as const;
const iso = (ms: number) => new Date(ms).toISOString();
const base = (env: Env) => (env.PUBLIC_URL ?? "").trim().replace(/\/$/, "");

// ---------- the words ----------
const W = {
  en: {
    offer: (free: boolean) =>
      `*Disha Dira Daily*: your own card every morning.\n\nAt 6:30 am the bot sends you a card drawn for you alone (from your name, your birth date and the day's moon), as a picture with a few lines for your day and a link to your full reading.\n\n${
        free ? "It is included in your tarot plan, at no extra cost." : "₹49 every 30 days by autopay (UPI or card). It renews until you cancel: send STOP DAILY any time, and nothing more is charged. A refund within 3 days of the first payment if you ask."
      }\n\nA reflection, not a prediction.`,
    start: (free: boolean) => (free ? "Start, free" : "Start for ₹49"),
    notNow: "Not now",
    needProfile: "First, tell us your name and birth date in your cards (it takes a minute). Then send DAILY again.",
    pay: "Tap to start Disha Dira Daily by autopay: ₹49 every 30 days, until you cancel. Your first card comes the morning after you pay.",
    payLabel: "Pay ₹49",
    on: "You're in. Your first card arrives tomorrow at 6:30 am. Tap Thank you on each morning's card to keep them coming (WhatsApp only lets us write while you are in touch). Send STOP DAILY to stop.",
    already: "Disha Dira Daily is already on. Your next card comes at 6:30 am. Send STOP DAILY to stop.",
    stopped: "Disha Dira Daily is stopped, and nothing more will be charged. Send DAILY whenever you'd like it back.",
    notOn: "Disha Dira Daily is not on. Send DAILY to hear about it.",
    error: "Sorry, the payment page didn't open just now. Please try DAILY again in a few minutes.",
    morning: (first: string) => `Good morning, ${first}.`,
    yourCard: (name: string) => `Your card today: *${name}*`,
    number: (n: number, words: string) => `Your day number is ${n}: ${words}.`,
    moon: (phase: string) => `The moon: ${phase.toLowerCase()}.`,
    full: "Your full reading:",
    foot: "_A reflection, not a prediction._",
    thanks: "Thank you", stop: "Stop Daily",
    later: "This morning's card couldn't be sent because we hadn't heard from you in a day. Tap Thank you each morning to keep them coming.",
  },
  hi: {
    offer: (free: boolean) =>
      `*Disha Dira Daily*: हर सुबह आपका अपना कार्ड।\n\nसुबह 6:30 बजे बॉट आपको सिर्फ़ आपके लिए निकाला गया कार्ड भेजेगा (आपके नाम, जन्मतिथि और उस दिन के चंद्रमा से), एक तस्वीर, आपके दिन के लिए कुछ पंक्तियाँ और आपकी पूरी रीडिंग का लिंक।\n\n${
        free ? "यह आपके टैरो प्लान में शामिल है, कोई अलग शुल्क नहीं।" : "हर 30 दिन ₹49, ऑटोपे से (UPI या कार्ड)। जब तक आप रद्द न करें, यह रिन्यू होता रहेगा: कभी भी STOP DAILY भेजिए, फिर कुछ नहीं कटेगा। पहले पेमेंट के 3 दिन के भीतर माँगने पर रिफ़ंड।"
      }\n\nयह चिंतन है, भविष्यवाणी नहीं।`,
    start: (free: boolean) => (free ? "शुरू करें, मुफ़्त" : "₹49 में शुरू करें"),
    notNow: "अभी नहीं",
    needProfile: "पहले अपने कार्ड में अपना नाम और जन्मतिथि बताइए (एक मिनट लगेगा)। फिर DAILY दोबारा भेजिए।",
    pay: "Disha Dira Daily ऑटोपे से शुरू करने के लिए दबाइए: हर 30 दिन ₹49, जब तक आप रद्द न करें। पेमेंट के अगले दिन सुबह पहला कार्ड आएगा।",
    payLabel: "₹49 भरें",
    on: "आप जुड़ गए। आपका पहला कार्ड कल सुबह 6:30 बजे आएगा। हर सुबह कार्ड पर Thank you दबाइए ताकि कार्ड आते रहें (WhatsApp हमें तभी लिखने देता है जब आप संपर्क में हों)। रोकने के लिए STOP DAILY भेजिए।",
    already: "Disha Dira Daily पहले से चालू है। अगला कार्ड सुबह 6:30 बजे आएगा। रोकने के लिए STOP DAILY भेजिए।",
    stopped: "Disha Dira Daily रोक दिया गया है, अब कुछ नहीं कटेगा। जब चाहें DAILY भेजकर फिर शुरू करें।",
    notOn: "Disha Dira Daily चालू नहीं है। जानने के लिए DAILY भेजिए।",
    error: "माफ़ कीजिए, पेमेंट पेज अभी नहीं खुला। कुछ मिनट बाद DAILY फिर भेजिए।",
    morning: (first: string) => `सुप्रभात, ${first}।`,
    yourCard: (name: string) => `आज आपका कार्ड: *${name}*`,
    number: (n: number, words: string) => `आपका आज का अंक ${n} है: ${words}.`,
    moon: (phase: string) => `चंद्रमा: ${phase.toLowerCase()}.`,
    full: "आपकी पूरी रीडिंग:",
    foot: "_यह चिंतन है, भविष्यवाणी नहीं।_",
    thanks: "Thank you", stop: "Stop Daily",
    later: "आज सुबह का कार्ड नहीं भेजा जा सका क्योंकि एक दिन से आपसे बात नहीं हुई। कार्ड आते रहें, इसके लिए हर सुबह Thank you दबाइए।",
  },
} as const;

const DAILY_WORDS = new Set(["daily", "disha dira daily", "my daily card", "daily card every morning", "डेली"].map(normalize));
const STOP_WORDS = new Set(["stop daily", "daily stop", "cancel daily", "डेली बंद"].map(normalize));
export const isDailyWord = (t: string) => DAILY_WORDS.has(normalize(t));
export const isStopDaily = (t: string) => STOP_WORDS.has(normalize(t));
export const dailyOn = (env: Env) => channelOn(env) && env.TAROT_DAILY === "true";

// ---------- who has it ----------
export type DailyRow = { conversation_id: number; state: "on" | "off" | "pay"; via: string | null; sub_id: string | null; short_url: string | null; sub_status: string | null; paid_count: number; current_end: string | null; last_day: string | null; created_at: string };
export const dailyRow = (db: D1Database, convId: number) => db.prepare("SELECT * FROM tarot_daily WHERE conversation_id = ?1").bind(convId).first<DailyRow>();
// Included while a tarot pass runs (the ₹111 plan or a given pass) or for a tester.
async function included(env: Env, convId: number, nowMs: number): Promise<boolean> {
  const pass = await env.DB.prepare("SELECT 1 FROM tarot_passes WHERE conversation_id = ?1 AND ends_at > ?2").bind(convId, iso(nowMs)).first();
  return !!pass || (await isTester(env.DB, convId, env.TAROT_TESTERS));
}
// Paid up: the ₹49 autopay's current period has not ended (plus a day's grace for a late renewal).
const paidUp = (r: DailyRow | null, nowMs: number) => !!r?.current_end && Date.parse(r.current_end) + 86_400_000 > nowMs && r.sub_status !== "halted";

// ---------- the chat ----------
const say = (text: string): Out => ({ type: "text", text });
// DAILY: the offer (price and terms before anything is paid), or what to do first.
export async function dailyOffer(env: Env, convId: number, lang: Lang, nowMs = Date.now()): Promise<Out[]> {
  const w = W[lang];
  const r = await dailyRow(env.DB, convId);
  if (r?.state === "on" && (paidUp(r, nowMs) || (await included(env, convId, nowMs)))) return [say(w.already)];
  if (!(await getProfile(env.DB, convId))) {
    const login = await tarotOut(env, env.DB, convId, lang, nowMs);
    return login && login.type === "cta" ? [{ ...login, body: w.needProfile }] : [say(w.needProfile)];
  }
  const free = await included(env, convId, nowMs);
  return [{ type: "buttons", body: w.offer(free), buttons: [{ id: free ? "daily_free" : "daily_pay", title: w.start(free) }, { id: "daily_no", title: w.notNow }] }];
}

// The made-once Razorpay plan for ₹49 every 30 days (kept in tarot_kv like the ₹111 one).
async function planId(env: Env): Promise<string> {
  const db = env.DB;
  const have = await db.prepare("SELECT v FROM tarot_kv WHERE k = 'rzp_plan_daily49'").first<{ v: string }>();
  if (have) return have.v;
  const p = await rzp(env).call("POST", "/plans", {
    period: "daily", interval: DAILY.days,
    item: { name: "Disha Dira Daily", amount: DAILY.paise, currency: config.currency, description: "Your own tarot card each morning on WhatsApp, renews every 30 days until cancelled" },
    notes: { app: "daily" },
  });
  const id = String(p.id ?? "");
  if (!/^plan_\w+$/.test(id)) throw new Error("razorpay: no plan id");
  await db.prepare("INSERT OR IGNORE INTO tarot_kv (k, v) VALUES ('rzp_plan_daily49', ?1)").bind(id).run();
  return ((await db.prepare("SELECT v FROM tarot_kv WHERE k = 'rzp_plan_daily49'").first<{ v: string }>())?.v) ?? id;
}

const upsert = (db: D1Database, convId: number, set: string, ...binds: unknown[]) =>
  db.prepare(`INSERT INTO tarot_daily (conversation_id, state, created_at, updated_at) VALUES (?1, 'off', ?2, ?2) ON CONFLICT (conversation_id) DO NOTHING`).bind(convId, iso(Date.now())).run()
    .then(() => db.prepare(`UPDATE tarot_daily SET ${set}, updated_at = ?2 WHERE conversation_id = ?1`).bind(convId, iso(Date.now()), ...binds).run());

// The taps: daily_pay (the autopay page), daily_free (on at once), daily_no, daily_ty (a quiet thank-you), daily_stop.
export async function dailyChoice(env: Env, choice: string | null, convId: number, lang: Lang, reply: (out: Out) => Promise<unknown>, nowMs = Date.now()): Promise<boolean> {
  if (!choice || !/^daily_(pay|free|no|ty|stop)$/.test(choice)) return false;
  const w = W[lang];
  if (choice === "daily_no" || choice === "daily_ty") return true; // nothing to say: the tap itself keeps the window open
  if (choice === "daily_stop") {
    await reply(say(await stopDaily(env, convId, nowMs) ? w.stopped : w.notOn));
    return true;
  }
  if (!(await getProfile(env.DB, convId))) {
    for (const o of await dailyOffer(env, convId, lang, nowMs)) await reply(o);
    return true;
  }
  if (choice === "daily_free") {
    if (!(await included(env, convId, nowMs))) return dailyChoice(env, "daily_pay", convId, lang, reply, nowMs);
    await upsert(env.DB, convId, "state = 'on', via = 'plan', started_at = ?3, stopped_at = NULL", iso(nowMs));
    await botAudit(env.DB, "DAILY_ON", `conv:${convId}`, "plan");
    await reply(say(w.on));
    return true;
  }
  const r = await dailyRow(env.DB, convId);
  if (r?.state === "on" && paidUp(r, nowMs)) {
    await reply(say(w.already));
    return true;
  }
  // A payment page opened in the last hour is offered again rather than a second subscription.
  if (r?.state === "pay" && r.short_url && Date.parse(r.created_at) > nowMs - 3_600_000 && r.sub_status === "created") {
    await reply({ type: "cta", body: w.pay, label: w.payLabel, url: r.short_url });
    return true;
  }
  try {
    const who = await env.DB.prepare("SELECT wa_id FROM conversations WHERE id = ?1").bind(convId).first<{ wa_id: string | null }>();
    const sub = await rzp(env).call("POST", "/subscriptions", {
      plan_id: await planId(env), total_count: DAILY.totalCycles, quantity: 1, customer_notify: 1,
      notes: { app: "daily", conv: String(convId) },
      ...(who?.wa_id && contactFor(who.wa_id) ? { notify_info: { notify_phone: contactFor(who.wa_id) } } : {}),
    });
    const id = String(sub.id ?? ""), url = String(sub.short_url ?? "");
    if (!/^sub_\w+$/.test(id) || !/^https:\/\//.test(url)) throw new Error("razorpay: no subscription link");
    await upsert(env.DB, convId, "state = 'pay', via = 'paid', sub_id = ?3, short_url = ?4, sub_status = ?5, paid_count = 0, current_end = NULL, created_at = ?6", id, url, String(sub.status ?? "created"), iso(nowMs));
    await reply({ type: "cta", body: w.pay, label: w.payLabel, url });
  } catch (e) {
    await botAudit(env.DB, "DAILY_SUB_FAILED", `conv:${convId}`, String(e).slice(0, 120));
    await reply(say(w.error));
  }
  return true;
}

// STOP DAILY: off, and the ₹49 autopay cancelled (what is paid stays paid; no refund is implied). True when it was on or waiting.
export async function stopDaily(env: Env, convId: number, nowMs = Date.now()): Promise<boolean> {
  const r = await dailyRow(env.DB, convId);
  if (!r || r.state === "off") return false;
  if (r.sub_id && r.sub_status && ["created", "authenticated", "active", "pending"].includes(r.sub_status)) {
    try {
      const c = await rzp(env).call("POST", `/subscriptions/${encodeURIComponent(r.sub_id)}/cancel`, { cancel_at_cycle_end: 0 });
      await upsert(env.DB, convId, "sub_status = ?3", String(c.status ?? "cancelled"));
    } catch (e) {
      await botAudit(env.DB, "DAILY_CANCEL_FAILED", `conv:${convId}`, String(e).slice(0, 120));
    }
  }
  await upsert(env.DB, convId, "state = 'off', stopped_at = ?3", iso(nowMs));
  await botAudit(env.DB, "DAILY_OFF", `conv:${convId}`, r.via ?? "");
  return true;
}

// A verified Razorpay subscription.* webhook for Daily (notes.app "daily"): the status, cycles paid and the period's end; the first paid
// cycle turns it on and says so (inside the window).
export async function applyDailyEvent(env: Env, raw: string, nowMs = Date.now()): Promise<"applied" | "ignored"> {
  let j: { event?: unknown; payload?: { subscription?: { entity?: Record<string, unknown> } } };
  try {
    j = JSON.parse(raw);
  } catch {
    return "ignored";
  }
  const s = j.payload?.subscription?.entity;
  if (!s || typeof s.id !== "string" || (s.notes as { app?: unknown } | null)?.app !== "daily") return "ignored";
  return applyDaily(env, s, nowMs);
}
async function applyDaily(env: Env, s: Record<string, unknown>, nowMs: number): Promise<"applied" | "ignored"> {
  const r = await env.DB.prepare("SELECT * FROM tarot_daily WHERE sub_id = ?1").bind(s.id).first<DailyRow>();
  if (!r) return "ignored";
  const paid = Number(s.paid_count ?? 0), status = String(s.status ?? "");
  const end = typeof s.current_end === "number" ? iso(s.current_end * 1000) : r.current_end;
  const turnOn = paid >= 1 && r.state === "pay";
  await env.DB.prepare("UPDATE tarot_daily SET sub_status = ?2, paid_count = MAX(paid_count, ?3), current_end = COALESCE(?4, current_end), state = CASE WHEN ?5 THEN 'on' ELSE state END, started_at = CASE WHEN ?5 THEN ?6 ELSE started_at END, updated_at = ?6 WHERE conversation_id = ?1")
    .bind(r.conversation_id, status, paid, end, turnOn ? 1 : 0, iso(nowMs)).run();
  if (paid > r.paid_count) await botAudit(env.DB, "DAILY_PAID", `conv:${r.conversation_id}`, `${s.id} cycles ${paid}`);
  if (turnOn) {
    const lang = (await env.DB.prepare("SELECT locale FROM conversations WHERE id = ?1").bind(r.conversation_id).first<{ locale: string | null }>())?.locale === "hi" ? "hi" : "en";
    await sendMessage(env, r.conversation_id, say(W[lang].on), `daily-on:${s.id}`).catch(() => undefined);
  }
  return "applied";
}

// ---------- the morning card ----------
// The person's card for the day: the same all day, different from yesterday's, from a hash of who they are and the date.
function hash(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function personalCard(seed: string, day: string): string {
  const pick = (d: string) => DECK[hash(`${seed}|${d}`) % DECK.length].id;
  const y = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const today = pick(day);
  return today === pick(y) ? DECK[(DECK.findIndex((c) => c.id === today) + 1) % DECK.length].id : today;
}
export async function morningOut(env: Env, convId: number, day: string): Promise<Out | null> {
  const p = await getProfile(env.DB, convId);
  const plan = dayPlan(day);
  if (!p || !plan) return null;
  const lang = await getLang(env.DB, convId);
  const w = W[lang];
  const card = DECK.find((c) => c.id === personalCard(`${convId}|${p.name}|${p.dob}`, day))!;
  const n = numerology(p, day).personalDay;
  const first = p.name.split(" ")[0];
  const link = `${base(env)}/tarot?ref=daily-${day}`;
  const body = [
    w.morning(first), w.yourCard(card.name), "", `${card.meaning} ${card.self}`, "", w.number(n, PERSONAL_DAY_TEXT[n] ?? PERSONAL_DAY_TEXT[n % 9 || 9]), w.moon(plan.phase),
    "", `_${card.ask}_`, "", `${w.full} ${link}`, "", w.foot,
  ].join("\n").slice(0, 1024);
  return { type: "buttons", image: cardImageUrl(env, card.id), body, buttons: [{ id: "daily_ty", title: w.thanks }, { id: "daily_stop", title: w.stop }] };
}

// A payment page opened in the last 3 days and not heard of: read it from Razorpay (in case a webhook was missed).
async function checkPending(env: Env, nowMs: number): Promise<void> {
  const rows = await env.DB.prepare("SELECT sub_id FROM tarot_daily WHERE state = 'pay' AND sub_id IS NOT NULL AND created_at > ?1 LIMIT 20").bind(iso(nowMs - 3 * 86_400_000)).all<{ sub_id: string }>();
  for (const r of rows.results) {
    const s = await rzp(env).call("GET", `/subscriptions/${encodeURIComponent(r.sub_id)}`).catch(() => null);
    if (s && typeof s.id === "string") await applyDaily(env, s, nowMs);
  }
}

// The 6:30 am job: each person with Daily on and still paid (or included), once a day, inside their window.
export async function sendDailyCards(env: Env, nowMs = Date.now()): Promise<{ sent: number; closed: number }> {
  if (!dailyOn(env)) return { sent: 0, closed: 0 };
  const day = istDay(nowMs);
  await checkPending(env, nowMs).catch(() => undefined);
  const rows = await env.DB.prepare("SELECT d.*, c.last_user_at AS lastUserAt FROM tarot_daily d JOIN conversations c ON c.id = d.conversation_id WHERE d.state = 'on' AND (d.last_day IS NULL OR d.last_day < ?1) LIMIT 500")
    .bind(day).all<DailyRow & { lastUserAt: string | null }>();
  let sent = 0, closed = 0;
  for (const r of rows.results) {
    if (!(paidUp(r, nowMs) || (await included(env, r.conversation_id, nowMs)))) {
      await upsert(env.DB, r.conversation_id, "state = 'off', stopped_at = ?3", iso(nowMs)); // the plan or the autopay has ended
      continue;
    }
    await env.DB.prepare("UPDATE tarot_daily SET last_day = ?2 WHERE conversation_id = ?1").bind(r.conversation_id, day).run();
    if (!r.lastUserAt || nowMs - Date.parse(r.lastUserAt) >= config.windowHours * 3_600_000) {
      closed++; // the daily_card template is not approved yet (docs/TEMPLATES.md §15): no card today
      continue;
    }
    const out = await morningOut(env, r.conversation_id, day);
    if (out && (await sendMessage(env, r.conversation_id, out, `daily:${day}:${r.conversation_id}`)) === "SENT") sent++;
  }
  if (rows.results.length) await botAudit(env.DB, "DAILY_SENT", `day:${day}`, `${sent} sent, ${closed} window closed`);
  return { sent, closed };
}

// For the owner's Channel posts page: counts only.
export async function dailyCounts(db: D1Database): Promise<{ on: number; paid: number; included: number }> {
  const r = await db.prepare("SELECT SUM(state = 'on') AS on_, SUM(state = 'on' AND via = 'paid') AS paid, SUM(state = 'on' AND via = 'plan') AS inc FROM tarot_daily").first<{ on_: number | null; paid: number | null; inc: number | null }>();
  return { on: r?.on_ ?? 0, paid: r?.paid ?? 0, included: r?.inc ?? 0 };
}
