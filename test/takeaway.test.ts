// Ticket 78: the takeaway after a Karmic Clarity Call, the day-3 check-in she agreed to, and forward to a friend (src/takeaway.ts).
// All people, numbers and links are synthetic; Meta and Razorpay are fakes, the clock is fixed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../src/config";
import { hasPhrase } from "../src/safety";
import { iso } from "../src/slots";
import { friendLink, inWorkingHours, TAKEAWAY_COPY, takeawayCheckins, takeawayChoice, takeawayText } from "../src/takeaway";
import { ConsoleHarness, OWNER, PRAC, STAFF } from "./console-env";
import { Wa } from "./wa";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
// Mon 2 Nov 2026: the call at 3:00 pm India time, marked done; the takeaway is written at 3:30 pm.
const CALL = Date.parse("2026-11-02T09:30:00Z");
const NOW = CALL + 30 * MIN;
const templates = config.templates as unknown as Record<string, { approved: boolean; hi: { approved: boolean } }>;
const after = config.afterCall as unknown as { googleReviewUrl: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const h = new ConsoleHarness();
const at = (ms: number) => vi.setSystemTime(ms);
const waSent = (): Json[] =>
  (globalThis.fetch as unknown as { mock: { calls: [string, { method?: string; body?: string }][] } }).mock.calls
    .filter(([u, i]) => String(u).includes("graph.facebook.com") && i?.method === "POST")
    .map(([, i]) => JSON.parse(i.body ?? "{}"));
const bodyOf = (p: Json) => p.text?.body ?? p.interactive?.body?.text;

let wa = 919600000000;
async function doneCall(o: { lastUserAt?: number; state?: string; locale?: string; mine?: boolean } = {}) {
  const waId = String(++wa);
  const prac = (await h.member(PRAC))!.id;
  const conv = (
    await h.db.prepare("INSERT INTO conversations (wa_id, display_name, locale, last_user_at, age_ok_at) VALUES (?1, 'Test Person', ?2, ?3, '2026-01-01T00:00:00Z')")
      .bind(waId, o.locale ?? "en", iso(o.lastUserAt ?? NOW - 10 * MIN)).run()
  ).meta.last_row_id;
  await h.db.prepare("INSERT INTO person_state (conversation_id) VALUES (?1)").bind(conv).run();
  const start = CALL + (conv % 4) * 15 * MIN;
  const slot = (await h.db.prepare("INSERT INTO slots (kind, start_utc, end_utc, owner_id, state) VALUES ('CALL', ?1, ?2, ?3, 'BOOKED')").bind(iso(start), iso(start + 15 * MIN), conv).run()).meta.last_row_id;
  const intro = (
    await h.db.prepare("INSERT INTO intros (conversation_id, slot_id, service, state, practitioner_id, topic) VALUES (?1, ?2, 'HEALING', ?3, ?4, 'HEAVY')")
      .bind(conv, slot, o.state ?? "CALLED_SESSION", o.mine === false ? null : prac).run()
  ).meta.last_row_id;
  return { conv, waId, intro };
}
const sendForm = async (intro: number, f: Record<string, string> = {}, as = OWNER) =>
  h.post(`/app/takeaway/${intro}`, { csrf: await h.tokenFor(as, `takeaway:${intro}`), back: `/app#b-intro-${intro}`, pattern: "Saying yes when you mean no", step: "Pause before one yes each day", suggest: "NONE", ...f }, as);
const row = (intro: number) => h.db.prepare("SELECT * FROM takeaways WHERE intro_id = ?1").bind(intro).first<Json>();

beforeEach(async () => {
  await h.start(NOW);
  h.vars = { KARMIC_FRONT_DOOR: "true" };
});
afterEach(async () => {
  for (const k of ["call_takeaway", "gentle_checkin"]) templates[k].approved = false;
  after.googleReviewUrl = "";
  await h.stop();
});

describe("the takeaway form", () => {
  it("on Today and the person page after a call that took place, for the owner and the call's practitioner, never staff", async () => {
    const a = await doneCall();
    for (const who of [OWNER, PRAC]) {
      expect(await (await h.get("/app", who)).text()).toContain(`action="/app/takeaway/${a.intro}"`);
      expect(await (await h.get(`/app/people/${a.conv}`, who)).text()).toContain(`action="/app/takeaway/${a.intro}"`);
    }
    expect(await (await h.get("/app", STAFF)).text()).not.toContain("/app/takeaway/");
    expect((await sendForm(a.intro, {}, STAFF)).status).toBe(403);
    // the form's words and the suggestion list (none, the ₹799 session)
    const page = await (await h.get("/app")).text();
    expect(page).toContain("The pattern, in one line");
    expect(page).toContain("One small step for this week");
    expect(page).toContain('<option value="single_session">Single session · 60 min · ₹799</option>');
  });

  it("not before the call is marked done, not for a call that was missed, not with KARMIC_FRONT_DOOR off, not after 7 days", async () => {
    const paid = await doneCall({ state: "PAID" });
    const missed = await doneCall({ state: "MISSED" });
    const page = await (await h.get("/app")).text();
    expect(page).not.toContain(`/app/takeaway/${paid.intro}"`);
    expect(page).not.toContain(`/app/takeaway/${missed.intro}"`);
    expect((await sendForm(missed.intro)).status).toBe(403);
    const a = await doneCall();
    h.vars = {};
    expect(await (await h.get("/app")).text()).not.toContain("/app/takeaway/");
    expect((await sendForm(a.intro)).status).toBe(403);
    h.vars = { KARMIC_FRONT_DOOR: "true" };
    at(NOW + 8 * DAY);
    expect(await (await h.get(`/app/people/${a.conv}`)).text()).not.toContain(`action="/app/takeaway/${a.intro}"`);
  });

  it("a practitioner only for her own calls; token and Origin are checked", async () => {
    const other = await doneCall({ mine: false });
    expect((await sendForm(other.intro, {}, PRAC)).status).toBe(403);
    const a = await doneCall();
    expect((await h.post(`/app/takeaway/${a.intro}`, { csrf: "wrong", pattern: "x", step: "y", suggest: "NONE" })).status).toBe(403);
    expect((await h.post(`/app/takeaway/${a.intro}`, { csrf: await h.tokenFor(OWNER, `takeaway:${a.intro}`), pattern: "x", step: "y", suggest: "NONE" }, OWNER, { origin: "https://evil.example" })).status).toBe(403);
    expect(await row(a.intro)).toBeNull();
  });

  it("both lines are needed, each at most 200 characters; an unknown suggestion is refused", async () => {
    const a = await doneCall();
    expect((await sendForm(a.intro, { step: "  " })).headers.get("Location")).toContain("tk=empty");
    expect((await sendForm(a.intro, { pattern: "x".repeat(201) })).headers.get("Location")).toContain("tk=long");
    expect((await sendForm(a.intro, { suggest: "nonsense" })).status).toBe(400);
    expect(await row(a.intro)).toBeNull();
  });
});

describe("sending it", () => {
  it("inside the window with a suggestion: the takeaway with [Book this] [Not now], then the check-in question; audited, the chat keeps a label", async () => {
    const a = await doneCall();
    const res = await sendForm(a.intro, { suggest: "single_session" });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe(`/app?tk=sent&tki=${a.intro}#b-intro-${a.intro}`);
    const [one, two] = waSent().filter((p) => p.to === a.waId);
    expect(bodyOf(one)).toBe(
      "From your call with Shantha Rao\n\nThe pattern: Saying yes when you mean no\nOne small step for this week: Pause before one yes each day\n\nSuggested next step: Single session (60 min, ₹799), a voice call by phone.",
    );
    const t = await row(a.intro);
    expect(one.interactive.action.buttons.map((b: Json) => [b.reply.id, b.reply.title])).toEqual([[`ta_book_${t.id}`, "Book this"], [`ta_not_${t.id}`, "Not now"]]);
    expect(bodyOf(two)).toBe(TAKEAWAY_COPY.en.checkinAsk);
    expect(two.interactive.action.buttons.map((b: Json) => b.reply.title)).toEqual(["Yes, check in on me", "No thanks"]);
    expect(t).toMatchObject({ state: "SENT", suggest: "single_session", suggest_paise: 79900, suggest_minutes: 60, pattern: "Saying yes when you mean no" });
    const audit = await h.audits("TAKEAWAY_SENT");
    expect(audit).toHaveLength(1);
    expect(audit[0].target).toBe(`intro:${a.intro}`);
    expect(JSON.stringify(audit)).not.toContain("Saying yes");
    // the chat history (which staff may read, and the gist reads) keeps a label, not the lines
    const bodies = (await h.db.prepare("SELECT body FROM messages WHERE conversation_id = ?1").bind(a.conv).all<{ body: string }>()).results.map((r) => r.body);
    expect(bodies.join(" ")).not.toContain("Saying yes");
    expect(bodies).toContain(TAKEAWAY_COPY.en.record);
    // the card now shows what was sent; a second send does nothing
    const page = await (await h.get(`/app/people/${a.conv}`)).text();
    expect(page).toContain("Takeaway sent");
    expect((await sendForm(a.intro)).headers.get("Location")).toContain("tk=done");
    expect(waSent()).toHaveLength(2);
  });

  it("with no suggestion: one message, the check-in buttons under it", async () => {
    const a = await doneCall();
    await sendForm(a.intro);
    const sent = waSent();
    expect(sent).toHaveLength(1);
    expect(bodyOf(sent[0])).toContain("One small step for this week: Pause before one yes each day\n\n" + TAKEAWAY_COPY.en.checkinAsk);
    expect(bodyOf(sent[0])).not.toContain("Suggested");
  });

  it("outside the window, template not approved: nothing sent, the card says so and shows the text, the team gets an item; Send now once she writes", async () => {
    const a = await doneCall({ lastUserAt: NOW - 30 * HOUR });
    expect((await sendForm(a.intro)).headers.get("Location")).toContain("tk=unsent");
    expect(waSent()).toHaveLength(0);
    expect((await row(a.intro)).state).toBe("UNSENT");
    expect(await h.count("SELECT COUNT(*) AS n FROM attention WHERE kind = 'TAKEAWAY_UNSENT' AND target = ?1 AND resolved_at IS NULL", `intro:${a.intro}`)).toBe(1);
    const page = await (await h.get("/app")).text();
    expect(page).toContain("isn&#39;t approved yet");
    expect(page).toContain("The pattern: Saying yes when you mean no");
    expect(await h.audits("TAKEAWAY_UNSENT")).toHaveLength(1);
    // she writes; the team sends it
    await h.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(a.conv, iso(NOW)).run();
    const res = await h.post(`/app/takeaway/${a.intro}/again`, { csrf: await h.tokenFor(OWNER, `takeaway-again:${a.intro}`), back: "/app" });
    expect(res.headers.get("Location")).toContain("tk=sent");
    expect(waSent()).toHaveLength(1);
    expect((await row(a.intro)).state).toBe("SENT");
    expect(await h.count("SELECT COUNT(*) AS n FROM attention WHERE kind = 'TAKEAWAY_UNSENT' AND resolved_at IS NULL")).toBe(0);
  });

  it("outside the window with call_takeaway approved: the template, its three lines and four Quick reply ids", async () => {
    templates.call_takeaway.approved = true;
    const a = await doneCall({ lastUserAt: NOW - 30 * HOUR });
    await sendForm(a.intro, { suggest: "single_session", pattern: "Line\none" });
    const [p] = waSent();
    const t = await row(a.intro);
    expect(p.template.name).toBe("call_takeaway");
    expect(p.template.components[0].parameters.map((x: Json) => x.text)).toEqual(["Line one", "Pause before one yes each day", "Suggested next step: Single session (60 min, ₹799), a voice call by phone."]);
    expect(p.template.components.slice(1).map((x: Json) => [x.sub_type, x.index, x.parameters[0].payload])).toEqual([
      ["quick_reply", "0", `ta_book_${t.id}`], ["quick_reply", "1", `ta_not_${t.id}`], ["quick_reply", "2", `ta_yes_${t.id}`], ["quick_reply", "3", `ta_no_${t.id}`],
    ]);
  });

  it("People → Remove their data deletes the takeaway, as the notes", async () => {
    const a = await doneCall();
    await sendForm(a.intro);
    await h.post(`/app/people/${a.conv}/remove-data`, { csrf: await h.tokenFor(OWNER, `people-remove:${a.conv}`), reason: "They asked by phone" });
    expect(await row(a.intro)).toBeNull();
  });
});

// A sent takeaway, ready for her taps.
async function sent(o: { suggest?: string; lastUserAt?: number; state?: string } = {}) {
  at(NOW);
  const a = await doneCall({ lastUserAt: o.lastUserAt, state: o.state });
  await sendForm(a.intro, { suggest: o.suggest ?? "NONE" });
  const t = await row(a.intro);
  (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
  return { ...a, id: t.id as number };
}
// A tap, as the webhook delivers it: her message opens the 24-hour window, and each has its own id.
let tapN = 0;
const tap = async (conv: number, id: string, _n = 0) => {
  await h.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(conv, iso(Date.now())).run();
  return takeawayChoice(h.env(), id, conv, `wamid.TAP${++tapN}`);
};

describe("her taps", () => {
  it("Yes, check in on me: once, with the day; No thanks: a kind line; another chat's button does nothing", async () => {
    const a = await sent();
    expect(await tap(a.conv, `ta_yes_${a.id}`)).toBe(true);
    expect(bodyOf(waSent()[0])).toBe(TAKEAWAY_COPY.en.checkinYes("Thu, 5 Nov"));
    expect((await row(a.intro)).checkin).toBe("YES");
    await tap(a.conv, `ta_no_${a.id}`, 2);
    expect((await row(a.intro)).checkin).toBe("YES");
    expect(waSent()).toHaveLength(1);
    const b = await sent();
    await tap(b.conv, `ta_no_${b.id}`);
    expect(bodyOf(waSent()[0])).toBe("Of course. Take good care.");
    expect(await tap(a.conv, `ta_yes_${b.id}`, 3)).toBe(true);
    expect((await row(b.intro)).checkin).toBe("NO");
  });

  it("Book this starts the suggested booking; Not now: one kind line", async () => {
    const a = await sent({ suggest: "single_session" });
    await tap(a.conv, `ta_book_${a.id}`);
    expect(waSent().length).toBeGreaterThan(0); // the session's own first step (Healing or Energy cleansing? / Who is it for?)
    expect(bodyOf(waSent()[0])).not.toBe(TAKEAWAY_COPY.en.notNow);
    (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
    await tap(a.conv, `ta_not_${a.id}`, 2);
    expect(bodyOf(waSent()[0])).toBe(TAKEAWAY_COPY.en.notNow);
  });
});

// Thu 5 Nov 2026 3:30 pm India time: three days after the yes.
describe("the day-3 check-in", () => {
  const yes = async (o: { lastUserAt?: number; state?: string } = {}) => {
    const a = await sent(o);
    await tap(a.conv, `ta_yes_${a.id}`);
    if (o.lastUserAt) await h.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(a.conv, iso(o.lastUserAt)).run();
    (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
    return a;
  };
  const run = (ms: number) => {
    at(ms);
    return takeawayCheckins(h.env(), ms);
  };

  it("three days later inside the working hours, inside the window: [It helped] [Not yet] [Talk to Shantha], once", async () => {
    const a = await yes();
    await h.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(a.conv, iso(NOW + 3 * DAY - HOUR)).run();
    expect(await run(NOW + 3 * DAY - 2 * MIN)).toBe(0);
    expect(await run(NOW + 3 * DAY)).toBe(1);
    const p = waSent()[0];
    expect(bodyOf(p)).toBe(TAKEAWAY_COPY.en.checkin);
    expect(p.interactive.action.buttons.map((b: Json) => [b.reply.id, b.reply.title])).toEqual([[`ta_ok_${a.id}`, "It helped"], [`ta_ny_${a.id}`, "Not yet"], [`ta_talk_${a.id}`, "Talk to Shantha"]]);
    expect(await run(NOW + 3 * DAY + 2 * HOUR)).toBe(0);
    expect(waSent()).toHaveLength(1);
  });

  it("outside the working hours it waits (night, Sunday, a day off)", async () => {
    expect(await inWorkingHours(h.db, Date.parse("2026-11-05T15:00:00Z"))).toBe(false); // 8:30 pm
    expect(await inWorkingHours(h.db, Date.parse("2026-11-08T10:00:00Z"))).toBe(false); // Sunday
    expect(await inWorkingHours(h.db, Date.parse("2026-11-05T10:00:00Z"))).toBe(true);
    await h.db.prepare("INSERT INTO settings (key, value) VALUES ('holiday:2026-11-05', '')").run();
    expect(await inWorkingHours(h.db, Date.parse("2026-11-05T10:00:00Z"))).toBe(false);
  });

  it("window closed and gentle_checkin not approved: skipped silently, no item, never tried again; approved: the template with its ids", async () => {
    const a = await yes({ lastUserAt: NOW - 10 * MIN });
    expect(await run(NOW + 3 * DAY)).toBe(0);
    expect(waSent()).toHaveLength(0);
    expect((await row(a.intro)).checkin_state).toBe("SKIPPED");
    expect(await h.count("SELECT COUNT(*) AS n FROM attention WHERE resolved_at IS NULL")).toBe(0);
    templates.gentle_checkin.approved = true;
    expect(await run(NOW + 3 * DAY + 4 * MIN)).toBe(0);
    const b = await yes();
    expect(await run(NOW + 3 * DAY + 6 * MIN)).toBe(1);
    const p = waSent()[0];
    expect(p.template.name).toBe("gentle_checkin");
    expect(p.template.components.map((x: Json) => x.parameters[0].payload)).toEqual([`ta_ok_${b.id}`, `ta_ny_${b.id}`, `ta_talk_${b.id}`]);
  });

  it("nothing without a yes, after No thanks, for a chat with the team, or once it is a week late", async () => {
    const none = await sent();
    const no = await sent();
    await tap(no.conv, `ta_no_${no.id}`);
    const team = await yes();
    await h.db.prepare("UPDATE conversations SET mode = 'HUMAN' WHERE id = ?1").bind(team.conv).run();
    templates.gentle_checkin.approved = true;
    expect(await run(NOW + 3 * DAY)).toBe(0);
    expect((await row(none.intro)).checkin_state).toBeNull();
    const late = await yes();
    expect(await run(NOW + 11 * DAY)).toBe(0);
    expect((await row(late.intro)).checkin_state).toBe("SKIPPED");
  });

  it("It helped: thank-you with the review link (a call that ended in Session), then the forward message with the friend's link; once", async () => {
    after.googleReviewUrl = "https://g.page/r/EXAMPLE/review";
    templates.gentle_checkin.approved = true;
    const a = await yes();
    await run(NOW + 3 * DAY);
    (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
    await tap(a.conv, `ta_ok_${a.id}`, 5);
    const [thanks, fwd] = waSent().map(bodyOf);
    expect(thanks).toBe(TAKEAWAY_COPY.en.helped("https://g.page/r/EXAMPLE/review"));
    expect(fwd).toContain("If a friend could use this, forward this message.");
    expect(fwd).toContain("https://wa.me/916366199009?text=Book%20a%20call%20%C2%B7%20friend");
    expect(decodeURIComponent(friendLink().split("text=")[1])).toBe("Book a call · friend");
    await tap(a.conv, `ta_ok_${a.id}`, 6);
    await tap(a.conv, `ta_ny_${a.id}`, 7);
    expect(waSent()).toHaveLength(2);
    expect((await row(a.intro)).reply).toBe("HELPED");
  });

  it("no review link after Not right fit; Not yet: a kind line and Book; Talk to Shantha: the call or the session", async () => {
    after.googleReviewUrl = "https://g.page/r/EXAMPLE/review";
    templates.gentle_checkin.approved = true;
    const nf = await yes({ state: "CALLED_NOT_FIT" });
    const ny = await yes();
    const tk = await yes();
    await run(NOW + 3 * DAY);
    (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
    await tap(nf.conv, `ta_ok_${nf.id}`, 8);
    expect(bodyOf(waSent()[0])).toBe(TAKEAWAY_COPY.en.helped(""));
    (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
    await tap(ny.conv, `ta_ny_${ny.id}`, 9);
    expect(bodyOf(waSent()[0])).toBe(TAKEAWAY_COPY.en.notYet);
    expect(waSent()[0].interactive.action.buttons.map((b: Json) => b.reply.id)).toEqual(["menu_book"]);
    (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
    await tap(tk.conv, `ta_talk_${tk.id}`, 10);
    expect(waSent()[0].interactive.action.buttons.map((b: Json) => [b.reply.id, b.reply.title])).toEqual([["book_call", "Book ₹99 call"], ["pk_single", "Book ₹799 session"]]);
  });
});

describe("the words", () => {
  it("buttons fit WhatsApp's 20 characters; no banned word; nothing pushy (English and Hindi)", () => {
    for (const lang of ["en", "hi"] as const) {
      const w = TAKEAWAY_COPY[lang];
      for (const b of [w.btnBookThis, w.btnNotNow, w.btnYes, w.btnNo, w.btnHelped, w.btnNotYet, w.btnTalk, w.btnBook, w.btnCall("₹99"), w.btnSession("₹799")]) expect(b.length).toBeLessThanOrEqual(20);
      const all = [w.head, w.checkinAsk, w.notNow, w.checkinYes("Thu, 5 Nov"), w.checkinNo, w.checkin, w.helped(""), w.notYet, w.talk, w.forward("LINK"), w.noSuggest].join(" ");
      expect(hasPhrase(all, [...config.ai.bannedWords, ...config.ai.karmicBannedWords]), lang).toBe(false);
      expect(all).not.toMatch(/hurry|last chance|only today|limited|expires|आखिरी मौका/i);
    }
    expect(takeawayText({ pattern: "P", step: "S", suggest: "NONE", suggestPaise: null, suggestMinutes: null }, "hi")).toBe("शांता राव जी के साथ आपकी कॉल से\n\nपैटर्न: P\nइस हफ़्ते का एक छोटा कदम: S");
  });
});

// The bot's own wiring: a template Quick reply's payload is the tap, and STOP stops the check-in for good.
describe("on WhatsApp", () => {
  const w = new Wa();
  beforeEach(async () => {
    await h.stop();
    await w.start();
    w.frontDoor = "true";
  });
  afterEach(async () => {
    await w.stop();
    await h.start(NOW); // the outer afterEach stops it again
  });
  const seed = async (from: string) => {
    const conv = (await w.conv(from)).id;
    const slot = (await w.db.prepare("INSERT INTO slots (kind, start_utc, end_utc, owner_id, state) VALUES ('CALL', '2026-10-01T09:30:00Z', '2026-10-01T09:45:00Z', ?1, 'BOOKED')").bind(conv).run()).meta.last_row_id;
    const intro = (await w.db.prepare("INSERT INTO intros (conversation_id, slot_id, service, state) VALUES (?1, ?2, 'HEALING', 'CALLED_SESSION')").bind(conv, slot).run()).meta.last_row_id;
    return (
      await w.db.prepare("INSERT INTO takeaways (intro_id, conversation_id, pattern, step, state, created_at, sent_at) VALUES (?1, ?2, 'P', 'S', 'SENT', '2026-10-01T10:00:00Z', '2026-10-01T10:00:00Z')").bind(intro, conv).run()
    ).meta.last_row_id;
  };

  it("a Quick reply on the call_takeaway template answers by its payload", async () => {
    const from = await w.greeted();
    const id = await seed(from);
    await w.post({ entry: [{ changes: [{ value: { contacts: [{ wa_id: from, profile: { name: "Test Person" } }], messages: [{ id: "wamid.QR1", from, timestamp: String(Math.floor(Date.now() / 1000)), type: "button", button: { payload: `ta_yes_${id}`, text: "Yes, check in on me" } }] } }] }] });
    expect((await w.db.prepare("SELECT checkin FROM takeaways WHERE id = ?1").bind(id).first<{ checkin: string }>())!.checkin).toBe("YES");
    expect(w.texts().at(-1)).toContain("We'll check in on");
  });

  it("STOP stops the check-in, and a later message doesn't bring it back", async () => {
    const from = await w.greeted();
    const id = await seed(from);
    await w.db.prepare("UPDATE takeaways SET checkin = 'YES', checkin_at = ?2 WHERE id = ?1").bind(id, iso(Date.now())).run();
    await w.typed(from, "STOP");
    await w.typed(from, "hi");
    expect((await w.db.prepare("SELECT checkin FROM takeaways WHERE id = ?1").bind(id).first<{ checkin: string }>())!.checkin).toBe("STOPPED");
  });
});
