// Tickets 104 and 106: tarot readings with Shantha Rao (two catalogue services seeded by 0044), the word READING, and friend codes (₹100 off the
// first reading, counted for the owner). Synthetic data only.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import { loadPrices } from "../src/business";
import { friendCounts, friendDiscount, isFriendCode, isReadingWord } from "../src/tarot/readings";
import { serviceOf } from "../src/catalogue";
import { withoutLength } from "../src/booking";
import { newDb } from "./db";
import { paidEvent, rzpHeaders } from "./razorpay";
import { Wa, type Json } from "./wa";

const w = new Wa();
beforeEach(async () => {
  await w.start();
  w.newServices = "true"; // as on test and live
});
afterEach(async () => {
  await w.stop();
  const fresh = await newDb();
  await loadPrices({ DB: fresh.db });
  await fresh.close();
});
const bodyOf = (p: Json): string => p.text?.body ?? p.interactive?.body?.text ?? "";
const rowsOf = (p: Json): Json[] => (p.interactive?.action?.sections ?? []).flatMap((s: Json) => s.rows);
const sid = async () => (await w.db.prepare("SELECT id FROM sessions ORDER BY id DESC LIMIT 1").first<{ id: number }>())!.id;
const pay = async (link: string, amount: number) => {
  const raw = JSON.stringify(paidEvent(link, { amount }));
  return app.request("/pay/razorpay/webhook", { method: "POST", body: raw, headers: await rzpHeaders(raw) }, w.env());
};
async function book(from: string): Promise<number> {
  await w.tapRow(from, "cat_tarot_quick");
  const id = await sid();
  await w.tapRow(from, `sday_${id}_2026-10-06`);
  await w.tapRow(from, `sess_${id}_2026-10-06T09:00:00Z`);
  return (await w.fake.posts("/payment_links").at(-1)!.body!).amount as number;
}

describe("the readings", () => {
  it("the times message names the reading once, without its length twice (ticket 106)", async () => {
    const from = await w.greeted("en");
    await w.ageOk(from);
    await w.tapRow(from, "cat_tarot_quick");
    await w.tapRow(from, `sday_${await sid()}_2026-10-06`);
    const body = bodyOf(w.last());
    expect(body).toContain("for your Tarot reading. It is 15 minutes");
    expect(body).not.toContain("15 min.");
    expect(withoutLength("टैरो रीडिंग, 15 मिनट")).toBe("टैरो रीडिंग");
    expect(withoutLength("Karmic Clarity Call")).toBe("Karmic Clarity Call");
  });

  it("knows the words and the friend codes", () => {
    for (const t of ["READING", "tarot reading", "Special reading", "रीडिंग"]) expect(isReadingWord(t)).toBe(true);
    for (const t of ["I like reading books", "tarot", "card"]) expect(isReadingWord(t)).toBe(false);
    for (const c of ["FLATA", "fasha2", "F12"]) expect(isFriendCode(c)).toBe(true);
    for (const c of ["W2", "A3", "F1", "FB", "web", null]) expect(isFriendCode(c)).toBe(false);
  });

  it("READING lists the two readings, with the reflection line and the 18+ line, and never in the coaching Book list", async () => {
    const from = await w.greeted("en");
    await w.typed(from, "reading");
    const msg = w.last();
    expect(bodyOf(msg)).toContain("Tarot readings with Shantha Rao");
    expect(bodyOf(msg)).toContain("For reflection, not prediction");
    expect(bodyOf(msg)).toContain("18+");
    expect(bodyOf(msg)).not.toContain("₹100 off");
    expect(rowsOf(msg)).toEqual([
      { id: "cat_tarot_quick", title: "Tarot reading, 15 min", description: "15 min · ₹299 · voice call" },
      { id: "cat_tarot_full", title: "Tarot reading, 30 min", description: "30 min · ₹599 · voice call" },
    ]);
    await w.tap(from, "menu_book");
    expect(JSON.stringify(w.last())).not.toContain("cat_tarot_");
  });

  it("with a friend code the first reading is ₹100 off (₹199), the next one full price, and the owner sees the code", async () => {
    const from = await w.greeted("en");
    await w.typed(from, "READING · FLATA");
    expect(bodyOf(w.last())).toContain("Your friend's code takes ₹100 off your first reading.");
    await w.ageOk(from);
    expect(await book(from)).toBe(19_900);
    expect(w.last().interactive.action.parameters.display_text).toBe("Pay ₹199");
    // Ticket 106: the pay message says why it is ₹199.
    expect(bodyOf(w.last()).startsWith("Your friend's code takes ₹100 off: ₹299 becomes ₹199.\n\n")).toBe(true);
    const link = (await w.db.prepare("SELECT provider_link_id AS l FROM payments ORDER BY id DESC LIMIT 1").first<{ l: string }>())!.l;
    expect((await pay(link, 19_900)).status).toBe(200);
    expect(await w.db.prepare("SELECT state FROM sessions ORDER BY id DESC LIMIT 1").first()).toEqual({ state: "CONFIRMED" });
    expect(await friendCounts(w.db)).toEqual([{ code: "FLATA", came: 1, paid: 1 }]);
    // A second reading: full price.
    const conv = (await w.conv(from)).id as number;
    expect(await friendDiscount(w.db, conv, serviceOf("tarot_full"), "FLATA")).toBe(0);
  });

  it("no discount without a friend code, nor on a coaching session", async () => {
    const from = await w.greeted("en");
    await w.ageOk(from);
    expect(await book(from)).toBe(29_900);
    expect(bodyOf(w.last())).not.toContain("friend's code"); // ticket 106: no line without a discount
    const conv = (await w.conv(from)).id as number;
    expect(await friendDiscount(w.db, conv, serviceOf("single_session"), "FLATA")).toBe(0);
  });
});
