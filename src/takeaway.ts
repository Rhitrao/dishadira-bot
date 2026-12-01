// Ticket 78 (CONTRACT v46): after a Karmic Clarity Call (with KARMIC_FRONT_DOOR "true").
//  1. The takeaway: once the practitioner has marked the ₹99 call done (it took place: "Session" or "Not right fit", applied), the owner or
//     the call's practitioner fills a small form on the call's card (Today and the person page): the pattern in one line, one small step for
//     this week, and a suggested next step (none, the ₹799 session, or a service the bot can book). "Send takeaway" sends her one WhatsApp
//     message "From your call with Shantha Rao" with the two lines and the suggestion (name, length, price; [Book this] [Not now]), and asks
//     whether she'd like a check-in in 3 days ([Yes, check in on me] [No thanks]; WhatsApp allows 3 reply buttons, so with a suggestion the
//     question is a second message). Inside the 24-hour window as normal messages; outside it the drafted `call_takeaway` template once
//     config says Meta approved it; otherwise nothing is sent: the card says so, shows the text, and the team gets a TAKEAWAY_UNSENT item
//     (Send again works once she writes). The lines are kept like the team's notes: shown to the owner and the call's practitioner only, not
//     wiped with the chat text, deleted by People → Remove their data, never in the export, the AI, emails, the digest or logs (the chat
//     history keeps only a label). Audited TAKEAWAY_SENT / TAKEAWAY_UNSENT with ids only.
//  2. The day-3 check-in, only if she tapped "Yes, check in on me": 3 days later, inside the working hours (config.hours, India time, not on
//     a day off), "How has the small step been?" [It helped] [Not yet] [Talk to Shantha]: inside the window as a normal message, else the
//     drafted `gentle_checkin` template once approved, else skipped silently. Once per call. STOP stops it (and it stays stopped).
//  3. "It helped": a thank-you (with the Google review link when config has one and the call ended in "Session"), then one optional
//     message she can forward to a friend, with a wa.me link that fills in "Book a call · friend". "Not yet": a kind line and a Book button.
//     "Talk to Shantha": the Karmic Clarity Call or the ₹799 session.
// Nothing pushy: no countdowns or deadlines, every message optional, one each.
import { Hono } from "hono";
import { html, raw } from "hono/html";
import { memberCsrf, type Member } from "./auth";
import { bookingChoice } from "./booking";
import { prices } from "./business";
import { isOffered, offeredServices, serviceOf, SESSION_KEY } from "./catalogue";
import { config } from "./config";
import type { ConsoleCtx, ConsoleVars } from "./console"; // types only: console.ts mounts this router
import { consoleLang } from "./console-copy";
import { langOf, rupees, type Lang } from "./copy";
import type { Env } from "./env";
import { followUpsOn } from "./followup";
import { frontDoorOn } from "./frontdoor";
import { maySeeNotes } from "./notes";
import { offerChoice } from "./offer";
import { packChoice } from "./packages";
import { raiseAttention, sendMessage, templateVariant, type Out } from "./send";
import { formatIstLang, iso, isHoliday, istDay } from "./slots";
import { dayName, statusChip } from "./ui";

const T = config.takeaway;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const TAKEAWAY_UNSENT = "TAKEAWAY_UNSENT"; // the attention kind: target intro:<id>
const DONE = ["CALLED_SESSION", "CALLED_NOT_FIT"]; // a call that took place (as src/offer.ts hadCompletedCall)

// ---------- the customer's words (Hindi to be read by a native speaker) ----------
const intro = () => rupees(prices().intro);
const CLARITY = { en: "Karmic Clarity Call", hi: "कार्मिक क्लैरिटी कॉल" };
export const TAKEAWAY_COPY = {
  en: {
    head: "From your call with Shantha Rao",
    pattern: (x: string) => `The pattern: ${x}`,
    step: (x: string) => `One small step for this week: ${x}`,
    suggest: (name: string, minutes: number, price: string) => `Suggested next step: ${name} (${minutes} min, ${price}), a voice call by phone.`,
    noSuggest: "There is nothing more to book for now.", // the template's third line only
    btnBookThis: "Book this",
    btnNotNow: "Not now",
    checkinAsk: "Would you like a short check-in from us in 3 days? It's up to you, and you can write STOP at any time.",
    btnYes: "Yes, check in on me",
    btnNo: "No thanks",
    notNow: "No problem. It's here whenever you'd like it.",
    checkinYes: (day: string) => `Thank you. We'll check in on ${day}. If you change your mind, just write STOP.`,
    checkinNo: "Of course. Take good care.",
    checkin: "Hello from Disha Dira. How has the small step been since your call with Shantha Rao? You can write STOP at any time.",
    btnHelped: "It helped",
    btnNotYet: "Not yet",
    btnTalk: "Talk to Shantha",
    helped: (review: string) => `Thank you for telling us. We're glad it helped.${review ? `\n\nIf you'd like, you can share a short Google review: ${review}` : ""}`,
    notYet: "That's alright. Small steps can take time, and there's no rush. If you'd like some help with it, you can book a time with Shantha Rao.",
    btnBook: "Book",
    talk: "Of course. You can book a time with Shantha Rao here: she calls you by phone (audio only).",
    btnCall: (p: string) => `Book ${p} call`,
    btnSession: (p: string) => `Book ${p} session`,
    forward: (link: string) =>
      `If a friend could use this, forward this message.\n\nDisha Dira · Karmic Coaching with Shantha Rao. The ${CLARITY.en} is ${intro()} for 15 minutes, a voice call by phone. To book, open: ${link}`,
    record: "[The takeaway from the call: on the person page]",
  },
  hi: {
    head: "शांता राव जी के साथ आपकी कॉल से",
    pattern: (x: string) => `पैटर्न: ${x}`,
    step: (x: string) => `इस हफ़्ते का एक छोटा कदम: ${x}`,
    suggest: (name: string, minutes: number, price: string) => `अगला सुझाया गया कदम: ${name} (${minutes} मिनट, ${price}), फ़ोन पर वॉइस कॉल।`,
    noSuggest: "अभी और कुछ बुक करने की ज़रूरत नहीं है।",
    btnBookThis: "यह बुक करें",
    btnNotNow: "अभी नहीं",
    checkinAsk: "क्या आप चाहेंगे कि हम 3 दिन बाद एक छोटा-सा हालचाल पूछें? यह आपकी मर्ज़ी है, और आप कभी भी STOP लिख सकते हैं।",
    btnYes: "हाँ, हालचाल पूछें",
    btnNo: "नहीं, धन्यवाद",
    notNow: "कोई बात नहीं। जब चाहें, यह यहीं है।",
    checkinYes: (day: string) => `धन्यवाद। हम ${day} को हालचाल पूछेंगे। अगर मन बदल जाए, तो बस STOP लिख दें।`,
    checkinNo: "ज़रूर। अपना ध्यान रखें।",
    checkin: "दिशा दिरा की ओर से नमस्ते। शांता राव जी के साथ कॉल के बाद से वह छोटा कदम कैसा रहा? आप कभी भी STOP लिख सकते हैं।",
    btnHelped: "मदद मिली",
    btnNotYet: "अभी नहीं",
    btnTalk: "शांता जी से बात",
    helped: (review: string) => `बताने के लिए धन्यवाद। हमें खुशी है कि मदद मिली।${review ? `\n\nअगर आप चाहें, तो Google पर एक छोटा-सा रिव्यू लिख सकते हैं: ${review}` : ""}`,
    notYet: "कोई बात नहीं। छोटे कदमों में समय लगता है, कोई जल्दी नहीं है। अगर आप इसमें मदद चाहें, तो शांता राव जी के साथ समय बुक कर सकते हैं।",
    btnBook: "बुक करें",
    talk: "ज़रूर। आप यहाँ शांता राव जी के साथ समय बुक कर सकते हैं: वे आपको फ़ोन पर कॉल करती हैं (सिर्फ़ आवाज़)।",
    btnCall: (p: string) => `${p} कॉल बुक करें`,
    btnSession: (p: string) => `${p} सेशन बुक करें`,
    forward: (link: string) =>
      `अगर आपकी किसी सहेली या दोस्त के काम आ सके, तो यह मैसेज उन्हें फ़ॉरवर्ड करें।\n\nदिशा दिरा · शांता राव जी के साथ कार्मिक कोचिंग। ${CLARITY.hi} ${intro()} में 15 मिनट की होती है, फ़ोन पर वॉइस कॉल। बुक करने के लिए खोलें: ${link}`,
    record: "[कॉल का सार: व्यक्ति के पेज पर]",
  },
};
type CustomerCopy = (typeof TAKEAWAY_COPY)["en"];
const words = (locale: string | null | undefined): CustomerCopy => TAKEAWAY_COPY[langOf(locale)];

// The link a friend opens: WhatsApp to the business number, with "Book a call · friend" filled in (ticket 77 reads it).
export const friendLink = () => `https://wa.me/${config.businessNumber.replace(/\D/g, "")}?text=${encodeURIComponent(T.friendText)}`;

// ---------- the row ----------
export type Takeaway = {
  id: number; introId: number; conv: number; pattern: string; step: string; suggest: string; suggestPaise: number | null; suggestMinutes: number | null;
  state: "UNSENT" | "SENT" | "FAILED"; sentAt: string | null; createdAt: string; checkin: string | null; checkinAt: string | null;
  checkinState: string | null; reply: string | null;
};
const ROW = `SELECT id, intro_id AS introId, conversation_id AS conv, pattern, step, suggest, suggest_paise AS suggestPaise, suggest_minutes AS suggestMinutes,
  state, sent_at AS sentAt, created_at AS createdAt, checkin, checkin_at AS checkinAt, checkin_state AS checkinState, reply FROM takeaways`;
export const takeawayOf = (db: Env["DB"], introId: number) => db.prepare(`${ROW} WHERE intro_id = ?1`).bind(introId).first<Takeaway>();
const takeawayById = (db: Env["DB"], id: number) => db.prepare(`${ROW} WHERE id = ?1`).bind(id).first<Takeaway>();

// What may be suggested: the ₹799 session, or a service the bot can book now (so [Book this] can start it).
type Suggestion = { key: string; name: (lang: Lang) => string; minutes: number; paise: number; choice: string };
export function suggestions(env: Env): Suggestion[] {
  const single = serviceOf(SESSION_KEY);
  const list: Suggestion[] = [
    { key: SESSION_KEY, name: (l) => (l === "hi" ? "एक सेशन" : "Single session"), minutes: single?.minutes ?? config.slots.sessionMinutes, paise: prices().single, choice: "pk_single" },
  ];
  for (const s of offeredServices(env)) list.push({ key: s.key, name: (l) => (l === "hi" ? s.nameHi : s.nameEn), minutes: s.minutes, paise: s.pricePaise, choice: `cat_${s.key}` });
  return list;
}
const suggestionOf = (env: Env, key: string) => suggestions(env).find((p) => p.key === key) ?? null;
const suggestName = (key: string, lang: Lang) => (key === SESSION_KEY ? (lang === "hi" ? "एक सेशन" : "Single session") : (lang === "hi" ? serviceOf(key)?.nameHi : serviceOf(key)?.nameEn) ?? key);

// The text she gets (and the team sees when it could not go).
export function takeawayText(t: Pick<Takeaway, "pattern" | "step" | "suggest" | "suggestPaise" | "suggestMinutes">, locale: string | null | undefined): string {
  const w = words(locale);
  const lines = [w.head, "", w.pattern(t.pattern), w.step(t.step)];
  if (t.suggest !== "NONE") lines.push("", w.suggest(suggestName(t.suggest, langOf(locale)), t.suggestMinutes ?? 0, rupees(t.suggestPaise ?? 0)));
  return lines.join("\n");
}

const inWindow = (lastUserAt: string | null, nowMs: number) => !!lastUserAt && nowMs - Date.parse(lastUserAt) < config.windowHours * HOUR;
// A line for a template variable: Meta refuses new lines and long runs of spaces in one.
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

// ---------- sending it ----------
export type SendOutcome = "SENT" | "UNSENT" | "FAILED";
export async function sendTakeaway(env: Env, t: Takeaway, nowMs = Date.now()): Promise<SendOutcome> {
  const conv = await env.DB.prepare("SELECT locale, last_user_at AS lastUserAt FROM conversations WHERE id = ?1").bind(t.conv).first<{ locale: string; lastUserAt: string | null }>();
  if (!conv) return "FAILED";
  const w = words(conv.locale);
  const lang = langOf(conv.locale);
  const record = { record: w.record };
  const checkButtons = [{ id: `ta_yes_${t.id}`, title: w.btnYes }, { id: `ta_no_${t.id}`, title: w.btnNo }];
  let res: string;
  if (inWindow(conv.lastUserAt, nowMs)) {
    const text = takeawayText(t, conv.locale);
    if (t.suggest === "NONE") {
      res = await sendMessage(env, t.conv, { type: "buttons", body: `${text}\n\n${w.checkinAsk}`, buttons: checkButtons }, `ta:${t.id}:a`, record);
    } else {
      res = await sendMessage(env, t.conv, { type: "buttons", body: text, buttons: [{ id: `ta_book_${t.id}`, title: w.btnBookThis }, { id: `ta_not_${t.id}`, title: w.btnNotNow }] }, `ta:${t.id}:a`, record);
      if (res === "SENT" || res === "UNKNOWN") await sendMessage(env, t.conv, { type: "buttons", body: w.checkinAsk, buttons: checkButtons }, `ta:${t.id}:b`);
    }
  } else {
    const tpl: Extract<Out, { type: "template" }> = { type: "template", name: "call_takeaway", params: [], payloads: [`ta_book_${t.id}`, `ta_not_${t.id}`, `ta_yes_${t.id}`, `ta_no_${t.id}`] };
    if (!templateVariant(tpl, conv.locale).approved) return "UNSENT";
    const third = (l: Lang) => (t.suggest === "NONE" ? TAKEAWAY_COPY[l].noSuggest : TAKEAWAY_COPY[l].suggest(suggestName(t.suggest, l), t.suggestMinutes ?? 0, rupees(t.suggestPaise ?? 0)));
    tpl.params = [oneLine(t.pattern), oneLine(t.step), third("en")];
    tpl.paramsHi = [oneLine(t.pattern), oneLine(t.step), third(lang === "hi" ? "hi" : "en")];
    res = await sendMessage(env, t.conv, tpl, `ta:${t.id}:tpl`, record);
  }
  return res === "SENT" || res === "UNKNOWN" ? "SENT" : res === "FAILED" ? "FAILED" : "UNSENT";
}

// ---------- the console: the call's card ----------
const CONSOLE = {
  en: {
    title: "Takeaway for her",
    open: "Send takeaway",
    pattern: "The pattern, in one line",
    step: "One small step for this week",
    suggest: "Suggested next step",
    none: "None",
    send: "Send takeaway",
    help: (n: number) => `Up to ${n} characters each. She gets these words on WhatsApp, with the suggestion's price and a Book button.`,
    sent: (when: string) => `Takeaway sent ${when}`,
    unsent:
      "Not sent: WhatsApp's 24-hour window is closed and the call_takeaway template isn't approved yet. This is the text; it can be sent when she next writes.",
    sendAgain: "Send now",
    failed: "Not delivered. Try again.",
    checkinYes: (day: string) => `She asked for a check-in (${day}).`,
    checkinNo: "She said no to a check-in.",
    checkinStopped: "She wrote STOP: no check-in.",
    checkinSent: "Check-in sent.",
    checkinSkipped: "Check-in not sent (window closed, template not approved).",
    reply: { HELPED: "She said: It helped.", NOT_YET: "She said: Not yet.", TALK: "She asked to talk to Shantha Rao." } as Record<string, string>,
    flash: { sent: "Takeaway sent.", unsent: "Saved, not sent: the WhatsApp window is closed.", empty: "Write both lines first.", long: "A line is too long.", done: "A takeaway was already sent for this call." } as Record<string, string>,
  },
  hi: {
    title: "उनके लिए कॉल का सार",
    open: "सार भेजें",
    pattern: "पैटर्न, एक लाइन में",
    step: "इस हफ़्ते का एक छोटा कदम",
    suggest: "अगला सुझाया गया कदम",
    none: "कुछ नहीं",
    send: "सार भेजें",
    help: (n: number) => `हर लाइन ${n} अक्षरों तक। उन्हें ये शब्द WhatsApp पर मिलेंगे, सुझाव की कीमत और बुक बटन के साथ।`,
    sent: (when: string) => `सार भेजा गया: ${when}`,
    unsent: "नहीं भेजा गया: WhatsApp की 24 घंटे की विंडो बंद है और call_takeaway टेम्पलेट अभी मंज़ूर नहीं है। टेक्स्ट यह है; उनका अगला मैसेज आने पर भेजा जा सकता है।",
    sendAgain: "अभी भेजें",
    failed: "नहीं पहुँचा। फिर से कोशिश करें।",
    checkinYes: (day: string) => `उन्होंने हालचाल पूछने को कहा है (${day})।`,
    checkinNo: "उन्होंने हालचाल के लिए मना किया।",
    checkinStopped: "उन्होंने STOP लिखा: हालचाल नहीं।",
    checkinSent: "हालचाल भेजा गया।",
    checkinSkipped: "हालचाल नहीं भेजा गया (विंडो बंद, टेम्पलेट मंज़ूर नहीं)।",
    reply: { HELPED: "उन्होंने कहा: मदद मिली।", NOT_YET: "उन्होंने कहा: अभी नहीं।", TALK: "वे शांता राव जी से बात करना चाहती हैं।" } as Record<string, string>,
    flash: { sent: "सार भेज दिया गया।", unsent: "सेव हुआ, भेजा नहीं गया: WhatsApp विंडो बंद है।", empty: "पहले दोनों लाइनें लिखें।", long: "एक लाइन बहुत लंबी है।", done: "इस कॉल का सार पहले ही भेजा जा चुका है।" } as Record<string, string>,
  },
};
export const TAKEAWAY_CONSOLE = CONSOLE;

export const TAKEAWAY_CSS = raw(`<style>.tkw{border-top:1px solid var(--line);margin:10px 0 0;padding-top:8px}.tkw h4{font-size:var(--fs-3);font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--bronze);margin:0 0 6px}
[lang=hi] .tkw h4{letter-spacing:0}.tkw .txt{white-space:pre-line;overflow-wrap:anywhere;margin:6px 0;padding:10px 12px;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-sm)}
.tkw label{display:block;font-weight:500;margin:10px 0 6px}.tkw input[type=text],.tkw select{display:block;width:100%;min-height:var(--ctl);font:inherit;font-size:var(--fs-in);color:var(--ink);background:var(--surface);border:1px solid var(--muted);border-radius:var(--r-sm);padding:6px 12px}
.tkw .help{color:var(--muted);font-size:var(--fs-3);margin:6px 0 0}.tkw .acts{margin-top:10px}.tkw p{margin:4px 0}
details.tkx>summary{list-style:none;cursor:pointer}details.tkx>summary::-webkit-details-marker{display:none}</style>`);

type CallRef = { introId: number; convId: number; practitionerId: number | null; state: string; startUtc: string };
const mayWrite = (m: Member, b: CallRef) => maySeeNotes(m, b.practitionerId); // the owner and the call's practitioner, never staff
const callDone = (b: CallRef) => DONE.includes(b.state);

// The box under a call that took place: the form, or what was sent and what she answered. "" for everyone else.
export async function takeawayBox(c: ConsoleCtx, b: CallRef, back: string): Promise<unknown> {
  const m = c.get("member");
  if (!frontDoorOn(c.env) || !callDone(b) || !mayWrite(m, b)) return "";
  const lang = consoleLang(m.locale);
  const k = CONSOLE[lang];
  const t = await takeawayOf(c.env.DB, b.introId).catch(() => null);
  const code = c.req.query("tk");
  const flash = code && c.req.query("tki") === String(b.introId) && k.flash[code] ? html`<p class="nflash" role="status">${k.flash[code]}</p>` : "";
  const hidden = async (scope: string) => html`<input type="hidden" name="csrf" value="${await memberCsrf(c.get("jwt"), m, scope)}"><input type="hidden" name="back" value="${back}">`;
  if (t) {
    const conv = await c.env.DB.prepare("SELECT locale FROM conversations WHERE id = ?1").bind(t.conv).first<{ locale: string }>();
    const lines: unknown[] = [];
    if (t.state === "SENT") lines.push(html`<p class="muted">${k.sent(`${dayName(t.sentAt ?? t.createdAt, m.locale)}`)}</p>`);
    else lines.push(html`<p>${statusChip(t.state === "FAILED" ? k.failed : k.unsent, "attention")}</p>`);
    lines.push(html`<p class="txt">${takeawayText(t, conv?.locale)}</p>`);
    if (t.checkin === "YES") lines.push(html`<p class="muted">${t.checkinState === "SENT" || t.checkinState === "UNKNOWN" ? k.checkinSent : t.checkinState === "SKIPPED" ? k.checkinSkipped : k.checkinYes(dayName(iso(Date.parse(t.checkinAt!) + T.checkinDays * DAY), m.locale))}</p>`);
    if (t.checkin === "NO") lines.push(html`<p class="muted">${k.checkinNo}</p>`);
    if (t.checkin === "STOPPED") lines.push(html`<p class="muted">${k.checkinStopped}</p>`);
    if (t.reply) lines.push(html`<p class="muted">${k.reply[t.reply]}</p>`);
    if (t.state !== "SENT") lines.push(html`<form method="post" action="/app/takeaway/${b.introId}/again" class="acts">${await hidden(`takeaway-again:${b.introId}`)}<button class="btn primary" type="submit">${k.sendAgain}</button></form>`);
    return html`${TAKEAWAY_CSS}<div class="tkw" id="takeaway-${b.introId}"><h4>${k.title}</h4>${flash}${lines}</div>`;
  }
  if (Date.now() > Date.parse(b.startUtc) + T.sendDays * DAY) return "";
  const opts = suggestions(c.env).map((p) => html`<option value="${p.key}">${p.name(lang)} · ${p.minutes} ${lang === "hi" ? "मिनट" : "min"} · ${rupees(p.paise)}</option>`);
  const id = `tk-${b.introId}`;
  return html`${TAKEAWAY_CSS}<div class="tkw" id="takeaway-${b.introId}">${flash}<details class="tkx"${flash ? raw(" open") : ""}><summary class="btn secondary">${k.open}</summary>
<form method="post" action="/app/takeaway/${b.introId}">${await hidden(`takeaway:${b.introId}`)}
<label for="${id}-p">${k.pattern}</label><input type="text" id="${id}-p" name="pattern" maxlength="${T.lineMaxChars}" required autocomplete="off">
<label for="${id}-s">${k.step}</label><input type="text" id="${id}-s" name="step" maxlength="${T.lineMaxChars}" required autocomplete="off">
<label for="${id}-n">${k.suggest}</label><select id="${id}-n" name="suggest"><option value="NONE">${k.none}</option>${opts}</select>
<p class="help">${k.help(T.lineMaxChars)}</p><div class="acts"><button class="btn primary" type="submit">${k.send}</button></div></form></details></div>`;
}

// The person page: the box for their latest call that took place (with this practitioner, for a practitioner).
export async function takeawayCard(c: ConsoleCtx, convId: number): Promise<unknown> {
  const m = c.get("member");
  if (!frontDoorOn(c.env)) return "";
  const call = await c.env.DB.prepare(
    `SELECT i.id AS introId, i.conversation_id AS convId, i.practitioner_id AS practitionerId, i.state, s.start_utc AS startUtc FROM intros i JOIN slots s ON s.id = i.slot_id
     WHERE i.conversation_id = ?1 AND i.state IN ('CALLED_SESSION', 'CALLED_NOT_FIT') AND (?2 < 0 OR i.practitioner_id = ?2) ORDER BY s.start_utc DESC LIMIT 1`,
  ).bind(convId, m.role === "PRACTITIONER" ? m.id : -1).first<CallRef>();
  if (!call) return "";
  const box = await takeawayBox(c, call, `/app/people/${convId}#takeaway-${call.introId}`);
  return box ? html`<div class="card">${box}</div>` : "";
}

// ---------- the console: the POSTs ----------
export const takeawayApp = new Hono<{ Bindings: Env; Variables: ConsoleVars }>();
type Form = Record<string, string | undefined>;
const cleanLine = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
function backWith(raw: string | undefined, introId: number, code: string): string {
  const path = /^\/app(?:[/?#]|$)/.test(raw ?? "") && !(raw ?? "").startsWith("//") && !(raw ?? "").includes("\\") ? raw! : "/app";
  const [p, hash] = path.split("#");
  const u = new URL(p, "https://console.invalid");
  u.searchParams.set("tk", code);
  u.searchParams.set("tki", String(introId));
  return `${u.pathname}${u.search}#${hash ?? `takeaway-${introId}`}`;
}
async function callFor(c: ConsoleCtx, introId: number): Promise<CallRef | null> {
  if (!Number.isInteger(introId) || introId <= 0) return null;
  const b = await c.env.DB.prepare(
    "SELECT i.id AS introId, i.conversation_id AS convId, i.practitioner_id AS practitionerId, i.state, s.start_utc AS startUtc FROM intros i JOIN slots s ON s.id = i.slot_id WHERE i.id = ?1",
  ).bind(introId).first<CallRef>();
  return b && frontDoorOn(c.env) && callDone(b) && mayWrite(c.get("member"), b) ? b : null;
}
const audit = (c: ConsoleCtx, action: string, introId: number, detail: string) =>
  c.env.DB.prepare("INSERT INTO audit_log (actor, action, target, detail, workspace_id, member_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
    .bind(c.get("email"), action, `intro:${introId}`, detail, c.get("member").workspaceId, c.get("member").id)
    .run();

// Sends a saved takeaway and records how it went: SENT (audited, its item closed), or UNSENT (an item for the team), or FAILED.
async function deliverAndRecord(c: ConsoleCtx, t: Takeaway): Promise<SendOutcome> {
  const now = Date.now();
  const out = await sendTakeaway(c.env, t, now);
  const db = c.env.DB;
  await db.prepare("UPDATE takeaways SET state = ?2, sent_at = CASE WHEN ?2 = 'SENT' THEN ?3 ELSE sent_at END WHERE id = ?1").bind(t.id, out, iso(now)).run();
  if (out === "SENT") {
    await db.prepare("UPDATE attention SET resolved_at = ?2 WHERE kind = ?3 AND target = ?1 AND resolved_at IS NULL").bind(`intro:${t.introId}`, iso(now), TAKEAWAY_UNSENT).run();
    await audit(c, "TAKEAWAY_SENT", t.introId, `takeaway ${t.id}, suggest ${t.suggest}`);
  } else {
    if (out === "UNSENT") await raiseAttention(db, TAKEAWAY_UNSENT, `intro:${t.introId}`);
    await audit(c, "TAKEAWAY_UNSENT", t.introId, `takeaway ${t.id}, ${out.toLowerCase()}`);
  }
  return out;
}

takeawayApp.post("/:intro{[0-9]+}", async (c) => {
  const introId = Number(c.req.param("intro"));
  const b = await callFor(c, introId);
  if (!b) return c.text("Forbidden", 403);
  const f = (await c.req.parseBody()) as Form;
  if (f.csrf !== (await memberCsrf(c.get("jwt"), c.get("member"), `takeaway:${introId}`))) return c.text("Forbidden", 403);
  const pattern = cleanLine(f.pattern);
  const step = cleanLine(f.step);
  if (!pattern || !step) return c.redirect(backWith(f.back, introId, "empty"), 303);
  if (pattern.length > T.lineMaxChars || step.length > T.lineMaxChars) return c.redirect(backWith(f.back, introId, "long"), 303);
  const key = f.suggest ?? "NONE";
  const pick = key === "NONE" ? null : suggestionOf(c.env, key);
  if (key !== "NONE" && !pick) return c.text("Bad request", 400);
  if (Date.now() > Date.parse(b.startUtc) + T.sendDays * DAY) return c.text("Bad request", 400);
  const ins = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO takeaways (intro_id, conversation_id, pattern, step, suggest, suggest_paise, suggest_minutes, state, author_id, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'UNSENT', ?8, ?9)`,
  ).bind(introId, b.convId, pattern, step, key, pick?.paise ?? null, pick?.minutes ?? null, c.get("member").id, iso(Date.now())).run();
  if (!ins.meta.changes) return c.redirect(backWith(f.back, introId, "done"), 303); // a second tap or another tab: one takeaway per call
  const t = (await takeawayOf(c.env.DB, introId))!;
  const out = await deliverAndRecord(c, t);
  return c.redirect(backWith(f.back, introId, out === "SENT" ? "sent" : "unsent"), 303);
});

// Send a saved takeaway again (its window was closed, or it failed): the same words, once it can go.
takeawayApp.post("/:intro{[0-9]+}/again", async (c) => {
  const introId = Number(c.req.param("intro"));
  const b = await callFor(c, introId);
  if (!b) return c.text("Forbidden", 403);
  const f = (await c.req.parseBody()) as Form;
  if (f.csrf !== (await memberCsrf(c.get("jwt"), c.get("member"), `takeaway-again:${introId}`))) return c.text("Forbidden", 403);
  const t = await takeawayOf(c.env.DB, introId);
  if (!t) return c.text("Bad request", 400);
  if (t.state === "SENT") return c.redirect(backWith(f.back, introId, "done"), 303);
  const out = await deliverAndRecord(c, t);
  return c.redirect(backWith(f.back, introId, out === "SENT" ? "sent" : "unsent"), 303);
});

// ---------- the bot: her taps ----------
const TAP = /^ta_(book|not|yes|no|ok|ny|talk)_(\d+)$/;
export const isTakeawayChoice = (v: string | null | undefined) => TAP.test(v ?? "");

// Handles ta_<what>_<takeaway id> (a button, or a template's Quick reply payload). false for any other choice.
export async function takeawayChoice(env: Env, choice: string | null, convId: number, msgId: string): Promise<boolean> {
  const tap = TAP.exec(choice ?? "");
  if (!tap) return false;
  const db = env.DB;
  const t = await takeawayById(db, Number(tap[2]));
  if (!t || t.conv !== convId) return true; // someone else's button: nothing
  const conv = await db.prepare("SELECT locale FROM conversations WHERE id = ?1").bind(convId).first<{ locale: string }>();
  const w = words(conv?.locale);
  const now = iso(Date.now());
  const send = (out: Out, step: string) => sendMessage(env, convId, out, `${msgId}:${step}`);
  const what = tap[1];
  if (what === "book") {
    // The suggested booking, by the bot's own steps (age, day, time, hold, pay); with no suggestion (or one no longer offered), Book.
    const pick = t.suggest === "NONE" ? null : suggestionOf(env, t.suggest);
    if (pick?.choice === "pk_single") return packChoice(env, "pk_single", convId, msgId);
    if (pick && isOffered(env, serviceOf(t.suggest))) return offerChoice(env, pick.choice, convId, msgId);
    return bookingChoice(env, "menu_book", convId, msgId);
  }
  if (what === "not") {
    await send({ type: "text", text: w.notNow }, "ta-not");
    return true;
  }
  if (what === "yes" || what === "no") {
    const claim = await db.prepare("UPDATE takeaways SET checkin = ?2, checkin_at = ?3 WHERE id = ?1 AND checkin IS NULL").bind(t.id, what === "yes" ? "YES" : "NO", now).run();
    if (!claim.meta.changes) return true; // answered before (or STOP): nothing more
    const due = formatIstLang(iso(Date.now() + T.checkinDays * DAY), langOf(conv?.locale)).day;
    await send({ type: "text", text: what === "yes" ? w.checkinYes(due) : w.checkinNo }, "ta-checkin");
    return true;
  }
  // The check-in's three answers: the first one counts.
  const reply = what === "ok" ? "HELPED" : what === "ny" ? "NOT_YET" : "TALK";
  const claim = await db.prepare("UPDATE takeaways SET reply = ?2, reply_at = ?3 WHERE id = ?1 AND reply IS NULL AND checkin_state IN ('SENT', 'UNKNOWN')").bind(t.id, reply, now).run();
  if (!claim.meta.changes) return true;
  if (reply === "HELPED") {
    const called = await db.prepare("SELECT state FROM intros WHERE id = ?1").bind(t.introId).first<{ state: string }>();
    const review = called?.state === "CALLED_SESSION" ? config.afterCall.googleReviewUrl : ""; // never after "Not right fit"
    await send({ type: "text", text: w.helped(review) }, "ta-helped");
    // Forward to a friend: one optional message, once per call.
    const fwd = await db.prepare("UPDATE takeaways SET forward_at = ?2 WHERE id = ?1 AND forward_at IS NULL").bind(t.id, now).run();
    if (fwd.meta.changes) await sendMessage(env, convId, { type: "text", text: w.forward(friendLink()) }, `ta:${t.id}:fwd`);
    return true;
  }
  if (reply === "NOT_YET") {
    await send({ type: "buttons", body: w.notYet, buttons: [{ id: t.suggest === "NONE" ? "menu_book" : `ta_book_${t.id}`, title: w.btnBook }] }, "ta-notyet");
    return true;
  }
  const p = prices();
  await send({ type: "buttons", body: w.talk, buttons: [{ id: "book_call", title: w.btnCall(rupees(p.intro)) }, { id: "pk_single", title: w.btnSession(rupees(p.single)) }] }, "ta-talk");
  return true;
}

// STOP: no check-in, now or later (an opt-out ends with her next message; this does not).
export const stopCheckins = (db: Env["DB"], convId: number) =>
  db.prepare("UPDATE takeaways SET checkin = 'STOPPED' WHERE conversation_id = ?1 AND (checkin IS NULL OR (checkin = 'YES' AND checkin_state IS NULL))").bind(convId).run();

// ---------- the day-3 check-in (the 2-minute cron) ----------
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
// The practice's working hours, India time: Monday to Saturday, config.hours, and not a day off.
export async function inWorkingHours(db: Env["DB"], nowMs: number): Promise<boolean> {
  const d = new Date(nowMs + 330 * 60_000);
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (!(config.hours.days as readonly number[]).includes(d.getUTCDay()) || min < minutesOf(config.hours.start) || min >= minutesOf(config.hours.end)) return false;
  return !(await isHoliday(db, istDay(nowMs)));
}

export async function takeawayCheckins(env: Env, nowMs = Date.now()): Promise<number> {
  const db = env.DB;
  // Too late to be a "3 days later" check-in: dropped, nothing sent.
  await db.prepare("UPDATE takeaways SET checkin_state = 'SKIPPED' WHERE checkin = 'YES' AND checkin_state IS NULL AND checkin_at < ?1")
    .bind(iso(nowMs - (T.checkinDays + T.checkinLastDays) * DAY)).run();
  if (!(await inWorkingHours(db, nowMs)) || !(await followUpsOn(env))) return 0;
  const { results } = await db.prepare(
    `SELECT t.id, t.conversation_id AS conv, c.locale, c.last_user_at AS lastUserAt FROM takeaways t JOIN conversations c ON c.id = t.conversation_id
     LEFT JOIN person_state ps ON ps.conversation_id = c.id
     WHERE t.checkin = 'YES' AND t.checkin_state IS NULL AND t.state = 'SENT' AND t.checkin_at <= ?2
       AND c.mode = 'BOT' AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.wa_id = c.wa_id)
       AND (ps.conversation_id IS NULL OR (ps.opted_out_at IS NULL AND (ps.no_sell_until IS NULL OR ps.no_sell_until <= ?1)))
       AND NOT EXISTS (SELECT 1 FROM attention a WHERE a.target = 'conv:' || c.id AND a.kind IN ('CRISIS', 'EMERGENCY', 'THREAT') AND a.resolved_at IS NULL)
     ORDER BY t.checkin_at LIMIT 25`,
  ).bind(iso(nowMs), iso(nowMs - T.checkinDays * DAY)).all<{ id: number; conv: number; locale: string; lastUserAt: string | null }>();
  let sent = 0;
  for (const r of results) {
    const claim = await db.prepare("UPDATE takeaways SET checkin_state = 'SENDING' WHERE id = ?1 AND checkin_state IS NULL").bind(r.id).run();
    if (!claim.meta.changes) continue;
    const w = words(r.locale);
    const buttons = [{ id: `ta_ok_${r.id}`, title: w.btnHelped }, { id: `ta_ny_${r.id}`, title: w.btnNotYet }, { id: `ta_talk_${r.id}`, title: w.btnTalk }];
    let out: Out | null = { type: "buttons", body: w.checkin, buttons };
    if (!inWindow(r.lastUserAt, nowMs)) {
      const tpl: Out = { type: "template", name: "gentle_checkin", params: [], payloads: buttons.map((b) => b.id) };
      out = templateVariant(tpl, r.locale).approved ? tpl : null;
    }
    let state = "SKIPPED"; // no window and no approved template: skipped silently, never tried again
    if (out) {
      const res = await sendMessage(env, r.conv, out, `ta:${r.id}:checkin`).catch(() => "UNKNOWN" as const);
      state = res === "SENT" ? "SENT" : res === "UNKNOWN" || res === "DUPLICATE" ? "UNKNOWN" : res === "FAILED" ? "FAILED" : "SKIPPED";
    }
    await db.prepare("UPDATE takeaways SET checkin_state = ?2, checkin_sent_at = ?3 WHERE id = ?1").bind(r.id, state, iso(nowMs)).run();
    if (state === "SENT" || state === "UNKNOWN") sent++;
  }
  return sent;
}

// People → Remove their data: the takeaways go with the notes.
export const takeawayWipeStmt = (db: Env["DB"], convId: number) => db.prepare("DELETE FROM takeaways WHERE conversation_id = ?1").bind(convId);
