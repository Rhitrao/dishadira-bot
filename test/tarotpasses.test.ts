// Ticket 62: tarot passes bought on the website through a Razorpay payment link (test keys, a fake Razorpay). The link carries our own
// reference; the webhook, the page's check and the cron each add the pass once; passes add up; an underpayment adds nothing; the app never
// sells. Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { razorpay } from "../src/pay/razorpay";
import { applyTarotPay, buyPass, isTarotLink, MAX_ORDERS_PER_DAY, newLinkId, PLANS, reconcileTarot } from "../src/tarot/passes";
import { linkCode, saveProfile, themeAccess } from "../src/tarot/store";
import { APP_JS } from "../src/tarot/page";
import { closedEvent, paidEvent, rzpHeaders } from "./razorpay";
import { Wa } from "./wa";

vi.setConfig({ testTimeout: 120_000 });
const w = new Wa();
beforeEach(() => w.start());
afterEach(() => w.stop());
const ORIGIN = "https://bot.example.test";
const APP_UA = "Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile DishaDiraApp";
let extra: Record<string, string> = {};
beforeEach(() => (extra = {}));
const env = () => ({ ...(w.env() as object), TAROT_GAME: "true", TAROT_PASSES: "true", PUBLIC_URL: ORIGIN, ...extra }) as never;
const post = (path: string, body: unknown, cookie = "", ua = "") =>
  app.request(`${ORIGIN}${path}`, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", Origin: ORIGIN, ...(cookie ? { Cookie: cookie } : {}), ...(ua ? { "User-Agent": ua } : {}) } }, env());
const state = async (cookie: string, ua = "") => (await (await app.request(`${ORIGIN}/tarot/api/state`, { headers: { Cookie: cookie, ...(ua ? { "User-Agent": ua } : {}) } }, env())).json()) as Record<string, any>;
async function personIn(): Promise<{ id: number; cookie: string }> {
  const id = (await w.db.prepare("INSERT INTO conversations (wa_id) VALUES (?1)").bind(w.newPhone()).run()).meta.last_row_id;
  const r = (await (await post("/tarot/api/code/start", {})).json()) as { code: string; secret: string };
  await linkCode(w.db, r.code, id);
  const cookie = (await post("/tarot/api/code/poll", { code: r.code, secret: r.secret })).headers.get("Set-Cookie")!.split(";")[0];
  await saveProfile(w.db, id, { name: "Asha", dob: "1990-05-15", birthTime: null, tzMinutes: 330, birthPlace: null });
  return { id, cookie };
}
const webhook = async (body: unknown) => {
  const raw = JSON.stringify(body);
  return app.request(`${ORIGIN}/pay/razorpay/webhook`, { method: "POST", body: raw, headers: { "Content-Type": "application/json", ...(await rzpHeaders(raw)) } }, env());
};
const passes = (id: number) => w.db.prepare("SELECT plan, starts_at, ends_at, source, ref FROM tarot_passes WHERE conversation_id = ?1 ORDER BY id").bind(id).all<{ plan: string; starts_at: string; ends_at: string; source: string; ref: string }>().then((r) => r.results);

describe("plans and link ids", () => {
  it("get cheaper per day as they get longer, and link ids are ours", () => {
    const perDay = PLANS.map((p) => p.paise / p.days);
    for (let i = 1; i < perDay.length; i++) expect(perDay[i]).toBeLessThan(perDay[i - 1]);
    expect(PLANS.map((p) => p.paise / 100)).toEqual([11, 55, 111, 333]);
    const id = newLinkId();
    expect(isTarotLink(id)).toBe(true);
    expect(id.length).toBeLessThanOrEqual(40); // Razorpay's reference_id limit
    for (const bad of ["tp_short", "dd_abcdefghijklmnop", "tp_ABCDEFGHIJKLMNOP"]) expect(isTarotLink(bad), bad).toBe(false);
  });
});

describe("buying on the website", () => {
  it("makes a payment link that brings the payer back, and the webhook adds the pass once", async () => {
    const { id, cookie } = await personIn();
    const s = await state(cookie);
    expect(s.passes.on).toBe(true);
    expect(s.passes.plans.map((p: { rupees: number }) => p.rupees)).toEqual([11, 55, 111, 333]);
    const r = (await (await post("/tarot/api/pass/buy", { plan: "d33" }, cookie)).json()) as { url: string; link: string };
    expect(r.url).toMatch(/^https:\/\//);
    const sent = w.fake.posts("/payment_links").at(-1)!.body!;
    expect(sent).toMatchObject({ amount: 11_100, reference_id: r.link, callback_url: `${ORIGIN}/tarot?paid=${r.link}`, callback_method: "get" });
    // Razorpay's return address is a real page (not a 404).
    const back = await app.request(`${ORIGIN}/tarot?paid=${r.link}`, {}, env());
    expect(back.status).toBe(200);
    // The same plan again within 20 minutes reuses the link.
    expect(((await (await post("/tarot/api/pass/buy", { plan: "d33" }, cookie)).json()) as { link: string }).link).toBe(r.link);
    w.fake.markPaid(r.link);
    expect((await webhook(paidEvent(r.link, { amount: 11_100 }))).status).toBe(200);
    expect((await webhook(paidEvent(r.link, { amount: 11_100, paymentId: "pay_OTHER" }))).status).toBe(200); // a second delivery
    const ps = await passes(id);
    expect(ps).toHaveLength(1);
    expect(ps[0]).toMatchObject({ plan: "d33", source: "razorpay", ref: r.link });
    expect(Date.parse(ps[0].ends_at) - Date.parse(ps[0].starts_at)).toBe(33 * 86_400_000);
    expect(await themeAccess(w.db, id, false)).toEqual({ love: "pass", work: "pass", self: "pass" });
    expect(await (await post("/tarot/api/pass/check", { link: r.link }, cookie)).json()).toEqual({ state: "paid" });
  });
  it("finds the payment by itself when the payer comes back before the webhook", async () => {
    const { id, cookie } = await personIn();
    const r = (await (await post("/tarot/api/pass/buy", { plan: "d1" }, cookie)).json()) as { link: string };
    expect(await (await post("/tarot/api/pass/check", { link: r.link }, cookie)).json()).toEqual({ state: "waiting" });
    w.fake.markPaid(r.link);
    expect(await (await post("/tarot/api/pass/check", { link: r.link }, cookie)).json()).toEqual({ state: "paid" });
    expect(await passes(id)).toHaveLength(1);
    // Someone else's link tells them nothing.
    const other = await personIn();
    expect(await (await post("/tarot/api/pass/check", { link: r.link }, other.cookie)).json()).toEqual({ state: "unknown" });
  });
  it("adds a second pass after the first ends, and adds nothing for an underpayment or a closed link", async () => {
    const { id } = await personIn();
    const p = razorpay(env());
    const now = Date.now();
    const a = (await buyPass(env(), p, id, "d11", now)) as { linkId: string };
    const b = (await buyPass(env(), p, id, "d111", now)) as { linkId: string };
    const c = (await buyPass(env(), p, id, "d1", now)) as { linkId: string };
    const d = (await buyPass(env(), p, id, "d33", now)) as { linkId: string };
    expect(await applyTarotPay(w.db, { linkId: a.linkId, status: "PAID", paidPaise: 5_500, currency: "INR" }, now)).toBe("PASS");
    expect(await applyTarotPay(w.db, { linkId: b.linkId, status: "PAID", paidPaise: 33_300, currency: "INR" }, now)).toBe("PASS");
    const [first, second] = await passes(id);
    expect(second.starts_at).toBe(first.ends_at);
    expect(await applyTarotPay(w.db, { linkId: c.linkId, status: "PAID", paidPaise: 100, currency: "INR" }, now)).toBe("NOOP");
    expect((await webhook(closedEvent(d.linkId, "expired"))).status).toBe(200);
    expect(await passes(id)).toHaveLength(2);
    expect(await w.count(`SELECT COUNT(*) AS n FROM tarot_orders WHERE link_id = '${d.linkId}' AND state = 'FAILED'`)).toBe(1);
    expect(await w.count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'TAROT_PAY_MISMATCH'")).toBe(1);
  });
  it("is finished by the cron when nobody comes back and no webhook arrives", async () => {
    const { id } = await personIn();
    const now = Date.now();
    const r = (await buyPass(env(), razorpay(env()), id, "d11", now)) as { linkId: string };
    w.fake.markPaid(r.linkId);
    expect(await reconcileTarot(w.env() as never, razorpay(env()), now + 60_000)).toBe(0); // too soon
    expect(await reconcileTarot(w.env() as never, razorpay(env()), now + 4 * 60_000)).toBe(1);
    expect(await passes(id)).toHaveLength(1);
  });
  it("stops at six orders a day, and says so when Razorpay is down", async () => {
    const { id, cookie } = await personIn();
    w.fake.failLinkCreateOnce = true;
    expect((await post("/tarot/api/pass/buy", { plan: "d1" }, cookie)).status).toBe(502);
    const plans = ["d1", "d11", "d33", "d111"] as const;
    for (let i = 1; i < MAX_ORDERS_PER_DAY; i++) await w.db.prepare("INSERT INTO tarot_orders (conversation_id, plan, amount_paise, link_id, state, created_at) VALUES (?1, ?2, 100, ?3, 'FAILED', ?4)").bind(id, plans[i % 4], newLinkId(), new Date().toISOString()).run();
    expect((await post("/tarot/api/pass/buy", { plan: "d33" }, cookie)).status).toBe(429);
    expect((await post("/tarot/api/pass/buy", { plan: "d999" }, cookie)).status).toBe(400);
  });
});

describe("the thank-you on WhatsApp (ticket 68)", () => {
  it("goes once when the pass starts, only inside the 24-hour window", async () => {
    const { id, cookie } = await personIn();
    await w.db.prepare("UPDATE conversations SET last_user_at = ?2, locale = 'en' WHERE id = ?1").bind(id, new Date().toISOString()).run();
    const r = (await (await post("/tarot/api/pass/buy", { plan: "d33" }, cookie)).json()) as { link: string };
    w.fake.markPaid(r.link);
    const before = w.sent().length;
    expect((await webhook(paidEvent(r.link, { amount: 11_100 }))).status).toBe(200);
    expect((await webhook(paidEvent(r.link, { amount: 11_100, paymentId: "pay_AGAIN" }))).status).toBe(200);
    const notes = w.sent().slice(before);
    expect(notes).toHaveLength(1);
    expect(notes[0].text.body).toMatch(/^Thank you\. Your Disha Dira Tarot pass \(33 days\) is active until /);
    expect(notes[0].text.body).toContain(`${ORIGIN}/tarot`);
    // Outside the window: the pass still starts, and nothing is sent.
    const other = await personIn();
    await w.db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(other.id, new Date(Date.now() - 25 * 3_600_000).toISOString()).run();
    const r2 = (await (await post("/tarot/api/pass/buy", { plan: "d1" }, other.cookie)).json()) as { link: string };
    w.fake.markPaid(r2.link);
    const mid = w.sent().length;
    expect(await (await post("/tarot/api/pass/check", { link: r2.link }, other.cookie)).json()).toEqual({ state: "paid" });
    expect(w.sent().length).toBe(mid);
    expect(await w.count("SELECT COUNT(*) AS n FROM attention WHERE kind = 'OUTSIDE_WINDOW'")).toBe(0);
  });
});

describe("where passes are not sold", () => {
  it("not inside the app, and not while the flag is off; a pass bought on the website still counts in the app", async () => {
    const { id, cookie } = await personIn();
    expect((await state(cookie, APP_UA)).passes.on).toBe(false);
    expect((await post("/tarot/api/pass/buy", { plan: "d33" }, cookie, APP_UA)).status).toBe(404);
    await w.db.prepare("INSERT INTO tarot_passes (conversation_id, plan, starts_at, ends_at, source, created_at) VALUES (?1, 'd33', ?2, ?3, 'razorpay', ?2)").bind(id, new Date(Date.now() - 1000).toISOString(), new Date(Date.now() + 86_400_000).toISOString()).run();
    expect((await state(cookie, APP_UA)).access.love).toBe("pass");
    extra = { TAROT_PASSES: "false" };
    expect((await state(cookie)).passes.on).toBe(false);
    expect((await post("/tarot/api/pass/buy", { plan: "d33" }, cookie)).status).toBe(404);
    expect(APP_JS).toContain("DishaDiraApp");
    expect(APP_JS).toContain("this also ends your pass"); // ticket 67: deleting the account says the pass goes too
    expect(APP_JS).not.toMatch(/`|\$\{/);
  });
});
