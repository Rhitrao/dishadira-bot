// Ticket 94: the channel's two pages.
// /app/channel (the owner, see_money; linked from Payments' tarot section): the next 7 posts, each with its card picture ("Save picture"),
// its words in a box to edit or copy, "Open the Channel" (CHANNEL_URL), "Save words" (by 'person', never written over) and "Posted".
// Posting stays one tap by hand: WhatsApp has no Channel posting API, and the unofficial ones break its terms.
// /tarot/today (public, no login): today's card picture and post, "Draw your own cards" and "Follow the channel". For ads, bios and shares.
import type { D1Database } from "@cloudflare/workers-types";
import { Hono } from "hono";
import { html, raw } from "hono/html";
import { can, memberCsrf } from "../auth";
import { appPage, type ConsoleVars } from "../console";
import type { Env } from "../env";
import { istDay } from "../slots";
import { dayPlan } from "./channel";
import { addDays, CHANNEL, cardImageUrl, composePost, dayQuestion, longDate, postFor, rulesBody, type ChannelPost } from "./channelpost";

const W = {
  title: "Channel posts",
  why: "Each morning: tap Save picture, copy the words, open the Channel, post the picture with the words as its caption, then tap Posted. The posts are written at 5 am for the next 7 days; change any words you like before posting.",
  notYet: "Not written yet: it is written at 5 am, 7 days ahead.",
  save: "Save words", posted: "Posted", postedAt: "Posted ✓", picture: "Save picture", open: "Open the Channel", noChannel: "Set CHANNEL_URL to get an Open the Channel button.",
  by: { ai: "Written by the assistant", rules: "Built from the card library", person: "Edited" } as Record<string, string>,
  saved: "Saved.", markedPosted: "Marked as posted.",
};

export const channelConsole = new Hono<{ Bindings: Env; Variables: ConsoleVars }>();
const mayPost = (c: { get(k: "member"): ConsoleVars["member"] }) => can(c.get("member"), "see_money") === "yes";

channelConsole.get("/", async (c) => {
  if (!mayPost(c)) return c.text("Forbidden", 403);
  const today = istDay(Date.now());
  const rows = await Promise.all(Array.from({ length: CHANNEL.aheadDays }, async (_, i) => {
    const day = addDays(today, i);
    const plan = dayPlan(day);
    if (!plan) return "";
    const p = await postFor(c.env.DB, day);
    const csrf = await memberCsrf(c.get("jwt"), c.get("member"), `channel:${day}`);
    const img = cardImageUrl(c.env, plan.card.id);
    return html`<article class="card"><h3>${plan.weekday}, ${longDate(day)} · ${p?.kind ?? plan.kind} · ${plan.card.name}</h3>
<p class="why">${p ? `${W.by[p.by] ?? p.by}${p.posted_at ? ` · ${W.postedAt}` : ""}` : W.notYet}</p>
<a href="${img}" download="${day}-${plan.card.id}.jpg"><img src="${img}" alt="${plan.card.name}" width="216" height="270" loading="lazy" style="border-radius:8px;display:block;margin:8px 0"></a>
${p ? html`<form method="post" action="/app/channel"><input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="day" value="${day}">
<label class="fld"><textarea name="text" rows="14" maxlength="2000" style="width:100%;font:inherit">${p.text}</textarea></label>
<div class="acts"><a class="btn primary" href="${img}" download="${day}-${plan.card.id}.jpg">${W.picture}</a>${c.env.CHANNEL_URL ? html`<a class="btn secondary" href="${c.env.CHANNEL_URL}" target="_blank" rel="noopener">${W.open}</a>` : ""}
<button class="btn secondary" type="submit" name="do" value="save">${W.save}</button>${p.posted_at ? "" : html`<button class="btn secondary" type="submit" name="do" value="posted">${W.posted}</button>`}</div></form>` : ""}</article>`;
  }));
  const body = html`<header class="screen"><h1>${W.title}</h1></header><p class="note">${W.why}${c.env.CHANNEL_URL ? "" : ` ${W.noChannel}`}</p>${rows}`;
  const flash = c.req.query("ok") === "save" ? W.saved : c.req.query("ok") === "posted" ? W.markedPosted : undefined;
  return appPage(c, { active: "payments", title: W.title, body, flash });
});

channelConsole.post("/", async (c) => {
  if (!mayPost(c)) return c.text("Forbidden", 403);
  const f = (await c.req.parseBody()) as Record<string, string | undefined>;
  const day = f.day ?? "";
  if (!dayPlan(day)) return c.text("Bad request", 400);
  if (f.csrf !== (await memberCsrf(c.get("jwt"), c.get("member"), `channel:${day}`))) return c.text("Forbidden", 403);
  const now = new Date().toISOString();
  if (f.do === "save") {
    const text = (f.text ?? "").replace(/\r/g, "").trim().slice(0, 2000);
    if (!text) return c.text("Bad request", 400);
    await c.env.DB.prepare("UPDATE channel_posts SET text = ?2, by = 'person', edited_by = ?3, updated_at = ?4 WHERE day = ?1").bind(day, text, c.get("email"), now).run();
  } else if (f.do === "posted") {
    await c.env.DB.prepare("UPDATE channel_posts SET posted_at = ?2 WHERE day = ?1 AND posted_at IS NULL").bind(day, now).run();
  } else return c.text("Bad request", 400);
  return c.redirect(`/app/channel?ok=${f.do}`, 303);
});

// ---------- /tarot/today ----------
// WhatsApp's *bold* and _italic_ marks become plain text on the web page.
export const plainText = (t: string) => t.replace(/(^|\s)[*_]([^*_\n]+)[*_](?=\s|$|[.,:;!?])/gm, "$1$2");
export async function todayPost(env: Env, db: D1Database, day: string): Promise<{ post: ChannelPost | null; text: string } | null> {
  const plan = dayPlan(day);
  if (!plan) return null;
  const post = await postFor(db, day).catch(() => null);
  return { post, text: post?.text ?? composePost(env, plan, rulesBody(plan), dayQuestion(plan)) };
}
export async function todayPage(env: Env, nowMs = Date.now()): Promise<string | null> {
  const day = istDay(nowMs);
  const t = await todayPost(env, env.DB, day);
  const plan = dayPlan(day);
  if (!t || !plan) return null;
  const lines = plainText(t.text).split("\n").filter((l) => !/https?:\/\/|A reflection, not a prediction/.test(l)); // the page has its own buttons instead of the link
  const paras = lines.join("\n").split(/\n{2,}/).map((p) => html`<p>${raw(p.split("\n").map((l) => String(html`${l}`)).join("<br>"))}</p>`);
  const own = `/tarot?ref=today-${day}`;
  return String(html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Today's card: ${plan.card.name} · Disha Dira</title><meta name="description" content="${plan.card.name}: ${plan.card.ask}">
<meta property="og:title" content="Today's card: ${plan.card.name}"><meta property="og:image" content="${cardImageUrl(env, plan.card.id)}"><meta property="og:description" content="${plan.card.ask}">
<style>@font-face{font-family:"Cormorant Garamond";font-weight:600;font-display:swap;src:url(/tarot/fonts/cormorant-garamond-latin-600.woff2) format("woff2")}@font-face{font-family:Jost;font-weight:400;font-display:swap;src:url(/tarot/fonts/jost-latin-400.woff2) format("woff2")}
:root{--night:#120f26;--violet:#3a2c6b;--gold:#d9b56c;--ivory:#f5eee1;--mist:#b9b0cf}
body{margin:0;background:linear-gradient(180deg,#2e235c,var(--night) 70%) fixed;color:var(--ivory);font:17px/1.6 Jost,system-ui,sans-serif}
main{max-width:560px;margin:0 auto;padding:20px 16px 48px}img{width:100%;height:auto;border-radius:12px;display:block}
p{margin:0 0 14px}p:first-of-type{font:600 24px/1.3 "Cormorant Garamond",serif;color:var(--ivory)}.acts{display:flex;flex-direction:column;gap:10px;margin-top:22px}
a.btn{display:block;text-align:center;padding:14px;border-radius:999px;text-decoration:none;font-weight:500}a.p{background:var(--gold);color:var(--night)}a.s{border:1px solid var(--gold);color:var(--gold)}
.small{color:var(--mist);font-size:14px;text-align:center;margin-top:24px}</style></head><body><main>
<img src="${cardImageUrl(env, plan.card.id)}" alt="${plan.card.name}" width="1080" height="1350">
<div style="margin-top:18px">${paras}</div>
<div class="acts"><a class="btn p" href="${own}">Draw your own cards</a>${env.CHANNEL_URL ? html`<a class="btn s" href="${env.CHANNEL_URL}">Get this card every morning on WhatsApp</a>` : ""}</div>
<p class="small">Disha Dira · A reflection, not a prediction.</p></main></body></html>`);
}
