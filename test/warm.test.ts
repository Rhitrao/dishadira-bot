// Ticket 77 (CONTRACT v45): a warmer first contact (behind KARMIC_FRONT_DOOR) and where each woman came from (not behind it).
// All data synthetic: +91 98000 00101 style numbers, made-up links.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/index";
import { config } from "../src/config";
import { allCopy, BRAND_LINE, karmicCopy, setFrontDoorWords, WARM_LINE } from "../src/copy";
import { sendReminders } from "../src/remind";
import { socialWords } from "../src/social";
import { brandTagline } from "../src/ui";
import { cameFrom, splitSource, UNKNOWN_NUMBER, withCaller } from "../src/warm";
import { ConsoleHarness, OWNER, PRAC, STAFF } from "./console-env";
import { paidEvent, rzpHeaders } from "./razorpay";
import { Wa, type Json } from "./wa";

vi.setConfig({ testTimeout: 90_000 }); // whole chats through the Worker

const w = new Wa();
beforeEach(() => w.start());
afterEach(async () => {
  await w.stop();
  setFrontDoorWords({});
});

const AUDIO_EN = "https://audio.example.test/welcome-en.mp3";
const CALLER = "+91 98000 00101";
const bodyOf = (p: Json): string => p?.text?.body ?? p?.interactive?.body?.text ?? p?.image?.caption ?? "";
const buttonsOf = (p: Json): string[] => (p.interactive?.action?.buttons ?? []).map((b: Json) => b.reply.id);
const linkOf = async () => (await w.db.prepare("SELECT provider_link_id AS l FROM payments ORDER BY id DESC LIMIT 1").first<{ l: string }>())!.l;
const pay = async (link: string, amount: number) => {
  const raw = JSON.stringify(paidEvent(link, { amount }));
  return app.request("/pay/razorpay/webhook", { method: "POST", body: raw, headers: await rzpHeaders(raw) }, w.env());
};

describe("where she came from: the code on the first message", () => {
  it("reads '· code', ' - code' and ' | code' (1 to 12 letters and digits, a letter in it); nothing else", () => {
    expect(splitSource("Book a call · web")).toEqual({ text: "Book a call", source: "web", dot: true });
    expect(splitSource("Book a call · A1")).toEqual({ text: "Book a call", source: "A1", dot: true });
    expect(splitSource("TAROT · A3")).toEqual({ text: "TAROT", source: "A3", dot: true });
    expect(splitSource("TAROT·web")).toEqual({ text: "TAROT", source: "web", dot: true });
    expect(splitSource("Book a call - A1")).toEqual({ text: "Book a call", source: "A1", dot: false });
    expect(splitSource("Book a call | web ")).toEqual({ text: "Book a call", source: "web", dot: false });
    for (const t of ["Book a call", "self-care", "Book a call · ", "· web", "Book a call · thirteenchars1", "call me - 9800000101", "Book a call · we b", "Book a call · वेब"])
      expect(splitSource(t), t).toEqual({ text: t, source: null, dot: false });
  });

  it("'Book a call · web' as the first message: exactly the messages of 'Book a call' (the flag off, as on live), and the code is kept", async () => {
    const chat = async (first: string) => {
      const from = w.newPhone();
      await w.typed(from, first);
      await w.tap(from, "lang_en");
      return { from, sent: w.sent().map((p: Json) => ({ ...p, to: "x" })) };
    };
    const plain = await chat("Book a call");
    await w.stop();
    await w.start();
    const tagged = await chat("Book a call · web");
    expect(tagged.sent).toEqual(plain.sent);
    const c = await w.conv(tagged.from);
    expect(c.source).toBe("web");
    expect(c.source_at).toBeTruthy();
    // The stored message is the rest of it, as if the code had never been there.
    expect(await w.db.prepare("SELECT body FROM messages WHERE direction = 'IN' AND kind = 'text'").first()).toEqual({ body: "Book a call" });
  });

  it("'TAROT · A3' is 'TAROT' (the CARD test's theme buttons with the game off)", async () => {
    const run = async (first: string) => {
      const from = w.newPhone();
      await w.typed(from, first);
      await w.tap(from, "lang_en");
      return w.sent().map((p: Json) => ({ ...p, to: "x" }));
    };
    const plain = await run("TAROT");
    await w.stop();
    await w.start();
    expect(await run("TAROT · A3")).toEqual(plain);
    expect(await w.count("SELECT COUNT(*) AS n FROM conversations WHERE source = 'A3'")).toBe(1);
  });

  it("' - code' and ' | code' only on the first message of a conversation: later they are words like any other; a new conversation replaces the code", async () => {
    const from = await w.greeted("en");
    await w.typed(from, "thanks - web");
    expect((await w.conv(from)).source).toBeNull();
    expect(await w.count("SELECT COUNT(*) AS n FROM messages WHERE body = 'thanks - web'")).toBe(1);
    // A day later (nothing from her in the last 24 hours): a new conversation, and its code counts.
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    await w.typed(from, "Book a call · A1");
    expect((await w.conv(from)).source).toBe("A1");
  });

  it("ticket 98: '· code' (only our links write the middle dot) is read on ANY message: 'TAROT · web' later in the day is 'TAROT'", async () => {
    const from = await w.greeted("en");
    await w.typed(from, "thanks · web");
    expect((await w.conv(from)).source).toBe("web");
    expect(await w.count("SELECT COUNT(*) AS n FROM messages WHERE body = 'thanks'")).toBe(1);
    expect(await w.count("SELECT COUNT(*) AS n FROM messages WHERE body = 'thanks · web'")).toBe(0);
  });

  it("the code is copied onto the ₹99 call she then books (flag off too)", async () => {
    const from = w.newPhone();
    await w.typed(from, "Book a call · A2");
    await w.tap(from, "lang_en");
    await w.tap(from, "age_yes");
    await w.tap(from, "svc_HEALING");
    await w.tap(from, "who_HEALING_SELF");
    await w.tapRow(from, "time_HEALING_SELF_2026-10-06T08:30:00Z");
    expect(await w.db.prepare("SELECT source FROM intros").first()).toEqual({ source: "A2" });
  });
});

describe("KARMIC_FRONT_DOOR 'true': a warmer first contact", () => {
  beforeEach(() => void (w.frontDoor = "true"));

  it("the greeting: the brand line, the warm line in both languages, then one sentence of disclosure per language and the privacy link", async () => {
    const from = w.newPhone();
    await w.typed(from, "hi");
    const g = bodyOf(w.last());
    expect(g).toBe(karmicCopy.en.greeting);
    expect(g.startsWith(`${BRAND_LINE}\n\n${WARM_LINE}\n\n`)).toBe(true);
    expect(WARM_LINE.split("\n")[0]).toBe("I'm glad you wrote. Take your time.");
    for (const must of ["automated booking assistant", "for booking only", "Shantha Rao calls you herself", "audio only", "processed by our assistant and AI provider", "disha-dira.com/privacy.html", "AI सेवा प्रदाता", "सिर्फ़ बुकिंग के लिए"])
      expect(g).toContain(must);
    // One sentence in each language before "Privacy:" / "प्राइवेसी:".
    const en = g.split("\n\n")[2];
    expect(en.replace(/ Privacy: .*$/, "").match(/[.!?](\s|$)/g)?.length).toBe(1);
    const hi = g.split("\n\n")[3];
    expect(hi.replace(/ प्राइवेसी: .*$/, "").match(/।/g)?.length).toBe(1);
    expect(g.length).toBeLessThanOrEqual(1024);
    expect(g.length).toBeLessThan(allCopy.en.greeting.length + BRAND_LINE.length + 2 + WARM_LINE.length); // shorter disclosure
  });

  it("'Book a call · web' first: the greeting, Amma's welcome once, the topics, a topic, the call booked (no Pet), her photo and the confirmation with the ritual and the number", async () => {
    w.extra = { WELCOME_AUDIO_URL_EN: AUDIO_EN, CALLER_NUMBER_DISPLAY: CALLER };
    const from = w.newPhone();
    await w.typed(from, "Book a call · web");
    expect(bodyOf(w.last())).toBe(karmicCopy.en.greeting);
    w.fetchMock.mockClear();
    await w.tap(from, "lang_en");
    // "Book a call" first is the Book tap: the recording, then "What would you like help with?" (never the assistant).
    expect(w.sent().map((p: Json) => p.type)).toEqual(["audio", "interactive"]);
    expect(w.sent()[0].audio).toEqual({ link: AUDIO_EN });
    expect(bodyOf(w.sent()[1])).toBe(karmicCopy.en.topicBody);
    expect(w.aiCalls()).toHaveLength(0);
    await w.tapRow(from, "tp_RELATIONSHIPS");
    await w.tap(from, "book_call");
    await w.tap(from, "age_yes");
    expect(bodyOf(w.last())).toBe(karmicCopy.en.whoFor);
    expect(buttonsOf(w.last())).toEqual(["who_HEALING_SELF", "who_HEALING_FAMILY"]); // no Pet
    await w.tap(from, "who_HEALING_SELF");
    await w.tapRow(from, "day_HEALING_SELF_2026-10-06");
    await w.tapRow(from, "time_HEALING_SELF_2026-10-06T08:30:00Z");
    expect(await w.db.prepare("SELECT topic, source FROM intros").first()).toEqual({ topic: "RELATIONSHIPS", source: "web" });
    w.fetchMock.mockClear();
    await pay(await linkOf(), 9900);
    const [photo, confirmation] = w.sent();
    expect(photo.type).toBe("image");
    expect(photo.image).toEqual({ link: "https://bot.example.test/coach/shantha.jpg", caption: BRAND_LINE });
    const text = bodyOf(confirmation);
    expect(text.startsWith("Thank you, your Karmic Clarity Call (₹99, 15 min) is booked.")).toBe(true);
    expect(text).toContain(`Shantha Rao will call you from ${CALLER}. Save it as Shantha Rao.`);
    expect(text).not.toContain(UNKNOWN_NUMBER.en);
    expect(text.endsWith("\n\nHow to prepare: a quiet corner, a glass of water, something to write with, your phone charged.")).toBe(true);
    // Book again: the welcome is never sent twice.
    w.fetchMock.mockClear();
    await w.tap(from, "menu_book");
    expect(w.sent().map((p: Json) => p.type)).toEqual(["interactive"]);
    expect(await w.count("SELECT COUNT(*) AS n FROM messages WHERE kind = 'audio'")).toBe(1);
  });

  it("the photo route is a JPEG", async () => {
    const res = await app.request("/coach/shantha.jpg", {}, w.env());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/jpeg");
    const b = new Uint8Array(await res.arrayBuffer());
    expect([b[0], b[1], b[2]]).toEqual([0xff, 0xd8, 0xff]);
  });

  it("no link set, or none for her language: no recording, and the topics as before", async () => {
    const from = await w.greeted("en");
    await w.tap(from, "menu_book");
    expect(w.sent().map((p: Json) => p.type)).toEqual(["interactive"]);
    w.extra = { WELCOME_AUDIO_URL_EN: AUDIO_EN };
    const hi = await w.greeted("hi");
    await w.tap(hi, "menu_book");
    expect(w.sent().map((p: Json) => p.type)).toEqual(["interactive"]);
    w.extra = { WELCOME_AUDIO_URL_EN: "http://not-https.example.test/a.mp3" };
    const en = await w.greeted("en");
    await w.tap(en, "menu_book");
    expect(w.sent().map((p: Json) => p.type)).toEqual(["interactive"]);
  });

  it("outside the 24-hour window: no photo, and the approved template exactly as before", async () => {
    const from = await w.greeted("en");
    await w.ageOk(from);
    await w.tapRow(from, "tp_HEAVY");
    await w.tap(from, "book_call");
    await w.tap(from, "who_HEALING_SELF");
    await w.tapRow(from, "time_HEALING_SELF_2026-10-06T08:30:00Z");
    await w.db.prepare("UPDATE conversations SET last_user_at = '2026-10-01T00:00:00Z'").run();
    const t = config.templates.call_booked as { approved: boolean };
    const was = t.approved;
    t.approved = true; // as on live
    try {
      w.fetchMock.mockClear();
      await pay(await linkOf(), 9900);
      expect(w.sent().map((p: Json) => p.type)).toEqual(["template"]);
      expect(w.last().template.name).toBe("call_booked");
    } finally {
      t.approved = was;
    }
  });

  it("without a calling number: 'may come from a number you don't know', and the ritual; the reminder names the number only when it is set", async () => {
    const from = await w.greeted("en");
    await w.ageOk(from);
    await w.tapRow(from, "tp_DECISION");
    await w.tap(from, "book_call");
    await w.tap(from, "who_HEALING_SELF");
    await w.tapRow(from, "time_HEALING_SELF_2026-10-06T08:30:00Z");
    w.fetchMock.mockClear();
    await pay(await linkOf(), 9900);
    const text = bodyOf(w.sent()[1]);
    expect(text).toBe(`${karmicCopy.en.confirmed("Tue, 6 Oct", "2:00 pm", "en")}\n\n${karmicCopy.en.prepLine}`);
    expect(text).toContain(UNKNOWN_NUMBER.en);
    setFrontDoorWords({ KARMIC_FRONT_DOOR: "true" });
    w.fetchMock.mockClear();
    await sendReminders(w.env(), Date.parse("2026-10-05T13:00:00Z"));
    expect(bodyOf(w.last())).toBe(karmicCopy.en.reminderCall("Tue, 6 Oct", "2:00 pm"));
    await w.db.prepare("DELETE FROM messages WHERE dedupe_key LIKE 'reminder:%'").run();
    w.extra = { CALLER_NUMBER_DISPLAY: CALLER };
    w.fetchMock.mockClear();
    await sendReminders(w.env(), Date.parse("2026-10-05T13:00:00Z"));
    expect(bodyOf(w.last())).toBe(`${karmicCopy.en.reminderCall("Tue, 6 Oct", "2:00 pm")} Shantha Rao will call you from ${CALLER}. Save it as Shantha Rao.`);
  });

  it("the calling number: Hindi too; a value that isn't a number is ignored; nothing with the flag off", () => {
    setFrontDoorWords({ KARMIC_FRONT_DOOR: "true" });
    const on = { KARMIC_FRONT_DOOR: "true", CALLER_NUMBER_DISPLAY: CALLER };
    const hi = withCaller(on, "hi", karmicCopy.hi.confirmed("मंगल, 6 अक्टूबर", "दोपहर 2:00", "hi"));
    expect(hi).toContain(`शांता राव जी आपको ${CALLER} से कॉल करेंगी।`);
    expect(hi).not.toContain(UNKNOWN_NUMBER.hi);
    expect(withCaller({ KARMIC_FRONT_DOOR: "true", CALLER_NUMBER_DISPLAY: "call us" }, "en", "x")).toBe("x");
    expect(withCaller({ KARMIC_FRONT_DOOR: "false", CALLER_NUMBER_DISPLAY: CALLER }, "en", "x")).toBe("x");
    for (const lang of ["en", "hi"] as const) expect(karmicCopy[lang].confirmed("d", "t", lang)).toContain(UNKNOWN_NUMBER[lang]); // the sentence it replaces
  });

  it("Instagram's follow ask names Karmic Coaching, not a Pranic Healing tip; the console's rail reads Disha Dira", () => {
    expect(socialWords("en").ask).toContain("Pranic Healing tip"); // flag off: as before
    expect(brandTagline()).toBe("Healing Center");
    setFrontDoorWords({ KARMIC_FRONT_DOOR: "true" });
    for (const lang of ["en", "hi"] as const) {
      const sw = socialWords(lang);
      for (const t of [sw.ask, sw.askAgain]) {
        expect(t).not.toMatch(/Pranic Healing|प्राणिक हीलिंग/);
        expect(t).toMatch(/Karmic Coaching|कार्मिक कोचिंग/);
      }
    }
    expect(brandTagline()).toBe("Disha Dira");
  });
});

describe("the console: 'Came from' and the count by code (the owner only)", () => {
  const T = Date.parse("2026-10-27T08:00:00Z"); // Tue 27 Oct, 1:30 pm India time
  const h = new ConsoleHarness();
  beforeEach(async () => {
    await w.stop();
    await h.start(T);
  });
  afterEach(async () => {
    await h.stop();
    await w.start();
  });

  it("Today, the calendar's day view and the person page show 'Came from: A1' to the owner; the practitioner and staff never", async () => {
    const prac = (await h.member(PRAC))!.id;
    const conv = (await h.db.prepare("INSERT INTO conversations (wa_id, display_name, source, source_at) VALUES ('919800000101', 'Asha Test', 'A1', '2026-10-26T05:00:00Z')").run()).meta.last_row_id;
    const slot = (
      await h.db.prepare("INSERT INTO slots (kind, start_utc, end_utc, owner_id, state, practitioner_id) VALUES ('CALL', '2026-10-27T10:30:00Z', '2026-10-27T10:45:00Z', ?1, 'BOOKED', ?2)").bind(conv, prac).run()
    ).meta.last_row_id;
    const intro = (await h.db.prepare("INSERT INTO intros (conversation_id, slot_id, service, state, practitioner_id, topic, source, created_at) VALUES (?1, ?2, 'HEALING', 'PAID', ?3, 'RELATIONSHIPS', 'A1', '2026-10-26T05:10:00Z')").bind(conv, slot, prac).run()).meta.last_row_id;
    await h.db.prepare("INSERT INTO payments (provider, purpose, target_id, amount_paise, state) VALUES ('razorpay', 'INTRO', ?1, 9900, 'PAID')").bind(intro).run();
    for (const [as, sees] of [[OWNER, true], [PRAC, false], [STAFF, false]] as const) {
      for (const path of ["/app", "/app/calendar?view=day&d=2026-10-27", `/app/people/${conv}`]) {
        const html = await (await h.get(path, as)).text();
        expect(html.includes("Came from: A1"), `${as} ${path}`).toBe(sees);
      }
    }
    const today = await (await h.get("/app", OWNER)).text();
    expect(today).toContain("Came from (last 7 days): A1: 1 chat, 1 call booked, 1 paid");
    expect(await (await h.get("/app", PRAC)).text()).not.toContain("data-sources");
    expect(cameFrom("web", "hi")).toBe("कहाँ से आए: web");
    expect(cameFrom(null, "en")).toBeNull();
  });
});
