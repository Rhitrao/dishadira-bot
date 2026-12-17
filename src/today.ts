// Today (/app): "What needs me now?" (docs/CONSOLE-PRD.md, "Today"). In this order: Safety, Waiting for a reply, Approvals (owner),
// Up next, Later, and Loose ends. Owners get a banner only for what affects everyone (bookings paused, payments failing, the bot not run).
// A practitioner sees only their own calls and their own customers' safety cards, and nothing about money.
// Server-rendered, no scripts; every change is a POST with Origin (checked in src/console.ts) + a per-form member CSRF token, and
// every button and every POST asks the same can() (src/auth.ts), through the helpers below, so a hidden button and a refused POST agree.
// Outcome taps use the same write as /amma (recordOutcome in src/outcomes.ts); the cron applies them after the undo window.
import { cardTestLine } from "./cardtest";
import { sessionLinkButton } from "./sessionlink";
import { maySeeNotes, todayAddNote, todayNotes } from "./notes";
import type { D1Result } from "@cloudflare/workers-types";
import { Hono } from "hono";
import { html, raw } from "hono/html";
import { FIRST_BUY } from "./amma";
import { can, canAny, memberById, memberCsrf, seesNumber, type Member } from "./auth";
import { chatTextHidden, prices } from "./business";
import { minutesFor, otherServiceLabel } from "./catalogue";
import { config } from "./config";
import { auditStmt, badgesOf, languageCsrf, refused, S, type ConsoleCtx, type ConsoleVars } from "./console";
import { consoleCopy, consoleLang, type ConsoleLang } from "./console-copy";
import { rupees, serviceName, type ForWhom } from "./copy";
import type { Env } from "./env";
import { aboutHtml, OUT_OF_SCOPE, seesAbout } from "./intent";
import { INTAKE_LINE } from "./offer";
import { cameFor, clarityLabel } from "./frontdoor";
import { cameFrom, sourceLine } from "./warm";
import { heartbeatStale } from "./mail";
import { isOutcomeValue, recordOutcome, undoOutcome, type OutcomeValue } from "./outcomes";
import { razorpay } from "./pay/razorpay";
import { decideRequest, openRequests, REQUEST_ACTION, requestById, targetId, type Decided, type RequestRow } from "./requests";
import { iso, istDay, istMinutes } from "./slots";
import { bookingsOpen } from "./switches";
import { takeawayBox } from "./takeaway";
import { dayCancelButton } from "./daycancel";
import {
  appointmentRow, banner, bookingChip, button, callButton, callLangText, clock, confirmStep, consoleFrame, dayName, emptyState, firstName,
  forWhomText, ledger, listRow, phoneHtml, roleName, rows as rowList, screenHead, section, statusChip,
} from "./ui";

// ---------- Today's words, English and Hindi, in the shape of src/console-copy.ts (a later review moves them into the catalogue) ----------
const en = {
  noName: "No name",
  safetyCrisis: (who: string) => `Crisis message from ${who}`,
  safetyEmergency: (who: string) => `Possible medical emergency: ${who}`,
  openPage: "Open their page",
  replyTo: (who: string) => `Reply to ${who}`,
  refundTitle: (amount: string, who: string) => `Refund ${amount} to ${who}`,
  blockTitle: (who: string) => `Block ${who}`,
  markPaidTitle: (amount: string, who: string) => `${amount} received from ${who}, outside Razorpay`,
  askedBy: (name: string, ago: string) => `Asked by ${name}, ${ago}`,
  reasonLine: (r: string) => `Reason: ${r}`,
  refundEffect: (amount: string, who: string) => `${amount} goes back to ${who}'s original payment method. The bank takes a few days.`,
  refundYes: (amount: string) => `Refund ${amount}`,
  blockEffect: (who: string) => `${who} gets no more replies from the bot. You can unblock them on their page.`,
  blockYes: (who: string) => `Block ${who}`,
  markPaidEffect: (amount: string) => `This records that ${amount} was received outside Razorpay and confirms their booking. They get the usual confirmation on WhatsApp.`,
  markPaidYes: (amount: string) => `Record ${amount} as received`,
  kindCall: (min: number) => `${min}-minute call`,
  kindSession: "Session",
  kindSessionPackage: (n: number, size: number) => `Session ${n} of ${size}, from a package`,
  outSESSION: "Book a session",
  outNOT_FIT: "Not a fit",
  outMISSED: "Didn't pick up",
  outRUDE: "Reported behaviour",
  marked: (outcome: string) => `Marked: ${outcome}`,
  noOutcomeYet: "No outcome marked yet",
  reportEffect: (amount: string) => `They're blocked from the bot when the undo time ends, and their ${amount} refund waits for the owner.`,
  reportYes: "Report and block",
  tomorrowLine: (calls: number, sessions: number) =>
    calls + sessions === 0
      ? "Tomorrow: nothing booked"
      : `Tomorrow: ${[calls ? (calls === 1 ? "1 call" : `${calls} calls`) : "", sessions ? (sessions === 1 ? "1 session" : `${sessions} sessions`) : ""].filter(Boolean).join(", ")}`,
  noOutcomeFrom: (day: string) => `${day}: no outcome marked yet`,
  unpaidLinks: (n: number) => (n === 1 ? "1 payment link sent today isn't paid" : `${n} payment links sent today aren't paid`),
  openChats: (n: number) => (n === 1 ? "1 chat is still waiting for a reply" : `${n} chats are still waiting for a reply`),
  notStarted: "This call hasn't started yet. Nothing was saved.",
  tooLateToMark: "More than 24 hours have passed since this call, so it can't be marked here. Nothing was saved.",
  changed: "This booking has changed. Nothing was saved.",
  callTitle: (who: string) => `Call ${who}`,
  callLogged: "Showing the number was recorded.",
  backToday: "Back to Today",
  someone: "someone",
  flashUndone: "Undone. Nothing will happen.",
  flashHandedBack: "Handed back to the bot.",
  flashApproved: "Approved and done.",
  flashDeclined: "Declined. Nothing was changed.",
  flashRecorded: "Recorded as received. Their booking is confirmed.",
  flashLate: "Recorded as received, but that time was taken in the meantime, so nothing was booked. Offer them a new time from the Inbox, or refund them.",
  flashNothing: "Decided. There was nothing left to do.",
  flashAlready: "Someone already decided this. Nothing was changed.",
  flashGone: "Nothing changed: this was already done.",
  ago: (min: number) => (min < 1 ? "just now" : min < 60 ? `${min} min ago` : min < 48 * 60 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} days ago`),
  flashSaved: "Saved.",
};
type TodayCopy = { [K in keyof typeof en]: (typeof en)[K] extends (...a: infer A) => string ? (...a: A) => string : string };

const hi: TodayCopy = {
  noName: "नाम नहीं",
  safetyCrisis: (who) => `${who} का संकट वाला संदेश`,
  safetyEmergency: (who) => `शायद मेडिकल इमरजेंसी: ${who}`,
  openPage: "उनका पेज खोलें",
  replyTo: (who) => `${who} को जवाब दें`,
  refundTitle: (amount, who) => `${who} को ${amount} रिफ़ंड`,
  blockTitle: (who) => `${who} को ब्लॉक करें`,
  markPaidTitle: (amount, who) => `${who} से ${amount} मिले, Razorpay के बाहर`,
  askedBy: (name, ago) => `${name} ने पूछा, ${ago}`,
  reasonLine: (r) => `वजह: ${r}`,
  refundEffect: (amount, who) => `${amount} ${who} के उसी पेमेंट तरीक़े में वापस जाएँगे। बैंक को कुछ दिन लगते हैं।`,
  refundYes: (amount) => `${amount} रिफ़ंड करें`,
  blockEffect: (who) => `${who} को बॉट से अब कोई जवाब नहीं मिलेगा। उनके पेज से अनब्लॉक कर सकते हैं।`,
  blockYes: (who) => `${who} को ब्लॉक करें`,
  markPaidEffect: (amount) => `इससे दर्ज होगा कि ${amount} Razorpay के बाहर मिले, और उनकी बुकिंग पक्की हो जाएगी। उन्हें WhatsApp पर हमेशा वाली पुष्टि मिलेगी।`,
  markPaidYes: (amount) => `${amount} मिले, दर्ज करें`,
  kindCall: (min) => `${min} मिनट की कॉल`,
  kindSession: "सेशन",
  kindSessionPackage: (n, size) => `पैकेज का सेशन ${n}/${size}`,
  outSESSION: "सेशन बुक करें",
  outNOT_FIT: "सही नहीं",
  outMISSED: "फ़ोन नहीं उठाया",
  outRUDE: "बुरे बर्ताव की शिकायत",
  marked: (outcome) => `दर्ज: ${outcome}`,
  noOutcomeYet: "अभी कुछ दर्ज नहीं",
  reportEffect: (amount) => `वापस लेने का समय ख़त्म होते ही वे बॉट से ब्लॉक हो जाएँगे, और उनका ${amount} रिफ़ंड मालिक के फ़ैसले का इंतज़ार करेगा।`,
  reportYes: "शिकायत करें और ब्लॉक करें",
  tomorrowLine: (calls, sessions) =>
    calls + sessions === 0 ? "कल: कुछ बुक नहीं" : `कल: ${[calls ? `${calls} कॉल` : "", sessions ? `${sessions} सेशन` : ""].filter(Boolean).join(", ")}`,
  noOutcomeFrom: (day) => `${day}: अभी कुछ दर्ज नहीं`,
  unpaidLinks: (n) => `आज भेजे गए ${n} पेमेंट लिंक का पेमेंट नहीं हुआ`,
  openChats: (n) => `${n} चैट अभी भी जवाब का इंतज़ार कर रही हैं`,
  notStarted: "यह कॉल अभी शुरू नहीं हुई। कुछ सेव नहीं हुआ।",
  tooLateToMark: "इस कॉल को 24 घंटे से ज़्यादा हो गए, इसलिए यहाँ दर्ज नहीं हो सकता। कुछ सेव नहीं हुआ।",
  changed: "यह बुकिंग बदल गई है। कुछ सेव नहीं हुआ।",
  callTitle: (who) => `${who} को कॉल करें`,
  callLogged: "नंबर दिखाना दर्ज कर लिया गया है।",
  backToday: "आज पर वापस",
  someone: "किसी",
  flashUndone: "वापस ले लिया। कुछ नहीं होगा।",
  flashHandedBack: "बॉट को वापस दे दिया।",
  flashApproved: "मंज़ूर हो गया और काम हो गया।",
  flashDeclined: "मना कर दिया। कुछ नहीं बदला।",
  flashRecorded: "मिला हुआ दर्ज कर लिया। उनकी बुकिंग पक्की हो गई।",
  flashLate: "मिला हुआ दर्ज कर लिया, पर इस बीच वह समय किसी और ने ले लिया, इसलिए कुछ बुक नहीं हुआ। इनबॉक्स से उन्हें नया समय दें, या पैसे लौटा दें।",
  flashNothing: "फ़ैसला हो गया। करने को कुछ बचा नहीं था।",
  flashAlready: "किसी ने पहले ही फ़ैसला कर दिया। कुछ नहीं बदला।",
  flashGone: "कुछ नहीं बदला: यह पहले ही हो चुका था।",
  ago: (min) => (min < 1 ? "अभी" : min < 60 ? `${min} मिनट पहले` : min < 48 * 60 ? `${Math.round(min / 60)} घंटे पहले` : `${Math.round(min / 1440)} दिन पहले`),
  flashSaved: "सेव हो गया।",
};

export const TODAY_COPY: Record<ConsoleLang, TodayCopy> = { en, hi };
const todayCopy = (locale: string | null | undefined) => TODAY_COPY[consoleLang(locale)];

// ---------- the bookings Today shows ----------
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const OUTCOME_HOURS = 24; // "How did it go?" from the start time until this many hours later

export type Booking = {
  kind: "CALL" | "SESSION"; id: number; slotId: number; startUtc: string; endUtc: string; state: string;
  convId: number; name: string | null; waId: string; locale: string; service: string; callLang: string | null; forWhom: ForWhom | null;
  practitionerId: number | null; origin: string | null; packSize: number | null; packNo: number | null; firstBuy: number; amount: number | null;
  oid: number | null; value: string | null; tappedAt: string | null; undoUntil: string | null; appliedAt: string | null;
  profession: string | null; helpArea: string | null; outOfScope: number; // ticket 41 (src/intent.ts)
  serviceKey: string | null; // ticket 48: the catalogue row (NULL before 0021)
  intake: string | null; // ticket 49: their answer to the service's question after payment (src/offer.ts)
  topic: string | null; // ticket 52: the topic tapped at the front door (src/frontdoor.ts)
  source: string | null; // ticket 77: where she came from ("web", "A1"; src/warm.ts), owner only
};

const PAID = "('PAID','REFUND_PENDING','REFUNDED','REFUND_FAILED')";
// Ticket 41: an open "consider a refund" item on this booking (src/intent.ts).
const SCOPE = (target: string) => `EXISTS (SELECT 1 FROM attention a WHERE a.kind = '${OUT_OF_SCOPE}' AND a.resolved_at IS NULL AND a.target = ${target})`;
// The same calls and sessions /amma lists, plus whose they are. `where` narrows to a time range or one row; ?3 is the practitioner (NULL = all).
const CALLS_SQL = (where: string) => `SELECT 'CALL' AS kind, i.id, i.slot_id AS slotId, s.start_utc AS startUtc, s.end_utc AS endUtc, i.state,
    c.id AS convId, c.display_name AS name, c.wa_id AS waId, c.locale, i.service, i.call_lang AS callLang, i.for_whom AS forWhom,
    i.practitioner_id AS practitionerId, NULL AS origin, NULL AS packSize, NULL AS packNo, 0 AS firstBuy, ${prices().intro} AS amount,
    o.id AS oid, o.value, o.tapped_at AS tappedAt, o.undo_until AS undoUntil, o.applied_at AS appliedAt,
    i.profession, i.help_area AS helpArea, ${SCOPE("'intro:' || i.id")} AS outOfScope, COALESCE(i.service_key, s.service_key) AS serviceKey, NULL AS intake, i.topic, i.source
  FROM intros i JOIN slots s ON s.id = i.slot_id JOIN conversations c ON c.id = i.conversation_id
  LEFT JOIN outcomes o ON o.intro_id = i.id AND o.slot_id = i.slot_id
  WHERE s.kind = 'CALL' AND i.state IN ('PAID','RESCHEDULED','CALLED_SESSION','CALLED_NOT_FIT','MISSED','RUDE') AND (?3 IS NULL OR i.practitioner_id = ?3) AND ${where}`;
const SESSIONS_SQL = (where: string) => `SELECT 'SESSION' AS kind, se.id, se.slot_id AS slotId, s.start_utc AS startUtc, s.end_utc AS endUtc, se.state,
    c.id AS convId, c.display_name AS name, c.wa_id AS waId, c.locale, se.service, COALESCE(se.call_lang, i.call_lang) AS callLang,
    COALESCE(se.for_whom, i.for_whom) AS forWhom, se.practitioner_id AS practitionerId, se.origin,
    (SELECT k.size FROM packages k WHERE k.id = se.package_id) AS packSize,
    (SELECT COUNT(*) FROM credits cr WHERE cr.package_id = se.package_id AND cr.reason = 'BOOK' AND cr.session_id <= se.id) AS packNo,
    ${FIRST_BUY} AS firstBuy,
    COALESCE((SELECT k.price_paise FROM packages k WHERE k.id = se.package_id),
             (SELECT COALESCE(p.paid_paise, p.amount_paise) FROM payments p WHERE p.purpose = 'SESSION' AND p.target_id = se.id AND p.state IN ${PAID} ORDER BY p.id LIMIT 1)) AS amount,
    o.id AS oid, o.value, o.tapped_at AS tappedAt, o.undo_until AS undoUntil, o.applied_at AS appliedAt,
    (SELECT x.profession FROM intros x WHERE x.conversation_id = c.id AND x.profession IS NOT NULL ORDER BY x.id DESC LIMIT 1) AS profession,
    (SELECT x.help_area FROM intros x WHERE x.conversation_id = c.id AND x.help_area IS NOT NULL ORDER BY x.id DESC LIMIT 1) AS helpArea,
    ${SCOPE("'session:' || se.id")} AS outOfScope, COALESCE(se.service_key, s.service_key) AS serviceKey, se.intake_answer AS intake, se.topic, se.source
  FROM sessions se JOIN slots s ON s.id = se.slot_id JOIN conversations c ON c.id = se.conversation_id
  LEFT JOIN intros i ON i.id = se.intro_id LEFT JOIN outcomes o ON o.session_id = se.id
  WHERE s.kind = 'SESSION' AND se.state IN ('CONFIRMED','CREDIT_BOOKED','NOT_FIT') AND (?3 IS NULL OR se.practitioner_id = ?3) AND ${where}`;

export async function bookingsBetween(env: Env, fromUtc: string, toUtc: string, practitionerId: number | null): Promise<Booking[]> {
  const where = "s.start_utc >= ?1 AND s.start_utc < ?2";
  const [calls, sessions] = await env.DB.batch([
    env.DB.prepare(CALLS_SQL(where)).bind(fromUtc, toUtc, practitionerId),
    env.DB.prepare(SESSIONS_SQL(where)).bind(fromUtc, toUtc, practitionerId),
  ]);
  return [...(calls.results as Booking[]), ...(sessions.results as Booking[])].sort((a, b) => a.startUtc.localeCompare(b.startUtc) || a.id - b.id);
}

async function bookingOf(env: Env, kind: "CALL" | "SESSION", id: number): Promise<Booking | null> {
  const sql = kind === "CALL" ? CALLS_SQL("i.id = ?1 AND ?2 IS NULL") : SESSIONS_SQL("se.id = ?1 AND ?2 IS NULL");
  return env.DB.prepare(sql).bind(id, null, null).first<Booking>();
}

// ---------- the permission questions, asked the same way by the page and by each POST ----------
const startMs = (b: Booking) => Date.parse(b.startUtc);
// A call may be marked from its start until OUTCOME_HOURS later, by whoever may mark it. A session has one answer, "Not a fit", and only
// on a buyer's very first session (no ₹99 call before it), as on /amma.
const mayMark = (m: Member, b: Booking) => can(m, "mark_outcome", { practitionerId: b.practitionerId }) === "yes";
const outcomeOpen = (b: Booking, now: number) => now >= startMs(b) && now < startMs(b) + OUTCOME_HOURS * HOUR;
const outcomesFor = (b: Booking): OutcomeValue[] =>
  b.kind === "CALL" ? (["PAID", "RESCHEDULED"].includes(b.state) ? ["SESSION", "NOT_FIT", "MISSED", "RUDE"] : []) : ["CONFIRMED", "CREDIT_BOOKED"].includes(b.state) && b.firstBuy === 1 ? ["NOT_FIT"] : [];
// Ticket 46 (CONTRACT v15): the number, and a one-tap Call (tel:) on every booking, for the owner and the booking's own practitioner.
const seesNumberOf = (m: Member, b: Booking) => seesNumber(m, b.practitionerId);
// Who sees what: an owner or staff member sees every booking (null), a practitioner their own.
const scopeOf = (m: Member) => (can(m, "view_today") === "yes" ? null : m.id);
// Safety text: owners, and the practitioner whose customer it is. Staff see only that an owner is needed.
const seesSafety = (m: Member) => can(m, "read_chat", { safety: true, practitionerId: m.id }) === "yes";

const kindKey = (b: Booking) => (b.kind === "CALL" ? "intro" : "session");
const outScope = (b: Booking, v: string) => `outcome:${kindKey(b)}:${b.id}:${v}`;

// ---------- small text helpers ----------
// The name on a card's title; the number goes on its own line, as phoneHtml() draws it for this member.
const who = (name: string | null, t: TodayCopy) => firstName(name, t.noName);
const agoText = (utc: string, now: number, t: TodayCopy) => t.ago(Math.max(0, Math.round((now - Date.parse(utc)) / 60_000)));
const at = (utc: string, now: number, locale: string) => (istDay(Date.parse(utc)) === istDay(now) ? clock(utc, locale) : `${dayName(utc, locale)}, ${clock(utc, locale)}`);
const outWord = (v: string, t: TodayCopy) => (isOutcomeValue(v) ? (t[`out${v}`] as string) : "");
const dayStartUtc = (ymd: string) => iso(Date.parse(`${ymd}T00:00:00+05:30`));

// A few lines of layout the shared stylesheet doesn't have: rows wrapped for their anchors keep their dividers.
const TODAY_CSS = raw(`<style>.ledger>.bk+.bk>.appt{border-top:1px solid var(--line)}.bk{scroll-margin-top:16px}.outq{font-weight:600;margin:8px 0 0}
.saved{font-weight:600;margin:0}.saved+.acts{margin-top:8px}details.more{margin-top:8px}details.more>summary{list-style:none}details.more>summary::-webkit-details-marker{display:none}
details.more[open]>summary{margin-bottom:8px}
@media (min-width:900px){.card:not(:has(details)):has(>.acts){display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:24px;align-items:center}
.card:not(:has(details))>.acts{grid-column:2;grid-row:1/span 4;margin:0}}</style>`);

// ---------- one booking row ----------
async function bookingRow(c: ConsoleCtx, b: Booking, now: number, hero = false) {
  const m = c.get("member");
  const jwt = c.get("jwt");
  const cc = consoleCopy(m.locale);
  const t = todayCopy(m.locale);
  const lang = consoleLang(m.locale);
  const kindText =
    otherServiceLabel(b.serviceKey, lang) ??
    (b.kind === "CALL" ? t.kindCall(minutesFor("CALL")) : b.origin === "CREDIT" && b.packSize ? t.kindSessionPackage(b.packNo ?? 0, b.packSize) : t.kindSession);
  const details = [kindText, forWhomText(b.forWhom, m.locale), callLangText(b.callLang ?? b.locale, m.locale)];
  if (istDay(startMs(b)) !== istDay(now)) details.unshift(dayName(b.startUtc, m.locale));
  const full = seesNumberOf(m, b);

  let extra: unknown = "";
  const nowStr = iso(now);
  if (b.oid !== null && b.value) {
    const word = outWord(b.value, t);
    if (!b.appliedAt && (b.undoUntil ?? "") > nowStr) {
      const undo = mayMark(m, b) ? button({ label: cc.undo, post: { action: "/app/today/undo", csrf: await memberCsrf(jwt, m, `undo:${b.oid}`), fields: { outcome: String(b.oid) } } }) : "";
      extra = html`<p class="saved" role="status">${word} · ${cc.savedUndoUntil(clock(b.undoUntil!, m.locale))}</p>${undo ? html`<div class="acts">${undo}</div>` : ""}`;
    } else extra = html`<p class="saved">${t.marked(word)}</p>`;
  } else if (mayMark(m, b) && outcomesFor(b).length && outcomeOpen(b, now)) {
    const vs = outcomesFor(b);
    const amount = rupees(b.amount ?? prices().intro);
    const label: Record<OutcomeValue, string> = { SESSION: cc.outcomeSession, NOT_FIT: cc.outcomeNotFit(amount), MISSED: cc.outcomeMissed, RUDE: cc.reportBehaviour };
    const post = async (v: OutcomeValue) => ({ action: "/app/today/outcome", csrf: await memberCsrf(jwt, m, outScope(b, v)), fields: { kind: kindKey(b), id: String(b.id), v } });
    const main = await Promise.all(vs.filter((v) => v !== "RUDE").map(async (v) => button({ label: label[v], post: await post(v), kind: v === "SESSION" ? "primary" : "secondary" })));
    // "Report behaviour" sits under More, away from the outcome buttons, behind a confirm step that says what happens.
    const more = vs.includes("RUDE")
      ? html`<details class="more"><summary class="btn quiet">${cc.tabMore}</summary>${confirmStep({ label: `${cc.reportBehaviour}…`, effect: t.reportEffect(amount), confirm: t.reportYes, post: await post("RUDE") })}</details>`
      : "";
    extra = html`<p class="outq">${cc.howDidItGo}</p><div class="acts">${main}</div>${more}`;
  } else if (b.oid === null && outcomesFor(b).length && now >= startMs(b) + OUTCOME_HOURS * HOUR) {
    extra = statusChip(t.noOutcomeYet, "attention");
  }
  // Ticket 41: their work, what they'd like help with, and an open "consider a refund" item, before the call (src/intent.ts).
  if (await seesAbout(c.env.DB, m, b.practitionerId)) extra = html`${aboutHtml(b, m.locale)}${extra}`;
  // Ticket 49: their answer to the service's question after payment, for the owner and the session's practitioner only (as notes).
  if (b.intake && maySeeNotes(m, b.practitionerId)) extra = html`<p class="muted about">${INTAKE_LINE[lang](b.intake)}</p>${extra}`;
  // Ticket 52: what they came for (the topic tapped at the front door), for the owner and the booking's practitioner (as above).
  // Ticket 77: and where she came from ("Came from: web"), for the owner only, beside it.
  const came = maySeeNotes(m, b.practitionerId) ? cameFor(b.topic, lang) : null;
  const from = m.role === "OWNER" ? cameFrom(b.source, lang) : null;
  if (came || from) extra = html`<p class="muted about">${[came, from].filter(Boolean).join(" · ")}</p>${extra}`;
  // A call: "Send session link (₹799)" for whoever may book for them (ticket 40, src/sessionlink.ts).
  const slink = b.kind === "CALL" ? await sessionLinkButton(c.env, m, b.convId) : "";
  if (slink) extra = html`${extra}<div class="acts">${slink}</div>`;
  extra = html`${extra}${await todayAddNote(c, b)}`; // ticket 47 (src/notes.ts)
  // Ticket 78: after a Karmic Clarity Call that took place, the takeaway for her (src/takeaway.ts).
  if (b.kind === "CALL") extra = html`${extra}${await takeawayBox(c, { introId: b.id, convId: b.convId, practitionerId: b.practitionerId, state: b.state, startUtc: b.startUtc }, `/app#b-intro-${b.id}`)}`;
  return html`<div class="bk" id="b-${kindKey(b)}-${b.id}">${appointmentRow({
    time: clock(b.startUtc, lang),
    name: firstName(b.name, t.noName),
    phone: phoneHtml(b.waId, full),
    // ticket 49: a newer service by its own name only; ticket 56: a call from the front door is the Karmic Clarity Call
    service: clarityLabel(b.kind, b.topic, lang) ?? (otherServiceLabel(b.serviceKey, lang) ? "" : serviceName(b.service, lang)),
    details,
    status: b.oid === null ? bookingChip(b.state, m.locale) : "",
    call: full ? callButton(b.waId, cc.call, hero ? "primary" : "secondary") : "",
    extra,
  })}</div>`;
}

// The next booking, large: when it is ("Next · in 25 min", "Happening now"), the row itself with its Call and outcome buttons.
async function heroCard(c: ConsoleCtx, b: Booking, now: number) {
  const m = c.get("member");
  const cc = consoleCopy(m.locale);
  const start = startMs(b);
  const end = Date.parse(b.endUtc);
  const mins = Math.max(1, Math.round((start - now) / 60_000));
  const when = now >= end ? cc.heroAfter : now >= start ? cc.heroNow : cc.heroNext;
  const soon = now < start ? html` <span class="in">${cc.startsIn(cc.duration(Math.floor(mins / 60), mins % 60))}</span>` : "";
  return html`<div class="hero"><p class="when">${when}${soon}</p>${await bookingRow(c, b, now, true)}${await todayNotes(c, b)}</div>`;
}

// "Reply within 3 h" / "Reply within 25 min": the time left in WhatsApp's 24-hour window, in plain words (ticket 46).
export const timeLeft = (ms: number, locale: string | null | undefined) => {
  const cc = consoleCopy(locale);
  const min = Math.max(1, Math.floor(ms / 60_000));
  return min >= 60 ? cc.duration(Math.floor(min / 60), 0) : cc.duration(0, min);
};

// ---------- the stats strip (ticket 46) ----------
// Five numbers at the top of Today, each a link to where it comes from: today's bookings, this week's (Monday to Sunday), money received
// this week and this month (only for whoever may see money), and new enquiries today (owner and staff; a practitioner sees her own
// bookings only). Counts are the same bookings the rest of Today lists.
async function statsStrip(env: Env, m: Member, o: { now: number; todayYmd: string; day: Booking[]; scope: number | null; live: (b: Booking) => boolean }) {
  const cc = consoleCopy(m.locale);
  const dayStart = dayStartUtc(o.todayYmd);
  const dow = (new Date(Date.parse(`${o.todayYmd}T00:00:00Z`)).getUTCDay() + 6) % 7; // Monday 0
  const weekStart = iso(Date.parse(dayStart) - dow * DAY);
  const monthStart = dayStartUtc(`${o.todayYmd.slice(0, 8)}01`);
  const week = await bookingsBetween(env, weekStart, iso(Date.parse(weekStart) + 7 * DAY), o.scope);
  const calls = o.day.filter((b) => b.kind === "CALL").length;
  const stat = (x: { k: string; v: string; s: string; href: string; money?: boolean }) =>
    html`<a class="stat${x.money ? " money" : ""}" href="${x.href}"><span class="k">${x.k}</span><span class="v">${x.v}</span><span class="s">${x.s}</span></a>`;
  const items = [
    stat({ k: cc.stToday, v: String(o.day.length), s: o.day.length ? [calls ? cc.calCalls(calls) : "", o.day.length - calls ? cc.calSessions(o.day.length - calls) : ""].filter(Boolean).join(" · ") : cc.stTodayNone, href: "/app/calendar?view=day" }),
    stat({ k: cc.stWeek, v: String(week.length), s: cc.stStillToCome(week.filter((b) => o.live(b) && startMs(b) > o.now).length), href: "/app/calendar" }),
  ];
  if (can(m, "see_money") === "yes") {
    const money = (from: string) =>
      env.DB.prepare(`SELECT COALESCE(SUM(COALESCE(paid_paise, amount_paise)), 0) AS paise, COUNT(*) AS n FROM payments WHERE state IN ${PAID} AND created_at >= ?1`).bind(from).first<{ paise: number; n: number }>();
    const [w, mo] = await Promise.all([money(weekStart), money(monthStart)]);
    const month = cc.calMonthNames.split(" ")[Number(o.todayYmd.slice(5, 7)) - 1];
    items.push(stat({ k: cc.stWeekMoney, v: rupees(w?.paise ?? 0), s: cc.stPayments(w?.n ?? 0), href: "/app/payments", money: true }));
    items.push(stat({ k: cc.stMonthMoney(month), v: rupees(mo?.paise ?? 0), s: cc.stPayments(mo?.n ?? 0), href: "/app/payments", money: true }));
  }
  if (o.scope === null) {
    const e = await env.DB.prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(CASE WHEN EXISTS (SELECT 1 FROM intros i WHERE i.conversation_id = c.id AND i.state NOT IN ('HELD','EXPIRED')) THEN 1 ELSE 0 END), 0) AS booked
       FROM conversations c WHERE c.created_at >= ?1`,
    ).bind(dayStart).first<{ n: number; booked: number }>();
    items.push(stat({ k: cc.stEnquiries, v: String(e?.n ?? 0), s: cc.stBookedCall(e?.booked ?? 0), href: "/app/people" }));
  }
  return html`<div class="stats n${items.length}" role="group" aria-label="${cc.statsLabel}">${items}</div>`;
}

// ---------- the page ----------
type SafetyItem = { id: number; kind: string; createdAt: string; convId: number; name: string | null; waId: string };
type Waiting = { convId: number; name: string | null; waId: string; since: string | null; lastUserAt: string | null };

const FLASH: Record<string, keyof TodayCopy> = {
  undone: "flashUndone", handback: "flashHandedBack", approved: "flashApproved", declined: "flashDeclined", recorded: "flashRecorded",
  nothing: "flashNothing", gone: "flashGone", late: "flashLate", saved: "flashSaved",
};

export async function todayPage(c: ConsoleCtx, o: { flash?: string | null; status?: 200 | 403 | 409 | 503 } = {}) {
  const env = c.env;
  const m = c.get("member");
  const now = Date.now();
  const cc = consoleCopy(m.locale);
  const t = todayCopy(m.locale);
  const scope = scopeOf(m);
  const todayYmd = istDay(now);
  const dayStart = dayStartUtc(todayYmd);
  const dayEnd = iso(Date.parse(dayStart) + DAY);
  const isOwner = can(m, "business_settings") === "yes";

  // 1. Safety: an open crisis or emergency item; for a practitioner only their own customers'.
  const safety = (
    await env.DB.prepare(
      `SELECT a.id, a.kind, a.created_at AS createdAt, c.id AS convId, c.display_name AS name, c.wa_id AS waId
       FROM attention a JOIN conversations c ON a.target = 'conv:' || c.id
       WHERE a.kind IN ('CRISIS','EMERGENCY') AND a.resolved_at IS NULL
         AND (?1 IS NULL OR EXISTS (SELECT 1 FROM intros i WHERE i.conversation_id = c.id AND i.practitioner_id = ?1)
                         OR EXISTS (SELECT 1 FROM sessions s WHERE s.conversation_id = c.id AND s.practitioner_id = ?1))
       ORDER BY a.id LIMIT 50`,
    ).bind(scope).all<SafetyItem>()
  ).results;
  const safetyCards = safety.map((s) => {
    const person = who(s.name, t);
    const num = phoneHtml(s.waId, seesNumber(m, scope));
    if (!seesSafety(m))
      return html`<article class="card danger"><h3>${cc.safetyHidden}</h3><p class="why">${person} ${num} · ${at(s.createdAt, now, m.locale)}</p><div class="acts">${button({ label: t.openPage, href: `/app/people/${s.convId}`, kind: "primary" })}</div></article>`;
    // A safety follow-up is the owner's to answer: for the practitioner it opens the person's page, as before ticket 109.
    const href = canAny(m, "reply_chat") && m.role !== "PRACTITIONER" ? `/app/inbox/${s.convId}` : `/app/people/${s.convId}`;
    return html`<article class="card danger"><h3>${s.kind === "CRISIS" ? t.safetyCrisis(person) : t.safetyEmergency(person)}</h3>
<p class="why">${num} · ${at(s.createdAt, now, m.locale)} · ${cc.safetySent}</p><div class="acts">${button({ label: cc.openChat, href, kind: "danger" })}</div></article>`;
  });

  // 2. Waiting for a reply: every chat handed to the team, oldest first (owners, staff and, from ticket 109, the practitioner).
  const replies = canAny(m, "reply_chat");
  const waiting = replies
    ? (
        await env.DB.prepare(
          "SELECT id AS convId, display_name AS name, wa_id AS waId, human_since AS since, last_user_at AS lastUserAt FROM conversations WHERE mode = 'HUMAN' ORDER BY COALESCE(human_since, last_user_at, created_at), id LIMIT 50",
        ).all<Waiting>()
      ).results
    : [];
  // Today shows no message text; when the owner hides chat text from staff, their cards say so before they open the chat.
  const textHidden = replies && waiting.length ? await chatTextHidden(env.DB, m.role) : false;
  const waitingCards = await Promise.all(
    waiting.map(async (w) => {
      const end = w.lastUserAt ? Date.parse(w.lastUserAt) + config.windowHours * HOUR : 0;
      const windowLine = end > now ? cc.replyWithin(timeLeft(end - now, m.locale)) : cc.windowClosed;
      const why = w.since ? `${cc.askedForPerson(agoText(w.since, now, t))}. ${windowLine}.` : `${windowLine}.`;
      const handBack =
        can(m, "reply_chat") === "yes" && m.role !== "PRACTITIONER" // ticket 109: Shantha's card has Reply only
          ? button({ label: cc.handBack, post: { action: "/app/today/handback", csrf: await memberCsrf(c.get("jwt"), m, `handback:${w.convId}`), fields: { conv: String(w.convId) } } })
          : "";
      return html`<article class="card attention"><h3>${t.replyTo(who(w.name, t))} ${phoneHtml(w.waId, seesNumber(m, null))}</h3><p class="why">${why}</p>${textHidden ? html`<p class="muted">${cc.chatTextHidden}.</p>` : ""}
<div class="acts">${button({ label: cc.reply, href: `/app/inbox/${w.convId}`, kind: "primary" })}${handBack}</div></article>`;
    }),
  );

  // 3. Approvals (owners only): one card per open "ask owner" request.
  const approvals = isOwner ? await approvalCards(c, await openRequests(env, m.workspaceId), now) : [];

  // 4. Up next: today's calls and sessions in time order. The one that needs the practitioner next (ticket 39) is drawn first and large,
  // with its Call button: the first booking still on, not yet marked, and not more than an hour past its end (the Call button's window).
  const day = await bookingsBetween(env, dayStart, dayEnd, scope);
  const live = (b: Booking) => (b.kind === "CALL" ? ["PAID", "RESCHEDULED"].includes(b.state) : ["CONFIRMED", "CREDIT_BOOKED"].includes(b.state));
  const focus = day.find((b) => b.oid === null && live(b) && Date.parse(b.endUtc) + HOUR > now);
  const dayRows = await Promise.all(day.filter((b) => b !== focus).map((b) => bookingRow(c, b, now)));
  let upNext: unknown;
  if (day.length) upNext = html`${focus ? await heroCard(c, focus, now) : ""}${dayRows.length ? ledger(dayRows) : ""}`;
  else {
    const next = await nextBooking(env, dayEnd, scope);
    upNext = emptyState(next ? cc.noCallsToday(`${dayName(next, m.locale)}, ${clock(next, m.locale)}`) : cc.noCallsBooked, { label: cc.openCalendar, href: "/app/calendar" });
  }

  // 5. Later: tomorrow, with a link to the calendar.
  const tomorrowStart = dayEnd;
  const tomorrow = await bookingsBetween(env, tomorrowStart, iso(Date.parse(tomorrowStart) + DAY), scope);
  const later = rowList(
    listRow({
      href: "/app/calendar",
      title: t.tomorrowLine(tomorrow.filter((b) => b.kind === "CALL" && live(b)).length, tomorrow.filter((b) => b.kind === "SESSION" && live(b)).length),
      sub: dayName(tomorrowStart, m.locale),
      end: html`<span class="muted" aria-hidden="true">›</span>`,
    }),
  );

  // 6. Loose ends: earlier calls with no outcome (never a block on new bookings: they wait here); after today's last call, also
  // today's unmarked calls, unpaid links and open chats, so the day closes clean.
  const earlier = (await bookingsBetween(env, iso(Date.parse(dayStart) - 7 * DAY), dayStart, scope)).filter((b) => b.kind === "CALL" && b.oid === null && outcomesFor(b).length);
  const loose: unknown[] = await Promise.all(earlier.map((b) => bookingRow(c, b, now)));
  const looseLinks: unknown[] = [];
  const dayClosed = day.every((b) => Date.parse(b.endUtc) <= now);
  if (dayClosed) {
    for (const b of day.filter((b) => b.oid === null && outcomesFor(b).length))
      looseLinks.push(listRow({ href: `#b-${kindKey(b)}-${b.id}`, title: `${clock(b.startUtc, m.locale)} · ${who(b.name, t)}`, sub: t.noOutcomeYet }));
    if (scope === null && canAny(m, "move_booking")) {
      const unpaid = (await env.DB.prepare("SELECT COUNT(*) AS n FROM payments WHERE state IN ('CREATING','PENDING') AND created_at >= ?1").bind(dayStart).first<{ n: number }>())!.n;
      if (unpaid) looseLinks.push(listRow({ href: isOwner ? "/app/payments" : "/app/people", title: t.unpaidLinks(unpaid) }));
    }
    if (replies && waiting.length) looseLinks.push(listRow({ href: "/app/inbox", title: t.openChats(waiting.length) }));
  }
  const looseBody = html`${loose.length ? ledger(loose) : ""}${looseLinks.length ? rowList(looseLinks) : ""}`;

  // Banners, owners only, each with its fix.
  const banners: unknown[] = [];
  if (isOwner) {
    if (!(await bookingsOpen(env))) banners.push(banner({ text: cc.bannerPaused, fix: { label: cc.fixPaused, href: "/app/settings" } }));
    if (await env.DB.prepare("SELECT 1 AS x FROM payments WHERE state IN ('UNKNOWN','REFUND_FAILED') LIMIT 1").first())
      banners.push(banner({ text: cc.bannerPayments, fix: { label: cc.fixPayments, href: "/app/payments" }, tone: "danger" }));
    if (await heartbeatStale(env, now)) banners.push(banner({ text: cc.bannerBot, fix: { label: cc.fixBot, href: "/app/settings" }, tone: "danger" }));
  }

  // Ticket 46: no "Add your business name" card any more: without one, the frame shows the brand (config.brand); Settings → Business
  // still sets it.
  const ws = await env.DB.prepare("SELECT name FROM workspaces WHERE id = ?1").bind(m.workspaceId).first<{ name: string }>();
  const cardLine = isOwner ? await cardTestLine(env.DB, consoleLang(m.locale)) : null; // ticket 50: the owner only, while the test runs
  const sourcesLine = isOwner ? await sourceLine(env.DB, consoleLang(m.locale), now) : null; // ticket 77: the owner only, while codes are seen
  const stats = await statsStrip(env, m, { now, todayYmd, day, scope, live });

  // A gentle greeting by the hour in India, with the date, above the screen's question.
  const hour = Math.floor(istMinutes(iso(now)) / 60);
  const eyebrow = `${cc.greeting(hour, firstName(m.displayName, ""))} · ${dayName(iso(now), m.locale)}`;
  const body = html`${TODAY_CSS}${screenHead("today", m.locale, { eyebrow })}${stats}${cardLine ? html`<p class="muted" data-card-test>${cardLine}</p>` : ""}${sourcesLine ? html`<p class="muted" data-sources>${sourcesLine}</p>` : ""}
${safety.length ? section(cc.secSafety, safetyCards, safety.length) : ""}
${replies && waiting.length ? section(cc.secWaiting, waitingCards, waiting.length) : ""}
${approvals.length ? section(cc.secApprovals, approvals, approvals.length) : ""}
${section(cc.secUpNext, upNext, day.length)}${await dayCancelButton(c, todayYmd)}
${section(cc.secLater, later)}
${loose.length + looseLinks.length ? section(cc.secLooseEnds, looseBody, loose.length + looseLinks.length) : ""}`;

  const code = c.req.query("m") ?? "";
  const joined = ({ joined: S.invite.joined, transferred: S.transferred, transferred_p: S.transferredPractitioner } as Record<string, string>)[code];
  const flash = o.flash ?? (FLASH[code] ? (t[FLASH[code]] as string) : joined ?? null);
  return c.html(
    consoleFrame({
      role: m.role,
      locale: m.locale,
      active: "today",
      title: cc.tabToday,
      body,
      business: ws?.name ?? "",
      member: m.displayName ?? undefined,
      flash,
      banners,
      badges: badgesOf(c),
      language: { csrf: await languageCsrf(c.get("jwt"), m), back: "/app" },
      accent: c.get("accent"),
    }),
    o.status ?? 200,
  );
}

async function nextBooking(env: Env, fromUtc: string, practitionerId: number | null): Promise<string | null> {
  const r = await env.DB.prepare(
    `SELECT MIN(s.start_utc) AS at FROM slots s WHERE s.start_utc >= ?1 AND (
       (s.kind = 'CALL' AND EXISTS (SELECT 1 FROM intros i WHERE i.slot_id = s.id AND i.state IN ('PAID','RESCHEDULED') AND (?2 IS NULL OR i.practitioner_id = ?2)))
       OR (s.kind = 'SESSION' AND EXISTS (SELECT 1 FROM sessions se WHERE se.slot_id = s.id AND se.state IN ('CONFIRMED','CREDIT_BOOKED') AND (?2 IS NULL OR se.practitioner_id = ?2))))`,
  ).bind(fromUtc, practitionerId).first<{ at: string | null }>();
  return r?.at ?? null;
}

// The customer a request is about, and the amount (the request's own, else what was paid).
async function requestSubject(env: Env, r: RequestRow): Promise<{ name: string | null; waId: string; paise: number | null } | null> {
  const id = targetId(r.target);
  if (r.target.startsWith("conv:"))
    return env.DB.prepare("SELECT display_name AS name, wa_id AS waId, NULL AS paise FROM conversations WHERE id = ?1").bind(id).first();
  if (r.target.startsWith("intro:")) // the Inbox's cash booking: a held call with no payment yet
    return env.DB.prepare("SELECT c.display_name AS name, c.wa_id AS waId, NULL AS paise FROM intros i JOIN conversations c ON c.id = i.conversation_id WHERE i.id = ?1").bind(id).first();
  return env.DB.prepare(
    `SELECT c.display_name AS name, c.wa_id AS waId, COALESCE(p.paid_paise, p.amount_paise) AS paise FROM payments p JOIN conversations c ON c.id = CASE p.purpose
       WHEN 'INTRO' THEN (SELECT conversation_id FROM intros WHERE id = p.target_id)
       WHEN 'SESSION' THEN (SELECT conversation_id FROM sessions WHERE id = p.target_id)
       ELSE (SELECT conversation_id FROM packages WHERE id = p.target_id) END WHERE p.id = ?1`,
  ).bind(id).first();
}

async function approvalCards(c: ConsoleCtx, reqs: RequestRow[], now: number) {
  const m = c.get("member");
  const cc = consoleCopy(m.locale);
  const t = todayCopy(m.locale);
  return Promise.all(
    reqs.map(async (r) => {
      if (can(m, REQUEST_ACTION[r.kind]) !== "yes") return "";
      const subject = await requestSubject(c.env, r);
      const person = subject ? who(subject.name, t) : t.noName;
      const amount = rupees(r.amountPaise ?? subject?.paise ?? 0);
      const asker = await memberById(c.env, r.askedBy, m.workspaceId);
      const askerName = asker ? (asker.id === m.id ? cc.byYou : asker.displayName || asker.email) : t.someone;
      const why = html`${subject ? html`${phoneHtml(subject.waId, seesNumber(m, null))} · ` : ""}${t.askedBy(askerName, agoText(r.createdAt, now, t))}${r.reason ? html`<br>${t.reasonLine(r.reason)}` : ""}`;
      const title = r.kind === "REFUND" ? t.refundTitle(amount, person) : r.kind === "BLOCK" ? t.blockTitle(person) : t.markPaidTitle(amount, person);
      const effect = r.kind === "REFUND" ? t.refundEffect(amount, person) : r.kind === "BLOCK" ? t.blockEffect(person) : t.markPaidEffect(amount);
      const yes = r.kind === "REFUND" ? t.refundYes(amount) : r.kind === "BLOCK" ? t.blockYes(person) : t.markPaidYes(amount);
      const post = async (decision: "APPROVED" | "DECLINED") => ({
        action: "/app/today/decide",
        csrf: await memberCsrf(c.get("jwt"), m, `decide:${r.id}:${decision}`),
        fields: { request: String(r.id), decision },
      });
      return html`<article class="card attention"><h3>${title}</h3><p class="why">${why}</p>
<div class="acts">${confirmStep({ label: `${cc.approve}…`, effect, confirm: yes, post: await post("APPROVED") })}${button({ label: cc.decline, post: await post("DECLINED") })}</div></article>`;
    }),
  ).then((cards) => cards.filter(Boolean));
}

// ---------- routes (mounted at /app by src/console.ts, after its sign-in, membership and Origin checks) ----------
export const today = new Hono<{ Bindings: Env; Variables: ConsoleVars }>();

const formOf = async (c: ConsoleCtx) => (await c.req.parseBody()) as Record<string, string | undefined>;
const forbidden = (c: ConsoleCtx) => c.text("Forbidden", 403);
const tokenOk = async (c: ConsoleCtx, given: string | undefined, scope: string) => given === (await memberCsrf(c.get("jwt"), c.get("member"), scope));
// A failed write: nothing shows as done, the page says so.
async function notSaved(c: ConsoleCtx) {
  const cc = consoleCopy(c.get("member").locale);
  try {
    return await todayPage(c, { flash: cc.notSaved, status: 503 });
  } catch {
    return c.text(cc.notSaved, 503);
  }
}
const back = (c: ConsoleCtx, code: string | null, anchor = "") => c.redirect(`/app${code ? `?m=${code}` : ""}${anchor}`, 303);

today.get("/", (c) => todayPage(c));

// "How did it go?": one tap writes the outcome (with its audit row), the row then says "Saved. Undo until <time>".
today.post("/today/outcome", async (c) => {
  const m = c.get("member");
  const f = await formOf(c);
  const kind = f.kind === "intro" ? "CALL" : f.kind === "session" ? "SESSION" : null;
  const id = Number(f.id);
  const v = f.v;
  if (!kind || !Number.isInteger(id) || !isOutcomeValue(v)) return c.text("Bad request", 400);
  if (!(await tokenOk(c, f.csrf, `outcome:${f.kind}:${id}:${v}`))) return forbidden(c);
  const b = await bookingOf(c.env, kind, id);
  if (!b || !mayMark(m, b)) return refused(c);
  const t = todayCopy(m.locale);
  const now = Date.now();
  if (b.oid !== null) return todayPage(c, { flash: await alreadyMarked(c, b), status: 409 });
  if (!outcomesFor(b).includes(v)) return todayPage(c, { flash: t.changed, status: 409 });
  if (now < startMs(b)) return todayPage(c, { flash: t.notStarted, status: 409 });
  if (!outcomeOpen(b, now)) return todayPage(c, { flash: t.tooLateToMark, status: 409 });
  const target = `${kindKey(b)}:${b.id}`;
  let oid: number | null;
  try {
    oid = await recordOutcome(c.env.DB, { ...(kind === "CALL" ? { introId: id } : { sessionId: id }), slotId: b.slotId, value: v, nowMs: now }, [auditStmt(c, "APP_OUTCOME", target, v)]);
  } catch {
    return notSaved(c);
  }
  if (oid === null) return todayPage(c, { flash: await alreadyMarked(c, (await bookingOf(c.env, kind, id)) ?? b), status: 409 });
  return back(c, "saved", `#b-${target.replace(":", "-")}`);
});

// "Already marked: Not a fit, by you at 4:05 pm": the outcome, who tapped it (from the audit log) and when.
async function alreadyMarked(c: ConsoleCtx, b: Booking): Promise<string> {
  const m = c.get("member");
  const cc = consoleCopy(m.locale);
  const t = todayCopy(m.locale);
  const by = await c.env.DB.prepare(
    `SELECT a.member_id AS memberId, a.actor, mb.id AS mid, mb.display_name AS displayName, mb.role FROM audit_log a
     LEFT JOIN members mb ON mb.id = a.member_id OR (a.member_id IS NULL AND mb.email = a.actor)
     WHERE a.target = ?1 AND a.action IN ('APP_OUTCOME','AMMA_OUTCOME') ORDER BY a.id DESC LIMIT 1`,
  ).bind(`${kindKey(b)}:${b.id}`).first<{ memberId: number | null; actor: string; mid: number | null; displayName: string | null; role: Member["role"] | null }>();
  const name = !by ? t.someone : by.mid === m.id ? cc.byYou : by.displayName || (by.role ? roleName(by.role, m.locale) : t.someone);
  return cc.alreadyMarked(outWord(b.value ?? "", t), name, b.tappedAt ? clock(b.tappedAt, m.locale) : "");
}

today.post("/today/undo", async (c) => {
  const m = c.get("member");
  const f = await formOf(c);
  const oid = Number(f.outcome);
  if (!Number.isInteger(oid)) return c.text("Bad request", 400);
  if (!(await tokenOk(c, f.csrf, `undo:${oid}`))) return forbidden(c);
  const o = await c.env.DB.prepare("SELECT intro_id AS introId, session_id AS sessionId, value FROM outcomes WHERE id = ?1").bind(oid).first<{ introId: number | null; sessionId: number | null; value: string }>();
  const cc = consoleCopy(m.locale);
  // An undone (deleted) outcome and one too old to undo get the same answer.
  if (!o) return todayPage(c, { flash: cc.tooLateToUndo, status: 409 });
  const b = o.introId !== null ? await bookingOf(c.env, "CALL", o.introId) : await bookingOf(c.env, "SESSION", o.sessionId!);
  if (!b || !mayMark(m, b)) return refused(c);
  const target = o.introId !== null ? `intro:${o.introId}` : `session:${o.sessionId}`;
  let ok: boolean;
  try {
    ok = await undoOutcome(c.env.DB, oid, Date.now(), [auditStmt(c, "APP_UNDO", target, o.value)]);
  } catch {
    return notSaved(c);
  }
  if (!ok) return todayPage(c, { flash: cc.tooLateToUndo, status: 409 });
  return back(c, "undone", `#b-${target.replace(":", "-")}`);
});

// Hand back to the bot: the chat leaves the team's queue (its "talk to a person" item is resolved). A safety item stays open.
today.post("/today/handback", async (c) => {
  const m = c.get("member");
  const f = await formOf(c);
  const conv = Number(f.conv);
  if (!Number.isInteger(conv)) return c.text("Bad request", 400);
  if (!(await tokenOk(c, f.csrf, `handback:${conv}`))) return forbidden(c);
  if (can(m, "reply_chat") !== "yes" || m.role === "PRACTITIONER") return refused(c); // ticket 109: her chats have no Hand back
  let res: D1Result[];
  try {
    res = await c.env.DB.batch([
      c.env.DB.prepare("UPDATE conversations SET mode = 'BOT', human_since = NULL WHERE id = ?1 AND mode = 'HUMAN'").bind(conv),
      auditStmt(c, "APP_HAND_BACK", `conv:${conv}`, "HUMAN -> BOT"),
      c.env.DB.prepare("UPDATE attention SET resolved_at = ?2 WHERE kind = 'HUMAN_REQUEST' AND target = ?1 AND resolved_at IS NULL AND (SELECT mode FROM conversations WHERE id = ?3) = 'BOT'").bind(`conv:${conv}`, iso(Date.now()), conv),
    ]);
  } catch {
    return notSaved(c);
  }
  return back(c, res[0].meta.changes ? "handback" : "gone");
});

// Approve or decline an "ask owner" request: src/requests.ts runs the existing refund or block code and audits it.
today.post("/today/decide", async (c) => {
  const m = c.get("member");
  const f = await formOf(c);
  const id = Number(f.request);
  const decision = f.decision === "APPROVED" || f.decision === "DECLINED" ? f.decision : null;
  if (!Number.isInteger(id) || !decision) return c.text("Bad request", 400);
  if (!(await tokenOk(c, f.csrf, `decide:${id}:${decision}`))) return forbidden(c);
  const r = await requestById(c.env, id, m.workspaceId);
  if (r && can(m, REQUEST_ACTION[r.kind]) !== "yes") return refused(c);
  if (!r) return back(c, "gone");
  let result: Decided;
  try {
    result = await decideRequest(c.env, razorpay(c.env), m, id, decision);
  } catch {
    return notSaved(c);
  }
  const t = todayCopy(m.locale);
  if (result === "NOT_ALLOWED") return refused(c);
  if (result === "FAILED") return notSaved(c);
  if (result === "ALREADY") return todayPage(c, { flash: t.flashAlready, status: 409 });
  const approved = decision === "APPROVED";
  const code = { DONE: !approved ? "declined" : r.kind === "MARK_PAID" ? "recorded" : "approved", NOTHING: approved ? "nothing" : "declined", LATE: "late", GONE: "gone" }[result];
  return back(c, code);
});
