// Ticket 64: the tarot game in the owner's console (Payments, see_money). How many people play, the passes sold in a month and the money
// they brought in, every paid pass of the month with a link to Razorpay, and a pass given by hand (to put right a payment that went wrong,
// or as a gift), recorded in the audit log. Numbers only: no reading, question or note is ever shown here.
import type { D1Database } from "@cloudflare/workers-types";
import { istDay } from "../slots";
import { planById, type PlanId } from "./passes";
import { BY_ID } from "./deck";

const iso = (ms: number) => new Date(ms).toISOString();

export type TarotNumbers = {
  playersWeek: number; // people with a reading or today's message in the last 7 days
  readingsToday: number; // finished readings today (IST)
  activePasses: number; // people with a pass running now
  passesSold: number; // paid orders in the month
  paidPaise: number; // what they paid
};

export async function tarotNumbers(db: D1Database, monthStart: string, monthEnd: string, nowMs = Date.now()): Promise<TarotNumbers> {
  const weekAgo = istDay(nowMs - 7 * 86_400_000);
  const [players, today, active, sold] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM (SELECT conversation_id FROM tarot_readings WHERE day > ?1 UNION SELECT conversation_id FROM tarot_messages WHERE day > ?1)`,
      )
      .bind(weekAgo)
      .first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM tarot_readings WHERE day = ?1 AND done_at IS NOT NULL").bind(istDay(nowMs)).first<{ n: number }>(),
    db.prepare("SELECT COUNT(DISTINCT conversation_id) AS n FROM tarot_passes WHERE starts_at <= ?1 AND ends_at > ?1").bind(iso(nowMs)).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_paise), 0) AS paise FROM tarot_orders WHERE state = 'PAID' AND created_at >= ?1 AND created_at < ?2").bind(monthStart, monthEnd).first<{ n: number; paise: number }>(),
  ]);
  return { playersWeek: players?.n ?? 0, readingsToday: today?.n ?? 0, activePasses: active?.n ?? 0, passesSold: sold?.n ?? 0, paidPaise: sold?.paise ?? 0 };
}

// Ticket 83: the plan's month, as counts: how often it was shown, plans started (first payment made), renewals paid, cancellations,
// and the reasons people chose to give (counted by choice; their own words are not shown here).
export type TarotFunnel = { shown: number; started: number; renewals: number; cancelled: number; reasons: Record<string, number> };
export async function tarotFunnel(db: D1Database, monthStart: string, monthEnd: string): Promise<TarotFunnel> {
  const d0 = istDay(Date.parse(monthStart)), d1 = istDay(Date.parse(monthEnd));
  const [shown, started, renewals, cancels] = await Promise.all([
    db.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM tarot_events WHERE day >= ?1 AND day < ?2").bind(d0, d1).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM tarot_subs WHERE paid_count >= 1 AND created_at >= ?1 AND created_at < ?2").bind(monthStart, monthEnd).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM tarot_orders WHERE plan = 'sub30' AND state = 'PAID' AND link_id NOT LIKE '%#1' AND created_at >= ?1 AND created_at < ?2").bind(monthStart, monthEnd).first<{ n: number }>(),
    db.prepare("SELECT cancel_reason AS r FROM tarot_subs WHERE cancelled_at >= ?1 AND cancelled_at < ?2").bind(monthStart, monthEnd).all<{ r: string | null }>(),
  ]);
  const reasons: Record<string, number> = {};
  for (const c of cancels.results) if (c.r) reasons[c.r.split(":")[0]] = (reasons[c.r.split(":")[0]] ?? 0) + 1;
  return { shown: shown?.n ?? 0, started: started?.n ?? 0, renewals: renewals?.n ?? 0, cancelled: cancels.results.length, reasons };
}

export type TarotOrderRow = { id: number; plan: string; amount: number; at: string; paymentId: string | null; convId: number; name: string | null; waId: string | null };
export async function tarotOrders(db: D1Database, monthStart: string, monthEnd: string): Promise<TarotOrderRow[]> {
  const r = await db
    .prepare(
      `SELECT o.id, o.plan, o.amount_paise AS amount, o.created_at AS at, o.payment_id AS paymentId, o.conversation_id AS convId,
              COALESCE(p.name, c.display_name) AS name, c.wa_id AS waId
       FROM tarot_orders o JOIN conversations c ON c.id = o.conversation_id LEFT JOIN tarot_profiles p ON p.conversation_id = o.conversation_id
       WHERE o.state = 'PAID' AND o.created_at >= ?1 AND o.created_at < ?2 ORDER BY o.id DESC LIMIT 200`,
    )
    .bind(monthStart, monthEnd)
    .all<TarotOrderRow>();
  return r.results;
}

// The chat a typed number belongs to (10 digits are read as Indian), or null.
export async function convByNumber(db: D1Database, typed: string): Promise<number | null> {
  const digits = typed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  const num = digits.length === 10 ? `91${digits}` : digits;
  const r = await db.prepare("SELECT id FROM conversations WHERE wa_id = ?1").bind(num).first<{ id: number }>();
  return r?.id ?? null;
}

// A pass given by the team: it starts when the person's last pass ends (or now), like a bought one.
export async function giftPass(db: D1Database, convId: number, planId: PlanId, byMemberId: number, nowMs = Date.now()): Promise<{ endsAt: string }> {
  const plan = planById(planId)!;
  const last = await db.prepare("SELECT MAX(ends_at) AS e FROM tarot_passes WHERE conversation_id = ?1").bind(convId).first<{ e: string | null }>();
  const start = Math.max(nowMs, last?.e ? Date.parse(last.e) : 0);
  const endsAt = iso(start + plan.days * 86_400_000);
  await db
    .prepare("INSERT INTO tarot_passes (conversation_id, plan, starts_at, ends_at, source, ref, created_at) VALUES (?1, ?2, ?3, ?4, 'gift', ?5, ?6)")
    .bind(convId, plan.id, iso(start), endsAt, `member:${byMemberId}`, iso(nowMs))
    .run();
  return { endsAt };
}

// Ticket 86: readings people said feel wrong, this month: the reason, the cards and the explanation they were given (their first name taken
// out; their question is never shown), so the team can fix how readings are written.
export type TarotReport = { at: string; reason: string; cards: string; story: string | null };
export async function tarotReports(db: D1Database, monthStart: string, monthEnd: string): Promise<TarotReport[]> {
  const r = await db
    .prepare(
      `SELECT t.created_at AS at, t.reason, r.cards, r.story, p.name FROM tarot_reports t JOIN tarot_readings r ON r.id = t.reading_id
       LEFT JOIN tarot_profiles p ON p.conversation_id = t.conversation_id WHERE t.created_at >= ?1 AND t.created_at < ?2 ORDER BY t.created_at DESC LIMIT 30`,
    )
    .bind(monthStart, monthEnd)
    .all<{ at: string; reason: string; cards: string; story: string | null; name: string | null }>();
  return r.results.map((x) => {
    const first = (x.name ?? "").trim().split(/\s+/)[0];
    const cards = (JSON.parse(x.cards) as { id: string; r: boolean }[]).map((d) => `${BY_ID.get(d.id)?.name ?? d.id}${d.r ? " (upside down)" : ""}`).join(", ");
    const story = x.story && first.length > 1 ? x.story.split(first).join("…") : x.story;
    return { at: x.at, reason: x.reason, cards, story };
  });
}
