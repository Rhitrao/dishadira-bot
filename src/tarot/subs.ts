// Ticket 74: the tarot game's one paid plan, ₹111 every 30 days by Razorpay Subscriptions (UPI Autopay or a card), renewing until the
// person cancels (Rohit, 1 Dec 2026: "lets keep 111 for 30 days as the only option with autopay, I want the customers to remain paid
// customers, till they choose to consciously cancel"). India's dark-pattern rules (no "subscription trap") shape how it is sold: the
// price, the 30 days and "renews until you cancel" are said before paying; cancelling is one button in the game, no questions asked; access
// lasts to the end of the period already paid. Banks and UPI apps send the RBI pre-debit notice before each renewal.
// How a cycle becomes access: Razorpay's subscription.charged webhook (or our own status read) gives the subscription's paid_count and
// current_end; cycle n adds one tarot_orders row (link_id "<sub_id>#<n>", PAID) and one tarot_passes row (ref the same) that ends at
// current_end plus a day's grace, once. Nothing is sold inside the Android or iOS app.
import type { D1Database } from "@cloudflare/workers-types";
import { config } from "../config";
import type { Env } from "../env";
import { contactFor, keyMode } from "../pay/razorpay";
import { sendMessage } from "../send";
import { istDay } from "../slots";
import { botAudit } from "../safety";

export const SUB = { paise: 11_100, days: 30, plan: "sub30", totalCycles: 120, grace: 86_400_000 } as const;
const iso = (ms: number) => new Date(ms).toISOString();
export const OPEN = ["created", "authenticated", "active", "pending"] as const;

type Rzp = { call: (method: string, path: string, body?: unknown) => Promise<Record<string, unknown>> };
export function rzp(env: Env): Rzp {
  const auth = "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`);
  return {
    async call(method, path, body) {
      const mode = keyMode(env.RAZORPAY_KEY_ID);
      if (!mode || mode !== (env.PAYMENT_MODE === "live" ? "live" : "test")) throw new Error("razorpay: key does not match PAYMENT_MODE");
      const res = await fetch(config.razorpay.baseUrl + path, {
        method,
        headers: { Authorization: auth, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (res.status < 200 || res.status >= 300 || !data) throw new Error(`razorpay ${method} ${path.split("?")[0]} -> ${res.status}`);
      return data;
    },
  };
}

// The Razorpay plan (₹111 every 30 days), made once per database and remembered.
async function planId(db: D1Database, r: Rzp): Promise<string> {
  const have = await db.prepare("SELECT v FROM tarot_kv WHERE k = 'rzp_plan_sub30'").first<{ v: string }>();
  if (have) return have.v;
  const p = await r.call("POST", "/plans", {
    period: "daily",
    interval: SUB.days,
    item: { name: "Disha Dira Tarot", amount: SUB.paise, currency: config.currency, description: "Every theme and spread, renews every 30 days until cancelled" },
    notes: { app: "tarot" },
  });
  const id = String(p.id ?? "");
  if (!/^plan_\w+$/.test(id)) throw new Error("razorpay: no plan id");
  await db.prepare("INSERT OR IGNORE INTO tarot_kv (k, v) VALUES ('rzp_plan_sub30', ?1)").bind(id).run();
  return ((await db.prepare("SELECT v FROM tarot_kv WHERE k = 'rzp_plan_sub30'").first<{ v: string }>())?.v) ?? id;
}

export type SubRow = { id: number; conversation_id: number; sub_id: string; status: string; short_url: string | null; current_end: string | null; paid_count: number; cancelled_at: string | null; created_at: string };
export async function latestSub(db: D1Database, convId: number): Promise<SubRow | null> {
  return db.prepare("SELECT * FROM tarot_subs WHERE conversation_id = ?1 ORDER BY id DESC LIMIT 1").bind(convId).first<SubRow>();
}
// What the page shows: running (renews), ending (cancelled, still paid for), waiting (a payment page was opened), or none.
// Ticket 88: `trouble` says a renewal failed: "retrying" (Razorpay will try again; status pending) or "stopped" (it gave up: halted).
export type SubView = { state: "running" | "ending" | "waiting" | "none"; until: string | null; trouble?: "retrying" | "stopped" };
export async function subView(db: D1Database, convId: number, nowMs = Date.now()): Promise<SubView> {
  const s = await latestSub(db, convId);
  if (!s) return { state: "none", until: null };
  const live = s.current_end && Date.parse(s.current_end) > nowMs;
  if (s.status === "pending" && !s.cancelled_at) return { state: "running", until: s.current_end, trouble: "retrying" };
  if (s.status === "halted") return live ? { state: "ending", until: s.current_end, trouble: "stopped" } : Date.parse(s.cancelled_at ?? s.created_at) > nowMs - 14 * 86_400_000 ? { state: "none", until: null, trouble: "stopped" } : { state: "none", until: null };
  if ((s.status === "active" || s.status === "pending") && !s.cancelled_at) return { state: "running", until: s.current_end };
  if (s.cancelled_at && live) return { state: "ending", until: s.current_end };
  if ((s.status === "created" || s.status === "authenticated") && Date.parse(s.created_at) > nowMs - 86_400_000) return { state: "waiting", until: null };
  return { state: "none", until: null };
}

// Start (or reuse, for an hour) a subscription and give its payment page.
export async function startSub(env: Env, convId: number, nowMs = Date.now()): Promise<{ url: string } | "running" | "limit" | "error"> {
  const db = env.DB;
  const v = await subView(db, convId, nowMs);
  if (v.state === "running") return "running";
  const s = await latestSub(db, convId);
  if (s && s.status === "created" && s.short_url && Date.parse(s.created_at) > nowMs - 3_600_000) return { url: s.short_url };
  const today = await db.prepare("SELECT COUNT(*) AS n FROM tarot_subs WHERE conversation_id = ?1 AND created_at > ?2").bind(convId, iso(nowMs - 86_400_000)).first<{ n: number }>();
  if ((today?.n ?? 0) >= 5) return "limit";
  try {
    const r = rzp(env);
    const who = await db.prepare("SELECT wa_id FROM conversations WHERE id = ?1").bind(convId).first<{ wa_id: string | null }>();
    const sub = await r.call("POST", "/subscriptions", {
      plan_id: await planId(db, r),
      total_count: SUB.totalCycles,
      quantity: 1,
      customer_notify: 1,
      notes: { app: "tarot", conv: String(convId) },
      ...(who?.wa_id && contactFor(who.wa_id) ? { notify_info: { notify_phone: contactFor(who.wa_id) } } : {}),
    });
    const id = String(sub.id ?? "");
    const url = String(sub.short_url ?? "");
    if (!/^sub_\w+$/.test(id) || !/^https:\/\//.test(url)) throw new Error("razorpay: no subscription link");
    await db.prepare("INSERT INTO tarot_subs (conversation_id, sub_id, status, short_url, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)").bind(convId, id, String(sub.status ?? "created"), url, iso(nowMs)).run();
    return { url };
  } catch (e) {
    await botAudit(db, "TAROT_SUB_FAILED", `conv:${convId}`, String(e).slice(0, 120));
    return "error";
  }
}

// What Razorpay says about a subscription (from a verified webhook or our own read): its status, how many cycles are paid and the end
// of the current one. Each newly paid cycle becomes an order row and a pass row, once.
export type SubFacts = { subId: string; status: string; paidCount: number; currentEnd: number | null; paymentId?: string; amount?: number };
export async function applySub(db: D1Database, f: SubFacts, nowMs = Date.now()): Promise<number> {
  const s = await db.prepare("SELECT * FROM tarot_subs WHERE sub_id = ?1").bind(f.subId).first<SubRow>();
  if (!s) {
    await botAudit(db, "TAROT_SUB_UNKNOWN", f.subId);
    return 0;
  }
  const end = f.currentEnd ? iso(f.currentEnd * 1000) : s.current_end;
  await db
    .prepare("UPDATE tarot_subs SET status = ?2, paid_count = MAX(paid_count, ?3), current_end = COALESCE(?4, current_end), updated_at = ?5 WHERE id = ?1")
    .bind(s.id, f.status, f.paidCount, end, iso(nowMs))
    .run();
  let added = 0;
  for (let n = 1; n <= f.paidCount; n++) {
    const ref = `${f.subId}#${n}`;
    if (await db.prepare("SELECT 1 FROM tarot_orders WHERE link_id = ?1").bind(ref).first()) continue;
    // The pass runs from when the person's last pass ends (or now) to this cycle's end, with a day's grace for a late renewal.
    const last = await db.prepare("SELECT MAX(ends_at) AS e FROM tarot_passes WHERE conversation_id = ?1").bind(s.conversation_id).first<{ e: string | null }>();
    const start = Math.max(nowMs, last?.e ? Date.parse(last.e) : 0);
    const cycleEnd = n === f.paidCount && end ? Date.parse(end) : start + SUB.days * 86_400_000;
    const ends = Math.max(cycleEnd, start + 86_400_000) + SUB.grace;
    const res = await db.batch([
      db
        .prepare("INSERT OR IGNORE INTO tarot_orders (conversation_id, plan, amount_paise, link_id, state, payment_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'PAID', ?5, ?6, ?6)")
        .bind(s.conversation_id, SUB.plan, f.amount ?? SUB.paise, ref, n === f.paidCount ? (f.paymentId ?? null) : null, iso(nowMs)),
      db
        .prepare(
          `INSERT INTO tarot_passes (conversation_id, plan, starts_at, ends_at, source, ref, created_at)
           SELECT ?1, ?2, ?3, ?4, 'razorpay', ?5, ?6 WHERE NOT EXISTS (SELECT 1 FROM tarot_passes WHERE source = 'razorpay' AND ref = ?5)`,
        )
        .bind(s.conversation_id, SUB.plan, iso(start), iso(ends), ref, iso(nowMs)),
    ]);
    if (res[1].meta.changes) added++;
  }
  if (added) await botAudit(db, "TAROT_SUB_PAID", `conv:${s.conversation_id}`, `${f.subId} cycles ${f.paidCount}`);
  return added;
}

// A subscription read from Razorpay, turned into facts.
export async function readSub(env: Env, subId: string): Promise<SubFacts> {
  const s = await rzp(env).call("GET", `/subscriptions/${encodeURIComponent(subId)}`);
  return { subId, status: String(s.status ?? ""), paidCount: Number(s.paid_count ?? 0), currentEnd: typeof s.current_end === "number" ? s.current_end : null };
}

// The page's check when the person comes back from the payment page.
export async function checkSub(env: Env, convId: number, nowMs = Date.now()): Promise<SubView> {
  const s = await latestSub(env.DB, convId);
  if (s && (OPEN as readonly string[]).includes(s.status)) {
    try {
      await applySub(env.DB, await readSub(env, s.sub_id), nowMs);
    } catch {
      // Razorpay unreachable: the webhook or the cron finishes it.
    }
  }
  return subView(env.DB, convId, nowMs);
}

// Cancel: no more charges; what is already paid for stays.
export async function cancelSub(env: Env, convId: number, nowMs = Date.now()): Promise<"cancelled" | "none" | "error"> {
  const s = await latestSub(env.DB, convId);
  if (!s || !(OPEN as readonly string[]).includes(s.status) || s.cancelled_at) return "none";
  try {
    const r = await rzp(env).call("POST", `/subscriptions/${encodeURIComponent(s.sub_id)}/cancel`, { cancel_at_cycle_end: 0 });
    await env.DB.prepare("UPDATE tarot_subs SET status = ?2, cancelled_at = ?3, updated_at = ?3 WHERE id = ?1").bind(s.id, String(r.status ?? "cancelled"), iso(nowMs)).run();
    await botAudit(env.DB, "TAROT_SUB_CANCELLED", `conv:${convId}`, s.sub_id);
    return "cancelled";
  } catch (e) {
    await botAudit(env.DB, "TAROT_SUB_CANCEL_FAILED", `conv:${convId}`, String(e).slice(0, 120));
    return "error";
  }
}

// A verified Razorpay webhook body about a subscription (the signature is checked before this is called).
export async function applySubEvent(env: Env, raw: string, nowMs = Date.now()): Promise<"applied" | "ignored"> {
  let j: { event?: unknown; payload?: { subscription?: { entity?: Record<string, unknown> }; payment?: { entity?: Record<string, unknown> } } };
  try {
    j = JSON.parse(raw);
  } catch {
    return "ignored";
  }
  const ev = typeof j.event === "string" ? j.event : "";
  const s = j.payload?.subscription?.entity;
  if (!ev.startsWith("subscription.") || !s || typeof s.id !== "string" || (s.notes as { app?: unknown } | null)?.app !== "tarot") return "ignored";
  const pay = j.payload?.payment?.entity;
  await applySub(
    env.DB,
    {
      subId: s.id,
      status: String(s.status ?? ""),
      paidCount: Number(s.paid_count ?? 0),
      currentEnd: typeof s.current_end === "number" ? s.current_end : null,
      paymentId: typeof pay?.id === "string" ? pay.id : undefined,
      amount: typeof pay?.amount === "number" ? pay.amount : undefined,
    },
    nowMs,
  );
  if (ev === "subscription.cancelled" || ev === "subscription.completed" || ev === "subscription.halted") {
    await env.DB.prepare("UPDATE tarot_subs SET cancelled_at = COALESCE(cancelled_at, ?2) WHERE sub_id = ?1").bind(s.id, iso(nowMs)).run();
  }
  if (ev === "subscription.halted") await tellHalted(env, s.id, nowMs).catch(() => false);
  return "applied";
}

// Cron: open subscriptions not heard of for six hours are read again (at most 20 a run).
export async function reconcileSubs(env: Env, nowMs = Date.now()): Promise<number> {
  const rows = await env.DB
    .prepare("SELECT sub_id FROM tarot_subs WHERE status IN ('created', 'authenticated', 'active', 'pending') AND COALESCE(updated_at, created_at) < ?1 AND created_at > ?2 ORDER BY updated_at LIMIT 20")
    .bind(iso(nowMs - 6 * 3_600_000), iso(nowMs - 3 * 86_400_000 * 365))
    .all<{ sub_id: string }>();
  let n = 0;
  for (const r of rows.results) {
    try {
      n += await applySub(env.DB, await readSub(env, r.sub_id), nowMs);
    } catch {
      await env.DB.prepare("UPDATE tarot_subs SET updated_at = ?2 WHERE sub_id = ?1").bind(r.sub_id, iso(nowMs)).run();
    }
  }
  return n;
}

// Ticket 83: why a person cancelled, if they choose to say (four plain choices and, optionally, their own words).
export const CANCEL_REASONS = ["price", "unused", "fit", "other"] as const;
export async function saveCancelReason(db: D1Database, convId: number, reason: string, words: string): Promise<boolean> {
  if (!(CANCEL_REASONS as readonly string[]).includes(reason)) return false;
  const s = await latestSub(db, convId);
  if (!s || !s.cancelled_at) return false;
  const clean = words.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  await db.prepare("UPDATE tarot_subs SET cancel_reason = ?2 WHERE id = ?1").bind(s.id, clean ? `${reason}: ${clean}` : reason).run();
  return true;
}

// Ticket 83: the plan was shown (the card after a reading, or the plan screen): one count per day, for the owner's numbers.
export const EVENTS = ["plan_card", "plan_screen"] as const;
export async function countEvent(db: D1Database, what: string, nowMs = Date.now()): Promise<boolean> {
  if (!(EVENTS as readonly string[]).includes(what)) return false;
  await db.prepare("INSERT INTO tarot_events (day, what, n) VALUES (?1, ?2, 1) ON CONFLICT (day, what) DO UPDATE SET n = n + 1").bind(istDay(nowMs), what).run();
  return true;
}

// Ticket 83: a calm note three days before a renewal, on WhatsApp, only inside the 24-hour window (a free reply-time message, never a
// template), once per cycle. Banks and UPI apps send their own notice too; this one says how to cancel, in plain words.
const REMIND = {
  en: (when: string, rupees: number, url: string) => `A gentle note: your Disha Dira Tarot plan renews on ${when} for ₹${rupees}, by autopay. Nothing to do if you would like to keep it.\n\nTo cancel, open your cards and tap Your plan, then Cancel autopay: ${url}`,
  hi: (when: string, rupees: number, url: string) => `एक छोटी सी सूचना: आपका Disha Dira Tarot प्लान ${when} को ₹${rupees} में ऑटोपे से रिन्यू होगा। इसे जारी रखना हो तो कुछ करने की ज़रूरत नहीं।\n\nरद्द करने के लिए अपने कार्ड खोलिए, Your plan पर टैप कीजिए, फिर Cancel autopay: ${url}`,
};
export async function remindRenewals(env: Env, nowMs = Date.now()): Promise<number> {
  const base = (env.PUBLIC_URL ?? "").trim().replace(/\/$/, "");
  if (!/^https:\/\//.test(base)) return 0;
  const rows = await env.DB
    .prepare(
      `SELECT s.id, s.conversation_id AS conv, s.current_end AS endAt, s.paid_count AS paid, c.locale, c.last_user_at AS lastUserAt
       FROM tarot_subs s JOIN conversations c ON c.id = s.conversation_id
       WHERE s.status IN ('active', 'pending') AND s.cancelled_at IS NULL AND s.paid_count > s.reminded_cycle AND s.current_end > ?1 AND s.current_end <= ?2
       ORDER BY s.current_end LIMIT 20`,
    )
    .bind(iso(nowMs), iso(nowMs + 3 * 86_400_000))
    .all<{ id: number; conv: number; endAt: string; paid: number; locale: string | null; lastUserAt: string | null }>();
  let sent = 0;
  for (const r of rows.results) {
    if (!r.lastUserAt || nowMs - Date.parse(r.lastUserAt) >= config.windowHours * 3_600_000) continue;
    const hi = r.locale === "hi";
    const when = new Date(r.endAt).toLocaleDateString(hi ? "hi-IN" : "en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
    const text = REMIND[hi ? "hi" : "en"](when, SUB.paise / 100, `${base}/tarot`);
    const res = await sendMessage(env, r.conv, { type: "text", text }, `tarot-renew:${r.id}#${r.paid}`).catch(() => "FAILED" as const);
    if (res === "SENT") {
      await env.DB.prepare("UPDATE tarot_subs SET reminded_cycle = ?2 WHERE id = ?1").bind(r.id, r.paid).run();
      sent++;
    }
  }
  return sent;
}

// Ticket 88: when autopay stops after failed payments, one calm WhatsApp note (inside the 24-hour window only): nothing more will be
// charged, and how to start again if they want.
const HALTED = {
  en: (url: string) => `Your Disha Dira Tarot autopay has stopped, because the last payments did not go through. Nothing more will be charged.\n\nIf you would like to keep going, you can start the plan again here: ${url}`,
  hi: (url: string) => `आपका Disha Dira Tarot ऑटोपे रुक गया है, क्योंकि पिछले भुगतान नहीं हो पाए। अब कुछ और नहीं कटेगा।\n\nअगर आप जारी रखना चाहें, तो प्लान यहाँ फिर से शुरू कर सकते हैं: ${url}`,
};
export async function tellHalted(env: Env, subId: string, nowMs = Date.now()): Promise<boolean> {
  const base = (env.PUBLIC_URL ?? "").trim().replace(/\/$/, "");
  if (!/^https:\/\//.test(base)) return false;
  const r = await env.DB
    .prepare("SELECT s.conversation_id AS conv, c.locale, c.last_user_at AS lastUserAt FROM tarot_subs s JOIN conversations c ON c.id = s.conversation_id WHERE s.sub_id = ?1")
    .bind(subId)
    .first<{ conv: number; locale: string | null; lastUserAt: string | null }>();
  if (!r || !r.lastUserAt || nowMs - Date.parse(r.lastUserAt) >= config.windowHours * 3_600_000) return false;
  const res = await sendMessage(env, r.conv, { type: "text", text: HALTED[r.locale === "hi" ? "hi" : "en"](`${base}/tarot`) }, `tarot-halted:${subId}`);
  return res === "SENT";
}
