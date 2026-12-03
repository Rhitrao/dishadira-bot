// Ticket 94: the console's Channel posts page (owner only) and the public /tarot/today page. Synthetic data only.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../src/index";
import { writeAhead } from "../src/tarot/channelpost";
import { plainText } from "../src/tarot/channel-page";
import { ConsoleHarness, OWNER, PRAC } from "./console-env";

// 15 Jan 2027, 7 am IST: Makar Sankranti, the Five of Wands.
const NOW = Date.parse("2027-01-15T01:30:00Z");
const h = new ConsoleHarness();
beforeEach(() => h.start(NOW));
afterEach(() => h.stop());
const decode = (t: string) => t.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");

describe("the Channel posts page", () => {
  it("shows the next 7 posts with their picture to the owner, saves edits as the person's, and marks posted", async () => {
    h.vars = { TAROT_CHANNEL: "true", TAROT_GAME: "true", CHANNEL_URL: "https://whatsapp.com/channel/TEST" };
    await writeAhead(h.env(), NOW);
    const page = decode(await (await h.get("/app/channel")).text());
    expect(page).toContain("Friday, 15 January 2027 · Festival: Makar Sankranti / Pongal · Five of Wands");
    expect(page).toContain('/tarot/card/wands05.jpg" download="2027-01-15-wands05.jpg"');
    expect(page).toContain("Built from the card library");
    expect(page).toContain('href="https://whatsapp.com/channel/TEST"');
    expect((page.match(/<article class="card">/g) ?? []).length).toBe(7);
    expect(decode(await (await h.get("/app/payments")).text())).toContain('href="/app/channel"');

    const csrf = await h.tokenFor(OWNER, "channel:2027-01-15");
    expect((await h.post("/app/channel", { csrf, day: "2027-01-15", do: "save", text: "Amma's own words for today." })).status).toBe(303);
    expect((await h.post("/app/channel", { csrf, day: "2027-01-15", do: "posted" })).headers.get("Location")).toBe("/app/channel?ok=posted");
    const row = await h.db.prepare("SELECT text, by, edited_by, posted_at FROM channel_posts WHERE day = '2027-01-15'").first<Record<string, string>>();
    expect(row).toMatchObject({ text: "Amma's own words for today.", by: "person", edited_by: OWNER, posted_at: expect.any(String) });
    // The 5 am job never writes over it.
    await writeAhead(h.env(), NOW + 86_400_000);
    expect((await h.db.prepare("SELECT text FROM channel_posts WHERE day = '2027-01-15'").first<{ text: string }>())!.text).toBe("Amma's own words for today.");

    expect((await h.post("/app/channel", { csrf: "nope", day: "2027-01-15", do: "save", text: "x" })).status).toBe(403);
    expect((await h.post("/app/channel", { csrf, day: "2020-01-01", do: "save", text: "x" })).status).toBe(400);
  });

  it("is the owner's only", async () => {
    h.vars = { TAROT_CHANNEL: "true" };
    expect((await h.get("/app/channel", PRAC)).status).toBe(403);
  });
});

describe("/tarot/today", () => {
  it("shows today's card picture and post, without the WhatsApp marks or the link line, with its own buttons", async () => {
    h.vars = { TAROT_CHANNEL: "true", TAROT_GAME: "true", CHANNEL_URL: "https://whatsapp.com/channel/TEST" };
    const res = await app.request("https://bot.example/tarot/today", {}, h.env());
    expect(res.status).toBe(200);
    const t = decode(await res.text());
    expect(t).toContain("<title>Today's card: Five of Wands · Disha Dira</title>");
    expect(t).toContain("/tarot/card/wands05.jpg");
    expect(t).toContain("Friday, 15 January 2027");
    expect(t).not.toContain("*Friday");
    expect(t).toContain('href="/tarot?ref=today-2027-01-15"');
    expect(t).toContain("Get this card every morning on WhatsApp");
    expect(t.match(/A reflection, not a prediction/g)?.length).toBe(1);
  });
  it("is a 404 while TAROT_CHANNEL is not \"true\"", async () => {
    h.vars = { TAROT_GAME: "true" };
    expect((await app.request("https://bot.example/tarot/today", {}, h.env())).status).toBe(404);
  });
  it("turns WhatsApp bold and italic into plain words", () => {
    expect(plainText("*Friday, 15 January 2027*\nCard: *The Star*\n_What can I let go of?_")).toBe("Friday, 15 January 2027\nCard: The Star\nWhat can I let go of?");
  });
});
