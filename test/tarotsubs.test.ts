// Ticket 74: the tarot game's one plan, ₹111 every 30 days by autopay until the person cancels. A fake Razorpay; synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { APP_JS } from "../src/tarot/page";
import { linkCode, saveProfile, themeAccess } from "../src/tarot/store";
import { applySub, reconcileSubs, SUB } from "../src/tarot/subs";
import { tarotNumbers } from "../src/tarot/report";
import { rzpHeaders, subEvent } from "./razorpay";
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
const subIdOf = (url: string) => url.split("/").pop()!;

describe("the plan", () => {
  it("is ₹111 every 30 days, said plainly before paying, with a one-tap cancel", async () => {
    const { cookie } = await personIn();
    const s = await state(cookie);
    expect(s.plan).toEqual({ on: true, rupees: 111, days: 30 });
    expect(s.sub).toEqual({ state: "none", until: null });
    for (const words of ["Renews automatically every ", "Cancel any time here, in one tap", "Your bank or UPI app tells you before each renewal", "Cancel autopay"]) expect(APP_JS).toContain(words);
  });
  it("starts a subscription on one plan made once, and the webhook opens every theme until the cycle ends", async () => {
    const { id, cookie } = await personIn();
    const a = (await (await post("/tarot/api/sub/start", {}, cookie)).json()) as { url: string };
    expect(a.url).toMatch(/^https:\/\/rzp\.io\//);
    expect(w.fake.plans).toEqual([expect.objectContaining({ period: "daily", interval: 30, amount: 11_100 })]);
    const sent = w.fake.posts("/subscriptions").at(-1)!.body!;
    expect(sent).toMatchObject({ total_count: SUB.totalCycles, quantity: 1, notes: { app: "tarot", conv: String(id) } });
    // The same person again within the hour: the same payment page, no second subscription.
    expect(((await (await post("/tarot/api/sub/start", {}, cookie)).json()) as { url: string }).url).toBe(a.url);
    expect(w.fake.subs.size).toBe(1);
    const sub = subIdOf(a.url);
    const end = Math.floor(Date.now() / 1000) + 30 * 86_400;
    expect((await webhook(subEvent("subscription.activated", sub, { paidCount: 0, status: "authenticated" }))).status).toBe(200);
    expect((await webhook(subEvent("subscription.charged", sub, { paidCount: 1, currentEnd: end }))).status).toBe(200);
    expect((await webhook(subEvent("subscription.charged", sub, { paidCount: 1, currentEnd: end }))).status).toBe(200); // a replay
    expect(await w.count(`SELECT COUNT(*) AS n FROM tarot_passes WHERE conversation_id = ${id}`)).toBe(1);
    expect(await themeAccess(w.db, id, false)).toEqual({ love: "pass", work: "pass", self: "pass" });
    const st = await state(cookie);
    expect(st.sub.state).toBe("running");
    expect(st.sub.until).toBe(new Date(end * 1000).toISOString());
    expect((await post("/tarot/api/sub/start", {}, cookie)).status).toBe(409); // already running
    // The next month's charge adds the next cycle; the owner's numbers count both.
    expect((await webhook(subEvent("subscription.charged", sub, { paidCount: 2, currentEnd: end + 30 * 86_400, paymentId: "pay_SECOND" }))).status).toBe(200);
    expect(await w.count(`SELECT COUNT(*) AS n FROM tarot_passes WHERE conversation_id = ${id}`)).toBe(2);
    const month = new Date().toISOString().slice(0, 7);
    const n = await tarotNumbers(w.db, `${month}-01T00:00:00.000Z`, "2999-01-01T00:00:00.000Z");
    expect(n).toMatchObject({ passesSold: 2, paidPaise: 22_200 });
  });
  it("is finished by the page's own check when the webhook is late, and by the cron after six hours", async () => {
    const a = await personIn();
    const url = ((await (await post("/tarot/api/sub/start", {}, a.cookie)).json()) as { url: string }).url;
    expect(await (await post("/tarot/api/sub/check", {}, a.cookie)).json()).toEqual({ state: "waiting", until: null });
    w.fake.paySub(subIdOf(url));
    expect(((await (await post("/tarot/api/sub/check", {}, a.cookie)).json()) as { state: string }).state).toBe("running");
    const b = await personIn();
    const url2 = ((await (await post("/tarot/api/sub/start", {}, b.cookie)).json()) as { url: string }).url;
    w.fake.paySub(subIdOf(url2));
    expect(await reconcileSubs(env(), Date.now() + 7 * 3_600_000)).toBe(1);
    expect(await w.count(`SELECT COUNT(*) AS n FROM tarot_passes WHERE conversation_id = ${b.id}`)).toBe(1);
  });
  it("cancels in one call: no more charges, access to the end of the paid days, and the account delete cancels too", async () => {
    const { id, cookie } = await personIn();
    const url = ((await (await post("/tarot/api/sub/start", {}, cookie)).json()) as { url: string }).url;
    const sub = subIdOf(url);
    const end = Math.floor(Date.now() / 1000) + 30 * 86_400;
    await webhook(subEvent("subscription.charged", sub, { paidCount: 1, currentEnd: end }));
    const r = (await (await post("/tarot/api/sub/cancel", {}, cookie)).json()) as { ok: boolean; sub: { state: string; until: string } };
    expect(r).toEqual({ ok: true, sub: { state: "ending", until: new Date(end * 1000).toISOString() } });
    expect(w.fake.subs.get(sub)!.status).toBe("cancelled");
    expect(await themeAccess(w.db, id, false)).toEqual({ love: "pass", work: "pass", self: "pass" });
    expect(await w.count("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'TAROT_SUB_CANCELLED'")).toBe(1);
    const other = await personIn();
    const url2 = ((await (await post("/tarot/api/sub/start", {}, other.cookie)).json()) as { url: string }).url;
    w.fake.paySub(subIdOf(url2));
    await post("/tarot/api/sub/check", {}, other.cookie);
    expect((await post("/tarot/api/account/delete", {}, other.cookie)).status).toBe(200);
    expect(w.fake.subs.get(subIdOf(url2))!.status).toBe("cancelled");
  });
  it("is not sold inside the app or with the flag off, and ignores other apps' subscriptions", async () => {
    const { cookie } = await personIn();
    expect((await state(cookie, APP_UA)).plan.on).toBe(false);
    expect((await post("/tarot/api/sub/start", {}, cookie, APP_UA)).status).toBe(404);
    extra = { TAROT_PASSES: "false" };
    expect((await post("/tarot/api/sub/start", {}, cookie)).status).toBe(404);
    extra = {};
    expect((await webhook(subEvent("subscription.charged", "sub_SOMEONEELSE", { app: "shop" }))).status).toBe(200);
    expect(await applySub(w.db, { subId: "sub_UNKNOWN", status: "active", paidCount: 1, currentEnd: null })).toBe(0);
    expect(await w.count("SELECT COUNT(*) AS n FROM tarot_passes")).toBe(0);
  });
});
