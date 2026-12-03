import type { Context } from "hono";
import type { Env } from "../env";
import { iso } from "../slots";
import { applyTarotPay, isTarotLink, tellTarotPayer } from "../tarot/passes";
import { applySubEvent } from "../tarot/subs";
import { applyDailyEvent } from "../tarot/daily";
import { applyGiftPay, isGiftLink } from "../gift";
import { applyStatus } from "./apply";
import { applyRefundEvent } from "./refund";
import { razorpay } from "./razorpay";
import type { PaymentProvider } from "./provider";

type C = Context<{ Bindings: Env }>;

export async function razorpayWebhook(c: C, provider: PaymentProvider = razorpay(c.env)) {
  const raw = await c.req.text(); // raw body first; nothing is parsed or stored before the signature check
  const res = await provider.verifyWebhook(raw, c.req.raw.headers);
  if (!res.ok) return res.reason === "SIGNATURE" ? c.text("invalid signature", 401) : c.text("bad payload", 400);
  if ("ignored" in res) {
    // Ticket 74: a verified subscription.* event for the tarot game's autopay (idempotent: each paid cycle is added once).
    if (/"event"\s*:\s*"subscription\./.test(raw)) {
      try {
        if ((await applyDailyEvent(c.env, raw)) === "ignored") await applySubEvent(c.env, raw); // ticket 96: notes.app "daily" first
      } catch {
        return c.text("retry", 500);
      }
    }
    return c.text("ok"); // genuine event we do not act on: acknowledge so Razorpay does not retry it
  }
  const db = c.env.DB;
  const refund = "refund" in res ? res.refund : null;
  const ev = "event" in res ? res.event : null;
  const key = (refund ?? ev!).key;

  const ins = await db
    .prepare("INSERT OR IGNORE INTO events (provider, event_key, payload) VALUES ('razorpay', ?1, ?2)")
    .bind(key, JSON.stringify(refund ? { refund_id: refund.refundId, status: refund.status } : { link_id: ev!.linkId, status: ev!.status, payment_id: ev!.orderId ?? null }))
    .run();
  if (!ins.meta.changes) {
    const row = await db.prepare("SELECT status FROM events WHERE provider = 'razorpay' AND event_key = ?1").bind(key).first<{ status: string }>();
    if (row?.status === "PROCESSED") return c.text("ok"); // replay: no effects
  }
  try {
    if (refund) await applyRefundEvent(c.env, refund.refundId, refund.status);
    else if (isTarotLink(ev!.linkId)) {
      // ticket 62: a tarot pass, not a booking; ticket 68: and a short thank-you on WhatsApp inside the service window
      if ((await applyTarotPay(db, ev!)) === "PASS") await tellTarotPayer(c.env, ev!.linkId).catch(() => undefined);
    }
    else if (isGiftLink(ev!.linkId)) await applyGiftPay(c.env, ev!); // ticket 79: a gift call bought for someone
    else await applyStatus(c.env, provider, ev!);
    await db.prepare("UPDATE events SET status = 'PROCESSED', error = NULL, processed_at = ?2 WHERE provider = 'razorpay' AND event_key = ?1").bind(key, iso(Date.now())).run();
    return c.text("ok");
  } catch (e) {
    await db.prepare("UPDATE events SET status = 'FAILED', error = ?2 WHERE provider = 'razorpay' AND event_key = ?1").bind(key, String(e).slice(0, 200)).run();
    return c.text("retry", 500); // Razorpay redelivers; every step is idempotent
  }
}
