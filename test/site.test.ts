// Ticket 75: the website (site/, published to disha-dira.com by the Website workflow). Every page links only to files that exist,
// keeps the Meta domain check and the business details Razorpay and Meta look for, and never uses words we have ruled out.
import { describe, expect, it } from "vitest";

// Every file under site/ (names only), and the text of the pages and the stylesheet.
const files = new Set(Object.keys(import.meta.glob("../site/**/*")).map((k) => k.replace("../site/", "")));
const raw = import.meta.glob("../site/*.{html,css}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const pages = [...files].filter((f) => f.endsWith(".html"));
const read = (f: string) => raw[`../site/${f}`];
const exists = (f: string) => files.has(f);
const text = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ");

describe("website", () => {
  it("has the home page and the six policy pages", () => {
    for (const f of ["index.html", "about.html", "contact.html", "terms.html", "privacy.html", "refund.html", "delivery.html", "404.html"])
      expect(pages).toContain(f);
  });

  it("links only to files that exist on the site", () => {
    for (const f of pages) {
      for (const [, ref] of read(f).matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
        const path = ref === "/" ? "index.html" : ref.slice(1);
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

  it("never uses ruled-out words or claims", () => {
    const banned = [/therap/i, /\bSilva\b/i, /angel/i, /remote viewing/i, /guarantee/i, /\bwill (heal|cure)\b/i, /\bcures?\b(?! any)/i,
      /\d+\+?\s*years/i, /\bwe predict\b|\bwill predict\b/i, /black magic/i, /\bhealer for women\b/i];
    for (const f of pages) {
      const t = text(read(f));
      for (const b of banned) expect(t.match(b)?.[0], `${f}: ${b}`).toBeUndefined();
    }
  });
});
