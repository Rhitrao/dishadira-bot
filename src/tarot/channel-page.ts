// Ticket 94: the channel's two pages.
// /app/channel (the owner, see_money; linked from Payments' tarot section): the next 7 posts, each with its card picture ("Save picture"),
// its words in a box to edit or copy, "Open the Channel" (CHANNEL_URL), "Save words" (by 'person', never written over) and "Posted".
// Posting stays one tap by hand: WhatsApp has no Channel posting API, and the unofficial ones break its terms.
// /tarot/today: src/tarot/channeltoday.ts.
import { Hono } from "hono";
import { html } from "hono/html";
import { can, memberCsrf } from "../auth";
import { appPage, type ConsoleVars } from "../console";
import type { Env } from "../env";
import { istDay } from "../slots";
import { dayPlan } from "./channel";
import { channelCounts } from "./channelbot";
import { dailyCounts } from "./daily";
import { friendCounts } from "./readings";
import { addDays, CHANNEL, cardImageUrl, longDate, postFor } from "./channelpost";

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
  const n = await channelCounts(c.env.DB);
  const d = await dailyCounts(c.env.DB);
  const counts = html`<p class="note">Last 7 days: ${n.link} visits from post links, ${n.today} asked "Today's card" in the chat, ${n.ads} new chats from ads. Disha Dira Daily: ${d.on} on (${d.paid} paying ₹49, ${d.included} with the ₹111 plan).</p>`;
  const friends = await friendCounts(c.env.DB); // ticket 104: the Founding Circle's codes
  const circle = friends.length
    ? html`<p class="note">Friend codes (people who came · paid for a reading): ${friends.map((f, i) => html`${i ? ", " : ""}${f.code} ${f.came} · ${f.paid}`)}. A free 15-minute reading for every 2 paid.</p>`
    : "";
  const body = html`<header class="screen"><h1>${W.title}</h1></header><p class="note">${W.why}${c.env.CHANNEL_URL ? "" : ` ${W.noChannel}`}</p>${counts}${circle}${rows}`;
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

