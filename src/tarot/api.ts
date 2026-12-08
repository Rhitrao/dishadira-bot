// Ticket 57: the tarot game's routes under /tarot. Off (a plain 404) unless TAROT_GAME is "true".
//   GET  /tarot                 the game (one page; the script and the card art come from this Worker only)
//   GET  /tarot/in?t=<token>    the bot's one-time login link: sets the session cookie and sends the person on to /tarot
//   GET  /tarot/app.js, /tarot/art/<id>.webp, /tarot/fonts/<file>
//   GET  /tarot/api/state       who is logged in, today's readings, the journal, the collection and the streak
//   POST /tarot/api/profile     the person's details (ticket 58); DELETE removes them
//   POST /tarot/api/start       shuffle and cut for today's daily card or reading (a theme, one of its spreads, a ready or own question)
//   POST /tarot/api/check       is a typed question one we can read for (not a crisis, a prediction of health or death, a spell)
//   POST /tarot/api/pick        the cards picked from the fan become the reading
//   GET  /tarot/api/story/<id>  "What this means for you": the reading in plain words (ticket 59)
//   GET  /tarot/api/voice/<id>?part=<n>  the same words read aloud, one short part (MP3; X-Parts = how many), or 404 when the voice is off
//   POST /tarot/api/note        the person's own note on a reading
//   POST /tarot/api/code/start  a WhatsApp login code for this device (ticket 60); /code/poll asks whether it has been sent yet
//   POST /tarot/api/account/delete  everything the game keeps about the person (ticket 60; the app stores require it)
//   POST /tarot/api/history/delete  the person's readings, notes and today's messages (ticket 61); details and collection stay
//   POST /tarot/api/tester-login    a tester's number and the TAROT_TESTER_PIN secret (ticket 61; off when the secret is unset)
//   POST /tarot/api/logout
// Ticket 61: the daily card and "Today's message" in each theme are always free; a person's first reading in each theme is free once; after
// that a theme reading needs a pass (tarot_passes; sold in a later ticket), and /api/start answers 402 "pass". Testers never need one.
// Posts must be JSON from this site (Origin checked; the cookie is SameSite=Lax), so another site cannot act for a logged-in person.
import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { config } from "../config";
import type { Env } from "../env";
import { FILES as FONT_FILES } from "../fonts";
import { istDay } from "../slots";
import { ART } from "./art";
import { channelOn } from "./channelpost";
import { todayPage } from "./channeltoday";
import { channelRef, countEvent as countChannel } from "./channelbot";
import { stopDaily } from "./daily";
import { APP_JS, pageHtml } from "./page";
import { MANIFEST, WEB_FILES } from "./web";
import { BY_ID, DECK } from "./deck";
import { razorpay } from "../pay/razorpay";
import { buyPass, checkOrder, fromApp, passesOn, planById, PLANS } from "./passes";
import { cancelSub, checkSub, countEvent, saveCancelReason, startSub, SUB, subView } from "./subs";
import { botAudit, detectSafety } from "../safety";
import { classifyWithoutAI, readingSafety } from "../gate";
import { insights, personalLines, type Insights } from "./profile";
import { aiStory, hasDevanagari, plainStory, SILENCE_MP3, tarotVoiceOn, voiceMp3, voiceParts } from "./story";
import { cardView, isSpread, isTheme, spreadFits, SPREADS, summarize, THEMES, type Drawn, type SpreadId, type ThemeId } from "./reading";
import {
  activePass, deleteHistory, markFreeUsed, pinLogin, testerNumbers, themeAccess, todayMessages, FREE_READINGS_PER_THEME,
  asEntry, deleteProfile, readingById, pollCode, startCode, tarotWipeStmts, endSession, finishReading, getProfile, history, isTester, journal, latest, newSession, parseProfile, redeemLogin, saveProfile,
  seenCards, sessionConv, setNote, startReading, streak, todayRows, SESSION_DAYS, type JournalEntry, getLang, setLang, learnAnswer, learnProgress, recentReadings, reportReading } from "./store";

type Ctx = Context<{ Bindings: Env }>;
export const COOKIE = "dd_tarot";
export const tarotOn = (env: Env | undefined) => env?.TAROT_GAME === "true";
export const TAROT_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

export const tarot = new Hono<{ Bindings: Env }>();

tarot.use("*", async (c, next) => {
  if (!tarotOn(c.env)) return c.text("Not found", 404);
  await next();
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("Referrer-Policy", "no-referrer");
  if (!c.res.headers.has("Content-Security-Policy")) c.res.headers.set("Content-Security-Policy", TAROT_CSP);
});

const waDigits = () => config.businessNumber.replace(/\D/g, "");

tarot.get("/", async (c) => {
  c.header("Cache-Control", "no-store");
  const ref = channelRef(c.req.query("ref")); // ticket 95: a visit from a channel post or /tarot/today, counted (no one's number)
  if (ref) await countChannel(c.env.DB, "link", ref);
  const today = channelOn(c.env) && !!(await todayPage(c.env)); // ticket 107: "See today's card first" before logging in
  return c.html(pageHtml(waDigits(), !!c.env.TAROT_TESTER_PIN, new URL(c.req.url).origin, Object.hasOwn(WEB_FILES, "welcome.mp3"), c.env.PAY_AFTER === "true", today));
});

// Ticket 94: today's channel post as a public page (no login), while TAROT_CHANNEL is "true".
tarot.get("/today", async (c) => {
  const page = channelOn(c.env) ? await todayPage(c.env) : null;
  if (!page) return c.text("Not found", 404);
  c.header("Cache-Control", "public, max-age=600");
  return c.html(page);
});

tarot.get("/app.js", () => new Response(APP_JS, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" } }));

tarot.get("/art/:file", (c) => {
  const m = /^([a-z]+\d{2})\.webp$/.exec(c.req.param("file") ?? "");
  const body = m ? ART[m[1]] : undefined;
  if (!body) return c.text("Not found", 404);
  return new Response(body, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } });
});

// Ticket 70: the web app's manifest, its icons and the link preview picture.
tarot.get("/manifest.webmanifest", () => new Response(MANIFEST, { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=86400" } }));
tarot.get("/web/:file", (c) => {
  if (c.req.param("file") === "silence.mp3") return new Response(SILENCE_MP3, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=604800" } }); // ticket 72
  const body = Object.hasOwn(WEB_FILES, c.req.param("file") ?? "") ? WEB_FILES[c.req.param("file")!] : undefined;
  if (!body) return c.text("Not found", 404);
  return new Response(body, { headers: { "Content-Type": c.req.param("file")!.endsWith(".mp3") ? "audio/mpeg" : c.req.param("file")!.endsWith(".jpg") ? "image/jpeg" : c.req.param("file")!.endsWith(".webp") ? "image/webp" : "image/png", "Cache-Control": "public, max-age=604800" } });
});

tarot.get("/fonts/:file", (c) => {
  const body = FONT_FILES[c.req.param("file") ?? ""];
  if (!body) return c.text("Not found", 404);
  return new Response(body, { headers: { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=31536000, immutable" } });
});

// The login link: once, within 15 minutes. A used or old link sends the person to the page, which offers a fresh one through WhatsApp.
tarot.get("/in", async (c) => {
  const conv = await redeemLogin(c.env.DB, c.req.query("t") ?? "");
  if (conv === null) return c.redirect("/tarot?link=old", 303);
  const sid = await newSession(c.env.DB, conv);
  setCookie(c, COOKIE, sid, { path: "/tarot", httpOnly: true, secure: true, sameSite: "Lax", maxAge: SESSION_DAYS * 86_400 });
  return c.redirect("/tarot", 303);
});

const who = (c: Ctx) => sessionConv(c.env.DB, getCookie(c, COOKIE));

const sameSite = (c: Ctx): boolean => {
  const origin = c.req.header("Origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(c.req.url).host;
  } catch {
    return false;
  }
};

async function body(c: Ctx): Promise<Record<string, unknown> | null> {
  if (!sameSite(c) || !(c.req.header("Content-Type") ?? "").startsWith("application/json")) return null;
  try {
    const b = await c.req.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// What the page shows for a finished reading: each card in its place, the general summary and the lines this person's profile and recent
// readings add (ticket 58).
function readingView(e: JournalEntry, ins: Insights | null, past: Drawn[]) {
  const s = SPREADS[e.spread];
  return {
    id: e.id,
    day: e.day,
    kind: e.kind,
    spreadId: e.spread,
    spread: s.label,
    theme: e.theme,
    question: e.question,
    custom: e.custom,
    note: e.note,
    cards: e.cards.map((d, i) => ({ position: s.positions[i].name, frame: s.positions[i].frame, x: s.positions[i].x, y: s.positions[i].y, cross: !!("cross" in s.positions[i] && s.positions[i].cross), ...cardView(d, e.theme) })),
    personal: personalLines(e.cards, ins, past),
    summary: summarize(e.cards),
  };
}

const themesView = () =>
  Object.fromEntries(
    Object.entries(THEMES).map(([k, t]) => [
      k,
      { label: t.label, blurb: t.blurb, questions: t.questions, spreads: t.spreads.map((id) => ({ id, label: SPREADS[id].label, blurb: SPREADS[id].blurb, count: SPREADS[id].positions.length, layout: SPREADS[id].positions.map((p) => ({ x: p.x, y: p.y, cross: "cross" in p })) })) },
    ]),
  );

async function profileInsights(c: Ctx, conv: number, now: number): Promise<{ profile: Awaited<ReturnType<typeof getProfile>>; ins: Insights | null }> {
  const profile = await getProfile(c.env.DB, conv);
  return { profile, ins: profile ? insights(profile, now, istDay(now)) : null };
}

tarot.get("/api/state", async (c) => {
  c.header("Cache-Control", "no-store");
  const conv = await who(c);
  if (conv === null) return c.json({ in: false });
  const now = Date.now();
  const { profile, ins } = await profileInsights(c, conv, now);
  const tester = await isTester(c.env.DB, conv, c.env.TAROT_TESTERS);
  const rows = await todayRows(c.env.DB, conv, istDay(now));
  const view = async (kind: "daily" | "spread") => {
    const r = latest(rows.filter((x) => x.done_at && x.cards), kind); // ticket 61: an open, unfinished reading does not hide the last one
    return r?.done_at && r.cards ? readingView(asEntry(r), ins, await history(c.env.DB, conv, r.id, now)) : null;
  };
  const days = await journal(c.env.DB, conv, now);
  const msgs = await todayMessages(c.env.DB, conv, now);
  const access = await themeAccess(c.env.DB, conv, tester, now);
  return c.json({
    in: true,
    tester,
    access,
    pass: tester ? null : await activePass(c.env.DB, conv, now),
    freePerTheme: FREE_READINGS_PER_THEME,
    // Ticket 62: what the passes screen may offer. Never a price or a buy button inside the app.
    passes: { on: passesOn(c.env) && !fromApp(c.req.header("User-Agent")), plans: PLANS.map((p) => ({ id: p.id, label: p.label, rupees: p.paise / 100, note: p.note })) },
    // Ticket 74: the one plan on sale (₹111 every 30 days, autopay until cancelled) and where this person stands with it.
    plan: { on: passesOn(c.env) && !fromApp(c.req.header("User-Agent")), rupees: SUB.paise / 100, days: SUB.days },
    sub: await subView(c.env.DB, conv, now),
    planReadings: await planReadings(c.env.DB, conv), // ticket 84: readings since the plan began, for "your month" on the plan screen
    lang: await getLang(c.env.DB, conv), // ticket 91
    messages: Object.fromEntries(Object.entries(msgs).map(([th, d]) => [th, cardView(d, th as ThemeId)])),
    day: istDay(now),
    profile,
    insights: ins && { firstName: ins.firstName, today: ins.today, arts: ins.arts },
    streak: await streak(c.env.DB, conv, now),
    seen: await seenCards(c.env.DB, conv),
    today: { daily: await view("daily"), spread: await view("spread") },
    journal: await Promise.all(days.map(async (j) => readingView(j, ins, await history(c.env.DB, conv, j.id, now)))),
    themes: themesView(),
  });
});

// Ticket 84: a card from the person's collection, opened: only a card they have already drawn.
tarot.get("/api/card/:id", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const id = c.req.param("id");
  const card = BY_ID.get(id);
  if (!card || !(await c.env.DB.prepare("SELECT 1 FROM tarot_seen WHERE conversation_id = ?1 AND card_id = ?2").bind(conv, id).first())) return c.json({ error: "none" }, 404);
  return c.json({ ok: true, card: { id: card.id, name: card.name, keywords: card.up, meaning: card.meaning, reversed: card.reversed, ask: card.ask } });
});
async function planReadings(db: D1Database, conv: number): Promise<number | null> {
  const s = await db.prepare("SELECT created_at FROM tarot_subs WHERE conversation_id = ?1 AND paid_count >= 1 ORDER BY id DESC LIMIT 1").bind(conv).first<{ created_at: string }>();
  if (!s) return null;
  const r = await db.prepare("SELECT COUNT(*) AS n FROM tarot_readings WHERE conversation_id = ?1 AND done_at IS NOT NULL AND done_at >= ?2").bind(conv, s.created_at).first<{ n: number }>();
  return r?.n ?? 0;
}

tarot.post("/api/profile", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b) return c.json({ error: "bad" }, 400);
  const p = parseProfile(b);
  if ("error" in p) return c.json({ error: p.error }, 400);
  await saveProfile(c.env.DB, conv, p);
  return c.json({ ok: true });
});

tarot.post("/api/profile/delete", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!(await body(c))) return c.json({ error: "bad" }, 400);
  await deleteProfile(c.env.DB, conv);
  return c.json({ ok: true });
});

// The person's own question: never a crisis, a prediction of health, death, pregnancy, exams or court, a spell, or abuse. Those get a kind
// message instead of a reading; a crisis gets the helpline.
function questionProblem(q: string): "crisis" | "predict" | "spell" | "bad" | null {
  if (detectSafety(q)) return "crisis";
  const rs = readingSafety(q);
  if (rs === "READING_PREDICT") return "predict";
  if (rs === "READING_SPELL") return "spell";
  if (classifyWithoutAI(q) !== "TO_CLASSIFIER") return "bad";
  return null;
}

// The question screen checks a typed question before the ritual starts.
tarot.post("/api/check", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || typeof b.own !== "string") return c.json({ error: "bad" }, 400);
  const q = b.own.replace(/\s+/g, " ").trim();
  if (q.length < 3 || q.length > 300) return c.json({ error: "length" }, 400);
  const problem = questionProblem(q);
  return problem ? c.json({ error: problem }, 422) : c.json({ ok: true });
});

tarot.post("/api/start", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || (b.kind !== "daily" && b.kind !== "spread")) return c.json({ error: "bad" }, 400);
  if (!(await getProfile(c.env.DB, conv))) return c.json({ error: "profile" }, 409);
  const pile = Number.isInteger(b.pile) ? (b.pile as number) : 0;
  const tester = await isTester(c.env.DB, conv, c.env.TAROT_TESTERS);
  if (b.kind === "daily") {
    const unlimited = tester;
    const res = await startReading(c.env.DB, conv, { kind: "daily", spread: "daily", theme: null, question: null, custom: false, pile }, unlimited);
    return res === "done" ? c.json({ error: "done" }, 409) : c.json({ ok: true, count: 1 });
  }
  if (!isTheme(b.theme) || !isSpread(b.spread) || !spreadFits(b.theme, b.spread)) return c.json({ error: "bad" }, 400);
  const theme: ThemeId = b.theme;
  const spread: SpreadId = b.spread;
  let question: string;
  let custom = false;
  if (typeof b.own === "string") {
    question = b.own.replace(/\s+/g, " ").trim();
    if (question.length < 3 || question.length > 300) return c.json({ error: "length" }, 400);
    const problem = questionProblem(question);
    if (problem) return c.json({ error: problem }, 422);
    custom = true;
  } else {
    const qi = Number(b.question);
    if (!Number.isInteger(qi) || qi < 0 || qi >= THEMES[theme].questions.length) return c.json({ error: "bad" }, 400);
    question = THEMES[theme].questions[qi];
  }
  const access = (await themeAccess(c.env.DB, conv, tester))[theme];
  if (access === "locked") return c.json({ error: "pass" }, 402);
  const res = await startReading(c.env.DB, conv, { kind: "spread", spread, theme, question, custom, pile }, true);
  if (res === "done") return c.json({ error: "done" }, 409);
  return c.json({ ok: true, count: SPREADS[spread].positions.length });
});

tarot.post("/api/pick", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || (b.kind !== "daily" && b.kind !== "spread")) return c.json({ error: "bad" }, 400);
  const now = Date.now();
  if (b.kind === "spread") {
    // A theme that is no longer free (a second tab used it up) cannot be finished without a pass.
    const open = latest(await todayRows(c.env.DB, conv, istDay(now)), "spread");
    const tester = await isTester(c.env.DB, conv, c.env.TAROT_TESTERS);
    if (open && !open.done_at && open.theme && isTheme(open.theme) && (await themeAccess(c.env.DB, conv, tester, now))[open.theme] === "locked") return c.json({ error: "pass" }, 402);
  }
  const res = await finishReading(c.env.DB, conv, b.kind, b.picks, now);
  if (!res) return c.json({ error: "bad" }, 400);
  if (res.row.kind === "spread" && res.row.theme && isTheme(res.row.theme)) await markFreeUsed(c.env.DB, conv, res.row.theme, now);
  const { ins } = await profileInsights(c, conv, now);
  return c.json({ ok: true, reading: readingView(asEntry(res.row), ins, await history(c.env.DB, conv, res.row.id, now)) });
});

async function storyFor(c: Ctx, conv: number, id: number): Promise<{ text: string; by: "ai" | "rules" } | null> {
  const e = await readingById(c.env.DB, conv, id);
  if (!e) return null;
  const now = Date.now();
  const { ins } = await profileInsights(c, conv, now);
  const past = await history(c.env.DB, conv, e.id, now);
  const recent = await recentReadings(c.env.DB, conv, e.id, now); // ticket 87: the reading remembers the last few
  const ai = await aiStory(c.env, c.env.DB, conv, e, ins, past, now, recent, await getLang(c.env.DB, conv)); // ticket 91: in Hindi if chosen
  return ai ? { text: ai, by: "ai" } : { text: plainStory(e, ins, past, recent), by: "rules" };
}

tarot.get("/api/story/:id", async (c) => {
  c.header("Cache-Control", "no-store");
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const s = await storyFor(c, conv, Number(c.req.param("id")));
  // Ticket 91: the server's voice speaks English only; a Hindi explanation is read by the phone's own Hindi voice.
  return s ? c.json({ ...s, voice: tarotVoiceOn(c.env) && !hasDevanagari(s.text), lang: hasDevanagari(s.text) ? "hi" : "en" }) : c.json({ error: "bad" }, 404);
});

// The voice is made once per reading and kept in the edge cache for a day; the person is checked before the cache is looked at.
tarot.get("/api/voice/:id", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!tarotVoiceOn(c.env)) return c.json({ error: "off" }, 404);
  const id = Number(c.req.param("id"));
  const part = Number(c.req.query("part") ?? "0");
  if (!Number.isInteger(id) || id < 1 || !Number.isInteger(part) || part < 0 || part > 11) return c.json({ error: "bad" }, 404);
  // Ticket 72: one short part at a time; X-Parts says how many there are.
  const key = new Request(`https://tarot-voice.internal/v2/${conv}/${id}/${part}`);
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : null;
  const hit = cache ? await cache.match(key) : undefined;
  if (hit) return new Response(hit.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=86400", "X-Parts": hit.headers.get("X-Parts") ?? "1" } });
  const s = await storyFor(c, conv, id);
  if (!s) return c.json({ error: "bad" }, 404);
  const parts = voiceParts(s.text);
  if (part >= parts.length) return c.json({ error: "bad" }, 404);
  const mp3 = await voiceMp3(c.env, parts[part]);
  if (!mp3) return c.json({ error: "voice" }, 503);
  const headers = { "Content-Type": "audio/mpeg", "X-Parts": String(parts.length) };
  if (cache) {
    const put = cache.put(key, new Response(mp3, { headers: { ...headers, "Cache-Control": "max-age=86400" } }));
    try {
      c.executionCtx.waitUntil(put);
    } catch {
      await put;
    }
  }
  return new Response(mp3, { headers: { ...headers, "Cache-Control": "private, max-age=86400" } });
});

tarot.post("/api/note", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || !Number.isInteger(b.id) || typeof b.note !== "string") return c.json({ error: "bad" }, 400);
  return (await setNote(c.env.DB, conv, b.id as number, b.note)) ? c.json({ ok: true }) : c.json({ error: "bad" }, 400);
});

// Ticket 60: logging in by sending "TAROT <code>" on WhatsApp. The device keeps the secret; the code alone cannot log anyone in.
tarot.post("/api/code/start", async (c) => {
  if (!(await body(c))) return c.json({ error: "bad" }, 400);
  const r = await startCode(c.env.DB);
  if (!r) return c.json({ error: "busy" }, 429);
  return c.json({ code: r.code, secret: r.secret, wa: `https://wa.me/${waDigits()}?text=${encodeURIComponent(`TAROT ${r.code}`)}` });
});

tarot.post("/api/code/poll", async (c) => {
  const b = await body(c);
  if (!b || typeof b.code !== "string" || typeof b.secret !== "string") return c.json({ error: "bad" }, 400);
  const r = await pollCode(c.env.DB, b.code, b.secret);
  if (r === "waiting" || r === "expired") return c.json({ [r]: true });
  const sid = await newSession(c.env.DB, r);
  setCookie(c, COOKIE, sid, { path: "/tarot", httpOnly: true, secure: true, sameSite: "Lax", maxAge: SESSION_DAYS * 86_400 });
  return c.json({ ok: true });
});

tarot.post("/api/account/delete", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!(await body(c))) return c.json({ error: "bad" }, 400);
  await cancelSub(c.env, conv).catch(() => "error"); // ticket 74: no more charges after the account is gone
  await stopDaily(c.env, conv).catch(() => false); // ticket 96: and none for Disha Dira Daily
  await c.env.DB.batch(tarotWipeStmts(c.env.DB, conv));
  deleteCookie(c, COOKIE, { path: "/tarot", secure: true });
  return c.json({ ok: true });
});

// Ticket 74: the autopay plan (website only): start, check on return, cancel.
tarot.post("/api/sub/start", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!passesOn(c.env) || fromApp(c.req.header("User-Agent"))) return c.json({ error: "off" }, 404);
  if (!(await body(c))) return c.json({ error: "bad" }, 400);
  const r = await startSub(c.env, conv);
  if (r === "running") return c.json({ error: "running" }, 409);
  if (r === "limit") return c.json({ error: "limit" }, 429);
  if (r === "error") return c.json({ error: "pay" }, 502);
  return c.json({ ok: true, url: r.url });
});
tarot.post("/api/sub/check", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!(await body(c))) return c.json({ error: "bad" }, 400);
  return c.json(await checkSub(c.env, conv));
});
tarot.post("/api/sub/cancel", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!(await body(c))) return c.json({ error: "bad" }, 400);
  const r = await cancelSub(c.env, conv);
  if (r === "error") return c.json({ error: "pay" }, 502);
  return c.json({ ok: true, sub: await subView(c.env.DB, conv) });
});

// Ticket 91: explanations in English or Hindi (needs the profile; the cards' own words stay English for now).
tarot.post("/api/lang", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || (b.lang !== "en" && b.lang !== "hi")) return c.json({ error: "bad" }, 400);
  return (await setLang(c.env.DB, conv, b.lang)) ? c.json({ ok: true, lang: b.lang }) : c.json({ error: "profile" }, 409);
});

// Ticket 90: "Learn the cards": the whole card library (plain words, no art) and the person's own progress; one answer at a time.
tarot.get("/api/learn", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  c.header("Cache-Control", "no-store");
  return c.json({
    ok: true,
    today: istDay(Date.now()),
    cards: DECK.map((d) => ({ id: d.id, name: d.name, suit: d.suit, rank: d.rank, keywords: d.up, meaning: d.meaning, reversed: d.reversed, ask: d.ask })),
    progress: await learnProgress(c.env.DB, conv),
  });
});
tarot.post("/api/learn", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || typeof b.id !== "string" || !BY_ID.has(b.id) || typeof b.right !== "boolean") return c.json({ error: "bad" }, 400);
  return c.json({ ok: true, row: await learnAnswer(c.env.DB, conv, b.id, b.right) });
});

// Ticket 86: "Something feels wrong with this reading": the person's own reading, one of four reasons.
tarot.post("/api/report", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || typeof b.id !== "number" || typeof b.reason !== "string" || !(await reportReading(c.env.DB, conv, b.id, b.reason))) return c.json({ error: "bad" }, 400);
  return c.json({ ok: true });
});

// Ticket 83: why someone cancelled (optional, after cancelling), and the plan having been shown (a count per day, nothing about who).
tarot.post("/api/sub/reason", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || typeof b.reason !== "string") return c.json({ error: "bad" }, 400);
  const ok = await saveCancelReason(c.env.DB, conv, b.reason, typeof b.words === "string" ? b.words : "");
  return ok ? c.json({ ok: true }) : c.json({ error: "bad" }, 400);
});
tarot.post("/api/seen", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || typeof b.what !== "string" || !(await countEvent(c.env.DB, b.what))) return c.json({ error: "bad" }, 400);
  return c.json({ ok: true });
});

// Ticket 62: buying a pass (website only) and checking it after Razorpay sends the payer back. Ticket 74: no longer offered on the page.
tarot.post("/api/pass/buy", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!passesOn(c.env) || fromApp(c.req.header("User-Agent"))) return c.json({ error: "off" }, 404);
  const b = await body(c);
  const plan = planById(b?.plan);
  if (!b || !plan) return c.json({ error: "bad" }, 400);
  const r = await buyPass(c.env, razorpay(c.env), conv, plan.id);
  if (r === "limit") return c.json({ error: "limit" }, 429);
  if (r === "error") return c.json({ error: "pay" }, 502);
  return c.json({ ok: true, url: r.url, link: r.linkId });
});
tarot.post("/api/pass/check", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  const b = await body(c);
  if (!b || typeof b.link !== "string") return c.json({ error: "bad" }, 400);
  return c.json({ state: await checkOrder(c.env.DB, razorpay(c.env), conv, b.link, Date.now(), c.env) });
});

// Ticket 71: the page tells us when its own script breaks (a crash once hid behind "No connection"). No login needed and no personal
// data taken: the error's message (digit runs masked), the screen, a line number and whether it ran in the app; at most 50 a day are kept
// in the audit log as TAROT_PAGE_ERROR, and every one goes to the Worker's logs.
export const OOPS_PER_DAY = 50;
tarot.post("/api/oops", async (c) => {
  const b = await body(c);
  if (!b) return c.json({ error: "bad" }, 400);
  const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\d{5,}/g, "#").replace(/[\u0000-\u001f]/g, " ").slice(0, n) : "");
  const detail = JSON.stringify({ msg: clip(b.msg, 200), where: clip(b.where, 40), line: Number.isInteger(b.line) ? b.line : null, app: b.app === true });
  console.error("tarot-page-error", detail);
  const today = new Date().toISOString().slice(0, 10);
  const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'TAROT_PAGE_ERROR' AND at >= ?1").bind(today).first<{ n: number }>();
  if ((n?.n ?? 0) < OOPS_PER_DAY) await botAudit(c.env.DB, "TAROT_PAGE_ERROR", "page", detail);
  return c.json({ ok: true });
});

tarot.post("/api/history/delete", async (c) => {
  const conv = await who(c);
  if (conv === null) return c.json({ error: "login" }, 401);
  if (!(await body(c))) return c.json({ error: "bad" }, 400);
  await deleteHistory(c.env.DB, conv);
  return c.json({ ok: true });
});

// Ticket 61: testers on the test Worker log in with their number and a short PIN. Ticket 63: on live too, only with a PIN of 8 or more
// characters, for the store reviewers' number and the testers. Five wrong tries per number in 15 minutes, then a wait.
tarot.post("/api/tester-login", async (c) => {
  if (!c.env.TAROT_TESTER_PIN) return c.json({ error: "off" }, 404);
  const b = await body(c);
  if (!b || typeof b.phone !== "string" || typeof b.pin !== "string" || b.phone.length > 20 || b.pin.length > 20) return c.json({ error: "bad" }, 400);
  const r = await pinLogin(c.env.DB, b.phone, b.pin, testerNumbers(c.env.TAROT_TESTERS), c.env.TAROT_TESTER_PIN, Date.now(), c.env.PAYMENT_MODE === "live" ? 8 : 4);
  if (r === "wait") return c.json({ error: "wait" }, 429);
  if (r === "no") return c.json({ error: "no" }, 403);
  const sid = await newSession(c.env.DB, r);
  setCookie(c, COOKIE, sid, { path: "/tarot", httpOnly: true, secure: true, sameSite: "Lax", maxAge: SESSION_DAYS * 86_400 });
  return c.json({ ok: true });
});

tarot.post("/api/logout", async (c) => {
  if (!sameSite(c)) return c.json({ error: "bad" }, 400);
  await endSession(c.env.DB, getCookie(c, COOKIE));
  deleteCookie(c, COOKIE, { path: "/tarot", secure: true });
  return c.json({ ok: true });
});
