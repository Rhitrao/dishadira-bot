// Ticket 73: Shantha Rao's page, /coach: who she is, the three pathways, how a first call works, prices and honest answers, ending in
// "Book on WhatsApp". One static page, no script, no cookies, no tracking; it shares the tarot game's self-hosted fonts and lotus.
// Layout ideas from a healer's landing page Rohit pointed to on 1 Dec 2026 (hero with the guide's card, a facts strip, three numbered
// phases on a dark band, "meet your guide", "is this for you", prices, questions), without that page's countdown timer, struck-out
// "regular" price, unverified numbers or reviews, or health claims. Every fact here is on disha-dira.com or in the bot's own copy; no
// years, titles, results or testimonials are added until they are on record. Her photo (images/coach/, cropped, metadata removed) was sent
// by Rohit on 1 Dec 2026 for this page.
import { Hono } from "hono";
import { config } from "./config";
import type { Env } from "./env";
import { FILES as FONT_FILES } from "./fonts";
import { WEB_FILES } from "./tarot/web";
import photo from "../images/coach/shantha.webp";
import face from "../images/coach/shantha-face.webp";
import photoJpg from "../images/coach/shantha.jpg"; // ticket 77: the same photo as a JPEG, which WhatsApp accepts, for the bot's confirmations

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;
const WA = () => config.businessNumber.replace(/\D/g, "");
const book = () => `https://wa.me/${WA()}?text=${encodeURIComponent("Book a call")}`;

export const COACH_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const FONTS = [
  ["Jost", "jost-latin-400.woff2", 400],
  ["Jost", "jost-latin-500.woff2", 500],
  ["Cormorant Garamond", "cormorant-garamond-latin-500.woff2", 500],
  ["Cormorant Garamond", "cormorant-garamond-latin-600.woff2", 600],
] as const;

const CSS = `${FONTS.map(([f, file, w]) => `@font-face{font-family:"${f}";font-weight:${w};font-display:swap;src:url(/coach/fonts/${file}) format("woff2")}`).join("")}
:root{--cream:#fbf6ee;--paper:#fffdf8;--ink:#1d1640;--soft:#4b4569;--mist:#7a7491;--gold:#b8873b;--gold2:#d9b56c;--rose:#9b3d4a;--night:#140f2e;--line:rgba(29,22,64,.12)}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--cream);color:var(--ink);font:400 17px/1.6 Jost,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
h1,h2,h3{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;line-height:1.12;margin:0 0 .5em;letter-spacing:-.01em}
h1{font-size:clamp(2.3rem,7vw,3.6rem)}h2{font-size:clamp(1.9rem,5.5vw,2.7rem)}h3{font-size:1.45rem}
em{font-style:italic;color:var(--rose)}a{color:var(--rose)}
.wrap{max-width:1080px;margin:0 auto;padding:0 20px}
.top{position:sticky;top:0;z-index:5;background:rgba(251,246,238,.9);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;justify-content:space-between;height:64px}
.brand{display:flex;align-items:center;gap:10px;font-family:"Cormorant Garamond",serif;font-size:1.35rem;font-weight:600;color:var(--ink);text-decoration:none}
.brand img{width:34px;height:34px;border-radius:50%}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:0 26px;border-radius:999px;background:var(--rose);color:#fff8ef;font:500 1.02rem Jost,sans-serif;text-decoration:none;box-shadow:0 14px 30px -14px rgba(155,61,74,.7)}
.btn.small{min-height:40px;padding:0 18px;font-size:.92rem;box-shadow:none}
.btn.gold{background:var(--gold);box-shadow:0 14px 30px -14px rgba(184,135,59,.8)}
.under{font-size:.86rem;color:var(--mist);margin:.7em 0 0}
.pill{display:inline-block;border:1px solid rgba(155,61,74,.35);color:var(--rose);border-radius:999px;padding:4px 14px;font-size:.82rem;letter-spacing:.02em;background:#fff}
.eyebrow{font-size:.78rem;letter-spacing:.2em;text-transform:uppercase;color:var(--rose);margin:0 0 .8em;font-weight:500}
section{padding:72px 0}
.hero{padding:44px 0 56px;background:radial-gradient(90% 60% at 100% 0%,#efe2f2 0%,rgba(239,226,242,0) 60%),radial-gradient(70% 50% at 0% 100%,#f7e6cf 0%,rgba(247,230,207,0) 60%)}
.hero .grid{display:grid;gap:36px;align-items:center}
.hero p.lead{font-size:1.12rem;color:var(--soft);max-width:34em}
.ticks{list-style:none;padding:0;margin:20px 0 26px}.ticks li{position:relative;padding:5px 0 5px 28px;color:var(--soft)}
.ticks li:before{content:"✦";position:absolute;left:4px;color:var(--gold)}
.ticks b{color:var(--ink);font-weight:500}
.portrait{position:relative;border-radius:28px;overflow:hidden;aspect-ratio:4/5;max-width:440px;justify-self:center;width:100%;
  background:radial-gradient(80% 60% at 50% 30%,#3a2a66 0%,#1a1433 70%);box-shadow:0 40px 80px -40px rgba(29,22,64,.6)}
.portrait .photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%}
.portrait .mono{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-family:"Cormorant Garamond",serif;font-size:8rem;color:rgba(217,181,108,.9);letter-spacing:.04em}
.portrait .lotus{position:absolute;top:24px;left:50%;transform:translateX(-50%);width:64px;height:64px;border-radius:50%;box-shadow:0 0 0 1px var(--gold2),0 0 40px rgba(217,181,108,.35)}
.namecard{position:absolute;left:18px;right:18px;bottom:18px;background:var(--paper);border-radius:18px;padding:14px 18px;box-shadow:0 18px 40px -20px rgba(0,0,0,.5)}
.namecard b{display:block;font-family:"Cormorant Garamond",serif;font-size:1.5rem;font-weight:600}
.namecard span{font-size:.88rem;color:var(--mist)}
.facts{display:grid;grid-template-columns:repeat(2,1fr);gap:1px;background:var(--line);border:1px solid var(--line);border-radius:20px;overflow:hidden;margin-top:8px}
.facts div{background:var(--paper);padding:18px 18px}.facts b{display:block;font-family:"Cormorant Garamond",serif;font-size:1.6rem;font-weight:600;line-height:1}
.facts span{font-size:.86rem;color:var(--mist)}
.cards{display:grid;gap:16px}
.card{background:var(--paper);border:1px solid var(--line);border-radius:22px;padding:24px}
.card .n{float:right;font-family:"Cormorant Garamond",serif;color:var(--mist)}
.card .ic{font-size:1.4rem;color:var(--rose)}
.card p{color:var(--soft);margin:.3em 0 0}
.quote-line{font-family:"Cormorant Garamond",serif;font-size:clamp(1.6rem,4.6vw,2.2rem);line-height:1.25;text-align:center;max-width:22em;margin:0 auto}
.dark{background:var(--night);color:#f3ecdf}.dark h2{color:#fbf4e6}.dark .eyebrow{color:var(--gold2)}.dark em{color:var(--gold2)}
.dark p.sub{color:#c9c2dc;max-width:34em}
.phase{border:1px solid rgba(217,181,108,.25);border-radius:22px;padding:26px;background:rgba(255,255,255,.03)}
.phase .num{font-family:"Cormorant Garamond",serif;font-size:3.2rem;line-height:1;color:var(--gold2)}
.phase h3{color:#fbf4e6;margin:.35em 0 .3em}.phase p{color:#c9c2dc;margin:0}.phase .tags{margin-top:14px;font-size:.86rem;color:var(--gold2)}
.guide{display:grid;gap:32px;align-items:center}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 18px}.chips span{border:1px solid var(--line);background:var(--paper);border-radius:999px;padding:5px 12px;font-size:.84rem}
blockquote{margin:22px 0 0;padding:6px 0 6px 20px;border-left:2px solid var(--rose);font-family:"Cormorant Garamond",serif;font-style:italic;font-size:1.45rem;line-height:1.35}
blockquote cite{display:block;font:400 .9rem Jost,sans-serif;font-style:normal;color:var(--mist);margin-top:8px}
.fit{display:grid;gap:16px}.fit .card h3{font-size:1.3rem}
.fit ul{list-style:none;padding:0;margin:10px 0 0}.fit li{padding:7px 0 7px 28px;position:relative;color:var(--soft);border-top:1px solid var(--line)}
.fit li:first-child{border-top:0}.yes li:before{content:"✓";position:absolute;left:4px;color:#3d7a55;font-weight:600}.no li:before{content:"✕";position:absolute;left:5px;color:var(--rose)}
.steps{counter-reset:s;display:grid;gap:16px}
.step{background:var(--paper);border:1px solid var(--line);border-radius:22px;padding:24px 24px 24px 76px;position:relative}
.step:before{counter-increment:s;content:counter(s);position:absolute;left:22px;top:22px;width:38px;height:38px;border-radius:50%;background:var(--ink);color:var(--gold2);display:flex;align-items:center;justify-content:center;font-family:"Cormorant Garamond",serif;font-size:1.3rem}
.step p{color:var(--soft);margin:.2em 0 0}
.prices{background:var(--paper);border:1px solid var(--line);border-radius:28px;padding:28px;max-width:620px;margin:0 auto;box-shadow:0 30px 60px -40px rgba(29,22,64,.45)}
.row{display:flex;justify-content:space-between;gap:16px;padding:14px 0;border-top:1px solid var(--line)}.row:first-of-type{border-top:0}
.row b{font-weight:500}.row small{display:block;color:var(--mist);font-size:.84rem}.row .p{font-family:"Cormorant Garamond",serif;font-size:1.5rem;font-weight:600;white-space:nowrap}
.row.main .p{color:var(--rose);font-size:2.1rem}
details{background:var(--paper);border:1px solid var(--line);border-radius:18px;padding:0 20px;margin:10px 0}
summary{cursor:pointer;list-style:none;padding:18px 28px 18px 0;font-weight:500;position:relative}summary::-webkit-details-marker{display:none}
summary:after{content:"+";position:absolute;right:0;top:14px;font-size:1.4rem;color:var(--rose)}details[open] summary:after{content:"–"}
details p{margin:0 0 18px;color:var(--soft)}
.listen{margin-top:22px;background:var(--paper);border:1px solid var(--line);border-radius:20px;padding:14px 16px;max-width:30em}
.listen p{margin:0 0 8px}.listen b{font-family:"Cormorant Garamond",serif;font-size:1.3rem;font-weight:600;margin-right:8px}.listen span{font-size:.88rem;color:var(--mist)}
.listen audio{width:100%;height:40px}
.end{text-align:center;background:radial-gradient(80% 70% at 50% 100%,#f3dfc6 0%,rgba(243,223,198,0) 70%)}
footer{background:var(--night);color:#c9c2dc;padding:44px 0 110px;font-size:.88rem}footer b{color:#fbf4e6;font-family:"Cormorant Garamond",serif;font-size:1.4rem;font-weight:600}
footer a{color:var(--gold2)}
.dock{position:fixed;left:12px;right:12px;bottom:12px;z-index:6;display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--paper);border:1px solid var(--line);border-radius:999px;padding:8px 8px 8px 20px;box-shadow:0 20px 40px -18px rgba(29,22,64,.45)}
.dock span{font-size:.9rem;line-height:1.25;flex:1}.dock .face{width:44px;height:44px;border-radius:50%;margin-left:-12px}.dock b{font-family:"Cormorant Garamond",serif;font-size:1.2rem}
@media (min-width:820px){
  .hero .grid{grid-template-columns:1.1fr .9fr}.facts{grid-template-columns:repeat(4,1fr)}
  .cards.four{grid-template-columns:repeat(2,1fr)}.cards.three{grid-template-columns:repeat(3,1fr)}
  .guide{grid-template-columns:.85fr 1.15fr}.fit{grid-template-columns:1fr 1fr}.steps{grid-template-columns:repeat(3,1fr)}
  .dock{left:auto;right:24px;bottom:24px;max-width:430px}
}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}`;

// Ticket 81: "Hear Shantha", her short welcome, near the top of /coach, only once the recording is on the website
// (site/audio/welcome-en.mp3, published with the site; site/audio/README.md). The Worker asks the website with one HEAD request, at most
// once an hour per Worker instance, and shows the player only for an audio file; no answer in 1.5 s, or no SITE_URL: no player.
let audioSeen: { at: number; url: string | null } | null = null;
export const forgetWelcomeAudio = () => {
  audioSeen = null;
};
export async function welcomeAudio(env: Pick<Env, "SITE_URL">, nowMs = Date.now()): Promise<string | null> {
  if (!env.SITE_URL) return null;
  if (audioSeen && nowMs - audioSeen.at < 3_600_000) return audioSeen.url;
  const url = `${env.SITE_URL.replace(/\/$/, "")}/audio/welcome-en.mp3`;
  let ok = false;
  try {
    const r = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(1500) });
    ok = r.ok && (r.headers.get("Content-Type") ?? "").startsWith("audio/");
  } catch {
    ok = false;
  }
  audioSeen = { at: nowMs, url: ok ? url : null };
  return audioSeen.url;
}

export function coachHtml(audio: string | null = null): string {
  const p = config.prices;
  const p10 = p.pack10;
  const p20 = p.pack20;
  const call = rupees(p.intro);
  const lotus = `<img src="/coach/lotus.png" alt="">`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Shantha Rao · Karmic Coaching · Disha Dira</title>
<meta name="description" content="Karmic coaching with Shantha Rao, by phone from Bengaluru. Start with a 15-minute Karmic Clarity Call (${call}): she listens and suggests a pathway that may suit you.">
<meta name="theme-color" content="#fbf6ee"><link rel="icon" href="/coach/lotus.png">
<meta property="og:type" content="profile"><meta property="og:title" content="Shantha Rao · Karmic Coaching">
<meta property="og:description" content="Patterns that keep coming back have a root. Begin with a 15-minute call, by phone, in English or Hindi.">
<style>${CSS}</style></head><body>
<header class="top"><div class="wrap"><a class="brand" href="#top">${lotus}Disha Dira</a><a class="btn small" href="${book()}" rel="noopener">Book a call</a></div></header>
<main id="top">
<section class="hero"><div class="wrap grid">
  <div>
    <span class="pill">Karmic Coaching · by phone · English &amp; Hindi</span>
    <h1 style="margin-top:18px">The pattern that keeps coming back <em>has a root.</em></h1>
    <p class="lead">A one-to-one call with Shantha Rao to look gently at what keeps repeating in your relationships, your family, your work or the way you see yourself, and at what might help.</p>
    <ul class="ticks">
      <li><b>She listens first.</b> You say what is on your mind, in your own words.</li>
      <li><b>You see the pattern.</b> Together you look at where it may begin.</li>
      <li><b>You leave with a next step.</b> A pathway that may suit you, and no pressure to take it.</li>
    </ul>
    <a class="btn" href="${book()}" rel="noopener">Book your Karmic Clarity Call · ${call}</a>
    <p class="under">15 minutes · Shantha Rao calls you · refunded if a session isn't the right fit · no follow-up sales calls</p>
    ${audio ? `<div class="listen"><p><b>Hear Shantha</b><span>A short welcome, in her own voice</span></p><audio controls preload="none" src="${audio}"></audio></div>` : ""}
  </div>
  <div class="portrait">
    <img class="photo" src="/coach/shantha.webp" alt="Shantha Rao, smiling, at home in Bengaluru" width="640" height="800">
    <div class="namecard"><b>Shantha Rao</b><span>Karmic coach · Certified Pranic Healer · Bengaluru</span></div>
  </div>
</div>
<div class="wrap"><div class="facts">
  <div><b>15 min</b><span>first call, ${call}</span></div>
  <div><b>1 : 1</b><span>always with Shantha herself</span></div>
  <div><b>EN · हिं</b><span>English or Hindi</span></div>
  <div><b>Mon–Sat</b><span>2 to 7 pm, India time</span></div>
</div></div></section>

<section><div class="wrap">
  <p class="eyebrow">Why people come</p>
  <h2>You have tried to fix it on the surface. <em>It keeps returning.</em></h2>
  <div class="cards four" style="margin-top:26px">
    <div class="card"><span class="n">01</span><div class="ic">♡</div><h3>Relationships</h3><p>The same argument, the same distance, the same hurt, with different people.</p></div>
    <div class="card"><span class="n">02</span><div class="ic">◐</div><h3>Family</h3><p>Roles and expectations you carry without ever having chosen them.</p></div>
    <div class="card"><span class="n">03</span><div class="ic">✧</div><h3>Work</h3><p>Effort that does not seem to move things, or a ceiling you keep meeting.</p></div>
    <div class="card"><span class="n">04</span><div class="ic">❀</div><h3>Self-worth</h3><p>A quiet voice that says you are not enough, however much you do.</p></div>
  </div>
</div></section>

<section style="padding-top:0"><div class="wrap"><p class="quote-line">“People often begin by apologising, telling me their trouble is too small to bring here. <em>It has never once been too small.</em>”</p>
<p class="under" style="text-align:center">Shantha Rao</p></div></section>

<section class="dark"><div class="wrap">
  <p class="eyebrow">Three pathways</p>
  <h2>See it, clear it, <em>live it differently.</em></h2>
  <p class="sub">On the first call Shantha listens and suggests the pathway that may suit you. You decide whether to take it.</p>
  <div class="cards three" style="margin-top:28px">
    <div class="phase"><div class="num">01</div><h3>Release</h3><p>Healing. A calm, no-touch Pranic Healing® session to clear what feels heavy, while you rest at home.</p><div class="tags">Pranic Healing® · chakra balancing · energy cleansing</div></div>
    <div class="phase"><div class="num">02</div><h3>Understand</h3><p>Readings. Looking at the pattern from another angle, so it can be seen for what it is.</p><div class="tags">Tarot · Akashic Records · Moksha Patam</div></div>
    <div class="phase"><div class="num">03</div><h3>Rewire</h3><p>Mind work. New ways of thinking about it, and small steps you can take in your everyday life.</p><div class="tags">Coaching · reflection · small daily steps</div></div>
  </div>
</div></section>

<section><div class="wrap guide">
  <div class="portrait" style="max-width:380px"><img class="photo" src="/coach/shantha.webp" alt="Shantha Rao" width="640" height="800" loading="lazy"></div>
  <div>
    <p class="eyebrow">Meet your coach</p>
    <h2>Shantha Rao, <em>one person at a time.</em></h2>
    <div class="chips"><span>Certified Pranic Healer</span><span>MCKS Pranic Healing®</span><span>Tarot</span><span>Akashic Records</span><span>Moksha Patam</span><span>English &amp; Hindi</span></div>
    <p>Shantha has worked one-to-one with people in Bengaluru for many years. She trained in the Master Choa Kok Sui system of Pranic Healing® and works strictly without touch, by phone, wherever you are.</p>
    <p>Her way is quiet and practical: she listens, helps you see the patterns in your relationships, family, work and self-worth, and suggests what may help next. Her work sits alongside any medical care you have, never in place of it.</p>
    <blockquote>“It has never once been too small.”<cite>Shantha Rao, Disha Dira</cite></blockquote>
  </div>
</div></section>

<section style="background:#f4ebdd"><div class="wrap">
  <p class="eyebrow">Be honest with yourself</p>
  <h2>This is gentle work. <em>It is not for everything.</em></h2>
  <div class="fit" style="margin-top:24px">
    <div class="card yes"><h3>It may suit you if…</h3><ul>
      <li>the same situation keeps returning in your life</li><li>you want to understand yourself, not just get advice</li>
      <li>you are ready to take one small step at a time</li><li>you would like to talk in English or Hindi, from home</li></ul></div>
    <div class="card no"><h3>It is not for you if…</h3><ul>
      <li>you need a doctor, a lawyer or a financial adviser: please see one</li><li>you want predictions about health, exams, court cases or a person coming back</li>
      <li>you are in crisis right now: call Tele-MANAS on 14416 (free, 24×7)</li><li>you want someone else to decide your life for you</li></ul></div>
  </div>
</div></section>

<section><div class="wrap">
  <p class="eyebrow">How it works</p>
  <h2>Three simple steps, <em>all on WhatsApp.</em></h2>
  <div class="steps" style="margin-top:24px">
    <div class="step"><h3>Book a time</h3><p>Message us on WhatsApp, pick a time for the 15-minute Karmic Clarity Call and pay ${call} online.</p></div>
    <div class="step"><h3>Shantha calls you</h3><p>At the time you chose. A voice call, no video, from wherever you are. Keep your phone nearby: it may be a number you don't know.</p></div>
    <div class="step"><h3>Decide what is next</h3><p>She suggests a pathway that may suit you. If a session isn't the right fit, the ${call} is refunded.</p></div>
  </div>
</div></section>

<section id="prices" style="padding-top:0"><div class="wrap">
  <p class="eyebrow" style="text-align:center">Prices</p>
  <h2 style="text-align:center">Begin with <em>one short call.</em></h2>
  <div class="prices" style="margin-top:24px">
    <div class="row main"><div><b>Karmic Clarity Call</b><small>15 minutes · voice call · refunded if a session isn't the right fit</small></div><div class="p">${call}</div></div>
    <div class="row"><div><b>Single session</b><small>60 minutes · voice call</small></div><div class="p">${rupees(p.single)}</div></div>
    <div class="row"><div><b>${p10.sessions} sessions</b><small>${rupees(p10.paise / p10.sessions)} each · never expire</small></div><div class="p">${rupees(p10.paise)}</div></div>
    <div class="row"><div><b>${p20.sessions} sessions</b><small>${rupees(p20.paise / p20.sessions)} each · never expire</small></div><div class="p">${rupees(p20.paise)}</div></div>
    <div style="text-align:center;margin-top:20px"><a class="btn" href="${book()}" rel="noopener">Book on WhatsApp</a>
    <p class="under">Paid securely through Razorpay · unused package sessions are refunded at the package rate</p></div>
  </div>
</div></section>

<section style="padding-top:0"><div class="wrap" style="max-width:760px">
  <p class="eyebrow">Questions</p>
  <h2>You may be <em>wondering…</em></h2>
  <details><summary>How do I book?</summary><p>Message us on WhatsApp, pick a time for the 15-minute Karmic Clarity Call and pay ${call} online. Shantha Rao calls you at that time. The WhatsApp number is for messages only, not calls.</p></details>
  <details><summary>Is it a video call?</summary><p>No. Every call and session is a voice call, so you can rest, sit or lie down wherever you are comfortable.</p></details>
  <details><summary>What happens on the first call?</summary><p>Shantha listens to what is going on and suggests a pathway that may suit you: Release, Understand or Rewire. There is no healing on this call, and no pressure to book more.</p></details>
  <details><summary>Is this medical treatment?</summary><p>No. Karmic coaching and Pranic Healing® are complementary. They do not diagnose, treat or cure any illness. Please keep seeing your doctor and never stop or change prescribed treatment.</p></details>
  <details><summary>Can you tell me what will happen?</summary><p>No. Shantha does not predict health, death, pregnancy, exams, court cases, money or whether someone will come back. Readings are for reflection and guidance.</p></details>
  <details><summary>What if it isn't right for me?</summary><p>If Shantha feels a session isn't the right fit, the ${call} is refunded. Packages never expire, and unused sessions are refunded at the package rate.</p></details>
  <details><summary>Which languages?</summary><p>English or Hindi, whichever you are comfortable in.</p></details>
</div></section>

<section class="end"><div class="wrap" style="max-width:720px">
  <p class="eyebrow">One small step</p>
  <h2>You have read this far <em>for a reason.</em></h2>
  <p style="color:var(--soft)">Fifteen minutes, by phone, with someone who listens. That is all the first step is.</p>
  <a class="btn" href="${book()}" rel="noopener">Book your Karmic Clarity Call · ${call}</a>
  <p class="under">Monday to Saturday, 2 to 7 pm India time · adults (18+) · no follow-up sales calls</p>
</div></section>
</main>
<footer><div class="wrap">
  <b>Disha Dira</b><p style="margin:.3em 0 1.2em">Karmic Coaching with Shantha Rao · Bengaluru, India</p>
  <p>WhatsApp (messages only): <a href="https://wa.me/${WA()}" rel="noopener">+91 63661 99009</a> · <a href="https://disha-dira.com/privacy.html" rel="noopener">Privacy</a> · <a href="https://disha-dira.com" rel="noopener">disha-dira.com</a></p>
  <p style="margin-top:1.2em">Disha Dira offers karmic coaching, readings and Pranic Healing® for reflection and well-being. It is not medical, psychological, legal or financial advice, and it does not diagnose, treat or cure any condition. Readings are for reflection and guidance, not prediction. For adults (18+). In a crisis, call Tele-MANAS on 14416.</p>
  <p>Disha Dira is a sole proprietorship of Shantha Rao, registered under Udyam (UDYAM-KR-03-0768587).</p>
</div></footer>
<div class="dock"><img class="face" src="/coach/shantha-face.webp" alt="" width="44" height="44"><span><b>Karmic Clarity Call</b><br>15 min · ${call}</span><a class="btn small" href="${book()}" rel="noopener">Book on WhatsApp</a></div>
</body></html>`;
}

export const coach = new Hono<{ Bindings: Env }>();
coach.use("*", async (c, next) => {
  await next();
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (!c.res.headers.has("Content-Security-Policy")) c.res.headers.set("Content-Security-Policy", COACH_CSP);
});
coach.get("/", async (c) => {
  const audio = await welcomeAudio(c.env);
  c.header("Cache-Control", "public, max-age=300");
  if (audio) c.header("Content-Security-Policy", `${COACH_CSP}; media-src ${new URL(audio).origin}`); // her recording, from the website
  return c.html(coachHtml(audio));
});
coach.get("/fonts/:file", (c) => {
  const body = FONT_FILES[c.req.param("file") ?? ""];
  if (!body) return c.text("Not found", 404);
  return new Response(body, { headers: { "Content-Type": "font/woff2", "Cache-Control": "public, max-age=31536000, immutable" } });
});
coach.get("/lotus.png", () => new Response(WEB_FILES["icon-192.png"], { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=604800" } }));
coach.get("/shantha.webp", () => new Response(photo, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=604800" } }));
coach.get("/shantha.jpg", () => new Response(photoJpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=604800" } }));
coach.get("/shantha-face.webp", () => new Response(face, { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=604800" } }));
