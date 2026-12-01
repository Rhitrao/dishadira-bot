// Ticket 79: Gift a Karmic Clarity Call (src/gift.ts). The buyer pays ₹99 by a Razorpay link and gets a note to forward; the recipient sends
// "GIFT <code>" and books the call with no payment step. All people, numbers and codes are synthetic; Meta and Razorpay are fakes.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CODE_ALPHABET, GIFT_COPY, giftCodeIn, giftNumbers, newGiftCode, reconcileGifts, unusedGifts } from "../src/gift";
import { razorpay } from "../src/pay/razorpay";
import { iso } from "../src/slots";
import { NOW, Wa, type Json } from "./wa";

const w = new Wa();
beforeEach(async () => {
  await w.start();
  w.frontDoor = "true";
});
afterEach(() => w.stop());

const DAY = 86_400_000;
const rowIds = (p: Json): string[] => (p.interactive?.action?.sections ?? []).flatMap((s: Json) => s.rows.map((r: Json) => r.id));
const gift = (sql = "") => w.db.prepare(`SELECT * FROM gifts ${sql} ORDER BY id DESC LIMIT 1`).first<Json>();

// The buyer's whole flow, up to the paid gift; returns the buyer and the code from the forwarded note.
async function buy(name = "Asha") {
  const buyer = await w.greeted();
  await w.tap(buyer, "menu_pack");
  expect(rowIds(w.last())).toContain("gift_buy");
  await w.tapRow(buyer, "gift_buy");
  expect(w.last().text.body).toBe(GIFT_COPY.en.askName);
  await w.typed(buyer, name);
  const pay = w.last();
  expect(pay.interactive.type).toBe("cta_url");
  expect(pay.interactive.body.text).toContain(`a gift from ${name}`);
  const g = await gift();
  expect(g).toMatchObject({ state: "PENDING", amount_paise: 9900, from_name: name, code: null });
  expect(w.fake.posts("/payment_links").at(-1)!.body).toMatchObject({ description: "Disha Dira gift call", amount: 9900, reference_id: g.link_id });
  w.fake.markPaid(g.link_id, { paymentId: "pay_GIFTTEST1" });
  w.fetchMock.mockClear();
  expect(await reconcileGifts(w.env(), razorpay(w.env()), Date.now() + 4 * 60_000)).toBe(1);
  const paid = await gift();
  const [thanks, note] = w.texts();
  expect(thanks).toContain("your gift is paid");
  expect(note).toContain(`A 15-minute Karmic Clarity Call with Shantha Rao, a gift from ${name}.`);
  expect(note).toContain(`https://wa.me/916366199009?text=GIFT%20${paid.code}`);
  return { buyer, code: paid.code as string, id: paid.id as number };
}

describe("the code", () => {
  it("8 characters from an alphabet with no look-alikes; read from GIFT messages only", () => {
    expect(CODE_ALPHABET).toHaveLength(32);
    expect(CODE_ALPHABET).not.toMatch(/[01IO]/);
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const c = newGiftCode();
      expect(c).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
      seen.add(c);
    }
    expect(seen.size).toBe(2000);
    expect(giftCodeIn("GIFT AB3K7QXP")).toBe("AB3K7QXP");
    expect(giftCodeIn("gift ab3k-7qxp")).toBe("AB3K7QXP");
    expect(giftCodeIn("can I gift a call to my mother")).toBeNull();
    expect(giftCodeIn("GIFT")).toBeNull();
  });
});

describe("the buyer", () => {
  it("Sessions & packages → Gift a call → first name → ₹99 link (Disha Dira gift call) → paid once: thanks and a note to forward", async () => {
    const { id } = await buy();
    // a second status read or webhook changes nothing
    w.fetchMock.mockClear();
    expect(await reconcileGifts(w.env(), razorpay(w.env()), Date.now() + 10 * 60_000)).toBe(0);
    expect(w.sent()).toHaveLength(0);
    const g = await gift(`WHERE id = ${id}`);
    expect(Date.parse(g.expires_at) - Date.parse(g.paid_at)).toBe(90 * DAY);
  });

  it("no gift row while KARMIC_FRONT_DOOR is off", async () => {
    w.frontDoor = undefined;
    const buyer = await w.greeted();
    await w.tap(buyer, "menu_pack");
    expect(rowIds(w.last())).not.toContain("gift_buy");
  });

  it("a sentence instead of a name goes the usual way; an odd name is asked again", async () => {
    const buyer = await w.greeted();
    await w.tap(buyer, "menu_pack");
    await w.tapRow(buyer, "gift_buy");
    await w.typed(buyer, "123");
    expect(w.last().text.body).toBe(GIFT_COPY.en.badName);
    expect(await gift()).toBeNull();
  });

  it("an underpayment adds no code", async () => {
    const buyer = await w.greeted();
    await w.tap(buyer, "menu_pack");
    await w.tapRow(buyer, "gift_buy");
    await w.typed(buyer, "Asha");
    const g = await gift();
    w.fake.markPaid(g.link_id, { amount: 5000 });
    await reconcileGifts(w.env(), razorpay(w.env()), Date.now() + 4 * 60_000);
    expect((await gift()).code).toBeNull();
    void buyer;
  });
});

describe("the recipient", () => {
  it("GIFT <code> as her first message: greeting, then after the language the welcome and the Clarity Call booking, booked with no payment link", async () => {
    const { code, id } = await buy();
    const her = w.newPhone();
    await w.typed(her, `GIFT ${code}`);
    await w.tap(her, "lang_en");
    expect(w.texts()).toContain(GIFT_COPY.en.welcome);
    expect((await gift(`WHERE id = ${id}`)).used_by).toBe((await w.conv(her)).id);
    // the age check, who it is for, a day, a time
    expect(w.last().interactive.action.buttons.map((b: Json) => b.reply.id)).toContain("age_yes");
    await w.tap(her, "age_yes");
    await w.tap(her, "who_HEALING_SELF");
    await w.tapRow(her, rowIds(w.last())[0]);
    const time = rowIds(w.last())[0];
    w.fetchMock.mockClear();
    await w.tapRow(her, time);
    expect(w.sent().some((p: Json) => p.interactive?.type === "cta_url")).toBe(false); // no payment step
    expect(w.texts().join(" ")).toContain("is booked");
    const conv = (await w.conv(her)).id;
    const intro = await w.db.prepare("SELECT id, state FROM intros WHERE conversation_id = ?1").bind(conv).first<Json>();
    expect(intro.state).toBe("PAID");
    const pay = await w.db.prepare("SELECT * FROM payments WHERE purpose = 'INTRO' AND target_id = ?1").bind(intro.id).first<Json>();
    expect(pay).toMatchObject({ state: "PAID", amount_paise: 9900, provider_payment_id: "pay_GIFTTEST1" });
    expect((await gift(`WHERE id = ${id}`)).intro_id).toBe(intro.id);
    expect(w.fake.posts("/payment_links")).toHaveLength(1); // only the buyer's link
  });

  it("later in a chat; the same code again (anyone): already used; a wrong code; an expired one", async () => {
    const { code, id } = await buy();
    const her = await w.greeted();
    await w.typed(her, `gift ${code.toLowerCase()}`);
    expect(w.texts()).toContain(GIFT_COPY.en.welcome);
    const other = await w.greeted();
    await w.typed(other, `GIFT ${code}`);
    expect(w.last().text.body).toBe(GIFT_COPY.en.used);
    await w.typed(other, "GIFT ZZZZ2222");
    expect(w.last().text.body).toBe(GIFT_COPY.en.unknown);
    // an expired gift
    const second = await buy("Meera");
    await w.db.prepare("UPDATE gifts SET expires_at = ?2 WHERE id = ?1").bind(second.id, iso(Date.now() - 1000)).run();
    await w.typed(other, `GIFT ${second.code}`);
    expect(w.last().text.body).toBe(GIFT_COPY.en.expired);
    expect((await gift(`WHERE id = ${second.id}`)).used_by).toBeNull();
    // the numbers on Payments: sold 2 this month, used 1, 1 expired and unused
    const n = await giftNumbers(w.db, iso(NOW - DAY), iso(NOW + DAY), Date.now());
    expect(n).toMatchObject({ sold: 2, soldPaise: 19800, used: 1, open: 0, expired: 1 });
    expect((await unusedGifts(w.db)).map((x) => x.fromName)).toEqual(["Meera"]);
    void id;
  });
});
