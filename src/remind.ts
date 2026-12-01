// Day-before reminders (6:30 pm IST, run once a day from the 2-minute cron, src/index.ts runDailyJobs): everyone with a call or a confirmed session tomorrow (IST) gets one message.
// Free text inside the 24-hour window, the `reminder` template outside it. The dedupe key is per booking (intro or session + slot),
// so a second run, or a rescheduled call, never sends the same reminder twice. While SENDS is paused nothing is written at all,
// so no dedupe row blocks the reminder if Rohit resumes sends the same evening.
import { isSeeded, serviceOf } from "./catalogue";
import { copyFor, langOf } from "./copy";
import { withCaller } from "./warm";
import type { Env } from "./env";
import { sendOrTemplate } from "./send";
import { formatIstLang, iso, istDay } from "./slots";
import { sendsOn, switchStates } from "./switches";
import { raiseAwayItems } from "./watch";

const DAY = 86_400_000;
export const REMINDER_AT = "18:30"; // IST: when the day-before reminders go (src/index.ts runs them from the 2-minute cron)
const dayStartUtc = (ymd: string) => iso(Date.parse(`${ymd}T00:00:00+05:30`));

type Row = { id: number; slotId: number; conv: number; locale: string; start: string; serviceKey: string | null };

export async function sendReminders(env: Env, nowMs = Date.now()): Promise<number> {
  if (!(await sendsOn(env))) return 0;
  // Practitioner away: no reminder for a call or session that won't happen (ticket 31, I5). Each of tomorrow's bookings already has an
  // AMMA_AWAY item for the owner (offer a new time or a refund); raised here too in case the switch went on just now.
  if ((await switchStates(env)).find((s) => s.name === "AMMA_AWAY")!.on) {
    await raiseAwayItems(env, nowMs);
    return 0;
  }
  const from = dayStartUtc(istDay(nowMs + DAY));
  const to = dayStartUtc(istDay(nowMs + 2 * DAY));
  const q = (table: "intros" | "sessions", states: string, kind: string) =>
    env.DB
      .prepare(
        `SELECT t.id AS id, s.id AS slotId, c.id AS conv, c.locale AS locale, s.start_utc AS start, t.service_key AS serviceKey
         FROM ${table} t JOIN slots s ON s.id = t.slot_id JOIN conversations c ON c.id = t.conversation_id
         WHERE t.state IN ${states} AND s.kind = '${kind}' AND s.state = 'BOOKED' AND s.start_utc >= ?1 AND s.start_utc < ?2 ORDER BY s.start_utc`,
      )
      .bind(from, to)
      .all<Row>();
  const calls = (await q("intros", "('PAID','RESCHEDULED')", "CALL")).results;
  const sessions = (await q("sessions", "('CONFIRMED','CREDIT_BOOKED')", "SESSION")).results;
  let sent = 0;
  for (const [kind, rows] of [["call", calls], ["session", sessions]] as const) {
    for (const r of rows) {
      const lang = langOf(r.locale);
      const cp = copyFor(lang);
      const en = formatIstLang(r.start, "en");
      const hi = formatIstLang(r.start, "hi");
      const p = lang === "hi" ? hi : en;
      // Ticket 49: a catalogue service is named. The approved `reminder` template reads "your {{1}} with Shantha Rao is tomorrow, …
      // Please keep your phone with you." (Hindi: "आपकी बुकिंग ({{1}})"), which fits a reading or a hypnosis session as well, so {{1}} is its name.
      const svc = kind === "session" && r.serviceKey && !isSeeded(r.serviceKey) ? serviceOf(r.serviceKey) : undefined;
      // Ticket 77: with the front door on and CALLER_NUMBER_DISPLAY set, the bot's own text names the number she calls from.
      const text = withCaller(env, lang, svc ? cp.reminderService(lang === "hi" ? svc.nameHi : svc.nameEn, p.day, p.time) : kind === "call" ? cp.reminderCall(p.day, p.time) : cp.reminderSession(p.day, p.time));
      const word = (l: "en" | "hi") => (svc ? (l === "hi" ? svc.nameHi : svc.nameEn) : copyFor(l)[kind === "call" ? "wordCall" : "wordSession"]);
      const res = await sendOrTemplate(
        env,
        r.conv,
        { type: "text", text },
        { type: "template", name: "reminder", params: [word("en"), en.day, en.time], paramsHi: [word("hi"), hi.day, hi.time] },
        `reminder:${kind}:${r.id}:${r.slotId}`,
      ).catch(() => "FAILED");
      if (res === "SENT") sent++;
    }
  }
  return sent;
}
