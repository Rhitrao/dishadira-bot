// Ticket 80: "Can't take calls today" (src/daycancel.ts). All people and numbers are synthetic; Meta and Razorpay are fakes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsoleHarness, OWNER, PRAC, STAFF } from "./console-env"; // first: it loads the Worker, which mounts src/daycancel.ts
import { DAY_CANCEL_COPY, dayCancelChoice } from "../src/daycancel";
import { generateSlots, iso } from "../src/slots";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const MIN = 60_000;
const HOUR = 60 * MIN;
// Mon 2 Nov 2026, 10:00 am India time; the day's calls and sessions are this afternoon.
const NOW = Date.parse("2026-11-02T04:30:00Z");
const TODAY = "2026-11-02";
const h = new ConsoleHarness();
const waSent = (): Json[] =>
  (globalThis.fetch as unknown as { mock: { calls: [string, { method?: string; body?: string }][] } }).mock.calls
    .filter(([u, i]) => String(u).includes("graph.facebook.com") && i?.method === "POST")
    .map(([, i]) => JSON.parse(i.body ?? "{}"));
const clear = () => (globalThis.fetch as unknown as { mockClear: () => void }).mockClear();
const bodyOf = (p: Json) => p.text?.body ?? p.interactive?.body?.text;

beforeEach(() => h.start(NOW));
afterEach(() => h.stop());

let wa = 919500000000;
async function person(lastUserAt = NOW - HOUR) {
  const waId = String(++wa);
  const conv = (await h.db.prepare("INSERT INTO conversations (wa_id, display_name, locale, last_user_at, age_ok_at) VALUES (?1, 'Test Person', 'en', ?2, '2026-01-01T00:00:00Z')").bind(waId, iso(lastUserAt)).run()).meta.last_row_id;
  await h.db.prepare("INSERT INTO person_state (conversation_id) VALUES (?1)").bind(conv).run();
  return { conv, waId };
}
const prac = async () => (await h.member(PRAC))!.id;
async function call(hhmm: string, o: { lastUserAt?: number; rc?: number } = {}) {
  const p = await person(o.lastUserAt);
  const start = Date.parse(`${TODAY}T${hhmm}:00+05:30`);
  const slot = (await h.db.prepare("INSERT INTO slots (kind, start_utc, end_utc, owner_id, state) VALUES ('CALL', ?1, ?2, ?3, 'BOOKED')").bind(iso(start), iso(start + 15 * MIN), p.conv).run()).meta.last_row_id;
  const intro = (await h.db.prepare("INSERT INTO intros (conversation_id, slot_id, service, state, practitioner_id, reschedule_count) VALUES (?1, ?2, 'HEALING', ?3, ?4, ?5)").bind(p.conv, slot, o.rc ? "RESCHEDULED" : "PAID", await prac(), o.rc ?? 0).run()).meta.last_row_id;
  const pay = (await h.db.prepare("INSERT INTO payments (provider, purpose, target_id, provider_link_id, provider_payment_id, amount_paise, state, created_at) VALUES ('razorpay', 'INTRO', ?1, ?2, ?3, 9900, 'PAID', '2026-11-01T09:00:00Z')").bind(intro, `di-intro-${intro}`, `pay_DC${intro}`).run()).meta.last_row_id;
  return { ...p, intro, slot, pay };
}
async function session(hhmm: string, o: { credit?: boolean; moves?: number } = {}) {
  const p = await person();
  const start = Date.parse(`${TODAY}T${hhmm}:00+05:30`);
  const slot = (await h.db.prepare("INSERT INTO slots (kind, start_utc, end_utc, owner_id, state) VALUES ('SESSION', ?1, ?2, ?3, 'BOOKED')").bind(iso(start), iso(start + HOUR), p.conv).run()).meta.last_row_id;
  let pkg: number | null = null;
  if (o.credit) {
    pkg = (await h.db.prepare("INSERT INTO packages (conversation_id, size, price_paise, state) VALUES (?1, 10, 500000, 'PAID')").bind(p.conv).run()).meta.last_row_id;
    await h.db.prepare("INSERT INTO credits (package_id, delta, reason, at, by) VALUES (?1, 10, 'PURCHASE', '2026-10-01T00:00:00Z', 'system')").bind(pkg).run();
  }
  const sid = (
    await h.db.prepare("INSERT INTO sessions (conversation_id, slot_id, service, state, origin, practitioner_id, package_id, moves) VALUES (?1, ?2, 'HEALING', ?3, ?4, ?5, ?6, ?7)")
      .bind(p.conv, slot, o.credit ? "CREDIT_BOOKED" : "CONFIRMED", o.credit ? "CREDIT" : "SELF", await prac(), pkg, o.moves ?? 0).run()
  ).meta.last_row_id;
  if (o.credit) await h.db.prepare("INSERT INTO credits (package_id, delta, reason, session_id, at, by) VALUES (?1, -1, 'BOOK', ?2, '2026-10-02T00:00:00Z', 'customer')").bind(pkg, sid).run();
  else await h.db.prepare("INSERT INTO payments (provider, purpose, target_id, provider_link_id, provider_payment_id, amount_paise, state, created_at) VALUES ('razorpay', 'SESSION', ?1, ?2, ?3, 79900, 'PAID', '2026-11-01T09:00:00Z')").bind(sid, `di-s-${sid}`, `pay_DS${sid}`).run();
  return { ...p, sid, slot };
}
const confirm = async (day = TODAY, as = OWNER) => h.post("/app/day-cancel", { csrf: await h.tokenFor(as, `daycancel:${day}`), day }, as);
const row = (kind: string, id: number) => h.db.prepare("SELECT * FROM day_cancels WHERE kind = ?1 AND booking_id = ?2").bind(kind, id).first<Json>();
let tapN = 0;
const tap = async (conv: number, id: string) => {
  await h.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(conv, iso(Date.now())).run();
  return dayCancelChoice(h.env(), id, conv, `wamid.DC${++tapN}`);
};

describe("the console", () => {
  it("Today has the button for the owner and the practitioner, never staff; the confirm screen lists the day's bookings", async () => {
    const a = await call("14:00");
    const b = await call("15:00", { lastUserAt: NOW - 30 * HOUR });
    for (const who of [OWNER, PRAC]) expect(await (await h.get("/app", who)).text()).toContain(`/app/day-cancel?d=${TODAY}`);
    expect(await (await h.get("/app", STAFF)).text()).not.toContain("/app/day-cancel");
    expect((await h.get(`/app/day-cancel?d=${TODAY}`, STAFF)).status).toBe(403);
    expect((await confirm(TODAY, STAFF)).status).toBe(403);
    const page = await (await h.get(`/app/day-cancel?d=${TODAY}`)).text();
    expect(page).toContain("Gets the message");
    expect(page).toContain("WhatsApp window closed: call her");
    expect(page).toContain(a.waId.slice(-4));
    expect(page).toContain(b.waId.slice(-4));
    expect(waSent()).toHaveLength(0); // nothing goes before the confirm
    expect((await h.get("/app/day-cancel?d=2020-01-01")).status).toBe(400);
  });

  it("confirm: the kind message with [Pick a new time] [Refund instead]; a closed window is listed to call; the day is a day off; audited; once", async () => {
    const a = await call("14:00");
    const b = await call("15:00", { lastUserAt: NOW - 30 * HOUR });
    const s = await session("16:00");
    const res = await confirm();
    expect(res.headers.get("Location")).toBe(`/app/day-cancel?d=${TODAY}&done=1`);
    const sent = waSent();
    expect(sent.map((p) => p.to).sort()).toEqual([a.waId, s.waId].sort());
    const msg = sent.find((p) => p.to === a.waId);
    expect(bodyOf(msg)).toBe("Shantha Rao is unwell today and can't make your call. We're sorry. Pick a new time — it's free.");
    expect(msg.interactive.action.buttons.map((x: Json) => x.reply.title)).toEqual(["Pick a new time", "Refund instead"]);
    expect(bodyOf(sent.find((p) => p.to === s.waId))).toContain("can't make your session");
    expect((await row("CALL", a.intro)).state).toBe("TOLD");
    expect((await row("CALL", b.intro)).state).toBe("TO_CALL");
    expect(await h.count("SELECT COUNT(*) AS n FROM attention WHERE kind = 'DAY_CANCEL_CALL' AND resolved_at IS NULL")).toBe(1);
    expect(await h.count("SELECT COUNT(*) AS n FROM attention WHERE kind = 'HOLIDAY_BOOKINGS' AND resolved_at IS NULL")).toBe(0);
    expect(await h.setting(`holiday:${TODAY}`)).not.toBeNull();
    const audit = await h.audits("DAY_CANCELLED");
    expect(audit.map((x) => [x.target, x.detail])).toEqual([[`day:${TODAY}`, "2 told, 1 to call"]]);
    const done = await (await h.get(`/app/day-cancel?d=${TODAY}&done=1`)).text();
    expect(done).toContain("2 told on WhatsApp, 1 to call");
    clear();
    await confirm();
    expect(waSent()).toHaveLength(0);
  });
});

describe("her taps", () => {
  it("Pick a new time: the days (not the cancelled one), then the times; the call moves free, its one reschedule still unused", async () => {
    const a = await call("14:00");
    await confirm();
    const id = (await row("CALL", a.intro)).id;
    clear();
    await tap(a.conv, `dc_mv_${id}`);
    const days = waSent()[0].interactive.action.sections[0].rows.map((r: Json) => r.id);
    expect(days[0]).toMatch(new RegExp(`^dc_dy_${id}_`));
    expect(days.some((d: string) => d.endsWith(TODAY))).toBe(false);
    const ymd = days[0].split("_").at(-1);
    clear();
    await tap(a.conv, `dc_dy_${id}_${ymd}`);
    const time = waSent()[0].interactive.action.sections[0].rows[0].id as string;
    expect(time).toMatch(new RegExp(`^dc_tm_${id}_`));
    clear();
    await tap(a.conv, time);
    expect(bodyOf(waSent()[0])).toContain("Your call is now booked for");
    const intro = await h.db.prepare("SELECT state, reschedule_count AS rc, slot_id AS slot FROM intros WHERE id = ?1").bind(a.intro).first<Json>();
    expect(intro).toMatchObject({ state: "PAID", rc: 0 });
    expect(intro.slot).not.toBe(a.slot);
    expect((await h.db.prepare("SELECT state FROM slots WHERE id = ?1").bind(a.slot).first<Json>()).state).toBe("HELD");
    expect((await row("CALL", a.intro)).state).toBe("MOVED");
    clear();
    await tap(a.conv, `dc_rf_${id}`); // too late: already moved
    expect(bodyOf(waSent()[0])).toBe(DAY_CANCEL_COPY.en.gone);
  });

  it("a single session already moved once, starting within 3 hours, still moves free", async () => {
    vi.setSystemTime(Date.parse(`${TODAY}T15:30:00+05:30`));
    const s = await session("16:00", { moves: 1 });
    await confirm();
    const id = (await row("SESSION", s.sid)).id;
    const next = generateSlots("2026-11-03", "SESSION")[0].startUtc;
    clear();
    await tap(s.conv, `dc_tm_${id}_${next}`);
    expect(bodyOf(waSent()[0])).toContain("Your session is now on");
    const ses = await h.db.prepare("SELECT moves, slot_id AS slot FROM sessions WHERE id = ?1").bind(s.sid).first<Json>();
    expect(ses.moves).toBe(1);
    expect(ses.slot).not.toBe(s.slot);
  });

  it("Refund instead: the ₹99 call is cancelled by us and refunded in full; a package session goes back to the package", async () => {
    const a = await call("14:00");
    const k = await session("16:00", { credit: true });
    await confirm();
    clear();
    await tap(a.conv, `dc_rf_${(await row("CALL", a.intro)).id}`);
    expect(bodyOf(waSent()[0])).toBe(DAY_CANCEL_COPY.en.refunded("₹99"));
    expect((await h.db.prepare("SELECT state FROM intros WHERE id = ?1").bind(a.intro).first<Json>()).state).toBe("CANCELLED_BY_US");
    expect(await h.db.prepare("SELECT reason, state FROM refunds WHERE payment_id = ?1").bind(a.pay).first<Json>()).toMatchObject({ reason: "DAY_CANCELLED" });
    clear();
    await tap(k.conv, `dc_rf_${(await row("SESSION", k.sid)).id}`);
    expect(bodyOf(waSent()[0])).toBe(DAY_CANCEL_COPY.en.credit(10));
    // another chat's button does nothing
    clear();
    expect(await dayCancelChoice(h.env(), `dc_rf_${(await row("SESSION", k.sid)).id}`, a.conv, "wamid.X")).toBe(true);
    expect(waSent()).toHaveLength(0);
  });
});

describe("the words", () => {
  it("buttons fit; Hindi drafted", () => {
    for (const l of ["en", "hi"] as const) for (const b of [DAY_CANCEL_COPY[l].btnMove, DAY_CANCEL_COPY[l].btnRefund]) expect(b.length).toBeLessThanOrEqual(20);
    expect(DAY_CANCEL_COPY.hi.msg("आज", "call")).toContain("शांता राव जी");
  });
});
