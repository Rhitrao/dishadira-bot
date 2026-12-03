// Ticket 95: "Today's card" in the chat, the 6:25 am post for the Channel's posters, their "Posted" button, and the counts. Synthetic only.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { runDailyJobs } from "../src/index";
import { caption, channelCounts, isTodayWord, nudgePosters } from "../src/tarot/channelbot";
import { writeAhead } from "../src/tarot/channelpost";
import { Wa } from "./wa";

const w = new Wa();
// 15 Jan 2027, 6:30 am IST (Makar Sankranti; the Five of Wands).
const AT = Date.parse("2027-01-15T01:00:00Z");
beforeEach(async () => {
  await w.start();
  vi.setSystemTime(AT);
  w.tarotGame = "true";
  w.extra = { TAROT_CHANNEL: "true", CHANNEL_URL: "https://whatsapp.com/channel/TEST" };
});
afterEach(() => w.stop());

describe("Today's card in the chat", () => {
  it("knows the words", () => {
    for (const t of ["Today's card", "todays card", "TODAY’S CARD!", "Send me today's card", "daily card", "आज का कार्ड"]) expect(isTodayWord(t)).toBe(true);
    for (const t of ["tarot", "card", "today I feel sad", "what is today's card about my ex"]) expect(isTodayWord(t)).toBe(false);
  });

  it("sends the card's picture with the post as its caption, then the login button and the Channel, and counts it", async () => {
    const from = await w.greeted();
    await w.typed(from, "Today's card");
    const [img, more] = w.sent();
    expect(img.type).toBe("image");
    expect(img.image.link).toBe("https://bot.example.test/tarot/card/wands05.jpg");
    expect(img.image.caption).toContain("Makar Sankranti / Pongal: *Five of Wands*");
    expect(img.image.caption.length).toBeLessThanOrEqual(1024);
    expect(more.interactive.type).toBe("cta_url");
    expect(more.interactive.body.text).toContain("https://whatsapp.com/channel/TEST");
    expect(await w.count("SELECT COUNT(*) AS n FROM channel_events WHERE kind = 'today' AND ref = '2027-01-15'")).toBe(1);
  });

  it("works as the very first message too (the ad's prefilled text), and goes the usual way while TAROT_CHANNEL is off", async () => {
    const from = w.newPhone();
    await w.typed(from, "Today's card");
    expect(w.sent().some((p) => p.type === "image")).toBe(false); // the language question comes first
    await w.tap(from, "lang_en");
    expect(w.sent().some((p) => p.type === "image" && p.image.link.endsWith("/wands05.jpg"))).toBe(true);

    w.extra = {};
    const other = await w.greeted();
    await w.typed(other, "Today's card");
    expect(w.sent().some((p) => p.type === "image")).toBe(false);
  });
});

describe("the posters", () => {
  it("at 6:25 the poster with an open window gets the post and a Posted button; Posted marks it", async () => {
    const poster = await w.greeted();
    const outside = w.newPhone();
    await w.db.prepare("INSERT INTO conversations (wa_id, display_name, last_user_at) VALUES (?1, 'P2', '2027-01-13T00:00:00Z')").bind(outside).run();
    w.extra = { ...w.extra, TAROT_CHANNEL_POSTERS: `+${poster}, ${outside}` };
    await writeAhead(w.env(), AT);
    expect(await runDailyJobs(w.env(), AT)).toEqual(["channel", "channel-nudge"]); // 6:30 am: the 5 am job (nothing new to write) and the nudge
    const sent = w.sent();
    expect(sent.map((p) => p.to)).toEqual([poster, poster]);
    expect(sent[0].image.caption).toContain("Five of Wands");
    expect(sent[1].interactive.action.buttons[0].reply.id).toBe("ch_posted_2027-01-15");
    await w.tap(poster, "ch_posted_2027-01-15");
    expect(w.last().text.body).toBe("Thank you. Marked as posted.");
    expect(await w.db.prepare("SELECT posted_at FROM channel_posts WHERE day = '2027-01-15'").first<string>("posted_at")).toBeTruthy();
    // Once posted, no nudge again.
    expect(await nudgePosters(w.env(), AT + 60_000)).toBe(0);
  });

  it("a Posted tap from anyone else changes nothing", async () => {
    const someone = await w.greeted();
    await writeAhead(w.env(), AT);
    await w.tap(someone, "ch_posted_2027-01-15");
    expect(await w.db.prepare("SELECT posted_at FROM channel_posts WHERE day = '2027-01-15'").first<string | null>("posted_at")).toBeNull();
  });
});

describe("the counts", () => {
  it("counts our own refs on /tarot (no one's number) and shows the week on the console's numbers", async () => {
    for (const ref of ["ch-2027-01-14", "today-2027-01-15", "evil", "ch-2027-01-15"]) await app.request(`https://bot.example.test/tarot?ref=${ref}`, {}, w.env());
    await w.db.prepare("INSERT INTO conversations (wa_id, source_ad_id, created_at) VALUES ('910000000001', 'ad1', '2027-01-14T00:00:00Z')").run();
    expect(await channelCounts(w.db, AT)).toEqual({ link: 3, today: 0, ads: 1 });
  });
  it("keeps a picture's caption within 1,024 characters", () => {
    const long = `Top\n\n${"word ".repeat(220)}\n\nLink: https://x.example/tarot\n\n_A reflection, not a prediction._`;
    expect(caption(long).length).toBeLessThanOrEqual(1024);
    expect(caption("short")).toBe("short");
  });
});
