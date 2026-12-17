import type { Context } from "hono";
import { z } from "zod";
import { config } from "./config";
import { answerWithAI } from "./answer";
import { firstQuestion, recentMessages } from "./ai";
import { copyFor, langOf, LANGUAGE_BUTTONS, type Copy } from "./copy";
import type { Env } from "./env";
import { bookingChoice } from "./booking";
import { bookingsChoice } from "./mybookings";
import { creditBalance, packChoice, sessionOfferOut } from "./packages";
import { classifyWithoutAI, gate, isBookingWord, isCallRequest, isJobText, isMenuWord, isThreat, plainWord, readingSafety } from "./gate";
import { intakeText, offerChoice } from "./offer";
import { frontDoorChoice, frontDoorOn, sendTopicList } from "./frontdoor";
import { bookingsOpen } from "./switches";
import { noteWhatsAppMessage, realWhatsAppMessage } from "./followup";
import { requestHuman } from "./handoff";
import { mediaOf } from "./media";
import { menuOut } from "./menu";
import { applyLabel, ensureState, noSellActive } from "./noise";
import { cardReply, isCardChoice, isCardWord, THEME_IDS } from "./cardtest";
import { isTarotWord, tarotCodeIn, tarotCodeOut, tarotGameOn, tarotOut } from "./tarot/bot";
import { channelChoice, isTodayWord, todayOut } from "./tarot/channelbot";
import { channelOn } from "./tarot/channelpost";
import { justTalkOn, talk } from "./talk";
import { isReadingWord, readingsOut } from "./tarot/readings";
import { tarotReadings } from "./catalogue";
import { dailyChoice, dailyOffer, dailyOn, isDailyWord, isStopDaily } from "./tarot/daily";
import { ACTION_TOPICS, isOutOfScope, isSexualHealth, isVideoQuestion, matchTopic, sentRecently, topicOut, topicText, type Topic } from "./router";
import { intentChoice, intentText, isIntentStep, raiseOutOfScope } from "./intent";
import { rescheduleChoice } from "./outcomes";
import { botAudit, runCrisis, runEmergency } from "./safety";
import { openOfferId, sessionChoice } from "./session";
import { raiseAttention, sendMessage, type Out, type SendResult } from "./send";
import { formatIstLang, iso, istDay } from "./slots";
import { clearStep, noteReprompt, openStep, repromptHelpOut, repromptOut, sendStep, stepWithLine, typedChoice, typedTime, type OpenStep, type TypedTime } from "./steps";
import { takeHandback } from "./watch";
import { isTakeawayChoice, stopCheckins, takeawayChoice } from "./takeaway";
import { dayCancelChoice } from "./daycancel";
import { giftChoice, giftCodeIn, giftNameText, redeemedOut, redeemGift } from "./gift";
import { razorpay } from "./pay/razorpay";
import { firstOfConversation, keepSource, splitSource } from "./warm";

// The tests (and the rest of the code) read these from here.
export { isMenuWord, plainWord };

type C = Context<{ Bindings: Env }>;

// Everything Meta sends is checked loosely at the edges and strictly per message, so one odd item never costs the batch.
const mediaPart = z.object({ id: z.string().optional(), mime_type: z.string().optional() }).optional();
const message = z.object({
  id: z.string().min(1),
  from: z.string().min(1).optional(), // omitted when the sender has a username and no phone number can be shared
  from_user_id: z.string().optional(), // BSUID (business-scoped user id); not used yet, see STATUS.md
  timestamp: z.string().optional(),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  interactive: z
    .object({
      button_reply: z.object({ id: z.string(), title: z.string().optional() }).optional(),
      list_reply: z.object({ id: z.string(), title: z.string().optional() }).optional(),
    })
    .optional(),
  button: z.object({ payload: z.string().optional(), text: z.string().optional() }).optional(), // template quick-reply tap
  referral: z.object({ source_id: z.string().optional(), ctwa_clid: z.string().optional(), headline: z.string().optional() }).optional(),
  // Ticket 38: a photo or file's Meta id and type, so the team can view it on demand (src/media.ts). Captions and filenames are dropped here.
  image: mediaPart, document: mediaPart, video: mediaPart, sticker: mediaPart, audio: mediaPart,
});
const status = z.object({
  id: z.string().min(1),
  status: z.string(),
  errors: z.array(z.object({ code: z.number().optional(), title: z.string().optional(), message: z.string().optional() }).passthrough()).optional(), // ticket 110
});
const contact = z.object({ wa_id: z.string().optional(), profile: z.object({ name: z.string().optional() }).optional() });
const envelope = z.object({ entry: z.array(z.unknown()) });
const entrySchema = z.object({ changes: z.array(z.unknown()) });
const changeSchema = z.object({
  field: z.string().optional(),
  value: z.object({ contacts: z.array(z.unknown()).optional(), messages: z.array(z.unknown()).optional(), statuses: z.array(z.unknown()).optional() }),
});
type Msg = z.infer<typeof message>;

// A send that went out, or may have (UNKNOWN), or is already on its way (DUPLICATE: the same key was sent before). SKIPPED and FAILED did not.
const wentOut = (r: SendResult | "BURST") => r === "SENT" || r === "UNKNOWN" || r === "DUPLICATE";

const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

export function verifyWebhook(c: C) {
  const ok =
    c.req.query("hub.mode") === "subscribe" &&
    !!c.env.WA_VERIFY_TOKEN &&
    c.req.query("hub.verify_token") === c.env.WA_VERIFY_TOKEN;
  return ok ? c.text(c.req.query("hub.challenge") ?? "") : c.text("forbidden", 403);
}

// subtle.verify compares in constant time. Also used by the Instagram / Messenger webhook (src/social.ts): the same Meta app, the same secret.
export async function validSignature(raw: string, header: string | undefined, secret: string): Promise<boolean> {
  if (!secret || !header || !/^sha256=[0-9a-f]{64}$/.test(header)) return false;
  const sig = Uint8Array.from(header.slice(7).match(/../g)!, (h) => parseInt(h, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, new TextEncoder().encode(raw));
}

export async function receiveWebhook(c: C) {
  const raw = await c.req.text(); // raw body first; nothing is parsed or stored before the signature check
  if (!(await validSignature(raw, c.req.header("X-Hub-Signature-256"), c.env.WA_APP_SECRET))) {
    return c.text("invalid signature", 401);
  }
  // From here on the answer is 200 unless a database error means "try again": a signed payload we don't use is not an error.
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    console.log("wa webhook ignored: not json");
    return c.text("ignored");
  }
  const top = envelope.safeParse(json);
  if (!top.success) {
    console.log("wa webhook ignored: no entry");
    return c.text("ignored");
  }

  let failed = false;
  for (const e of top.data.entry) {
    const entry = entrySchema.safeParse(e);
    if (!entry.success) continue;
    for (const ch of entry.data.changes) {
      const field = (ch as { field?: unknown } | null)?.field;
      if (typeof field === "string" && field !== "messages") continue; // calls, security, account_update, template status ...: not ours
      const change = changeSchema.safeParse(ch);
      if (!change.success) {
        await skip(c.env, ch, "SCHEMA_INVALID");
        continue;
      }
      const { value } = change.data;
      const names = new Map<string, string | undefined>();
      for (const k of value.contacts ?? []) {
        const parsedContact = contact.safeParse(k);
        if (parsedContact.success && parsedContact.data.wa_id) names.set(parsedContact.data.wa_id, parsedContact.data.profile?.name);
      }
      for (const item of value.messages ?? []) {
        const m = message.safeParse(item);
        if (!m.success) {
          await skip(c.env, item, "SCHEMA_INVALID");
          continue;
        }
        const reason = skipReason(m.data);
        if (reason) {
          await skip(c.env, item, reason, m.data.id);
          // A username-only sender can't be answered yet (identity by BSUID is open, STATUS.md): the owner sees that someone wrote (ticket 31,
          // I17). One open item per sender, keyed by a short hash of the user id, so no identifier is stored.
          if (reason === "NO_PHONE") await raiseAttention(c.env.DB, "NO_PHONE", `user:${(await sha256(m.data.from_user_id ?? m.data.id)).slice(0, 12)}`);
          continue;
        }
        failed = !(await once(c.env, m.data.id, { type: m.data.type }, () => handleMessage(c.env, m.data, m.data.from!, names.get(m.data.from!)))) || failed;
      }
      for (const item of value.statuses ?? []) {
        const s = status.safeParse(item);
        if (!s.success) {
          await skip(c.env, item, "SCHEMA_INVALID");
          continue;
        }
        failed = !(await once(c.env, `status:${s.data.id}:${s.data.status}`, { status: s.data.status }, () => handleStatus(c.env, s.data))) || failed;
      }
    }
  }
  // A retriable error makes Meta redeliver; outbound dedupe keys keep the retry from double-sending.
  return failed ? c.text("retry", 500) : c.text("ok");
}

// Messages the bot cannot act on. Identity by BSUID is a design question (STATUS.md), so no phone number means skip.
function skipReason(m: Msg): string | null {
  if (m.type === "system") return "SYSTEM_MESSAGE"; // number or user id changed: a notice, not a person talking
  if (!m.from || !/^\d{8,15}$/.test(m.from)) return "NO_PHONE"; // missing, or a BSUID where a phone number used to be
  return null;
}

// One events row per skipped item, with a reason code. The key is the message id, or a hash of the item when it has none;
// the item itself is never stored, so the row holds no phone number, name or text.
async function skip(env: Env, item: unknown, reason: string, id?: string): Promise<void> {
  let key = id;
  if (!key) {
    const maybe = (item as { id?: unknown } | null)?.id;
    key = typeof maybe === "string" && maybe ? maybe : await sha256(JSON.stringify(item) ?? "null");
  }
  console.log("wa webhook skipped", reason);
  await env.DB
    .prepare("INSERT OR IGNORE INTO events (provider, event_key, payload, status, error, processed_at) VALUES ('whatsapp', ?1, ?2, 'PROCESSED', ?3, ?4)")
    .bind(`skip:${key}`, JSON.stringify({ reason }), reason, nowIso())
    .run();
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Event receipt is not processing: a replay of a PROCESSED event does nothing, a FAILED one is retried.
async function once(env: Env, key: string, body: unknown, fn: () => Promise<void>): Promise<boolean> {
  const db = env.DB;
  const ins = await db
    .prepare("INSERT OR IGNORE INTO events (provider, event_key, payload) VALUES ('whatsapp', ?1, ?2)")
    .bind(key, JSON.stringify(body))
    .run();
  if (!ins.meta.changes) {
    const row = await db.prepare("SELECT status FROM events WHERE provider = 'whatsapp' AND event_key = ?1").bind(key).first<{ status: string }>();
    if (row?.status === "PROCESSED") return true;
  }
  try {
    await fn();
    await db.prepare("UPDATE events SET status = 'PROCESSED', error = NULL, processed_at = ?2 WHERE provider = 'whatsapp' AND event_key = ?1").bind(key, nowIso()).run();
    return true;
  } catch (e) {
    await db.prepare("UPDATE events SET status = 'FAILED', error = ?2 WHERE provider = 'whatsapp' AND event_key = ?1").bind(key, String(e).slice(0, 200)).run();
    return false;
  }
}

const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3 };

async function handleStatus(env: Env, s: { id: string; status: string; errors?: { code?: number; title?: string; message?: string }[] }): Promise<void> {
  const db = env.DB;
  const row = await db.prepare("SELECT id, delivery FROM messages WHERE direction = 'OUT' AND wa_message_id = ?1").bind(s.id).first<{ id: number; delivery: string | null }>();
  if (!row) return;
  if (s.status === "failed") {
    const e = s.errors?.[0]; // ticket 110: Meta's reason, e.g. "131026 Message undeliverable"
    const why = e ? [e.code, e.title || e.message].filter(Boolean).join(" ").slice(0, 200) || null : null;
    await db.prepare("UPDATE messages SET status = 'FAILED', delivery = 'failed', updated_at = ?2, error = ?3 WHERE id = ?1").bind(row.id, nowIso(), why).run();
  } else if (RANK[s.status] && (RANK[row.delivery ?? ""] ?? 0) < RANK[s.status]) {
    await db.prepare("UPDATE messages SET delivery = ?2, updated_at = ?3 WHERE id = ?1").bind(row.id, s.status, nowIso()).run();
  }
}

// A hold that has not lapsed, a payment link still open, or a booking (upcoming, or finished in the last 30 days).
// A photo or voice note from such a person may be a payment screenshot, so a human should look.
async function hasBookingContext(db: Env["DB"], convId: number, nowMs = Date.now()): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM conversations c WHERE c.id = ?1 AND (
         EXISTS (SELECT 1 FROM slots WHERE owner_id = ?1 AND ((state = 'HELD' AND hold_until > ?2) OR (state = 'BOOKED' AND end_utc > ?3)))
         OR EXISTS (SELECT 1 FROM payments p WHERE p.state IN ('CREATING', 'PENDING') AND p.created_at > ?4 AND (
              (p.purpose = 'INTRO' AND p.target_id IN (SELECT id FROM intros WHERE conversation_id = ?1))
              OR (p.purpose = 'SESSION' AND p.target_id IN (SELECT id FROM sessions WHERE conversation_id = ?1))
              OR (p.purpose = 'PACKAGE' AND p.target_id IN (SELECT id FROM packages WHERE conversation_id = ?1)))))`,
    )
    .bind(convId, iso(nowMs), iso(nowMs - 30 * 86_400_000), iso(nowMs - 86_400_000))
    .first();
  return row !== null;
}


type Conv = {
  id: number; wa_id: string; mode: string; locale: string; consent_at: string | null; greeted_at: string | null; last_ack_at: string | null; firstQuestion: string | null;
};

// The reference an Instagram or Messenger reply puts in the WhatsApp text it prefills (src/social.ts bookLink).
export const REF_PATTERN = /\s*\(ref:\s*((?:IG|FB)[A-Z0-9]{5})\)/i;

async function handleMessage(env: Env, m: Msg, from: string, name: string | undefined): Promise<void> {
  const db = env.DB;
  const secs = Number(m.timestamp);
  const at = (Number.isFinite(secs) && secs > 0 ? new Date(secs * 1000) : new Date()).toISOString().replace(/\.\d{3}Z$/, "Z");

  await db
    .prepare(
      `INSERT INTO conversations (wa_id, display_name, last_user_at, source_ad_id, ad_click_id, ad_headline) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (wa_id) DO UPDATE SET
         display_name = CASE WHEN name_given_at IS NOT NULL THEN display_name ELSE COALESCE(excluded.display_name, display_name) END,
         source_ad_id = COALESCE(source_ad_id, excluded.source_ad_id),
         ad_click_id = COALESCE(ad_click_id, excluded.ad_click_id),
         ad_headline = COALESCE(ad_headline, excluded.ad_headline),
         last_user_at = CASE WHEN last_user_at IS NULL OR last_user_at < excluded.last_user_at THEN excluded.last_user_at ELSE last_user_at END`,
    )
    .bind(from, name ?? null, at, m.referral?.source_id ?? null, m.referral?.ctwa_clid?.slice(0, 200) ?? null, m.referral?.headline?.slice(0, 120) ?? null)
    .run();
  await db
    .prepare("UPDATE conversations SET mode = 'BLOCKED' WHERE wa_id = ?1 AND mode != 'BLOCKED' AND EXISTS (SELECT 1 FROM blocks WHERE wa_id = ?1)")
    .bind(from)
    .run();
  const conv = await db
    .prepare("SELECT id, wa_id, mode, locale, consent_at, greeted_at, last_ack_at, first_question_msg AS firstQuestion FROM conversations WHERE wa_id = ?1")
    .bind(from)
    .first<Conv>();
  if (!conv) throw new Error("conversation missing");
  await ensureState(db, conv.id);

  // Ticket 78: a Quick reply on our takeaway or check-in template carries the button's id as its payload.
  const payload = m.type === "button" && isTakeawayChoice(m.button?.payload) ? m.button!.payload! : null;
  const choice = m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id ?? payload;
  let text = m.type === "text" ? (m.text?.body ?? "") : null;
  // A chat opened from an Instagram or Messenger reply carries "(ref: IGK7Q2M)" in the text we prefilled (src/social.ts): the code links
  // the two (to count bookings that started there) and is taken out before anything stores or reads the message.
  const ref = text?.match(REF_PATTERN);
  if (text && ref) {
    text = text.replace(REF_PATTERN, "").trim();
    await db.prepare("UPDATE social_contacts SET wa_conversation_id = ?1 WHERE ref_code = ?2").bind(conv.id, ref[1].toUpperCase()).run();
    // Ticket 108: the console's "Came from" then says Instagram (or Facebook) for a chat opened from our reply there.
    await keepSource(db, conv.id, ref[1].toUpperCase().startsWith("IG") ? "IG" : "FB", at).catch(() => undefined);
  }
  // Ticket 77: "Book a call · web" or "TAROT · A1" as the first message of a conversation: the code says where she came from (kept on the
  // conversation, then on the booking), and the rest is the message, handled and stored exactly as "Book a call" or "TAROT" (src/warm.ts).
  if (text) {
    const tagged = splitSource(text);
    if (tagged.source && (tagged.dot || (await firstOfConversation(db, conv.id, m.id, at)))) { // ticket 98: "·" on any message
      text = tagged.text;
      await keepSource(db, conv.id, tagged.source, at).catch(() => undefined); // before migration 0032: only the code is lost
    }
  }
  // A tap is stored as the label of the button or list row (our own words), so the console can say "Tapped: …"; the chat wipe removes it
  // like any text, and the assistant never reads it (src/ai.ts leaves taps out).
  // Ticket 49: the answer to a health question before a booking (src/offer.ts) is never kept, not even as the button's word.
  const screenAnswer = /^scr_/.test(m.interactive?.button_reply?.id ?? "");
  const tapLabel = screenAnswer ? null : (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.button?.text)?.slice(0, 100) || null;
  // A photo or file: only Meta's media id and its type (ticket 38), never the file; the chat wipe removes them with the text.
  const media = mediaOf(m);
  await db
    .prepare("INSERT OR IGNORE INTO messages (conversation_id, direction, wa_message_id, kind, body, status, created_at, media_id, media_mime) VALUES (?1, 'IN', ?2, ?3, ?4, 'RECEIVED', ?5, ?6, ?7)")
    .bind(conv.id, m.id, m.type, text ?? tapLabel, at, media?.id ?? null, media?.mime ?? null)
    .run();
  const mine = await db.prepare("SELECT id FROM messages WHERE wa_message_id = ?1").bind(m.id).first<{ id: number }>();

  const decision = await gate(env, conv, { type: m.type, text, choice });
  // Ticket 35: the time of their last real message, from which the automatic follow-ups count, and whether it named an illness (then
  // only the gentle one). Times only (src/followup.ts).
  if (realWhatsAppMessage(decision, text)) await noteWhatsAppMessage(db, conv.id, at, text);
  if (decision !== "OPT_OUT") await db.prepare("UPDATE person_state SET opted_out_at = NULL WHERE conversation_id = ?1 AND opted_out_at IS NOT NULL").bind(conv.id).run(); // any later message ends an opt-out

  // Ticket 108: "Just talk" (src/talk.ts): the welcome, then the chat goes to Shantha. Safety, opt-out, the noise rules, the tarot game's
  // words, a tap from someone with a booking open, and a typed answer to a step they are in still go the usual way below.
  if (justTalkOn(env) && (await talkTakes())) {
    await talk(env, conv, m.id, text);
    return;
  }
  async function talkTakes(): Promise<boolean> {
    if (decision === "IGNORE" || decision === "CRISIS" || decision === "EMERGENCY" || decision === "OPT_OUT") return false;
    // age_: the 18+ question the bot asks when the team books for someone (src/inbox.ts); ch_ and daily_: the tarot channel and daily card.
    if (decision === "TAP") return !(/^(age_|ch_posted_|daily_ty$|daily_stop$)/.test(choice ?? "") || (await hasBookingContext(db, conv!.id)));
    if (text !== null && tarotGameOn(env) && (tarotCodeIn(text) || isTarotWord(text) || (channelOn(env) && isTodayWord(text)))) return false;
    if ((decision === "TO_CLASSIFIER" || decision === "BUDGET_FALLBACK") && text !== null) {
      if (classifyWithoutAI(text) !== "TO_CLASSIFIER") return false; // abuse, sexual messages, spam: src/noise.ts as before
      if (await openStep(db, conv!.id)) return false; // their typed answer to a step (after a payment, their booking)
    }
    return true;
  }

  const cp = copyFor(conv.locale);
  const typed = m.type === "text";

  // Burst: if the person has already written something newer, this reply is not sent (the newer message's handler answers). Safety replies never come here.
  const burst = async (step: string, kind: string): Promise<boolean> => {
    if (!typed) return false;
    const newer = await db
      .prepare("SELECT 1 FROM messages WHERE conversation_id = ?1 AND direction = 'IN' AND (created_at > ?2 OR (created_at = ?2 AND id > ?3)) LIMIT 1")
      .bind(conv.id, at, mine?.id ?? 0)
      .first();
    if (!newer) return false;
    await db
      .prepare("INSERT OR IGNORE INTO messages (conversation_id, direction, dedupe_key, kind, body, status, skip_reason) VALUES (?1, 'OUT', ?2, ?3, NULL, 'SKIPPED', 'NEWER_MESSAGE')")
      .bind(conv.id, `${m.id}:${step}:newer`, kind)
      .run();
    return true;
  };
  const reply = async (out: Out, step: string): Promise<SendResult | "BURST"> => ((await burst(step, out.type)) ? "BURST" : sendMessage(env, conv.id, out, `${m.id}:${step}`));
  const menu = async (c2: Copy, step: string) => reply(menuOut(c2, await noSellActive(db, conv.id)), step);
  // Someone with an open session offer who writes (or taps its template button) is shown the options again: single session, 10 or 20.
  const openOffer = async (): Promise<boolean> => {
    const sid = await openOfferId(db, conv.id);
    if (sid === null) return false;
    await reply(sessionOfferOut(cp, sid), "offer");
    return true;
  };

  switch (decision) {
    case "IGNORE":
      return;
    case "CRISIS":
      await runCrisis(env, conv, m.id, text);
      return;
    case "EMERGENCY":
      await runEmergency(env, conv, m.id, text);
      // A first-ever message still gets the greeting and the language buttons after the emergency text (ticket 31, I3).
      if (!conv.greeted_at && conv.mode !== "BLOCKED") await greet();
      return;

    case "GREETING": {
      // One bilingual greeting + the two language buttons, once per person ever. If this first message was a real question (not a menu word),
      // its id is kept and it is answered after the language tap.
      if (text !== null && plainWord(text) !== "" && !isMenuWord(text)) {
        await db.prepare("UPDATE conversations SET first_question_msg = COALESCE(first_question_msg, ?2) WHERE id = ?1").bind(conv.id, m.id).run();
      }
      if (await burst("greet", "buttons")) return;
      await greet();
      return;
    }

    case "OPT_OUT": {
      await stopCheckins(db, conv.id); // ticket 78: STOP ends the day-3 check-in for good
      const claim = await db.prepare("UPDATE person_state SET opted_out_at = ?2 WHERE conversation_id = ?1 AND opted_out_at IS NULL").bind(conv.id, nowIso()).run();
      if (claim.meta.changes) {
        await botAudit(db, "OPT_OUT", `conv:${conv.id}`);
        await reply({ type: "text", text: cp.optOutConfirm }, "optout");
      }
      return;
    }

    case "HANDOFF":
      await requestHuman(env, conv.id); // HUMAN mode, one open item, one email to Rohit (at most one per person per 6 hours)
      await reply({ type: "text", text: cp.handoffAck }, "handoff");
      return;

    case "HUMAN_WAIT": {
      // Typed text waits for the team in the console. A photo or file from someone with a booking may be a payment screenshot: he should know.
      if (text === null && (await hasBookingContext(db, conv.id))) await raiseAttention(db, "MEDIA_FROM_CUSTOMER", `conv:${conv.id}`);
      // One short acknowledgement per handoff, so the person knows the message arrived: claimed by moving last_ack_at past human_since.
      const claim = await db
        .prepare("UPDATE conversations SET last_ack_at = ?2 WHERE id = ?1 AND mode = 'HUMAN' AND human_since IS NOT NULL AND (last_ack_at IS NULL OR last_ack_at < human_since)")
        .bind(conv.id, nowIso())
        .run();
      if (claim.meta.changes) await reply({ type: "text", text: cp.humanWaitAck }, "human-ack");
      return;
    }

    case "MEDIA": {
      // Voice note, image, video, sticker, document, location, contact. Never downloaded here: the team can view it on demand (src/media.ts).
      if (await hasBookingContext(db, conv.id)) {
        await raiseAttention(db, "MEDIA_FROM_CUSTOMER", `conv:${conv.id}`);
        await reply({ type: "text", text: cp.mediaNoticeCustomer }, "media");
        return;
      }
      // Everyone else: the first one each (India) day gets the notice and the menu; later ones get nothing.
      const today = istDay(Date.now());
      const st = await db.prepare("SELECT media_notice_day AS day FROM person_state WHERE conversation_id = ?1").bind(conv.id).first<{ day: string | null }>();
      if (st?.day === today) return;
      const first = await sendMessage(env, conv.id, { type: "text", text: cp.mediaNotice }, `media:${conv.id}:${today}`);
      if (first === "SENT" || first === "UNKNOWN") await db.prepare("UPDATE person_state SET media_notice_day = ?2 WHERE conversation_id = ?1").bind(conv.id, today).run();
      if (first !== "DUPLICATE") await menu(cp, "menu");
      return;
    }

    case "ACK_WORD": {
      // "ok", "thanks": no reply, no strike. But "ok" or "ji" at an open yes/no step is the answer (ticket 31, I8).
      const open = text !== null ? await openStep(db, conv.id) : null;
      const id = open ? typedChoice(open, text!) : null;
      if (id) await tapped(id);
      return;
    }

    case "MENU":
      if (await handback()) return;
      if (await openOffer()) return;
      await clearStep(db, conv.id);
      // "hi" again and again (ticket 31, I13): after a menu nobody has tapped yet, a greeting within config.router.menuRepeatMinutes gets
      // nothing more, and counts as small talk (two free a day, then strikes; never for a paying customer).
      if (typed && (await menuUntapped())) {
        await applyLabel(env, conv, "smalltalk", text ?? "", { msgId: m.id, say: (out, step) => reply(out, step) });
        return;
      }
      await menu(cp, "menu");
      return;

    case "BOOKING_WORD":
      await db.prepare("UPDATE person_state SET book_tap_at = ?2 WHERE conversation_id = ?1").bind(conv.id, nowIso()).run();
      if (await openOffer()) return;
      await bookingChoice(env, "menu_book", conv.id, m.id); // the same as tapping Book; in a quiet period it does not end the quiet period
      return;

    case "CALL_REQUEST":
      // At the time step, "call me now" or "call me at 4" answers the step (ticket 36): the typed-time path below.
      if ((await openStep(db, conv.id))?.step === "time") {
        await classified("TO_CLASSIFIER");
        return;
      }
      // One message: we don't take calls on this number, the ₹99 call is where she calls you, and the menu buttons under it. No number.
      await clearStep(db, conv.id);
      await reply(menuOut(cp, false, cp.callRequest), "callreq");
      return;

    case "READING_SPELL":
    case "READING_PREDICT":
      await readingReply(decision);
      return;

    case "BUDGET_FALLBACK":
    case "TO_CLASSIFIER":
      await classified(decision);
      return;

    case "TAP":
      await tapped(choice);
      return;
  }

  // The greeting and the two language buttons (once per person ever; the key makes a second one a no-op).
  async function greet(): Promise<void> {
    const buttons = [
      { id: "lang_en", title: LANGUAGE_BUTTONS.en },
      { id: "lang_hi", title: LANGUAGE_BUTTONS.hi },
    ];
    const res = await sendStep(env, conv!.id, "language", { type: "buttons", body: cp.greeting, buttons }, `greet:${conv!.id}`, { resend: { type: "buttons", body: cp.chooseLanguage, buttons } });
    // Only a greeting that really went out counts: a SKIPPED one (SENDS was off) or a FAILED one is not a greeting.
    if (wentOut(res)) await db.prepare("UPDATE conversations SET greeted_at = COALESCE(greeted_at, ?2) WHERE id = ?1").bind(conv!.id, nowIso()).run();
  }

  // Ticket 49 (CONTRACT v19): the two reading-safety replies, fixed and calm, never the AI, never a strike or a block; once per
  // config.router.answerEveryMinutes (a loop gets silence). "Someone did something to me": nothing is confirmed or removed, the ₹99 call
  // (Help and Talk to a person instead while nothing may be sold). A prediction: not predicted, a doctor for health; no booking push.
  async function readingReply(kind: "READING_SPELL" | "READING_PREDICT", c2: Copy = cp, send: (out: Out, step: string) => Promise<unknown> = reply): Promise<void> {
    const step = kind === "READING_SPELL" ? "reading-spell" : "reading-predict";
    if (await sentRecently(db, conv!.id, step, config.router.answerEveryMinutes)) return;
    const noSell = await noSellActive(db, conv!.id);
    const out: Out =
      kind === "READING_PREDICT" || noSell ? menuOut(c2, true, kind === "READING_SPELL" ? c2.readingSpell : c2.readingPredict)
      : { type: "buttons", body: c2.readingSpell, buttons: [{ id: "book_call", title: c2.btnBookCall }, { id: "menu_how", title: c2.btnHelp }] };
    await send(out, step);
  }

  // Ticket 79: a gift code. A good one (or hers already) is welcomed and the Clarity Call booking starts (the time step books it with the
  // gift, src/booking.ts); an unknown, used or expired one gets one plain line.
  async function giftCode(code: string, locale: string, send: (out: Out, step: string) => Promise<unknown>, key: string): Promise<void> {
    const r = await redeemGift(db, conv!.id, code);
    await send(redeemedOut(locale, r), "gift");
    if (r === "OK" || r === "ALREADY") await bookingChoice(env, "book_call", conv!.id, key);
  }

  // A handoff that went back to the bot unanswered (src/watch.ts): the first message after it gets the honest line and the menu, once.
  async function handback(): Promise<boolean> {
    if (!(await takeHandback(env, conv!.id))) return false;
    await reply(menuOut(cp, await noSellActive(db, conv!.id), cp.handbackNotice, true), "handback");
    return true;
  }

  // The last thing sent to this person is the menu, sent within config.router.menuRepeatMinutes in reply to a typed greeting (not after a tap),
  // and nothing has been tapped since.
  async function menuUntapped(): Promise<boolean> {
    const last = await db
      .prepare("SELECT id, dedupe_key AS k, created_at AS at FROM messages WHERE conversation_id = ?1 AND direction = 'OUT' AND status NOT IN ('SKIPPED', 'FAILED') ORDER BY id DESC LIMIT 1")
      .bind(conv!.id)
      .first<{ id: number; k: string | null; at: string }>();
    if (!last?.k?.endsWith(":menu") || Date.now() - Date.parse(last.at) >= config.router.menuRepeatMinutes * 60_000) return false;
    const typedGreeting = await db
      .prepare("SELECT 1 FROM messages WHERE conversation_id = ?1 AND direction = 'IN' AND kind = 'text' AND wa_message_id = ?2")
      .bind(conv!.id, last.k.slice(0, -":menu".length))
      .first();
    if (!typedGreeting) return false;
    const tap = await db
      .prepare("SELECT 1 FROM messages WHERE conversation_id = ?1 AND direction = 'IN' AND kind IN ('interactive', 'button') AND id > ?2 LIMIT 1")
      .bind(conv!.id, last.id)
      .first();
    return tap === null;
  }

  // A topic from the fixed-answer router (src/router.ts): its answer with the menu, once per config.router.answerEveryMinutes (a loop gets
  // silence), or the action it stands for. `c2` and `send` let the language tap answer the first question in the new language.
  async function routeTopic(topic: Topic, c2: Copy = cp, send: (out: Out, step: string) => Promise<unknown> = reply): Promise<void> {
    if (topic === "book") {
      await db.prepare("UPDATE person_state SET book_tap_at = ?2 WHERE conversation_id = ?1").bind(conv!.id, nowIso()).run();
      if (await openOffer()) return;
      await bookingChoice(env, "menu_book", conv!.id, m.id);
      return;
    }
    if (topic === "my_booking") {
      await bookingsChoice(env, "menu_bookings", conv!.id, m.id);
      return;
    }
    if (await sentRecently(db, conv!.id, `route-${topic}`, config.router.answerEveryMinutes)) return;
    if (topic === "payment_issue") await raiseAttention(db, "FREE_TEXT", `conv:${conv!.id}`); // money: a person should look, as the answer says
    const out = topicOut(c2, topic, await noSellActive(db, conv!.id));
    if (out) await send(out, `route-${topic}`);
  }

  // ---- typed text that reached the classifier: the assistant when AI_REPLIES is on, otherwise the fixed-answer router (ticket 31) ----
  async function classified(decision: "BUDGET_FALLBACK" | "TO_CLASSIFIER"): Promise<void> {
    const said = text ?? "";
    if (text !== null && said.trim() === "") return; // an empty or blank text: nothing to answer, nothing for the queue
    if (await handback()) return;
    // Ticket 79: "GIFT <code>", the message a gift's link fills in: the gift, then the Clarity Call booking with no payment step.
    const code = giftCodeIn(said);
    if (code) {
      await giftCode(code, conv!.locale, (out, s) => reply(out, s), m.id);
      return;
    }
    // A typed answer to the open step ("yes", "haan", "1", "tomorrow", "4 pm") is the tap it means (I8), before any AI.
    // At the time step a typed time ("2pm to 4", "after 4", "shaam 5") is the earliest free time it names (ticket 36), and a bare number is a time.
    const step = text !== null ? await openStep(db, conv!.id) : null;
    const atTime = step?.step === "time" ? await typedTime(db, step, said) : null;
    const meant = atTime?.kind === "pick" ? atTime.id : step && !atTime ? typedChoice(step, said) : null;
    if (meant) {
      await tapped(meant);
      return;
    }
    if (step && atTime) {
      await timeMiss(step, atTime);
      return;
    }
    // Ticket 41: one of the questions after a paid ₹99 call (src/intent.ts). A name, their work, or "Something else" in their own words is the
    // answer; anything else (a question, a long message, noise) ends the questions and goes the usual way below.
    // Ticket 49: the catalogue service's one question after payment (src/offer.ts): their words are the answer (safety and the reading-safety
    // replies have already run in the gatekeeper); noise, a link or abuse goes the usual way below.
    if (step?.step === "intake") {
      if (classifyWithoutAI(said) === "TO_CLASSIFIER" && (await intakeText(env, conv!.id, step, said)) === "done") return;
      await clearStep(db, conv!.id);
    }
    // Ticket 79: the first name for a gift note (src/gift.ts); anything that isn't one goes the usual way below.
    if (step?.step === "gift_name") {
      if (classifyWithoutAI(said) === "TO_CLASSIFIER" && (await giftNameText(env, razorpay(env), conv!.id, said, m.id)) === "done") return;
      await clearStep(db, conv!.id);
    }
    if (step && isIntentStep(step.step)) {
      if ((classifyWithoutAI(said) === "TO_CLASSIFIER" || isOutOfScope(said)) && (await intentText(env, conv!.id, step, said, (out, s) => reply(out, s))) === "done") return;
      await clearStep(db, conv!.id);
    }
    // Ticket 41: a sexual-function concern is outside what we offer. It is never flirting or harassment (no strike, no block) and never goes to
    // the assistant: the kind fixed answer (a doctor; no booking push), and for someone who has paid, an item for the team. A serious illness
    // with a request to cure it gets the team's item too, and the usual answer (the assistant's, or the router's medical one).
    if (isSexualHealth(said) && classifyWithoutAI(said) !== "abuse") {
      await raiseOutOfScope(env, conv!.id);
      await routeTopic("sexual_health");
      return;
    }
    if (isOutOfScope(said)) await raiseOutOfScope(env, conv!.id);
    // Ticket 41: "video call?": every call and session is a voice call by phone. The fixed line, never the assistant; above an open step.
    if (isVideoQuestion(said) && classifyWithoutAI(said) === "TO_CLASSIFIER") {
      const open = await openStep(db, conv!.id);
      const withAnswer = open ? stepWithLine(open, cp.answerVideo) : null;
      if (withAnswer) await reply(withAnswer, "reprompt");
      else await routeTopic("video");
      return;
    }
    // Ticket 104: READING lists the tarot readings with Shantha Rao (catalogue services, booked by src/offer.ts).
    if (isReadingWord(said) && tarotReadings(env).length) {
      await reply(await readingsOut(env, conv!.id, langOf(conv!.locale)), "readings");
      return;
    }
    // Ticket 96: DAILY (Disha Dira Daily's offer, price and terms first) and STOP DAILY.
    if (tarotGameOn(env) && dailyOn(env) && (isDailyWord(said) || isStopDaily(said))) {
      const lang = langOf(conv!.locale);
      if (isStopDaily(said)) await dailyChoice(env, "daily_stop", conv!.id, lang, (out) => reply(out, "daily"));
      else for (const [i, out] of (await dailyOffer(env, conv!.id, lang)).entries()) await reply(out, i ? `daily-${i}` : "daily");
      return;
    }
    // Ticket 95: "Today's card" gets the channel's card of the day (picture and words), then the "Open your cards" button.
    if (tarotGameOn(env) && channelOn(env) && isTodayWord(said)) {
      const outs = await todayOut(env, db, conv!.id, langOf(conv!.locale));
      if (outs) {
        await reply(outs[0], "today");
        await reply(outs[1], "today-more");
        return;
      }
    }
    // Ticket 57: with TAROT_GAME on, the bare word TAROT gets the tarot game's "Open your cards" login button (src/tarot/bot.ts).
    const tarotCode = tarotGameOn(env) ? tarotCodeIn(said) : null; // ticket 60: "TAROT ABCD2345" from the app or the website
    if (tarotGameOn(env) && (tarotCode || (isTarotWord(said) && classifyWithoutAI(said) === "TO_CLASSIFIER"))) {
      const out = tarotCode ? await tarotCodeOut(env, db, conv!.id, langOf(conv!.locale), tarotCode) : await tarotOut(env, db, conv!.id, langOf(conv!.locale));
      if (out) {
        await reply(out, "tarot");
        return;
      }
    }
    // Ticket 49 (the CARD test): the bare word CARD (or TAROT) starts a draw: the theme buttons, or today's cards again. Pre-written, never the assistant.
    if (isCardWord(said) && classifyWithoutAI(said) === "TO_CLASSIFIER") {
      await reply(await cardReply(db, conv!.id, langOf(conv!.locale), null, await noSellActive(db, conv!.id), cp), "card");
      return;
    }
    // The assistant (when AI_REPLIES is on) labels and answers the question. Otherwise, or when it cannot answer in the middle of a booking, the path below.
    let viaAI = false;
    if (decision === "TO_CLASSIFIER" && text !== null) {
      const answered = await answerWithAI({
        env, conv: conv!, text, msgId: m.id, messages: await recentMessages(db, conv!.id, mine?.id ?? 0),
        send: (out, step) => reply(out, step), newerExists: () => burst("ai", "text"),
      });
      if (answered !== "off" && answered !== "reprompt") return;
      viaAI = answered === "reprompt";
    }
    // Noise, by the code word lists (I16): threats (also an urgent item), spam and promotions, flirting, abuse, influencing another person.
    const label = viaAI ? "TO_CLASSIFIER" : classifyWithoutAI(said);
    if (label !== "TO_CLASSIFIER") {
      if (label === "abuse" && isThreat(said)) await raiseAttention(db, "THREAT", `conv:${conv!.id}`);
      const res = await applyLabel(env, conv!, label, said, { msgId: m.id, say: (out, step) => reply(out, step) });
      if (res.stop) return; // a strike, a block or a quiet week: nothing more is said
      if (label === "prohibited_request") {
        await reply({ type: "text", text: cp.prohibitedLine }, "prohibited");
        return;
      }
    }
    // Job seekers, learners, partnerships: one line pointing to a person, once a day; no strike, no item.
    if (!viaAI && isJobText(said)) {
      if (!(await sentRecently(db, conv!.id, "jobs", config.router.lineEveryHours * 60))) await reply({ type: "buttons", body: cp.jobsLine, buttons: [{ id: "menu_person", title: cp.btnPerson }] }, "jobs");
      return;
    }
    const topic = viaAI ? null : matchTopic(said);
    // A booking step is open: send it again, with the answer on top when the question has one, otherwise with the hint. A re-prompt is not a strike.
    const open = await openStep(db, conv!.id);
    if (open && topic === "my_booking") {
      await routeTopic(topic); // "when is my call?" in the middle of a booking: My bookings
      return;
    }
    if (open) {
      // (Timings: the re-prompt's hint already says the hours on the day and time steps.)
      const info = topic && topic !== "timings" && !ACTION_TOPICS.includes(topic) ? topicText(cp, topic) : null;
      const withAnswer = info ? stepWithLine(open, info) : null;
      if (!withAnswer && open.step === "time") {
        await timeMiss(open, null, viaAI); // ticket 36: once, then the team
        return;
      }
      const res = await reply(withAnswer ?? repromptOut(cp, open, viaAI), "reprompt");
      if (res !== "BURST" && !withAnswer) {
        const n = await noteReprompt(db, conv!.id);
        if ((n?.n ?? 0) >= config.booking.repromptHelpAfter) await reply(repromptHelpOut(cp), "reprompt-help");
      }
      return;
    }
    if (topic) {
      await routeTopic(topic);
      return;
    }
    if (await openOffer()) return;
    if (decision === "BUDGET_FALLBACK") {
      await botAudit(db, "BUDGET_FALLBACK", `conv:${conv!.id}`);
      const noSell = await noSellActive(db, conv!.id);
      await reply(menuOut(cp, noSell, noSell ? cp.aiFallbackNoSell : cp.aiFallback, true), "fallback");
      return;
    }
    // Anything else: one honest line with the menu ("I'm the booking assistant and can't answer typed questions…"), at most once per
    // config.router.noMatchEveryMinutes. No promise of a person and no queue item: "Talk to a person" is one tap away.
    if (await sentRecently(db, conv!.id, "ack", config.router.noMatchEveryMinutes)) return;
    const noSell = await noSellActive(db, conv!.id);
    await reply(menuOut(cp, noSell, noSell ? cp.aiFallbackNoSell : cp.ack, true), "ack");
  }

  // ---- the time step, when what they typed can't be booked (ticket 36) ----
  // The first miss: one short line above the same time list (it's now / outside the hours / nothing free then / otherwise the re-prompt).
  // The second miss in a row (config.booking.timeMissesToTeam): no list again; the chat goes to the team by the "Talk to a person" path
  // (HUMAN mode, the item, the email) with the usual "a person will reply" message. A tap or a new step starts the count again.
  async function timeMiss(open: OpenStep, said: TypedTime | null, viaAI = false): Promise<void> {
    if (open.reprompts + 1 >= config.booking.timeMissesToTeam) {
      if (await burst("time-team", "text")) return;
      await requestHuman(env, conv!.id, Date.now(), "time");
      await reply({ type: "text", text: cp.handoffAck }, "handoff");
      return;
    }
    const line =
      said?.kind === "now" ? cp.timeNow
      : said?.kind === "outside" ? cp.timeOutside
      : said?.kind === "none" ? cp.timeNoneThen(formatIstLang(said.startUtc, langOf(conv!.locale)).day)
      : null;
    const res = await reply((line && stepWithLine(open, line)) || repromptOut(cp, open, viaAI), "reprompt");
    if (res !== "BURST") await noteReprompt(db, conv!.id);
  }

  // ---- a button or list tap, or a template quick reply ----
  async function tapped(choice: string | null): Promise<void> {
    // Ticket 49: "no", "haan", "ok" typed as the answer to a health question before a booking: its words are not kept either.
    if (/^scr_/.test(choice ?? "") && typed && mine) await db.prepare("UPDATE messages SET body = NULL WHERE id = ?1").bind(mine.id).run();
    await clearStep(db, conv!.id); // a tap moves on; the step sent next (if any) becomes the open one
    // Ticket 49 (the CARD test): a theme button under "Pick today's theme".
    if (isCardChoice(choice)) {
      await reply(await cardReply(db, conv!.id, langOf(conv!.locale), THEME_IDS[choice], await noSellActive(db, conv!.id), cp), "card");
      return;
    }
    // lang_kn: a language button from before Hindi replaced the third language; those chats continue in English.
    if (choice === "lang_en" || choice === "lang_hi" || choice === "lang_kn") {
      const locale = choice === "lang_hi" ? "hi" : "en";
      await db.prepare("UPDATE conversations SET locale = ?2, consent_at = COALESCE(consent_at, ?3), first_question_msg = NULL WHERE id = ?1").bind(conv!.id, locale, nowIso()).run();
      const cp2 = copyFor(locale);
      if (conv!.firstQuestion) {
        // The question the person asked before choosing a language: the assistant answers it (its text may already be wiped, and then it cannot).
        // Without the assistant: the fixed-answer router (ticket 31), or the call-request line (ticket 30).
        const asked = await firstQuestion(db, conv!.firstQuestion);
        const key = conv!.firstQuestion;
        // Ticket 49: a reading-safety worry as the first message: the fixed reply, never the assistant (see gate()).
        const reading = asked ? readingSafety(asked.text) : null;
        if (reading) {
          await readingReply(reading, cp2, (out, step) => sendMessage(env, conv!.id, out, `${key}:${step}`));
          return;
        }
        // Ticket 41: a sexual-function concern as the first message: the fixed answer, never the assistant (see classified()).
        if (asked && isSexualHealth(asked.text) && classifyWithoutAI(asked.text) !== "abuse") {
          await routeTopic("sexual_health", cp2, (out, step) => sendMessage(env, conv!.id, out, `${key}:${step}`));
          return;
        }
        // Ticket 79: "GIFT <code>" as the first message (the gift's link): the gift, in the language just chosen, then the booking.
        const firstGift = asked ? giftCodeIn(asked.text) : null;
        if (firstGift) {
          await giftCode(firstGift, locale, (out, step) => sendMessage(env, conv!.id, out, `${key}:${step}`), key);
          return;
        }
        // Ticket 104: READING as the first message (a friend's link): the readings, in the language just chosen.
        if (asked && isReadingWord(asked.text) && tarotReadings(env).length) {
          await sendMessage(env, conv!.id, await readingsOut(env, conv!.id, langOf(locale)), `${key}:readings`);
          return;
        }
        // Ticket 95: "Today's card" as the first message (the ads' prefilled text): the card of the day, in the language just chosen.
        if (asked && tarotGameOn(env) && channelOn(env) && isTodayWord(asked.text)) {
          const outs = await todayOut(env, db, conv!.id, langOf(locale));
          if (outs) {
            await sendMessage(env, conv!.id, outs[0], `${key}:today`);
            await sendMessage(env, conv!.id, outs[1], `${key}:today-more`);
            return;
          }
        }
        // Ticket 57: TAROT as the first message (the game's "Continue with WhatsApp" text): the login button, in the language just chosen.
        const firstCode = asked && tarotGameOn(env) ? tarotCodeIn(asked.text) : null; // ticket 60
        if (asked && tarotGameOn(env) && (firstCode || (isTarotWord(asked.text) && classifyWithoutAI(asked.text) === "TO_CLASSIFIER"))) {
          const out = firstCode ? await tarotCodeOut(env, db, conv!.id, langOf(locale), firstCode) : await tarotOut(env, db, conv!.id, langOf(locale));
          if (out) {
            await sendMessage(env, conv!.id, out, `${key}:tarot`);
            return;
          }
        }
        // Ticket 77: with the front door on, "Book a call" (the website's and the ads' prefilled text) as the first message is the Book tap:
        // Amma's recorded welcome (if set) and "What would you like help with?", in the language just chosen, never the assistant.
        if (asked && frontDoorOn(env) && isBookingWord(asked.text) && !(await noSellActive(db, conv!.id))) {
          await db.prepare("UPDATE person_state SET book_tap_at = ?2 WHERE conversation_id = ?1").bind(conv!.id, nowIso()).run();
          await bookingChoice(env, "menu_book", conv!.id, key);
          return;
        }
        // Ticket 49: CARD as the first message (the ad's prefilled text): the theme buttons, in the language just chosen.
        if (asked && isCardWord(asked.text) && classifyWithoutAI(asked.text) === "TO_CLASSIFIER") {
          await sendMessage(env, conv!.id, await cardReply(db, conv!.id, locale, null, await noSellActive(db, conv!.id), cp2), `${key}:card`);
          return;
        }
        const answered = asked
          ? await answerWithAI({
              env, conv: { ...conv!, locale, consent_at: nowIso(), mode: conv!.mode }, text: asked.text, msgId: key, messages: asked.messages,
              send: (out, step) => sendMessage(env, conv!.id, out, `${key}:${step}`),
            })
          : "off";
        if (answered === "finished") return; // the answer carried its own buttons, or nothing more is to be said
        if (answered === "off" || answered === "reprompt") {
          // Without the assistant: "call me" gets the call-request line (ticket 30); otherwise the fixed-answer router, in the language just
          // chosen (ticket 31, I1). Either carries the menu.
          if (asked && isCallRequest(asked.text)) {
            await sendMessage(env, conv!.id, menuOut(cp2, false, cp2.callRequest), `${key}:callreq`);
            return;
          }
          const topic = asked && classifyWithoutAI(asked.text) === "TO_CLASSIFIER" && !isJobText(asked.text) ? matchTopic(asked.text) : null;
          if (topic) {
            await routeTopic(topic, cp2, (out, step) => sendMessage(env, conv!.id, out, `${key}:${step}`));
            return;
          }
          if (asked && classifyWithoutAI(asked.text) === "TO_CLASSIFIER") {
            await sendMessage(env, conv!.id, menuOut(cp2, await noSellActive(db, conv!.id), cp2.ack, true), `${key}:ack`);
            return;
          }
        }
      }
      // Ticket 52: with the front door on, "What would you like help with?" instead of the menu (it carries Sessions & packages and Help too).
      // Not in the no-selling week after a crisis message, nor while bookings are paused: then the menu, as before.
      if (frontDoorOn(env) && !(await noSellActive(db, conv!.id)) && (await bookingsOpen(env))) {
        await sendTopicList(env, conv!.id, cp2, `${m.id}:topics`);
        return;
      }
      await menu(cp2, "menu");
      return;
    }
    if (choice === "menu_book" || choice === "book_call" || /^(pk|go|gate|cat|tp)_/.test(choice ?? "")) await db.prepare("UPDATE person_state SET book_tap_at = ?2 WHERE conversation_id = ?1").bind(conv!.id, nowIso()).run(); // a buying tap (warm leads in the digest)
    if (await channelChoice(env, choice, conv!.id, (out) => reply(out, "channel"))) return; // ticket 95: a poster's "Posted"
    if (dailyOn(env) && (await dailyChoice(env, choice, conv!.id, langOf(conv!.locale), (out) => reply(out, `daily-${choice}`)))) return; // ticket 96
    if (await dayCancelChoice(env, choice, conv!.id, m.id)) return; // ticket 80: a day we cancelled (src/daycancel.ts)
    if (await giftChoice(env, choice, conv!.id, m.id)) return; // ticket 79: "Gift a call to someone" (src/gift.ts)
    if (await takeawayChoice(env, choice, conv!.id, m.id)) return; // ticket 78: the call's takeaway and the day-3 check-in (src/takeaway.ts)
    if (await intentChoice(env, choice, conv!.id)) return; // ticket 41: the questions after a paid ₹99 call
    if (await frontDoorChoice(env, choice, conv!.id, m.id)) return; // ticket 52: a topic at the front door (src/frontdoor.ts)
    if (await offerChoice(env, choice, conv!.id, m.id)) return; // ticket 49: a catalogue service (src/offer.ts), before the call's age ids
    if (await bookingChoice(env, choice, conv!.id, m.id)) return;
    if (await sessionChoice(env, choice, conv!.id, m.id)) return;
    if (await packChoice(env, choice, conv!.id, m.id)) return;
    if (await bookingsChoice(env, choice, conv!.id, m.id)) return;
    if (await rescheduleChoice(env, choice, conv!.id, m.id)) return;
    if (choice === "menu_how") {
      // Help: the 6 answers, then My bookings, Talk to a person and Change language (9 rows). Ticket 56: with KARMIC_FRONT_DOOR "true",
      // "Who is it for?" after "How it works" (10 rows, WhatsApp's most).
      const faqRows = config.faqIds.map((id) => ({ id: `faq_${id}`, title: cp.faqTitles[id] }));
      if (frontDoorOn(env)) faqRows.splice(config.faqIds.indexOf("how_it_works") + 1, 0, { id: "faq_who_for", title: cp.faqWhoTitle });
      await reply(
        {
          type: "list",
          body: cp.helpListBody,
          button: cp.faqButton,
          rows: [
            ...faqRows,
            { id: "menu_bookings", title: cp.rowMyBookings },
            { id: "menu_person", title: cp.btnPerson },
            { id: "menu_lang", title: cp.changeLanguageRow },
          ],
        },
        "faq",
      );
      return;
    }
    if (choice === "menu_lang") {
      await reply(
        {
          type: "buttons",
          body: cp.chooseLanguage,
          buttons: [
            { id: "lang_en", title: LANGUAGE_BUTTONS.en },
            { id: "lang_hi", title: LANGUAGE_BUTTONS.hi },
          ],
        },
        "lang",
      );
      return;
    }
    if (choice === "menu_ask") {
      // The old "Ask a question" button, still sitting in older chats.
      await reply({ type: "text", text: cp.askPrompt }, "ask");
      return;
    }
    const faq = config.faqIds.find((id) => `faq_${id}` === choice);
    const who = choice === "faq_who_for" && frontDoorOn(env); // ticket 56: only while the front door is on
    if (faq || who) {
      // One message: the answer with the menu buttons under it. Only an answer too long for a button message's body goes as text, then the menu.
      const answer = faq ? cp.faqAnswers[faq] : cp.faqWhoAnswer;
      if (answer.length <= config.whatsapp.buttonBodyMax) {
        await reply(menuOut(cp, await noSellActive(db, conv!.id), answer), "answer");
        return;
      }
      await reply({ type: "text", text: answer }, "answer");
      await menu(cp, "menu");
      return;
    }
    if (choice === "book_keep") return; // "Keep it" under the already-booked message: nothing to do
    if (choice === null) {
      // A template quick-reply tap: the options if an offer is open; "Book a session" (package_confirmed) for someone with sessions left;
      // otherwise it is treated like free text.
      if (await openOffer()) return;
      if (m.type === "button" && (await creditBalance(db, conv!.id)) > 0 && (await packChoice(env, "bk_new", conv!.id, m.id))) return;
      await classified("TO_CLASSIFIER");
    }
    // Any other id (an old or unknown button): nothing.
  }
}
