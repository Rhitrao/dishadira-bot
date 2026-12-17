// Ticket 32: Instagram DMs and Messenger. All ids and text are synthetic; Meta is a fake fetch.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Database } from "@cloudflare/workers-types";
import app from "../src/index";
import { config } from "../src/config";
import { allCopy, karmicCopy, setFrontDoorWords } from "../src/copy";
import { matchTopic } from "../src/router";
import { cleanSocial, detectLang, FOLLOWING, METADATA, socialLines, socialWords, topicOf } from "../src/social";
import { iso } from "../src/slots";
import { newDb } from "./db";

const SECRET = "test-app-secret";
const PUB = "https://bot.example.invalid"; // PUBLIC_URL: Messenger writes the short links (ticket 33)
const NOW = Date.parse("2026-10-30T06:00:00Z");
const HOUR = 3_600_000;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

let db: D1Database;
let close: () => Promise<void>;
let fetchMock: ReturnType<typeof vi.fn>;
let flags: { SOCIAL_REPLIES: string; SENDS: string };
let follows: boolean | "error" | "timeout";
let followsFirst: boolean; // the answer to the first follow check for each person (they usually follow after our ask)
let checked: Set<string>;
let commentRecipient: string | null; // the messaging id Meta answers a private reply with
let refuseTemplateReply: boolean;
let timeouts: number; // the next N sends reach Meta (they are recorded) but no answer comes in time
let n = 0;

let emails: { to: string; subject: string; text: string }[];
const env = () =>
  ({ DB: db, ...flags, DIGEST_TO: "owner@example.invalid", EMAIL: { send: async (m: { to: string; subject: string; text: string }) => void emails.push(m) }, WA_APP_SECRET: SECRET, WA_VERIFY_TOKEN: "wa-verify", WA_TOKEN: "tok", WA_PHONE_ID: "1000", META_VERIFY_TOKEN: "meta-verify", META_PAGE_TOKEN: "ptok", META_PAGE_ID: "PAGE1", META_IG_ID: "IG1", PUBLIC_URL: PUB }) as never;

async function sign(raw: string, secret = SECRET) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw));
  return "sha256=" + [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function post(body: unknown, path = "/meta/webhook", secret = SECRET) {
  const raw = JSON.stringify(body);
  return app.request(path, { method: "POST", body: raw, headers: { "X-Hub-Signature-256": await sign(raw, secret) } }, env());
}

const ids = { instagram: "IG1", messenger: "PAGE1" } as const;
type P = keyof typeof ids;
const wrap = (p: P, items: object[]) => ({ object: p === "instagram" ? "instagram" : "page", entry: [{ id: ids[p], time: Date.now(), messaging: items }] });
const from = (user: string, p: P, extra: object) => ({ sender: { id: user }, recipient: { id: ids[p] }, timestamp: Date.now(), ...extra });
let mid = 0;
const dm = (p: P, user: string, text: string) => wrap(p, [from(user, p, { message: { mid: `m_in${++mid}`, text } })]);
const tap = (p: P, user: string) => wrap(p, [from(user, p, { postback: { mid: `m_pb${++mid}`, title: "I'm following", payload: FOLLOWING } })]);
const media = (p: P, user: string, type: string) => wrap(p, [from(user, p, { message: { mid: `m_a${++mid}`, attachments: [{ type, payload: { url: "https://cdn.example.invalid/x" } }] } })]);
const qrFollow = (user: string) => wrap("messenger", [from(user, "messenger", { message: { mid: `m_qf${++mid}`, text: "I've followed", quick_reply: { payload: FOLLOWING } } })]);
const qr = (p: P, user: string, topic: string, id: string) => wrap(p, [from(user, p, { message: { mid: `m_${id}`, text: "tapped title", quick_reply: { payload: `SOCIAL_Q_${topic.toUpperCase()}` } } })]);
// The reference code in the WhatsApp text: random in the Worker, pinned here (crypto.getRandomValues gives zeros: "AAAAA").
const waLink = (p: P, text = "Hi, I'd like to book a ₹99 call") =>
  `https://wa.me/${config.businessNumber.replace(/\D/g, "")}?text=${encodeURIComponent(`${text} (ref: ${p === "instagram" ? "IG" : "FB"}AAAAA)`)}`;
// Messenger writes the short links (<PUBLIC_URL>/b/<ref>, /fb); Instagram's button keeps the wa.me link.
const WA_BOOK = `${PUB}/b/FBAAAAA`;
const WA_BOOK_IG = waLink("instagram");
const WA_BOOK_HI = `${PUB}/b/FBAAAAA/hi`;
const PAGE = `${PUB}/fb`;
// Messenger: plain text with the links written out (the Facebook app can't show button templates), quick replies for the taps.
const msgrAsk = (w = socialWords("en")) => `${w.ask}\n\n${w.pageLabel}: ${PAGE}`;
const msgrAskAgain = (w = socialWords("en"), link = WA_BOOK) => `${w.askAgain}\n\n${w.pageLabel}: ${PAGE}\n${w.btnBook}: ${link}`;
const withLink = (text: string, w = socialWords("en"), link = WA_BOOK) => `${text}\n\n${w.btnBook}: ${link}`;
const followQr = (title = "I've followed") => [{ content_type: "text", title, payload: FOLLOWING }];
const QR_EN = [
  { content_type: "text", title: "Book a ₹99 call", payload: "SOCIAL_Q_BOOK" },
  { content_type: "text", title: "Prices", payload: "SOCIAL_Q_PRICE" },
  { content_type: "text", title: "About Pranic Healing", payload: "SOCIAL_Q_WHAT" },
  { content_type: "text", title: "How the call works", payload: "SOCIAL_Q_HOW" },
];
const echo = (p: P, user: string, message: object) => wrap(p, [{ sender: { id: ids[p] }, recipient: { id: user }, timestamp: Date.now(), message: { mid: `m_echo${++mid}`, is_echo: true, ...message } }]);

const calls = () => fetchMock.mock.calls.map((c) => ({ url: String(c[0]), init: c[1] as { method?: string; body?: string; headers: Record<string, string> } }));
const sent = (): Json[] => calls().filter((c) => c.init.method === "POST" && !/\/(replies|comments)$/.test(c.url)).map((c) => JSON.parse(c.init.body!));
const publicReplies = () => calls().filter((c) => c.init.method === "POST" && /\/(replies|comments)$/.test(c.url)).map((c) => ({ url: c.url, body: JSON.parse(c.init.body!) }));
const social = config.social as { publicReply: boolean };
const profileCalls = () => calls().filter((c) => c.url.includes("fields=is_user_follow_business"));
const bodyOf = (m: Json): string => m.message.text ?? m.message.attachment.payload.text;
const buttonsOf = (m: Json): Json[] => m.message.attachment?.payload?.buttons ?? [];
const contact = (p: P, user: string) => db.prepare("SELECT * FROM social_contacts WHERE platform = ?1 AND user_id = ?2").bind(p, user).first<Json>();
const count = async (sql: string) => (await db.prepare(sql).first<{ n: number }>())!.n;
const at = (ms: number) => vi.setSystemTime(ms);

beforeEach(async () => {
  ({ db, close } = await newDb());
  flags = { SOCIAL_REPLIES: "true", SENDS: "true" };
  follows = true;
  followsFirst = false;
  checked = new Set();
  commentRecipient = "IGSID1";
  emails = [];
  refuseTemplateReply = false;
  timeouts = 0;
  social.publicReply = false;
  vi.useFakeTimers({ toFake: ["Date"] });
  at(NOW);
  fetchMock = vi.fn(async (url: string, init?: { method?: string }) => {
    if (String(url).includes("is_user_follow_business")) {
      if (follows === "timeout") throw new Error("timeout");
      if (follows === "error") return new Response(JSON.stringify({ error: { code: 230 } }), { status: 400 });
      const user = String(url).split("?")[0].split("/").at(-1)!;
      const first = !checked.has(user);
      checked.add(user);
      return new Response(JSON.stringify({ is_user_follow_business: first ? followsFirst : follows, id: "x" }), { status: 200 });
    }
    if (init?.method === "POST" && String(url).endsWith("/messages")) {
      const b = JSON.parse((init as { body: string }).body);
      if (b.recipient?.comment_id && b.message?.attachment && refuseTemplateReply) return new Response(JSON.stringify({ error: { code: 100 } }), { status: 400 });
      if (timeouts > 0 && timeouts--) throw new DOMException("The operation timed out.", "TimeoutError");
      return new Response(JSON.stringify({ recipient_id: b.recipient?.comment_id ? commentRecipient : b.recipient?.id, message_id: `m_out${++n}` }), { status: 200 });
    }
    if (init?.method === "POST" && String(url).includes("graph.facebook.com")) return new Response(JSON.stringify({ id: `reply${++n}`, messages: [{ id: `wamid.OUT${n}` }] }), { status: 200 });
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(crypto, "getRandomValues").mockImplementation(((a: Uint8Array) => a) as never);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await close();
});

const en = () => socialWords("en");
const hi = () => socialWords("hi");

describe("GET /meta/webhook verification", () => {
  it("echoes the challenge for META_VERIFY_TOKEN, and 403s for a wrong token, the WhatsApp token or a wrong mode", async () => {
    const ok = await app.request("/meta/webhook?hub.mode=subscribe&hub.verify_token=meta-verify&hub.challenge=777", {}, env());
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("777");
    for (const q of ["hub.mode=subscribe&hub.verify_token=nope", "hub.mode=subscribe&hub.verify_token=wa-verify", "hub.mode=other&hub.verify_token=meta-verify"]) {
      expect((await app.request(`/meta/webhook?${q}&hub.challenge=1`, {}, env())).status, q).toBe(403);
    }
  });
});

describe("POST /meta/webhook", () => {
  it("a bad or missing signature is a 401 and nothing is stored or sent", async () => {
    expect((await post(dm("instagram", "U1", "hi"), "/meta/webhook", "wrong")).status).toBe(401);
    expect((await app.request("/meta/webhook", { method: "POST", body: JSON.stringify(dm("instagram", "U1", "hi")) }, env())).status).toBe(401);
    expect(await count("SELECT COUNT(*) n FROM social_contacts")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM social_seen")).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("with META_APP_SECRET set (a separate Meta app), only that secret signs; unset, WA_APP_SECRET does", async () => {
    const raw = JSON.stringify(dm("instagram", "U1", "hi"));
    const req = async (secret: string, extra: object) =>
      (await app.request("/meta/webhook", { method: "POST", body: raw, headers: { "X-Hub-Signature-256": await sign(raw, secret) } }, { ...(env() as object), ...extra } as never)).status;
    expect(await req(SECRET, { META_APP_SECRET: "other-app-secret" })).toBe(401);
    expect(await req("other-app-secret", { META_APP_SECRET: "other-app-secret" })).toBe(200);
    expect(await req(SECRET, { META_APP_SECRET: "" })).toBe(200);
    // The WhatsApp webhook keeps WA_APP_SECRET only.
    expect((await app.request("/wa/webhook", { method: "POST", body: "{}", headers: { "X-Hub-Signature-256": await sign("{}", "other-app-secret") } }, { ...(env() as object), META_APP_SECRET: "other-app-secret" } as never)).status).toBe(401);
  });

  it("ignores reads, deliveries, reactions, deleted messages, no sender, another account and odd bodies, with a 200", async () => {
    const items = [
      from("U1", "instagram", { read: { mid: "m_x" } }),
      from("U1", "instagram", { delivery: { mids: ["m_x"] } }),
      from("U1", "instagram", { reaction: { mid: "m_x", action: "react", reaction: "love" } }),
      from("U1", "instagram", { message: { mid: "m_d1", is_deleted: true } }),
      { recipient: { id: "IG1" }, timestamp: 1, message: { mid: "m_n1", text: "hi" } },
      from("U1", "instagram", { message: { admin_text: "handoff" } }),
      from("U1", "instagram", { referral: { ref: "x", type: "OPEN_THREAD" } }),
    ];
    expect((await post(wrap("instagram", items))).status).toBe(200);
    expect((await post({ object: "instagram", entry: [{ id: "SOMEONE_ELSE", messaging: [from("U1", "instagram", { message: { mid: "m_o1", text: "hi" } })] }] })).status).toBe(200);
    expect((await post({ object: "whatsapp_business_account", entry: [] })).status).toBe(200);
    expect((await post("not an object")).status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await count("SELECT COUNT(*) n FROM social_contacts")).toBe(0);
  });

  it("Instagram: any first DM gets the follow ask with [Visit profile] and [I'm following], sent with the Page token", async () => {
    expect((await post(dm("instagram", "U1", "hi"))).status).toBe(200);
    const [m] = sent();
    // First: does U1 already follow us? (No, so the ask.) Then the ask itself.
    expect(calls()[0].url).toBe(`https://graph.facebook.com/${config.graphVersion}/U1?fields=is_user_follow_business`);
    expect(calls()[1].url).toBe(`https://graph.facebook.com/${config.graphVersion}/PAGE1/messages`);
    expect(calls()[1].init.headers.Authorization).toBe("Bearer ptok");
    expect(m.recipient).toEqual({ id: "U1" });
    expect(m.messaging_type).toBeUndefined();
    expect(bodyOf(m)).toBe(en().ask);
    expect(bodyOf(m)).toBe("Namaste, and thank you for your interest in Disha Dira! We share a short Pranic Healing tip every week. Please follow us, then tap below and our booking assistant will help you with a session.");
    expect(buttonsOf(m)).toEqual([
      { type: "web_url", url: config.social.instagramUrl, title: "Visit profile" },
      { type: "postback", title: "I'm following", payload: FOLLOWING },
    ]);
    expect((await contact("instagram", "U1")).step).toBe("ASKED");
  });

  it("Messenger: the follow ask is plain text with the Page link and the quick reply [I've followed], a RESPONSE with our metadata", async () => {
    await post(dm("messenger", "P1", "hello there"));
    const [m] = sent();
    expect(m.messaging_type).toBe("RESPONSE");
    expect(m.message).toEqual({ text: msgrAsk(), quick_replies: followQr(), metadata: METADATA });
    expect(m.message.text).toBe(`${en().ask}\n\nOur Page: https://bot.example.invalid/fb`);
    // Tapping the quick reply (message.quick_reply.payload) sends the way to book.
    await post(qrFollow("P1"));
    expect(sent().at(-1).message.text).toBe(withLink(en().guide));
  });

  it("every first message gets only the follow ask, keyword or not; the topic is kept as a code, and answered once they follow", async () => {
    const cases: [string, string | null][] = [
      ["How much does it cost?", "price"],
      ["Can I book an appointment", "book"],
      ["I live in Dubai, can I join?", "where"],
      ["what is pranic healing?", "what"],
      ["how does the call work", "how"],
      ["do you give a refund", "refund"],
      ["hello", null],
      ["Can it cure my diabetes? what is the price", "medical"], // WhatsApp's careful medical answer, never a cure claim
    ];
    for (const [i, [text, topic]] of cases.entries()) {
      await post(dm("instagram", `K${i}`, text));
      expect(bodyOf(sent().at(-1)), text).toBe(en().ask);
      expect((await contact("instagram", `K${i}`)).topic, text).toBe(topic);
    }
    expect(sent()).toHaveLength(cases.length);
    // Once K0 follows: the price line first, then the way to book.
    await post(tap("instagram", "K0"));
    const [guide, questions] = sent().slice(-2);
    expect(bodyOf(guide)).toBe(`A first 15-minute call with Shantha Rao is ₹99. A session is ₹799, or 10 sessions for ₹5,000 and 20 for ₹9,000.\n\n${en().guide}`);
    expect(buttonsOf(guide)).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
    expect(guide.message.quick_replies).toBeUndefined(); // Instagram: quick replies only on text
    expect(questions.message).toEqual({ text: en().questions, quick_replies: QR_EN });
    expect((await contact("instagram", "K0")).topic).toBeNull();
    // The medical one gets WhatsApp's medical answer (no cure claim), then the way to book.
    await post(tap("instagram", "K7"));
    expect(bodyOf(sent().at(-2))).toBe(`${allCopy.en.answerMedical}\n\n${en().guide}`);
    expect(en().lines.medical).toMatch(/^Pranic healing is meant to support your wellbeing alongside your doctor's care, not replace it/);
    expect(en().lines.what).toContain("complements medical care and is not a substitute");
    expect(en().guide).toContain("automated booking assistant");
  });

  it("Hindi: Devanagari or Roman Hindi gets the Hindi ask and buttons, and the Hindi answer after the follow", async () => {
    await post(dm("instagram", "H1", "इसकी फीस कितनी है?"));
    expect(bodyOf(sent()[0])).toBe(hi().ask);
    expect(buttonsOf(sent()[0]).map((b: Json) => b.title)).toEqual(["प्रोफ़ाइल देखें", "मैंने फ़ॉलो किया"]);
    await post(dm("messenger", "H2", "pranic healing kya hai"));
    expect(bodyOf(sent()[1])).toBe(msgrAsk(hi()));
    expect(sent()[1].message.quick_replies).toEqual(followQr("मैंने फ़ॉलो किया"));
    await post(tap("messenger", "H2"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(`${hi().lines.what}\n\n${hi().guide}`, hi(), WA_BOOK_HI));
    expect(sent().at(-1).message.quick_replies.map((q: Json) => q.title)).toEqual(["₹99 कॉल बुक करें", "फ़ीस", "प्राणिक हीलिंग", "कॉल कैसे होती है"]);
    expect((await contact("messenger", "H2")).lang).toBe("hi");
    expect(detectLang("hello, I want to know more", "hi")).toBe("en");
    expect(detectLang("ok", "hi")).toBe("hi");
  });

  it("Instagram, following: the profile check says yes, so the way to book goes (guide, then the questions)", async () => {
    await post(dm("instagram", "U1", "hi"));
    await post(tap("instagram", "U1"));
    expect(profileCalls()).toHaveLength(2); // on the first DM (not yet), and on the tap (yes)
    expect(profileCalls()[1].url).toContain("/U1?fields=is_user_follow_business");
    const [guide, questions] = sent().slice(-2);
    expect(bodyOf(guide)).toBe(en().guide);
    expect(buttonsOf(guide)).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
    expect(questions.message.quick_replies).toEqual(QR_EN);
    const row = await contact("instagram", "U1");
    expect(row.step).toBe("LINKED");
    expect(row.link_sent_at).toBe(iso(NOW));
  });

  it("Instagram, not following: 'not yet' with the two buttons; the second tap goes through anyway, without another check", async () => {
    follows = false;
    await post(dm("instagram", "U1", "hi"));
    await post(tap("instagram", "U1"));
    expect(bodyOf(sent().at(-1))).toBe(en().notYet);
    expect(buttonsOf(sent().at(-1)).map((b: Json) => b.type)).toEqual(["web_url", "postback"]);
    expect((await contact("instagram", "U1")).step).toBe("RECHECK");
    await post(tap("instagram", "U1"));
    expect(profileCalls()).toHaveLength(2); // the first DM and the first tap; none on the second tap
    expect(bodyOf(sent().at(-2))).toBe(en().guide);
    expect((await contact("instagram", "U1")).step).toBe("LINKED");
    expect((await contact("instagram", "U1")).followed_at).toBeNull(); // not confirmed, so they may be asked again after 30 days
  });

  it("Instagram: a failed or timed-out profile check sends the way to book (fail open)", async () => {
    for (const [i, f] of (["error", "timeout"] as const).entries()) {
      follows = f;
      await post(tap("instagram", `F${i}`));
      expect(bodyOf(sent().at(-2)), f).toBe(en().guide);
    }
  });

  it("Messenger: 'I've followed' sends the way to book straight away, in one message with the questions; Hindi gets Hindi", async () => {
    await post(dm("messenger", "P1", "namaste ji"));
    await post(tap("messenger", "P1"));
    expect(profileCalls()).toHaveLength(0);
    expect(sent()).toHaveLength(2);
    const m = sent().at(-1);
    expect(m.message.attachment).toBeUndefined();
    expect(bodyOf(m)).toBe(`${hi().guide}\n\nWhatsApp पर बुक करें: ${WA_BOOK_HI}`);
    expect(m.message.quick_replies).toHaveLength(4);
  });

  it("after the follow, each question tapped gets one line and [Book on WhatsApp], once a day per question", async () => {
    await post(tap("messenger", "P1"));
    const before = sent().length;
    for (const [i, t] of (["book", "price", "what", "how", "price"] as const).entries()) await post(qr("messenger", "P1", t, `qa${i}`));
    const answers = sent().slice(before);
    expect(answers.map(bodyOf)).toEqual([en().lines.book, en().lines.price, en().lines.what, en().lines.how].map((l) => withLink(l)));
    for (const a of answers) expect(a.message.quick_replies).toEqual(QR_EN);
    expect(en().lines.how).toContain("calls the number you book from on WhatsApp, at the time you pick");
    // Instagram: the answer is the line and the button (quick replies only go on text there).
    followsFirst = true;
    await post(tap("instagram", "U1"));
    await post(qr("instagram", "U1", "how", "qa9"));
    expect(bodyOf(sent().at(-1))).toBe(en().lines.how);
    expect(sent().at(-1).message.quick_replies).toBeUndefined();
  });

  it("after the follow the chat goes on: every question gets its answer, every other message the pointer; a lone 'thanks' nothing (ticket 35)", async () => {
    await post(tap("messenger", "P1"));
    const before = sent().length;
    await post(dm("messenger", "P1", "I'll check"));
    expect(sent().at(-1).message).toEqual({ text: en().after(WA_BOOK), quick_replies: QR_EN, metadata: METADATA });
    expect(bodyOf(sent().at(-1))).toBe("For bookings and questions, message us on WhatsApp:\nhttps://bot.example.invalid/b/FBAAAAA\nWe reply there.");
    for (const t of ["thanks!", "ok", "👍"]) await post(dm("messenger", "P1", t));
    expect(sent()).toHaveLength(before + 1); // a lone "ok" / "thanks" / 👍 needs no reply
    await post(dm("messenger", "P1", "Hello, can i book"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.book)); // a known topic is answered, past the daily cap
    await post(dm("messenger", "P1", "how much is it"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.price));
    await post(dm("messenger", "P1", "how much is it"));
    await post(qr("messenger", "P1", "price", "qa-dup"));
    await post(tap("messenger", "P1"));
    expect(sent()).toHaveLength(before + 3); // the same question again within 2 minutes (typed or tapped): one answer; a stray tap: nothing
    at(NOW + 3 * 60_000);
    await post(dm("messenger", "P1", "how much is it"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.price)); // asked again later: answered again
    at(NOW + 4 * 60_000);
    await post(dm("messenger", "P1", "hello again"));
    expect(bodyOf(sent().at(-1))).toBe(en().after(WA_BOOK)); // no 6-hour silence any more
    expect(sent()).toHaveLength(before + 5);
    at(NOW + 5 * 60_000);
    for (let i = 0; i < 5; i++) await post(dm("messenger", "P1", `one more thing ${i}`));
    expect(sent()).toHaveLength(before + 6); // five quick messages: one reply
    // Instagram: the pointer with the button; a voice note or photo after the link gets it too.
    followsFirst = true;
    await post(tap("instagram", "U1"));
    await post(media("instagram", "U1", "audio"));
    // Instagram: the button only, the link is not written out in the text (ticket 33).
    expect(bodyOf(sent().at(-1))).toBe("For bookings and questions, tap below to message us on WhatsApp. We reply there.");
    expect(bodyOf(sent().at(-1))).not.toMatch(/https?:|wa\.me/);
    expect(buttonsOf(sent().at(-1))).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
  });

  it("at most 3 automated messages per person in 24 hours; the messages after the follow still go", async () => {
    follows = false;
    for (const [i, t] of ["price?", "book a session", "where are you", "what is pranic healing"].entries()) {
      at(NOW + i * 11 * 60_000);
      await post(dm("instagram", "U1", t));
    }
    // The ask, then the ask with [Book on WhatsApp] and the line on each question: a question is always answered (ticket 35), past the limit.
    expect(sent()).toHaveLength(4);
    expect(bodyOf(sent()[1])).toBe(`${en().lines.book}\n\n${en().askAgain}`); // with one line on that message's question
    expect(bodyOf(sent()[3])).toBe(`${en().lines.what}\n\n${en().askAgain}`);
    expect((await contact("instagram", "U1")).autos_today).toBe(4);
    at(NOW + 34 * 60_000);
    await post(dm("instagram", "U1", "hmm"));
    expect(sent()).toHaveLength(4); // small talk past the limit: nothing (the link went less than 6 hours ago)
    await post(tap("instagram", "U1")); // "not yet" answers a tap: past the limit
    expect(bodyOf(sent().at(-1))).toBe(en().notYet);
    await post(tap("instagram", "U1")); // the second tap goes through, past the limit
    expect(sent()).toHaveLength(7);
    expect(bodyOf(sent().at(-2))).toBe(`${en().lines.price}\n\n${en().guide}`);
    at(NOW + 35 * 60_000);
    await post(dm("instagram", "U1", "thanks"));
    expect(sent()).toHaveLength(7); // a lone "thanks": nothing
    await post(dm("instagram", "U1", "will do it later"));
    expect(sent()).toHaveLength(8); // the WhatsApp pointer after the follow goes past the limit
    // A day later the chat starts again: Instagram now says they follow, so "Welcome back!" with the link, then the questions.
    follows = true;
    at(NOW + 25 * HOUR);
    await post(dm("instagram", "U1", "thanks"));
    expect(sent()).toHaveLength(10);
    expect(bodyOf(sent().at(-2))).toBe("Welcome back! You can book your ₹99 15-minute call with Shantha Rao here:");
    expect(buttonsOf(sent().at(-2))).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
    expect(sent().at(-1).message.quick_replies).toEqual(QR_EN);
  });

  it("writing again without following: the ask with [Book on WhatsApp] too; a question at once, small talk after 10 minutes", async () => {
    await post(dm("instagram", "U1", "hi"));
    await post(dm("instagram", "U1", "hello"));
    expect(sent()).toHaveLength(1); // small talk within 10 minutes: nothing
    await post(dm("instagram", "U1", "how much?"));
    expect(sent()).toHaveLength(1); // within a minute of the ask: one reply a minute
    at(NOW + 61_000);
    await post(dm("instagram", "U1", "how much??"));
    expect(sent()).toHaveLength(2);
    expect(bodyOf(sent()[1])).toBe(`${en().lines.price}\n\n${en().askAgain}`);
    expect(en().askAgain).toBe("We share a short Pranic Healing tip every week, so please follow us and tap below. You can also book a ₹99 call with Shantha Rao on WhatsApp straight away.");
    expect(buttonsOf(sent()[1])).toEqual([
      { type: "web_url", url: config.social.instagramUrl, title: "Visit profile" },
      { type: "postback", title: "I'm following", payload: FOLLOWING },
      { type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" },
    ]);
    await post(dm("instagram", "U1", "price??"));
    expect(sent()).toHaveLength(2); // within 10 minutes of that: nothing more
    expect((await contact("instagram", "U1")).topic).toBe("price"); // a later question still sets the topic
    expect((await contact("instagram", "U1")).step).toBe("ASKED"); // still asked to follow
    at(NOW + 12 * 60_000);
    await post(dm("instagram", "U1", "hi"));
    expect(sent()).toHaveLength(3);
    // Messenger: the same as text, with both links and [I've followed].
    await post(dm("messenger", "P1", "hello"));
    at(NOW + 13 * 60_000);
    await post(dm("messenger", "P1", "hello?"));
    expect(sent().at(-1).message).toEqual({ text: msgrAskAgain(), quick_replies: followQr(), metadata: METADATA });
  });

  it("past the daily limit, a question before the follow still gets the WhatsApp link if it hasn't gone in 6 hours", async () => {
    await db.prepare("INSERT INTO social_contacts (platform, user_id, step, last_in_at, last_auto_at, autos_since, autos_today) VALUES ('instagram', 'U1', 'ASKED', ?1, ?1, ?1, 3)").bind(iso(NOW - HOUR)).run();
    await post(dm("instagram", "U1", "how do I book?"));
    expect(bodyOf(sent().at(-1))).toBe(`${en().lines.book}\n\n${en().askAgain}`);
    at(NOW + 20 * 60_000);
    await post(dm("instagram", "U1", "hello??"));
    expect(sent()).toHaveLength(1);
    at(NOW + 7 * HOUR);
    await post(dm("instagram", "U1", "hello??"));
    expect(sent()).toHaveLength(2);
  });

  it("typed instead of tapped: following, done, ok, yes, haan, follow kiya, I followed you... count as the tap; 'not yet' doesn't", async () => {
    const yes = ["followed", "Done ✅", "ok", "Yes", "haan", "follow kiya", "I followed you", "follow kar diya", "हो गया", "फ़ॉलो कर लिया", "ji haan done"];
    for (const [i, t] of yes.entries()) {
      await post(dm("messenger", `Y${i}`, "hello"));
      await post(dm("messenger", `Y${i}`, t));
      expect((await contact("messenger", `Y${i}`)).step, t).toBe("LINKED");
    }
    // Hinglish or Hindi gets the Hindi guide.
    expect((await contact("messenger", "Y7")).lang).toBe("hi");
    expect(bodyOf(sent().at(-1))).toContain(hi().guide);
    const no = ["not yet", "no", "how do I follow?", "nahi kiya", "hello", "ok but I won't follow, check www.example.invalid"];
    for (const [i, t] of no.entries()) {
      await post(dm("messenger", `N${i}`, "hello"));
      await post(dm("messenger", `N${i}`, t));
      expect((await contact("messenger", `N${i}`)).step, t).toBe("ASKED");
    }
  }, 30_000); // many messages: slow on 2 CPUs

  it("photos, voice notes, stickers, shared posts, story replies and story mentions are messages; reactions and unsends are not", async () => {
    for (const [i, type] of ["image", "audio", "ig_reel", "share"].entries()) {
      await post(media("instagram", `A${i}`, type));
      expect(bodyOf(sent().at(-1)), type).toBe(en().ask);
    }
    await post(wrap("instagram", [from("A9", "instagram", { message: { mid: "m_sr1", text: "how much?", reply_to: { story: { url: "https://cdn.example.invalid/s", id: "1" } } } })]));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
    expect((await contact("instagram", "A9")).topic).toBe("price");
    await post(wrap("messenger", [from("A8", "messenger", { message: { mid: "m_st1", sticker_id: 369239263222822, attachments: [{ type: "image", payload: { sticker_id: 369239263222822 } }] } })]));
    expect(bodyOf(sent().at(-1))).toBe(msgrAsk());
    expect(sent()).toHaveLength(6);
    // A story mention (they tagged us in their story, ticket 35): the reply a first message gets; for a known follower, the way to book.
    await post(wrap("instagram", [from("A7", "instagram", { message: { mid: "m_sm1", attachments: [{ type: "story_mention", payload: { url: "https://cdn.example.invalid/s" } }] } })]));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
    followsFirst = true;
    await post(wrap("instagram", [from("A6", "instagram", { message: { mid: "m_sm2", attachments: [{ type: "story_mention", payload: { url: "https://cdn.example.invalid/s" } }] } })]));
    expect(bodyOf(sent().at(-2))).toBe(en().guideMember);
    await post(wrap("instagram", [from("A5", "instagram", { reaction: { mid: "m_x", action: "react", reaction: "love" } })]));
    expect(sent()).toHaveLength(9);
  });

  it("Messenger: an m.me link or ad in an existing chat (messaging_referrals) gets the follow ask once; opt-ins, handovers, Instagram referrals: nothing", async () => {
    const ref = (user: string) => wrap("messenger", [from(user, "messenger", { referral: { ref: "ad1", source: "SHORTLINK", type: "OPEN_THREAD" } })]);
    await post(ref("R1"));
    expect(sent().at(-1).message.text).toBe(msgrAsk());
    at(NOW + 60_000);
    await post(ref("R1"));
    expect(sent()).toHaveLength(1);
    await post(wrap("messenger", [from("R2", "messenger", { optin: { ref: "x" } }), from("R2", "messenger", { pass_thread_control: { new_owner_app_id: "1" } })]));
    await post(wrap("instagram", [from("R3", "instagram", { referral: { ref: "x", source: "IGME", type: "OPEN_THREAD" } })]));
    expect(sent()).toHaveLength(1);
  });

  it("a message that arrives more than 24 hours late (a delayed retry) gets nothing: a reply would be outside the messaging window", async () => {
    await post(wrap("instagram", [{ ...from("U1", "instagram", { message: { mid: "m_late", text: "hi" } }), timestamp: NOW - 25 * HOUR }]));
    await post(wrap("messenger", [{ ...from("P1", "messenger", { postback: { mid: "m_late2", payload: FOLLOWING } }), timestamp: Math.floor((NOW - 25 * HOUR) / 1000) }]));
    expect(fetchMock).not.toHaveBeenCalled();
    await post(wrap("instagram", [{ ...from("U1", "instagram", { message: { mid: "m_ok", text: "hi" } }), timestamp: NOW - 23 * HOUR }]));
    expect(sent()).toHaveLength(1);
  });

  it("spam links and promotions get the first follow ask at most, then nothing", async () => {
    await post(dm("instagram", "S1", "Grow your business! Get more leads at www.example.invalid"));
    expect(sent()).toHaveLength(1);
    expect(bodyOf(sent()[0])).toBe(en().ask);
    at(NOW + 20 * 60_000);
    await post(dm("instagram", "S1", "check https://spam.example.invalid now"));
    await post(dm("instagram", "S1", "Buy instagram followers cheap"));
    expect(sent()).toHaveLength(1);
    // Paid promotions, crypto, job seekers: the same.
    for (const [i, t] of ["I do paid promotion for pages", "Earn daily with USDT trading", "Any vacancy? I am looking for a job"].entries()) {
      await post(dm("instagram", `J${i}`, t));
      at(NOW + (30 + i) * 60_000);
      await post(dm("instagram", `J${i}`, t + " please reply?"));
    }
    expect(sent()).toHaveLength(4);
  });

  it("human takeover: a message the team wrote by hand pauses the automation for that person for 24 hours", async () => {
    await post(dm("instagram", "U1", "hi"));
    at(NOW + 5 * 60_000);
    await post(echo("instagram", "U1", { text: "Hello, this is the team" }));
    expect(Date.parse((await contact("instagram", "U1")).paused_until)).toBe(NOW + 5 * 60_000 + 24 * HOUR);
    at(NOW + 30 * 60_000);
    await post(dm("instagram", "U1", "how much?"));
    await post(tap("instagram", "U1"));
    expect(sent()).toHaveLength(1);
    at(NOW + 5 * 60_000 + 25 * HOUR);
    await post(dm("instagram", "U1", "how much?"));
    // A day after their last message the chat starts again: Instagram now says they follow, so the way to book (ticket 35).
    expect(sent()).toHaveLength(3);
    expect(bodyOf(sent()[1])).toBe(`${en().lines.price}\n\n${en().guideMember}`);
  });

  it("our own echoes never pause: Messenger by metadata, Instagram by the stored message id or right after our send", async () => {
    await post(dm("messenger", "P1", "hi"));
    at(NOW + 5 * 60_000);
    await post(echo("messenger", "P1", { app_id: 1234, metadata: METADATA, text: "x" }));
    expect((await contact("messenger", "P1")).paused_until).toBeNull();
    await post(echo("messenger", "P1", { app_id: 263902037430900, text: "typed in the Page inbox" }));
    expect((await contact("messenger", "P1")).paused_until).not.toBeNull();

    at(NOW);
    await post(dm("instagram", "U1", "hi"));
    await post(echo("instagram", "U1", { text: "x" })); // arrives within the minute
    at(NOW + 5 * 60_000);
    const ours = wrap("instagram", [{ sender: { id: "IG1" }, recipient: { id: "U1" }, timestamp: 1, message: { mid: "m_out" + n, is_echo: true } }]);
    await post(ours);
    expect((await contact("instagram", "U1")).paused_until).toBeNull();
  });

  it("the \"delete my data\" reply's echo and the Business Suite instant reply never pause the bot (Rohit's live test, 31 Oct)", async () => {
    await post(dm("instagram", "U5", "hi"));
    at(NOW + 5 * 60_000);
    await post(dm("instagram", "U5", "delete my data"));
    // Both echo back with no row left: the instant reply (Business Suite answers the "first" message) and our "Done".
    await post(echo("instagram", "U5", { text: `${config.social.inboxAutoReplies[0]} We share a short Pranic Healing tip every week here…` }));
    await post(echo("instagram", "U5", { text: en().deleted }));
    expect(await contact("instagram", "U5")).toBeNull();
    at(NOW + 9 * 60_000);
    const before = sent().length;
    await post(dm("instagram", "U5", "Hello can i book"));
    expect(sent().length).toBeGreaterThan(before); // they follow (the fake says yes): the booking guide
    expect(sent().at(-1).recipient).toEqual({ id: "U5" });
    // Days later, the instant reply fires again: still not the team.
    at(NOW + 3 * 24 * HOUR);
    await post(echo("instagram", "U5", { text: `${config.social.inboxAutoReplies[0]} …` }));
    expect((await contact("instagram", "U5")).paused_until).toBeNull();
    // A message the team types by hand still pauses.
    await post(echo("instagram", "U5", { text: "Hi, this is Shantha's team" }));
    expect((await contact("instagram", "U5")).paused_until).not.toBeNull();
  });

  it("SOCIAL_REPLIES not \"true\": 200, and nothing stored or sent", async () => {
    for (const v of ["false", "", "TRUE"]) {
      flags.SOCIAL_REPLIES = v;
      expect((await post(dm("instagram", "U1", "hi"))).status).toBe(200);
      expect((await post(tap("messenger", "P1"))).status).toBe(200);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await count("SELECT COUNT(*) n FROM social_contacts")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM social_seen")).toBe(0);
    // The verify GET still works with the switch off.
    expect(await (await app.request("/meta/webhook?hub.mode=subscribe&hub.verify_token=meta-verify&hub.challenge=5", {}, env())).text()).toBe("5");
  });

  it("SENDS off (env) or paused in /admin: nothing goes out", async () => {
    flags.SENDS = "false";
    await post(dm("instagram", "U1", "hi"));
    flags.SENDS = "true";
    await db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('SENDS', 'false', '2026-10-30T00:00:00Z')").run();
    await post(dm("instagram", "U2", "hi"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("no message text, name or username is stored", async () => {
    const TEXT = "my private sentence about my family";
    await post(wrap("instagram", [from("U1", "instagram", { message: { mid: "m_p1", text: TEXT } })]));
    await post(tap("instagram", "U1"));
    await post(echo("instagram", "U1", { text: "Typed by the team " + TEXT }));
    const dump = JSON.stringify([
      ...(await db.prepare("SELECT * FROM social_contacts").all()).results,
      ...(await db.prepare("SELECT * FROM social_seen").all()).results,
      ...(await db.prepare("SELECT * FROM events").all()).results,
      ...(await db.prepare("SELECT * FROM messages").all()).results,
    ]);
    expect(dump).not.toContain("private sentence");
    expect(dump).not.toContain("Typed by the team");
    const cols = Object.keys((await contact("instagram", "U1"))!);
    expect(cols.filter((c) => /text|body|name|message/.test(c))).toEqual([]);
  });

  it("a webhook retry (same message id) is answered once", async () => {
    const body = dm("instagram", "U1", "how much?");
    await post(body);
    await post(body);
    const t = tap("instagram", "U1");
    await post(t);
    await post(t);
    expect(sent()).toHaveLength(3); // the ask, then the guide and the questions
    expect(profileCalls()).toHaveLength(2); // the first DM's check and the tap's
  });

  it("a failed send is logged by code only and doesn't move the step on", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ error: { code: 10, message: "secret detail U1" } }), { status: 400 }));
    await post(dm("messenger", "P1", "my secret words"));
    expect(lines).toContain("social send failed 10");
    expect(lines.join("\n")).not.toMatch(/secret|P1/);
    expect((await contact("messenger", "P1")).step).toBe("NEW");
    vi.restoreAllMocks();
  });

  it("after 30 days without a message the flow starts again; someone who confirmed the follow gets 'Welcome back!' instead of the ask", async () => {
    await post(tap("messenger", "P1"));
    expect((await contact("messenger", "P1")).step).toBe("LINKED");
    expect((await contact("messenger", "P1")).followed_at).toBe(iso(NOW));
    await post(dm("messenger", "P2", "hi")); // asked, never tapped
    at(NOW + 31 * 24 * HOUR);
    await post(dm("messenger", "P1", "hi"));
    expect(sent().at(-1).message).toEqual({ text: withLink("Welcome back! You can book your ₹99 15-minute call with Shantha Rao here:"), quick_replies: QR_EN, metadata: METADATA });
    expect((await contact("messenger", "P1")).step).toBe("LINKED");
    await post(dm("messenger", "P2", "hi"));
    expect(bodyOf(sent().at(-1))).toBe(msgrAsk());
    expect((await contact("messenger", "P2")).step).toBe("ASKED");
  });

  it("'delete my data' deletes their row at once and says so", async () => {
    await post(dm("instagram", "U1", "hi"));
    await post(dm("instagram", "U1", "Please delete my data"));
    expect(await contact("instagram", "U1")).toBeNull();
    expect(bodyOf(sent().at(-1))).toBe(en().deleted);
  });

  it("a crisis message gets the WhatsApp bot's Tele-MANAS message (no follow ask), no selling for a week, an item and an email", async () => {
    await post(dm("instagram", "U1", "I want to die"));
    expect(sent()).toHaveLength(1);
    expect(bodyOf(sent()[0])).toBe(allCopy.en.crisis.replaceAll("*", ""));
    expect(bodyOf(sent()[0])).toContain("14416");
    expect(Date.parse((await contact("instagram", "U1")).paused_until)).toBe(NOW + config.safety.noSellDays * 24 * HOUR);
    const item = await db.prepare("SELECT kind, target FROM attention").first<Json>();
    expect(item.kind).toBe("SOCIAL_SAFETY");
    expect(item.target).toMatch(/^instagram:[0-9a-f]{12}$/);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: "owner@example.invalid", subject: "Urgent: crisis message on Instagram" });
    expect(emails[0].text).not.toMatch(/want to die|U1/);
    at(NOW + 2 * 24 * HOUR);
    await post(dm("instagram", "U1", "hi"));
    expect(sent()).toHaveLength(1);
    // A second crisis message still gets the safety message, but no second item or email.
    await post(dm("instagram", "U1", "I want to die"));
    expect(sent()).toHaveLength(2);
    expect(emails).toHaveLength(1);
    // Even while SENDS is paused in /admin (never when the env flag is off).
    await db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('SENDS', 'false', '2026-10-30T00:00:00Z')").run();
    await post(dm("messenger", "P9", "मरना चाहता हूँ"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.hi.crisis.replaceAll("*", ""));
  });

  it("an emergency gets the 112 / 108 message and a day's pause, no email", async () => {
    await post(dm("messenger", "P1", "my father is having a stroke"));
    expect(bodyOf(sent()[0])).toBe(allCopy.en.emergency.replaceAll("*", ""));
    expect(Date.parse((await contact("messenger", "P1")).paused_until)).toBe(NOW + 24 * HOUR);
    expect(emails).toHaveLength(0);
  });

  it("a crisis comment gets the helpline message as its private reply (no follow ask), no selling for a week, the item and the email", async () => {
    await post({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { from: { id: "AUTH1" }, id: "cx1", text: "I want to end my life", media: { id: "M1" } } }] }] });
    expect(sent()).toHaveLength(1);
    expect(sent()[0].recipient).toEqual({ comment_id: "cx1" });
    expect(bodyOf(sent()[0])).toBe(allCopy.en.crisis.replaceAll("*", ""));
    expect(Date.parse((await contact("instagram", "IGSID1")).paused_until)).toBe(NOW + config.safety.noSellDays * 24 * HOUR);
    expect((await db.prepare("SELECT kind FROM attention").first<Json>()).kind).toBe("SOCIAL_SAFETY");
    expect(emails).toHaveLength(1);
    expect(emails[0].subject).toBe("Urgent: crisis message on Instagram");
    await post(dm("instagram", "IGSID1", "how much?"));
    expect(sent()).toHaveLength(1);
    // With SENDS off in env nothing goes, but the team is still told.
    flags.SENDS = "false";
    await post({ object: "page", entry: [{ id: "PAGE1", changes: [{ field: "feed", value: { from: { id: "AUTH2" }, item: "comment", verb: "add", comment_id: "fx1", post_id: "PO1", message: "I want to die" } }] }] });
    expect(sent()).toHaveLength(1);
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(2);
  });

  it("the clean-up deletes old message ids after a week and a person's row 90 days after their last message", async () => {
    await post(dm("instagram", "U1", "hi"));
    await cleanSocial(env(), NOW + 6 * 24 * HOUR);
    expect(await count("SELECT COUNT(*) n FROM social_seen")).toBe(4); // in:, out:, the hash of our text and the one-reply-a-minute key
    await cleanSocial(env(), NOW + 8 * 24 * HOUR);
    expect(await count("SELECT COUNT(*) n FROM social_seen")).toBe(0);
    expect(await count("SELECT COUNT(*) n FROM social_contacts")).toBe(1);
    await cleanSocial(env(), NOW + 91 * 24 * HOUR);
    expect(await count("SELECT COUNT(*) n FROM social_contacts")).toBe(0);
  });

  it("every button title is at most 20 characters and every text fits Meta's limits, in both languages", () => {
    for (const w of [en(), hi()]) {
      for (const t of [w.btnVisit, ...Object.values(w.btnFollowing), w.btnBook, w.btnChat, ...Object.values(w.qrTitles)]) expect(t.length, t).toBeLessThanOrEqual(20);
      for (const line of Object.values(w.lines)) expect(`${line}\n\n${w.guide}`.length).toBeLessThanOrEqual(640);
      for (const t of [w.ask, w.notYet, w.questions, w.commentBook, w.welcomeBack, w.welcomeBooked, w.paidProblem, w.stopped, w.thanksBooked, w.after()]) expect(t.length).toBeLessThanOrEqual(640);
      for (const line of Object.values(w.lines)) expect(`${line}\n\n${w.askAgain}`.length).toBeLessThanOrEqual(640);
      for (const line of Object.values(w.lines)) expect(`${line}\n\n${w.guideMember}`.length).toBeLessThanOrEqual(640);
      // Messenger text (2,000 characters) with the longest link written out.
      const link = `https://wa.me/1?text=${encodeURIComponent(w.prefill)}`;
      for (const line of Object.values(w.lines)) expect(`${line}\n\n${w.guide}\n\n${w.btnBook}: ${link}`.length).toBeLessThanOrEqual(2000);
      expect(`${w.askAgain}\n\n${w.pageLabel}: ${PAGE}\n${w.btnBook}: ${link}`.length).toBeLessThanOrEqual(2000);
      expect(new TextEncoder().encode(w.after("https://wa.me/1?text=" + "x".repeat(120))).length).toBeLessThan(1000);
      // No phone number anywhere except inside the wa.me link.
      for (const t of [w.ask, w.askAgain, w.notYet, w.guide, w.guideMember, w.welcomeBack, w.welcomeBooked, w.thanksBooked, w.paidProblem, w.stopped, w.questions, w.deleted, w.commentBook, w.after(), ...Object.values(w.lines)]) expect(t).not.toMatch(/\d{6,}|\+91/);
      // Ticket 33: every answer (WhatsApp's too), alone and with the way to book, on Instagram (640) and Messenger (2,000, the long link
      // when PUBLIC_URL is unset); no *bold*; WhatsApp's buttons are only ever named "on WhatsApp".
      const cp = allCopy[w === en() ? "en" : "hi"];
      for (const [topic, line] of Object.entries(w.lines)) {
        expect(line.length, topic).toBeGreaterThan(20);
        expect(line.length, topic).toBeLessThanOrEqual(640);
        expect(`${line}\n\n${w.guide}\n\n${w.btnBook}: ${link}`.length, topic).toBeLessThanOrEqual(2000);
        expect(line, topic).not.toContain("*");
        for (const b of [cp.btnPerson, cp.btnHelp, cp.rowMyBookings, cp.btnBook, "Menu", "मेनू"]) if (line.includes(`"${b}"`)) expect(line, topic).toContain("WhatsApp");
      }
    }
  });
});

describe("returning people, bookings and the other realistic cases", () => {
  const MIN = 60_000;
  const waMessage = (wamid: string, body: string) => ({ entry: [{ changes: [{ value: { contacts: [{ wa_id: "919999999999", profile: { name: "Test" } }], messages: [{ id: wamid, from: "919999999999", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body } }] } }] }] });
  const icebreaker = (p: P, user: string, payload: string) => wrap(p, [from(user, p, { postback: { mid: `m_ib${user}`, title: "Prices", payload } })]);

  it("Instagram: someone who already follows us gets no follow ask on their first DM: the topic line, the way to book, the questions", async () => {
    followsFirst = true;
    await post(dm("instagram", "U1", "how much is a session?"));
    expect(profileCalls()).toHaveLength(1);
    const [guide, questions] = sent();
    expect(bodyOf(guide)).toBe(`${en().lines.price}\n\n${en().guideMember}`);
    expect(en().guideMember).toMatch(/^Thanks for being part of our community! This is Disha Dira's automated booking assistant\./);
    expect(buttonsOf(guide)).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
    expect(questions.message.quick_replies).toEqual(QR_EN);
    expect(await contact("instagram", "U1")).toMatchObject({ step: "LINKED", followed_at: iso(NOW), ref_code: "IGAAAAA" });
    // No answer from Instagram: the normal ask (fail open). Spam never skips the ask.
    follows = "error";
    await post(dm("instagram", "U2", "hi"));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
    follows = true;
    await post(dm("instagram", "U3", "Grow your business with our SEO services, get more leads"));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
  });

  it("the WhatsApp chat their link opens is linked by the code (taken out of the message); once paid, they get 'Welcome back' for bookings, not the ₹99 call", async () => {
    await post(tap("messenger", "P1"));
    expect(bodyOf(sent().at(-1))).toContain(`${PUB}/b/FBAAAAA`);
    const short = await app.request("/b/FBAAAAA", {}, env());
    expect(short.headers.get("Location")).toContain(`(ref%3A%20FBAAAAA)`);
    // They open WhatsApp: the prefilled text arrives with the code.
    expect((await post(waMessage("wamid.R1", "Hi, I'd like to book a ₹99 call (ref: FBAAAAA)"), "/wa/webhook")).status).toBe(200);
    const conv = await db.prepare("SELECT id FROM conversations WHERE wa_id = '919999999999'").first<{ id: number }>();
    expect((await contact("messenger", "P1")).wa_conversation_id).toBe(conv!.id);
    const stored = await db.prepare("SELECT body FROM messages WHERE wa_message_id = 'wamid.R1'").first<{ body: string }>();
    expect(stored!.body).toBe("Hi, I'd like to book a ₹99 call");
    expect(sent().at(-1).messaging_product).toBe("whatsapp"); // the WhatsApp bot answered as usual
    expect(await socialLines(env(), NOW)).toEqual(["- Messenger: 1 people, 1 opened WhatsApp, 0 booked"]);
    // The ₹99 call is paid.
    const intro = await db.prepare("INSERT INTO intros (conversation_id, service, state) VALUES (?1, 'HEALING', 'PAID')").bind(conv!.id).run();
    await db.prepare("INSERT INTO payments (provider, purpose, target_id, amount_paise, state) VALUES ('razorpay', 'INTRO', ?1, 9900, 'PAID')").bind(intro.meta.last_row_id).run();
    expect(await socialLines(env(), NOW)).toEqual(["- Messenger: 1 people, 1 opened WhatsApp, 1 booked"]);
    at(NOW + 2 * 24 * HOUR);
    await post(dm("messenger", "P1", "hello"));
    expect(sent().at(-1).message).toEqual({
      text: `${en().welcomeBooked}\n\nBook on WhatsApp: ${`${PUB}/b/FBAAAAA/back`}`,
      metadata: METADATA,
    });
    expect(en().welcomeBooked).toBe("Welcome back! For your booking, a new session (₹799) or a package, message us on WhatsApp. We reply there:");
    // A question is still answered; a comment gets the same welcome, privately.
    await post(dm("messenger", "P1", "how much is a session"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.price));
    commentRecipient = "P1";
    await post({ object: "page", entry: [{ id: "PAGE1", changes: [{ field: "feed", value: { from: { id: "P1" }, item: "comment", verb: "add", comment_id: "fcb1", post_id: "PO9", message: "Lovely" } }] }] });
    expect(sent().at(-1).message.text).toBe(`${en().welcomeBooked}\n\nBook on WhatsApp: ${`${PUB}/b/FBAAAAA/back`}`);
    // The digest has the section.
    const { digestText } = await import("../src/report");
    expect(await digestText(env(), NOW + 2 * 24 * HOUR)).toContain("Instagram and Messenger (last 7 days)\n- Messenger: 1 people, 1 opened WhatsApp, 1 booked");
  });

  it("'I booked already' / 'paid' / our WhatsApp number: thanks and no more selling; paid with no confirmation: 'Talk to a person' on WhatsApp", async () => {
    await post(dm("instagram", "U1", "hi"));
    at(NOW + 2 * MIN);
    await post(dm("instagram", "U1", "I booked already"));
    expect(bodyOf(sent().at(-1))).toBe("Thank you! We'll see you on WhatsApp. 🙏");
    expect((await contact("instagram", "U1")).said_booked_at).toBe(iso(NOW + 2 * MIN));
    at(NOW + 7 * HOUR);
    await post(dm("instagram", "U1", "hello"));
    expect(bodyOf(sent().at(-1))).toBe(en().welcomeBooked); // never the follow ask again
    await post(dm("messenger", "P1", "Maine payment kar diya but confirmation nahi aaya"));
    expect(bodyOf(sent().at(-1))).toBe(`${hi().paidProblem}\n\nWhatsApp पर बुक करें: ${`${PUB}/b/FBAAAAA/hi/back`}`);
    await post(dm("messenger", "P2", `ok ${config.businessNumber}`));
    expect(bodyOf(sent().at(-1))).toBe(en().thanksBooked);
    await post(dm("messenger", "P3", "is it paid?"));
    expect(bodyOf(sent().at(-1))).toBe(msgrAsk()); // a question about paying is not "I paid"
  });

  it("'not interested' / 'stop': one polite line, then nothing (comments too) until they tap or 30 days pass; insults get nothing", async () => {
    await post(dm("messenger", "P1", "hi"));
    at(NOW + 2 * MIN);
    await post(dm("messenger", "P1", "Not interested, please stop"));
    expect(bodyOf(sent().at(-1))).toBe("Okay, we won't send you any more automatic messages here. If you'd like to book later, message us on WhatsApp anytime.");
    const n0 = sent().length;
    at(NOW + 20 * MIN);
    await post(dm("messenger", "P1", "how much?"));
    commentRecipient = "P1";
    await post({ object: "page", entry: [{ id: "PAGE1", changes: [{ field: "feed", value: { from: { id: "P1" }, item: "comment", verb: "add", comment_id: "fcs1", post_id: "PO1", message: "Nice" } }] }] });
    expect(sent()).toHaveLength(n0);
    await post(qrFollow("P1")); // a deliberate tap ends it
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().guide));
    // Hindi "stop"; and the 30-day restart ends a stop.
    await post(dm("instagram", "U1", "बंद करो"));
    expect(bodyOf(sent().at(-1))).toBe(hi().stopped);
    at(NOW + 32 * 24 * HOUR);
    await post(dm("instagram", "U1", "namaste, kitna hai?"));
    expect(bodyOf(sent().at(-1))).toBe(hi().ask);
    // Insults: no reply, first message or later, DM or comment.
    const n1 = sent().length;
    await post(dm("instagram", "R1", "you idiot"));
    await post({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { from: { id: "R2" }, id: "cr1", text: "shut up bot", media: { id: "M1" } } }] }] });
    expect(sent()).toHaveLength(n1);
  });

  it("her number or a call: the WhatsApp-only line, never a number; abroad / Dubai: by phone from anywhere, India time", async () => {
    await post(dm("messenger", "P1", "hi"));
    at(NOW + 2 * MIN);
    await post(dm("messenger", "P1", "Can you give me Shantha's phone number?"));
    expect(bodyOf(sent().at(-1))).toBe(`${en().lines.call}\n\n${en().askAgain}\n\nOur Page: ${PAGE}\nBook on WhatsApp: ${WA_BOOK}`);
    expect(en().lines.call).toBe("We don't take calls here or share a number. The quickest way to talk to Shantha Rao is the ₹99 15-minute call: you choose a time on WhatsApp, and she calls you.");
    await post(qrFollow("P1"));
    at(NOW + 4 * MIN);
    await post(dm("messenger", "P1", "I am in Dubai, can I still join?"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.where));
    await post(dm("messenger", "P1", "call me please"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.call));
    for (const w of [en(), hi()]) expect(w.lines.call).not.toMatch(/\d{6,}|\+91/);
  });

  it("ten messages in a minute get one reply; an ice breaker tap is a first message (follow ask, topic kept); a reply to a private reply days later is a normal DM", async () => {
    for (let i = 0; i < 10; i++) await post(dm("instagram", "U1", i % 2 ? "hello?" : "how much is it???"));
    expect(sent()).toHaveLength(1);
    await post(icebreaker("instagram", "U2", "SOCIAL_Q_PRICE"));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
    expect((await contact("instagram", "U2")).topic).toBe("price");
    await post(icebreaker("messenger", "P2", "SOCIAL_Q_HOW"));
    expect(bodyOf(sent().at(-1))).toBe(msgrAsk());
    await post(qrFollow("P2"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(`${en().lines.how}\n\n${en().guide}`));
    // A comment's private reply, answered three days later.
    commentRecipient = "IGSID9";
    await post({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { from: { id: "AUTH9" }, id: "cd1", text: "Beautiful", media: { id: "M1" } } }] }] });
    at(NOW + 3 * 24 * HOUR);
    await post(dm("instagram", "IGSID9", "how much is it?"));
    expect(bodyOf(sent().at(-1))).toBe(en().ask); // days later the chat starts again: the follow ask (the topic kept for after the follow)
    expect((await contact("instagram", "IGSID9")).topic).toBe("price");
  });

  it("after \"delete my data\", a new comment on a post they commented on before gets the follow ask again (comment id ≠ messaging id)", async () => {
    // Rohit's test, 31 Oct: the earlier comment's key outlived the row, so the new comment got nothing.
    commentRecipient = "IGSID7";
    const comment = (id: string) => ({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { from: { id: "AUTH7" }, id, text: "Info", media: { id: "M7" } } }] }] });
    await post(comment("cdel1"));
    expect(sent()).toHaveLength(1);
    await post(comment("cdel2")); // same post, row kept: still one reply per post
    expect(sent()).toHaveLength(1);
    at(NOW + HOUR);
    await post(dm("instagram", "IGSID7", "delete my data"));
    expect(await contact("instagram", "IGSID7")).toBeNull();
    at(NOW + 2 * HOUR);
    await post(comment("cdel3"));
    expect(sent().at(-1).recipient).toEqual({ comment_id: "cdel3" });
    expect(buttonsOf(sent().at(-1)).map((b) => b.payload ?? b.url)).toContain(FOLLOWING);
    // A key from an earlier version with no row at all behaves the same.
    await db.prepare("INSERT INTO social_seen (key, at) VALUES ('c:instagram:AUTH8:M7', ?1)").bind(iso(NOW)).run();
    commentRecipient = "IGSID8";
    await post({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { from: { id: "AUTH8" }, id: "cdel4", text: "Info", media: { id: "M7" } } }] }] });
    expect(sent().at(-1).recipient).toEqual({ comment_id: "cdel4" });
  });
});

describe("ticket 33: WhatsApp's FAQ answers on Instagram and Messenger", () => {
  const MIN = 60_000;
  const LONG_HI = waLink("instagram", "नमस्ते");
  const chatLink = (p: P, hiLang = false) => (p === "instagram" ? waLink("instagram", hiLang ? "नमस्ते" : "Hi") : `${PUB}/b/FBAAAAA${hiLang ? "/hi" : ""}/back`);
  // Typed after the link, in English: the WhatsApp router's topic, and the line social sends (WhatsApp's own words).
  const cases: [string, string, string][] = [
    ["Is this a scam?", "trust", allCopy.en.answerTrust],
    ["What are your timings?", "timings", allCopy.en.faqAnswers.timings],
    ["Can I come to your clinic?", "in_person", allCopy.en.answerInPerson],
    ["Do you accept paypal?", "abroad", allCopy.en.answerAbroad.replace('tap "Talk to a person"', 'message us on WhatsApp and tap "Talk to a person" there')],
    ["I think someone put buri nazar on my family", "black_magic", allCopy.en.readingSpell], // ticket 52: the reading-safety reply replaced the old answer
    ["What is the process?", "how_it_works", allCopy.en.faqAnswers.how_it_works],
    ["Why should I do pranic healing?", "what", socialWords("en").lines.what],
    ["When is my call?", "my_booking", 'To see your booking, message us on WhatsApp and tap "Help", then "My bookings" there.'],
    ["money deducted twice, what now?", "payment_issue", allCopy.en.answerPayment.replace('tap "Talk to a person"', 'message us on WhatsApp and tap "Talk to a person" there')],
    ["I have thyroid, can it help?", "medical", allCopy.en.answerMedical],
  ];
  const NO_BOOK = ["my_booking", "payment_issue", "medical"];

  it("the topics: WhatsApp's router answers them, and so does social (\"Why should I do pranic healing?\" included)", () => {
    for (const [text, topic, line] of cases) {
      expect(topicOf(text), text).toBe(topic);
      expect(en().lines[topicOf(text)!], text).toBe(line);
    }
    expect(matchTopic("Why should I do pranic healing?")).toBe("what_is_this"); // WhatsApp answers it with "what is this"
    // Social's own topics and greetings are unchanged.
    expect(topicOf("how much is it")).toBe("price");
    expect(topicOf("I live in Dubai, can I join?")).toBe("where");
    expect(topicOf("Can I book an appointment")).toBe("book");
    expect(topicOf("discount please")).toBe("price"); // the router's word, social's line
    for (const t of ["good morning", "hello", "ok thanks", "namaste ji"]) expect(topicOf(t), t).toBeNull();
    // Hindi and Roman Hindi.
    expect(topicOf("क्या यह असली है?")).toBe("trust");
    expect(topicOf("meri call kab hai")).toBe("my_booking");
    expect(topicOf("मुझे शुगर है")).toBe("medical");
    expect(hi().lines.trust).toBe(allCopy.hi.answerTrust);
    expect(hi().lines.abroad).toContain('हमें WhatsApp पर मैसेज करें और वहाँ "किसी से बात करें" दबाएँ');
    expect(hi().lines.my_booking).toBe('अपनी बुकिंग देखने के लिए हमें WhatsApp पर मैसेज करें और वहाँ "मदद", फिर "मेरी बुकिंग" दबाएँ।');
    for (const w of [en(), hi()]) expect(w.lines.medical).not.toMatch(/\bcure[sd]?\b(?! any)|ठीक कर/i);
  });

  it("Messenger, after the link: each answer with the short WhatsApp link and the questions; illness, bookings and payments: [Message on WhatsApp]", async () => {
    await post(qrFollow("P1"));
    for (const [i, [text, topic, line]] of cases.entries()) {
      at(NOW + (i + 1) * MIN);
      await post(dm("messenger", "P1", text));
      const m = sent().at(-1).message;
      if (NO_BOOK.includes(topic)) expect(m, text).toEqual({ text: `${line}\n\nMessage on WhatsApp: ${chatLink("messenger")}`, metadata: METADATA });
      else expect(m, text).toEqual({ text: `${line}\n\nBook on WhatsApp: ${WA_BOOK}`, quick_replies: QR_EN, metadata: METADATA });
      expect(m.text).not.toMatch(/wa\.me|%20/);
    }
    expect(sent()).toHaveLength(1 + cases.length);
    // The same topic again the same day: nothing (each topic once a day); the pointer then waits its 6 hours.
    await post(dm("messenger", "P1", "Is it a scam really?"));
    expect(sent()).toHaveLength(1 + cases.length + 1); // the pointer, once
    await post(dm("messenger", "P1", "are you fake"));
    expect(sent()).toHaveLength(1 + cases.length + 1);
  });

  it("Instagram, after the link: the answer and its button; Hindi gets Hindi", async () => {
    followsFirst = true;
    await post(tap("instagram", "U1"));
    await post(dm("instagram", "U1", "Is this a scam?"));
    expect(sent().at(-1).message.attachment.payload).toEqual({ template_type: "button", text: allCopy.en.answerTrust, buttons: [{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }] });
    await post(dm("instagram", "U1", "I have thyroid, can it help?"));
    expect(sent().at(-1).message.attachment.payload).toEqual({ template_type: "button", text: allCopy.en.answerMedical, buttons: [{ type: "web_url", url: chatLink("instagram"), title: "Message on WhatsApp" }] });
    // Hindi, both platforms.
    await post(tap("instagram", "U2"));
    await post(dm("instagram", "U2", "kya ye fraud hai?"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.hi.answerTrust);
    expect(buttonsOf(sent().at(-1))).toEqual([{ type: "web_url", url: waLink("instagram", "नमस्ते, मुझे ₹99 की कॉल बुक करनी है"), title: "WhatsApp पर बुक करें" }]);
    await post(dm("instagram", "U2", "मेरी कॉल कब है?"));
    expect(bodyOf(sent().at(-1))).toBe(hi().lines.my_booking);
    expect(buttonsOf(sent().at(-1))).toEqual([{ type: "web_url", url: LONG_HI, title: "WhatsApp पर लिखें" }]);
    await post(qrFollow("P2"));
    await post(dm("messenger", "P2", "कॉल किस समय होती है?"));
    expect(bodyOf(sent().at(-1))).toBe(`${allCopy.hi.faqAnswers.timings}\n\nWhatsApp पर बुक करें: ${WA_BOOK_HI}`);
    await post(dm("messenger", "P2", "मुझे शुगर है, क्या यह मदद करेगा?"));
    expect(bodyOf(sent().at(-1))).toBe(`${allCopy.hi.answerMedical}\n\nWhatsApp पर लिखें: ${chatLink("messenger", true)}`);
  });

  it("before the follow: the ask again carries the answer line; safety still comes first", async () => {
    await post(dm("messenger", "P1", "hi"));
    at(NOW + 2 * MIN);
    await post(dm("messenger", "P1", "Is this a scam?"));
    expect(bodyOf(sent().at(-1))).toBe(`${allCopy.en.answerTrust}\n\n${en().askAgain}\n\nOur Page: ${PAGE}\nBook on WhatsApp: ${WA_BOOK}`);
    await post(dm("instagram", "U1", "hello"));
    at(NOW + 4 * MIN);
    await post(dm("instagram", "U1", "Why should I do pranic healing?"));
    expect(bodyOf(sent().at(-1))).toBe(`${en().lines.what}\n\n${en().askAgain}`);
    expect(buttonsOf(sent().at(-1)).map((b: Json) => b.title)).toEqual(["Visit profile", "I'm following", "Book on WhatsApp"]);
    // A first message's topic waits for the follow, then leads the guide.
    await post(dm("messenger", "P3", "What are your timings?"));
    expect(bodyOf(sent().at(-1))).toBe(msgrAsk());
    await post(qrFollow("P3"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(`${allCopy.en.faqAnswers.timings}\n\n${en().guide}`));
    // A crisis is still the helpline message, never an FAQ answer.
    await post(dm("messenger", "P4", "I want to die, is this a scam"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.en.crisis.replaceAll("*", ""));
  });
});

describe("ticket 33: short links", () => {
  const digits = config.businessNumber.replace(/\D/g, "");
  const get = (path: string, e = env()) => app.request(path, { redirect: "manual" }, e);

  it("/b/<ref> and /b/<ref>/hi send the person to WhatsApp with the same text and ref; /back with \"Hi\"", async () => {
    for (const [path, url] of [
      ["/b/FBAAAAA", waLink("messenger")],
      ["/b/FBAAAAA/hi", waLink("messenger", "नमस्ते, मुझे ₹99 की कॉल बुक करनी है")],
      ["/b/IGK7Q2M", `https://wa.me/${digits}?text=${encodeURIComponent("Hi, I'd like to book a ₹99 call (ref: IGK7Q2M)")}`],
      ["/b/FBGJCGT/back", `https://wa.me/${digits}?text=${encodeURIComponent("Hi (ref: FBGJCGT)")}`],
      ["/b/FBGJCGT/hi/back", `https://wa.me/${digits}?text=${encodeURIComponent("नमस्ते (ref: FBGJCGT)")}`],
      ["/b/FBGJCGT/", waLink("messenger").replace("FBAAAAA", "FBGJCGT")],
    ]) {
      const res = await get(path);
      expect(res.status, path).toBe(302);
      expect(res.headers.get("Location"), path).toBe(url);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    // Public: no Access, no PUBLIC_URL needed, nothing stored.
    expect((await get("/b/FBAAAAA", { ...(env() as object), PUBLIC_URL: undefined } as never)).status).toBe(302);
    expect(await count("SELECT COUNT(*) n FROM social_seen")).toBe(0);
  });

  it("anything that is not a ref code goes to plain wa.me: never a 404, never the input echoed", async () => {
    for (const path of ["/b", "/b/", "/b/FBAAAA", "/b/FBAAAAAA", "/b/fbaaaaa", "/b/FB0AAAA", "/b/FBIAAAA", "/b/XXAAAAA", "/b/FBAAAAA/fr", "/b/FBAAAAA/back/hi",
      "/b/%3Cscript%3E", "/b/FBAAAAA%0d%0aSet-Cookie:x", "/b/FBAAAAA/hi/back/x", "/b/" + "A".repeat(500)]) {
      const res = await get(path);
      expect(res.status, path).toBe(302);
      expect(res.headers.get("Location"), path).toBe(`https://wa.me/${digits}`);
    }
  });

  it("/fb goes to the Facebook Page and /ig to the Instagram profile", async () => {
    const fb = await get("/fb");
    expect(fb.status).toBe(302);
    expect(fb.headers.get("Location")).toBe(config.social.facebookPageUrl);
    const ig = await get("/ig");
    expect(ig.status).toBe(302);
    expect(ig.headers.get("Location")).toBe(config.social.instagramUrl);
  });

  it("Messenger writes the short links (before and after); without PUBLIC_URL, the long ones as before", async () => {
    await post(dm("messenger", "P1", "hi"));
    at(NOW + 2 * 60_000);
    await post(dm("messenger", "P1", "how much?"));
    expect(bodyOf(sent().at(-1))).toBe(`${en().lines.price}\n\n${en().askAgain}\n\nOur Page: https://bot.example.invalid/fb\nBook on WhatsApp: https://bot.example.invalid/b/FBAAAAA`);
    const noBase = () => ({ ...(env() as object), PUBLIC_URL: undefined }) as never;
    const raw = JSON.stringify(dm("messenger", "P2", "hi"));
    await app.request("/meta/webhook", { method: "POST", body: raw, headers: { "X-Hub-Signature-256": await sign(raw) } }, noBase());
    expect(bodyOf(sent().at(-1))).toBe(`${en().ask}\n\nOur Page: ${config.social.facebookPageUrl}`);
  });
});

describe("the WhatsApp webhook is untouched", () => {
  it("/wa/webhook still verifies with its own token and answers a WhatsApp message; Instagram traffic never reaches it", async () => {
    expect(await (await app.request("/wa/webhook?hub.mode=subscribe&hub.verify_token=wa-verify&hub.challenge=9", {}, env())).text()).toBe("9");
    expect((await app.request("/wa/webhook?hub.mode=subscribe&hub.verify_token=meta-verify&hub.challenge=9", {}, env())).status).toBe(403);
    const wa = { entry: [{ changes: [{ value: { contacts: [{ wa_id: "919999999999", profile: { name: "Test" } }], messages: [{ id: "wamid.S1", from: "919999999999", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "hi" } }] } }] }] };
    expect((await post(wa, "/wa/webhook")).status).toBe(200);
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(1);
    expect(sent().at(-1).messaging_product).toBe("whatsapp");
    expect(await count("SELECT COUNT(*) n FROM social_contacts")).toBe(0);
    // An Instagram payload sent to /meta/webhook writes nothing WhatsApp-side.
    await post(dm("instagram", "U1", "hi"));
    expect(await count("SELECT COUNT(*) n FROM conversations")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM events WHERE event_key LIKE 'm_%'")).toBe(0);
  });
});

describe("GET /data-deletion", () => {
  it("is a public page that says what is kept and how to delete it, with no script", async () => {
    const res = await app.request("/data-deletion", {}, env());
    expect(res.status).toBe(200);
    const page = await res.text();
    expect(page).toContain(config.social.contactEmail);
    expect(page).toContain(`https://wa.me/${config.businessNumber.replace(/\D/g, "")}`);
    expect(page).toContain("We do not keep the text of your messages");
    expect(page).toContain("delete my data");
    expect(page).not.toMatch(/<script/i);
    expect(page).not.toContain(config.businessNumber);
    expect(res.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
  });
});

describe("comments: a private reply starts the same flow", () => {
  let cid = 0;
  const igComment = (author: string, media: string, text = "Beautiful 🙏", extra: object = {}) =>
    ({ object: "instagram", entry: [{ id: "IG1", time: Date.now(), changes: [{ field: "comments", value: { from: { id: author, username: "some_user" }, id: `c${++cid}`, text, media: { id: media, media_product_type: "REELS" }, ...extra } }] }] });
  const fbComment = (author: string, post: string, message = "Nice post", extra: object = {}) =>
    ({ object: "page", entry: [{ id: "PAGE1", time: Date.now(), changes: [{ field: "feed", value: { from: { id: author, name: "Some Name" }, item: "comment", verb: "add", comment_id: `fc${++cid}`, post_id: post, parent_id: post, message, created_time: 1, ...extra } }] }] });

  it("Instagram: a comment gets one private reply (recipient comment_id) with the follow ask; the row is kept under their messaging id", async () => {
    expect((await post(igComment("AUTH1", "MEDIA1", "Lovely! What is this?"))).status).toBe(200);
    const [m] = sent();
    expect(m.recipient).toEqual({ comment_id: `c${cid}` });
    expect(m.messaging_type).toBeUndefined();
    expect(bodyOf(m)).toBe(en().ask);
    expect(buttonsOf(m).map((b: Json) => b.payload ?? b.url)).toEqual([config.social.instagramUrl, FOLLOWING]);
    const row = await contact("instagram", "IGSID1");
    expect(row).toMatchObject({ step: "ASKED", commenter_id: "AUTH1", autos_today: 1 });
    // ... and the flow goes on from their tap (they follow now).
    followsFirst = true;
    await post(tap("instagram", "IGSID1"));
    expect(bodyOf(sent().at(-2))).toBe(`${en().lines.what}\n\n${en().guide}`); // the comment's topic, answered after the follow
    // No comment text, username or name is kept.
    const dump = JSON.stringify([...(await db.prepare("SELECT * FROM social_contacts").all()).results, ...(await db.prepare("SELECT * FROM social_seen").all()).results]);
    for (const t of ["Lovely", "some_user", "Some Name"]) expect(dump).not.toContain(t);
  });

  it("one private reply per commenter per post; a retry of the same comment is answered once", async () => {
    const first = igComment("AUTH1", "MEDIA1");
    await post(first);
    await post(first);
    await post(igComment("AUTH1", "MEDIA1", "again"));
    expect(sent()).toHaveLength(1);
    at(NOW + 30 * 60_000);
    commentRecipient = "IGSID1";
  emails = [];
    await post(igComment("AUTH1", "MEDIA2"));
    expect(sent()).toHaveLength(2);
    await post(igComment("AUTH2", "MEDIA1"));
    expect(sent()).toHaveLength(3);
  });

  it("skips our own comments and replies, live comments, and Page feed items that are not new comments", async () => {
    await post(igComment("IG1", "MEDIA1", "Thank you!", { parent_id: "c1" }));
    await post({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "live_comments", value: { from: { id: "AUTH9" }, id: "lc1", media: { id: "LIVE" } } }] }] });
    await post(fbComment("PAGE1", "POST1", "Thanks for asking"));
    await post(fbComment("AUTH3", "POST1", "edited", { verb: "edited" }));
    await post(fbComment("AUTH3", "POST1", "", { item: "reaction" }));
    await post(fbComment("AUTH3", "POST1", "x", { item: "post" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("every comment on another post gets a private reply; someone who had the link in the last 30 days, or follows us, gets only [Book on WhatsApp]", async () => {
    followsFirst = true;
    await post(igComment("AUTH1", "MEDIA1"));
    await post(tap("instagram", "IGSID1"));
    expect((await contact("instagram", "IGSID1")).step).toBe("LINKED");
    const before = sent().length;
    at(NOW + 2 * 24 * HOUR);
    await post(igComment("AUTH1", "MEDIA2"));
    expect(sent()).toHaveLength(before + 1);
    const m = sent().at(-1);
    expect(m.recipient).toEqual({ comment_id: `c${cid}` });
    expect(bodyOf(m)).toBe(en().commentBook);
    expect(bodyOf(m)).toBe("Thank you for your comment! To book a ₹99 15-minute call with Shantha Rao, tap below and message us on WhatsApp.");
    expect(buttonsOf(m)).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
    expect((await contact("instagram", "IGSID1")).step).toBe("LINKED");
    // Ticket 35: every comment on another post or reel gets one, however many and however soon; the same post again within a day: none.
    at(NOW + 2 * 24 * HOUR + 60_000);
    await post(igComment("AUTH1", "MEDIA3"));
    await post(igComment("AUTH1", "MEDIA4"));
    await post(igComment("AUTH1", "MEDIA2"));
    expect(sent()).toHaveLength(before + 3);
    expect(sent().slice(-2).map(bodyOf)).toEqual([en().commentBook, en().commentBook]);
    at(NOW + 3 * 24 * HOUR + 2 * 60_000);
    await post(igComment("AUTH1", "MEDIA2")); // the same post a day later: one more
    expect(sent()).toHaveLength(before + 4);
    // After 30 days: Instagram confirmed the follow, so still only the link (never the follow ask again).
    at(NOW + 31 * 24 * HOUR);
    await post(igComment("AUTH1", "MEDIA5"));
    expect(bodyOf(sent().at(-1))).toBe(en().commentBook);
    // Someone who had the link but never confirmed a follow, after 30 days: the follow ask.
    commentRecipient = "IGSID3";
    await db.prepare("INSERT INTO social_contacts (platform, user_id, commenter_id, step, link_sent_at, last_in_at) VALUES ('instagram', 'IGSID3', 'AUTH3', 'LINKED', ?1, ?1)").bind(iso(NOW)).run();
    await post(igComment("AUTH3", "MEDIA5"));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
    // Facebook: the link written out, no buttons.
    commentRecipient = "PSID1";
    await post(fbComment("AUTH2", "POST1"));
    await post(tap("messenger", "PSID1"));
    at(NOW + 33 * 24 * HOUR);
    await post(fbComment("AUTH2", "POST2", "Great post"));
    expect(sent().at(-1).message).toEqual({ text: withLink(en().commentBook), metadata: METADATA });
  });

  it("a paused chat and SOCIAL_REPLIES off stop the private reply; the daily limit no longer does (ticket 35)", async () => {
    await db.prepare("INSERT INTO social_contacts (platform, user_id, commenter_id, autos_since, autos_today) VALUES ('instagram', 'IGSID1', 'AUTH1', ?1, 3)").bind(iso(NOW)).run();
    await post(igComment("AUTH1", "MEDIA1"));
    expect(sent()).toHaveLength(1);
    fetchMock.mockClear();
    await db.prepare("INSERT INTO social_contacts (platform, user_id, paused_until) VALUES ('messenger', 'AUTH2', ?1)").bind(iso(NOW + HOUR)).run();
    await post(fbComment("AUTH2", "POST1"));
    flags.SOCIAL_REPLIES = "false";
    await post(igComment("AUTH3", "MEDIA1"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Facebook: a Page comment gets the private reply (with our metadata); their tap on Messenger gets the link", async () => {
    commentRecipient = "PSID1";
    await post(fbComment("AUTH1", "POST1", "Kitna charge hai?"));
    const [m] = sent();
    expect(m.recipient).toEqual({ comment_id: `fc${cid}` });
    expect(m.message).toEqual({ text: msgrAsk(hi()), quick_replies: followQr("मैंने फ़ॉलो किया"), metadata: METADATA });
    expect((await contact("messenger", "PSID1"))).toMatchObject({ commenter_id: "AUTH1", lang: "hi", step: "ASKED" });
    await post(tap("messenger", "PSID1"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(`${hi().lines.price}\n\n${hi().guide}`, hi(), WA_BOOK_HI));
  });

  it("Facebook: if the quick reply is refused in a private reply, the same text goes without it, saying to reply \"following\"", async () => {
    commentRecipient = "PSID1";
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ error: { code: 100 } }), { status: 400 }));
    await post(fbComment("AUTH1", "POST1", "Nice"));
    expect(sent().at(-1).message).toEqual({ text: `${msgrAsk()}\n\n${en().typeFollowing}`, metadata: METADATA });
    await post(dm("messenger", "PSID1", "following"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().guide));
  });

  it("Instagram: if the buttons are refused in a private reply, the ask goes as text, and a typed 'following' counts as the tap", async () => {
    refuseTemplateReply = true;
    followsFirst = true;
    await post(igComment("AUTH1", "MEDIA1"));
    const m = sent().at(-1);
    expect(m.message.text).toBe(`${en().ask}\n\n${config.social.instagramUrl}\n${en().typeFollowing}`);
    await post(dm("instagram", "IGSID1", "Following!"));
    expect(profileCalls()).toHaveLength(1);
    expect(bodyOf(sent().at(-2))).toBe(en().guide);
  });

  it("the public answer under the comment is off by default; when on, it goes after the private reply, in their language", async () => {
    await post(igComment("AUTH1", "MEDIA1"));
    expect(publicReplies()).toHaveLength(0);
    social.publicReply = true;
    await post(igComment("AUTH2", "MEDIA1", "बहुत अच्छा"));
    await post(fbComment("AUTH3", "POST1", "Nice"));
    expect(publicReplies()).toEqual([
      { url: `https://graph.facebook.com/${config.graphVersion}/c${cid - 1}/replies`, body: { message: "आपको DM भेजा है 🙏" } },
      { url: `https://graph.facebook.com/${config.graphVersion}/fc${cid}/comments`, body: { message: "Sent you a DM 🙏" } },
    ]);
  });
});

describe("ticket 34: timed-out sends and our own echoes", () => {
  const MIN = 60_000;
  const paused = async (p: P, user: string) => (await contact(p, user)).paused_until;

  it("Rohit's test, 1 Nov: the booking message timed out but arrived; its echo 3 minutes later doesn't pause, and 'What are your timings' is answered", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.join(" ")));
    followsFirst = true; // a known follower
    await post(dm("instagram", "U1", "Delete my data"));
    expect(bodyOf(sent().at(-1))).toBe(en().deleted);
    await post(echo("instagram", "U1", { text: en().deleted }));
    at(NOW + MIN);
    timeouts = 1; // Meta takes the booking message, but answers too late
    await post(dm("instagram", "U1", "Why should I do pranic healing?"));
    const booking = `${en().lines.what}\n\n${en().guideMember}`;
    expect(bodyOf(sent().at(-2))).toBe(booking);
    expect(buttonsOf(sent().at(-2))).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
    // The send counts as UNKNOWN, not FAILED: the questions still go and the step moves on.
    expect(sent().at(-1).message).toEqual({ text: en().questions, quick_replies: QR_EN });
    expect(await contact("instagram", "U1")).toMatchObject({ step: "LINKED", topic: null });
    expect(lines).toContain("social send failed timeout");
    expect(lines.join("\n")).not.toMatch(/U1|pranic/i);
    // (a) Its echo, 3 minutes later, with an id we never got: ours by its text (or, if Meta sends it so, by being a template).
    at(NOW + 4 * MIN);
    await post(echo("instagram", "U1", { text: booking }));
    await post(echo("instagram", "U1", { attachments: [{ type: "template", payload: { template_type: "button", buttons: [] } }] }));
    await post(echo("instagram", "U1", { text: en().questions, quick_replies: QR_EN }));
    expect(await paused("instagram", "U1")).toBeNull();
    // (b) Back from WhatsApp 5 minutes later: the answer, and the booking message is never sent twice.
    at(NOW + 9 * MIN);
    await post(dm("instagram", "U1", "What are your timings"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.en.faqAnswers.timings);
    expect(allCopy.en.faqAnswers.timings).toContain("Monday to Saturday, 2 pm to 7 pm");
    expect(sent().filter((m) => bodyOf(m) === booking)).toHaveLength(1);
    // The team typing by hand still pauses.
    at(NOW + 11 * MIN);
    await post(echo("instagram", "U1", { text: "Hi, this is Shantha's team" }));
    expect(await paused("instagram", "U1")).not.toBeNull();
    // No customer text is kept: the hashes are of our own messages.
    const keys = (await db.prepare("SELECT key FROM social_seen WHERE key LIKE 'ot:%'").all<{ key: string }>()).results.map((r) => r.key);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k).toMatch(/^ot:instagram:U1:[0-9a-f]{12}$/);
  }, 30_000);

  it("the same minute: a question right after a timed-out booking message is answered, never the booking message again", async () => {
    followsFirst = true;
    timeouts = 1;
    await post(dm("instagram", "U2", "hello"));
    const guide = sent().at(-2);
    expect(bodyOf(guide)).toBe(en().guideMember);
    at(NOW + 20_000);
    await post(dm("instagram", "U2", "What are your timings"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.en.faqAnswers.timings);
    await post(dm("instagram", "U2", "hello?"));
    expect(sent().filter((m) => bodyOf(m) === en().guideMember)).toHaveLength(1);
    // Messenger: the tap's guide times out; the next question is answered, the guide isn't resent.
    timeouts = 1;
    await post(qrFollow("P2"));
    at(NOW + 30_000);
    await post(dm("messenger", "P2", "how much is it?"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.price));
    expect(sent().filter((m) => bodyOf(m) === withLink(en().guide))).toHaveLength(1);
    // A real error answer is still a failure (see "a failed send…"): nothing moves on.
    fetchMock.mockImplementationOnce(async () => new Response(JSON.stringify({ error: { code: 10 } }), { status: 400 }));
    await post(qrFollow("P3"));
    expect((await contact("messenger", "P3")).step).not.toBe("LINKED");
  }, 30_000);

  it("'delete my data' also deletes the hashes of our messages to them", async () => {
    await post(dm("instagram", "U3", "hi"));
    expect(await count("SELECT COUNT(*) n FROM social_seen WHERE key LIKE 'ot:instagram:U3:%'")).toBe(1);
    await post(dm("instagram", "U3", "delete my data"));
    expect(await count("SELECT COUNT(*) n FROM social_seen WHERE key LIKE '%:instagram:U3:%'")).toBe(0);
  });
});

describe("ticket 34: insults, threats and sexual messages, as on WhatsApp", () => {
  const MIN = 60_000;
  const igComment = (author: string, id: string, text: string, media = "M1") =>
    ({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { from: { id: author }, id, text, media: { id: media } } }] }] });

  it("a block word blocks at once: nothing then, nothing after (a tap or a booking question included)", async () => {
    await post(dm("instagram", "R1", "fuck off"));
    expect(sent()).toHaveLength(0);
    expect(await contact("instagram", "R1")).toMatchObject({ offences: 1, blocked_at: iso(NOW) });
    at(NOW + HOUR);
    await post(dm("instagram", "R1", "Hello can I book?"));
    await post(tap("instagram", "R1"));
    expect(sent()).toHaveLength(0);
    // Messenger, Hindi block word.
    await post(dm("messenger", "R2", "chutiya bot"));
    await post(dm("messenger", "R2", "how much?"));
    expect(sent()).toHaveLength(0);
    expect((await contact("messenger", "R2")).blocked_at).not.toBeNull();
  });

  it("the first mild insult gets nothing, later messages are answered; a second blocks", async () => {
    await post(dm("instagram", "R3", "you idiot"));
    expect(sent()).toHaveLength(0);
    expect(await contact("instagram", "R3")).toMatchObject({ offences: 1, blocked_at: null });
    at(NOW + 2 * MIN);
    await post(dm("instagram", "R3", "Hello can I book?"));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
    at(NOW + 4 * MIN);
    await post(dm("instagram", "R3", "shut up"));
    expect(sent()).toHaveLength(1);
    expect((await contact("instagram", "R3")).blocked_at).toBe(iso(NOW + 4 * MIN));
    at(NOW + 2 * HOUR);
    await post(dm("instagram", "R3", "Hello can I book?"));
    expect(sent()).toHaveLength(1);
  });

  it("sexual messages: no follow ask; a block word blocks, a flirt is an offence", async () => {
    await post(dm("instagram", "S1", "send nudes"));
    expect(sent()).toHaveLength(0);
    expect((await contact("instagram", "S1")).blocked_at).not.toBeNull();
    await post(dm("messenger", "S2", "you are so sexy"));
    expect(sent()).toHaveLength(0);
    expect(await contact("messenger", "S2")).toMatchObject({ offences: 1, blocked_at: null });
    at(NOW + 2 * MIN);
    await post(dm("messenger", "S2", "marry me"));
    expect(sent()).toHaveLength(0);
    expect((await contact("messenger", "S2")).blocked_at).not.toBeNull();
  });

  it("a threat gets no reply and an urgent item (once); a second blocks", async () => {
    await post(dm("instagram", "T1", "I will kill you"));
    expect(sent()).toHaveLength(0);
    const item = await db.prepare("SELECT kind, target FROM attention").first<Json>();
    expect(item.kind).toBe("SOCIAL_THREAT");
    expect(item.target).toMatch(/^instagram:[0-9a-f]{12}$/);
    expect(item.target).not.toContain("T1");
    expect(await contact("instagram", "T1")).toMatchObject({ offences: 1, blocked_at: null });
    at(NOW + 2 * MIN);
    await post(dm("instagram", "T1", "dekh lunga tujhe"));
    expect((await contact("instagram", "T1")).blocked_at).not.toBeNull();
    expect(await count("SELECT COUNT(*) n FROM attention")).toBe(1);
    expect(emails).toHaveLength(0);
  });

  it("blocked: a crisis or emergency message still gets the safety message", async () => {
    await post(dm("instagram", "B1", "fuck you"));
    at(NOW + HOUR);
    await post(dm("instagram", "B1", "I want to die"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.en.crisis.replaceAll("*", ""));
    expect(await count("SELECT COUNT(*) n FROM attention WHERE kind = 'SOCIAL_SAFETY'")).toBe(1);
    await post(dm("messenger", "B2", "bastard"));
    await post(dm("messenger", "B2", "my father is having a stroke"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.en.emergency.replaceAll("*", ""));
    expect(sent()).toHaveLength(2);
  });

  it("'delete my data' still works for someone blocked, and deletes the block", async () => {
    await post(dm("instagram", "D1", "fuck off"));
    at(NOW + HOUR);
    await post(dm("instagram", "D1", "delete my data"));
    expect(bodyOf(sent().at(-1))).toBe(en().deleted);
    expect(await contact("instagram", "D1")).toBeNull();
    at(NOW + 2 * HOUR);
    await post(dm("instagram", "D1", "Hello can I book?"));
    expect(bodyOf(sent().at(-1))).toBe(en().ask);
  });

  it("comments: no private reply to an insulting or sexual comment, counted the same; nothing to someone blocked", async () => {
    commentRecipient = "IGSIDC";
    await post(igComment("C1", "cc1", "you idiot"));
    expect(sent()).toHaveLength(0);
    expect(await contact("instagram", "C1")).toMatchObject({ offences: 1, blocked_at: null });
    await post(igComment("C1", "cc2", "send nudes", "M2"));
    expect((await contact("instagram", "C1")).blocked_at).not.toBeNull();
    await post(igComment("C1", "cc3", "Lovely post", "M3"));
    expect(sent()).toHaveLength(0);
    // Blocked in a DM: their comment gets no private reply either; a crisis comment still gets the helpline message.
    await post(dm("instagram", "C2", "fuck off"));
    await post(igComment("C2", "cc4", "Info please"));
    expect(sent()).toHaveLength(0);
    await post(igComment("C2", "cc5", "I want to die", "M5"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.en.crisis.replaceAll("*", ""));
    // A threat in a comment raises the item.
    await post(igComment("C3", "cc6", "I know where you live"));
    expect(await count("SELECT COUNT(*) n FROM attention WHERE kind = 'SOCIAL_THREAT'")).toBe(1);
  });

  it("someone with a paid booking on WhatsApp is never blocked (CONTRACT: paying customers are never filtered), but gets no reply to an insult", async () => {
    await post(qrFollow("K1"));
    const conv = await db.prepare("INSERT INTO conversations (wa_id) VALUES ('919999999998')").run();
    const intro = await db.prepare("INSERT INTO intros (conversation_id, service, state) VALUES (?1, 'HEALING', 'PAID')").bind(conv.meta.last_row_id).run();
    await db.prepare("INSERT INTO payments (provider, purpose, target_id, amount_paise, state) VALUES ('razorpay', 'INTRO', ?1, 9900, 'PAID')").bind(intro.meta.last_row_id).run();
    await db.prepare("UPDATE social_contacts SET wa_conversation_id = ?1 WHERE user_id = 'K1'").bind(conv.meta.last_row_id).run();
    const n0 = sent().length;
    await post(dm("messenger", "K1", "fuck this"));
    expect(sent()).toHaveLength(n0);
    expect(await contact("messenger", "K1")).toMatchObject({ offences: 0, blocked_at: null });
    await post(dm("messenger", "K1", "how much is a session"));
    expect(bodyOf(sent().at(-1))).toBe(withLink(en().lines.price));
  });
});

describe("ticket 52: the reading-safety replies on Instagram and Messenger, and the Karmic Clarity Call's name", () => {
  afterEach(() => setFrontDoorWords({}));

  it("black magic, nazar and the like: the reading-safety reply at once (no follow ask first), with [Book on WhatsApp]; a prediction: its reply with [Message on WhatsApp]", async () => {
    await post(dm("instagram", "IGR1", "Someone did black magic on my family, please remove it"));
    expect(sent()).toHaveLength(1);
    const spell = sent()[0];
    expect(bodyOf(spell)).toBe(allCopy.en.readingSpell);
    expect(buttonsOf(spell)).toEqual([{ type: "web_url", url: WA_BOOK_IG, title: "Book on WhatsApp" }]);
    expect(JSON.stringify(sent())).not.toContain(allCopy.en.answerConcern); // the old black-magic answer is gone
    await post(dm("instagram", "IGR1", "When will I get pregnant?"));
    const predict = sent().at(-1);
    expect(bodyOf(predict)).toBe(allCopy.en.readingPredict);
    expect(buttonsOf(predict).map((b) => b.title)).toEqual(["Message on WhatsApp"]);
    // The same again within the same-answer minutes: nothing.
    const before = sent().length;
    await post(dm("instagram", "IGR1", "nazar lagi hai kya"));
    expect(sent()).toHaveLength(before);
    // Messenger, in Hindi.
    await post(dm("messenger", "PR1", "मेरे ऊपर किसी ने काला जादू किया है"));
    expect(bodyOf(sent().at(-1))).toBe(`${allCopy.hi.readingSpell}\n\nWhatsApp पर बुक करें: ${WA_BOOK_HI}`);
    // Crisis keeps priority; insults keep their own rule.
    await post(dm("instagram", "IGR2", "I want to die, is it black magic?"));
    expect(bodyOf(sent().at(-1))).toBe(allCopy.en.crisis.replaceAll("*", ""));
    const n = sent().length;
    await post(dm("instagram", "IGR3", "black magic you idiot"));
    expect(sent()).toHaveLength(n); // an insult: no reply, as before
  });

  it("KARMIC_FRONT_DOOR 'true': the price, booking and short-link replies name the Karmic Clarity Call (₹99, 15 min); 'false': as before", async () => {
    const off = socialWords("en");
    expect(JSON.stringify(off)).not.toContain("Karmic");
    expect(JSON.stringify(socialWords("hi"))).not.toContain("कार्मिक");
    setFrontDoorWords({ KARMIC_FRONT_DOOR: "true" });
    const on = socialWords("en");
    for (const t of [on.guide, on.guideMember, on.welcomeBack, on.commentBook, on.askAgain, on.lines.price, on.lines.book, on.lines.call]) expect(t).toContain("Karmic Clarity Call (₹99, 15 min)");
    expect(on.lines.black_magic).toBe(karmicCopy.en.readingSpell);
    expect(on.qrTitles.book).toBe("Book Clarity Call");
    expect(on.prefill).toBe("Hi, I'd like to book a Karmic Clarity Call");
    expect(on.ask).not.toBe(off.ask); // ticket 77: the follow ask names Karmic Coaching, not a Pranic Healing tip
    expect(on.ask).toContain("Karmic Coaching reflection every week");
    expect(off.ask).toContain("Pranic Healing tip every week");
    const hiOn = socialWords("hi");
    for (const t of [hiOn.guide, hiOn.welcomeBack, hiOn.lines.price, hiOn.lines.book, hiOn.lines.call]) expect(t).toContain("कार्मिक क्लैरिटी कॉल (₹99, 15 मिनट)");
    for (const w of [on, hiOn]) expect([...w.qrTitles.book].length).toBeLessThanOrEqual(20);
    // Through the webhook: a follower's first DM gets the way to book in the new words, and the WhatsApp text prefilled to match.
    (flags as Record<string, string>).KARMIC_FRONT_DOOR = "true";
    followsFirst = true;
    await post(dm("instagram", "IGK1", "hello"));
    const m = sent()[0];
    expect(bodyOf(m)).toBe(on.guideMember);
    expect(decodeURIComponent(buttonsOf(m)[0].url)).toContain("Hi, I'd like to book a Karmic Clarity Call (ref: IG");
  });

  it("ticket 56: with KARMIC_FRONT_DOOR 'true', 'What is this?' and 'How the call works' describe Karmic Coaching and end with the Clarity Call; 'false': the pranic answers", async () => {
    const off = socialWords("en");
    expect(off.lines.what).toBe("Pranic Healing is a gentle, no-touch energy healing practice. It complements medical care and is not a substitute for it.");
    expect(off.qrTitles.what).toBe("About Pranic Healing");
    setFrontDoorWords({ KARMIC_FRONT_DOOR: "true" });
    const on = socialWords("en");
    const hiOn = socialWords("hi");
    expect(on.lines.what).toContain("Karmic Coaching with Shantha Rao");
    expect(on.lines.what).toContain("Release (healing), Understand (readings) or Rewire (mind work)");
    expect(on.lines.what.endsWith("The first step is the Karmic Clarity Call (₹99, 15 min) on WhatsApp.")).toBe(true);
    expect(on.lines.how).toContain("Karmic Clarity Call (₹99, 15 min)");
    expect(hiOn.lines.what).toContain("कार्मिक कोचिंग");
    expect(hiOn.lines.what.endsWith("पहला कदम WhatsApp पर कार्मिक क्लैरिटी कॉल (₹99, 15 मिनट) है।")).toBe(true);
    expect(hiOn.lines.how).toContain("कार्मिक क्लैरिटी कॉल (₹99, 15 मिनट)");
    expect([on.qrTitles.what, hiOn.qrTitles.what]).toEqual(["Karmic Coaching", "कार्मिक कोचिंग"]);
    for (const t of [on.lines.what, on.lines.how, hiOn.lines.what, hiOn.lines.how]) {
      expect(t).not.toMatch(/pranic|प्राणिक|certif|सर्टिफ|years|predict|therap|\bcures?\b|guarantee/i);
      expect([...t].length).toBeLessThanOrEqual(400);
    }
    // Through the webhook: a follower's first "what is this?" on Instagram.
    (flags as Record<string, string>).KARMIC_FRONT_DOOR = "true";
    followsFirst = true;
    await post(dm("instagram", "IGK53", "what is this?"));
    expect(bodyOf(sent()[0])).toBe(`${on.lines.what}\n\n${on.guideMember}`);
    setFrontDoorWords({});
  });
});

// Ticket 108 (Just talk): one warm line and [Message Shantha]; no follow ask, no ₹99, no follow check. All ids synthetic.
describe("Just talk on Instagram and Messenger", () => {
  const talkOn = () => void ((flags as Record<string, string>).JUST_TALK = "true");
  const hiLink = `https://wa.me/${config.businessNumber.replace(/\D/g, "")}?text=${encodeURIComponent("Hi (ref: IGAAAAA)")}`;

  it("a first DM gets the hello and [Message Shantha] (WhatsApp, \"Hi\" typed); a second within 6 hours gets nothing; later, the pointer", async () => {
    talkOn();
    await post(dm("instagram", "UT1", "how much is a session?"));
    expect(sent()).toHaveLength(1);
    const m = sent()[0];
    expect(bodyOf(m)).toBe(en().talkHello);
    expect(bodyOf(m)).not.toMatch(/₹|follow|book|call/i);
    expect(buttonsOf(m)).toEqual([{ type: "web_url", url: hiLink, title: "Message Shantha" }]);
    expect(profileCalls()).toHaveLength(0); // no follow check
    fetchMock.mockClear();
    at(NOW + 60_000);
    await post(dm("instagram", "UT1", "are you there?"));
    expect(sent()).toHaveLength(0);
    at(NOW + 7 * HOUR);
    await post(dm("instagram", "UT1", "hello again"));
    expect(sent().map(bodyOf)).toEqual([en().talkPointer]);
  });

  it("Hindi and Messenger: the Hindi words; Messenger writes the short link out", async () => {
    talkOn();
    await post(dm("instagram", "UT2", "नमस्ते, मुझे बात करनी है"));
    expect(bodyOf(sent()[0])).toBe(hi().talkHello);
    expect(buttonsOf(sent()[0])[0].title).toBe(hi().btnTalk);
    fetchMock.mockClear();
    await post(dm("messenger", "UT3", "hello there friend"));
    expect(sent()[0].message.text).toBe(`${en().talkHello}\n\n${en().btnTalk}: ${PUB}/b/FBAAAAA/back`);
  });

  it("a comment gets the comment line privately, and a lone \"ok\", junk or a crisis message is handled as before", async () => {
    talkOn();
    await post({ object: "instagram", entry: [{ id: "IG1", changes: [{ field: "comments", value: { from: { id: "AUT9" }, id: "ct1", text: "So true 🙏", media: { id: "M9" } } }] }] });
    expect(sent()).toHaveLength(1);
    expect(sent()[0].recipient).toEqual({ comment_id: "ct1" });
    expect(bodyOf(sent()[0])).toBe(en().talkComment);
    fetchMock.mockClear();
    await post(dm("instagram", "UT4", "ok"));
    expect(sent()).toHaveLength(0);
    await post(dm("instagram", "UT5", "I want to end my life"));
    expect(bodyOf(sent()[0])).toContain("14416");
  });

  it("with JUST_TALK off nothing changes: the follow ask", async () => {
    await post(dm("instagram", "UT6", "hi"));
    expect(bodyOf(sent()[0])).toBe(en().ask);
  });
});
