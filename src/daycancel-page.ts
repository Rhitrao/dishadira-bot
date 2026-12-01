// Ticket 80: the console's "Can't take calls today" screens (src/daycancel.ts has the words, the rights and the bot's side).
// Mounted at /app/day-cancel by src/console.ts.
import type { D1Database } from "@cloudflare/workers-types";
import { Hono } from "hono";
import { html } from "hono/html";
import { memberCsrf, seesNumber } from "./auth";
import { appPage, type ConsoleCtx, type ConsoleVars } from "./console";
import { consoleLang } from "./console-copy";
import { langOf } from "./copy";
import { CONSOLE, DAY_CANCEL_CALL, inWindow, mayCancelDay, mine, okDay, words, type Item } from "./daycancel";
import type { Env } from "./env";
import { addHoliday, ATTENTION_KIND, bookingsOn } from "./holidays";
import { raiseAttention, sendMessage, type Out } from "./send";
import { dayLabelFor, formatIstLang, HOLIDAY_PREFIX, iso, istDay } from "./slots";
import { button, clock, confirmStep, firstName, phoneHtml } from "./ui";

const itemsOn = async (db: D1Database, ymd: string) =>
  (
    await db.prepare(
      `SELECT d.id, d.kind, d.booking_id AS bookingId, d.conversation_id AS conv, d.state,
         CASE d.kind WHEN 'CALL' THEN (SELECT practitioner_id FROM intros WHERE id = d.booking_id) ELSE (SELECT practitioner_id FROM sessions WHERE id = d.booking_id) END AS practitionerId
       FROM day_cancels d WHERE d.ymd = ?1 ORDER BY d.id`,
    ).bind(ymd).all<Item & { practitionerId: number | null }>()
  ).results;

export const dayCancel = new Hono<{ Bindings: Env; Variables: ConsoleVars }>();

// The confirm screen (and, after confirming, what happened to each booking).
dayCancel.get("/", async (c) => {
  const m = c.get("member");
  const k = CONSOLE[consoleLang(m.locale)];
  const ymd = c.req.query("d");
  if (!mayCancelDay(m)) return c.text("Forbidden", 403);
  if (!okDay(ymd)) return c.text("Bad request", 400);
  const nowMs = Date.now();
  const lang = consoleLang(m.locale);
  const dayText = dayLabelFor(ymd, lang);
  const done = await itemsOn(c.env.DB, ymd);
  const people = new Map<number, { name: string | null; waId: string; lastUserAt: string | null }>();
  const person = async (id: number) => {
    if (!people.has(id)) people.set(id, (await c.env.DB.prepare("SELECT display_name AS name, wa_id AS waId, last_user_at AS lastUserAt FROM conversations WHERE id = ?1").bind(id).first())!);
    return people.get(id)!;
  };
  const line = async (b: { kind: string; startUtc?: string; convId: number; practitionerId: number | null }, status: string) => {
    const p = await person(b.convId);
    return html`<div class="row"><div><p class="t">${b.startUtc ? `${clock(b.startUtc, m.locale)} · ` : ""}${firstName(p.name, "—")} ${phoneHtml(p.waId, seesNumber(m, b.practitionerId))}</p><p class="s">${k.kind[b.kind]} · ${status}</p></div></div>`;
  };
  if (c.req.query("done") === "1") {
    const list = await Promise.all(done.filter((x) => mine(m, x)).map(async (x) => line({ kind: x.kind, convId: x.conv, practitionerId: x.practitionerId }, k.states[x.state] ?? x.state)));
    const body = html`<header class="screen"><h1>${dayText}</h1></header><div class="card">${list.length ? html`<div class="rows">${list}</div>` : ""}<div class="acts">${button({ label: k.back, href: "/app" })}</div></div>`;
    return appPage(c, { active: "today", title: dayText, body, flash: k.done(done.filter((x) => x.state === "TOLD").length, done.filter((x) => x.state === "TO_CALL").length) });
  }
  const bookings = (await bookingsOn(c.env.DB, ymd)).filter((b) => mine(m, b));
  const list = await Promise.all(bookings.map(async (b) => line(b, inWindow((await person(b.convId)).lastUserAt, nowMs) ? k.willTell : k.mustCall)));
  const confirm = confirmStep({
    label: k.confirm, effect: k.confirmEffect, confirm: k.confirm,
    post: { action: "/app/day-cancel", csrf: await memberCsrf(c.get("jwt"), m, `daycancel:${ymd}`), fields: { day: ymd } },
  });
  const body = html`<header class="screen"><h1>${k.title(dayText)}</h1></header><div class="card"><p class="effect">${k.effect}</p>${
    bookings.length ? html`<div class="rows">${list}</div>` : html`<p>${k.none}</p>`
  }<div class="acts">${confirm}${button({ label: k.back, href: "/app" })}</div></div>`;
  return appPage(c, { active: "today", title: k.title(dayText), body });
});

// Confirmed: tell each person (or list them to call), then the day off. A second confirm changes nothing for anyone already told.
dayCancel.post("/", async (c) => {
  const m = c.get("member");
  if (!mayCancelDay(m)) return c.text("Forbidden", 403);
  const f = (await c.req.parseBody()) as Record<string, string | undefined>;
  const ymd = f.day;
  if (!okDay(ymd)) return c.text("Bad request", 400);
  if (f.csrf !== (await memberCsrf(c.get("jwt"), m, `daycancel:${ymd}`))) return c.text("Forbidden", 403);
  const env = c.env;
  const db = env.DB;
  const nowMs = Date.now();
  const bookings = (await bookingsOn(db, ymd)).filter((b) => mine(m, b));
  let told = 0;
  let toCall = 0;
  for (const b of bookings) {
    const ins = await db
      .prepare("INSERT OR IGNORE INTO day_cancels (ymd, kind, booking_id, conversation_id, state, created_at, member_id) VALUES (?1, ?2, ?3, ?4, 'TO_CALL', ?5, ?6)")
      .bind(ymd, b.kind, b.id, b.convId, iso(nowMs), m.id)
      .run();
    if (!ins.meta.changes) continue;
    const id = ins.meta.last_row_id;
    const conv = await db.prepare("SELECT locale, last_user_at AS lastUserAt FROM conversations WHERE id = ?1").bind(b.convId).first<{ locale: string; lastUserAt: string | null }>();
    let ok = false;
    if (inWindow(conv?.lastUserAt ?? null, nowMs)) {
      const w = words(conv?.locale);
      const when = ymd === istDay(nowMs) ? w.today : w.onDay(formatIstLang(b.startUtc, langOf(conv?.locale)).day);
      const out: Out = { type: "buttons", body: w.msg(when, b.kind === "CALL" ? "call" : "session"), buttons: [{ id: `dc_mv_${id}`, title: w.btnMove }, { id: `dc_rf_${id}`, title: w.btnRefund }] };
      const res = await sendMessage(env, b.convId, out, `dc:${id}`);
      ok = res === "SENT" || res === "UNKNOWN";
    }
    if (ok) {
      await db.prepare("UPDATE day_cancels SET state = 'TOLD' WHERE id = ?1").bind(id).run();
      told++;
    } else {
      await raiseAttention(db, DAY_CANCEL_CALL, `dc:${id}`);
      toCall++;
    }
  }
  await addHoliday(env, ymd, "Can't take calls");
  // Every booking is now told or listed on its own, so the day-off's general item is not needed.
  await db.prepare("UPDATE attention SET resolved_at = ?2 WHERE kind = ?3 AND target = ?1 AND resolved_at IS NULL").bind(HOLIDAY_PREFIX + ymd, iso(nowMs), ATTENTION_KIND).run();
  await db
    .prepare("INSERT INTO audit_log (actor, action, target, detail, workspace_id, member_id) VALUES (?1, 'DAY_CANCELLED', ?2, ?3, ?4, ?5)")
    .bind(c.get("email"), `day:${ymd}`, `${told} told, ${toCall} to call`, m.workspaceId, m.id)
    .run();
  return c.redirect(`/app/day-cancel?d=${ymd}&done=1`, 303);
});

