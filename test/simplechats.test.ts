// Ticket 109: Shantha's simple chats (the practitioner). She sees "Chats", replies, finishes a chat with one tap and can book a call for
// her; safety follow-ups stay with the owner. All people and numbers are synthetic; Meta is a fake.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConsoleHarness, OWNER, PRAC } from "./console-env";

const h = new ConsoleHarness();
const NOW = Date.parse("2026-12-16T06:00:00Z"); // a Wednesday, 11:30 am in Bengaluru
beforeEach(() => h.start(NOW));
afterEach(() => h.stop());

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
async function chat(name: string, waId: string, text = "I keep feeling stuck at home") {
  const id = (
    await h.db.prepare("INSERT INTO conversations (wa_id, display_name, mode, human_since, last_user_at, greeted_at) VALUES (?1, ?2, 'HUMAN', ?3, ?3, ?3)").bind(waId, name, iso(NOW - 3_600_000)).run()
  ).meta.last_row_id as number;
  await h.db.prepare("INSERT INTO messages (conversation_id, direction, wa_message_id, kind, body, status, created_at) VALUES (?1, 'IN', ?2, 'text', ?3, 'RECEIVED', ?4)").bind(id, `wamid.in${id}`, text, iso(NOW - 3_600_000)).run();
  await h.db.prepare("INSERT INTO attention (kind, target) VALUES ('HUMAN_REQUEST', ?1)").bind(`conv:${id}`).run();
  return id;
}
const csrfOf = (page: string, action: string) => new RegExp(`action="/app/inbox/\\d+/${action}"><input type="hidden" name="csrf" value="([^"]+)"`).exec(page)?.[1] ?? "";

describe("Shantha's chats", { timeout: 30_000 }, () => {
  it("her tabs are Today, Chats, Calendar and Settings; Chats lists who is waiting, with no views or claims", async () => {
    await chat("Meera Test", "910000000001");
    const page = await (await h.get("/app/inbox", PRAC)).text();
    expect(page).toContain(">Chats<");
    expect(page).toContain("Waiting for your reply");
    expect(page).toContain("Meera");
    expect(page).not.toContain("Unassigned");
    expect(page).not.toContain('href="/app/people"');
  });

  it("she replies from the chat (the message goes on WhatsApp), and Finished closes it with no note to type", async () => {
    const id = await chat("Meera Test", "910000000002");
    const page = await (await h.get(`/app/inbox/${id}`, PRAC)).text();
    expect(page).toContain("I keep feeling stuck at home");
    expect(page).toContain("Write your reply");
    expect(page).toContain("Finished with this chat");
    expect(page).not.toContain("Hand back to the bot");
    expect(page).not.toContain("Assign to me");
    const sent = await h.post(`/app/inbox/${id}/reply`, { csrf: csrfOf(page, "reply"), text: "Namaste Meera, this is Shantha.", seen: "" }, PRAC);
    expect(sent.status).toBe(303);
    expect(await h.db.prepare("SELECT body FROM messages WHERE conversation_id = ?1 AND direction = 'OUT' AND dedupe_key LIKE 'admin-reply:inbox:%'").bind(id).first()).toMatchObject({ body: "Namaste Meera, this is Shantha." });
    const again = await (await h.get(`/app/inbox/${id}`, PRAC)).text();
    const done = await h.post(`/app/inbox/${id}/done`, { csrf: csrfOf(again, "done"), note: "Finished" }, PRAC);
    expect(done.headers.get("Location")).toBe(`/app/inbox/${id}?m=done`);
    expect(await h.db.prepare("SELECT mode FROM conversations WHERE id = ?1").bind(id).first()).toMatchObject({ mode: "BOT" });
  });

  it("a safety follow-up isn't in her list and she can't reply to it; the owner still can", async () => {
    const id = await chat("Asha Test", "910000000003", "I can't go on");
    await h.db.prepare("INSERT INTO attention (kind, target) VALUES ('CRISIS', ?1)").bind(`conv:${id}`).run();
    expect(await (await h.get("/app/inbox", PRAC)).text()).not.toContain("Asha");
    expect(await (await h.get(`/app/inbox/${id}`, PRAC)).text()).not.toContain("Write your reply");
    expect(await (await h.get(`/app/inbox/${id}`, OWNER)).text()).toContain("Asha");
  });

  it("the owner's Inbox is unchanged", async () => {
    await chat("Meera Test", "910000000004");
    const page = await (await h.get("/app/inbox", OWNER)).text();
    expect(page).toContain("Unassigned");
    expect(page).toContain(">Inbox<");
  });
});
