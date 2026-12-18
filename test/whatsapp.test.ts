import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import app from "../src/index";
import { config } from "../src/config";
import { allCopy } from "../src/copy";
import { sendMessage } from "../src/send";
import { newDb } from "./db";

const SECRET = "test-app-secret";
const PHONE = "919999999999"; // synthetic
let db: D1Database;
let close: () => Promise<void>;
let sends: "true" | "false";
let bookings = "false";
let fetchMock: ReturnType<typeof vi.fn>;
let n = 0;

const env = () => ({ DB: db, SENDS: sends, WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: "verify-me", WA_TOKEN: "tok", WA_PHONE_ID: "1000", NEW_BOOKINGS: bookings }) as never;

async function sign(raw: string, secret = SECRET) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  return "sha256=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function post(body: unknown, secret = SECRET) {
  const raw = JSON.stringify(body);
  return app.request("/wa/webhook", { method: "POST", body: raw, headers: { "X-Hub-Signature-256": await sign(raw, secret) } }, env());
}

const wrap = (value: object) => ({ entry: [{ changes: [{ value }] }] });
const now = () => String(Math.floor(Date.now() / 1000));
function inbound(id: string, extra: object, from = PHONE) {
  return wrap({
    contacts: [{ wa_id: from, profile: { name: "Test Person" } }],
    messages: [{ id, from, timestamp: now(), ...extra }],
  });
}
const text = (id: string, body = "hello") => inbound(id, { type: "text", text: { body } });
const button = (id: string, btn: string) => inbound(id, { type: "interactive", interactive: { type: "button_reply", button_reply: { id: btn, title: btn } } });
const listPick = (id: string, row: string) => inbound(id, { type: "interactive", interactive: { type: "list_reply", list_reply: { id: row, title: row } } });

const sent = () => fetchMock.mock.calls.map((c) => JSON.parse((c[1] as { body: string }).body));
const count = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())!.n;

beforeEach(async () => {
  ({ db, close } = await newDb());
  sends = "true";
  bookings = "false";
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: `wamid.OUT${++n}` }] }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await close();
});

describe("GET /wa/webhook verification", () => {
  it("echoes the challenge as plain text for the right token", async () => {
    const res = await app.request("/wa/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345", {}, env());
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("12345");
  });
  it("403s for a wrong token or mode", async () => {
    expect((await app.request("/wa/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1", {}, env())).status).toBe(403);
    expect((await app.request("/wa/webhook?hub.mode=other&hub.verify_token=verify-me&hub.challenge=1", {}, env())).status).toBe(403);
  });
});

describe("POST /wa/webhook", () => {
  it("bad or missing signature -> 401 and nothing stored or sent", async () => {
    const res = await post(text("wamid.A1"), "wrong-secret");
    expect(res.status).toBe(401);
    const raw = JSON.stringify(text("wamid.A2"));
    expect((await app.request("/wa/webhook", { method: "POST", body: raw }, env())).status).toBe(401);
    expect(await count("SELECT COUNT(*) n FROM events")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM messages")).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a validly signed payload we cannot use is acknowledged with 200 and stores nothing", async () => {
    for (const body of [{ entry: "nope" }, {}, [], "x", null, { entry: [null, 5, { changes: "x" }] }]) {
      expect((await post(body)).status).toBe(200);
    }
    const raw = "not json";
    const res = await app.request("/wa/webhook", { method: "POST", body: raw, headers: { "X-Hub-Signature-256": await sign(raw) } }, env());
    expect(res.status).toBe(200);
    expect(await count("SELECT COUNT(*) n FROM events")).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("first message -> greeting with language buttons, sent once; replay sends nothing new", async () => {
    expect((await post(text("wamid.B1"))).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = sent()[0];
    expect(body.to).toBe(PHONE);
    expect(body.interactive.body.text).toContain("booking assistant");
    expect(body.interactive.body.text).toContain("Shantha Rao");
    expect(body.interactive.action.buttons.map((b: { reply: { title: string } }) => b.reply.title)).toEqual(["English", "हिंदी"]);

    expect((await post(text("wamid.B1"))).status).toBe(200); // replay
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await count("SELECT COUNT(*) n FROM events")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM messages WHERE direction = 'OUT'")).toBe(1);

    // a different first-ish message later does not greet again
    await post(button("wamid.B2", "lang_en"));
    expect(sent().filter((b) => b.interactive?.body.text.includes("booking assistant"))).toHaveLength(1);
  });

  it("handles every message in a batch", async () => {
    const other = "919999999998";
    const batch = wrap({
      messages: [
        { id: "wamid.C1", from: PHONE, timestamp: now(), type: "text", text: { body: "hi" } },
        { id: "wamid.C2", from: other, timestamp: now(), type: "text", text: { body: "hi" } },
      ],
    });
    await post(batch);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(2);
  });

  it("stores name, last_user_at and the ad referral source id", async () => {
    await post(inbound("wamid.D1", { type: "text", text: { body: "hi" }, referral: { source_id: "AD_123" } }));
    const c = await db.prepare("SELECT display_name, source_ad_id, last_user_at FROM conversations WHERE wa_id = ?1").bind(PHONE).first<Record<string, string>>();
    expect(c).toMatchObject({ display_name: "Test Person", source_ad_id: "AD_123" });
    expect(c!.last_user_at).toBeTruthy();
  });

  it("keeps the first ad's click id and headline, and a later ad never overwrites them", async () => {
    const other = "919999999997";
    const msg = (id: string, referral: Record<string, string>) => wrap({ messages: [{ id, from: other, timestamp: now(), type: "text", text: { body: "hi" }, referral }] });
    await post(msg("wamid.E1", { source_id: "AD_1", ctwa_clid: "CLID_FIRST", headline: "Feel calmer: book a 15-minute call" }));
    await post(msg("wamid.E2", { source_id: "AD_2", ctwa_clid: "CLID_SECOND", headline: "Another ad" }));
    const c = await db.prepare("SELECT source_ad_id, ad_click_id, ad_headline FROM conversations WHERE wa_id = ?1").bind(other).first<Record<string, string>>();
    expect(c).toEqual({ source_ad_id: "AD_1", ad_click_id: "CLID_FIRST", ad_headline: "Feel calmer: book a 15-minute call" });
  });

  it("button replies route: language -> menu, menu -> booking / list / ask, list row -> answer", async () => {
    await post(text("wamid.E0")); // greeting
    fetchMock.mockClear();

    await post(button("wamid.E1", "lang_en"));
    const menu = sent()[0].interactive.action.buttons.map((b: { reply: { title: string } }) => b.reply.title);
    expect(menu).toEqual(["Book ₹99 call", "Sessions & packages", "Help"]);
    fetchMock.mockClear();

    await post(button("wamid.E2", "menu_book"));
    expect(sent()[0].interactive.body.text).toBe(allCopy.en.bookSoon); // with Talk to a person and Help (ticket 31)
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);
    fetchMock.mockClear();

    await post(button("wamid.E3", "menu_how"));
    const rows = sent()[0].interactive.action.sections[0].rows;
    expect(rows.map((r: { id: string }) => r.id)).toEqual([...config.faqIds.map((id) => `faq_${id}`), "menu_bookings", "menu_person", "menu_lang"]);
    expect(rows.length).toBeLessThanOrEqual(10);
    fetchMock.mockClear();

    await post(listPick("wamid.E4", "faq_price"));
    expect(sent()).toHaveLength(1); // ticket 18: the answer and the menu buttons in one message
    expect(sent()[0].interactive.body.text).toContain("₹99");
    expect(sent()[0].interactive.action.buttons).toHaveLength(3);
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);
  });

  it("free text with no fixed answer -> the 'booking assistant' line with the menu, no item, no promise; a repeat soon after gets nothing (ticket 31)", async () => {
    await post(text("wamid.F0"));
    await post(button("wamid.F1", "lang_en"));
    fetchMock.mockClear();

    await post(text("wamid.F2", "can you sing a song about my problem"));
    expect(sent()).toHaveLength(1);
    expect(sent()[0].interactive.body.text).toBe(allCopy.en.ack);
    expect(sent()[0].interactive.body.text).not.toContain("24 hours");
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);

    await post(text("wamid.F3", "is anyone there"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);
  });

  it("status webhooks update the outbound row and create nothing else", async () => {
    await post(text("wamid.G1"));
    const out = await db.prepare("SELECT wa_message_id FROM messages WHERE direction = 'OUT'").first<{ wa_message_id: string }>();
    const st = (status: string) => wrap({ statuses: [{ id: out!.wa_message_id, status, recipient_id: PHONE }] });

    await post(st("delivered"));
    expect((await db.prepare("SELECT status, delivery FROM messages WHERE wa_message_id = ?1").bind(out!.wa_message_id).first())).toEqual({ status: "SENT", delivery: "delivered" });
    await post(st("read"));
    await post(st("delivered")); // out of order: never downgrades
    expect((await db.prepare("SELECT delivery FROM messages WHERE wa_message_id = ?1").bind(out!.wa_message_id).first())).toEqual({ delivery: "read" });
    await post(wrap({ statuses: [{ id: out!.wa_message_id, status: "failed", recipient_id: PHONE, errors: [{ code: 131026, title: "Message undeliverable" }] }] }));
    expect((await db.prepare("SELECT status, error FROM messages WHERE wa_message_id = ?1").bind(out!.wa_message_id).first())).toEqual({ status: "FAILED", error: "131026 Message undeliverable" }); // ticket 110: Meta's reason

    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM intros")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM sessions")).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the greeting
  });

  it("blocked contact gets nothing (by blocks table)", async () => {
    await db.prepare("INSERT INTO blocks (wa_id, reason, by) VALUES (?1, 'test', 'test')").bind(PHONE).run();
    expect((await post(text("wamid.H1"))).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await count("SELECT COUNT(*) n FROM messages WHERE direction = 'OUT'")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);
    expect((await db.prepare("SELECT mode FROM conversations WHERE wa_id = ?1").bind(PHONE).first())).toEqual({ mode: "BLOCKED" });
  });

  it("SENDS=false -> rows are SKIPPED and Meta is never called", async () => {
    sends = "false";
    await post(text("wamid.I1"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await count("SELECT COUNT(*) n FROM messages WHERE direction = 'OUT' AND status = 'SKIPPED'")).toBe(1);
  });
});

describe("messages written while SENDS was off (ticket 10, step 0)", () => {
  const out = async () => (await db.prepare("SELECT dedupe_key, status FROM messages WHERE direction = 'OUT' ORDER BY id").all<{ dedupe_key: string; status: string }>()).results;
  const greetings = () => sent().filter((b) => b.interactive?.body.text.includes("booking assistant"));

  it("greeting skipped while SENDS was off is sent once SENDS is on, and only once after that", async () => {
    sends = "false";
    await post(text("wamid.S1"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await out()).toEqual([{ dedupe_key: expect.stringMatching(/^greet:/), status: "SKIPPED" }]);

    sends = "true";
    await post(text("wamid.S2"));
    expect(greetings()).toHaveLength(1);
    expect(await count("SELECT COUNT(*) n FROM messages WHERE dedupe_key LIKE 'greet:%'")).toBe(1); // the skipped row was reused
    expect(await count("SELECT COUNT(*) n FROM messages WHERE dedupe_key LIKE 'greet:%' AND status = 'SENT'")).toBe(1);

    await post(text("wamid.S3"));
    await post(text("wamid.S3")); // replay too
    expect(greetings()).toHaveLength(1);
  });

  it("a greeting that Meta refused (FAILED) is tried again on the next message", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 400 }));
    await post(text("wamid.S4"));
    expect((await out())[0].status).toBe("FAILED");
    await post(text("wamid.S5"));
    expect(greetings()).toHaveLength(2); // one refused, one delivered
    expect((await out())[0].status).toBe("SENT");
    await post(text("wamid.S6"));
    expect(greetings()).toHaveLength(2);
  });

  it("an UNKNOWN greeting (timeout) is never sent again", async () => {
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    await post(text("wamid.S7"));
    expect((await out())[0].status).toBe("UNKNOWN");
    await post(text("wamid.S8"));
    expect(greetings()).toHaveLength(1);
  });

  it("the 'booking assistant' line skipped while SENDS was off is sent once it is back on, then not again for a while (ticket 31)", async () => {
    await post(text("wamid.A0")); // greeting, delivered
    await post(button("wamid.A00", "lang_en")); // language chosen: no booking step is open, so typed text gets the acknowledgement
    fetchMock.mockClear();
    sends = "false";
    await post(text("wamid.A1", "my question"));
    expect((await out()).map((r) => r.status)).toEqual(["SENT", "SENT", "SKIPPED"]); // greeting, menu, skipped ack

    sends = "true";
    await post(text("wamid.A2", "my question again"));
    const acks = () => sent().filter((b) => b.interactive?.body?.text === allCopy.en.ack);
    expect(acks()).toHaveLength(1);
    await post(text("wamid.A3", "and again"));
    expect(acks()).toHaveLength(1);
  });
});

describe("sendMessage", () => {
  async function person(lastUserAt: string | null) {
    const r = await db.prepare("INSERT INTO conversations (wa_id, last_user_at) VALUES (?1, ?2)").bind(PHONE, lastUserAt).run();
    return r.meta.last_row_id;
  }

  it("blocks free-form outside 24h and raises attention; allows it inside", async () => {
    const old = new Date(Date.now() - 25 * 3600_000).toISOString();
    const id = await person(old);
    expect(await sendMessage(env(), id, { type: "text", text: "hi" }, "k1")).toBe("WINDOW_CLOSED");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await count("SELECT COUNT(*) n FROM messages")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM attention WHERE kind = 'OUTSIDE_WINDOW'")).toBe(1);

    await db.prepare("UPDATE conversations SET last_user_at = ?2 WHERE id = ?1").bind(id, new Date().toISOString()).run();
    expect(await sendMessage(env(), id, { type: "text", text: "hi" }, "k1")).toBe("SENT");
    expect(await sendMessage(env(), id, { type: "text", text: "hi" }, "k1")).toBe("DUPLICATE");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("unapproved template raises attention instead of sending, even outside the window", async () => {
    const id = await person(null);
    expect(await sendMessage(env(), id, { type: "template", name: "call_booked", params: ["x"] }, "t1")).toBe("TEMPLATE_UNAPPROVED");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await count("SELECT COUNT(*) n FROM attention WHERE kind = 'TEMPLATE_UNAPPROVED'")).toBe(1);
  });

  it("timeout -> UNKNOWN with no resend; 4xx -> FAILED", async () => {
    const id = await person(new Date().toISOString());
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await sendMessage(env(), id, { type: "text", text: "a" }, "u1")).toBe("UNKNOWN");
    expect(await sendMessage(env(), id, { type: "text", text: "a" }, "u1")).toBe("DUPLICATE");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 400 }));
    expect(await sendMessage(env(), id, { type: "text", text: "b" }, "u2")).toBe("FAILED");
  });

  it("builds list, CTA and approved-template payloads within Meta limits", async () => {
    const { buildPayload } = await import("../src/send");
    expect(config.graphVersion).toBe("v26.0");
    const list = buildPayload({ type: "list", body: "x", button: "Pick a time", rows: [{ id: "a", title: "t" }] }, PHONE) as { interactive: { action: { button: string; sections: { title: string }[] } } };
    expect(list.interactive.action.sections[0].title).toBe("Pick a time"); // v26 docs: section title required
    expect(list.interactive.action.sections[0].title.length).toBeLessThanOrEqual(24);
    expect(() => buildPayload({ type: "list", body: "x", button: "a button text over twenty", rows: [{ id: "a", title: "t" }] }, PHONE)).toThrow();
    expect(() => buildPayload({ type: "buttons", body: "x", buttons: [1, 2, 3, 4].map((i) => ({ id: `${i}`, title: "t" })) }, PHONE)).toThrow();
    expect(() => buildPayload({ type: "list", body: "x", button: "b", rows: Array.from({ length: 11 }, (_, i) => ({ id: `${i}`, title: "t" })) }, PHONE)).toThrow();
    expect(() => buildPayload({ type: "cta", body: "x", label: "a label way over twenty", url: "https://example.com" }, PHONE)).toThrow();
    const cta = buildPayload({ type: "cta", body: "x", label: "Pay now", url: "https://example.com/p" }, PHONE) as { interactive: { type: string } };
    expect(cta.interactive.type).toBe("cta_url");
    const tpl = buildPayload({ type: "template", name: "reminder", params: ["a"] }, PHONE) as { template: { name: string } };
    expect(tpl.template.name).toBe("reminder");
  });
});

describe("session offer follow-up", () => {
  const tap = (id: string) => inbound(id, { type: "button", button: { payload: "Choose a time", text: "Choose a time" } });
  const lists = () => sent().filter((b) => b.interactive?.type === "list" && b.interactive.action.sections[0].rows[0].id.startsWith("sess_offer_")); // the options: single, 10 or 20

  // A greeted person with an intro CALLED_SESSION and a session in the given state.
  async function offered(state = "OFFERED") {
    bookings = "true";
    await post(text("wamid.SEED")); // creates the conversation + greeting
    await post(button("wamid.SEEDL", "lang_en")); // language chosen, so no step is open
    const conv = (await db.prepare("SELECT id FROM conversations WHERE wa_id = ?1").bind(PHONE).first<{ id: number }>())!.id;
    const intro = await db.prepare("INSERT INTO intros (conversation_id, service, state) VALUES (?1, 'PROTECTION', 'CALLED_SESSION')").bind(conv).run();
    await db.prepare("INSERT INTO sessions (conversation_id, intro_id, service, state) VALUES (?1, ?2, 'PROTECTION', ?3)").bind(conv, intro.meta.last_row_id, state).run();
    fetchMock.mockClear();
    return conv;
  }

  it("a text reply after an offer shows the options again, no attention item", async () => {
    await offered();
    await post(text("wamid.F1", "ok please"));
    expect(lists()).toHaveLength(1);
    expect(lists()[0].interactive.action.sections[0].rows.map((r: { id: string }) => r.id)).toEqual([expect.stringMatching(/^sess_offer_\d+$/), "go_p10", "go_p20"]);
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);
  });

  it("a template quick-reply tap gets the options", async () => {
    await offered();
    expect((await post(tap("wamid.F2"))).status).toBe(200);
    expect(lists()).toHaveLength(1);
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);
  });

  it("an offer whose hold lapsed without payment still gets the list", async () => {
    await offered("HELD"); // no live hold on the slot
    await post(text("wamid.F3", "hello again"));
    expect(lists()).toHaveLength(1);
  });

  it("no open offer: unchanged (free text -> attention + ack, a stray button tap is ignored into the same path)", async () => {
    bookings = "true";
    await post(text("wamid.G0")); // greeting
    await post(button("wamid.G00", "lang_en"));
    fetchMock.mockClear();
    await post(text("wamid.G1", "hello, can you help me"));
    expect(lists()).toHaveLength(0);
    expect(await count("SELECT COUNT(*) n FROM attention WHERE kind = 'FREE_TEXT'")).toBe(0); // no item since ticket 31
    expect(sent()[0].interactive.body.text).toBeTruthy();
  });

  it("an offer for someone else is not used", async () => {
    await offered();
    await post(inbound("wamid.H1", { type: "text", text: { body: "hi" } }, "919999999998"));
    await post(inbound("wamid.H2", { type: "text", text: { body: "hi again" } }, "919999999998"));
    expect(lists()).toHaveLength(0);
  });
});


describe("webhook payloads we do not use (ticket 09)", () => {
  const field = (name: string, value: object) => ({ entry: [{ id: "1", changes: [{ field: name, value }] }] });
  const events = async () => (await db.prepare("SELECT event_key, status, error, payload FROM events ORDER BY id").all<{ event_key: string; status: string; error: string | null; payload: string }>()).results;

  it("other fields (calls, security, account_update, template status) return 200 and do nothing", async () => {
    for (const [name, value] of [
      ["calls", { calls: [{ id: "wacid.1", from: PHONE, event: "connect" }] }],
      ["security", { event: "PIN_CHANGED" }],
      ["account_update", { event: "PARTNER_REMOVED" }],
      ["message_template_status_update", { event: "APPROVED", message_template_name: "reminder" }],
      ["phone_number_quality_update", {}],
      ["something_new_in_v27", "not even an object"],
    ] as const) {
      expect((await post(field(name, value as object))).status, name).toBe(200);
    }
    expect(await count("SELECT COUNT(*) n FROM events")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a field-less change in the old shape (the existing fixtures) is still processed", async () => {
    expect((await post(text("wamid.F1"))).status).toBe(200);
    expect(await count("SELECT COUNT(*) n FROM messages WHERE direction = 'IN'")).toBe(1);
  });

  it("one message that fails the schema is skipped with a reason code, the rest of the batch runs, and a redelivery adds no rows", async () => {
    const other = "919999999998";
    const batch = field("messages", {
      messages: [
        { id: "wamid.G1", from: PHONE, timestamp: now(), type: "text", text: { body: "hi" } },
        { id: "wamid.G2", from: other, timestamp: now(), type: "text", text: { body: 42 } }, // body is not a string
        { from: other, type: "text" }, // no id
        "garbage",
        { id: "wamid.G3", from: other, timestamp: now(), type: "text", text: { body: "hi" } },
      ],
      statuses: [{ id: "wamid.OUTX" }, { id: "wamid.OUTY", status: "delivered" }],
    });
    expect((await post(batch)).status).toBe(200);
    expect(await count("SELECT COUNT(*) n FROM messages WHERE direction = 'IN'")).toBe(2); // G1 and G3
    const rows = (await events()).filter((r) => r.event_key.startsWith("skip:"));
    expect(rows).toHaveLength(4); // G2, no id, "garbage", the status without a status
    expect(rows.every((r) => r.error === "SCHEMA_INVALID" && r.status === "PROCESSED")).toBe(true);
    expect(rows.map((r) => r.event_key)).toContain("skip:wamid.G2");
    expect(JSON.stringify(rows)).not.toContain(PHONE);
    expect(JSON.stringify(rows)).not.toContain(other);

    const before = await count("SELECT COUNT(*) n FROM events");
    expect((await post(batch)).status).toBe(200);
    expect(await count("SELECT COUNT(*) n FROM events")).toBe(before);
  });

  it("a signature failure is still 401, even for a payload we would ignore", async () => {
    expect((await post(field("calls", {}), "wrong-secret")).status).toBe(401);
  });
});

describe("usernames and BSUID (ticket 09)", () => {
  const BSUID = "IN.AAAAAAAAAAAAAAAAAAAA"; // synthetic
  const skips = async () => (await db.prepare("SELECT event_key, error FROM events WHERE event_key LIKE 'skip:%' ORDER BY id").all<{ event_key: string; error: string }>()).results;

  it("a message with no `from`, only a user id, is skipped as NO_PHONE: no crash, no conversation, nothing sent", async () => {
    const body = wrap({
      contacts: [{ profile: { name: "Someone", username: "someone" }, user_id: BSUID }],
      messages: [{ id: "wamid.U1", from_user_id: BSUID, timestamp: now(), type: "text", text: { body: "hi" } }],
    });
    expect((await post(body)).status).toBe(200);
    expect(await skips()).toEqual([{ event_key: "skip:wamid.U1", error: "NO_PHONE" }]);
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a BSUID where the phone number used to be is skipped too", async () => {
    expect((await post(wrap({ messages: [{ id: "wamid.U2", from: BSUID, from_user_id: BSUID, timestamp: now(), type: "text", text: { body: "hi" } }] }))).status).toBe(200);
    expect(await skips()).toEqual([{ event_key: "skip:wamid.U2", error: "NO_PHONE" }]);
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(0);
  });

  it("a normal message that also carries user_id is handled as before (the phone number is still the key)", async () => {
    const body = wrap({
      contacts: [{ profile: { name: "Test Person", username: "tp" }, wa_id: PHONE, user_id: BSUID, parent_user_id: "IN.parent" }],
      messages: [{ id: "wamid.U3", from: PHONE, from_user_id: BSUID, timestamp: now(), type: "text", text: { body: "hi" } }],
      statuses: [{ id: "wamid.OUTZ", status: "delivered", recipient_id: PHONE, recipient_user_id: BSUID }],
    });
    expect((await post(body)).status).toBe(200);
    expect(await skips()).toEqual([]);
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1); // the greeting
  });

  it("system messages (number or user id changed) are skipped, not treated as customer text", async () => {
    const body = wrap({
      messages: [{ id: "wamid.U4", from: PHONE, timestamp: now(), type: "system", system: { body: "User changed from A to B", type: "user_changed_user_id", user_id: BSUID, previous_user_id: "IN.old" } }],
    });
    expect((await post(body)).status).toBe(200);
    expect(await skips()).toEqual([{ event_key: "skip:wamid.U4", error: "SYSTEM_MESSAGE" }]);
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(0);
  });

  it("a status for a BSUID recipient with no phone number is accepted", async () => {
    const body = wrap({ statuses: [{ id: "wamid.OUTQ", status: "read", recipient_user_id: BSUID }] });
    expect((await post(body)).status).toBe(200);
    expect(await skips()).toEqual([]);
  });
});
