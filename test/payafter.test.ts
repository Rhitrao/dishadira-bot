// Ticket 103: talk first, pay after (src/payafter.ts). With PAY_AFTER "true" the Karmic Clarity Call is booked at once; the ₹99 link goes
// out after the call. All people, numbers and links are synthetic; Meta and Razorpay are fakes.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { payAfterCopy } from "../src/copy";
import { applyDueOutcomes } from "../src/outcomes";
import { applyStatus, reconcile } from "../src/pay/apply";
import { razorpay } from "../src/pay/razorpay";
import { Wa, type Json } from "./wa";

const w = new Wa();
const MIN = 60_000;
beforeEach(async () => {
  await w.start();
  w.frontDoor = "true";
  w.extra = { PAY_AFTER: "true" };
});
afterEach(() => w.stop());

const rowIds = (p: Json): string[] => (p.interactive?.action?.sections ?? []).flatMap((s: Json) => s.rows.map((r: Json) => r.id));
const ctas = () => w.sent().filter((p: Json) => p.interactive?.type === "cta_url");
const intro = async (from: string) =>
  (await w.db.prepare("SELECT * FROM intros WHERE conversation_id = (SELECT id FROM conversations WHERE wa_id = ?1) ORDER BY id DESC LIMIT 1").bind(from).first<Json>())!;

// The Clarity Call's steps: age, who for, the first day, the first time.
async function book(from: string) {
  await w.tap(from, "book_call");
  await w.tap(from, "age_yes");
  await w.tap(from, "who_HEALING_SELF");
  await w.tapRow(from, rowIds(w.last())[0]);
  const time = rowIds(w.last())[0];
  w.fetchMock.mockClear();
  await w.tapRow(from, time);
}
// Amma's outcome tap, past its undo window, then the cron that applies it.
async function outcome(introId: number, value: string) {
  const slot = (await w.db.prepare("SELECT slot_id AS s FROM intros WHERE id = ?1").bind(introId).first<{ s: number }>())!.s;
  const t = Date.now();
  await w.db
    .prepare("INSERT INTO outcomes (intro_id, value, tapped_at, undo_until, slot_id) VALUES (?1, ?2, ?3, ?4, ?5)")
    .bind(introId, value, new Date(t).toISOString().slice(0, 19) + "Z", new Date(t + 10 * MIN).toISOString().slice(0, 19) + "Z", slot)
    .run();
  w.fetchMock.mockClear();
  await applyDueOutcomes(w.env(), razorpay(w.env()), t + 11 * MIN);
}

// Each test walks the whole booking through the webhook; on a slow machine that takes longer than the default 5 s.
describe("booking", { timeout: 30_000 }, () => {
  it("the time she picks is booked at once: no payment step, no payment row, and the confirmation says she pays after the call", async () => {
    const her = await w.greeted();
    await book(her);
    expect(ctas()).toHaveLength(0);
    const text = w.texts().join("\n");
    expect(text).toContain("Your Karmic Clarity Call is booked.");
    expect(text).toContain("There is nothing to pay now: after the call we'll send you a link to pay ₹99.");
    const i = await intro(her);
    expect(i).toMatchObject({ state: "PAID", pay_after: 1 });
    expect((await w.db.prepare("SELECT state, hold_until FROM slots WHERE id = ?1").bind(i.slot_id).first<Json>())).toMatchObject({ state: "BOOKED", hold_until: null });
    expect(await w.count(`SELECT COUNT(*) AS n FROM payments WHERE purpose = 'INTRO' AND target_id = ${i.id}`)).toBe(0);
    expect(w.fake.posts("/payment_links")).toHaveLength(0);
    // Book again while the call is ahead: told it is already booked, as for a paid call.
    w.fetchMock.mockClear();
    await w.tap(her, "book_call");
    expect(w.texts().join(" ")).toContain("already");
  });

  it("with PAY_AFTER off nothing changes: the time is held and the ₹99 payment step comes first", async () => {
    w.extra = {};
    const her = await w.greeted();
    await book(her);
    expect(ctas()).toHaveLength(1);
    expect((await intro(her)).state).toBe("HELD");
  });

  it("the bot's own words say pay after the call (how it works, the trust answer, the call's row)", () => {
    expect(payAfterCopy.en.faqAnswers.how_it_works).toContain("After the call, you pay ₹99 by a secure link.");
    expect(payAfterCopy.en.faqAnswers.refund).toMatch(/^You pay for the first call only after it/);
    expect(payAfterCopy.en.answerTrust).toContain("only after you've spoken with her");
    expect(payAfterCopy.en.rowIntroDesc.length).toBeLessThanOrEqual(72);
    expect(payAfterCopy.hi.rowIntroDesc.length).toBeLessThanOrEqual(72);
    expect(payAfterCopy.en.afterPayLabel("₹99").length).toBeLessThanOrEqual(20);
    expect([...payAfterCopy.hi.afterPayLabel("₹99")].length).toBeLessThanOrEqual(20);
    expect(payAfterCopy.hi.faqAnswers.refund).toMatch(/^पहली कॉल का भुगतान कॉल के बाद होता है/);
  });
});

describe("after the call", { timeout: 30_000 }, () => {
  it("Suggest a session: the ₹99 link (open 7 days), then the session options; paying it brings a thank-you and nothing else", async () => {
    const her = await w.greeted();
    await book(her);
    const i = await intro(her);
    await outcome(i.id, "SESSION");
    const link = ctas()[0];
    expect(link.interactive.body.text).toContain("Thank you for speaking with Shantha Rao today. Here is the link to pay ₹99 for the call");
    expect(link.interactive.action.parameters.display_text).toBe("Pay ₹99");
    const post = w.fake.posts("/payment_links").at(-1)!.body as Json;
    expect(post).toMatchObject({ amount: 9900, reference_id: `di-after-${i.id}` });
    expect(post.expire_by).toBeGreaterThan(Math.floor(Date.now() / 1000) + 6 * 86_400);
    expect(w.sent().length).toBeGreaterThan(1); // the session options follow the link
    const pay = (await w.db.prepare("SELECT * FROM payments WHERE provider_link_id = ?1").bind(`di-after-${i.id}`).first<Json>())!;
    expect(pay).toMatchObject({ state: "PENDING", purpose: "INTRO", target_id: i.id, amount_paise: 9900 });

    w.fake.markPaid(`di-after-${i.id}`, { paymentId: "pay_AFTER1" });
    w.fetchMock.mockClear();
    expect(await reconcile(w.env(), razorpay(w.env()), Date.now() + 60 * MIN)).toBe(1);
    expect(w.texts()).toEqual([payAfterCopy.en.afterPaidThanks]);
    expect((await w.db.prepare("SELECT state FROM payments WHERE id = ?1").bind(pay.id).first<Json>()).state).toBe("PAID");
    expect((await intro(her)).state).toBe("CALLED_SESSION");
    expect(await w.count("SELECT COUNT(*) AS n FROM attention WHERE kind LIKE 'PAID_%'")).toBe(0);
  });

  it("Not the right fit: nothing to pay, no link, no refund item", async () => {
    const her = await w.greeted();
    await book(her);
    const i = await intro(her);
    await outcome(i.id, "NOT_FIT");
    expect(w.texts()).toEqual([payAfterCopy.en.afterNotFit]);
    expect(w.fake.posts("/payment_links")).toHaveLength(0);
    expect(await w.count("SELECT COUNT(*) AS n FROM attention WHERE kind = 'NOT_FIT_NO_PAYMENT'")).toBe(0);
  });

  it("an after-call link that ends unpaid is the owner's item, never a message; and her next call is paid first", async () => {
    const her = await w.greeted();
    await book(her);
    const i = await intro(her);
    await outcome(i.id, "SESSION");
    w.fetchMock.mockClear();
    expect(await applyStatus(w.env(), razorpay(w.env()), { linkId: `di-after-${i.id}`, status: "EXPIRED", paidPaise: 0, currency: "INR" })).toBe("CLOSED");
    expect(w.sent()).toHaveLength(0);
    expect(await w.count(`SELECT COUNT(*) AS n FROM attention WHERE kind = 'AFTER_UNPAID' AND target = 'intro:${i.id}'`)).toBe(1);
    // A later booking: the usual pay-first step.
    await w.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE wa_id = ?1").bind(her, new Date().toISOString().slice(0, 19) + "Z").run();
    await book(her);
    expect(ctas()).toHaveLength(1);
    expect((await intro(her))).toMatchObject({ state: "HELD", pay_after: 0 });
  });

  it("a missed pay-after call is offered a new time, and her next booking is paid first", async () => {
    const her = await w.greeted();
    await book(her);
    const i = await intro(her);
    await outcome(i.id, "MISSED");
    expect(w.fake.posts("/payment_links")).toHaveLength(0);
    expect((await intro(her)).state).toBe("MISSED");
    await book(her);
    expect(ctas()).toHaveLength(1);
  });
});
