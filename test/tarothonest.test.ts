// Ticket 107: the tarot game says nothing that reads as a prediction, and the first minute is lighter.
import { describe, expect, it } from "vitest";
import { DECK } from "../src/tarot/deck";
import { APP_JS, pageHtml } from "../src/tarot/page";
import { SPREADS, THEMES } from "../src/tarot/reading";

// Phrases that tell the future or read another person's mind. Advice ("a walk will help you see clearly") stays allowed.
const PREDICTS = /\b((is|are) coming(?! out)|on its way|will turn|will be repaid|will happen|will come back|are returning|help arriving|in store for|destined|is heading|where it leads|near future|next (one to )?three months|over the next|month (one|two|three)|their (feelings|intention|heart)|partner('s)? (heart|intention)|be feeling about me)\b/i;

const offered = [...new Set(Object.values(THEMES).flatMap((t) => t.spreads))];

describe("no predictions in the game's own words (ticket 107)", () => {
  it("the 78 cards' meanings, theme lines and questions", () => {
    for (const c of DECK) {
      for (const text of [c.meaning, c.reversed, c.love, c.work, c.self, c.ask, ...c.up, ...c.rev]) expect(text, `${c.name}: ${text}`).not.toMatch(PREDICTS);
    }
  });
  it("every offered spread: its name, its blurb and each position", () => {
    for (const id of offered) {
      const s = SPREADS[id];
      for (const text of [s.label, s.blurb, ...s.positions.flatMap((p) => [p.name, p.frame])]) expect(text, `${id}: ${text}`).not.toMatch(PREDICTS);
    }
    expect(SPREADS.ppf.positions.map((p) => p.name)).toEqual(["Past", "Present", "Next step"]);
  });
  it("the ready questions are about her own side, never another person's mind or the months ahead", () => {
    for (const q of Object.values(THEMES).flatMap((t) => t.questions)) {
      expect(q, q).not.toMatch(PREDICTS);
      expect(q, q).not.toMatch(/\b(partner|he|she|they|them)\b.*\b(feel|feeling|intention|think)/i);
    }
  });
});

describe("the first minute (ticket 107)", () => {
  it("offers today's card before logging in only when /tarot/today has one", () => {
    expect(pageHtml("910000000000")).toContain('data-today=""');
    expect(pageHtml("910000000000", false, "", false, false, true)).toContain('data-today="1"');
  });
  it("asks for a name gently, hides a zero streak, puts Shantha near the top, folds the signs, and lays the cards out to tap", () => {
    expect(APP_JS).not.toContain("Your full name, as at birth");
    expect(APP_JS).toContain('field("Your name", name');
    expect(APP_JS).toContain("d.streak < 1 ? null");
    expect(APP_JS).not.toContain('det.setAttribute("open", "")');
    expect(APP_JS.indexOf("app.appendChild(coachBox()); // ticket 107")).toBeLessThan(APP_JS.indexOf('"Your themes today"'));
    expect(APP_JS).toContain('S.count === 1 ? "Turn it over" : "Turn them over"');
    expect(APP_JS).toContain("ROWS = [8, 7, 7]");
    expect(() => new Function(APP_JS)).not.toThrow(); // the script still parses
  });
});
