// Ticket 96: Disha Dira Daily: ₹49 every 30 days by autopay (or free with the ₹111 plan), a person's own card at 6:30 am as a picture with
// their message, inside the 24-hour window. Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { runDailyJobs } from "../src/index";
import { personalCard, sendDailyCards } from "../src/tarot/daily";
import { saveProfile, tarotWipeStmts } from "../src/tarot/store";
import { rzpHeaders, subEvent } from "./razorpay";
import { Wa } from "./wa";

const w = new Wa();
const ORIGIN = "https://bot.example.test";
// 14 Jan 2027, 8 pm IST; the morning card goes at 6:30 am IST on the 15th.
const EVENING = Date.parse("2027-01-14T14:30:00Z");
const MORNING = Date.parse("2027-01-15T01:00:00Z");
beforeEach(async () => {
  await w.start();
  vi.setSystemTime(EVENING);
  w.tarotGame = "true";
  w.extra = { TAROT_CHANNEL: "true", TAROT_DAILY: "true" };
});
afterEach(() => w.stop());
const webhook = async (body: unknown) => {
  const raw = JSON.stringify(body);
  return app.request(`${ORIGIN}/pay/razorpay/webhook`, { method: "POST", body: raw, headers: { "Content-Type": "application/json", ...(await rzpHeaders(raw)) } }, w.env());
};
const convId = async (from: string) => (await w.conv(from)).id as number;
const withProfile = async (from: string) => saveProfile(w.db, await convId(from), { name: "Asha Kumari", dob: "1990-05-15", birthTime: null, tzMinutes: 330, birthPlace: null });
const daily = async (from: string) => w.db.prepare("SELECT * FROM tarot_daily WHERE conversation_id = ?1").bind(await convId(from)).first<Record<string, any>>();

describe("signing up", () => {
  it("asks for the details first when there is no profile", async () => {
    const from = await w.greeted();
    await w.typed(from, "DAILY");
    expect(w.last().interactive.type).toBe("cta_url");
    expect(w.last().interactive.body.text).toContain("tell us your name and birth date");
  });

  it("says the price and terms before anything is paid, opens the ₹49 autopay, and turns on when the first cycle is paid", async () => {
    const from = await w.greeted();
    await withProfile(from);
    await w.typed(from, "daily");
    const offer = w.last().interactive;
    expect(offer.body.text).toContain("₹49 every 30 days by autopay");
    expect(offer.body.text).toContain("send STOP DAILY any time");
    expect(offer.action.buttons.map((b: any) => b.reply.id)).toEqual(["daily_pay", "daily_no"]);
    await w.tap(from, "daily_pay");
    expect(w.last().interactive.type).toBe("cta_url");
    const url = w.last().interactive.action.parameters.url as string;
    const sub = url.split("/").pop()!;
    expect(w.fake.plans.at(-1)).toMatchObject({ period: "daily", interval: 30, amount: 4_900 });
    expect(w.fake.subs.get(sub)!.notes.app).toBe("daily");
    expect(await daily(from)).toMatchObject({ state: "pay", via: "paid", sub_id: sub });
    // A second tap within the hour gives the same page.
    await w.tap(from, "daily_pay");
    expect(w.last().interactive.action.parameters.url).toBe(url);
    expect(w.fake.subs.size).toBe(1);

    expect((await webhook(subEvent("subscription.charged", sub, { paidCount: 1, app: "daily" }))).status).toBe(200);
    expect(await daily(from)).toMatchObject({ state: "on", paid_count: 1 });
    expect(w.last().text.body).toContain("Your first card arrives tomorrow at 6:30 am");
    // Not a ₹111 tarot pass.
    expect(await w.count("SELECT COUNT(*) AS n FROM tarot_passes")).toBe(0);
  });

  it("is free with the ₹111 plan (a running pass)", async () => {
    const from = await w.greeted();
    await withProfile(from);
    await w.db.prepare("INSERT INTO tarot_passes (conversation_id, plan, starts_at, ends_at, source, created_at) VALUES (?1, 'sub30', '2027-01-01T00:00:00Z', '2027-02-01T00:00:00Z', 'razorpay', '2027-01-01T00:00:00Z')").bind(await convId(from)).run();
    await w.typed(from, "DAILY");
    expect(w.last().interactive.body.text).toContain("included in your tarot plan");
    await w.tap(from, "daily_free");
    expect(await daily(from)).toMatchObject({ state: "on", via: "plan" });
    expect(w.fake.subs.size).toBe(0);
  });
});

describe("the morning card", () => {
  async function onAndPaid() {
    const from = await w.greeted();
    await withProfile(from);
    await w.tap(from, "daily_pay");
    const sub = (w.last().interactive.action.parameters.url as string).split("/").pop()!;
    await webhook(subEvent("subscription.charged", sub, { paidCount: 1, app: "daily" }));
    w.fetchMock.mockClear();
    return { from, sub };
  }

  it("goes at 6:30 as the card's picture with their own words and two buttons, once a day", async () => {
    const { from } = await onAndPaid();
    vi.setSystemTime(MORNING);
    expect(await runDailyJobs(w.env(), MORNING)).toContain("daily-cards");
    const msg = w.sent().find((p) => p.to === from)!;
    const card = personalCard(`${await convId(from)}|Asha Kumari|1990-05-15`, "2027-01-15");
    expect(msg.interactive.header).toEqual({ type: "image", image: { link: `${ORIGIN}/tarot/card/${card}.jpg` } });
    expect(msg.interactive.body.text).toMatch(/^Good morning, Asha\.\nYour card today: \*/);
    expect(msg.interactive.body.text).toContain("Your day number is");
    expect(msg.interactive.body.text).toContain(`${ORIGIN}/tarot?ref=daily-2027-01-15`);
    expect(msg.interactive.action.buttons.map((b: any) => b.reply.id)).toEqual(["daily_ty", "daily_stop"]);
    expect(await sendDailyCards(w.env(), MORNING + 60_000)).toEqual({ sent: 0, closed: 0 });
  });

  it("is not sent when the 24-hour window has closed (no approved template yet)", async () => {
    await onAndPaid();
    const late = MORNING + 2 * 86_400_000;
    vi.setSystemTime(late);
    expect(await sendDailyCards(w.env(), late)).toEqual({ sent: 0, closed: 1 });
  });

  it("STOP DAILY cancels the autopay and stops the cards", async () => {
    const { from, sub } = await onAndPaid();
    await w.typed(from, "stop daily");
    expect(w.last().text.body).toContain("Disha Dira Daily is stopped");
    expect(w.fake.subs.get(sub)!.status).toBe("cancelled");
    expect(await daily(from)).toMatchObject({ state: "off" });
    expect(await sendDailyCards(w.env(), MORNING)).toEqual({ sent: 0, closed: 0 });
  });

  it("stops by itself when the plan ends, and with Delete my account", async () => {
    const from = await w.greeted();
    await withProfile(from);
    const id = await convId(from);
    await w.db.prepare("INSERT INTO tarot_daily (conversation_id, state, via, created_at, updated_at) VALUES (?1, 'on', 'plan', 'x', 'x')").bind(id).run();
    expect(await sendDailyCards(w.env(), MORNING)).toEqual({ sent: 0, closed: 0 });
    expect(await daily(from)).toMatchObject({ state: "off" });
    await w.db.prepare("UPDATE tarot_daily SET state = 'on' WHERE conversation_id = ?1").bind(id).run();
    await w.db.batch(tarotWipeStmts(w.db, id));
    expect(await daily(from)).toMatchObject({ state: "off" });
  });

  it("draws the same card all day, never yesterday's again, and spreads over the deck", () => {
    expect(personalCard("7|A|1990-01-01", "2027-03-01")).toBe(personalCard("7|A|1990-01-01", "2027-03-01"));
    const seen = new Set<string>();
    let prev = "";
    for (let i = 0; i < 365; i++) {
      const d = new Date(Date.parse("2027-01-01T00:00:00Z") + i * 86_400_000).toISOString().slice(0, 10);
      const c = personalCard("7|A|1990-01-01", d);
      expect(c).not.toBe(prev);
      prev = c;
      seen.add(c);
    }
    expect(seen.size).toBeGreaterThan(70);
  });
});
