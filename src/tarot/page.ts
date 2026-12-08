// Ticket 57: the tarot game's one page and its script. Night sky to dawn: deep indigo while you shuffle, warming to rose and gold as a card
// turns over. Cormorant Garamond for names and titles, Jost for reading (the console's own self-hosted fonts). The script is plain browser
// JavaScript with no libraries; every word that came from a person (their note) is set as text, never as HTML. People who ask their phone
// for less motion get no shuffle or flip animations; a tap skips any animation.

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const FONTS = [
  ["Jost", "jost-latin-400.woff2", 400],
  ["Jost", "jost-latin-500.woff2", 500],
  ["Cormorant Garamond", "cormorant-garamond-latin-500.woff2", 500],
  ["Cormorant Garamond", "cormorant-garamond-latin-600.woff2", 600],
] as const;
const FONT_CSS = FONTS.map(([f, file, w]) => `@font-face{font-family:"${f}";font-weight:${w};font-display:swap;src:url(/tarot/fonts/${file}) format("woff2")}`).join("");

const CSS = `${FONT_CSS}
:root{--night:#120f26;--night2:#1d1740;--violet:#3a2c6b;--gold:#d9b56c;--gold2:#f0d79b;--rose:#e9a7a0;--ivory:#f5eee1;--mist:#b9b0cf;--line:rgba(217,181,108,.35);--card-w:min(27vw,120px)}
*{box-sizing:border-box;margin:0;padding:0}
html{font-size:16px}html.big{font-size:18.5px}
html,body{min-height:100%;background:var(--night);color:var(--ivory);font-family:Jost,system-ui,sans-serif;font-size:1rem;line-height:1.5;-webkit-tap-highlight-color:transparent}
body{background:radial-gradient(120% 60% at 50% -10%,#3b2a6e 0%,rgba(58,44,107,0) 60%),radial-gradient(90% 50% at 50% 110%,#4a2340 0%,rgba(74,35,64,0) 60%),var(--night);background-attachment:fixed;transition:background .9s}
body.dawn{background:radial-gradient(120% 60% at 50% -10%,#6b3a5e 0%,rgba(107,58,94,0) 60%),radial-gradient(90% 60% at 50% 110%,#a65d4f 0%,rgba(166,93,79,0) 65%),#24163a;background-attachment:fixed}
.stars{position:fixed;inset:0;pointer-events:none;opacity:.55;z-index:0}
main{position:relative;z-index:1;max-width:560px;margin:0 auto;padding:calc(14px + env(safe-area-inset-top)) 16px calc(56px + env(safe-area-inset-bottom))}
h1,h2,h3,.serif{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;letter-spacing:.01em}
h1{font-size:2.2rem;line-height:1.1}h2{font-size:1.7rem;line-height:1.15;margin-bottom:6px}h3{font-size:1.3rem}
.muted{color:var(--mist)}.small{font-size:.85rem}.center{text-align:center}
.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin-bottom:18px}.top .chips{margin-left:auto}
.brand{display:flex;align-items:center;gap:10px}.brand b{font-family:"Cormorant Garamond",serif;font-size:1.25rem;font-weight:600;color:var(--gold2)}
.chips{display:flex;gap:8px;flex-wrap:wrap}
.chip{border:1px solid var(--line);border-radius:999px;padding:3px 11px;font-size:.82rem;color:var(--gold2);background:rgba(217,181,108,.07)}
.hero{text-align:center;margin:10px 0 22px}.hero p{margin-top:6px}
.moon{display:inline-flex;align-items:center;gap:8px;margin-bottom:10px;color:var(--mist);font-size:.9rem}
.moon i{width:18px;height:18px;border-radius:50%;display:inline-block;box-shadow:inset 0 0 0 1px var(--gold)}
.tile{display:block;width:100%;text-align:left;border:1px solid var(--line);border-radius:18px;padding:18px 44px 18px 18px;margin:12px 0;background:linear-gradient(160deg,rgba(255,255,255,.06),rgba(255,255,255,.015));color:inherit;font:inherit;cursor:pointer;position:relative;overflow:hidden}
.tile:hover,.tile:focus-visible{border-color:var(--gold);outline:none}
.tile h3{color:var(--gold2)}.tile .go{position:absolute;right:18px;top:50%;transform:translateY(-50%);font-size:1.4rem;color:var(--gold)}
.tile.done{opacity:.92}.tile .row{display:flex;gap:14px;align-items:center}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:999px;padding:13px 22px;font:500 1rem Jost,sans-serif;cursor:pointer;background:linear-gradient(180deg,var(--gold2),var(--gold));color:#2a1d0c;text-decoration:none;min-height:48px}
.btn.ghost{background:transparent;color:var(--gold2);border:1px solid var(--line)}
.btn:focus-visible{outline:2px solid var(--ivory);outline-offset:3px}
.bar{position:sticky;top:0;z-index:4;display:flex;align-items:center;gap:12px;margin:calc(-14px - env(safe-area-inset-top)) -16px 16px;padding:calc(8px + env(safe-area-inset-top)) 16px 8px;background:rgba(18,15,38,.86);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-bottom:1px solid rgba(217,181,108,.18)}
.bar .title{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:1.15rem;color:var(--gold2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.back{display:inline-flex;align-items:center;gap:6px;min-height:48px;min-width:48px;padding:8px 18px 8px 12px;border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.07);color:var(--ivory);font:500 1rem Jost,sans-serif;cursor:pointer;flex:none}
.back b{font-size:1.5rem;line-height:1;color:var(--gold2);font-weight:400}.back:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.list button{display:block;width:100%;text-align:left;padding:14px 16px;margin:8px 0;border-radius:14px;border:1px solid var(--line);background:rgba(255,255,255,.04);color:inherit;font:inherit;cursor:pointer}
.list button:hover,.list button:focus-visible{border-color:var(--gold);outline:none}
.stage{min-height:62vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:18px}
.breath{width:150px;height:150px;border-radius:50%;border:1px solid var(--gold);display:grid;place-items:center;animation:breathe 6s ease-in-out infinite;background:radial-gradient(circle,rgba(217,181,108,.18),rgba(217,181,108,0) 70%)}
@keyframes breathe{0%,100%{transform:scale(.75)}50%{transform:scale(1.08)}}
.card{width:var(--card-w);aspect-ratio:.575;border-radius:10px;position:relative;transform-style:preserve-3d;transition:transform .95s cubic-bezier(.2,.7,.2,1)}
.card .face,.card .backside{position:absolute;inset:0;border-radius:10px;backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.card .face{transform:rotateY(180deg);background:#f3e9d2;box-shadow:0 10px 30px rgba(0,0,0,.45),0 0 0 1px rgba(217,181,108,.6)}
.card .face img{width:100%;height:100%;object-fit:cover;display:block}
.card.rev .face img{transform:rotate(180deg)}
.card.flipped{transform:rotateY(180deg)}
.backside{background:radial-gradient(circle at 50% 50%,#3a2c6b 0%,#1b1438 70%);box-shadow:0 8px 22px rgba(0,0,0,.5),inset 0 0 0 1px var(--gold),inset 0 0 0 5px #1b1438,inset 0 0 0 6px rgba(217,181,108,.6)}
.backside svg{position:absolute;inset:18% 14%;width:72%;height:64%}
.deck{position:relative;width:var(--card-w);aspect-ratio:.575;cursor:pointer;border:0;background:none}
.deck .card{position:absolute;inset:0}
.deck.riffle .card:nth-child(odd){animation:riffL 1.1s ease-in-out}.deck.riffle .card:nth-child(even){animation:riffR 1.1s ease-in-out}
@keyframes riffL{0%,100%{transform:none}35%{transform:translateX(-60%) rotate(-8deg)}60%{transform:translateX(-10%) rotate(-2deg)}}
@keyframes riffR{0%,100%{transform:none}35%{transform:translateX(60%) rotate(8deg)}60%{transform:translateX(10%) rotate(2deg)}}
.piles{display:flex;gap:18px;justify-content:center}
.piles button{border:0;background:none;cursor:pointer;padding:0;--card-w:min(22vw,92px)}
.piles button:hover .backside,.piles button:focus-visible .backside{box-shadow:0 0 0 2px var(--gold2),0 0 24px rgba(240,215,155,.5)}
.fan{position:relative;width:100%;max-width:400px;height:272px;margin:8px auto 4px}
.fan button{position:absolute;top:0;border:0;background:none;padding:0;cursor:pointer;--card-w:50px;transform-origin:50% 100%;transition:transform .35s ease}
.fan button.chosen{z-index:5}
.fan button .card{transition:transform .35s ease,filter .35s}
.fan button.chosen .card{transform:translateY(-14px) scale(1.06);filter:drop-shadow(0 0 12px rgba(240,215,155,.85))}
.fan button:focus-visible .backside{box-shadow:0 0 0 2px var(--ivory)}
.slots{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}
.slot{display:flex;flex-direction:column;align-items:center;gap:8px}
.slot .pos{font-size:.78rem;letter-spacing:.12em;text-transform:uppercase;color:var(--gold2)}
.reading{margin-top:22px}
.rcard{display:grid;grid-template-columns:auto 1fr;gap:16px;padding:18px 0;border-top:1px solid var(--line)}
.rcard .card{--card-w:min(26vw,104px)}
.rcard .pos{font-size:.75rem;letter-spacing:.14em;text-transform:uppercase;color:var(--gold2)}
.rcard h3{margin:2px 0 4px}.rcard .kw{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px}
.rcard .kw span{font-size:.78rem;border:1px solid var(--line);border-radius:999px;padding:1px 9px;color:var(--mist)}
.rcard .theme{margin-top:6px;color:var(--gold2)}.rcard .ask{margin-top:8px;font-family:"Cormorant Garamond",serif;font-size:1.15rem;font-style:italic;color:var(--rose)}
.summary{border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:18px 0;background:rgba(217,181,108,.06)}
.summary h3{color:var(--gold2);margin-bottom:6px}.summary p+p{margin-top:6px}
textarea{width:100%;min-height:90px;border-radius:14px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--ivory);font:inherit;padding:12px}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}
.note{font-size:.82rem;color:var(--mist);text-align:center;margin-top:28px}
.grid{display:grid;grid-template-columns:repeat(13,1fr);gap:3px;margin-top:10px}
.grid button{padding:0;cursor:pointer;color:inherit;font:inherit}.grid button:focus-visible{outline:2px solid var(--gold)}
.grid div,.grid button{aspect-ratio:.575;border-radius:3px;border:1px solid rgba(217,181,108,.22);background:rgba(255,255,255,.03);overflow:hidden}
.grid img{width:100%;height:100%;object-fit:cover;display:block}
.jitem{display:flex;gap:12px;align-items:center;padding:12px 0;border-top:1px solid var(--line);cursor:pointer;background:none;border-left:0;border-right:0;border-bottom:0;width:100%;color:inherit;font:inherit;text-align:left}
.jitem img{width:34px;border-radius:4px}
.toast{position:fixed;left:50%;bottom:calc(22px + env(safe-area-inset-bottom));transform:translateX(-50%);background:#2b2150;border:1px solid var(--line);padding:10px 16px;border-radius:999px;font-size:.9rem;z-index:5}
.again{display:block;margin:-4px 0 10px auto;background:none;border:0;color:var(--gold2);font:500 .88rem Jost,sans-serif;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.summary.today{background:linear-gradient(160deg,rgba(233,167,160,.12),rgba(217,181,108,.06))}
.summary.for-you{border-color:var(--rose);background:rgba(233,167,160,.08)}.summary.for-you h3{color:var(--rose)}
details.art{border:1px solid var(--line);border-radius:16px;padding:12px 16px;margin:10px 0;background:rgba(255,255,255,.03)}
details.art summary{cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:baseline;gap:10px}
details.art summary::-webkit-details-marker{display:none}
.art-name{font-size:1.25rem;color:var(--gold2)}
.art-item{padding:10px 0;border-top:1px solid rgba(217,181,108,.18)}.art-item:first-of-type{margin-top:8px}
.art-label{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--mist)}.art-value{font-size:1.3rem;color:var(--ivory)}
.form{display:flex;flex-direction:column;gap:14px;margin-top:14px}
.field{display:flex;flex-direction:column;gap:6px}.field span{font-weight:500}
.field input,.field select{width:100%;min-height:48px;border-radius:12px;border:1px solid var(--line);background:rgba(255,255,255,.06);color:var(--ivory);font:inherit;padding:10px 12px;color-scheme:dark}
.field input:focus,.field select:focus,textarea:focus{outline:2px solid var(--gold);outline-offset:1px}
.check{display:flex;gap:10px;align-items:flex-start;font-size:.92rem}.check input{width:22px;height:22px;margin-top:2px;accent-color:var(--gold)}
.err{color:var(--rose);min-height:1.2em}
.table{position:relative;margin:0 auto}
.tslot{position:absolute;display:flex;flex-direction:column;align-items:center}
.tslot .pos{display:block;height:30px;font-size:.62rem;line-height:1.15;letter-spacing:.08em;text-transform:uppercase;color:var(--gold2);text-align:center;overflow:hidden}
.tslot .tcard{display:flex;align-items:center;justify-content:center}
.tslot.cross{z-index:2}.tslot.cross .tcard{transform:rotate(90deg)}
.ghost-card{width:var(--card-w);aspect-ratio:.575;border-radius:2px;border:1px solid var(--gold);background:rgba(217,181,108,.15)}
.mini{width:96px;display:flex;justify-content:center;flex:none}
.stage-table{display:flex;justify-content:center;margin:16px 0 6px}
.summary.story{border-color:var(--gold);background:linear-gradient(160deg,rgba(217,181,108,.14),rgba(233,167,160,.08))}
.summary.story h3{display:inline-block;margin-right:8px}
.story-text p{font-size:1.06rem;line-height:1.65}.story-text p+p{margin-top:10px}
.listen{float:right;min-height:40px;padding:8px 16px;font-size:.95rem;margin:-4px 0 8px 8px}
.listen[disabled]{opacity:.5}
.shimmer{animation:shim 1.6s ease-in-out infinite}@keyframes shim{50%{opacity:.45}}
.theme-card{border:1px solid var(--line);border-radius:20px;padding:16px;margin:14px 0;background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.015))}
.theme-card .head{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.theme-card h3{color:var(--gold2)}
.msg{display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:center;margin:12px 0;width:100%;padding:10px;border-radius:14px;border:1px solid rgba(217,181,108,.2);background:rgba(0,0,0,.14);color:inherit;font:inherit;text-align:left;cursor:pointer}
.msg .card{--card-w:58px}.msg .lbl{font-size:.72rem;letter-spacing:.14em;text-transform:uppercase;color:var(--rose)}.msg .nm{font-family:"Cormorant Garamond",serif;font-size:1.15rem;font-weight:600}
.chip.free{color:#b9e3c6;border-color:rgba(185,227,198,.4);background:rgba(185,227,198,.07)}.chip.lock{color:var(--mist)}
.section{margin-top:28px}
.price-card{border:1px solid var(--gold);border-radius:22px;padding:22px;margin:18px 0 10px;background:linear-gradient(160deg,rgba(217,181,108,.12),rgba(255,255,255,.02));box-shadow:0 20px 50px -30px rgba(217,181,108,.5)}
.price-card .pp{margin-bottom:6px}.price-card .amt{font-family:"Cormorant Garamond",serif;font-size:2.6rem;font-weight:600;color:var(--gold2)}.price-card .per{color:var(--mist)}
.price-card .btn{width:100%;margin-top:10px}
button.chip{font:inherit;font-size:.82rem;cursor:pointer}
.coach-tile{display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:center;text-align:left;margin-top:18px}
.lotus{width:46px;height:46px;border-radius:50%;background:url(/tarot/web/shantha-face.webp) center/cover;box-shadow:0 0 0 1px var(--gold),0 0 24px rgba(217,181,108,.25)}
.lotus.big{width:120px;height:120px;margin:6px auto 14px;box-shadow:0 0 0 2px var(--gold),0 0 40px rgba(217,181,108,.35)}
.coach-hero{text-align:center;margin:8px 0 18px}.coach-hero h1{margin:4px 0 8px}.eyebrow{font-size:.75rem;letter-spacing:.18em;text-transform:uppercase;color:var(--rose);margin:0}
.coach-quote{margin:18px 4px;padding:18px 20px;border-left:2px solid var(--gold);background:rgba(255,255,255,.04);border-radius:0 16px 16px 0}
.coach-quote p{font-family:"Cormorant Garamond",serif;font-size:1.3rem;font-style:italic;line-height:1.4;margin:0 0 8px}.coach-quote cite{color:var(--mist);font-style:normal;font-size:.85rem}
.ticks{list-style:none;padding:0;margin:8px 0 0}.ticks li{position:relative;padding:6px 0 6px 26px}.ticks li:before{content:"✦";position:absolute;left:2px;color:var(--gold2)}
.steps{padding-left:20px;margin:8px 0 0}.steps li{margin:8px 0}
.plans{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:18px 0 8px}.plan{display:flex;flex-direction:column;gap:4px;align-items:flex-start;padding:16px;border-radius:18px;border:1px solid var(--line);background:rgba(255,255,255,.05);color:var(--ivory);font:inherit;text-align:left;cursor:pointer;min-height:48px}
.plan .pl{font-family:"Cormorant Garamond",serif;font-size:1.2rem;font-weight:600;color:var(--gold2)}.plan .pr{font-size:1.5rem;font-weight:500}.plan.best{border-color:var(--gold);box-shadow:0 0 0 1px var(--gold) inset,0 10px 30px rgba(217,181,108,.15)}.danger{color:var(--rose)!important;border-color:rgba(233,167,160,.45)!important}
.breath.sm{width:46px;height:46px;margin:6px auto}
details.more{border:1px solid var(--line);border-radius:14px;padding:10px 14px;background:rgba(255,255,255,.03)}details.more summary{cursor:pointer;color:var(--gold2)}details.more[open] summary{margin-bottom:12px}details.more .field{margin-top:12px}
.reasons{display:flex;flex-direction:column;gap:8px;margin:12px 0}.reasons button.on{border-color:var(--gold);background:rgba(217,181,108,.14)}
.nudge{border-color:var(--gold);background:linear-gradient(160deg,rgba(217,181,108,.12),rgba(233,167,160,.06))}
ol.promises{padding-left:1.3rem;margin:14px 0;display:flex;flex-direction:column;gap:10px}ol.promises li{line-height:1.5}
.grid.learn{grid-template-columns:repeat(4,1fr)}button.row{display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;margin:10px 0;padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:rgba(255,255,255,.03);color:inherit;font:inherit;cursor:pointer}
@media print{body *{visibility:hidden}.cert,.cert *{visibility:visible}.cert{position:absolute;left:0;top:0;right:0;color:#000;background:#fff}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

const BACK_SVG = `<svg viewBox="0 0 100 140" aria-hidden="true" fill="none" stroke="#d9b56c" stroke-width="1.2"><circle cx="50" cy="70" r="30"/><circle cx="50" cy="70" r="22" stroke-opacity=".5"/><path d="M50 30v80M10 70h80M22 42l56 56M78 42l-56 56" stroke-opacity=".35"/><path d="M50 52c6 6 6 14 0 22-6-8-6-16 0-22zM50 74c8-2 14 2 16 8-8 2-14 0-16-8zM50 74c-8-2-14 2-16 8 8 2 14 0 16-8z" fill="#d9b56c" fill-opacity=".18"/><circle cx="50" cy="70" r="2" fill="#f0d79b"/></svg>`;

// Ticket 105: `after` (PAY_AFTER on): the Talk to Shantha screen says the first call is paid after it.
export function pageHtml(waDigits: string, pin = false, origin = "", welcome = false, after = false, today = false): string {
  const og = /^https:\/\/[a-z0-9.-]+$/.test(origin) ? origin : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Disha Dira Tarot</title><meta name="theme-color" content="#120f26"><meta name="robots" content="noindex">
<meta name="description" content="A daily tarot ritual for calm moments. A reflection tool, not advice or prediction.">
<link rel="manifest" href="/tarot/manifest.webmanifest"><link rel="apple-touch-icon" href="/tarot/web/apple-touch-icon.png"><link rel="icon" type="image/png" sizes="192x192" href="/tarot/web/icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Tarot">
<meta property="og:type" content="website"><meta property="og:site_name" content="Disha Dira"><meta property="og:title" content="Disha Dira Tarot">
<meta property="og:description" content="Calm daily tarot: your card, numerology and birth stars, in plain words.">${og ? `<meta property="og:url" content="${og}/tarot"><meta property="og:image" content="${og}/tarot/web/preview.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : ""}<meta name="twitter:card" content="summary_large_image">
<style>${CSS}</style></head><body>
<canvas class="stars" id="stars" aria-hidden="true"></canvas>
<main id="app" aria-live="polite"><div class="stage"><p class="muted">Shuffling the stars…</p></div></main>
<template id="back">${BACK_SVG}</template>
<script src="/tarot/app.js" data-wa="${esc(waDigits)}" data-pin="${pin ? "1" : ""}" data-welcome="${welcome ? "1" : ""}" data-after="${after ? "1" : ""}" data-today="${today ? "1" : ""}" defer></script>
</body></html>`;
}

// The browser script. Plain ES2019, no template literals (it lives inside one), so a reader can follow it top to bottom.
export const APP_JS = String.raw`(function () {
"use strict";
var WA = document.currentScript.getAttribute("data-wa");
var PIN = document.currentScript.getAttribute("data-pin") === "1";
var WELCOME = document.currentScript.getAttribute("data-welcome") === "1"; // ticket 82: Amma's recorded welcome, once it is added
var TODAY = document.currentScript.getAttribute("data-today") === "1"; // ticket 107: /tarot/today has a card today (TAROT_CHANNEL)
var AFTER = document.currentScript.getAttribute("data-after") === "1"; // ticket 105: the first call is paid after it (PAY_AFTER)
var app = document.getElementById("app");
var BACK = document.getElementById("back").innerHTML;
var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var S = { data: null, kind: null, theme: null, spread: null, qi: null, own: null, picks: [], count: 0 };

function el(tag, attrs, kids) {
  var n = document.createElement(tag);
  if (attrs) for (var k in attrs) {
    if (k === "text") n.textContent = attrs[k];
    else if (k === "html") n.innerHTML = attrs[k];
    else if (k === "on") for (var e in attrs.on) n.addEventListener(e, attrs.on[e]);
    else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
  }
  (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
  return n;
}
function clear() { ON_HOME = false; stopVoice(); if (S.data && !HOMING) setBack(function () { showHome(); }); else GOBACK = null; app.innerHTML = ""; window.scrollTo(0, 0); }
// Ticket 65: the phone's own back button (and the browser's) goes back inside the game instead of leaving it. Every screen but home
// keeps one history entry; going back pops it and runs that screen's back step (home, if it has none).
var GOBACK = null, IGNORE_POP = false, HOMING = false; // GOBACK: what the back button does (BACK is the card back's picture)
function setBack(fn) { GOBACK = fn; if (!(history.state && history.state.dd)) history.pushState({ dd: 1 }, ""); }
function clearBack() { GOBACK = null; if (history.state && history.state.dd) { IGNORE_POP = true; history.back(); } }
window.addEventListener("popstate", function () {
  if (IGNORE_POP) { IGNORE_POP = false; return; }
  if (GOBACK) { var f = GOBACK; GOBACK = null; f(); }
});
// A gentle tick as a card turns: the app's haptics, else the phone's vibration where the browser allows it.
function tick() {
  try {
    var H = isApp() && window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins.Haptics : null;
    if (H) H.impact({ style: "LIGHT" }).catch(function () {}); else if (navigator.vibrate) navigator.vibrate(12);
  } catch (e) {}
}
// Ticket 61: a sticky top bar with a big back button (48px, with a label) and the screen's name.
function bar(label, fn, title) {
  setBack(fn);
  return el("div", { class: "bar" }, [el("button", { class: "back", type: "button", "aria-label": "Back to " + label, on: { click: fn } }, [el("b", { "aria-hidden": "true", text: "‹" }), el("span", { text: label })]), title ? el("span", { class: "title", text: title }) : null]);
}
function twoTap(text, again, fn) {
  var armed = false;
  var b = el("button", { class: "btn ghost danger", type: "button", text: text, on: { click: function () { if (!armed) { armed = true; b.textContent = again; return; } fn(); } } });
  return b;
}
function wait(ms) { return new Promise(function (r) { setTimeout(r, REDUCED ? 0 : ms); }); }
function toast(t) { var x = el("div", { class: "toast", role: "status", text: t }); document.body.appendChild(x); setTimeout(function () { x.remove(); }, 2600); }
function waLink(text) { return "https://wa.me/" + WA + "?text=" + encodeURIComponent(text); }

// Ticket 71: the page's own script errors are reported (three per visit at most): the message, the screen and the line. No names,
// numbers or readings. A lost connection is not an error worth reporting.
var REPORTS = 0;
function netError(msg) { return /Failed to fetch|Load failed|NetworkError|network/i.test(String(msg || "")); }
function report(e, where) {
  try {
    if (REPORTS >= 3) return;
    var msg = e && e.message ? e.message : String(e || "");
    if (!msg || netError(msg)) return;
    REPORTS++;
    var t = document.querySelector(".bar .title");
    fetch("/tarot/api/oops", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      body: JSON.stringify({ msg: msg.slice(0, 200), where: (where || (t ? t.textContent : ON_HOME ? "home" : "page")).slice(0, 40), line: e && e.lineno ? e.lineno : null, app: isApp() }) }).catch(function () {});
  } catch (x) {}
}
window.addEventListener("error", function (ev) { report({ message: ev.message, lineno: ev.lineno }); });
window.addEventListener("unhandledrejection", function (ev) { report(ev.reason); });

function api(path, body) {
  var opt = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" } : { credentials: "same-origin" };
  return fetch("/tarot/api/" + path, opt).then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
}

function back() { var d = el("div", { class: "backside", html: BACK }); return d; }
// Ticket 69: a card's picture says its name to a screen reader (and "upside down" when it is).
function cardEl(id, reversed, flipped, name) {
  var c = el("div", { class: "card" + (reversed ? " rev" : "") + (flipped ? " flipped" : "") });
  c.appendChild(back());
  var f = el("div", { class: "face" });
  if (id) f.appendChild(el("img", { src: "/tarot/art/" + id + ".webp", alt: name ? name + (reversed ? ", upside down" : "") : "", loading: "lazy" }));
  c.appendChild(f);
  return c;
}

// The moon tonight, worked out on the phone (synodic month from a known new moon). Nothing is sent anywhere.
function moon() {
  var days = (Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5;
  var age = ((days % 29.530588853) + 29.530588853) % 29.530588853;
  var names = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
  var i = Math.floor((age / 29.530588853) * 8 + 0.5) % 8;
  var lit = Math.round((1 - Math.cos((age / 29.530588853) * 2 * Math.PI)) / 2 * 100);
  return { name: names[i], lit: lit, waxing: age < 14.77 };
}
function moonEl() {
  var m = moon();
  var dot = el("i");
  var p = m.lit / 100;
  dot.style.background = m.waxing
    ? "linear-gradient(90deg,#120f26 " + Math.round((1 - p) * 100) + "%,#f0d79b " + Math.round((1 - p) * 100) + "%)"
    : "linear-gradient(90deg,#f0d79b " + Math.round(p * 100) + "%,#120f26 " + Math.round(p * 100) + "%)";
  // Ticket 72: said plainly (the quarter name and percentage meant nothing to people): what the moon is doing and what it is good for.
  var line = m.name === "New moon" ? "New moon · a time for fresh intentions"
    : m.name === "Full moon" ? "Full moon · a time to see things clearly"
    : m.waxing ? "Growing moon · a time to build and begin"
    : "Waning moon · a time to rest and let go";
  return el("div", { class: "moon", title: "The moon tonight, from your phone's clock" }, [dot, line]);
}
function greeting() { var h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; }

function stars() {
  var c = document.getElementById("stars"); var dpr = window.devicePixelRatio || 1;
  c.width = innerWidth * dpr; c.height = innerHeight * dpr; c.style.width = innerWidth + "px"; c.style.height = innerHeight + "px";
  var x = c.getContext("2d"); var seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (var i = 0; i < 90; i++) { x.fillStyle = "rgba(245,238,225," + (0.2 + rnd() * 0.6) + ")"; x.beginPath(); x.arc(rnd() * c.width, rnd() * c.height * 0.8, (rnd() * 1.1 + 0.2) * dpr, 0, 7); x.fill(); }
}

function header() {
  var d = S.data;
  return el("div", { class: "top" }, [
    el("div", { class: "brand" }, [el("b", { text: "Disha Dira Tarot" })]),
    el("div", { class: "chips" }, [
      // Ticket 72: chips that say what they count, with a line of explanation on a tap.
      d.streak < 1 ? null : el("button", { class: "chip", type: "button", text: "✦ " + d.streak + (d.streak === 1 ? " day in a row" : " days in a row"), on: { click: function () { toast(d.streak === 1 ? "You opened your cards today. Come back tomorrow to make it two days in a row." : "You have opened your cards " + d.streak + " days in a row."); } } }),
      el("button", { class: "chip", type: "button", text: d.seen.length + " of 78 cards", on: { click: function () { toast("You have met " + d.seen.length + " of the 78 tarot cards. Each new card you draw joins your collection."); } } }),
    ]),
  ]);
}
function footer() {
  return el("div", { class: "note" }, [el("p", { text: "A reflection tool for calm moments. Not advice or prediction." }),
    el("div", { style: "display:flex;gap:14px;justify-content:center;flex-wrap:wrap" }, [
      el("button", { class: "again", style: "margin:6px 0 0", type: "button", text: "About Disha Dira Tarot", on: { click: showAbout } }),
      el("button", { class: "again", style: "margin:6px 0 0", type: "button", text: "Our promises", on: { click: showPromises } })])]);
}
// Ticket 85: what this is and is not, who is behind it, the rules it keeps, your data, and how to reach a person.
function showAbout() {
  clear(); document.body.classList.remove("dawn");
  app.appendChild(bar(S.data ? "Home" : "Back", function () { if (S.data) showHome(); else showLogin(false); }, "About"));
  app.appendChild(el("div", { class: "coach-hero" }, [el("div", { class: "lotus big", "aria-hidden": "true" }), el("h1", { text: "Disha Dira Tarot" }),
    el("p", { class: "muted", text: "A quiet minute with the cards, from Disha Dira, a karmic coaching practice in Bengaluru." })]));
  app.appendChild(el("div", { class: "summary" }, [el("h3", { text: "What it is" }), el("ul", { class: "ticks" }, [
    el("li", { text: "A daily card and your own questions, explained in plain, kind words, with your numbers and stars woven in." }),
    el("li", { text: "A mirror for reflection: something to notice and a small step to take, never a verdict." }),
  ])]));
  app.appendChild(el("div", { class: "summary" }, [el("h3", { text: "What it will never do" }), el("ul", { class: "ticks" }, [
    el("li", { text: "Predict health, illness, death, pregnancy, exams, court cases or exact dates, or say whether someone will come back." }),
    el("li", { text: "Talk about curses, black magic or the evil eye, or sell a remedy for them." }),
    el("li", { text: "Frighten you into paying. Today's card and today's messages stay free, always." }),
    el("li", { text: "Replace a doctor, lawyer or financial adviser. If you are in crisis, call Tele-MANAS on 14416, or 112 in an emergency." }),
  ])]));
  app.appendChild(el("div", { class: "summary" }, [el("h3", { text: "Your details" }), el("p", { text: "Only for your readings. Never sold, never used for adverts. You can delete your history, your details or your whole account at any time, in Your details." })]));
  app.appendChild(el("div", { class: "summary" }, [el("h3", { text: "Talk to a person" }), el("p", { text: "Message us on WhatsApp, Monday to Saturday; we reply within one working day. Or write to dishadirahealing@gmail.com." }),
    el("div", { class: "actions" }, [el("a", { class: "btn ghost", href: waLink("Hello, a question about Disha Dira Tarot"), rel: "noopener", text: "Message us on WhatsApp" })])]));
  app.appendChild(el("p", { class: "note", text: "For adults 18 and over. A reflection tool for calm moments. Not advice or prediction." }));
}

function showLogin(old) {
  clearBack();
  clear();
  var s = el("div", { class: "stage" });
  // Ticket 82: a real face first (the coach's photo, no name here), and one line that says what this is.
  s.appendChild(el("div", { class: "lotus big", role: "img", "aria-label": "Your reader" }));
  s.appendChild(el("h1", { text: "Disha Dira Tarot" }));
  s.appendChild(el("p", { class: "muted", text: old ? "That link has already been used or has expired. Log in again below." : "A quiet minute with the cards, just for you. Your card each day, your own questions, in plain, kind words." }));
  if (WELCOME && !old) s.appendChild(welcomeBtn());
  var status = el("p", { class: "small muted", role: "status", text: "WhatsApp opens with a short code typed in. Send it, come back here, and you are in. No password needed." });
  var go = el("button", { class: "btn", type: "button", text: "Continue with WhatsApp" });
  go.onclick = function () { codeLogin(status, go); };
  s.appendChild(go); s.appendChild(status);
  if (TODAY && !old) s.appendChild(el("a", { class: "again", style: "display:block;margin:4px auto 0;text-align:center", href: "/tarot/today", text: "See today's card first" })); // ticket 107
  if (PIN) s.appendChild(el("button", { class: "again", style: "margin:0 auto", type: "button", text: "Tester login", on: { click: function () { pinForm(s); } } }));
  app.appendChild(s); app.appendChild(footer());
  var saved = null; try { saved = JSON.parse(sessionStorage.getItem("ddCode") || "null"); } catch (e) {}
  if (saved && saved.code) pollCode(saved, status, go);
}
// Ticket 82: a short welcome in the reader's own voice (shown only once the recording is added to the Worker).
function welcomeBtn() {
  var a = null;
  var b = el("button", { class: "btn ghost", type: "button", text: "▶ Hear a short welcome", on: { click: function () {
    if (a && !a.paused) { a.pause(); b.textContent = "▶ Hear a short welcome"; return; }
    a = a || new Audio("/tarot/web/welcome.mp3"); a.onended = function () { b.textContent = "▶ Hear a short welcome"; };
    var p = a.play(); if (p && p.catch) p.catch(function () {}); b.textContent = "❚❚ Pause";
  } } });
  return b;
}
// Ticket 61: testers (test only) log in with their number and the test PIN.
function pinForm(s) {
  if (s.querySelector(".pinform")) return;
  var phone = el("input", { type: "tel", inputmode: "tel", autocomplete: "tel", placeholder: "Your number, e.g. 98xxxxxxxx", maxlength: "20" });
  var pin = el("input", { type: "password", inputmode: "numeric", autocomplete: "off", placeholder: "PIN", maxlength: "20" });
  var err = el("p", { class: "err", role: "alert" });
  var f = el("form", { class: "form pinform", style: "width:100%;max-width:320px" }, [el("label", { class: "field" }, [el("span", { text: "Tester number" }), phone]), el("label", { class: "field" }, [el("span", { text: "PIN" }), pin]), err, el("button", { class: "btn", type: "submit", text: "Log in" })]);
  f.addEventListener("submit", function (e) {
    e.preventDefault(); err.textContent = "";
    api("tester-login", { phone: phone.value, pin: pin.value }).then(function (r) {
      if (r.ok) { load(); return; }
      err.textContent = r.error === "wait" ? "Too many tries. Please wait 15 minutes." : "That number and PIN do not match a tester.";
    }).catch(function () { err.textContent = "No connection. Please try again."; });
  });
  s.appendChild(f); phone.focus();
}
// Ticket 60: log in by sending "TAROT <code>" on WhatsApp; this page (or the app) waits for the bot to see it.
function codeLogin(status, go) {
  go.setAttribute("disabled", "");
  api("code/start", {}).then(function (r) {
    if (!r.code) { go.removeAttribute("disabled"); status.textContent = "Too many people are logging in right now. Please try again in a minute."; return; }
    try { sessionStorage.setItem("ddCode", JSON.stringify({ code: r.code, secret: r.secret, at: Date.now() })); } catch (e) {}
    window.open(r.wa, "_blank");
    pollCode(r, status, go);
  }).catch(function () { go.removeAttribute("disabled"); status.textContent = "No connection. Please try again."; });
}
function pollCode(r, status, go) {
  status.textContent = "Waiting for your message with the code " + r.code + "… Send it in WhatsApp, then come back here.";
  go.textContent = "Open WhatsApp again";
  go.removeAttribute("disabled");
  go.onclick = function () { window.open("https://wa.me/" + WA + "?text=" + encodeURIComponent("TAROT " + r.code), "_blank"); };
  var tries = 0;
  (function tick() {
    api("code/poll", { code: r.code, secret: r.secret }).then(function (p) {
      if (p.ok) { try { sessionStorage.removeItem("ddCode"); } catch (e) {} load(); return; }
      if (p.expired || ++tries > 240) { try { sessionStorage.removeItem("ddCode"); } catch (e) {} showLogin(false); return; }
      setTimeout(tick, 2500);
    }).catch(function () { setTimeout(tick, 5000); });
  })();
}

// Ticket 60: in the Android app, a daily reminder from the phone itself (no message is sent by us). Off until the person turns it on.
function isApp() { return /DishaDiraApp/.test(navigator.userAgent) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); }
function notes() { return isApp() && window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins.LocalNotifications || null : null; }
function reminderBox() {
  var LN = notes(); if (!LN) return null;
  var saved = null; try { saved = localStorage.getItem("ddReminder"); } catch (e) {}
  var time = el("input", { type: "time", value: saved || "07:30", "aria-label": "Reminder time" });
  var state = el("p", { class: "small muted", text: saved ? "On, every day at " + saved + "." : "Off." });
  var on = el("button", { class: "btn ghost", type: "button", text: saved ? "Change time" : "Turn on", on: { click: function () {
    LN.requestPermissions().then(function (p) {
      if (p.display !== "granted") { state.textContent = "Please allow notifications for Disha Dira Tarot in your phone's settings."; return; }
      var hm = time.value.split(":");
      return LN.cancel({ notifications: [{ id: 1 }] }).catch(function () {}).then(function () {
        return LN.schedule({ notifications: [{ id: 1, title: "Your card is waiting", body: "Take a breath and draw today's card.", schedule: { on: { hour: Number(hm[0]), minute: Number(hm[1]) } } }] });
      }).then(function () { try { localStorage.setItem("ddReminder", time.value); } catch (e) {} state.textContent = "On, every day at " + time.value + "."; off.style.display = ""; });
    }).catch(function () { state.textContent = "Could not set the reminder."; });
  } } });
  var off = el("button", { class: "btn ghost", type: "button", text: "Turn off", style: saved ? "" : "display:none", on: { click: function () {
    LN.cancel({ notifications: [{ id: 1 }] }).catch(function () {}); try { localStorage.removeItem("ddReminder"); } catch (e) {}
    state.textContent = "Off."; off.style.display = "none";
  } } });
  return el("div", { class: "summary" }, [el("h3", { text: "Daily reminder" }), el("p", { class: "small", text: "A gentle note from your phone once a day. Nothing is sent to us." }), el("label", { class: "field" }, [el("span", { text: "Time" }), time]), el("div", { class: "actions" }, [on, off]), state]);
}

// What a person may read in a theme right now, in words.
function accessLine(k) {
  var a = S.data.access ? S.data.access[k] : "free";
  if (a === "tester") return "Tester: as many readings as you like.";
  if (a === "pass") return "Your pass is active until " + S.data.pass.endsAt.slice(0, 10) + ".";
  if (a === "free") return "Your first reading in this theme is free.";
  return "Your free reading here is used. Today's message stays free every day.";
}
function themeCard(k) {
  var t = S.data.themes[k], m = S.data.messages ? S.data.messages[k] : null, a = S.data.access ? S.data.access[k] : "free";
  var chip = { tester: ["chip", "Tester"], pass: ["chip", "Pass active"], free: ["chip free", "1 free reading"], locked: ["chip lock", "With the plan"] }[a];
  var card = el("div", { class: "theme-card" }, [el("div", { class: "head" }, [el("h3", { text: t.label }), el("span", { class: chip[0], text: chip[1] })]), el("p", { class: "muted small", text: t.blurb })]);
  if (m) {
    var ce = cardEl(m.id, m.reversed, true, m.name);
    card.appendChild(el("button", { class: "msg", type: "button", "aria-label": "Today's message: " + m.name, on: { click: function () { showMessage(k); } } }, [ce, el("div", {}, [
      el("div", { class: "lbl", text: "Today's message" }), el("div", { class: "nm", text: m.name + (m.reversed ? " (upside down)" : "") }), el("p", { class: "small", text: m.theme }),
    ])]));
  }
  card.appendChild(el("div", { class: "actions", style: "margin:4px 0 0" }, [el("button", { class: a === "locked" ? "btn ghost" : "btn", type: "button", text: a === "locked" ? "See the plan" : "Ask the cards", on: { click: function () {
    S.theme = k; if (a === "locked") showPasses(k); else showSpreads();
  } } })]));
  return card;
}
// Today's message in one theme, opened up: the card, what it says for this theme, and a question to sit with.
function showMessage(k) {
  var m = S.data.messages[k], t = S.data.themes[k];
  clear(); document.body.classList.add("dawn");
  app.appendChild(bar("Home", showHome, "Today's message"));
  var ce = cardEl(m.id, m.reversed, true, m.name); ce.style.setProperty("--card-w", "min(52vw,220px)");
  app.appendChild(el("div", { class: "stage", style: "min-height:auto;margin:8px 0 18px" }, [ce]));
  app.appendChild(el("p", { class: "center muted small", text: t.label }));
  app.appendChild(el("h2", { class: "center", text: m.name + (m.reversed ? " (upside down)" : "") }));
  var kw = el("div", { class: "chips", style: "justify-content:center;margin:8px 0 14px" }); m.keywords.forEach(function (w) { kw.appendChild(el("span", { class: "chip", text: w })); });
  app.appendChild(kw);
  app.appendChild(el("div", { class: "summary story" }, [el("h3", { text: "Today, for " + t.label.toLowerCase() }), el("p", { text: m.theme }), el("p", { class: "muted", text: m.meaning }), el("p", { class: "serif", style: "font-size:1.2rem;font-style:italic;color:var(--rose)", text: m.ask })]));
  app.appendChild(el("div", { class: "actions", style: "justify-content:center" }, [el("button", { class: "btn", text: "Ask the cards", on: { click: function () { S.theme = k; if (S.data.access[k] === "locked") showPasses(k); else showSpreads(); } } })]));
  app.appendChild(footer());
}
// Ticket 61/62: after the free reading in a theme, a pass. On the website (TAROT_PASSES on) the plans and a Razorpay payment; inside the
// app no prices and no buying (the stores require their own billing): a pass bought on the website works in the app too.
// Ticket 74: the one paid plan, ₹111 every 30 days by autopay until the person cancels. Said plainly before paying (price, 30 days,
// renews until cancelled, how to cancel); cancelling is one button here and in Your details; access lasts to the end of what is paid.
// Ticket 88: a renewal that did not go through, said calmly with what happens next and what they can do. Never alarming.
function troubleBox(sub) {
  if (!sub || !sub.trouble) return null;
  if (sub.trouble === "retrying") return el("div", { class: "summary" }, [el("h3", { text: "Your last renewal didn't go through" }),
    el("p", { text: "Your bank or UPI app will be asked again over the next few days. Please check that autopay is still on there and the account has money. Until it goes through, the themes wait; today's card stays free." }),
    el("p", { class: "small muted" }, ["Something not right? ", el("a", { href: waLink("My tarot plan renewal did not go through"), rel: "noopener", style: "color:var(--gold2)", text: "Message us on WhatsApp" }), "."])]);
  return el("div", { class: "summary" }, [el("h3", { text: "Autopay has stopped" }),
    el("p", { text: "The last payments didn't go through, so autopay stopped. Nothing more will be charged." + (sub.state === "none" ? " If you'd like to keep going, you can start the plan again below." : "") })]);
}
function showPasses(k) {
  clear(); document.body.classList.remove("dawn");
  var d = S.data, t = k ? d.themes[k] : null, sub = d.sub || { state: "none" }, P = d.plan || { on: false, rupees: 111, days: 30 };
  app.appendChild(bar("Home", showHome, "Your plan"));
  var err = el("p", { class: "err", role: "alert" });
  var trouble = troubleBox(sub); if (trouble) app.appendChild(trouble);
  if (sub.state === "running") {
    app.appendChild(el("h2", { text: "Your plan" }));
    app.appendChild(el("div", { class: "summary" }, [el("h3", { text: "Every theme, every spread" }), el("p", { text: "Renews on " + niceDate(sub.until) + " for ₹" + P.rupees + ", by autopay. Cancel any time; you keep everything until the end of the 30 days you have paid for." })]));
    if (d.planReadings !== null && d.planReadings !== undefined) app.appendChild(el("p", { class: "muted", text: "Since your plan began: " + d.planReadings + (d.planReadings === 1 ? " reading" : " readings") + ", and " + d.seen.length + " of the 78 cards met." }));
    app.appendChild(el("div", { class: "actions" }, [cancelBtn(err)])); app.appendChild(err);
  } else if (sub.state === "ending") {
    app.appendChild(el("h2", { text: "Your plan" }));
    app.appendChild(el("div", { class: "summary" }, [el("h3", { text: "Ends on " + niceDate(sub.until) }), el("p", { text: "Autopay is off: nothing more will be charged. Every theme stays open until then." + (sub.trouble === "stopped" ? " After that you can start the plan again here, if you like." : "") })]));
  } else {
    app.appendChild(el("h2", { text: "Unlimited readings" }));
    app.appendChild(el("p", { class: "muted", text: (t ? "Your free reading in " + t.label + " is used. " : "") + "One simple plan opens every theme and every spread." }));
    if (P.on) {
      app.appendChild(el("div", { class: "price-card" }, [
        el("div", { class: "pp" }, [el("span", { class: "amt", text: "₹" + P.rupees }), el("span", { class: "per", text: " every " + P.days + " days" })]),
        // Ticket 83: what you get first (outcomes, in three lines), then the terms, all before the button.
        el("p", { class: "eyebrow", style: "margin-top:10px", text: "What you get" }),
        el("ul", { class: "ticks" }, [
          el("li", { text: "Every theme and every spread, as often as you like" }),
          el("li", { text: "Each reading explained for you in plain words, and read aloud" }),
          el("li", { text: "Your journal and your collection of the 78 cards keep growing" }),
        ]),
        el("p", { class: "eyebrow", style: "margin-top:12px", text: "The terms, plainly" }),
        el("ul", { class: "ticks small" }, [
          el("li", { text: "Renews automatically every " + P.days + " days until you cancel" }),
          el("li", { text: "Cancel any time here, in one tap; you keep what you have paid for" }),
          el("li", { text: "Your bank or UPI app tells you before each renewal, and we remind you here too" }),
          el("li", { text: "Changed your mind? Within 3 days of your first payment, message us for a full refund" }),
          el("li", { text: "Today's card and today's messages stay free, always" }),
        ]),
        el("button", { class: "btn", type: "button", text: sub.state === "waiting" ? "Continue to payment" : "Start for ₹" + P.rupees, on: { click: function () { startPlan(err); } } }),
        el("button", { class: "btn ghost", type: "button", style: "width:100%;margin-top:10px", text: "Not now", on: { click: showHome } }),
        sub.state === "waiting" ? el("button", { class: "again", type: "button", text: "I have paid: check now", on: { click: checkPlan } }) : null,
      ]));
      app.appendChild(err);
      app.appendChild(el("p", { class: "small muted", text: "You set up autopay on Razorpay's secure page (UPI Autopay or a card) and come back here." }));
      app.appendChild(el("p", { class: "small muted" }, ["Questions about a payment? ", el("a", { href: waLink("A question about my tarot plan"), rel: "noopener", style: "color:var(--gold2)", text: "Message us on WhatsApp" }), "; we reply within one working day."]));
      seen("plan_screen");
    } else {
      app.appendChild(el("div", { class: "summary" }, [el("h3", { text: isApp() ? "Opens soon in the app" : "Opens soon" }), el("p", { text: "Until then, today's card and today's message in each theme stay free, every day." })]));
    }
  }
  app.appendChild(coachBox());
  app.appendChild(footer());
}
function cancelBtn(err) {
  return twoTap("Cancel autopay", "Tap again to cancel autopay", function () {
    api("sub/cancel", {}).then(function (r) {
      if (!r.ok) { err.textContent = "Could not cancel just now. Please try again, or message us on WhatsApp and we will cancel it for you."; return; }
      load(true).then(function () { showCancelled(); });
    }).catch(function () { err.textContent = "No connection. Please try again."; });
  });
}
// Ticket 83: after cancelling, a kind goodbye and one optional question (four choices and room for their own words). Skipping is fine.
function showCancelled() {
  clear(); document.body.classList.remove("dawn");
  var sub = S.data.sub || {};
  app.appendChild(bar("Home", showHome, "Your plan"));
  app.appendChild(el("h2", { text: "Autopay is cancelled" }));
  app.appendChild(el("p", { text: "Nothing more will be charged." + (sub.until ? " Every theme stays open until " + niceDate(sub.until) + "." : "") + " Today's card stays free, and you can come back any time." }));
  app.appendChild(el("h3", { class: "section", text: "If you'd like to tell us: what would have made it better?" }));
  var chosen = null, box = el("div", { class: "reasons list" });
  [["price", "It costs too much for me"], ["unused", "I didn't use it enough"], ["fit", "The readings didn't feel right for me"], ["other", "Something else"]].forEach(function (o) {
    var b = el("button", { type: "button", text: o[1], "aria-pressed": "false", on: { click: function () {
      chosen = o[0]; Array.prototype.forEach.call(box.children, function (x) { x.classList.remove("on"); x.setAttribute("aria-pressed", "false"); }); b.classList.add("on"); b.setAttribute("aria-pressed", "true");
    } } });
    box.appendChild(b);
  });
  var words = el("textarea", { "aria-label": "In your own words (optional)", maxlength: "200", placeholder: "In your own words, if you like (optional)" });
  app.appendChild(box); app.appendChild(words);
  app.appendChild(el("div", { class: "actions" }, [
    el("button", { class: "btn", type: "button", text: "Send", on: { click: function () {
      if (!chosen) { showHome(); return; }
      api("sub/reason", { reason: chosen, words: words.value }).catch(function () {}).then(function () { showHome(); toast("Thank you. That helps us."); });
    } } }),
    el("button", { class: "btn ghost", type: "button", text: "Skip", on: { click: showHome } }),
  ]));
  app.appendChild(footer());
}
// Ticket 83: the plan having been shown, counted once a day per phone (no names), for the owner's numbers.
function seen(what) {
  var k = "ddSeen:" + what, d = istToday();
  try { if (localStorage.getItem(k) === d) return; localStorage.setItem(k, d); } catch (e) {}
  api("seen", { what: what }).catch(function () {});
}
// Ticket 88: in the Android app only, once ever, after readings on three different days: a gentle ask for a Play review. Never on first
// open, never twice, never beside the plan card.
var PLAY_URL = "https://play.google.com/store/apps/details?id=com.dishadira.tarot";
function reviewAsk() {
  if (!isApp() || !/Android/.test(navigator.userAgent)) return null;
  var days = {}; (S.data.journal || []).forEach(function (j) { days[j.day] = 1; });
  if (Object.keys(days).length < 3) return null;
  try { if (localStorage.getItem("ddRate")) return null; localStorage.setItem("ddRate", istToday()); } catch (e) { return null; }
  var card = el("div", { class: "summary" }, [el("h3", { text: "Is this helping you?" }),
    el("p", { text: "If these quiet minutes help, a short review on Google Play helps others find a calm, honest tarot app. Thank you." })]);
  card.appendChild(el("div", { class: "actions" }, [
    el("a", { class: "btn", href: PLAY_URL, target: "_blank", rel: "noopener", text: "Write a review" }),
    el("button", { class: "btn ghost", type: "button", text: "Not now", on: { click: function () { card.remove(); } } }),
  ]));
  return card;
}
// Ticket 83: after a person's free reading in a theme, once a day at most and only straight after the reading, a gentle card: what the
// plan is, its price and its terms in one line, and a plain "Not now".
function planNudge(r) {
  var d = S.data, P = d.plan || {};
  if (!P.on || d.tester || !d.access || r.kind !== "spread" || d.access[r.theme] !== "locked") return null;
  if (d.sub && d.sub.state !== "none" && d.sub.state !== "waiting") return null;
  try { if (localStorage.getItem("ddAsk") === istToday()) return null; localStorage.setItem("ddAsk", istToday()); } catch (e) {}
  var t = d.themes[r.theme];
  var card = el("div", { class: "summary nudge" }, [
    el("h3", { text: "Would you like to keep going?" }),
    el("p", { text: "That was your free reading in " + t.label + ". With the plan, every theme and every spread stays open, as often as you like: ₹" + P.rupees + " every " + P.days + " days. It renews by itself, and you can cancel in one tap." }),
  ]);
  card.appendChild(el("div", { class: "actions" }, [
    el("button", { class: "btn", type: "button", text: "See the plan", on: { click: function () { showPasses(r.theme); } } }),
    el("button", { class: "btn ghost", type: "button", text: "Not now", on: { click: function () { card.remove(); } } }),
  ]));
  seen("plan_card");
  return card;
}
function startPlan(err) {
  err.textContent = "";
  api("sub/start", {}).then(function (r) {
    if (r.ok && /^https:\/\//.test(r.url)) { try { sessionStorage.setItem("ddSub", "1"); } catch (e) {} location.href = r.url; return; }
    if (r.error === "running") { load(true).then(function () { showPasses(null); }); return; }
    err.textContent = r.error === "limit" ? "Too many tries today. Please try again tomorrow, or message us on WhatsApp." : "The payment page did not open. Please try again in a minute.";
  }).catch(function () { err.textContent = "No connection. Please try again."; });
}
// Back from Razorpay's page (the person switches back to this tab or app): ask whether the plan has started.
function checkPlan() {
  return api("sub/check", {}).then(function (v) {
    if (v.state === "running") {
      try { sessionStorage.removeItem("ddSub"); } catch (e) {}
      return load(true).then(function () { showThanks(v.until); });
    }
    if (v.state === "none") { try { sessionStorage.removeItem("ddSub"); } catch (e) {} }
  }).catch(function () {});
}
// Ticket 83: the first minute after paying: a warm welcome in, what is open now, and when it renews.
function showThanks(until) {
  clearBack(); clear(); document.body.classList.add("dawn");
  var P = S.data.plan || { rupees: 111, days: 30 };
  app.appendChild(el("div", { class: "stage" }, [
    el("div", { class: "lotus big", "aria-hidden": "true" }),
    el("h1", { text: "Welcome in" }),
    el("p", { text: "Every theme and every spread is open for you now. Ask what is on your heart, as often as you like." }),
    el("p", { class: "small muted", text: "Your plan renews on " + niceDate(until) + " for ₹" + P.rupees + ". We remind you a few days before, and you can cancel in Your plan at any time." }),
    el("p", { class: "serif", style: "font-size:1.2rem;font-style:italic;color:var(--rose)", text: "Thank you for trusting us with your quiet minutes." }),
    el("button", { class: "btn", type: "button", text: "Open my cards", on: { click: showHome } }),
  ]));
}
document.addEventListener("visibilitychange", function () {
  var waiting = false; try { waiting = sessionStorage.getItem("ddSub") === "1"; } catch (e) {}
  if (document.visibilityState === "visible" && waiting && S.data) checkPlan();
});
// Ticket 69: a pass's end, said plainly; on its last two days the words say so, once, without pressing.
function passLine(endsAt) {
  var sub = S.data && S.data.sub;
  if (sub && sub.state === "running") return "Your plan: renews on " + niceDate(sub.until);
  var left = (Date.parse(endsAt) - Date.now()) / 864e5;
  if (left <= 1) return "Your pass ends today, " + niceTime(endsAt);
  if (left <= 2) return "Your pass ends tomorrow, " + niceTime(endsAt);
  return "Your pass: active until " + niceDate(endsAt);
}
function niceTime(isoText) {
  try { return new Date(isoText).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }); } catch (e) { return ""; }
}
// Ticket 69: the day in India (the game's day), to notice when it turns while the page stays open.
function istToday() {
  var d = new Date(Date.now() + 330 * 60000);
  return d.toISOString().slice(0, 10);
}
var ON_HOME = false;
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState !== "visible" || !S.data || !S.data.day || S.data.day === istToday()) return;
  // A new day: fresh card, fresh messages. Home is redrawn at once; any other screen picks it up on the way home.
  load(true).then(function () { if (ON_HOME) showHome(); });
});
function niceDate(isoText) {
  try { return new Date(isoText).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }); } catch (e) { return isoText.slice(0, 10); }
}
function buy(p, err) {
  err.textContent = "";
  api("pass/buy", { plan: p.id }).then(function (r) {
    if (r.ok && /^https:\/\//.test(r.url)) { try { sessionStorage.setItem("ddPaid", r.link); } catch (e) {} location.href = r.url; return; }
    err.textContent = r.error === "limit" ? "Too many tries today. Please try again tomorrow, or message us on WhatsApp." : "The payment page did not open. Please try again in a minute.";
  }).catch(function () { err.textContent = "No connection. Please try again."; });
}
// Back from Razorpay: ask a few times whether the payment has come through.
function afterPay(link) {
  clear(); app.appendChild(el("div", { class: "stage" }, [el("p", { class: "muted shimmer", text: "Checking your payment…" })]));
  var tries = 0;
  (function ask() {
    api("pass/check", { link: link }).then(function (r) {
      if (r.state === "paid") { try { sessionStorage.removeItem("ddPaid"); } catch (e) {} return load(true).then(function () { showHome(); toast("Your pass is active until " + niceDate(S.data.pass.endsAt) + "."); }); }
      if (r.state === "waiting" && ++tries < 8) return setTimeout(ask, 2500);
      load(true).then(function () { showHome(); toast(r.state === "failed" ? "The payment did not go through. Nothing was charged for the pass." : "Your payment is still on its way. Your pass appears here as soon as it arrives."); });
    }).catch(function () { load(); });
  })();
}
function deleteHistoryBtn() {
  return twoTap("Delete my history", "Tap again to delete all readings", function () {
    api("history/delete", {}).then(function (r) { toast(r.ok ? "Your readings and notes are deleted." : "Could not delete. Please try again."); load(); });
  });
}

function showHome() {
  HOMING = true; stopVoice(); clear(); HOMING = false; clearBack(); ON_HOME = true; document.body.classList.remove("dawn");
  var d = S.data, ins = d.insights;
  app.appendChild(header());
  app.appendChild(el("div", { class: "hero" }, [moonEl(), el("h1", { text: greeting() + (ins && ins.firstName ? ", " + ins.firstName : "") }), el("p", { class: "muted", text: "Take a breath. What would you like to look at today?" })]));
  if (ins) {
    var box = el("div", { class: "summary today" }, [el("h3", { text: "Today for you" })]);
    ins.today.forEach(function (l) { box.appendChild(el("p", { text: l })); });
    app.appendChild(box);
  }
  var daily = d.today.daily;
  app.appendChild(el("button", { class: "tile" + (daily ? " done" : ""), on: { click: function () { daily ? showReading(daily) : beginDaily(); } } }, [
    el("div", { class: "row" }, [
      daily ? (function () { var c = cardEl(daily.cards[0].id, daily.cards[0].reversed, true, daily.cards[0].name); c.style.setProperty("--card-w", "52px"); return c; })() : null,
      el("div", {}, [el("h3", { text: daily ? "Today's card: " + daily.cards[0].name : "Today's card" }), el("p", { class: "muted small", text: daily ? "Tap to read it again." : "One card to carry through your day." })]),
    ]),
    el("span", { class: "go", text: "›" }),
  ]));
  if (daily && d.tester) app.appendChild(el("button", { class: "again", text: "Draw another card (tester)", on: { click: beginDaily } }));
  app.appendChild(coachBox()); // ticket 107: the person behind the cards, near the top, once
  // Ticket 61: the three themes live on the home screen, each with today's message (one free card a day) and its own reading.
  app.appendChild(el("h2", { class: "section", text: "Your themes today" }));
  app.appendChild(el("p", { class: "muted small", text: "A free message in each theme, every day. Tap a theme to ask your own question." }));
  Object.keys(d.themes).forEach(function (k) { app.appendChild(themeCard(k)); });
  // Ticket 88: a failed renewal, on home too, with the way to the plan.
  if (d.sub && d.sub.trouble) { var tb = troubleBox(d.sub); tb.appendChild(el("button", { class: "again", style: "margin:6px 0 0", type: "button", text: d.sub.state === "none" ? "See the plan" : "Your plan", on: { click: function () { showPasses(null); } } })); app.appendChild(tb); }
  // Ticket 83: three days before a renewal, said calmly on home, with the way to manage it.
  if (d.sub && d.sub.state === "running" && d.sub.until && Date.parse(d.sub.until) - Date.now() < 3 * 864e5) {
    app.appendChild(el("div", { class: "summary" }, [el("p", { text: "Your plan renews on " + niceDate(d.sub.until) + " for ₹" + d.plan.rupees + ". Nothing to do if you'd like to keep it." }),
      el("button", { class: "again", style: "margin:6px 0 0", type: "button", text: "Manage or cancel", on: { click: function () { showPasses(null); } } })]));
  }
  if (d.pass || (d.plan && d.plan.on)) app.appendChild(el("button", { class: "again", type: "button", text: d.pass ? passLine(d.pass.endsAt) : "Unlimited readings: ₹" + d.plan.rupees + " / " + d.plan.days + " days", on: { click: function () { showPasses(null); } } }));
  var sp = d.today.spread;
  if (sp) app.appendChild(el("button", { class: "tile done", on: { click: function () { showReading(sp); } } }, [
    el("h3", { text: "Your latest reading" }), el("p", { class: "muted small", text: sp.question + " · " + sp.spread }), el("span", { class: "go", text: "›" }),
  ]));
  if (ins) {
    app.appendChild(el("h2", { text: "Your numbers and signs", style: "margin-top:26px" })); // ticket 107: folded, tap to open
    app.appendChild(el("p", { class: "muted small", text: "Worked out from your birth details. They shape how your readings are explained, never which cards appear." }));
    ins.arts.forEach(function (a, i) {
      var det = el("details", { class: "art" }, [el("summary", {}, [el("span", { class: "serif art-name", text: a.art }), el("span", { class: "small muted", text: a.items.map(function (x) { return x.value; }).slice(0, 2).join(" · ") })])]);
      a.items.forEach(function (x) {
        det.appendChild(el("div", { class: "art-item" }, [el("div", { class: "art-label", text: x.label }), el("div", { class: "art-value serif", text: x.value }), el("p", { class: "small", text: x.text })]));
      });
      if (a.note) det.appendChild(el("p", { class: "small muted", text: a.note }));
      det.appendChild(el("p", { class: "small muted", text: "Method: " + a.method }));
      app.appendChild(det);
    });
    app.appendChild(el("div", { class: "actions" }, [el("button", { class: "btn ghost", text: "Edit my details", on: { click: function () { showProfileForm(d.profile); } } })]));
  }
  var rb = reminderBox(); if (rb) app.appendChild(rb);
  var wk = weekBox(); if (wk) app.appendChild(wk);
  if (d.journal.length) {
    app.appendChild(el("h2", { text: "Your journal", style: "margin-top:26px" }));
    app.appendChild(el("p", { class: "muted small", text: "Your readings from the last 7 days." }));
    var delWrap = el("div", { class: "actions" });
    d.journal.forEach(function (j) {
      var c = j.cards[0];
      app.appendChild(el("button", { class: "jitem", on: { click: function () { showReading(j); } } }, [
        el("img", { src: "/tarot/art/" + c.id + ".webp", alt: "", style: c.reversed ? "transform:rotate(180deg)" : null }),
        el("div", {}, [el("div", { text: (j.kind === "daily" ? "Daily card: " + c.name : j.question) }), el("div", { class: "small muted", text: j.day + (j.kind === "daily" ? "" : " · " + j.spread) + (j.note ? " · has your note" : "") })]),
      ]));
    });
    delWrap.appendChild(deleteHistoryBtn());
    app.appendChild(delWrap);
  }
  // Ticket 90: learning the cards, one tap from the collection.
  app.appendChild(el("div", { class: "summary" }, [el("h3", { text: "Learn the cards" }), el("p", { class: "small", text: "Short lessons and a quick quiz, so the cards start to speak to you on their own." }),
    el("button", { class: "again", style: "margin:6px 0 0", type: "button", text: "Start learning", on: { click: showLearn } })]));
  app.appendChild(el("h2", { text: "Your collection", style: "margin-top:26px" }));
  app.appendChild(el("p", { class: "muted small", text: d.seen.length + " of 78 cards found. Each card you draw joins your deck." }));
  var g = el("div", { class: "grid" }); var seen = {}; d.seen.forEach(function (x) { seen[x] = 1; });
  // Ticket 84: a found card opens: its name, what it means and the question it asks.
  allIds().forEach(function (id) {
    if (!seen[id]) { g.appendChild(el("div", { title: "Not found yet" })); return; }
    g.appendChild(el("button", { type: "button", "aria-label": "Open a card from your collection", on: { click: function () { showCard(id); } } }, [el("img", { src: "/tarot/art/" + id + ".webp", alt: "", loading: "lazy" })]));
  });
  app.appendChild(g);
  app.appendChild(el("div", { class: "actions", style: "justify-content:center;margin-top:26px" }, [el("button", { class: "btn ghost", on: { click: logout }, text: "Log out" })]));
  app.appendChild(footer());
}
function showCard(id) {
  clear(); document.body.classList.add("dawn");
  app.appendChild(bar("Home", showHome, "Your collection"));
  var holder = el("div", { class: "stage", style: "min-height:auto;margin:8px 0 18px" }, [el("div", { class: "breath sm", "aria-hidden": "true" })]);
  app.appendChild(holder);
  api("card/" + id).then(function (r) {
    if (!r.ok) { showHome(); return; }
    var c = r.card; holder.innerHTML = "";
    var ce = cardEl(c.id, false, true, c.name); ce.style.setProperty("--card-w", "min(52vw,220px)"); holder.appendChild(ce);
    app.appendChild(el("h2", { class: "center", text: c.name }));
    var kw = el("div", { class: "chips", style: "justify-content:center;margin:8px 0 14px" }); c.keywords.forEach(function (w) { kw.appendChild(el("span", { class: "chip", text: w })); });
    app.appendChild(kw);
    app.appendChild(el("div", { class: "summary story" }, [el("p", { text: c.meaning }), el("p", { class: "muted", text: "Upside down: " + c.reversed }), el("p", { class: "serif", style: "font-size:1.2rem;font-style:italic;color:var(--rose)", text: c.ask })]));
    app.appendChild(footer());
  }).catch(function () { toast("No connection. Please try again."); });
}
// Ticket 90: "Learn the cards": six short lessons through all 78 cards, a quiz that brings back what you missed (spaced review on the
// server), and a certificate once the 22 great cards are known. Plain words only: "the great cards" and "families", never jargon.
var LESSONS = [
  { title: "The great cards, part 1", ids: ["m00", "m01", "m02", "m03", "m04", "m05", "m06", "m07"], intro: "The 22 great cards tell one long story: a traveller, the Fool, sets out and meets each lesson of life in turn. These first eight are the start of the journey: a beginning, will, inner knowing, care, structure, tradition, choice and drive." },
  { title: "The great cards, part 2", ids: ["m08", "m09", "m10", "m11", "m12", "m13", "m14"], intro: "The middle of the journey turns inward: quiet strength, time alone, the turning of life, fairness, letting go, endings that make room, and finding balance." },
  { title: "The great cards, part 3", ids: ["m15", "m16", "m17", "m18", "m19", "m20", "m21"], intro: "The last of the great cards face the hardest and the brightest things: what binds us, sudden change, hope, dreams and fears, joy, awakening, and becoming whole." },
  { title: "Wands and Cups", suits: ["wands", "cups"], intro: "The 56 everyday cards come in four families. Wands are fire: energy, drive and what you want to do. Cups are water: feelings and the people close to you. Each family counts from one, a beginning, to ten, a cycle complete." },
  { title: "Swords and Pentacles", suits: ["swords", "pentacles"], intro: "Swords are air: thoughts, words and decisions. Pentacles are earth: work, the body and everyday life. Watch how the same numbers repeat their story in each family." },
  { title: "The people cards", court: true, intro: "Each family has four people: the Page, who is learning; the Knight, who is on the move; the Queen, who cares and knows herself; and the King, who leads. They can be people in your life, or sides of you." },
];
var L = null;
function lessonCards(lesson) {
  return L.cards.filter(function (c) {
    if (lesson.ids) return lesson.ids.indexOf(c.id) >= 0;
    if (lesson.court) return c.suit && c.rank >= 11;
    return c.suit && lesson.suits.indexOf(c.suit) >= 0 && c.rank <= 10;
  });
}
function known(id) { var p = L.progress[id]; return !!p && p.box >= 2; }
function learnImg(id, w) { return el("img", { src: "/tarot/art/" + id + ".webp", alt: "", loading: "lazy", style: "width:" + (w || 96) + "px;border-radius:10px;display:block;margin:0 auto" }); }
function showLearn() {
  clear(); document.body.classList.remove("dawn");
  app.appendChild(bar("Home", showHome, "Learn the cards"));
  var holder = el("div", {}, [el("div", { class: "breath sm", "aria-hidden": "true" })]); app.appendChild(holder);
  api("learn").then(function (r) {
    if (!r.ok) { showHome(); return; }
    L = r; holder.innerHTML = "";
    var nKnown = L.cards.filter(function (c) { return known(c.id); }).length;
    var due = L.cards.filter(function (c) { var p = L.progress[c.id]; return p && p.due <= L.today; });
    holder.appendChild(el("h1", { text: "Learn the cards" }));
    holder.appendChild(el("p", { class: "muted", text: "Cards you know: " + nKnown + " of 78. A few minutes a day is plenty." }));
    if (due.length) holder.appendChild(el("div", { class: "summary nudge" }, [el("h3", { text: due.length + (due.length === 1 ? " card" : " cards") + " to review today" }),
      el("button", { class: "btn", type: "button", text: "Review now", on: { click: function () { quiz(due.slice(0, 10), null); } } })]));
    var majors = L.cards.filter(function (c) { return !c.suit; });
    if (majors.every(function (c) { return known(c.id); })) holder.appendChild(el("div", { class: "summary" }, [el("h3", { text: "You know the 22 great cards" }),
      el("button", { class: "btn ghost", type: "button", text: "See your certificate", on: { click: showCertificate } })]));
    LESSONS.forEach(function (lesson, i) {
      var cs = lessonCards(lesson), k = cs.filter(function (c) { return known(c.id); }).length;
      holder.appendChild(el("button", { class: "row", type: "button", on: { click: function () { showLesson(i); } } }, [
        el("span", {}, [el("strong", { text: (i + 1) + ". " + lesson.title }), el("br"), el("span", { class: "muted small", text: k + " of " + cs.length + " known" })]),
        el("span", { "aria-hidden": "true", text: "›" })]));
    });
    holder.appendChild(footer());
  }).catch(function () { toast("No connection. Please try again."); });
}
function showLesson(i) {
  var lesson = LESSONS[i], cs = lessonCards(lesson);
  clear(); document.body.classList.remove("dawn");
  app.appendChild(bar("Lessons", showLearn, lesson.title));
  app.appendChild(el("h2", { text: lesson.title }));
  app.appendChild(el("p", { text: lesson.intro }));
  app.appendChild(el("p", { class: "muted small", text: "Tap a card to read it. When you're ready, take the quiz." }));
  var g = el("div", { class: "grid learn" });
  cs.forEach(function (c) { g.appendChild(el("button", { type: "button", "aria-label": c.name, on: { click: function () { showLearnCard(c, i); } } }, [el("img", { src: "/tarot/art/" + c.id + ".webp", alt: "", loading: "lazy" })])); });
  app.appendChild(g);
  app.appendChild(el("div", { class: "actions" }, [el("button", { class: "btn", type: "button", text: "Quiz me on these", on: { click: function () { quiz(shuffleArr(cs.slice()).slice(0, 5), i); } } })]));
}
function showLearnCard(c, i) {
  clear(); document.body.classList.add("dawn");
  app.appendChild(bar(LESSONS[i].title, function () { showLesson(i); }, c.name));
  app.appendChild(learnImg(c.id, 180));
  app.appendChild(el("h2", { class: "center", text: c.name }));
  var kw = el("div", { class: "chips", style: "justify-content:center;margin:8px 0 14px" }); c.keywords.forEach(function (w) { kw.appendChild(el("span", { class: "chip", text: w })); });
  app.appendChild(kw);
  app.appendChild(el("div", { class: "summary story" }, [el("p", { text: c.meaning }), el("p", { class: "muted", text: "Upside down: " + c.reversed }), el("p", { class: "serif", style: "font-size:1.2rem;font-style:italic;color:var(--rose)", text: c.ask })]));
}
function shuffleArr(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
// One question at a time: the card's picture, and four sets of words; one is the card's own.
function quiz(cards, lessonIdx) {
  var q = 0, right = 0;
  function ask() {
    clear(); document.body.classList.remove("dawn");
    app.appendChild(bar("Lessons", showLearn, "Quiz " + (q + 1) + " of " + cards.length));
    var c = cards[q];
    var others = shuffleArr(L.cards.filter(function (x) { return x.id !== c.id && (!!x.suit === !!c.suit); })).slice(0, 3);
    var opts = shuffleArr([c].concat(others));
    app.appendChild(learnImg(c.id, 150));
    app.appendChild(el("p", { class: "serif center", style: "font-size:1.3rem;margin-top:12px", text: "Which words belong to this card?" }));
    var list = el("div", { class: "reasons list" }), fb = el("div", { "aria-live": "polite" });
    opts.forEach(function (o) {
      list.appendChild(el("button", { type: "button", text: o.keywords.join(", "), on: { click: function () {
        if (list.dataset.done) return; list.dataset.done = "1";
        var ok = o.id === c.id; if (ok) right++;
        Array.prototype.forEach.call(list.children, function (b, k) { if (opts[k].id === c.id) b.classList.add("on"); });
        api("learn", { id: c.id, right: ok }).then(function (r) { if (r.ok) L.progress[c.id] = r.row; }).catch(function () {});
        fb.appendChild(el("p", { text: (ok ? "Yes. " : "Not quite: this is " + c.name + ". ") + c.meaning }));
        fb.appendChild(el("button", { class: "btn", type: "button", text: q + 1 < cards.length ? "Next" : "See how you did", on: { click: function () { q++; if (q < cards.length) ask(); else end(); } } }));
        if (ok) tick();
      } } }));
    });
    app.appendChild(list); app.appendChild(fb);
  }
  function end() {
    clear();
    app.appendChild(el("div", { class: "stage" }, [el("div", { class: "lotus big", "aria-hidden": "true" }), el("h2", { text: right + " of " + cards.length }),
      el("p", { text: right === cards.length ? "Lovely. These cards are becoming yours." : "Good practice. The ones you missed will come back for review, gently." }),
      el("div", { class: "actions" }, [
        lessonIdx !== null ? el("button", { class: "btn ghost", type: "button", text: "Back to the lesson", on: { click: function () { showLesson(lessonIdx); } } }) : null,
        el("button", { class: "btn", type: "button", text: "All lessons", on: { click: showLearn } })])]));
  }
  ask();
}
// A certificate to keep or print once the 22 great cards are known (box 2 or more for each).
function showCertificate() {
  clear(); document.body.classList.add("dawn");
  var name = S.data && S.data.profile && S.data.profile.name ? S.data.profile.name : "";
  app.appendChild(bar("Lessons", showLearn, "Certificate"));
  app.appendChild(el("div", { class: "summary cert", style: "text-align:center;padding:28px 18px;border-color:var(--gold)" }, [
    el("div", { class: "lotus", "aria-hidden": "true", style: "margin:0 auto 10px" }),
    el("p", { class: "eyebrow", text: "Disha Dira Tarot · Learn the cards" }),
    el("h1", { text: name || "Well done" }),
    el("p", { text: "has learned the 22 great cards of the tarot: their words, their meanings and the questions they ask." }),
    el("p", { class: "muted small", text: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) }),
  ]));
  app.appendChild(el("div", { class: "actions" }, [el("button", { class: "btn ghost", type: "button", text: "Print or save", on: { click: function () { window.print(); } } })]));
}
// Ticket 84: the week in cards, from the person's own journal: which kind of card came most, in plain words. Shown once there are three
// or more readings in the last 7 days. Nothing is predicted; it names a pattern to notice.
var SUIT_WORDS = { m: ["the big cards", "the larger lessons in your life"], wands: ["Wands", "energy, drive and what you want to do"], cups: ["Cups", "feelings and the people close to you"], swords: ["Swords", "thoughts, words and decisions"], pentacles: ["Pentacles", "work, the body and everyday life"] };
function weekBox() {
  var j = S.data.journal || []; if (j.length < 3) return null;
  var n = {}, total = 0;
  j.forEach(function (x) { x.cards.forEach(function (c) { var k = /^m\d/.test(c.id) ? "m" : c.id.replace(/\d+$/, ""); n[k] = (n[k] || 0) + 1; total++; }); });
  var top = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0];
  if (!top || !SUIT_WORDS[top]) return null;
  return el("div", { class: "summary" }, [el("h3", { text: "Your week in cards" }),
    el("p", { text: j.length + " readings in the last 7 days. Most of your cards were " + SUIT_WORDS[top][0] + ": " + SUIT_WORDS[top][1] + "." }),
    el("p", { class: "muted small", text: "A pattern to notice, not a prediction. What has been asking for your attention here?" })]);
}
function allIds() {
  var out = []; for (var i = 0; i < 22; i++) out.push("m" + (i < 10 ? "0" : "") + i);
  ["wands", "cups", "swords", "pentacles"].forEach(function (s) { for (var n = 1; n <= 14; n++) out.push(s + (n < 10 ? "0" : "") + n); });
  return out;
}

// The first visit (and "Edit my details"): name as at birth, date of birth, birth time and place if known, and consent.
var OFFSETS = [[330, "India (IST, UTC+5:30)"], [345, "Nepal (UTC+5:45)"], [360, "Bangladesh (UTC+6)"], [300, "Pakistan, Maldives (UTC+5)"], [240, "UAE, Oman (UTC+4)"], [180, "Saudi Arabia, Qatar, Kuwait (UTC+3)"], [480, "Singapore, Malaysia (UTC+8)"], [600, "Sydney, Melbourne, standard time (UTC+10)"], [0, "UK, standard time (UTC+0)"], [60, "UK summer time, central Europe (UTC+1)"], [-300, "US East, standard time (UTC−5)"], [-240, "US East, summer time (UTC−4)"], [-480, "US West, standard time (UTC−8)"], [-420, "US West, summer time (UTC−7)"]];
function showProfileForm(p) {
  clear(); document.body.classList.remove("dawn");
  if (p) app.appendChild(bar("Home", showHome, "Your details"));
  app.appendChild(el("h2", { text: p ? "Your details" : "Welcome" }));
  app.appendChild(el("p", { class: "muted", text: p ? "We use these to read your numbers and stars, and to make each reading speak to you." : "Two things about you, once: your name and your birth date. They make each reading speak to you." }));
  var f = el("form", { class: "form", novalidate: "" });
  function field(label, input, hint) { return el("label", { class: "field" }, [el("span", { text: label }), input, hint ? el("small", { class: "muted", text: hint }) : null]); }
  var name = el("input", { name: "name", autocomplete: "name", maxlength: "80", required: "" }); name.value = p ? p.name : "";
  var dob = el("input", { name: "dob", type: "date", required: "", max: new Date(Date.now() - 18 * 365.25 * 864e5).toISOString().slice(0, 10), min: "1900-01-01" }); dob.value = p ? p.dob : "";
  var time = el("input", { name: "time", type: "time" }); time.value = p && p.birthTime ? p.birthTime : "";
  var tz = el("select", { name: "tz" });
  OFFSETS.forEach(function (o) { var op = el("option", { value: String(o[0]), text: o[1] }); if ((p ? p.tzMinutes : 330) === o[0]) op.selected = true; tz.appendChild(op); });
  var place = el("input", { name: "place", maxlength: "80", placeholder: "City, for example Bengaluru" }); place.value = p && p.birthPlace ? p.birthPlace : "";
  var email = el("input", { name: "email", type: "email", autocomplete: "email", maxlength: "120", placeholder: "you@example.com" }); email.value = p && p.email ? p.email : "";
  var consent = el("input", { type: "checkbox", name: "consent" }); if (p) consent.checked = true;
  f.appendChild(field("Your name", name, "For your name numbers the name you were given at birth works best, but any name is fine. English letters."));
  f.appendChild(field("Date of birth", dob, "For adults 18 and over. It gives your numbers and signs; the cards themselves are always shuffled fairly."));
  // Ticket 82: the first time, only name and birth date are asked; the rest waits, folded, for whoever wants it.
  var more = el("details", { class: "more" }, [el("summary", { text: "Add birth time and place (optional, makes it more exact)" })]);
  if (p) more.setAttribute("open", "");
  more.appendChild(field("Time of birth (if you know it)", time, "Leave empty if you don't know. It makes your Moon sign and birth star exact."));
  more.appendChild(field("Where you were born: time zone", tz, null));
  more.appendChild(field("Place of birth (optional)", place, null));
  more.appendChild(field("Email (optional)", email, "Only to reach you about your account. Never shared, never used for adverts."));
  f.appendChild(more);
  f.appendChild(el("label", { class: "check" }, [consent, el("span", { text: "I am 18 or older, and I agree that Disha Dira keeps these details to personalise my readings. I can delete them at any time." })]));
  var err = el("p", { class: "err", role: "alert" });
  f.appendChild(err);
  f.appendChild(el("button", { class: "btn", type: "submit", text: p ? "Save" : "See my first card" }));
  f.addEventListener("submit", function (e) {
    e.preventDefault(); err.textContent = "";
    api("profile", { name: name.value, dob: dob.value, birthTime: time.value, tzMinutes: Number(tz.value), birthPlace: place.value, email: email.value, consent: consent.checked }).then(function (r) {
      if (r.ok) { if (p) load(); else firstCard(); return; }
      err.textContent = { name: "Please write your name.", dob: "Please choose a real date of birth.", age: "Disha Dira Tarot is for adults 18 and over.", time: "Please check the birth time.", tz: "Please choose a time zone.", email: "Please check your email address, or leave it empty.", consent: "Please tick the box to agree." }[r.error] || "Something went wrong. Please try again.";
    }).catch(function () { err.textContent = "No connection. Please try again."; });
  });
  app.appendChild(f);
  if (p) {
    var sv = S.data && S.data.sub;
    if (sv && (sv.state === "running" || sv.state === "ending")) {
      var perr = el("p", { class: "err", role: "alert" });
      app.appendChild(el("h3", { class: "section", text: "Your plan" }));
      app.appendChild(el("p", { class: "muted", text: sv.state === "running" ? "₹" + S.data.plan.rupees + " every " + S.data.plan.days + " days, by autopay. Renews on " + niceDate(sv.until) + "." : "Autopay is off. Your plan ends on " + niceDate(sv.until) + "." }));
      if (sv.state === "running") { app.appendChild(el("div", { class: "actions" }, [cancelBtn(perr)])); app.appendChild(perr); }
    }
    // Ticket 85: larger text, remembered on this phone.
    var big = false; try { big = localStorage.getItem("ddBig") === "1"; } catch (e) {}
    var bigBtn = el("button", { class: "btn ghost", type: "button", "aria-pressed": big ? "true" : "false", text: big ? "Larger text: on" : "Larger text: off", on: { click: function () {
      big = !big; document.documentElement.classList.toggle("big", big); try { if (big) localStorage.setItem("ddBig", "1"); else localStorage.removeItem("ddBig"); } catch (e) {}
      bigBtn.textContent = big ? "Larger text: on" : "Larger text: off"; bigBtn.setAttribute("aria-pressed", big ? "true" : "false");
    } } });
    // Ticket 89: the ritual's sounds, on or off, remembered on this phone.
    var sndBtn = el("button", { class: "btn ghost", type: "button", "aria-pressed": SOUND_ON ? "true" : "false", text: SOUND_ON ? "Sounds: on" : "Sounds: off", on: { click: function () {
      SOUND_ON = !SOUND_ON; try { localStorage.setItem("ddSound", SOUND_ON ? "on" : "off"); } catch (e) {}
      sndBtn.textContent = SOUND_ON ? "Sounds: on" : "Sounds: off"; sndBtn.setAttribute("aria-pressed", SOUND_ON ? "true" : "false"); if (SOUND_ON) sound("bell");
    } } });
    app.appendChild(el("h3", { class: "section", text: "Reading comfort" }));
    app.appendChild(el("div", { class: "actions" }, [bigBtn, sndBtn]));
    // Ticket 91: the explanation of each reading in English or Hindi.
    var langRow = el("div", { class: "actions", role: "group", "aria-label": "Language of your readings" });
    [["en", "Readings in English"], ["hi", "रीडिंग हिंदी में"]].forEach(function (o) {
      var on = (S.data.lang || "en") === o[0];
      langRow.appendChild(el("button", { class: on ? "btn" : "btn ghost", type: "button", "aria-pressed": on ? "true" : "false", lang: o[0], text: o[1], on: { click: function () {
        api("lang", { lang: o[0] }).then(function (r) {
          if (!r.ok) { toast("Please add your details first."); return; }
          S.data.lang = r.lang; toast(r.lang === "hi" ? "अब आपकी रीडिंग का अर्थ हिंदी में आएगा।" : "Your readings will now be explained in English."); showProfileForm(S.data.profile);
        }).catch(function () { toast("No connection. Please try again."); });
      } } }));
    });
    app.appendChild(langRow);
    app.appendChild(el("h3", { class: "section", text: "Your data" }));
    var del = twoTap("Delete my account", S.data && S.data.sub && S.data.sub.state === "running" ? "Tap again: this also cancels your plan" : S.data && S.data.pass ? "Tap again: this also ends your pass" : "Tap again to delete everything", function () {
      api("account/delete", {}).then(function () { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} S.data = null; showLogin(false); toast("Your account and readings are deleted."); });
    });
    app.appendChild(el("div", { class: "actions" }, [deleteHistoryBtn(), el("button", { class: "btn ghost", text: "Delete my details", on: { click: function () { api("profile/delete", {}).then(function () { toast("Your details are deleted."); load(); }); } } }), del]));
    app.appendChild(el("p", { class: "small muted", text: "Delete my history removes your readings and notes. Delete my details removes your birth details and email. Delete my account removes everything, including your collection" + (S.data && S.data.pass ? " and the pass you have (it cannot be brought back)." : ".") }));
  }
  app.appendChild(footer());
}

// Ticket 82: straight from the welcome form into the first card of the day: the moment everything else is for.
function firstCard() {
  return load(true).then(function () { if (S.data && S.data.today && !S.data.today.daily) beginDaily(); else showHome(); });
}

// A spread laid out as it sits on the table. cards: the reading's cards, or null for an empty preview.
function layoutEl(positions, cards, maxW, labels) {
  var cols = 1, rows = 1;
  positions.forEach(function (p) { cols = Math.max(cols, p.x + 1); rows = Math.max(rows, p.y + 1); });
  var w = Math.min(labels ? 104 : 16, Math.floor(maxW / (cols * 1.12)));
  var h = Math.round(w / 0.575), lab = labels ? 30 : 0, gx = Math.round(w * 0.12), gy = Math.round(h * 0.08);
  var box = el("div", { class: "table", style: "width:" + Math.ceil(cols * w + (cols - 1) * gx) + "px;height:" + Math.ceil(rows * (h + lab) + (rows - 1) * gy) + "px" });
  var out = [];
  positions.forEach(function (p, i) {
    var c = cards ? cards[i] : null;
    var slot = el("div", { class: "tslot" + (p.cross ? " cross" : ""), style: "left:" + Math.round(p.x * (w + gx)) + "px;top:" + Math.round(p.y * (h + lab + gy)) + "px;width:" + w + "px" });
    if (labels && !p.cross) slot.appendChild(el("span", { class: "pos", text: c ? c.position : "" }));
    var ce = cards ? cardEl(c.id, c.reversed, false, c.name) : el("div", { class: "ghost-card" });
    ce.style.setProperty("--card-w", w + "px");
    var holder = el("div", { class: "tcard", style: "height:" + h + "px;margin-top:" + (labels && p.cross ? lab : 0) + "px" }, [ce]);
    slot.appendChild(holder);
    box.appendChild(slot); out.push(ce);
  });
  box.cards = out;
  return box;
}

function showSpreads() {
  clear(); app.appendChild(bar("Home", showHome, S.data.themes[S.theme].label));
  var t = S.data.themes[S.theme];
  app.appendChild(el("h2", { text: "Choose a spread" }));
  app.appendChild(el("p", { class: "muted", text: "The shape of your reading. " + accessLine(S.theme) }));
  t.spreads.forEach(function (s) {
    app.appendChild(el("button", { class: "tile spread", on: { click: function () { S.spread = s.id; S.count = s.count; showQuestions(); } } }, [
      el("div", { class: "row" }, [el("div", { class: "mini" }, [layoutEl(s.layout, null, 90, false)]), el("div", {}, [el("h3", { text: s.label }), el("p", { class: "muted small", text: s.blurb + " · " + s.count + (s.count === 1 ? " card" : " cards") })])]),
      el("span", { class: "go", text: "›" }),
    ]));
  });
}
function showQuestions() {
  clear(); app.appendChild(bar("Spreads", showSpreads, "Your question"));
  var t = S.data.themes[S.theme];
  app.appendChild(el("h2", { text: "Your question" }));
  app.appendChild(el("p", { class: "muted", text: "Ask in your own words, or pick one of ours." }));
  var own = el("textarea", { "aria-label": "Your question", maxlength: "300", placeholder: "For example: How can I feel closer to my sister?" });
  var err = el("p", { class: "err", role: "alert" });
  app.appendChild(own);
  app.appendChild(el("p", { class: "small muted", text: "Tarot here is for reflection. Ask what you can understand or do, not what will happen to you." }));
  app.appendChild(err);
  app.appendChild(el("div", { class: "actions" }, [el("button", { class: "btn", text: "Ask this", on: { click: function () {
    var q = own.value.replace(/\s+/g, " ").trim();
    if (q.length < 3) { err.textContent = "Please write your question."; return; }
    api("check", { own: q }).then(function (r) {
      if (r.ok) { S.own = q; S.qi = null; S.kind = "spread"; ritual(); return; }
      if (r.error === "crisis") return showCrisis();
      err.textContent = { predict: "Tarot here cannot tell you about health, pregnancy, death, exams or court results. Try asking what would help you, or how to find peace with it.", spell: "We do not read for black magic, curses or the evil eye. You could ask what would help you feel safe and strong.", bad: "Please ask your question kindly.", length: "Please keep your question under 300 letters." }[r.error] || "Something went wrong. Please try again.";
    }).catch(function () { err.textContent = "No connection. Please try again."; });
  } } })]));
  app.appendChild(el("h3", { text: "Or choose one", style: "margin-top:18px" }));
  var l = el("div", { class: "list" });
  t.questions.forEach(function (q, i) { l.appendChild(el("button", { on: { click: function () { S.qi = i; S.own = null; S.kind = "spread"; ritual(); } }, text: q })); });
  app.appendChild(l);
}
function showCrisis() {
  clear();
  app.appendChild(el("div", { class: "stage" }, [
    el("h2", { text: "You don't have to carry this alone" }),
    el("p", { text: "It sounds like you are going through something very hard. Please talk to someone now." }),
    el("p", { class: "serif", style: "font-size:1.3rem", text: "Tele-MANAS: 14416 (free, any time, India)" }),
    el("p", { text: "In an emergency, call 112." }),
    el("a", { class: "btn", href: "tel:14416", text: "Call 14416" }),
    el("button", { class: "btn ghost", text: "Back home", on: { click: showHome } }),
  ]));
}
function beginDaily() { S.kind = "daily"; S.theme = null; S.spread = "daily"; S.qi = null; S.own = null; S.count = 1; ritual(); }
function questionText() { return S.own || (S.qi !== null ? S.data.themes[S.theme].questions[S.qi] : ""); }

// The ritual: breathe, shuffle, cut, choose, turn over.
function ritual() {
  if (S.kind === "spread" && S.pauseOk !== S.theme && tooMany(S.theme)) return showPause();
  clear(); S.picks = []; S.stage = null;
  var s = el("div", { class: "stage" });
  var b = el("div", { class: "breath", "aria-hidden": "true" });
  var t = el("p", { class: "serif", style: "font-size:1.4rem", text: "Breathe in slowly…" });
  var q = S.kind === "spread" ? el("p", { class: "muted", text: questionText() }) : el("p", { class: "muted", text: "Hold your day in mind." });
  var skip = el("button", { class: "btn ghost", text: "I'm ready", on: { click: shuffleStep } });
  var longer = el("button", { class: "again", type: "button", text: "Breathe with me for a minute", on: { click: function () { done = true; longBreath(); } } });
  s.appendChild(b); s.appendChild(t); s.appendChild(q); s.appendChild(skip); s.appendChild(longer); app.appendChild(s);
  var done = false; skip.addEventListener("click", function () { done = true; });
  wait(3000).then(function () { if (!done) t.textContent = "…and out."; return wait(3000); }).then(function () { if (!done) shuffleStep(); });
}
// Ticket 89: soft sounds for the ritual (a shuffle, a bell as each card turns), on unless turned off in Your details; quiet if the phone
// will not play them.
var SOUND_ON = true; try { SOUND_ON = localStorage.getItem("ddSound") !== "off"; } catch (e) {}
function sound(name) {
  if (!SOUND_ON) return;
  try { var a = new Audio("/tarot/web/" + name + ".mp3"); a.volume = 0.5; var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
}
// Ticket 89: an optional minute of slow breathing before the cards (in for 4, hold for 2, out for 6, five times), skippable at any moment.
function longBreath() {
  clear(); S.stage = "breath";
  var s = el("div", { class: "stage" });
  var b = el("div", { class: "breath", "aria-hidden": "true" });
  var t = el("p", { class: "serif", style: "font-size:1.5rem", "aria-live": "polite", text: "Settle in. Let your shoulders drop." });
  var n = el("p", { class: "muted small", text: "" });
  var skip = el("button", { class: "btn ghost", text: "I'm ready", on: { click: function () { stop = true; shuffleStep(); } } });
  s.appendChild(b); s.appendChild(t); s.appendChild(n); s.appendChild(skip); app.appendChild(s);
  var stop = false, p = wait(2500);
  [1, 2, 3, 4, 5].forEach(function (i) {
    p = p.then(function () { if (stop) return; n.textContent = "Breath " + i + " of 5"; t.textContent = "Breathe in…"; return wait(4000); })
      .then(function () { if (stop) return; t.textContent = "Hold…"; return wait(2000); })
      .then(function () { if (stop) return; t.textContent = "And slowly out…"; return wait(6000); });
  });
  p.then(function () { if (!stop && S.stage === "breath") shuffleStep(); });
}
function shuffleStep() {
  if (S.stage === "shuffle") return; S.stage = "shuffle";
  sound("shuffle");
  clear();
  var s = el("div", { class: "stage" });
  var deck = el("button", { class: "deck", "aria-label": "Shuffle the deck" });
  for (var i = 0; i < 6; i++) deck.appendChild(cardEl(null, false, false));
  var t = el("p", { class: "serif", style: "font-size:1.4rem", text: "Tap the deck to shuffle" });
  var n = 0;
  var next = el("button", { class: "btn", text: "Cut the deck", style: "visibility:hidden", on: { click: cutStep } });
  deck.addEventListener("click", function () {
    deck.classList.remove("riffle"); void deck.offsetWidth; deck.classList.add("riffle"); n++;
    t.textContent = n === 1 ? "Shuffle as long as it feels right" : "Shuffled " + n + " times";
    next.style.visibility = "visible";
  });
  s.appendChild(deck); s.appendChild(t); s.appendChild(next); app.appendChild(s);
}
function cutStep() {
  S.stage = "cut"; clear();
  var s = el("div", { class: "stage" });
  s.appendChild(el("p", { class: "serif", style: "font-size:1.4rem", text: "Cut the deck: choose a pile" }));
  var piles = el("div", { class: "piles" });
  [0, 1, 2].forEach(function (p) {
    var btn = el("button", { "aria-label": "Pile " + (p + 1) }, [cardEl(null, false, false)]);
    btn.addEventListener("click", function () { start(p); });
    piles.appendChild(btn);
  });
  s.appendChild(piles); s.appendChild(el("p", { class: "muted small", text: "The pile you choose goes on top." })); app.appendChild(s);
}
// Ticket 69: a second tap while the first is on its way does nothing (a double tap on "turn them over" used to show an error).
var BUSY = false;
function once(fn) { if (BUSY) return; BUSY = true; var p = fn(); var done = function () { BUSY = false; }; if (p && p.then) p.then(done, done); else done(); }
function start(pile) { once(function () { return startNow(pile); }); }
function startNow(pile) {
  var body = { kind: S.kind, pile: pile };
  if (S.kind === "spread") { body.theme = S.theme; body.spread = S.spread; if (S.own) body.own = S.own; else body.question = S.qi; }
  return api("start", body).then(function (r) {
    if (r._status === 401) return load();
    if (r.error === "crisis") return showCrisis();
    if (r._status === 402) return load(true).then(function () { showPasses(S.theme); });
    if (r._status === 409) { toast(r.error === "profile" ? "Please add your details first." : "Today's reading is already done."); return load(); }
    if (!r.ok) { toast("Something went wrong. Please try again."); return; }
    fanStep();
  }).catch(function () { toast("No connection. Please try again."); });
}
function fanStep() {
  S.stage = "fan"; clear();
  var s = el("div", { class: "stage" });
  var t = el("p", { class: "serif", style: "font-size:1.4rem", text: S.count === 1 ? "Choose the card that pulls at you" : "Choose " + S.count + " cards that pull at you" });
  var c = el("p", { class: "muted small", text: "0 of " + S.count + " chosen" });
  var fan = el("div", { class: "fan" });
  // Ticket 107: the same 22 cards in three loose rows (8, 7, 7) instead of one tight arc, so every card is at least 44 px wide to tap and
  // none falls off a phone's edge. The order is unchanged: card i is still the i-th card of the cut deck.
  var N = 22, ROWS = [8, 7, 7], W = Math.min((app.clientWidth || 390) - 32, 400), STEP = Math.min(46, (W - 66) / 7);
  for (var i = 0; i < N; i++) (function (i) {
    var r = i < 8 ? 0 : i < 15 ? 1 : 2, j = r === 0 ? i : r === 1 ? i - 8 : i - 15, mid = (ROWS[r] - 1) / 2;
    var x = (j - mid) * STEP - 25, y = 18 + r * 76 + Math.abs(j - mid) * 3, ang = (j - mid) * 2;
    var b = el("button", { "aria-label": "Card " + (i + 1) + " of " + N, style: "left:calc(50% + " + x.toFixed(1) + "px);top:" + y.toFixed(1) + "px;transform:rotate(" + ang + "deg)" }, [cardEl(null, false, false)]);
    b.addEventListener("click", function () {
      var at = S.picks.indexOf(i);
      if (at >= 0) { S.picks.splice(at, 1); b.classList.remove("chosen"); }
      else if (S.picks.length < S.count) { S.picks.push(i); b.classList.add("chosen"); }
      c.textContent = S.picks.length + " of " + S.count + " chosen";
      go.style.visibility = S.picks.length === S.count ? "visible" : "hidden";
    });
    fan.appendChild(b);
  })(i);
  var go = el("button", { class: "btn", style: "visibility:hidden", text: S.count === 1 ? "Turn it over" : "Turn them over", on: { click: pick } });
  s.appendChild(t); s.appendChild(fan); s.appendChild(c); s.appendChild(go); app.appendChild(s);
}
function pick() { once(pickNow); }
function pickNow() {
  return api("pick", { kind: S.kind, picks: S.picks }).then(function (r) {
    if (r._status === 402) return load(true).then(function () { showPasses(S.theme); });
    if (!r.ok) { toast("Something went wrong. Please try again."); return load(); }
    reveal(r.reading);
  }).catch(function () { toast("No connection. Please try again."); });
}
function reveal(reading) {
  S.stage = null; clear();
  var s = el("div", { class: "stage" });
  var table = layoutEl(reading.cards, reading.cards, Math.min((app.clientWidth || 392) - 32, 528), true);
  var t = el("p", { class: "serif", style: "font-size:1.4rem", text: "Turning over…" });
  s.appendChild(table); s.appendChild(t); app.appendChild(s);
  var skipped = false; s.addEventListener("click", function () { skipped = true; });
  var p = wait(500), gap = reading.cards.length > 5 ? 900 : 1500;
  table.cards.forEach(function (ce, i) {
    p = p.then(function () { ce.classList.add("flipped"); tick(); sound("bell"); if (i === 0) document.body.classList.add("dawn"); t.textContent = reading.cards[i].name + (reading.cards[i].reversed ? ", upside down" : ""); return skipped ? null : wait(gap); });
  });
  p.then(function () { return skipped ? null : wait(700); }).then(function () { load(true).then(function () { showReading(reading, true); }); });
}

// "What this means for you": the reading in plain words, and a Listen button (a warm recorded voice when the server has one, else the phone's).
// Ticket 61: the recorded voice is fetched as soon as the words arrive, so Listen plays at once; it stops when the person leaves the reading
// or the screen goes off, and a voice that arrives late never starts by itself.
// Ticket 72: one audio player for the whole visit, started from the tap itself (with a moment of silence) so the phone allows it to play
// the voice when it arrives; the reading is fetched in short parts, the first as soon as the words show, each next part while the one
// before plays. If the first part is not there within 6 seconds, the phone's own voice reads instead, at once.
var VOICE = { el: null, url: null, id: null, speaking: false, ready: {}, label: null, run: 0 };
function player() { if (!VOICE.el) { VOICE.el = new Audio(); VOICE.el.preload = "auto"; } return VOICE.el; }
function stopVoice() {
  VOICE.run++;
  if (VOICE.el) { VOICE.el.onended = null; VOICE.el.pause(); }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
  VOICE.speaking = false;
  if (VOICE.label) { VOICE.label(" Listen"); VOICE.label = null; }
}
document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") stopVoice(); });
window.addEventListener("pagehide", stopVoice);
function voicePart(id, n) {
  var k = id + ":" + n;
  if (!VOICE.ready[k]) VOICE.ready[k] = fetch("/tarot/api/voice/" + id + "?part=" + n, { credentials: "same-origin" }).then(function (res) {
    if (!res.ok) throw new Error("voice");
    var total = Number(res.headers.get("X-Parts") || "1");
    return res.blob().then(function (b) { return { blob: b, total: total }; });
  });
  VOICE.ready[k].catch(function () { delete VOICE.ready[k]; });
  return VOICE.ready[k];
}
function within(p, ms) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no(new Error("slow")); }, ms); })]); }
function playParts(id, run, done, onFail) {
  var a = player();
  function next(n) {
    var wait = voicePart(id, n);
    return (n === 0 ? within(wait, 6000) : wait).then(function (p) {
      if (run !== VOICE.run || document.visibilityState !== "visible") return;
      if (n + 1 < p.total) voicePart(id, n + 1).catch(function () {});
      if (VOICE.url) URL.revokeObjectURL(VOICE.url);
      VOICE.url = URL.createObjectURL(p.blob);
      a.onplaying = function () { if (run === VOICE.run && VOICE.label) VOICE.label(" Pause"); };
      a.onended = function () { if (run !== VOICE.run) return; if (n + 1 < p.total) next(n + 1).catch(done); else done(); };
      a.src = VOICE.url;
      return a.play();
    });
  }
  next(0).catch(function () { if (run === VOICE.run) onFail(); });
}
function storyBox(r, onText) {
  var box = el("div", { class: "summary story" }, [el("h3", { text: "What this means for you" })]);
  var body = el("div", { class: "story-text" }, [el("div", { class: "breath sm", "aria-hidden": "true" }), el("p", { class: "muted center", text: "Reading your cards for you…" })]);
  var btn = el("button", { class: "btn listen", type: "button", disabled: "", "aria-label": "Listen to this reading" }, [el("span", { "aria-hidden": "true", text: "▶" }), el("span", { class: "lbl", text: " Listen" })]);
  box.appendChild(btn); box.appendChild(body);
  var text = "";
  function label(t) { btn.querySelector(".lbl").textContent = t; btn.firstChild.textContent = t === " Pause" ? "❚❚" : "▶"; }
  api("story/" + r.id).then(function (s) {
    if (!s.text) { body.innerHTML = ""; body.appendChild(el("p", { class: "muted", text: "Please read the cards below." })); return; }
    text = s.text; body.innerHTML = "";
    s.text.split(/\n\n+/).forEach(function (para) { body.appendChild(el("p", { text: para })); });
    body.appendChild(reportLink(r));
    if (onText) onText(s.text); // ticket 107: the reading page then hides what this already says
    btn.removeAttribute("disabled");
    VOICE.server = !!s.voice;
    if (VOICE.server) voicePart(r.id, 0).catch(function () {});
  }).catch(function () { body.innerHTML = ""; body.appendChild(el("p", { class: "muted", text: "No connection. Please read the cards below." })); });
  btn.addEventListener("click", function () {
    if (VOICE.speaking && VOICE.id === r.id) { stopVoice(); return; }
    stopVoice(); var run = VOICE.run; VOICE.id = r.id; VOICE.speaking = true; VOICE.label = label; label(" Pause");
    var done = function () { if (run !== VOICE.run) return; VOICE.speaking = false; VOICE.label = null; label(" Listen"); };
    if (!VOICE.server) return phoneVoice(text, done, label);
    label(" Preparing…");
    var a = player();
    a.src = "/tarot/web/silence.mp3"; var unlock = a.play(); if (unlock && unlock.catch) unlock.catch(function () {});
    playParts(r.id, run, done, function () { phoneVoice(text, done, label); });
  });
  return box;
}
// Ticket 86: "Something feels wrong with this reading": four reasons, said plainly what sending shares, one tap.
function reportLink(r) {
  var wrap = el("div", { class: "small" });
  var open = el("button", { class: "again", type: "button", style: "margin:8px 0 0;padding:0;background:none;border:0;color:var(--muted);text-decoration:underline", text: "Something feels wrong with this reading", on: { click: function () {
    wrap.innerHTML = "";
    wrap.appendChild(el("p", { class: "muted", text: "Thank you for telling us. What felt wrong? Sending this shares this explanation (not your question) with our team, so we can fix how readings are written." }));
    var list = el("div", { class: "reasons list" });
    [["unkind", "It felt frightening or unkind"], ["predicted", "It predicted something"], ["cards", "It didn't fit the cards"], ["other", "Something else"]].forEach(function (o) {
      list.appendChild(el("button", { type: "button", text: o[1], on: { click: function () {
        api("report", { id: r.id, reason: o[0] }).then(function (x) { wrap.innerHTML = ""; wrap.appendChild(el("p", { class: "muted", text: x.ok ? "Sent. Thank you; we read every one." : "That didn't send. Please try again." })); })
          .catch(function () { toast("No connection. Please try again."); });
      } } }));
    });
    wrap.appendChild(list);
  } } });
  wrap.appendChild(open);
  return wrap;
}
// Ticket 86: our promises, in plain words, for anyone (no login needed; also at /tarot#promises).
function showPromises() {
  clear(); document.body.classList.remove("dawn");
  app.appendChild(bar(S.data && S.data.in ? "Home" : "Back", function () { if (S.data && S.data.in) showHome(); else showLogin(false); }, "Our promises"));
  app.appendChild(el("h1", { text: "Our promises" }));
  app.appendChild(el("p", { class: "muted", text: "A mirror, not a crystal ball. Here is what that means, and what you can hold us to." }));
  app.appendChild(el("ol", { class: "promises" }, [
    el("li", { text: "Today's card and today's messages are free, always." }),
    el("li", { text: "Reflection, never prediction. We never tell you about health, death, pregnancy, exams, court cases or exact dates, or whether someone will come back." }),
    el("li", { text: "No fear. No talk of curses, black magic or the evil eye, and no remedies, gemstones or pujas for sale. Ever." }),
    el("li", { text: "One plan, one price, said plainly before you pay. Cancel here in one tap; your bank or UPI app tells you before every renewal, and so does this page." }),
    el("li", { text: "Changed your mind within 3 days of your first payment? Message us for a full refund." }),
    el("li", { text: "Your details are yours: never sold, never used for adverts, deleted in one tap whenever you like." }),
    el("li", { text: "Written in the method of a real karmic coach, and a person reads every reading you tell us felt wrong." }),
    el("li", { text: "A person to talk to: message us on WhatsApp, Monday to Saturday; we reply within one working day." }),
  ]));
  app.appendChild(el("p", { class: "small muted", text: "If you are in crisis or thinking of harming yourself, please call Tele-MANAS on 14416 (free, any time), or 112 in an emergency." }));
  app.appendChild(el("div", { class: "actions" }, [el("a", { class: "btn ghost", href: waLink("Hello, a question about your promises"), rel: "noopener", text: "Message us on WhatsApp" })]));
}
// Ticket 86: after three readings in one theme on one day, a gentle pause before a fourth. It never blocks: "Continue anyway" goes on.
function tooMany(theme) {
  var d = S.data, n = 0; if (!d || !d.journal) return false;
  d.journal.forEach(function (j) { if (j.day === d.day && j.kind === "spread" && j.theme === theme) n++; });
  return n >= 3;
}
function showPause() {
  clear(); document.body.classList.remove("dawn");
  var t = S.data.themes[S.theme];
  app.appendChild(el("div", { class: "stage" }, [
    el("div", { class: "breath", "aria-hidden": "true" }),
    el("h2", { text: "Maybe let it settle" }),
    el("p", { text: "You have asked about " + t.label + " three times today. When something weighs on us, more cards rarely make it lighter. Take a breath, sit with what came up, and come back tomorrow." }),
    el("p", { class: "muted small", text: "If it feels heavy, talking it through with someone you trust can help more than another reading." }),
    el("div", { class: "actions" }, [
      el("button", { class: "btn", type: "button", text: "Back to my cards", on: { click: showHome } }),
      el("button", { class: "btn ghost", type: "button", text: "Continue anyway", on: { click: function () { S.pauseOk = S.theme; ritual(); } } }),
    ]),
  ]));
}
// The phone's own voice: a female English voice if the phone has one (Indian English first), slow and soft.
function phoneVoice(text, done, label) {
  if (!window.speechSynthesis) { toast("This phone cannot read aloud."); done(); return; }
  var vs = window.speechSynthesis.getVoices();
  var female = /female|woman|samantha|veena|lekha|heera|kalpana|zira|susan|karen|moira|tessa|fiona|victoria|serena|neerja|swara/i;
  var hindi = /[\u0900-\u097F]/.test(text); // ticket 91: a Hindi explanation is read in a Hindi voice
  var pick = hindi ? (vs.filter(function (v) { return /^hi/i.test(v.lang) && female.test(v.name); })[0] || vs.filter(function (v) { return /^hi/i.test(v.lang); })[0] || null)
    : vs.filter(function (v) { return /^en[-_]IN/i.test(v.lang) && female.test(v.name); })[0] || vs.filter(function (v) { return /^en/i.test(v.lang) && female.test(v.name); })[0] || vs.filter(function (v) { return /^en[-_]IN/i.test(v.lang); })[0] || null;
  var u = new SpeechSynthesisUtterance(text.replace(/\n\n+/g, " … "));
  if (pick) u.voice = pick;
  u.lang = pick ? pick.lang : hindi ? "hi-IN" : "en-IN"; u.rate = 0.9; u.pitch = 1.08;
  u.onend = done; u.onerror = done;
  label(" Pause");
  window.speechSynthesis.speak(u);
}

function showReading(r, fresh) {
  clear(); document.body.classList.add("dawn");
  app.appendChild(bar("Home", showHome, r.kind === "daily" ? "Today's card" : S.data.themes[r.theme].label));
  app.appendChild(el("h2", { text: r.kind === "daily" ? "Today's card" : r.question }));
  if (r.kind !== "daily") {
    app.appendChild(el("p", { class: "muted", text: r.spread + " · " + S.data.themes[r.theme].label }));
    if (r.cards.length > 1) { var tb = layoutEl(r.cards, r.cards, Math.min((app.clientWidth || 392) - 32, 528), true); tb.cards.forEach(function (c) { c.classList.add("flipped"); }); app.appendChild(el("div", { class: "stage-table" }, [tb])); }
  }
  // Ticket 107: once the explanation is in, nothing below repeats it: one card's meaning and question, and any "In short" line it already says.
  var dupes = [], sum = null;
  app.appendChild(storyBox(r, function (text) {
    var told = text.toLowerCase();
    dupes.forEach(function (x) { if (x.one || told.indexOf(x.line) >= 0) x.node.remove(); });
    if (sum && !sum.querySelector("p")) sum.remove();
  }));
  if (r.personal && r.personal.length) {
    var pb = el("div", { class: "summary for-you" }, [el("h3", { text: "For you" })]);
    r.personal.forEach(function (l) { pb.appendChild(el("p", { text: l })); });
    app.appendChild(pb);
  }
  var one = r.cards.length === 1;
  function dup(node, isOne) { dupes.push({ node: node, one: isOne, line: "" }); return node; }
  app.appendChild(el("h3", { text: r.cards.length > 1 ? "Your cards, one by one" : "Your card", style: "margin-top:22px" }));
  var box = el("div", { class: "reading" });
  r.cards.forEach(function (c) {
    var kw = el("div", { class: "kw" }); c.keywords.forEach(function (k) { kw.appendChild(el("span", { text: k })); });
    box.appendChild(el("div", { class: "rcard" }, [
      cardEl(c.id, c.reversed, true, c.name),
      el("div", {}, [
        el("div", { class: "pos", text: c.position + " · " + c.frame }),
        el("h3", { text: c.name + (c.reversed ? " (upside down)" : "") }),
        c.reversed ? el("p", { class: "small muted", text: "Upside down means the card's energy is blocked or turned inward." }) : null,
        kw,
        one ? dup(el("p", { text: c.meaning }), true) : el("p", { text: c.meaning }),
        c.theme ? el("p", { class: "theme", text: "For you: " + c.theme }) : null,
        one ? dup(el("p", { class: "ask", text: c.ask }), true) : el("p", { class: "ask", text: c.ask }),
      ]),
    ]));
  });
  app.appendChild(box);
  sum = el("div", { class: "summary" }, [el("h3", { text: "In short" })]);
  r.summary.forEach(function (l) { var n = el("p", { text: l }); sum.appendChild(n); dupes.push({ node: n, one: one, line: l.slice(1).toLowerCase() }); });
  app.appendChild(sum);
  var ta = el("textarea", { "aria-label": "Your note", placeholder: "What does this bring up for you? Your note is private." });
  ta.value = r.note || "";
  app.appendChild(ta);
  app.appendChild(el("div", { class: "actions" }, [
    el("button", { class: "btn ghost", text: "Save my note", on: { click: function () { api("note", { id: r.id, note: ta.value }).then(function (x) { toast(x.ok ? "Saved to your journal." : "Could not save."); if (x.ok) { r.note = ta.value; load(true); } }); } } }),
    el("button", { class: "btn ghost", text: "Share this card", on: { click: function () { share(r.cards[0]); } } }),
  ]));
  var nudge = fresh ? planNudge(r) : null; if (nudge) app.appendChild(nudge);
  else if (fresh) { var ask = reviewAsk(); if (ask) app.appendChild(ask); }
  app.appendChild(coachBox());
  app.appendChild(footer());
}

// Ticket 72/73: the karmic coach, Shantha Rao (Rohit, 1 Dec 2026: "for now the coach is Shantha Rao, build her profile"). The price is
// shown on her full page (/coach) and in the WhatsApp booking, not in the game. Facts only from disha-dira.com and the bot's own copy.
function coachBox() {
  return el("button", { class: "tile coach-tile", type: "button", on: { click: showCoach } }, [
    el("div", { class: "lotus", "aria-hidden": "true" }),
    el("div", {}, [el("h3", { text: "Talk it through with Shantha Rao" }), el("p", { class: "muted small", text: "Your karmic coach. A calm one-to-one call to look deeper at what came up for you." })]),
    el("span", { class: "go", text: "›" }),
  ]);
}
function showCoach() {
  clear(); document.body.classList.add("dawn");
  app.appendChild(bar("Home", showHome, "Your karmic coach"));
  app.appendChild(el("div", { class: "coach-hero" }, [
    el("div", { class: "lotus big", "aria-hidden": "true" }),
    el("p", { class: "eyebrow", text: "Karmic coach · Bengaluru" }),
    el("h1", { text: "Shantha Rao" }),
    el("p", { class: "muted", text: "One person, one call at a time. In English or Hindi, by phone, wherever you are." }),
    el("div", { class: "chips", style: "justify-content:center;margin-top:12px" }, ["Certified Pranic Healer", "MCKS Pranic Healing®", "Tarot", "Akashic Records", "Moksha Patam"].map(function (w) { return el("span", { class: "chip", text: w }); })),
  ]));
  app.appendChild(el("blockquote", { class: "coach-quote" }, [
    el("p", { text: "“People often begin by apologising, telling me their trouble is too small to bring here. It has never once been too small.”" }),
    el("cite", { text: "Shantha Rao" }),
  ]));
  app.appendChild(el("div", { class: "summary" }, [
    el("h3", { text: "Three pathways" }),
    el("ul", { class: "ticks" }, [
      el("li", {}, [el("b", { text: "Release. " }), document.createTextNode("Healing: a calm, no-touch Pranic Healing® session to clear what feels heavy.")]),
      el("li", {}, [el("b", { text: "Understand. " }), document.createTextNode("Readings: tarot, the Akashic Records and Moksha Patam, to see the pattern.")]),
      el("li", {}, [el("b", { text: "Rewire. " }), document.createTextNode("Mind work: new ways of thinking, and small steps in everyday life.")]),
    ]),
  ]));
  app.appendChild(el("div", { class: "summary" }, [
    el("h3", { text: "How it works" }),
    el("ol", { class: "steps" }, [
      el("li", {}, [el("b", { text: "A short first call. " }), document.createTextNode("Book it on WhatsApp and pick a time: fifteen minutes about what is on your mind.")]),
      el("li", {}, [el("b", { text: "Shantha calls you. " }), document.createTextNode("At the time you chose. A voice call, no video, from wherever you are.")]),
      el("li", {}, [el("b", { text: "You decide what is next. " }), document.createTextNode(AFTER ? "She suggests a pathway that may suit you. You pay for the first call only after it, and nothing at all if a session isn't the right fit." : "She suggests a pathway that may suit you. If a session isn't the right fit, the first call is refunded.")]),
    ]),
  ]));
  app.appendChild(el("div", { class: "actions", style: "justify-content:center;margin:22px 0 8px" }, [
    el("a", { class: "btn", href: waLink("Book a call · TG"), rel: "noopener", text: "Book a first call on WhatsApp" }),
    el("a", { class: "btn ghost", href: waLink("READING · TG"), rel: "noopener", text: "Book a tarot reading" }),
    el("a", { class: "btn ghost", href: "/coach", text: "Her full profile" }),
  ]));
  app.appendChild(el("p", { class: "small muted center", text: (AFTER ? "Nothing to pay before the first call. For a tarot reading, the time and the price are shown on WhatsApp before you pay." : "The time and the price are shown on WhatsApp before you pay.") + " Monday to Saturday, 2 to 7 pm India time. For adults (18+). No follow-up sales calls." }));
  app.appendChild(el("p", { class: "small muted center", text: "Guidance and reflection, not medical, legal or financial advice." }));
}

// A story-sized image of one card: the card, its name, one line and how to draw your own. Never the person's name or question.
function share(c) {
  var cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1920; var x = cv.getContext("2d");
  var g = x.createLinearGradient(0, 0, 0, 1920); g.addColorStop(0, "#2b1f55"); g.addColorStop(0.65, "#5a2c52"); g.addColorStop(1, "#a65d4f");
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
  var img = new Image(); img.src = "/tarot/art/" + c.id + ".webp";
  img.onload = function () {
    var w = 600, h = Math.round(w / 0.575), left = 240, topY = 300;
    x.save(); x.shadowColor = "rgba(0,0,0,.5)"; x.shadowBlur = 40;
    if (c.reversed) { x.translate(left + w / 2, topY + h / 2); x.rotate(Math.PI); x.drawImage(img, -w / 2, -h / 2, w, h); }
    else x.drawImage(img, left, topY, w, h);
    x.restore(); x.strokeStyle = "#d9b56c"; x.lineWidth = 4; x.strokeRect(left, topY, w, h);
    x.fillStyle = "#f5eee1"; x.textAlign = "center"; x.font = "600 76px 'Cormorant Garamond', serif";
    x.fillText(c.name + (c.reversed ? " (upside down)" : ""), 540, topY + h + 120);
    x.fillStyle = "#f0d79b"; x.font = "400 40px Jost, sans-serif"; x.fillText(c.keywords.join(" · "), 540, topY + h + 190);
    x.fillStyle = "#f5eee1"; x.font = "400 36px Jost, sans-serif"; x.fillText("Draw your own: send TAROT on WhatsApp", 540, 1780);
    x.fillStyle = "#d9b56c"; x.font = "600 44px 'Cormorant Garamond', serif"; x.fillText("Disha Dira Tarot", 540, 200);
    var P = isApp() && window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins : null;
    if (P && P.Share && P.Filesystem) {
      // Ticket 65: inside the app, the phone's own share sheet (the image is written to the app's cache first).
      P.Filesystem.writeFile({ path: "disha-dira-tarot.png", data: cv.toDataURL("image/png").split(",")[1], directory: "CACHE" })
        .then(function (f) { return P.Share.share({ title: "My card today", text: shareText(), files: [f.uri], dialogTitle: "Share your card" }); })
        .catch(function () {});
      return;
    }
    cv.toBlob(function (blob) {
      var file = new File([blob], "disha-dira-tarot.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: "My card today", text: shareText() }).catch(function () {});
      else { var a = el("a", { href: URL.createObjectURL(blob), download: "disha-dira-tarot.png" }); document.body.appendChild(a); a.click(); a.remove(); }
    }, "image/png");
  };
}

// Ticket 70: what goes with a shared card: a one-tap way in for the friend who receives it.
function shareText() { return "My card today, from Disha Dira Tarot. Draw your own: https://wa.me/" + WA + "?text=TAROT"; }

function logout() { api("logout", {}).then(function () { S.data = null; showLogin(false); }); }

function load(quiet, paid) {
  return api("state").then(function (d) {
    if (!d.in) { showLogin(/link=old/.test(location.search)); return; }
    S.data = d; if (quiet) return;
    if (paid) return afterPay(paid);
    if (!d.profile) showProfileForm(null); else showHome();
  }).catch(function (e) {
    report(e, "load"); clear();
    var net = netError(e && e.message);
    app.appendChild(el("div", { class: "stage" }, [el("p", { text: net ? "No connection. Please check your internet and reload." : "Something went wrong on this page. We have been told; please reload." }),
      el("button", { class: "btn", type: "button", text: "Reload", on: { click: function () { location.reload(); } } }),
      el("a", { class: "btn ghost", href: waLink("Hello, the tarot page is not opening for me"), rel: "noopener", text: "Still stuck? Message us on WhatsApp" })]));
  });
}

var PAID = (/[?&]paid=(tp_[a-z0-9]{16})/.exec(location.search) || [])[1] || null;
if (location.search) history.replaceState(null, "", "/tarot" + (/link=old/.test(location.search) ? "?link=old" : ""));
try { if (localStorage.getItem("ddBig") === "1") document.documentElement.classList.add("big"); } catch (e) {}
stars(); var first = load(false, PAID); if (location.hash === "#promises" && first && first.then) first.then(showPromises); // ticket 86: a link straight to the promises
})();`;
