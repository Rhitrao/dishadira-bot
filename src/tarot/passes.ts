// Ticket 62: tarot passes bought on the website. A pass opens every theme and spread for a set number of days; it is paid once by a
// Razorpay payment link and never renews by itself. Inside the Android or iOS app nothing is sold (the stores require their own billing
// for that); a pass bought on the website works in the app too, because it belongs to the person's account.
// The flow: /tarot/api/pass/buy makes an order and a payment link and the page goes to it; Razorpay brings the payer back to
// /tarot?paid=<link id>; the page asks /tarot/api/pass/check, which reads the link's status; the webhook and the 2-minute cron do the same,
// so whichever comes first adds the pass, once.
import type { D1Database } from "@cloudflare/workers-types";
import type { Env } from "../env";
import type { PayStatus, PaymentProvider } from "../pay/provider";
import { contactFor } from "../pay/razorpay";
import { botAudit } from "../safety";
import { config } from "../config";
import { sendMessage } from "../send";

export type PlanId = "d1" | "d11" | "d33" | "d111";
export type Plan = { id: PlanId; days: number; paise: number; label: string; note: string };
// Prices agreed by Rohit on 30 Nov 2026 ("go ahead" on the proposal of 26 Nov). The price per day falls as the pass gets longer.
export const PLANS: Plan[] = [
  { id: "d1", days: 1, paise: 1_100, label: "1 day", note: "Every theme, for 24 hours" },
  { id: "d11", days: 11, paise: 5_500, label: "11 days", note: "₹5 a day" },
  { id: "d33", days: 33, paise: 11_100, label: "33 days", note: "₹3.36 a day · most chosen" },
  { id: "d111", days: 111, paise: 33_300, label: "111 days", note: "₹3 a day" },
];
export const planById = (id: unknown): Plan | undefined => PLANS.find((p) => p.id === id);
export const passesOn = (env: Env) => env.TAROT_PASSES === "true";
export const LINK_MINUTES = 30; // Razorpay needs at least 15
export const MAX_ORDERS_PER_DAY = 6;
const iso = (ms: number) => new Date(ms).toISOString();
const ALPHA = "abcdefghijklmnopqrstuvwxyz0123456789";

export function newLinkId(): string {
  const out: string[] = [];
  while (out.length < 16) {
    const b = crypto.getRandomValues(new Uint8Array(32));
    for (const x of b) if (x < 252 && out.length < 16) out.push(ALPHA[x % 36]); // 252 = 7 × 36: no bias
  }
  return `tp_${out.join("")}`;
}
export const isTarotLink = (linkId: string) => /^tp_[a-z0-9]{16}$/.test(linkId);

// The app's pages carry "DishaDiraApp" in their user agent (app/capacitor.config.json appendUserAgent): no selling there.
export const fromApp = (userAgent: string | undefined) => /DishaDiraApp/.test(userAgent ?? "");

type Order = { id: number; conversation_id: number; plan: string; amount_paise: number; link_id: string; url: string | null; state: string };

// A payment link for this plan, or a reason there is none. An open link for the same plan from the last 20 minutes is used again.
export async function buyPass(
  env: Env,
  provider: PaymentProvider,
  convId: number,
  planId: PlanId,
  nowMs = Date.now(),
): Promise<{ url: string; linkId: string } | "limit" | "error"> {
  const db = env.DB;
  const plan = planById(planId)!;
  const open = await db
    .prepare("SELECT link_id, url FROM tarot_orders WHERE conversation_id = ?1 AND plan = ?2 AND state = 'PENDING' AND url IS NOT NULL AND created_at > ?3 ORDER BY id DESC LIMIT 1")
    .bind(convId, plan.id, iso(nowMs - 20 * 60_000))
    .first<{ link_id: string; url: string }>();
  if (open) return { url: open.url, linkId: open.link_id };
  const today = await db.prepare("SELECT COUNT(*) AS n FROM tarot_orders WHERE conversation_id = ?1 AND created_at > ?2").bind(convId, iso(nowMs - 86_400_000)).first<{ n: number }>();
  if ((today?.n ?? 0) >= MAX_ORDERS_PER_DAY) return "limit";
  const linkId = newLinkId();
  await db.prepare("INSERT INTO tarot_orders (conversation_id, plan, amount_paise, link_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(convId, plan.id, plan.paise, linkId, iso(nowMs)).run();
  const who = await db.prepare("SELECT wa_id FROM conversations WHERE id = ?1").bind(convId).first<{ wa_id: string | null }>();
  const base = (env.PUBLIC_URL ?? "").trim().replace(/\/$/, "");
  try {
    const link = await provider.createLink({
      linkId,
      amountPaise: plan.paise,
      purpose: `Disha Dira Tarot pass, ${plan.label}`,
      customerName: "Disha Dira Tarot",
      customerPhone: who?.wa_id ? contactFor(who.wa_id) : "",
      expiresAtUtc: iso(nowMs + LINK_MINUTES * 60_000),
      ...(/^https:\/\//.test(base) ? { callbackUrl: `${base}/tarot?paid=${linkId}` } : {}),
    });
    await db.prepare("UPDATE tarot_orders SET state = 'PENDING', url = ?2, updated_at = ?3 WHERE link_id = ?1").bind(linkId, link.url, iso(nowMs)).run();
    return { url: link.url, linkId };
  } catch (e) {
    await db.prepare("UPDATE tarot_orders SET state = 'FAILED', updated_at = ?2 WHERE link_id = ?1").bind(linkId, iso(nowMs)).run();
    await botAudit(db, "TAROT_PAY_LINK_FAILED", `conv:${convId}`, String(e).slice(0, 120));
    return "error";
  }
}

// What a webhook, a status read or the cron learnt about a tarot link. A full payment in rupees adds the pass, once (starting when the
// person's last pass ends, so passes add up); an expired or cancelled link closes the order. Anything else changes nothing.
export async function applyTarotPay(db: D1Database, ev: PayStatus, nowMs = Date.now()): Promise<"PASS" | "CLOSED" | "NOOP"> {
  const o = await db.prepare("SELECT id, conversation_id, plan, amount_paise, link_id, url, state FROM tarot_orders WHERE link_id = ?1").bind(ev.linkId).first<Order>();
  if (!o) {
    await botAudit(db, "TAROT_PAY_UNKNOWN", ev.linkId);
    return "NOOP";
  }
  if (ev.status === "EXPIRED" || ev.status === "CANCELLED") {
    const r = await db.prepare("UPDATE tarot_orders SET state = 'FAILED', updated_at = ?2 WHERE id = ?1 AND state IN ('CREATING', 'PENDING')").bind(o.id, iso(nowMs)).run();
    return r.meta.changes ? "CLOSED" : "NOOP";
  }
  if (ev.status !== "PAID") return "NOOP";
  const plan = planById(o.plan);
  if (!plan || ev.paidPaise !== o.amount_paise || (ev.currency && ev.currency !== "INR")) {
    await botAudit(db, "TAROT_PAY_MISMATCH", ev.linkId, `paid ${ev.paidPaise} ${ev.currency} for ${o.amount_paise}`);
    return "NOOP";
  }
  if (await db.prepare("SELECT 1 FROM tarot_passes WHERE source = 'razorpay' AND ref = ?1").bind(o.link_id).first()) return "NOOP";
  const last = await db.prepare("SELECT MAX(ends_at) AS e FROM tarot_passes WHERE conversation_id = ?1").bind(o.conversation_id).first<{ e: string | null }>();
  const start = Math.max(nowMs, last?.e ? Date.parse(last.e) : 0);
  // One transaction: the order is paid and the pass exists, or neither. The NOT EXISTS keeps a second delivery from adding another pass.
  const res = await db.batch([
    db.prepare("UPDATE tarot_orders SET state = 'PAID', payment_id = ?2, updated_at = ?3 WHERE id = ?1").bind(o.id, ev.orderId ?? null, iso(nowMs)),
    db
      .prepare(
        `INSERT INTO tarot_passes (conversation_id, plan, starts_at, ends_at, source, ref, created_at)
         SELECT ?1, ?2, ?3, ?4, 'razorpay', ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM tarot_passes WHERE source = 'razorpay' AND ref = ?5)`,
      )
      .bind(o.conversation_id, plan.id, iso(start), iso(start + plan.days * 86_400_000), o.link_id, iso(nowMs)),
  ]);
  if (!res[1].meta.changes) return "NOOP";
  await botAudit(db, "TAROT_PASS", `conv:${o.conversation_id}`, `${plan.id} ${o.amount_paise}`);
  return "PASS";
}

// The page's check after Razorpay sends the payer back: only the person's own order, read from Razorpay now.
export async function checkOrder(db: D1Database, provider: PaymentProvider, convId: number, linkId: string, nowMs = Date.now(), env?: Env): Promise<"paid" | "waiting" | "failed" | "unknown"> {
  if (!isTarotLink(linkId)) return "unknown";
  const o = await db.prepare("SELECT state FROM tarot_orders WHERE link_id = ?1 AND conversation_id = ?2").bind(linkId, convId).first<{ state: string }>();
  if (!o) return "unknown";
  if (o.state === "PENDING") {
    try {
      if ((await applyTarotPay(db, await provider.getStatus(linkId), nowMs)) === "PASS" && env) await tellTarotPayer(env, linkId, nowMs).catch(() => undefined);
    } catch {
      // Razorpay unreachable: the webhook or the cron finishes it.
    }
  }
  const after = await db.prepare("SELECT state FROM tarot_orders WHERE link_id = ?1").bind(linkId).first<{ state: string }>();
  return after?.state === "PAID" ? "paid" : after?.state === "FAILED" ? "failed" : "waiting";
}

// Cron: tarot orders still open after 3 minutes get a status read (at most 25 a run); links that expired long ago are closed.
export async function reconcileTarot(env: Env, provider: PaymentProvider, nowMs = Date.now()): Promise<number> {
  const db = env.DB;
  const rows = await db
    .prepare("SELECT link_id FROM tarot_orders WHERE state = 'PENDING' AND COALESCE(updated_at, created_at) < ?1 AND created_at > ?2 ORDER BY id LIMIT 25")
    .bind(iso(nowMs - 3 * 60_000), iso(nowMs - 2 * 86_400_000))
    .all<{ link_id: string }>();
  let n = 0;
  for (const r of rows.results) {
    try {
      const st = await provider.getStatus(r.link_id);
      const res = await applyTarotPay(db, st, nowMs);
      if (res === "PASS") await tellTarotPayer(env, r.link_id, nowMs).catch(() => undefined);
      if (res !== "NOOP") n++;
      else await db.prepare("UPDATE tarot_orders SET updated_at = ?2 WHERE link_id = ?1").bind(r.link_id, iso(nowMs)).run();
    } catch {
      // Try again next run.
    }
  }
  await db.prepare("UPDATE tarot_orders SET state = 'FAILED', updated_at = ?1 WHERE state IN ('CREATING', 'PENDING') AND created_at < ?2").bind(iso(nowMs), iso(nowMs - 2 * 86_400_000)).run();
  return n;
}

// Ticket 68: a short WhatsApp note when a pass starts, only inside the 24-hour service window (a free reply-time message, never a
// template, never outside it), once per order (its dedupe key). English or Hindi, as the chat is set.
const RECEIPT = {
  en: (label: string, until: string, url: string) => `Thank you. Your Disha Dira Tarot pass (${label}) is active until ${until}.\n\nEvery theme and spread is open for you: ${url}\n\nA reflection tool for calm moments. Not advice or prediction.`,
  hi: (label: string, until: string, url: string) => `धन्यवाद। आपका Disha Dira Tarot पास (${label}) ${until} तक चालू है।\n\nहर थीम और हर स्प्रेड आपके लिए खुला है: ${url}\n\nशांत पलों के लिए एक चिंतन का साधन। यह सलाह या भविष्यवाणी नहीं है।`,
};
export async function tellTarotPayer(env: Env, linkId: string, nowMs = Date.now()): Promise<"SENT" | "SKIPPED"> {
  const r = await env.DB
    .prepare(
      `SELECT o.conversation_id AS conv, o.plan, c.locale, c.last_user_at AS lastUserAt, p.ends_at AS endsAt
       FROM tarot_orders o JOIN conversations c ON c.id = o.conversation_id JOIN tarot_passes p ON p.source = 'razorpay' AND p.ref = o.link_id
       WHERE o.link_id = ?1 AND o.state = 'PAID'`,
    )
    .bind(linkId)
    .first<{ conv: number; plan: string; locale: string | null; lastUserAt: string | null; endsAt: string }>();
  const base = (env.PUBLIC_URL ?? "").trim().replace(/\/$/, "");
  if (!r || !r.lastUserAt || nowMs - Date.parse(r.lastUserAt) >= config.windowHours * 3_600_000 || !/^https:\/\//.test(base)) return "SKIPPED";
  const hi = r.locale === "hi";
  const until = new Date(r.endsAt).toLocaleDateString(hi ? "hi-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const text = RECEIPT[hi ? "hi" : "en"](planById(r.plan)?.label ?? r.plan, until, `${base}/tarot`);
  const res = await sendMessage(env, r.conv, { type: "text", text }, `tarot-pass:${linkId}`).catch(() => "FAILED" as const);
  return res === "SENT" ? "SENT" : "SKIPPED";
}
