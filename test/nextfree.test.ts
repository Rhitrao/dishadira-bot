// Ticket 81: the website's "Next free call" (GET /api/next-free) and "Hear Shantha" on /coach. The next free call is the earliest ₹99 call
// the bot would offer right now (working hours, the booking lead, days off, time off, holds and bookings), or null; public JSON, no personal
// data, cached 5 minutes, readable from disha-dira.com and www.disha-dira.com only. All data is synthetic.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import app from "../src/index";
import { forgetWelcomeAudio } from "../src/coach";
import { istIso, nextFreeCall } from "../src/nextfree";
import { addPerson, newDb } from "./db";

let db: D1Database;
let close: () => Promise<void>;
beforeEach(async () => {
  ({ db, close } = await newDb());
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await close();
});

const env = (over: Record<string, string> = {}) => ({ DB: db, NEW_BOOKINGS: "true", ...over }) as never;
const at = (ist: string) => Date.parse(`${ist}+05:30`);
const setting = (key: string, value = "") => db.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, '2026-11-01T00:00:00Z')").bind(key, value).run();
const utc = (ms: number) => new Date(ms).toISOString().slice(0, 19) + "Z";
async function booked(ist: string) {
  const who = await addPerson(db, "919800000001");
  await db.prepare("INSERT INTO slots (kind, start_utc, end_utc, owner_id, state) VALUES ('CALL', ?1, ?2, ?3, 'BOOKED')").bind(utc(at(ist)), utc(at(ist) + 15 * 60_000), who).run();
}

describe("the next free call", () => {
  it("is the first call at least an hour ahead, in India time", async () => {
    expect(istIso("2026-11-30T09:15:00Z")).toBe("2026-11-30T14:45:00+05:30");
    // Monday 30 Nov, 1:30 pm: 2:30 is exactly the lead away, so 2:45 is the first that can still be booked.
    expect(await nextFreeCall(env(), at("2026-11-30T13:30:00"))).toBe("2026-11-30T14:45:00+05:30");
    expect(await nextFreeCall(env(), at("2026-11-30T10:00:00"))).toBe("2026-11-30T14:00:00+05:30");
  });

  it("skips times already booked, and time off", async () => {
    await booked("2026-11-30T14:00:00");
    expect(await nextFreeCall(env(), at("2026-11-30T10:00:00"))).toBe("2026-11-30T14:15:00+05:30");
    await setting("timeoff:2026-11-30:1400-1600");
    expect(await nextFreeCall(env(), at("2026-11-30T10:00:00"))).toBe("2026-11-30T16:00:00+05:30");
  });

  it("skips Sundays, evenings and days off", async () => {
    // Saturday 28 Nov, 7:30 pm: closed; Sunday is not a working day; Monday is a day off; so Tuesday 2 pm.
    await setting("holiday:2026-11-30", "family");
    expect(await nextFreeCall(env(), at("2026-11-28T19:30:00"))).toBe("2026-12-01T14:00:00+05:30");
  });

  it("is null with nothing free within 7 days, or while new bookings are paused", async () => {
    for (const d of ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]) await setting(`holiday:${d}`);
    expect(await nextFreeCall(env(), at("2026-11-28T19:30:00"))).toBeNull(); // Monday 7 Dec is more than 7 days away
    await db.prepare("DELETE FROM settings").run();
    expect(await nextFreeCall(env(), at("2026-11-28T19:30:00"))).not.toBeNull();
    expect(await nextFreeCall(env({ NEW_BOOKINGS: "false" }), at("2026-11-28T19:30:00"))).toBeNull();
    await setting("NEW_BOOKINGS", "false");
    expect(await nextFreeCall(env(), at("2026-11-28T19:30:00"))).toBeNull();
  });
});

describe("GET /api/next-free", () => {
  const get = (origin?: string, e = env()) => app.request("https://bot.example.test/api/next-free", { headers: origin ? { Origin: origin } : {} }, e);

  it("answers JSON with the time, cached for 5 minutes, and nothing about anyone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("2026-11-30T10:00:00"));
    const r = await get("https://disha-dira.com");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toContain("application/json");
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(r.headers.get("Vary")).toBe("Origin");
    expect(await r.json()).toEqual({ call: "2026-11-30T14:00:00+05:30" });
  });

  it("is null when there is no slot", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("2026-11-30T10:00:00"));
    expect(await (await get(undefined, env({ NEW_BOOKINGS: "false" }))).json()).toEqual({ call: null });
  });

  it("lets only the website read it from a browser", async () => {
    for (const o of ["https://disha-dira.com", "https://www.disha-dira.com"]) expect((await get(o)).headers.get("Access-Control-Allow-Origin"), o).toBe(o);
    for (const o of ["https://evil.example", "http://disha-dira.com", "https://disha-dira.com.evil.example", "null"]) expect((await get(o)).headers.get("Access-Control-Allow-Origin"), o).toBeNull();
    expect((await get()).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("Hear Shantha on /coach", () => {
  beforeEach(() => forgetWelcomeAudio());
  const coach = (e: Record<string, string> = {}) => app.request("https://bot.example.test/coach", {}, e as never);

  it("shows the player only once her recording is on the website", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200, headers: { "Content-Type": "audio/mpeg" } }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await coach({ SITE_URL: "https://disha-dira.com" });
    const html = await r.text();
    expect(html).toContain('<audio controls preload="none" src="https://disha-dira.com/audio/welcome-en.mp3">');
    expect(html).toContain("Hear Shantha");
    expect(html).not.toMatch(/<script/i);
    expect(r.headers.get("Content-Security-Policy")).toContain("media-src https://disha-dira.com");
    expect(fetchMock).toHaveBeenCalledWith("https://disha-dira.com/audio/welcome-en.mp3", expect.objectContaining({ method: "HEAD" }));
    await coach({ SITE_URL: "https://disha-dira.com" });
    expect(fetchMock).toHaveBeenCalledTimes(1); // asked at most once an hour
  });

  it("shows nothing while the file is missing, or the website does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<h1>Not found</h1>", { status: 404, headers: { "Content-Type": "text/html" } })));
    let r = await coach({ SITE_URL: "https://disha-dira.com" });
    expect(await r.text()).not.toContain("<audio");
    expect(r.headers.get("Content-Security-Policy")).not.toContain("media-src");
    forgetWelcomeAudio();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html></html>", { status: 200, headers: { "Content-Type": "text/html" } }))); // a page, not audio
    expect(await (await coach({ SITE_URL: "https://disha-dira.com" })).text()).not.toContain("<audio");
    forgetWelcomeAudio();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("down"))));
    expect(await (await coach({ SITE_URL: "https://disha-dira.com" })).text()).not.toContain("<audio");
    forgetWelcomeAudio();
    const never = vi.fn();
    vi.stubGlobal("fetch", never);
    r = await coach();
    expect(r.status).toBe(200);
    expect(never).not.toHaveBeenCalled();
  });
});
