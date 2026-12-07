// Ticket 103: "talk first, pay after" for the Karmic Clarity Call, while PAY_AFTER is "true" (CONTRACT v71).
// Rohit, 7 Dec 2026: the first ads brought 578 clicks and no bookings; paying ₹99 to a stranger before speaking to her is the biggest
// trust hurdle, so the call is booked at once and the ₹99 link goes out after the call.
//   Booking: the time she picks is booked straight away (slot BOOKED, intro PAID with pay_after = 1, no payment row yet), with the usual
//   photo, confirmation (saying she pays after the call), questions and the team's phone alert.
//   After the call (src/outcomes.ts): "Suggest a session" sends the ₹99 link first, then the session options; "Not the right fit" means
//   there is nothing to pay (it was refunded before); a missed call is offered a new time as before; RUDE blocks, as before.
//   Paying (src/pay/apply.ts): a thank-you, nothing else to book. An after-call link that ends unpaid is the owner's item, never a message.
// Not offered (the usual pay-first steps instead) to someone with an earlier pay-after call that was missed, rude, or is still unpaid
// after "Suggest a session"; a gift still books first. Sessions and packages are always paid first.
import type { D1Database } from "@cloudflare/workers-types";
import { prices } from "./business";
import { copyFor, langOf, rupees, type Lang } from "./copy";
import type { Env } from "./env";
import { startIntent } from "./intent";
import { queueBookingAlert } from "./alerts";
import { contactFor } from "./pay/razorpay";
import type { PaymentProvider } from "./pay/provider";
import { customerPayLink, paidReturnUrl } from "./paylink";
import { raiseAttention, sendMessage, sendOrTemplate } from "./send";
import { formatIstLang, iso } from "./slots";
import { sendCoachPhoto, warmConfirmation } from "./warm";

export const payAfterOn = (env: { PAY_AFTER?: string }) => env.PAY_AFTER === "true";
const LINK_DAYS = 7; // how long the after-call ₹99 link stays open
const nowIso = () => iso(Date.now());
const PAID_LIKE = "('PAID','REFUND_PENDING','REFUNDED','REFUND_FAILED')";

// Whether this person may book the next call to pay after it. No: an earlier pay-after call she missed, was blocked for, or that is
// still unpaid after Shantha suggested a session.
export async function payAfterAllowed(db: D1Database, convId: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM intros i WHERE i.conversation_id = ?1 AND i.pay_after = 1
         AND (i.state IN ('MISSED', 'RUDE')
           OR (i.state = 'CALLED_SESSION' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.purpose = 'INTRO' AND p.target_id = i.id AND p.state IN ${PAID_LIKE})))
       LIMIT 1`,
    )
    .bind(convId)
    .first();
  return row === null;
}

// The held time becomes a booking with nothing paid yet. Returns false (nothing changed) if the hold is no longer this person's.
export async function bookPayAfter(env: Env, convId: number, introId: number, slotId: number, startUtc: string, locale: string): Promise<boolean> {
  const db = env.DB;
  const now = nowIso();
  const [slot] = await db.batch([
    db.prepare("UPDATE slots SET state = 'BOOKED', hold_until = NULL WHERE id = ?1 AND owner_id = ?2 AND state = 'HELD' AND hold_until > ?3").bind(slotId, convId, now),
    db.prepare("UPDATE intros SET state = 'PAID', pay_after = 1, updated_at = ?2 WHERE id = ?1 AND state = 'HELD' AND changes() > 0").bind(introId, now),
  ]);
  if (!slot.meta.changes) return false;
  const lang: Lang = langOf(locale);
  const en = formatIstLang(startUtc, "en");
  const hi = formatIstLang(startUtc, "hi");
  const p = lang === "hi" ? hi : en;
  const callLang = (await db.prepare("SELECT call_lang AS l FROM intros WHERE id = ?1").bind(introId).first<{ l: string | null }>())?.l;
  const key = `after:${introId}`;
  await sendCoachPhoto(env, convId, key);
  const res = await sendOrTemplate(
    env,
    convId,
    { type: "text", text: warmConfirmation(env, lang, copyFor(lang).afterConfirmed(p.day, p.time, langOf(callLang ?? locale))) },
    { type: "template", name: "call_booked", params: [en.day, en.time], paramsHi: [hi.day, hi.time] },
    key,
  );
  if (res === "SENT" || res === "UNKNOWN") await startIntent(env, convId, introId);
  await queueBookingAlert(env, "CALL", introId, Date.now(), true).catch(() => 0);
  return true;
}

// After the call: the ₹99 link, open for LINK_DAYS days. Never twice for one call (the link id is the call's).
export async function sendAfterLink(env: Env, provider: PaymentProvider, introId: number, dedupeKey: string): Promise<boolean> {
  const db = env.DB;
  const intro = await db
    .prepare("SELECT i.conversation_id AS conv, c.locale, c.display_name AS name, c.wa_id AS waId FROM intros i JOIN conversations c ON c.id = i.conversation_id WHERE i.id = ?1 AND i.pay_after = 1")
    .bind(introId)
    .first<{ conv: number; locale: string; name: string | null; waId: string }>();
  if (!intro) return false;
  const linkId = `di-after-${introId}`;
  const amount = prices().intro;
  await db
    .prepare("INSERT INTO payments (provider, purpose, target_id, provider_link_id, amount_paise) SELECT 'razorpay', 'INTRO', ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM payments WHERE provider_link_id = ?2)")
    .bind(introId, linkId, amount)
    .run();
  const pay = await db.prepare("SELECT id, state FROM payments WHERE provider_link_id = ?1").bind(linkId).first<{ id: number; state: string }>();
  if (!pay || pay.state !== "CREATING") return false;
  const until = iso(Date.now() + LINK_DAYS * 86_400_000);
  try {
    const link = await provider.createLink({
      linkId,
      amountPaise: amount,
      purpose: "Disha Dira call (paid after the call)",
      customerName: intro.name ?? "Customer",
      customerPhone: contactFor(intro.waId),
      expiresAtUtc: until,
      callbackUrl: paidReturnUrl(env, "after"),
    });
    await db.prepare("UPDATE payments SET state = 'PENDING', updated_at = ?2 WHERE id = ?1 AND state = 'CREATING'").bind(pay.id, nowIso()).run();
    const url = await customerPayLink(env, pay.id, link.url, until);
    const cp = copyFor(intro.locale);
    await sendMessage(env, intro.conv, { type: "cta", body: cp.afterPayBody(rupees(amount), url), label: cp.afterPayLabel(rupees(amount)), url }, dedupeKey);
    return true;
  } catch {
    await db.prepare("UPDATE payments SET state = 'FAILED', updated_at = ?2 WHERE id = ?1 AND state = 'CREATING'").bind(pay.id, nowIso()).run();
    await raiseAttention(db, "AFTER_LINK_FAILED", `intro:${introId}`);
    return false;
  }
}

// Whether a call was booked to pay after it.
export async function isPayAfter(db: D1Database, introId: number): Promise<boolean> {
  return (await db.prepare("SELECT 1 FROM intros WHERE id = ?1 AND pay_after = 1").bind(introId).first()) !== null;
}

// "Not the right fit" on a pay-after call: there is nothing to pay. One short thank-you.
export async function tellNothingToPay(env: Env, convId: number, locale: string, dedupeKey: string): Promise<void> {
  await sendMessage(env, convId, { type: "text", text: copyFor(locale).afterNotFit }, dedupeKey);
}

// The after-call ₹99 is paid: a thank-you, once per payment.
export async function thankAfterPaid(env: Env, paymentId: number, convId: number): Promise<void> {
  const conv = await env.DB.prepare("SELECT locale FROM conversations WHERE id = ?1").bind(convId).first<{ locale: string }>();
  await sendMessage(env, convId, { type: "text", text: copyFor(conv?.locale).afterPaidThanks }, `paid:${paymentId}`);
}

