// Ticket 80 (CONTRACT v48): a kind way to cancel a day. The owner, or the practitioner for her own calendar (set_hours, as days off), taps
// "Can't take calls today" on Today (or "Can't take calls this day" on the Calendar's day view, today or a later day), sees that day's
// bookings on a confirm screen, and confirms. Each customer gets one kind message inside the 24-hour window: "Shantha Rao is unwell today
// and can't make your call. We're sorry. Pick a new time — it's free." [Pick a new time] [Refund instead]. No approved template fits
// (there is no reschedule template), so a customer whose window is closed is listed for the team to call (a DAY_CANCEL_CALL item each).
// The day then becomes a day off (src/holidays.ts). Audited DAY_CANCELLED (counts only).
// Pick a new time: the bot's own day and time steps; the move is free and not counted (a ₹99 call keeps its one reschedule, a single
// session its one move) and the 3-hour rule does not apply (we cancelled, not her). Refund instead: the ₹99 call or the paid session is
// cancelled and its payment refunded in full (reason DAY_CANCELLED); a package session goes back to the package. Each booking once.
import type { D1Database } from "@cloudflare/workers-types";
import { html } from "hono/html";
import { can, type Member } from "./auth";
import { loadConv, sendDays, sendTimes } from "./booking";
import { isSeeded } from "./catalogue";
import type { ConsoleCtx } from "./console"; // types only: src/daycancel-page.ts has the console routes
import { consoleLang } from "./console-copy";
import { copyFor, langOf, rupees } from "./copy";
import type { Env } from "./env";
import { holidayBounds } from "./holidays";
import { cancelCredit, cancelSingle, loadSession, moveSession } from "./mybookings";
import { creditBalance } from "./packages";
import type { PaymentProvider } from "./pay/provider";
import { razorpay } from "./pay/razorpay";
import { requestRefund } from "./pay/refund";
import { raiseAttention, sendMessage, type Out } from "./send";
import { formatIstLang, holdSlot, iso, isHoliday, istDay } from "./slots";
import { config } from "./config";
import { button } from "./ui";

export const DAY_CANCEL_CALL = "DAY_CANCEL_CALL"; // the attention kind: target dc:<id>, a customer to call (WhatsApp window closed)

// ---------- the customer's words (Hindi to be read by a native speaker) ----------
export const DAY_CANCEL_COPY = {
  en: {
    msg: (when: string, what: "call" | "session") => `Shantha Rao is unwell ${when} and can't make your ${what}. We're sorry. Pick a new time — it's free.`,
    today: "today",
    onDay: (day: string) => `on ${day}`,
    btnMove: "Pick a new time",
    btnRefund: "Refund instead",
    noCharge: "Your call is cancelled. As you were going to pay after the call, there is nothing to refund.", // ticket 103
    refunded: (amount: string) => `Your refund of ${amount} has been started. It goes back to your original payment method, and how long it takes depends on your bank.`,
    credit: (left: number) => `Done. The session is back in your package: ${left} sessions left. Book a new one whenever you like.`,
    gone: "This booking has already been changed. If you need help, tap Talk to a person in the menu.",
  },
  hi: {
    msg: (when: string, what: "call" | "session") => `शांता राव जी की तबीयत ${when} ठीक नहीं है, इसलिए वे ${what === "call" ? "आपकी कॉल" : "आपका सेशन"} नहीं ले पाएँगी। हमें खेद है। नया समय चुनें — इसका कोई शुल्क नहीं।`,
    today: "आज",
    onDay: (day: string) => `${day} को`,
    btnMove: "नया समय चुनें",
    btnRefund: "रिफ़ंड चाहिए",
    noCharge: "आपकी कॉल रद्द हो गई है। आपको भुगतान कॉल के बाद करना था, इसलिए कुछ भी वापस करने की ज़रूरत नहीं है।",
    refunded: (amount: string) => `आपके ${amount} के रिफ़ंड की प्रक्रिया शुरू हो गई है। यह राशि आपके भुगतान के तरीके में वापस जाएगी, और कितना समय लगेगा यह आपके बैंक पर निर्भर करता है।`,
    credit: (left: number) => `हो गया। सेशन आपके पैकेज में वापस आ गया है: ${left} सेशन बचे हैं। जब चाहें नया बुक करें।`,
    gone: "यह बुकिंग पहले ही बदल चुकी है। मदद चाहिए तो मेन्यू में 'किसी व्यक्ति से बात करें' दबाएँ।",
  },
};
export const words = (locale: string | null | undefined) => DAY_CANCEL_COPY[langOf(locale)];

// ---------- the console's words ----------
export const CONSOLE = {
  en: {
    btnToday: "Can't take calls today",
    btnDay: "Can't take calls this day",
    title: (day: string) => `Cancel ${day}?`,
    effect:
      "Each person below gets a kind WhatsApp message: Shantha Rao is unwell and can't make it, with a button to pick a new time (free) or ask for a refund. Someone whose WhatsApp window is closed can't be messaged: they're listed for you to call. The day then becomes a day off.",
    confirmEffect: "The messages go now, and the day becomes a day off.",
    willTell: "Gets the message",
    mustCall: "WhatsApp window closed: call her",
    none: "Nothing is booked that day. Confirming only marks it as a day off.",
    confirm: "Yes, cancel the day",
    back: "Back to Today",
    done: (told: number, toCall: number) => `Day cancelled and marked as a day off. ${told} told on WhatsApp, ${toCall} to call.`,
    states: { TOLD: "Told on WhatsApp", TO_CALL: "To call: WhatsApp window closed", MOVED: "Moved to a new time", REFUNDED: "Refunded" } as Record<string, string>,
    kind: { CALL: "Call", SESSION: "Session" } as Record<string, string>,
    bad: "That day can't be cancelled from here.",
  },
  hi: {
    btnToday: "आज कॉल नहीं ले सकतीं",
    btnDay: "इस दिन कॉल नहीं ले सकतीं",
    title: (day: string) => `${day} रद्द करें?`,
    effect:
      "नीचे हर व्यक्ति को WhatsApp पर एक नरम संदेश जाएगा: शांता राव जी की तबीयत ठीक नहीं है, साथ में नया समय चुनने (मुफ़्त) या रिफ़ंड का बटन। जिनकी WhatsApp विंडो बंद है उन्हें संदेश नहीं जा सकता: उन्हें आपको कॉल करना होगा, वे सूची में हैं। फिर यह दिन छुट्टी का दिन बन जाएगा।",
    confirmEffect: "संदेश अभी जाएँगे, और यह दिन छुट्टी का दिन बन जाएगा।",
    willTell: "संदेश जाएगा",
    mustCall: "WhatsApp विंडो बंद: कॉल करें",
    none: "उस दिन कुछ बुक नहीं है। पक्का करने पर सिर्फ़ छुट्टी का दिन लग जाएगा।",
    confirm: "हाँ, दिन रद्द करें",
    back: "आज पर वापस",
    done: (told: number, toCall: number) => `दिन रद्द हुआ और छुट्टी का दिन लग गया। ${told} को WhatsApp पर बताया, ${toCall} को कॉल करना है।`,
    states: { TOLD: "WhatsApp पर बताया", TO_CALL: "कॉल करें: WhatsApp विंडो बंद", MOVED: "नए समय पर", REFUNDED: "रिफ़ंड हुआ" } as Record<string, string>,
    kind: { CALL: "कॉल", SESSION: "सेशन" } as Record<string, string>,
    bad: "यह दिन यहाँ से रद्द नहीं हो सकता।",
  },
};
export const DAY_CANCEL_CONSOLE = CONSOLE;

const HOUR = 3_600_000;
// Who: set_hours, as days off (the owner; the practitioner for her own calendar; never staff). A practitioner's own bookings only.
export const mayCancelDay = (m: Member) => can(m, "set_hours", { practitionerId: m.id }) === "yes";
export const mine = (m: Member, b: { practitionerId: number | null }) => m.role !== "PRACTITIONER" || b.practitionerId === null || b.practitionerId === m.id;
export const okDay = (ymd: string | undefined, nowMs = Date.now()): ymd is string => {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const b = holidayBounds(nowMs);
  return ymd >= b.min && ymd <= b.max;
};
export const inWindow = (lastUserAt: string | null, nowMs: number) => !!lastUserAt && nowMs - Date.parse(lastUserAt) < config.windowHours * HOUR;

// The button on Today and the Calendar's day: "" for whoever may not.
export async function dayCancelButton(c: ConsoleCtx, ymd: string): Promise<unknown> {
  const m = c.get("member");
  if (!mayCancelDay(m) || !okDay(ymd) || (await isHoliday(c.env.DB, ymd))) return "";
  const k = CONSOLE[consoleLang(m.locale)];
  return html`<div class="acts">${button({ label: ymd === istDay(Date.now()) ? k.btnToday : k.btnDay, href: `/app/day-cancel?d=${ymd}` })}</div>`;
}

export type Item = { id: number; kind: "CALL" | "SESSION"; bookingId: number; conv: number; state: string };

// ---------- the bot: her taps ----------
const TAP = /^dc_(mv|rf)_(\d+)$|^dc_dy_(\d+)_(\d{4}-\d{2}-\d{2})$|^dc_tm_(\d+)_(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)$/;

type Live = { kind: "CALL" | "SESSION"; startUtc: string; slotId: number; state: string; serviceKey: string | null; origin: string | null };
async function liveBooking(db: D1Database, it: Item): Promise<Live | null> {
  const sql =
    it.kind === "CALL"
      ? "SELECT 'CALL' AS kind, s.start_utc AS startUtc, s.id AS slotId, i.state, NULL AS serviceKey, NULL AS origin FROM intros i JOIN slots s ON s.id = i.slot_id WHERE i.id = ?1 AND i.conversation_id = ?2 AND i.state IN ('PAID', 'RESCHEDULED')"
      : "SELECT 'SESSION' AS kind, s.start_utc AS startUtc, s.id AS slotId, se.state, se.service_key AS serviceKey, se.origin FROM sessions se JOIN slots s ON s.id = se.slot_id WHERE se.id = ?1 AND se.conversation_id = ?2 AND se.state IN ('CONFIRMED', 'CREDIT_BOOKED')";
  return db.prepare(sql).bind(it.bookingId, it.conv).first<Live>();
}

// A ₹99 call moved by us: the same guarded hold, then the call points at the new slot; its one reschedule is not used.
async function freeMoveCall(db: D1Database, convId: number, introId: number, oldSlot: number, startUtc: string, nowMs: number): Promise<boolean> {
  const hold = await holdSlot(db, { kind: "CALL", startUtc, ownerId: convId, nowMs });
  if (!hold.ok) return false;
  const slot = await db.prepare("SELECT id FROM slots WHERE kind = 'CALL' AND start_utc = ?1 AND owner_id = ?2").bind(startUtc, convId).first<{ id: number }>();
  const now = iso(nowMs);
  const [moved] = await db.batch([
    db.prepare("UPDATE intros SET slot_id = ?2, updated_at = ?3 WHERE id = ?1 AND slot_id = ?4 AND state IN ('PAID', 'RESCHEDULED')").bind(introId, slot?.id ?? 0, now, oldSlot),
    db.prepare("UPDATE slots SET state = 'BOOKED', hold_until = NULL WHERE id = ?1 AND state = 'HELD' AND EXISTS (SELECT 1 FROM intros WHERE id = ?2 AND slot_id = ?1)").bind(slot?.id ?? 0, introId),
    db.prepare("UPDATE slots SET state = 'HELD', hold_until = ?2 WHERE id = ?1 AND state = 'BOOKED' AND NOT EXISTS (SELECT 1 FROM intros WHERE id = ?3 AND slot_id = ?1)").bind(oldSlot, now, introId),
  ]);
  if (!moved.meta.changes) {
    await db.prepare("UPDATE slots SET hold_until = ?2 WHERE id = ?1 AND state = 'HELD'").bind(slot?.id ?? 0, now).run();
    return false;
  }
  return true;
}

export async function dayCancelChoice(env: Env, choice: string | null, convId: number, msgId: string, provider: PaymentProvider = razorpay(env)): Promise<boolean> {
  const t = TAP.exec(choice ?? "");
  if (!t) return false;
  const db = env.DB;
  const id = Number(t[2] ?? t[3] ?? t[5]);
  const it = await db.prepare("SELECT id, kind, booking_id AS bookingId, conversation_id AS conv, state FROM day_cancels WHERE id = ?1").bind(id).first<Item>();
  if (!it || it.conv !== convId) return true; // someone else's button: nothing
  const conv = (await loadConv(db, convId))!;
  const w = words(conv.locale);
  const cp = copyFor(conv.locale);
  const lang = langOf(conv.locale);
  const send = (out: Out, step: string) => sendMessage(env, convId, out, `${msgId}:${step}`);
  const b = it.state === "TOLD" || it.state === "TO_CALL" ? await liveBooking(db, it) : null;
  if (!b) {
    await send({ type: "text", text: w.gone }, "dc-gone");
    return true;
  }
  const svc = b.serviceKey && !isSeeded(b.serviceKey) ? b.serviceKey : undefined;
  const settle = (state: "MOVED" | "REFUNDED") =>
    db.batch([
      db.prepare("UPDATE day_cancels SET state = ?2, done_at = ?3 WHERE id = ?1").bind(it.id, state, iso(Date.now())),
      db.prepare("UPDATE attention SET resolved_at = ?2 WHERE kind = ?3 AND target = ?1 AND resolved_at IS NULL").bind(`dc:${it.id}`, iso(Date.now()), DAY_CANCEL_CALL),
    ]);
  if (t[1] === "mv") {
    await sendDays(env, conv, b.kind, (ymd) => `dc_dy_${it.id}_${ymd}`, msgId, svc);
    return true;
  }
  if (t[3]) {
    if (!(await sendTimes(env, conv, b.kind, t[4], (u) => `dc_tm_${it.id}_${u}`, `dc_mv_${it.id}`, msgId, svc))) {
      await send({ type: "text", text: cp.slotTaken }, "dc-taken");
      await sendDays(env, conv, b.kind, (ymd) => `dc_dy_${it.id}_${ymd}`, `${msgId}:again`, svc);
    }
    return true;
  }
  if (t[5]) {
    const startUtc = t[6];
    const nowMs = Date.now();
    let moved = false;
    if (b.kind === "CALL") moved = await freeMoveCall(db, convId, it.bookingId, b.slotId, startUtc, nowMs);
    else {
      const ses = await loadSession(db, convId, it.bookingId);
      moved = !!ses && (await moveSession(db, convId, ses, startUtc, nowMs, { free: true }));
    }
    if (!moved) {
      await send({ type: "text", text: cp.slotTaken }, "dc-taken");
      await sendTimes(env, conv, b.kind, istDay(Date.parse(startUtc)), (u) => `dc_tm_${it.id}_${u}`, `dc_mv_${it.id}`, `${msgId}:again`, svc);
      return true;
    }
    await settle("MOVED");
    const p = formatIstLang(startUtc, lang);
    await send({ type: "text", text: b.kind === "CALL" ? cp.rescheduled(p.day, p.time) : cp.moved(p.day, p.time) }, "dc-moved");
    return true;
  }
  // Refund instead.
  const nowMs = Date.now();
  if (b.kind === "SESSION" && b.origin === "CREDIT") {
    if (!(await cancelCredit(db, convId, it.bookingId, nowMs, { anyTime: true }))) {
      await send({ type: "text", text: w.gone }, "dc-gone");
      return true;
    }
    await settle("REFUNDED");
    await send({ type: "text", text: w.credit(await creditBalance(db, convId)) }, "dc-credit");
    return true;
  }
  let payId: number | null;
  if (b.kind === "SESSION") payId = await cancelSingle(db, convId, it.bookingId, nowMs, { anyTime: true });
  else {
    const now = iso(nowMs);
    const [res] = await db.batch([
      db.prepare("UPDATE intros SET state = 'CANCELLED_BY_US', updated_at = ?3 WHERE id = ?1 AND conversation_id = ?2 AND state IN ('PAID', 'RESCHEDULED')").bind(it.bookingId, convId, now),
      db.prepare("UPDATE slots SET state = 'HELD', hold_until = ?2 WHERE id = ?1 AND state = 'BOOKED' AND EXISTS (SELECT 1 FROM intros WHERE id = ?3 AND state = 'CANCELLED_BY_US' AND updated_at = ?2)").bind(b.slotId, now, it.bookingId),
    ]);
    payId = res.meta.changes
      ? (await db.prepare("SELECT id FROM payments WHERE purpose = 'INTRO' AND target_id = ?1 AND state = 'PAID' ORDER BY id LIMIT 1").bind(it.bookingId).first<{ id: number }>())?.id ?? 0
      : null;
  }
  if (payId === null) {
    await send({ type: "text", text: w.gone }, "dc-gone");
    return true;
  }
  // Ticket 103: a call booked to pay after it has nothing to refund.
  if (!payId && b.kind === "CALL" && (await db.prepare("SELECT 1 FROM intros WHERE id = ?1 AND pay_after = 1").bind(it.bookingId).first())) {
    await settle("REFUNDED");
    await send({ type: "text", text: w.noCharge }, "dc-nocharge");
    return true;
  }
  await settle("REFUNDED");
  const amount = payId ? (await db.prepare("SELECT COALESCE(paid_paise, amount_paise) AS p FROM payments WHERE id = ?1").bind(payId).first<{ p: number }>())?.p ?? 0 : 0;
  if (payId > 0) {
    try {
      await requestRefund(env, provider, payId, "DAY_CANCELLED", "customer");
    } catch {
      await raiseAttention(db, "CANCEL_REFUND_FAILED", `${b.kind === "CALL" ? "intro" : "session"}:${it.bookingId}`);
    }
  } else await raiseAttention(db, "CANCEL_NO_PAYMENT", `${b.kind === "CALL" ? "intro" : "session"}:${it.bookingId}`);
  await send({ type: "text", text: w.refunded(rupees(amount)) }, "dc-refund");
  return true;
}
