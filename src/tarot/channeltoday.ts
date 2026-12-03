// Ticket 94: the public /tarot/today page (no login): today's card picture and post, "Draw your own cards" and "Follow the channel". For
// ads, bios and shares. Its own file so the tarot routes and the bot need nothing from the console (src/tarot/channel-page.ts).
import type { D1Database } from "@cloudflare/workers-types";
import { html, raw } from "hono/html";
import type { Env } from "../env";
import { istDay } from "../slots";
import { dayPlan } from "./channel";
import { cardImageUrl, composePost, dayQuestion, postFor, rulesBody, type ChannelPost } from "./channelpost";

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
