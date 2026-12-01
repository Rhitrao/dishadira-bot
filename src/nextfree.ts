// Ticket 81: GET /api/next-free, the earliest time a ₹99 Karmic Clarity Call could be booked right now, for the website's line under its
// hero button ("Next free call: today, 4:30 pm"). Honest urgency: the real calendar (working hours, days off, time off, the day caps, the
// booking lead and every live hold or booking), the same list the bot offers; null when new bookings are paused or nothing is free within
// 7 days. No personal data. Kept in the edge cache for 5 minutes, so the database is read at most once per 5 minutes per data centre.
// CORS only for the website itself (disha-dira.com and www.disha-dira.com).
import type { Context } from "hono";
import { loadPrices } from "./business";
import { config } from "./config";
import type { Env } from "./env";
import { availableSlots, istDay } from "./slots";
import { bookingsOpen } from "./switches";

export const NEXT_FREE_ORIGINS = ["https://disha-dira.com", "https://www.disha-dira.com"];
export const NEXT_FREE_SECONDS = 300;
const DAY = 86_400_000;

// "2026-12-02T09:00:00Z" → "2026-12-02T14:30:00+05:30" (India time, as the website shows it).
export const istIso = (utc: string) => new Date(Date.parse(utc) + 330 * 60_000).toISOString().slice(0, 19) + "+05:30";

// The first free call within 7 days of nowMs, or null. Only bookable times: at least the booking lead from now, and not on a day off.
export async function nextFreeCall(env: Env, nowMs: number): Promise<string | null> {
  if (!(await bookingsOpen(env))) return null;
  const until = nowMs + 7 * DAY;
  for (let i = 0; i < 7; i++) {
    const ymd = istDay(nowMs + i * DAY);
    const free = await availableSlots(env.DB, "CALL", ymd, nowMs + config.booking.leadMinutes * 60_000, nowMs);
    const first = free.find((s) => Date.parse(s.startUtc) <= until);
    if (first) return istIso(first.startUtc);
  }
  return null;
}

export async function nextFreeRoute(c: Context<{ Bindings: Env }>): Promise<Response> {
  const key = new Request("https://next-free.internal/v1");
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default: Cache }).default : null;
  let body = cache ? await (await cache.match(key))?.text() : undefined;
  if (!body) {
    let call: string | null = null;
    try {
      await loadPrices(c.env); // the catalogue: the call's length and daily limit
      call = await nextFreeCall(c.env, Date.now());
    } catch {
      call = null; // the website then shows nothing
    }
    body = JSON.stringify({ call });
    if (cache) {
      const put = cache.put(key, new Response(body, { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${NEXT_FREE_SECONDS}` } }));
      try {
        c.executionCtx.waitUntil(put);
      } catch {
        await put;
      }
    }
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": `public, max-age=${NEXT_FREE_SECONDS}`,
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };
  const origin = c.req.header("Origin");
  if (origin && NEXT_FREE_ORIGINS.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(body, { headers });
}
