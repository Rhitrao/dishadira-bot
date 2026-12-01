// Ticket 64: the tarot game on the owner's Payments screen: how many play, passes sold this month and their money, every paid pass, and
// "Give a tarot pass" (owner only, audited). Shown only while TAROT_GAME is on. Synthetic data only.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../src/index";
import { giftPass, tarotNumbers } from "../src/tarot/report";
import { monthRange } from "../src/payments";
import { ConsoleHarness, OWNER, PRAC, STAFF } from "./console-env";

const NOW = Date.parse("2026-12-10T08:00:00Z");
const h = new ConsoleHarness();
beforeEach(() => h.start(NOW));
afterEach(() => h.stop());
const decode = (t: string) => t.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const page = async (as = OWNER) => decode(await (await h.get("/app/payments", as)).text());

async function seed() {
  const conv = async (wa: string) => (await h.db.prepare("INSERT INTO conversations (wa_id, display_name) VALUES (?1, ?2)").bind(wa, "Chat Name").run()).meta.last_row_id as number;
  const a = await conv("919800001111");
  const b = await conv("919800002222");
  await h.db.prepare("INSERT INTO tarot_profiles (conversation_id, name, dob, tz_minutes, consent_at, updated_at) VALUES (?1, 'Asha Kumari', '1990-05-15', 330, ?2, ?2)").bind(a, "2026-12-01T00:00:00Z").run();
  const order = (c: number, plan: string, paise: number, state: string, at: string, pay: string | null) =>
    h.db.prepare("INSERT INTO tarot_orders (conversation_id, plan, amount_paise, link_id, state, payment_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)").bind(c, plan, paise, `tp_${Math.random().toString(36).slice(2, 18).padEnd(16, "0")}`, state, pay, at).run();
  await order(a, "d33", 11_100, "PAID", "2026-12-05T05:00:00Z", "pay_FAKE001");
  await order(b, "d1", 1_100, "PAID", "2026-12-06T05:00:00Z", "pay_FAKE002");
  await order(b, "d11", 5_500, "FAILED", "2026-12-06T06:00:00Z", null);
  await order(a, "d11", 5_500, "PAID", "2026-11-20T05:00:00Z", "pay_FAKE003"); // last month
  await h.db.prepare("INSERT INTO tarot_passes (conversation_id, plan, starts_at, ends_at, source, created_at) VALUES (?1, 'd33', ?2, ?3, 'razorpay', ?2)").bind(a, "2026-12-05T05:00:00Z", "2027-01-07T05:00:00Z").run();
  await h.db.prepare("INSERT INTO tarot_messages (conversation_id, day, theme, card_id, reversed, created_at) VALUES (?1, '2026-12-09', 'love', 'm17', 0, ?2)").bind(b, "2026-12-09T05:00:00Z").run();
  await h.db.prepare("INSERT INTO tarot_readings (conversation_id, day, kind, n, spread, deck, created_at, done_at) VALUES (?1, '2026-12-10', 'daily', 1, 'daily', '[]', ?2, ?2)").bind(a, "2026-12-10T05:00:00Z").run();
  return { a, b };
}

describe("the numbers", () => {
  it("count players, today's readings, running passes and this month's paid passes only", async () => {
    await seed();
    const [s, e] = monthRange("2026-12");
    expect(await tarotNumbers(h.db, s, e, NOW)).toEqual({ playersWeek: 2, readingsToday: 1, activePasses: 1, passesSold: 2, paidPaise: 12_200 });
  });
});

describe("the Payments screen", () => {
  it("shows the tarot section to the owner while the game is on, never readings or questions", async () => {
    await seed();
    expect(await page()).not.toContain("Tarot game");
    h.vars = { TAROT_GAME: "true" };
    const html = await page();
    expect(html).toContain("Tarot game");
    expect(html).toContain("Tarot payments this month (2)");
    expect(html).toContain("₹122");
    expect(html).toContain("Tarot pass, 33 days");
    expect(html).toContain("Asha");
    expect(html).toContain("https://dashboard.razorpay.com/app/payments/pay_FAKE001");
    expect(html).toContain("Give a tarot pass");
    expect((await h.get("/app/payments", PRAC)).status).not.toBe(200);
    expect((await h.get("/app/payments", STAFF)).status).not.toBe(200);
  });
  it("gives a pass to a chat by its number, after the running one, and records it", async () => {
    const { a } = await seed();
    h.vars = { TAROT_GAME: "true" };
    const csrf = await h.tokenFor(OWNER, "payments-tarot-gift");
    const res = await h.post("/app/payments/tarot-gift", { csrf, number: "98000 01111", plan: "d11", month: "2026-12" });
    expect(res.status).toBe(303);
    expect(res.headers.get("Location")).toBe("/app/payments?m=gifted&until=2027-01-18&month=2026-12");
    const gift = await h.db.prepare("SELECT starts_at, ends_at, source, ref FROM tarot_passes WHERE conversation_id = ?1 AND source = 'gift'").bind(a).first<Record<string, string>>();
    expect(gift).toMatchObject({ starts_at: "2027-01-07T05:00:00.000Z", source: "gift", ref: expect.stringMatching(/^member:\d+$/) });
    expect(await h.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'TAROT_PASS_GIVEN'").first<{ n: number }>()).toEqual({ n: 1 });
    expect(decode(await (await h.get("/app/payments?m=gifted&until=2027-01-18")).text())).toContain("Pass given. It runs until 2027-01-18.");
    const none = await h.post("/app/payments/tarot-gift", { csrf, number: "9000000000", plan: "d11" });
    expect(none.headers.get("Location")).toBe("/app/payments?m=noone");
    expect((await h.post("/app/payments/tarot-gift", { csrf: "nope", number: "9800001111", plan: "d11" })).status).toBe(403);
    expect((await h.post("/app/payments/tarot-gift", { csrf, number: "9800001111", plan: "d999" })).status).toBe(400);
  });
  it("a gift with no running pass starts now", async () => {
    const { b } = await seed();
    const r = await giftPass(h.db, b, "d1", 1, NOW);
    expect(r.endsAt).toBe(new Date(NOW + 86_400_000).toISOString());
  });
});
