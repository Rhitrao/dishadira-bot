// Ticket 108: "Just talk" (src/talk.ts). With JUST_TALK "true" the WhatsApp bot welcomes, then passes the chat to Shantha with a phone alert;
// no menu, no booking, no price, no call. All people, numbers and keys are synthetic; Meta and the push service are fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followUpsOn } from "../src/followup";
import { sendPushAlerts } from "../src/alerts";
import { iso } from "../src/slots";
import { TALK_WORDS, saysNothingYet, talkLang, talkReminders } from "../src/talk";
import { returnStaleHumans } from "../src/watch";
import { testKeys, testSubscription } from "./pushkit";
import { Wa, type Json } from "./wa";

const w = new Wa();
const HOUR = 3_600_000;
const EN = TALK_WORDS.en;
let keys: { VAPID_PUBLIC_KEY: string; VAPID_PRIVATE_KEY: string };

beforeEach(async () => {
  await w.start();
  keys ??= await testKeys();
  w.extra = { JUST_TALK: "true", ...keys };
  const base = w.fetchMock.getMockImplementation() as (u: string, i: never) => Promise<Response>;
  w.fetchMock.mockImplementation(async (u: string, i: never) => (String(u).includes("fcm.googleapis.com") ? new Response("", { status: 201 }) : base(u, i)));
  // Shantha (a practitioner) and the owner, each with a phone that takes alerts.
  for (const [email, role] of [["owner@example.test", "OWNER"], ["shantha@example.test", "PRACTITIONER"]]) {
    const id = (await w.db.prepare("INSERT INTO members (workspace_id, email, role, status) VALUES (1, ?1, ?2, 'active')").bind(email, role).run()).meta.last_row_id;
    const s = await testSubscription();
    await w.db.prepare("INSERT INTO push_subs (member_id, endpoint, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, s.endpoint, s.p256dh, s.auth, iso(Date.now())).run();
  }
});
afterEach(() => w.stop());

const alerts = () => w.db.prepare("SELECT kind, target, state FROM push_outbox ORDER BY id").all<Json>().then((r) => r.results);
const anyButtons = () => w.sent().some((p: Json) => p.type === "interactive");

describe("WhatsApp", { timeout: 30_000 }, () => {
  it("\"hi\" gets the welcome only: it says it is automated, asks what she'd like to share, and has no buttons, price or call", async () => {
    const her = w.newPhone();
    await w.typed(her, "hi");
    expect(w.texts()).toEqual([EN.welcome]);
    expect(anyButtons()).toBe(false);
    expect(EN.welcome).toContain("automated assistant");
    expect(Object.values(TALK_WORDS).flatMap((x) => Object.values(x)).join(" ")).not.toMatch(/₹|book|call|कॉल|बुक/i);
    expect((await w.conv(her)).mode).toBe("BOT");
    expect(await alerts()).toEqual([]);
  });

  it("her next message is passed to Shantha: HUMAN mode, one item, an email to the owner, an alert to both phones that names no one", async () => {
    const her = w.newPhone();
    await w.typed(her, "Book a call · web");
    expect(w.texts()).toEqual([EN.welcome]);
    expect((await w.conv(her)).source).toBe("web");
    w.fetchMock.mockClear();
    await w.typed(her, "My mother-in-law and I keep clashing and I feel stuck");
    expect(w.texts()).toEqual([EN.passed]);
    const c = await w.conv(her);
    expect(c.mode).toBe("HUMAN");
    expect(await w.count(`SELECT COUNT(*) AS n FROM attention WHERE kind = 'HUMAN_REQUEST' AND target = 'conv:${c.id}'`)).toBe(1);
    expect(w.emails.map((e) => e.subject)).toContain("Someone wrote to Shantha");
    const a = await alerts();
    expect(a).toHaveLength(2);
    expect(a.every((r: Json) => r.kind === "MESSAGE" && r.target.startsWith(`talk:${c.id}:`))).toBe(true);
    // More messages: nothing goes to her (not even "Got it"), and no more than one alert per chat in 10 minutes.
    w.fetchMock.mockClear();
    await w.typed(her, "Also my sleep is bad");
    await w.typed(her, "hi");
    expect(w.sent()).toHaveLength(0);
    expect(await alerts()).toHaveLength(2);
  });

  it("a first message that already says something is passed straight on, with the disclosure", async () => {
    const her = w.newPhone();
    await w.typed(her, "I lost my job last month and I can't stop worrying");
    expect(w.texts()).toEqual([EN.firstPassed]);
    expect((await w.conv(her)).mode).toBe("HUMAN");
  });

  it("a chat opened from an Instagram reply (\"Hi (ref: IG…)\") gets the welcome and shows Came from IG", async () => {
    const her = w.newPhone();
    await w.typed(her, "Hi (ref: IGK7Q2M)");
    expect(w.texts()).toEqual([EN.welcome]);
    expect((await w.conv(her)).source).toBe("IG");
  });

  it("Hindi: Devanagari gets the Hindi welcome and the chat is kept in Hindi", async () => {
    const her = w.newPhone();
    await w.typed(her, "नमस्ते");
    expect(w.texts()).toEqual([TALK_WORDS.hi.welcome]);
    expect((await w.conv(her)).locale).toBe("hi");
  });

  it("taps, \"book\", \"call me\" and a photo never start a booking; safety still comes first", async () => {
    const her = w.newPhone();
    await w.media(her, "image");
    expect(w.texts()).toEqual([EN.welcome]);
    w.fetchMock.mockClear();
    await w.tap(her, "book_call");
    expect(w.texts()).toEqual([EN.passed]);
    expect(anyButtons()).toBe(false);
    expect(await w.count("SELECT COUNT(*) AS n FROM slots WHERE state = 'HELD'")).toBe(0);
    const other = w.newPhone();
    await w.typed(other, "I want to end my life");
    expect(w.texts().join(" ")).toContain("14416");
    expect(w.texts()).not.toContain(EN.welcome);
  });

  it("the alert goes out with no name or words, opens her Inbox, and is skipped once someone from the team has replied", async () => {
    const her = w.newPhone();
    await w.typed(her, "I need to talk about my marriage, it is hard");
    const c = await w.conv(her);
    w.fetchMock.mockClear();
    expect(await sendPushAlerts(w.env())).toBe(2);
    expect(w.fetchMock.mock.calls.filter((x) => String(x[0]).includes("fcm.googleapis.com"))).toHaveLength(2);
    // A later message, then a reply from the team before the cron: that alert is skipped.
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await w.typed(her, "Are you there?");
    await w.db.prepare("INSERT INTO messages (conversation_id, direction, dedupe_key, kind, body, status, created_at) VALUES (?1, 'OUT', 'app-reply:x', 'text', 'Hello', 'SENT', ?2)").bind(c.id, iso(Date.now() + 1000)).run();
    vi.setSystemTime(Date.now() + 2000);
    expect(await sendPushAlerts(w.env())).toBe(0);
    expect((await alerts()).filter((r: Json) => r.state === "SKIPPED")).toHaveLength(2);
  });

  it("18 hours after her last message with no reply, one reminder; the chat never goes back to the bot", async () => {
    const her = w.newPhone();
    await w.typed(her, "Please help me understand why this keeps happening");
    const t0 = Date.now();
    expect(await talkReminders(w.env(), t0 + 10 * HOUR)).toBe(0);
    expect(await talkReminders(w.env(), t0 + 19 * HOUR)).toBe(2);
    expect(await talkReminders(w.env(), t0 + 19.5 * HOUR)).toBe(0); // one per message
    expect((await alerts()).filter((r: Json) => r.target.includes(":late:"))).toHaveLength(2);
    expect(await returnStaleHumans(w.env(), t0 + 30 * HOUR)).toBe(0);
    expect((await w.conv(her)).mode).toBe("HUMAN");
  });

  it("no automatic follow-ups ask anyone to book", async () => {
    expect(await followUpsOn(w.env())).toBe(false);
  });

  it("with JUST_TALK off nothing changes: the greeting and the language buttons", async () => {
    w.extra = {};
    await w.typed(w.newPhone(), "hi");
    expect(anyButtons()).toBe(true);
    expect(w.texts()).not.toContain(EN.welcome);
  });
});

describe("the rules", () => {
  it("what counts as saying nothing yet, and the language", () => {
    for (const t of [null, "hi", "Hello 🙏", "ok", "Book a call", "Hi Shantha ji"]) expect(saysNothingYet(t), String(t)).toBe(true);
    for (const t of ["I feel stuck in my marriage", "my son does not talk to me"]) expect(saysNothingYet(t), t).toBe(false);
    expect(talkLang("en", "namaste ji, baat karni hai", null)).toBe("hi");
    expect(talkLang("en", "hi", "webhi")).toBe("hi");
    expect(talkLang("en", "hello", "web")).toBe("en");
  });
});
