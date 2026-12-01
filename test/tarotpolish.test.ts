// Tickets 75–78: the polish list (Rohit, 1 Dec 2026, 19:34: "get done with all the ones that are yours"). The first touch and the first
// reading, the ask at the right moment, the first week and day 30, and calm pieces everywhere. Synthetic data only.
import { describe, expect, it } from "vitest";
import { APP_JS, pageHtml } from "../src/tarot/page";
import { plainStory } from "../src/tarot/story";
import type { Insights } from "../src/tarot/profile";

describe("first touch and first reading (ticket 75)", () => {
  it("opens with a face and one plain line, asks only name and birth date first, then goes straight to the first card", () => {
    for (const words of ["A quiet minute with the cards, just for you", "lotus big", "Add birth time and place (optional, makes it more exact)", "See my first card", "function firstCard()", "beginDaily()"]) expect(APP_JS).toContain(words);
    expect(APP_JS).not.toContain("See my path");
  });
  it("offers the reader's recorded welcome only once the recording is in the Worker", () => {
    expect(pageHtml("910000000000")).toContain('data-welcome=""');
    expect(pageHtml("910000000000", false, "", true)).toContain('data-welcome="1"');
    expect(APP_JS).toContain("/tarot/web/welcome.mp3");
  });
  it("speaks to the person by name from the first words", () => {
    const e = { id: 1, kind: "daily", spread: "daily", theme: null, question: "", day: "2026-12-01", cards: [{ id: "cups03", r: false }], note: null } as never;
    expect(plainStory(e, { firstName: "Asha" } as Insights, [])).toMatch(/^Asha, here is your card for today/);
    expect(plainStory(e, null, [])).toMatch(/^Here is your card for today/);
  });
});
