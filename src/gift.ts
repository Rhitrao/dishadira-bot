// Ticket 79 (CONTRACT v47): Gift a Karmic Clarity Call (with KARMIC_FRONT_DOOR "true").
//  Buyer: Sessions & packages → "Gift a call to someone" → the first name the note should show (typed) → a ₹99 Razorpay payment link
//    ("Disha Dira gift call", our reference "gf_" + 16 letters and digits, 30 minutes). On payment (verified webhook, or the 2-minute cron's
//    status read) the gift gets a code (8 characters from an alphabet with no 0/O or 1/I, single use, valid 90 days) and the buyer gets a
//    note to forward: "A 15-minute Karmic Clarity Call with Shantha Rao, a gift from <name>", with a wa.me link that fills in "GIFT <code>".
//    Outside the 24-hour window the note can't go (no template): the team gets the usual OUTSIDE_WINDOW item and the console's Payments.
//  Recipient: "GIFT <code>" (her first message, or any later one) → a welcome, the code is marked used (tied to her chat), and the normal
//    Clarity Call booking starts; at the time step the payment is skipped: the gift's verified Razorpay payment is recorded as the call's
//    payment (purpose INTRO, the buyer's pay_ id), so refunds and cancellations follow the ₹99 call's rules (money goes back to the buyer's
//    card). A gift never used in 90 days: the buyer may ask for a refund; the owner does it in Razorpay (Payments lists unused gifts).
import { paidReturnUrl } from "./paylink";
import type { D1Database, D1Result } from "@cloudflare/workers-types";
import { prices } from "./business";
import { config } from "./config";
import { langOf, rupees, type Lang } from "./copy";
import type { Env } from "./env";
import { cleanName } from "./intent";
import type { PayStatus, PaymentProvider } from "./pay/provider";
import { contactFor } from "./pay/razorpay";
import { bookGiftIntro } from "./pay/apply";
import { botAudit } from "./safety";
import { sendMessage, type Out } from "./send";
import { formatIstLang, iso } from "./slots";
import { clearStep, sendStep } from "./steps";
import { bookingsOpen } from "./switches";
import { frontDoorOn } from "./frontdoor";

const G = config.gift;
const DAY = 86_400_000;
// 32 characters, none that read alike (no 0/O, no 1/I): 8 of them give 32^8 ≈ 10^12 codes.
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const LINK_MINUTES = 30;

function randomFrom(alphabet: string, n: number): string {
  const out: string[] = [];
  const limit = 256 - (256 % alphabet.length); // no bias
  while (out.length < n) for (const x of crypto.getRandomValues(new Uint8Array(32))) if (x < limit && out.length < n) out.push(alphabet[x % alphabet.length]);
  return out.join("");
}
export const newGiftCode = () => randomFrom(CODE_ALPHABET, 8);
export const newGiftLinkId = () => `gf_${randomFrom("abcdefghijklmnopqrstuvwxyz0123456789", 16)}`;
export const isGiftLink = (linkId: string) => /^gf_[a-z0-9]{16}$/.test(linkId);
// "GIFT AB3K7QXP", "gift ab3k-7qxp", the whole message only. The code as stored (upper case), or null.
export function giftCodeIn(text: string | null | undefined): string | null {
  const m = /^\s*(?:gift|गिफ्ट|गिफ़्ट)\s*[:#-]?\s*([a-z0-9]{4})[\s-]?([a-z0-9]{4})\s*[.!]?\s*$/i.exec(text ?? "");
  return m ? `${m[1]}${m[2]}`.toUpperCase() : null;
}
export const giftLink = (code: string) => `https://wa.me/${config.businessNumber.replace(/\D/g, "")}?text=${encodeURIComponent(`GIFT ${code}`)}`;

// ---------- the words (Hindi to be read by a native speaker) ----------
export const GIFT_COPY = {
  en: {
    row: "Gift a call to someone",
    rowDesc: (p: string) => `${p} · a 15-min Karmic Clarity Call as a gift`,
    askName: "How lovely. Which first name should the gift note show? Please type it (for example, your own first name).",
    badName: "Please type just a first name, in letters (for example, Asha).",
    payBody: (name: string, p: string, link: string) =>
      `Your gift: a 15-minute Karmic Clarity Call with Shantha Rao, a gift from ${name}.\n\nTap "Pay ${p}" to open Razorpay's secure payment page (the link works for ${LINK_MINUTES} minutes). After payment we'll send you a note to forward.\n\nIf the button does not open, use this link: ${link}`,
    payLabel: (p: string) => `Pay ${p}`,
    payFailed: "Sorry, the payment link could not be made just now. Please try again in a few minutes.",
    paidThanks: (until: string) => `Thank you, your gift is paid. Please forward the next message to the person it's for. The gift can be used until ${until}.`,
    note: (name: string, link: string) =>
      `A 15-minute Karmic Clarity Call with Shantha Rao, a gift from ${name}. It's a voice call by phone (audio only), at a time you choose. To use it, open this link and send the message: ${link}`,
    welcome: "Welcome to Disha Dira. Someone has gifted you a 15-minute Karmic Clarity Call with Shantha Rao, a voice call by phone (audio only). It is already paid. Let's choose a time.",
    unknown: "That gift code isn't one we know. Please check it, or ask the person who sent it.",
    used: "This gift has already been used. If you think that's a mistake, tap Talk to a person in the menu.",
    expired: "This gift code has expired (a gift can be used for 90 days). The person who gave it may ask us for a refund.",
    already: "You already have this gift. Let's choose a time for your call.",
  },
  hi: {
    row: "किसी को कॉल गिफ़्ट करें",
    rowDesc: (p: string) => `${p} · 15 मिनट की कार्मिक क्लैरिटी कॉल, गिफ़्ट`,
    askName: "बहुत अच्छा। गिफ़्ट नोट पर कौन-सा पहला नाम लिखा जाए? कृपया टाइप करें (जैसे, आपका अपना पहला नाम)।",
    badName: "कृपया सिर्फ़ एक पहला नाम अक्षरों में लिखें (जैसे, आशा)।",
    payBody: (name: string, p: string, link: string) =>
      `आपका गिफ़्ट: शांता राव जी के साथ 15 मिनट की कार्मिक क्लैरिटी कॉल, ${name} की ओर से।\n\nRazorpay का सुरक्षित भुगतान पेज खोलने के लिए "${p} भुगतान करें" दबाएँ (लिंक ${LINK_MINUTES} मिनट तक चलेगा)। भुगतान के बाद हम आपको आगे भेजने के लिए एक नोट भेजेंगे।\n\nअगर बटन न खुले, तो यह लिंक खोलें: ${link}`,
    payLabel: (p: string) => `${p} भुगतान करें`,
    payFailed: "माफ़ कीजिए, अभी भुगतान लिंक नहीं बन सका। कृपया कुछ मिनट बाद फिर कोशिश करें।",
    paidThanks: (until: string) => `धन्यवाद, आपके गिफ़्ट का भुगतान हो गया। कृपया अगला मैसेज उन्हें फ़ॉरवर्ड करें जिनके लिए यह गिफ़्ट है। यह गिफ़्ट ${until} तक इस्तेमाल हो सकता है।`,
    note: (name: string, link: string) =>
      `शांता राव जी के साथ 15 मिनट की कार्मिक क्लैरिटी कॉल, ${name} की ओर से एक गिफ़्ट। यह फ़ोन पर वॉइस कॉल है (सिर्फ़ आवाज़), आपके चुने हुए समय पर। इस्तेमाल करने के लिए यह लिंक खोलें और मैसेज भेज दें: ${link}`,
    welcome: "दिशा दिरा में आपका स्वागत है। किसी ने आपको शांता राव जी के साथ 15 मिनट की कार्मिक क्लैरिटी कॉल गिफ़्ट की है, फ़ोन पर वॉइस कॉल (सिर्फ़ आवाज़)। इसका भुगतान हो चुका है। चलिए समय चुनते हैं।",
    unknown: "यह गिफ़्ट कोड हमें नहीं मिला। कृपया इसे जाँच लें, या भेजने वाले से पूछें।",
    used: "यह गिफ़्ट पहले ही इस्तेमाल हो चुका है। अगर आपको लगता है कि यह गलती है, तो मेन्यू में 'किसी व्यक्ति से बात करें' दबाएँ।",
    expired: "इस गिफ़्ट कोड की अवधि खत्म हो गई है (गिफ़्ट 90 दिन तक इस्तेमाल हो सकता है)। देने वाले हमसे रिफ़ंड माँग सकते हैं।",
    already: "यह गिफ़्ट आपके पास पहले से है। चलिए आपकी कॉल का समय चुनते हैं।",
  },
};
const words = (locale: string | null | undefined) => GIFT_COPY[langOf(locale)];
export const giftRow = (lang: Lang) => ({ id: "gift_buy", title: GIFT_COPY[lang].row, description: GIFT_COPY[lang].rowDesc(rupees(prices().intro)) });

// ---------- the buyer ----------
type Gift = {
  id: number; buyer_conv: number; from_name: string | null; code: string | null; amount_paise: number; link_id: string; url: string | null; payment_id: string | null;
  state: string; paid_at: string | null; expires_at: string | null; used_by: number | null; used_at: string | null; intro_id: number | null;
};

// "Gift a call to someone": ask for the first name the note shows.
export async function giftChoice(env: Env, choice: string | null, convId: number, msgId: string): Promise<boolean> {
  if (choice !== "gift_buy") return false;
  const conv = await env.DB.prepare("SELECT locale FROM conversations WHERE id = ?1").bind(convId).first<{ locale: string }>();
  await clearStep(env.DB, convId);
  if (!frontDoorOn(env) || !(await bookingsOpen(env))) return false; // an old button: the menu handlers' fallback
  await sendStep(env, convId, "gift_name", { type: "text", text: words(conv?.locale).askName }, `${msgId}:gift-name`);
  return true;
}

// The typed first name at the open "gift_name" step: the order and its payment link. "pass" when it isn't a name (the usual handling).
export async function giftNameText(env: Env, provider: PaymentProvider, convId: number, text: string, msgId: string, nowMs = Date.now()): Promise<"done" | "pass"> {
  const db = env.DB;
  const conv = await db.prepare("SELECT wa_id, locale FROM conversations WHERE id = ?1").bind(convId).first<{ wa_id: string; locale: string }>();
  if (!conv) return "pass";
  const w = words(conv.locale);
  const name = cleanName(text);
  if (!name || name.split(" ").length > 2) {
    if (text.trim().split(/\s+/).length > 3) return "pass"; // a question or a sentence, not a name: the usual handling
    await sendStep(env, convId, "gift_name", { type: "text", text: w.badName }, `${msgId}:gift-name`);
    return "done";
  }
  await clearStep(db, convId);
  const first = name.split(" ")[0];
  const today = await db.prepare("SELECT COUNT(*) AS n FROM gifts WHERE buyer_conv = ?1 AND created_at > ?2").bind(convId, iso(nowMs - DAY)).first<{ n: number }>();
  if ((today?.n ?? 0) >= G.maxOrdersPerDay) {
    await sendMessage(env, convId, { type: "text", text: w.payFailed }, `${msgId}:gift-limit`);
    return "done";
  }
  const linkId = newGiftLinkId();
  const amount = prices().intro;
  const id = (await db.prepare("INSERT INTO gifts (buyer_conv, from_name, amount_paise, link_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(convId, first, amount, linkId, iso(nowMs)).run()).meta.last_row_id;
  try {
    const link = await provider.createLink({
      linkId, amountPaise: amount, purpose: "Disha Dira gift call", customerName: first, customerPhone: contactFor(conv.wa_id), expiresAtUtc: iso(nowMs + LINK_MINUTES * 60_000),
      callbackUrl: paidReturnUrl(env, "gift"), // ticket 98: a "booking done" page after paying, not a blank screen
    });
    await db.prepare("UPDATE gifts SET state = 'PENDING', url = ?2, updated_at = ?3 WHERE id = ?1").bind(id, link.url, iso(nowMs)).run();
    const p = rupees(amount);
    await sendMessage(env, convId, { type: "cta", body: w.payBody(first, p, link.url), label: w.payLabel(p), url: link.url }, `${msgId}:gift-pay`);
  } catch {
    await db.prepare("UPDATE gifts SET state = 'FAILED', updated_at = ?2 WHERE id = ?1").bind(id, iso(nowMs)).run();
    await sendMessage(env, convId, { type: "text", text: w.payFailed }, `${msgId}:gift-fail`);
  }
  return "done";
}

// A verified webhook or a status read for a gift link: paid in full → the code (once), then the buyer's note; expired → closed.
export async function applyGiftPay(env: Env, ev: PayStatus, nowMs = Date.now()): Promise<"PAID" | "CLOSED" | "NOOP"> {
  const db = env.DB;
  const g = await db.prepare("SELECT * FROM gifts WHERE link_id = ?1").bind(ev.linkId).first<Gift>();
  if (!g) {
    await botAudit(db, "GIFT_PAY_UNKNOWN", ev.linkId);
    return "NOOP";
  }
  if (ev.status === "EXPIRED" || ev.status === "CANCELLED") {
    const r = await db.prepare("UPDATE gifts SET state = 'FAILED', updated_at = ?2 WHERE id = ?1 AND state IN ('CREATING', 'PENDING')").bind(g.id, iso(nowMs)).run();
    return r.meta.changes ? "CLOSED" : "NOOP";
  }
  if (ev.status !== "PAID") return "NOOP";
  const mode = env.PAYMENT_MODE === "live" ? "live" : "test";
  if (ev.paidPaise !== g.amount_paise || ev.currency !== config.currency || (ev.mode !== undefined && ev.mode !== mode)) {
    await botAudit(db, "GIFT_PAY_MISMATCH", `gift:${g.id}`, `paid ${ev.paidPaise} ${ev.currency} for ${g.amount_paise}`);
    return "NOOP";
  }
  // Paid once: the code is made in the same write that marks it paid (a second delivery finds it PAID and changes nothing).
  let res: D1Result | null = null;
  for (let i = 0; i < 3 && !res?.meta.changes; i++) {
    res = await db
      .prepare(`UPDATE gifts SET state = 'PAID', code = ?2, payment_id = COALESCE(payment_id, ?3), paid_at = ?4, expires_at = ?5, updated_at = ?4
                WHERE id = ?1 AND state IN ('CREATING', 'PENDING', 'FAILED') AND NOT EXISTS (SELECT 1 FROM gifts WHERE code = ?2)`)
      .bind(g.id, newGiftCode(), ev.orderId ?? null, iso(nowMs), iso(nowMs + G.validDays * DAY))
      .run();
    if (!res.meta.changes && (await db.prepare("SELECT state FROM gifts WHERE id = ?1").bind(g.id).first<{ state: string }>())?.state === "PAID") return "NOOP";
  }
  if (!res?.meta.changes) return "NOOP";
  await botAudit(db, "GIFT_PAID", `gift:${g.id}`, `conv:${g.buyer_conv}`);
  await tellGiftBuyer(env, g.id);
  return "PAID";
}

// The buyer's two messages: thank you (with the last day), then the note to forward. Inside the window only (sendMessage raises the
// OUTSIDE_WINDOW item otherwise); once per gift (dedupe keys).
export async function tellGiftBuyer(env: Env, giftId: number): Promise<void> {
  const g = await env.DB.prepare("SELECT g.*, c.locale FROM gifts g JOIN conversations c ON c.id = g.buyer_conv WHERE g.id = ?1 AND g.state = 'PAID'").bind(giftId).first<Gift & { locale: string }>();
  if (!g?.code || !g.expires_at) return;
  const w = words(g.locale);
  const until = formatIstLang(g.expires_at, langOf(g.locale)).day;
  const first = await sendMessage(env, g.buyer_conv, { type: "text", text: w.paidThanks(until) }, `gift:${g.id}:thanks`);
  if (first === "SENT" || first === "UNKNOWN") await sendMessage(env, g.buyer_conv, { type: "text", text: w.note(g.from_name ?? "", giftLink(g.code)) }, `gift:${g.id}:note`);
}

// Cron: gift links still open after 3 minutes get a status read (25 a run); links older than 2 days are closed.
export async function reconcileGifts(env: Env, provider: PaymentProvider, nowMs = Date.now()): Promise<number> {
  const db = env.DB;
  const rows = await db
    .prepare("SELECT link_id FROM gifts WHERE state = 'PENDING' AND COALESCE(updated_at, created_at) < ?1 AND created_at > ?2 ORDER BY id LIMIT 25")
    .bind(iso(nowMs - 3 * 60_000), iso(nowMs - 2 * DAY))
    .all<{ link_id: string }>();
  let n = 0;
  for (const r of rows.results) {
    try {
      const res = await applyGiftPay(env, await provider.getStatus(r.link_id), nowMs);
      if (res !== "NOOP") n++;
      else await db.prepare("UPDATE gifts SET updated_at = ?2 WHERE link_id = ?1").bind(r.link_id, iso(nowMs)).run();
    } catch {
      // next run
    }
  }
  await db.prepare("UPDATE gifts SET state = 'FAILED', updated_at = ?1 WHERE state IN ('CREATING', 'PENDING') AND created_at < ?2").bind(iso(nowMs), iso(nowMs - 2 * DAY)).run();
  return n;
}

// ---------- the recipient ----------
export type Redeemed = "OK" | "ALREADY" | "UNKNOWN" | "USED" | "EXPIRED";
// "GIFT <code>": the code is checked and, when good, tied to this chat (once). The caller then sends the welcome and starts the booking.
export async function redeemGift(db: D1Database, convId: number, code: string, nowMs = Date.now()): Promise<Redeemed> {
  const g = await db.prepare("SELECT * FROM gifts WHERE code = ?1 AND state = 'PAID'").bind(code).first<Gift>();
  if (!g) return "UNKNOWN";
  if (g.used_by !== null) return g.used_by === convId && g.intro_id === null ? "ALREADY" : "USED";
  if (!g.expires_at || Date.parse(g.expires_at) <= nowMs) return "EXPIRED";
  const r = await db.prepare("UPDATE gifts SET used_by = ?2, used_at = ?3, updated_at = ?3 WHERE id = ?1 AND used_by IS NULL AND expires_at > ?3").bind(g.id, convId, iso(nowMs)).run();
  if (!r.meta.changes) return "USED";
  await botAudit(db, "GIFT_USED", `gift:${g.id}`, `conv:${convId}`);
  return "OK";
}
export const redeemedOut = (locale: string | null | undefined, r: Redeemed): Out => {
  const w = words(locale);
  return r === "OK" ? { type: "text", text: w.welcome } : r === "ALREADY" ? { type: "text", text: w.already } : r === "UNKNOWN" ? { type: "text", text: w.unknown } : r === "USED" ? { type: "text", text: w.used } : { type: "text", text: w.expired };
};

// The gift waiting for this chat's booking (used, not yet booked), or null. The time step uses it instead of a payment link.
export const pendingGift = (db: D1Database, convId: number) =>
  db.prepare("SELECT id, link_id AS linkId, payment_id AS paymentId, amount_paise AS amount FROM gifts WHERE used_by = ?1 AND intro_id IS NULL AND state = 'PAID' ORDER BY used_at LIMIT 1")
    .bind(convId).first<{ id: number; linkId: string; paymentId: string | null; amount: number }>();

// At the time step: the held call is paid by the gift. One batch: the gift is tied to the call (once) and its verified Razorpay payment is
// recorded as the call's payment (so refunds follow the ₹99 call's rules and go back to the buyer's card); then the call books as paid.
// false: the gift was taken by another tap meanwhile (the usual payment link follows).
export async function bookWithGift(env: Env, provider: PaymentProvider, introId: number, gift: { id: number; linkId: string; paymentId: string | null; amount: number }): Promise<boolean> {
  const db = env.DB;
  const now = iso(Date.now());
  const [claim] = await db.batch([
    db.prepare("UPDATE gifts SET intro_id = ?2, updated_at = ?3 WHERE id = ?1 AND intro_id IS NULL").bind(gift.id, introId, now),
    db.prepare(
      `INSERT INTO payments (provider, purpose, target_id, provider_link_id, provider_order_id, provider_payment_id, amount_paise, paid_paise, state, created_at, updated_at)
       SELECT 'razorpay', 'INTRO', ?1, ?2, ?3, ?3, ?4, ?4, 'PAID', ?5, ?5 WHERE changes() > 0`,
    ).bind(introId, gift.linkId, gift.paymentId, gift.amount, now),
  ]);
  if (!claim.meta.changes) return false;
  const pay = await db.prepare("SELECT id FROM payments WHERE purpose = 'INTRO' AND target_id = ?1 AND provider_link_id = ?2").bind(introId, gift.linkId).first<{ id: number }>();
  if (pay) await bookGiftIntro(env, provider, pay.id);
  await botAudit(db, "GIFT_BOOKED", `gift:${gift.id}`, `intro:${introId}`);
  return true;
}

// ---------- the console: Payments (the owner's money screen) ----------
const GIFT_CONSOLE = {
  en: {
    sec: "Gift calls",
    sold: (n: number) => `Gifts sold this month (${n})`,
    used: "Used this month",
    open: "Not used yet",
    expired: "Not used in 90 days",
    note: "A gift is a ₹99 Karmic Clarity Call bought for someone else. Its money shows above when the gift is booked. A gift not used in 90 days may be refunded if the buyer asks: open it in Razorpay.",
    none: "No unused gifts.",
    row: (name: string) => `Gift from ${name}`,
    until: (day: string) => `can be used until ${day}`,
    lapsed: (day: string) => `expired ${day}: the buyer may ask for a refund`,
  },
  hi: {
    sec: "गिफ़्ट कॉल",
    sold: (n: number) => `इस महीने बिके गिफ़्ट (${n})`,
    used: "इस महीने इस्तेमाल हुए",
    open: "अभी इस्तेमाल नहीं हुए",
    expired: "90 दिन में इस्तेमाल नहीं हुए",
    note: "गिफ़्ट किसी और के लिए ख़रीदी गई ₹99 की कार्मिक क्लैरिटी कॉल है। इसकी रक़म ऊपर तब दिखती है जब गिफ़्ट से कॉल बुक होती है। 90 दिन में इस्तेमाल न हुआ गिफ़्ट, ख़रीदने वाले के माँगने पर, Razorpay में खोलकर रिफ़ंड किया जा सकता है।",
    none: "कोई बिना इस्तेमाल हुआ गिफ़्ट नहीं।",
    row: (name: string) => `${name} की ओर से गिफ़्ट`,
    until: (day: string) => `${day} तक इस्तेमाल हो सकता है`,
    lapsed: (day: string) => `${day} को समय खत्म: ख़रीदने वाले रिफ़ंड माँग सकते हैं`,
  },
};
export const GIFT_CONSOLE_COPY = GIFT_CONSOLE;

export type GiftNumbers = { sold: number; soldPaise: number; used: number; open: number; expired: number };
export async function giftNumbers(db: D1Database, fromUtc: string, toUtc: string, nowMs = Date.now()): Promise<GiftNumbers> {
  const r = await db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN paid_at >= ?1 AND paid_at < ?2 THEN 1 ELSE 0 END), 0) AS sold,
            COALESCE(SUM(CASE WHEN paid_at >= ?1 AND paid_at < ?2 THEN amount_paise ELSE 0 END), 0) AS soldPaise,
            COALESCE(SUM(CASE WHEN used_at >= ?1 AND used_at < ?2 THEN 1 ELSE 0 END), 0) AS used,
            COALESCE(SUM(CASE WHEN used_by IS NULL AND expires_at > ?3 THEN 1 ELSE 0 END), 0) AS open,
            COALESCE(SUM(CASE WHEN used_by IS NULL AND expires_at <= ?3 THEN 1 ELSE 0 END), 0) AS expired
     FROM gifts WHERE state = 'PAID'`,
  ).bind(fromUtc, toUtc, iso(nowMs)).first<GiftNumbers>();
  return r ?? { sold: 0, soldPaise: 0, used: 0, open: 0, expired: 0 };
}
export type UnusedGift = { id: number; convId: number; amount: number; name: string | null; fromName: string | null; waId: string; paidAt: string; expiresAt: string; paymentId: string | null };
export const unusedGifts = async (db: D1Database): Promise<UnusedGift[]> =>
  (
    await db.prepare(
      `SELECT g.id, g.buyer_conv AS convId, g.amount_paise AS amount, c.display_name AS name, g.from_name AS fromName, c.wa_id AS waId, g.paid_at AS paidAt, g.expires_at AS expiresAt, g.payment_id AS paymentId
       FROM gifts g JOIN conversations c ON c.id = g.buyer_conv WHERE g.state = 'PAID' AND g.used_by IS NULL ORDER BY g.expires_at LIMIT 200`,
    ).all<UnusedGift>()
  ).results;
export const giftConsoleCopy = (locale: string | null | undefined) => GIFT_CONSOLE[langOf(locale)];
