// Ticket 75: the website (site/, published to disha-dira.com by the Website workflow). Every page links only to files that exist,
// keeps the Meta domain check and the business details Razorpay and Meta look for, and never uses words we have ruled out.
// Ticket 81: the Hindi home page (/hi/), a source code on every WhatsApp link, and the slots for Shantha's own recordings, story and
// kind words, which stay hidden until real content is added.
import { describe, expect, it } from "vitest";

// Every file under site/ (names only), and the text of the pages, the stylesheet and the script.
const files = new Set(Object.keys(import.meta.glob("../site/**/*")).map((k) => k.replace("../site/", "")));
const raw = import.meta.glob("../site/**/*.{html,css,js,md,xml}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const pages = [...files].filter((f) => f.endsWith(".html"));
const read = (f: string) => raw[`../site/${f}`];
const exists = (f: string) => files.has(f);
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ");
const HOMES = ["index.html", "hi/index.html"];

// Each element (its opening tag and its inner HTML) that carries `attr`, e.g. data-slot or data-audio.
function blocks(html: string, attr: string): { tag: string; inner: string }[] {
  const out: { tag: string; inner: string }[] = [];
  for (const m of html.matchAll(new RegExp(`<(section|div)\\b[^>]*\\b${attr}=[^>]*>`, "g"))) {
    const name = m[1];
    let depth = 1;
    const i = m.index! + m[0].length;
    const re = new RegExp(`<(/?)${name}\\b[^>]*>`, "g");
    re.lastIndex = i;
    for (let t = re.exec(html); t; t = re.exec(html)) {
      depth += t[1] ? -1 : 1;
      if (!depth) {
        out.push({ tag: m[0], inner: html.slice(i, t.index) });
        break;
      }
    }
  }
  return out;
}

describe("website", () => {
  it("has the home page, the Hindi home page and the six policy pages", () => {
    for (const f of ["index.html", "hi/index.html", "about.html", "contact.html", "terms.html", "privacy.html", "refund.html", "delivery.html", "404.html"])
      expect(pages).toContain(f);
  });

  it("links only to files that exist on the site", () => {
    for (const f of pages) {
      for (const [, ref] of read(f).matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
        const path = ref.endsWith("/") ? `${ref.slice(1)}index.html` : ref.slice(1);
        expect(exists(path), `${f} → ${ref}`).toBe(true);
      }
    }
    for (const [, ref] of read("style.css").matchAll(/url\((\/[^)]+)\)/g)) expect(exists(ref.slice(1)), `style.css → ${ref}`).toBe(true);
  });

  it("keeps Meta's domain check, the WhatsApp number and the registration", () => {
    expect(read("index.html")).toContain('name="facebook-domain-verification" content="auwicro6abnrsbjb0egjjb75g86271"');
    for (const f of pages.filter((p) => p !== "404.html")) {
      expect(read(f), f).toContain("UDYAM-KR-03-0768587");
      expect(read(f), f).toContain("wa.me/916366199009");
    }
    for (const f of ["terms.html", "privacy.html", "contact.html"]) expect(read(f), f).toContain("560085");
  });

  it("says the tarot plan plainly where Razorpay and the stores look", () => {
    for (const f of ["terms.html", "refund.html"]) {
      const t = text(read(f));
      expect(t, f).toMatch(/₹111 every 30 days/);
      expect(t, f).toMatch(/Cancel autopay/);
    }
    expect(text(read("privacy.html"))).toMatch(/Disha Dira Tarot/);
  });

  it("never uses ruled-out words or claims, in English or Hindi", () => {
    const banned = [/therap/i, /\bSilva\b/i, /angel/i, /remote viewing/i, /guarantee/i, /\bwill (heal|cure)\b/i, /\bcures?\b(?! any)/i,
      /\d+\+?\s*years/i, /\bwe predict\b|\bwill predict\b/i, /black magic/i, /\bhealer for women\b/i,
      /थेरेपी/, /थैरेपी/, /गारंटी/, /इलाज की गारंटी/, /\d+\+?\s*(साल|वर्ष)/, /काला जादू/,
      /only \d+ left|\d+ (slots?|spots?) left|hurry|ends in|countdown|limited time/i, /सिर्फ़ \d+ (बचे|बची)/];
    for (const f of pages) {
      const t = text(read(f));
      for (const b of banned) expect(t.match(b)?.[0], `${f}: ${b}`).toBeUndefined();
    }
  });
});

describe("ticket 81", () => {
  it("every WhatsApp link says where it came from: web on the English pages, webhi on the Hindi page", () => {
    let n = 0;
    for (const f of pages) {
      const code = f.startsWith("hi/") ? "webhi" : "web";
      for (const [, href] of read(f).matchAll(/href="(https:\/\/wa\.me\/[^"]*)"/g)) {
        n++;
        const url = new URL(href);
        const said = url.searchParams.get("text");
        expect(said, `${f}: ${href}`).not.toBeNull();
        expect(said!.endsWith(` · ${code}`), `${f}: ${said}`).toBe(true);
        expect(href, `${f}: properly encoded`).toBe(`https://wa.me/916366199009?text=${encodeURIComponent(said!)}`);
      }
    }
    expect(n).toBeGreaterThan(20);
    // Ticket 108: "Message Shantha" opens WhatsApp with a hello, never "Book a call".
    expect(read("index.html")).toContain("?text=Hi%20Shantha%20%C2%B7%20web\"");
    expect(read("index.html")).toContain("?text=TAROT%20%C2%B7%20web\"");
    expect(read("hi/index.html")).toContain(`?text=${encodeURIComponent("नमस्ते शांता जी · webhi")}"`);
    for (const f of HOMES) expect(read(f), f).not.toMatch(/Book%20a%20call|Book your|बुक करें/);
    expect(read("hi/index.html")).toContain("?text=TAROT%20%C2%B7%20webhi\"");
    for (const f of ["about.html", "terms.html", "privacy.html", "refund.html", "delivery.html", "contact.html"])
      expect(read(f), f).toMatch(/class="btn small" href="https:\/\/wa\.me\/916366199009\?text=Hi%20Shantha%20%C2%B7%20web" rel="noopener">Message Shantha</);
  });

  it("the Hindi page: its own title, description, preview and language, the switch and hreflang on both pages", () => {
    const hi = read("hi/index.html");
    expect(hi).toMatch(/<html lang="hi-IN">/);
    expect(hi).toMatch(/<title>[^<]*[ऀ-ॿ][^<]*<\/title>/);
    expect(hi).toMatch(/<meta name="description" content="[^"]*[ऀ-ॿ]/);
    expect(hi).toMatch(/<meta property="og:title" content="[^"]*[ऀ-ॿ]/);
    expect(hi).toContain('<meta property="og:url" content="https://disha-dira.com/hi/">');
    expect(hi).toContain('<link rel="canonical" href="https://disha-dira.com/hi/">');
    for (const f of HOMES) {
      const h = read(f);
      expect(h, f).toContain('<link rel="alternate" hreflang="en-IN" href="https://disha-dira.com/">');
      expect(h, f).toContain('<link rel="alternate" hreflang="hi-IN" href="https://disha-dira.com/hi/">');
      expect(h, f).toContain('<link rel="alternate" hreflang="x-default" href="https://disha-dira.com/">');
      expect(h, f).toMatch(/<span class="lang">.*EN.*\|.*हिं.*<\/span>/);
    }
    expect(read("index.html")).toContain('<a href="/hi/" hreflang="hi" lang="hi"');
    expect(hi).toContain('<a href="/" hreflang="en" lang="en"');
    expect(text(hi)).toContain("ये नीति वाले पेज अभी सिर्फ़ अंग्रेज़ी में हैं।");
    // the same sections as the English page
    for (const id of ["why", "pathways", "daily", "story", "first-call", "kind-words", "prices", "questions"]) for (const f of HOMES) expect(read(f), `${f} #${id}`).toContain(`id="${id}"`);
    expect(read("sitemap.xml")).toContain("https://disha-dira.com/hi/");
  });

  it("the first call, minute by minute, on both pages", () => {
    const en = text(read("index.html"));
    for (const s of ["What your 15 minutes", "0–1 min", "1–7 min", "7–10 min", "10–12 min", "12–14 min", "14–15 min", "calls you by name", "names the pattern she hears", "One small thing", "once. It is yours to decide", "about right"])
      expect(en, s).toContain(s);
    expect(read("index.html").indexOf('id="first-call"')).toBeLessThan(read("index.html").indexOf("How it works"));
    for (const s of ["0–1 मिनट", "14–15 मिनट", "फ़ैसला आपका है"]) expect(text(read("hi/index.html")), s).toContain(s);
  });

  it("the story and kind words stay hidden while they are placeholders", () => {
    for (const f of HOMES) {
      const slots = blocks(read(f), "data-slot");
      expect(slots.map((s) => /data-slot="(\w+)"/.exec(s.tag)![1]).sort(), f).toEqual(["quotes", "story"]);
      for (const s of slots) {
        if (s.inner.includes("PLACEHOLDER")) expect(s.tag, `${f}: ${s.tag}`).toMatch(/\shidden[\s>]/);
        else expect(text(s.inner).trim().length, `${f}: a shown slot has real words`).toBeGreaterThan(80);
      }
      const quotes = slots.find((s) => s.tag.includes('"quotes"'))!;
      expect(quotes.inner.match(/<figure/g), f).toHaveLength(3);
    }
  });

  it("Shantha's recordings: hidden players with no file loaded until the script finds the recording", () => {
    const readme = read("audio/README.md");
    const want: Record<string, string[]> = { "index.html": ["/audio/welcome-en.mp3", "/audio/set-it-down.mp3"], "hi/index.html": ["/audio/welcome-hi.mp3", "/audio/set-it-down.mp3"] };
    for (const f of HOMES) {
      const players = blocks(read(f), "data-audio");
      expect(players.map((p) => /data-audio="([^"]+)"/.exec(p.tag)![1]), f).toEqual(want[f]);
      for (const p of players) {
        expect(p.tag, `${f}: ${p.tag}`).toMatch(/\shidden[\s>]/);
        expect(p.inner).toContain('<audio controls preload="none"></audio>'); // no src: nothing is fetched for a missing file
        expect(readme).toContain(/data-audio="\/audio\/([^"]+)"/.exec(p.tag)![1]);
      }
      expect(read(f), f).not.toContain("data-next-free"); // ticket 108: no "Next free call" line while the bot only passes chats to Shantha
      expect(read(f), f).toMatch(/<script src="\/site\.js\?v=\w+" defer><\/script>/);
      expect(read(f).match(/<script\b[^>]*>/g)!.map((t) => t.replace(/\?v=\w+/, "")), f).toEqual(f === "index.html" ? ['<script src="/site.js" defer>', '<script type="application/ld+json">'] : ['<script src="/site.js" defer>']);
    }
    expect(readme).toMatch(/mono, 64–96 kbps/);
  });

  it("the script talks only to the site itself and the bot's next-free route, and keeps nothing", () => {
    const js = read("site.js");
    expect(js.length).toBeLessThan(4000);
    expect([...js.matchAll(/https?:\/\/[^\s"'`)]+/g)].map((m) => m[0])).toEqual(["https://wa.me/", "https://bot.disha-dira.com/api/next-free"]); // wa.me: only a selector for the buttons (ticket 99)
    for (const s of ["localStorage", "sessionStorage", "document.cookie", "innerHTML", "eval(", "setInterval"]) expect(js, s).not.toContain(s);
    expect(js).toContain('"Next free call"');
    expect(js).toContain('"अगला खाली समय"');
  });

  it("ticket 99: an ad's ?a=<code> replaces 'web' on every WhatsApp button, only for a code of letters and digits", () => {
    const js = read("site.js");
    expect(js).toContain('new URLSearchParams(location.search).get("a")');
    expect(js).toContain("/^[A-Za-z0-9]{1,12}$/.test(ad) && /[A-Za-z]/.test(ad)");
    expect(js).toContain('a[href^="https://wa.me/"]');
    for (const f of ["index.html", "hi/index.html"]) expect(read(f), f).toContain('src="/site.js?v=');
  });

  it("ticket 100: the new button text is written with encodeURIComponent (%20), never searchParams (+ for spaces)", () => {
    const js = read("site.js");
    expect(js).toContain("?text=${encodeURIComponent(");
    expect(js).not.toContain('searchParams.set("text"');
  });

  it("ticket 102: every page asks for the same version of the stylesheet and the script, so a phone never mixes old and new", () => {
    const versions = new Set<string>();
    for (const f of pages) {
      const css = [...read(f).matchAll(/href="\/style\.css(\?v=\w+)?"/g)].map((m) => m[1]);
      expect(css, f).toHaveLength(1);
      expect(css[0], `${f}: style.css needs ?v=`).toBeTruthy();
      versions.add(css[0]!);
      for (const m of read(f).matchAll(/src="\/site\.js(\?v=\w+)?"/g)) versions.add(m[1] ?? "none");
    }
    expect([...versions]).toHaveLength(1);
  });
});
