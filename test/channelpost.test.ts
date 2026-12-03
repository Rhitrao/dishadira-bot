// Ticket 93: the channel posts, written ahead at 5 am IST.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import type { Env } from "../src/env";
import { runDailyJobs } from "../src/index";
import { dayPlan } from "../src/tarot/channel";
import { composePost, postFor, rulesBody, writeAhead, writePost } from "../src/tarot/channelpost";
import { newDb } from "./db";

const post = (input: object) =>
  new Response(JSON.stringify({ content: [{ type: "tool_use", name: "write_post", input }], stop_reason: "tool_use", usage: { input_tokens: 500, output_tokens: 150 } }), { status: 200 });
const BODY = "A gentle morning for anyone who has been carrying too much. This card asks you to put one thing down and notice how much lighter the day feels. "
  + "You do not have to solve everything before noon. Pick the one task that matters, give it your full attention, and let the rest wait its turn. "
  + "Small, steady care is still care, and it counts.";
const GOOD = { body: BODY, question: "What one thing can I put down today?", questionHi: "आज मैं कौन सी एक चीज़ छोड़ सकती हूँ?" };
// 5:10 am IST on 15 Jan 2027 (Makar Sankranti; the card is the Five of Wands).
const NOW = Date.parse("2027-01-15T05:10:00+05:30");

let db: D1Database, close: () => Promise<void>, fetchMock: ReturnType<typeof vi.fn>;
const env = (over: Partial<Env> = {}) => ({ DB: db, PUBLIC_URL: "https://bot.example", TAROT_CHANNEL: "true", TAROT_AI: "true", ANTHROPIC_API_KEY: "k", ...over }) as unknown as Env;
beforeEach(async () => {
  ({ db, close } = await newDb());
  fetchMock = vi.fn(async () => post(GOOD));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await close();
});

describe("the channel posts", () => {
  it("writes today and the next 6 days at 5 am, once, with the code's own top line and footer", async () => {
    expect(await runDailyJobs(env(), NOW)).toEqual(["channel"]);
    const rows = await db.prepare("SELECT day, by FROM channel_posts ORDER BY day").all<{ day: string; by: string }>();
    expect(rows.results.map((r) => r.day)).toEqual(["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18", "2027-01-19", "2027-01-20", "2027-01-21"]);
    expect(rows.results.every((r) => r.by === "ai")).toBe(true);
    const p = (await postFor(db, "2027-01-15"))!;
    expect(p.card_id).toBe("wands05");
    expect(p.kind).toBe("Festival: Makar Sankranti / Pongal");
    expect(p.text).toContain("*Friday, 15 January 2027*\nMakar Sankranti / Pongal: *Five of Wands*");
    expect(p.text).toContain(BODY);
    expect(p.text).toContain("_आज मैं कौन सी एक चीज़ छोड़ सकती हूँ?_");
    expect(p.text).toContain("Day number 9: completion and compassion");
    expect(p.text).toContain("https://bot.example/tarot?ref=ch-2027-01-15");
    expect(p.text.endsWith("_A reflection, not a prediction._")).toBe(true);
    // The same day again: nothing new (the job is claimed), and the next day only the new seventh day is written.
    expect(await runDailyJobs(env(), NOW + 3_600_000)).toEqual([]);
    expect(await writeAhead(env(), NOW + 86_400_000)).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });

  it("does nothing while TAROT_CHANNEL is not \"true\"", async () => {
    expect(await runDailyJobs(env({ TAROT_CHANNEL: "false" }), NOW)).toEqual([]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM channel_posts").first<number>("n")).toBe(0);
  });

  it("falls back to the rule-built middle when the assistant is off, fails, or writes something unsafe", async () => {
    expect(await writePost(env({ TAROT_AI: "false" }), db, "2027-01-16", NOW)).toBe("rules");
    fetchMock.mockImplementation(async () => new Response("no", { status: 500 }));
    expect(await writePost(env(), db, "2027-01-17", NOW)).toBe("rules");
    fetchMock.mockImplementation(async () => post({ ...GOOD, body: `${BODY} Wear a black thread against the evil eye and black magic.` }));
    expect(await writePost(env(), db, "2027-01-18", NOW)).toBe("rules");
    fetchMock.mockImplementation(async () => post({ ...GOOD, body: "Too short." }));
    expect(await writePost(env(), db, "2027-01-19", NOW)).toBe("rules");
    const p = dayPlan("2027-01-16")!;
    expect((await postFor(db, "2027-01-16"))!.text).toBe(composePost(env(), p, rulesBody(p), p.card.ask));
    const audits = await db.prepare("SELECT action FROM audit_log WHERE action LIKE 'CHANNEL_POST%' ORDER BY id").all<{ action: string }>();
    expect(audits.results.map((a) => a.action)).toEqual(["CHANNEL_POST_FAILED", "CHANNEL_POST", "CHANNEL_POST_REJECTED", "CHANNEL_POST", "CHANNEL_POST_REJECTED"]);
  });

  it("never writes over a post a person edited, and has no post outside 2027-2030", async () => {
    await db.prepare("INSERT INTO channel_posts (day, card_id, kind, text, by, edited_by, created_at, updated_at) VALUES ('2027-01-15', 'wands05', 'x', 'Amma wrote this', 'person', 'Rohit', 'a', 'a')").run();
    expect(await writePost(env(), db, "2027-01-15", NOW)).toBe("kept");
    expect((await postFor(db, "2027-01-15"))!.text).toBe("Amma wrote this");
    expect(await writePost(env(), db, "2026-12-31", NOW)).toBeNull();
  });

  it("gives the assistant the card's earlier posts so it does not repeat itself", async () => {
    await writePost(env(), db, "2027-01-15", NOW);
    // Find the next day the Five of Wands comes back and write it: the request carries the earlier body.
    let d = "2027-01-16";
    for (let i = 0; i < 400 && dayPlan(d)!.card.id !== "wands05"; i++) d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    expect(dayPlan(d)!.card.id).toBe("wands05");
    await writePost(env(), db, d, NOW);
    const sent = JSON.parse(fetchMock.mock.calls.at(-1)![1].body as string);
    expect(sent.messages[0].content).toContain("earlier posts");
    expect(sent.messages[0].content).toContain("A gentle morning for anyone");
  });
});
