// Ticket 105: the tarot game's "Talk to Shantha" screen: its WhatsApp buttons carry the code TG (where she came from), a "Book a tarot
// reading" button, and with PAY_AFTER on it says the first call is paid after it.
import { describe, expect, it } from "vitest";
import app from "../src/index";
import { APP_JS, pageHtml } from "../src/tarot/page";
import { newDb } from "./db";

describe("Talk to Shantha", () => {
  it("both buttons carry the code TG", () => {
    expect(APP_JS).toContain('waLink("Book a call · TG")');
    expect(APP_JS).toContain('waLink("READING · TG")');
    expect(APP_JS).toContain("Book a tarot reading");
  });
  it("PAY_AFTER reaches the page, and the page words follow it", async () => {
    expect(pageHtml("910000000000", false, "", false, true)).toContain('data-after="1"');
    expect(pageHtml("910000000000")).toContain('data-after=""');
    expect(APP_JS).toContain("You pay for the first call only after it");
    expect(APP_JS).not.toMatch(/₹(99|299|599)\b/); // ticket 73: no call or reading price in the game
    const { db, close } = await newDb();
    const env = { DB: db, TAROT_GAME: "true", PAY_AFTER: "true", PUBLIC_URL: "https://bot.example" } as never;
    const res = await app.request("https://bot.example/tarot", {}, env);
    expect(await res.text()).toContain('data-after="1"');
    await close();
  });
});
