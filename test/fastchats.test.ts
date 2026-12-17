// Ticket 110: Shantha sees whether her reply reached the person (WhatsApp's ticks), the owner also sees Meta's reason when it didn't, and
// the test and live Workers run next to their database (Smart Placement). All people and numbers are synthetic; Meta is a fake.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsoleHarness, OWNER, PRAC } from "./console-env";
import toml from "../wrangler.toml?raw";

const h = new ConsoleHarness();
const NOW = Date.parse("2026-12-16T06:00:00Z");
beforeEach(() => h.start(NOW));
afterEach(() => h.stop());

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
async function chat(waId: string) {
  const id = (
    await h.db.prepare("INSERT INTO conversations (wa_id, display_name, mode, human_since, last_user_at, greeted_at) VALUES (?1, 'Meera Test', 'HUMAN', ?2, ?2, ?2)").bind(waId, iso(NOW - 3_600_000)).run()
  ).meta.last_row_id as number;
  await h.db.prepare("INSERT INTO messages (conversation_id, direction, wa_message_id, kind, body, status, created_at) VALUES (?1, 'IN', ?2, 'text', 'I need a counsellor', 'RECEIVED', ?3)").bind(id, `wamid.in${id}`, iso(NOW - 3_600_000)).run();
  await h.db.prepare("INSERT INTO attention (kind, target) VALUES ('HUMAN_REQUEST', ?1)").bind(`conv:${id}`).run();
  return id;
}
const csrfOf = (page: string) => /action="\/app\/inbox\/\d+\/reply"><input type="hidden" name="csrf" value="([^"]+)"/.exec(page)?.[1] ?? "";
async function reply(id: number, text: string) {
  const page = await (await h.get(`/app/inbox/${id}`, PRAC)).text();
  return h.post(`/app/inbox/${id}/reply`, { csrf: csrfOf(page), text, seen: "" }, PRAC);
}
const out = (id: number) => `SELECT id FROM messages WHERE conversation_id = ${id} AND direction = 'OUT' AND dedupe_key LIKE 'admin-reply:inbox:%'`;

describe("is my reply delivered?", { timeout: 30_000 }, () => {
  it("her reply shows Sent, then Delivered and Read as WhatsApp reports them", async () => {
    const id = await chat("910000000021");
    expect((await reply(id, "Namaste, this is Shantha.")).status).toBe(303);
    expect(await (await h.get(`/app/inbox/${id}`, PRAC)).text()).toContain("Sent ✓");
    await h.db.prepare(`UPDATE messages SET delivery = 'delivered' WHERE id IN (${out(id)})`).run();
    expect(await (await h.get(`/app/inbox/${id}`, PRAC)).text()).toContain("Delivered ✓✓");
    await h.db.prepare(`UPDATE messages SET delivery = 'read' WHERE id IN (${out(id)})`).run();
    expect(await (await h.get(`/app/inbox/${id}`, PRAC)).text()).toContain("Read ✓✓");
  });

  it("a reply that failed says so; the owner also sees Meta's reason, she doesn't", async () => {
    const id = await chat("910000000022");
    await reply(id, "Namaste, this is Shantha.");
    await h.db.prepare(`UPDATE messages SET status = 'FAILED', delivery = 'failed', error = '131026 Message undeliverable' WHERE id IN (${out(id)})`).run();
    const hers = await (await h.get(`/app/inbox/${id}`, PRAC)).text();
    expect(hers).toContain("Message not delivered");
    expect(hers).not.toContain("131026");
    expect(hers).not.toContain("Delivered ✓✓");
    expect(await (await h.get(`/app/inbox/${id}`, OWNER)).text()).toContain("Message not delivered (131026 Message undeliverable)");
  });

  it("when Meta refuses the message at once, its reason is kept on the message and the text stays in the box", async () => {
    const id = await chat("910000000023");
    const page = await (await h.get(`/app/inbox/${id}`, PRAC)).text();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: 131030, message: "Recipient phone number not in allowed list" } }), { status: 400 })));
    const res = await h.post(`/app/inbox/${id}/reply`, { csrf: csrfOf(page), text: "Namaste, this is Shantha.", seen: "" }, PRAC);
    expect(await res.text()).toContain("Namaste, this is Shantha.");
    expect(await h.db.prepare(`SELECT status, error FROM messages WHERE id IN (${out(id)})`).first()).toEqual({ status: "FAILED", error: "131030 Recipient phone number not in allowed list" });
  });

  it("the test and live Workers run next to their database (Smart Placement)", () => {
    for (const env of ["test", "live"]) {
      const block = toml.split(`[env.${env}]`)[1].split("\n[")[0];
      expect(block).toContain('placement = { mode = "smart" }');
    }
  });
});

describe("a reply cut off half-way is never lost", { timeout: 30_000 }, () => {
  async function stuckRow(id: number, text: string, status: string, ageMs: number) {
    const page = await (await h.get(`/app/inbox/${id}`, PRAC)).text();
    const member = (await h.db.prepare("SELECT id FROM members WHERE email = ?1").bind(PRAC).first<{ id: number }>())!.id;
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
    const at = iso(NOW - ageMs);
    await h.db
      .prepare("INSERT INTO messages (conversation_id, direction, dedupe_key, kind, body, status, created_at, updated_at) VALUES (?1, 'OUT', ?2, 'text', ?3, ?4, ?5, ?5)")
      .bind(id, `admin-reply:inbox:${id}:m${member}:${hash}`, text, status, at)
      .run();
    return page;
  }

  it("a reply left PENDING (the first tap was cut off) shows 'Not sent' and goes when she sends it again", async () => {
    const id = await chat("910000000031");
    const page = await stuckRow(id, "Hi I am available from 2 pm on 20 Dec, please confirm", "PENDING", 5 * 60_000);
    expect(await (await h.get(`/app/inbox/${id}`, PRAC)).text()).toContain("Not sent. Please send it again.");
    const res = await h.post(`/app/inbox/${id}/reply`, { csrf: csrfOf(page), text: "Hi I am available from 2 pm on 20 Dec, please confirm", seen: "" }, PRAC);
    expect(res.headers.get("Location")).toBe(`/app/inbox/${id}?m=sent`);
    expect(await h.db.prepare(`SELECT COUNT(*) AS n, MAX(status) AS status FROM messages WHERE id IN (${out(id)})`).first()).toEqual({ n: 1, status: "SENT" });
  });

  it("a second tap while the first is still sending sends nothing twice and says it is on its way", async () => {
    const id = await chat("910000000032");
    const page = await stuckRow(id, "Namaste, this is Shantha.", "SENDING", 5_000);
    const res = await h.post(`/app/inbox/${id}/reply`, { csrf: csrfOf(page), text: "Namaste, this is Shantha.", seen: "" }, PRAC);
    expect(res.headers.get("Location")).toBe(`/app/inbox/${id}?m=sending`);
    expect(await (await h.get(`/app/inbox/${id}?m=sending`, PRAC)).text()).toContain("Your reply is on its way.");
  });

  it("the bot's own message stuck in SENDING is never sent again (Meta may have it)", async () => {
    const id = await chat("910000000033");
    await h.db.prepare("INSERT INTO messages (conversation_id, direction, dedupe_key, kind, body, status, created_at, updated_at) VALUES (?1, 'OUT', 'talk:welcome:x', 'text', 'Hello', 'SENDING', ?2, ?2)").bind(id, iso(NOW - 600_000)).run();
    const { sendMessage } = await import("../src/send");
    expect(await sendMessage(h.env(), id, { type: "text", text: "Hello" }, "talk:welcome:x")).toBe("DUPLICATE");
  });
});
