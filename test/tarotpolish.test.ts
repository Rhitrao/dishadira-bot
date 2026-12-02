// Tickets 82–85: the polish list (Rohit, 1 Dec 2026, 19:34: "get done with all the ones that are yours"). The first touch and the first
// reading, the ask at the right moment, the first week and day 30, and calm pieces everywhere. Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { linkCode, saveProfile, tarotWipeStmts } from "../src/tarot/store";
import { remindRenewals } from "../src/tarot/subs";
import { tarotFunnel } from "../src/tarot/report";
import { rzpHeaders, subEvent } from "./razorpay";
import { Wa } from "./wa";
import { APP_JS, pageHtml } from "../src/tarot/page";
import { plainStory } from "../src/tarot/story";
import type { Insights } from "../src/tarot/profile";

describe("first touch and first reading (ticket 82)", () => {
  it("opens with a face and one plain line, asks only name and birth date first, then goes straight to the first card", () => {
    for (const words of ["A quiet minute with the cards, just for you", "lotus big", "Add birth time and place (optional, makes it more exact)", "See my first card", "function firstCard()", "beginDaily()"]) expect(APP_JS).toContain(words);
    expect(APP_JS).not.toContain("See my path");
  });
  it("offers the reader's recorded welcome only once the recording is in the Worker", () => {
    expect(pageHtml("910000000000")).toContain('data-welcome=""');
    expect(pageHtml("910000000000", false, "", true)).toContain('data-welcome="1"');
    expect(APP_JS).toContain("/tarot/web/welcome.mp3");
  });
  it("speaks to the person by name from the first words", () => {
    const e = { id: 1, kind: "daily", spread: "daily", theme: null, question: "", day: "2026-12-01", cards: [{ id: "cups03", r: false }], note: null } as never;
    expect(plainStory(e, { firstName: "Asha" } as Insights, [])).toMatch(/^Asha, here is your card for today/);
    expect(plainStory(e, null, [])).toMatch(/^Here is your card for today/);
  });
});

// ---------- ticket 83: the ask at the right moment ----------

vi.setConfig({ testTimeout: 120_000 });
const w = new Wa();
const ORIGIN = "https://bot.example.test";
const env = () => ({ ...(w.env() as object), TAROT_GAME: "true", TAROT_PASSES: "true", PUBLIC_URL: ORIGIN }) as never;
const post = (path: string, body: unknown, cookie = "") =>
  app.request(`${ORIGIN}${path}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}) } }, env());
async function personIn(): Promise<{ id: number; cookie: string }> {
  const id = (await w.db.prepare("INSERT INTO conversations (wa_id) VALUES (?1)").bind(w.newPhone()).run()).meta.last_row_id;
  const r = (await (await post("/tarot/api/code/start", {})).json()) as { code: string; secret: string };
  await linkCode(w.db, r.code, id);
  const cookie = (await post("/tarot/api/code/poll", { code: r.code, secret: r.secret })).headers.get("Set-Cookie")!.split(";")[0];
  await saveProfile(w.db, id, { name: "Asha", dob: "1990-05-15", birthTime: null, tzMinutes: 330, birthPlace: null });
  return { id, cookie };
}
async function paying(): Promise<{ id: number; cookie: string; sub: string; end: number }> {
  const p = await personIn();
  const url = ((await (await post("/tarot/api/sub/start", {}, p.cookie)).json()) as { url: string }).url;
  const sub = url.split("/").pop()!;
  const end = Math.floor(Date.now() / 1000) + 2 * 86_400; // renews in two days
  const raw = JSON.stringify(subEvent("subscription.charged", sub, { paidCount: 1, currentEnd: end }));
  await app.request(`${ORIGIN}/pay/razorpay/webhook`, { method: "POST", body: raw, headers: { "Content-Type": "application/json", ...(await rzpHeaders(raw)) } }, env());
  return { ...p, sub, end };
}

describe("the ask (ticket 83)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  it("shows the plan only after a finished free reading, once a day, with outcomes first, plain terms and an equal Not now", () => {
    for (const words of ["function planNudge(r)", "showReading(reading, true)", "Would you like to keep going?", "What you get", "The terms, plainly", "Not now", "within one working day", "Within 3 days of your first payment, message us for a full refund", "Welcome in", "Manage or cancel"]) expect(APP_JS).toContain(words);
    for (const banned of ["Offer ends", "Only today", "Hurry", "Are you sure you want to lose", "No, I don't"]) expect(APP_JS).not.toContain(banned);
  });
  it("counts the plan being shown, takes an optional reason after cancelling, and shows both to the owner as counts", async () => {
    const p = await paying();
    expect((await post("/tarot/api/seen", { what: "plan_card" }, p.cookie)).status).toBe(200);
    expect((await post("/tarot/api/seen", { what: "plan_screen" }, p.cookie)).status).toBe(200);
    expect((await post("/tarot/api/seen", { what: "anything" }, p.cookie)).status).toBe(400);
    expect((await post("/tarot/api/sub/reason", { reason: "price" }, p.cookie)).status).toBe(400); // not cancelled yet
    expect((await post("/tarot/api/sub/cancel", {}, p.cookie)).status).toBe(200);
    expect((await post("/tarot/api/sub/reason", { reason: "nonsense" }, p.cookie)).status).toBe(400);
    expect((await post("/tarot/api/sub/reason", { reason: "unused", words: "  Busy\nmonth  " }, p.cookie)).status).toBe(200);
    expect(await w.db.prepare("SELECT cancel_reason AS r FROM tarot_subs WHERE conversation_id = ?1").bind(p.id).first()).toEqual({ r: "unused: Busy month" });
    const f = await tarotFunnel(w.db, "2000-01-01T00:00:00.000Z", "2999-01-01T00:00:00.000Z");
    expect(f).toEqual({ shown: 2, started: 1, renewals: 0, cancelled: 1, reasons: { unused: 1 } });
    await w.db.batch(tarotWipeStmts(w.db, p.id));
    expect(await w.db.prepare("SELECT cancel_reason AS r FROM tarot_subs WHERE conversation_id = ?1").bind(p.id).first()).toEqual({ r: null });
  });
  it("sends a calm renewal note three days ahead, once, inside the 24-hour window only", async () => {
    const a = await paying();
    const b = await paying();
    await w.db.prepare("UPDATE conversations SET last_user_at = ?2, locale = 'en' WHERE id = ?1").bind(a.id, new Date().toISOString()).run();
    await w.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(b.id, new Date(Date.now() - 25 * 3_600_000).toISOString()).run();
    const before = w.sent().length;
    expect(await remindRenewals(env())).toBe(1);
    const note = w.texts().slice(before).join("\n");
    expect(note).toContain("renews on");
    expect(note).toContain("₹111");
    expect(note).toContain("Cancel autopay");
    expect(note).toContain(`${ORIGIN}/tarot`);
    expect(await remindRenewals(env())).toBe(0); // once per cycle
  });
});

// ---------- ticket 84: the first week ----------
describe("the first week (ticket 84)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  it("opens a card from the collection only when the person has drawn it", async () => {
    const p = await personIn();
    const get = (path: string) => app.request(`${ORIGIN}${path}`, { headers: { Cookie: p.cookie } }, env());
    expect((await get("/tarot/api/card/cups03")).status).toBe(404);
    await w.db.prepare("INSERT INTO tarot_seen (conversation_id, card_id, first_at) VALUES (?1, 'cups03', ?2)").bind(p.id, new Date().toISOString()).run();
    const r = (await (await get("/tarot/api/card/cups03")).json()) as { card: Record<string, unknown> };
    expect(r.card).toMatchObject({ id: "cups03", name: "Three of Cups" });
    expect((await get("/tarot/api/card/nope")).status).toBe(404);
    expect((await app.request(`${ORIGIN}/tarot/api/card/cups03`, {}, env())).status).toBe(401);
  });
  it("counts readings since the plan began, and names the week's pattern without predicting", async () => {
    const p = await paying();
    const s = (await (await app.request(`${ORIGIN}/tarot/api/state`, { headers: { Cookie: p.cookie } }, env())).json()) as { planReadings: number | null };
    expect(s.planReadings).toBe(0);
    const q = await personIn();
    const t = (await (await app.request(`${ORIGIN}/tarot/api/state`, { headers: { Cookie: q.cookie } }, env())).json()) as { planReadings: number | null };
    expect(t.planReadings).toBe(null);
    for (const words of ["Your week in cards", "A pattern to notice, not a prediction", "function showCard(id)", "Since your plan began: "]) expect(APP_JS).toContain(words);
  });
});

// ---------- ticket 85: calm pieces everywhere ----------
describe("polish everywhere (ticket 85)", () => {
  it("has an About screen with the rules in plain words, larger text, and a person to reach when the page fails", () => {
    for (const words of ["function showAbout()", "What it will never do", "dishadirahealing@gmail.com", "Tele-MANAS on 14416", "Larger text: on", "html.big", "Still stuck? Message us on WhatsApp"]) expect(APP_JS + pageHtml("910000000000")).toContain(words);
    for (const banned of ["therapy", "therapist", "Angel Therapy", "Silva", "15+ years"]) expect(APP_JS.toLowerCase()).not.toContain(banned.toLowerCase());
  });
});

// ---------- ticket 86: promises, a reading that feels wrong, and a pause ----------
import { reportReading } from "../src/tarot/store";
import { tarotReports } from "../src/tarot/report";
describe("trust (ticket 86)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  it("keeps a report on the person's own finished reading only, shows the team the explanation without the name, and forgets it with the account", async () => {
    const p = await personIn();
    const q = await personIn();
    const add = async (conv: number, story: string) =>
      (await w.db.prepare("INSERT INTO tarot_readings (conversation_id, day, kind, n, spread, deck, cards, question, story, created_at, done_at) VALUES (?1, '2026-12-02', 'spread', 1, 'love3', '[]', ?2, 'A private question', ?3, ?4, ?4)")
        .bind(conv, JSON.stringify([{ id: "m17", r: false }, { id: "cups03", r: true }]), story, new Date().toISOString()).run()).meta.last_row_id as number;
    const mine = await add(p.id, "Asha, the Star asks you to rest.");
    const theirs = await add(q.id, "Someone else's reading.");
    expect((await post("/tarot/api/report", { id: theirs, reason: "unkind" }, p.cookie)).status).toBe(400);
    expect((await post("/tarot/api/report", { id: mine, reason: "rude" }, p.cookie)).status).toBe(400);
    expect((await post("/tarot/api/report", { id: mine, reason: "predicted" }, p.cookie)).status).toBe(200);
    expect(await reportReading(w.db, p.id, mine, "unkind")).toBe(true); // a change of mind replaces, never doubles
    const r = await tarotReports(w.db, "2000-01-01T00:00:00.000Z", "2999-01-01T00:00:00.000Z");
    expect(r).toEqual([{ at: expect.any(String), reason: "unkind", cards: "The Star, Three of Cups (upside down)", story: "…, the Star asks you to rest." }]);
    expect(JSON.stringify(r)).not.toContain("private question");
    await w.db.batch(tarotWipeStmts(w.db, p.id));
    expect(await tarotReports(w.db, "2000-01-01T00:00:00.000Z", "2999-01-01T00:00:00.000Z")).toEqual([]);
  });
  it("states its promises for anyone, pauses (never blocks) a fourth reading in one theme on one day, and links both", () => {
    for (const words of ["function showPromises()", "Our promises", "Reflection, never prediction", "no remedies, gemstones or pujas for sale", "#promises", "function showPause()", "Continue anyway", "tooMany(S.theme)", "Something feels wrong with this reading", "not your question"]) expect(APP_JS).toContain(words);
  });
});

// ---------- ticket 87: the reading remembers ----------
import { recentReadings } from "../src/tarot/store";
import { readingFacts } from "../src/tarot/story";
describe("reading memory (ticket 87)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  it("gives the last three finished readings of 14 days, newest first, and the explanation connects a returning card", async () => {
    const p = await personIn();
    let n = 0;
    const add = async (day: string, cards: unknown, q: string | null, done = true) =>
      (await w.db.prepare("INSERT INTO tarot_readings (conversation_id, day, kind, n, spread, theme, deck, cards, question, created_at, done_at) VALUES (?1, ?2, ?3, ?10, ?4, ?5, '[]', ?6, ?7, ?8, ?9)")
        .bind(p.id, day, q ? "spread" : "daily", q ? "love3" : "daily", q ? "love" : null, JSON.stringify(cards), q, new Date().toISOString(), done ? new Date().toISOString() : null, ++n).run()).meta.last_row_id as number;
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    await add("2026-01-01", [{ id: "m01", r: false }], null); // too old
    await add(today, [{ id: "m17", r: false }], null);
    await add(today, [{ id: "cups03", r: true }, { id: "m09", r: false }, { id: "m17", r: false }], "Will I feel closer to her?");
    await add(today, [{ id: "m02", r: false }], null, false); // not finished
    const now = await add(today, [{ id: "m17", r: false }], null);
    const recent = await recentReadings(w.db, p.id, now);
    expect(recent.map((r) => r.kind)).toEqual(["spread", "daily"]);
    const e = { id: now, kind: "daily", spread: "daily", theme: null, question: "", day: today, cards: [{ id: "m17", r: false }], note: null } as never;
    expect(plainStory(e, null, [], recent)).toMatch(/The Star also came to you on \d+ \w{3}\. When a card returns/);
    const facts = readingFacts(e, null, [], recent);
    expect(facts).toContain("Their recent readings");
    expect(facts).toMatch(/reading, asking "Will I feel closer to her\?": Three of Cups \(upside down\), The Hermit, The Star/);
  });
});

// ---------- ticket 88: a renewal that fails, and a review asked for once ----------
import { subView } from "../src/tarot/subs";
describe("billing trouble and the review ask (ticket 88)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  const hook = async (body: unknown) => {
    const raw = JSON.stringify(body);
    return app.request(`${ORIGIN}/pay/razorpay/webhook`, { method: "POST", body: raw, headers: { "Content-Type": "application/json", ...(await rzpHeaders(raw)) } }, env());
  };
  it("says a renewal is being retried, then that autopay stopped (with one WhatsApp note inside the window), and lets them start again", async () => {
    const p = await paying();
    await w.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(p.id, new Date().toISOString()).run();
    const past = Math.floor(Date.now() / 1000) - 3600;
    await hook(subEvent("subscription.pending", p.sub, { status: "pending", paidCount: 1, currentEnd: past }));
    expect(await subView(w.db, p.id)).toMatchObject({ state: "running", trouble: "retrying" });
    const before = w.texts().length;
    await hook(subEvent("subscription.halted", p.sub, { status: "halted", paidCount: 1, currentEnd: past }));
    await hook(subEvent("subscription.halted", p.sub, { status: "halted", paidCount: 1, currentEnd: past })); // a replay
    expect(await subView(w.db, p.id)).toEqual({ state: "none", until: null, trouble: "stopped" });
    const notes = w.texts().slice(before);
    expect(notes.length).toBe(1);
    expect(notes[0]).toContain("autopay has stopped");
    expect(notes[0]).toContain("Nothing more will be charged");
    const again = (await (await post("/tarot/api/sub/start", {}, p.cookie)).json()) as { url?: string };
    expect(again.url).toMatch(/^https:\/\/rzp\.io\//);
    for (const words of ["function troubleBox(sub)", "Your last renewal didn't go through", "Autopay has stopped"]) expect(APP_JS).toContain(words);
  });
  it("asks for a Play review only in the Android app, after three days of readings, once", () => {
    for (const words of ["function reviewAsk()", "play.google.com/store/apps/details?id=com.dishadira.tarot", "ddRate", "Object.keys(days).length < 3", "else if (fresh)"]) expect(APP_JS).toContain(words);
  });
});

// ---------- ticket 89: the ritual's sounds and a longer breath ----------
describe("ritual (ticket 89)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  it("serves a soft bell and shuffle, plays them unless turned off, and offers a minute of breathing", async () => {
    for (const f of ["bell.mp3", "shuffle.mp3"]) {
      const r = await app.request(`${ORIGIN}/tarot/web/${f}`, {}, env());
      expect(r.status).toBe(200);
      expect(r.headers.get("Content-Type")).toBe("audio/mpeg");
      expect((await r.arrayBuffer()).byteLength).toBeGreaterThan(3000);
    }
    for (const words of ['sound("shuffle")', 'sound("bell")', "Sounds: off", "ddSound", "function longBreath()", "Breathe with me for a minute", "Breath \" + i + \" of 5"]) expect(APP_JS).toContain(words);
  });
});

// ---------- ticket 90: learn the cards ----------
describe("learn the cards (ticket 90)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  it("gives all 78 cards and the person's own progress, moves a card up on a right answer and back on a wrong one, and forgets it with the account", async () => {
    const p = await personIn();
    const get = async () => (await (await app.request(`${ORIGIN}/tarot/api/learn`, { headers: { Cookie: p.cookie } }, env())).json()) as { cards: { id: string }[]; progress: Record<string, { box: number; due: string }>; today: string };
    const a = await get();
    expect(a.cards.length).toBe(78);
    expect(a.progress).toEqual({});
    expect((await post("/tarot/api/learn", { id: "m17", right: true }, p.cookie)).status).toBe(200);
    await post("/tarot/api/learn", { id: "m17", right: true }, p.cookie);
    const b = await get();
    expect(b.progress.m17.box).toBe(2);
    expect(b.progress.m17.due > b.today).toBe(true);
    await post("/tarot/api/learn", { id: "m17", right: false }, p.cookie);
    expect((await get()).progress.m17).toEqual({ box: 1, due: b.today });
    expect((await post("/tarot/api/learn", { id: "x99", right: true }, p.cookie)).status).toBe(400);
    expect((await post("/tarot/api/learn", { id: "m17" }, p.cookie)).status).toBe(400);
    expect((await app.request(`${ORIGIN}/tarot/api/learn`, {}, env())).status).toBe(401);
    await w.db.batch(tarotWipeStmts(w.db, p.id));
    expect(await w.count(`SELECT COUNT(*) AS n FROM tarot_learn WHERE conversation_id = ${p.id}`)).toBe(0);
  });
  it("has six lessons covering every card once, a quiz, review of what is due, and a certificate for the 22 great cards", () => {
    for (const words of ["var LESSONS = [", "function showLearn()", "function quiz(cards, lessonIdx)", "Which words belong to this card?", "to review today", "You know the 22 great cards", "function showCertificate()", "Start learning"]) expect(APP_JS).toContain(words);
    for (const banned of ["Major Arcana", "Minor Arcana", "court card"]) expect(APP_JS).not.toContain(banned);
  });
});

// ---------- ticket 91: Hindi ----------
describe("Hindi choice (ticket 91)", () => {
  beforeEach(() => w.start());
  afterEach(() => w.stop());
  it("keeps the language on the profile, says it in the state, needs a profile, and offers the choice in Your details", async () => {
    const p = await personIn();
    const st = async () => (await (await app.request(`${ORIGIN}/tarot/api/state`, { headers: { Cookie: p.cookie } }, env())).json()) as { lang: string };
    expect((await st()).lang).toBe("en");
    await post("/tarot/api/lang", { lang: "hi" }, p.cookie);
    expect((await st()).lang).toBe("hi");
    await w.db.prepare("DELETE FROM tarot_profiles WHERE conversation_id = ?1").bind(p.id).run();
    expect((await post("/tarot/api/lang", { lang: "en" }, p.cookie)).status).toBe(409);
    for (const words of ["रीडिंग हिंदी में", "Readings in English", "/^hi/i.test(v.lang)"]) expect(APP_JS).toContain(words);
  });
});
