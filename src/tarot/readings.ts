// Ticket 104: tarot readings with Shantha Rao. The two readings are catalogue services (migration 0044: tarot_quick, 15 min, ₹299;
// tarot_full, 30 min, ₹599), booked by src/offer.ts like any service: a day, a time, the hold, the payment link, the confirmation and the
// one question. They are phone calls (audio only), paid first; the ₹99 Karmic Clarity Call stays the one paid after the call.
// The way in is the word READING ("tarot reading", "रीडिंग" …), also with a code ("READING · FLATA"): the list of the readings offered now.
// Friend codes (Rohit, 7 Dec: Amma's Founding Circle): a code F + 2 to 11 letters or digits (FLATA) saved as where she came from takes ₹100
// off her first paid tarot reading. The owner sees each friend code's paid readings on the Channel posts page.
import type { D1Database } from "@cloudflare/workers-types";
import { isTarotService, tarotReadings, type Service } from "../catalogue";
import { copyFor, rupees, type Lang } from "../copy";
import type { Env } from "../env";
import { normalize } from "../safety";
import type { Out } from "../send";
import { currentSource } from "../warm";

export const FRIEND_OFF_PAISE = 10_000; // ₹100
export const FRIEND_CODE = /^F[A-Z0-9]{2,11}$/i;
export const isFriendCode = (code: string | null | undefined): code is string => !!code && FRIEND_CODE.test(code);

const WORDS = new Set(["reading", "readings", "tarot reading", "tarot readings", "special reading", "book a reading", "book reading", "a reading", "personal reading", "रीडिंग", "टैरो रीडिंग"].map(normalize));
export const isReadingWord = (text: string) => WORDS.has(normalize(text));

const W = {
  en: {
    body: (off: boolean) =>
      `*Tarot readings with Shantha Rao*\n\nShe calls you at the time you pick (a voice call, never video), lays the cards for your question and talks it through with you. For reflection, not prediction; she never tells you what will happen to someone else.${off ? "\n\nYour friend's code takes ₹100 off your first reading." : ""}\n\nFor reflection and well-being, not medical or psychological advice. 18+.`,
    button: "See the readings",
    none: "Tarot readings aren't open just now. You can still talk to Shantha Rao: tap Book in the menu.",
  },
  hi: {
    body: (off: boolean) =>
      `*शांता राव के साथ टैरो रीडिंग*\n\nआपके चुने समय पर वे आपको कॉल करेंगी (सिर्फ़ वॉइस कॉल, वीडियो नहीं), आपके सवाल के लिए कार्ड बिछाएँगी और आपके साथ बात करेंगी। यह चिंतन के लिए है, भविष्यवाणी नहीं; वे कभी नहीं बतातीं कि किसी और के साथ क्या होगा।${off ? "\n\nआपकी दोस्त के कोड से आपकी पहली रीडिंग पर ₹100 कम।" : ""}\n\nचिंतन और भलाई के लिए, चिकित्सा या मनोवैज्ञानिक सलाह नहीं। 18+।`,
    button: "रीडिंग देखें",
    none: "टैरो रीडिंग अभी खुली नहीं है। आप फिर भी शांता राव से बात कर सकती हैं: मेन्यू में Book दबाइए।",
  },
} as const;

// Has she paid for a tarot reading before (refunded ones count: the discount is for a first reading only)?
async function hadPaidReading(db: D1Database, convId: number): Promise<boolean> {
  const r = await db
    .prepare("SELECT 1 FROM payments p JOIN sessions s ON s.id = p.target_id WHERE p.purpose = 'SESSION' AND p.state IN ('PAID','REFUND_PENDING','REFUNDED','REFUND_FAILED') AND s.conversation_id = ?1 AND s.service_key IN ('tarot_quick','tarot_full') LIMIT 1")
    .bind(convId)
    .first();
  return r !== null;
}
// What comes off this booking's price: ₹100 for a tarot reading when she came with a friend code and has not paid for a reading before.
export async function friendDiscount(db: D1Database, convId: number, svc: Service | undefined, source: string | null | undefined): Promise<number> {
  if (!svc || !isTarotService(svc) || !isFriendCode(source)) return 0;
  return (await hadPaidReading(db, convId)) ? 0 : Math.min(FRIEND_OFF_PAISE, svc.pricePaise - 100);
}

// READING: the readings offered now, as a list (ids cat_<key>, handled by src/offer.ts).
export async function readingsOut(env: Env, convId: number, lang: Lang): Promise<Out> {
  const list = tarotReadings(env);
  if (!list.length) return { type: "text", text: W[lang].none };
  const cp = copyFor(lang === "hi" ? "hi" : "en");
  const off = isFriendCode(await currentSource(env.DB, convId)) && !(await hadPaidReading(env.DB, convId));
  const fit = (t: string) => ([...t].length <= 24 ? t : [...t].slice(0, 23).join("").trimEnd() + "…");
  return {
    type: "list",
    body: W[lang].body(off),
    button: W[lang].button,
    rows: list.map((s) => ({ id: `cat_${s.key}`, title: fit(lang === "hi" ? s.nameHi : s.nameEn), description: cp.offerRowDesc(s.minutes, rupees(s.pricePaise), s.needsCallFirst) })),
  };
}

// For the owner (the Channel posts page): each friend code with how many people came with it and how many paid for a reading.
export async function friendCounts(db: D1Database): Promise<{ code: string; came: number; paid: number }[]> {
  const r = await db
    .prepare(
      `SELECT UPPER(c.source) AS code, COUNT(DISTINCT c.id) AS came,
         COUNT(DISTINCT CASE WHEN p.state IN ('PAID','REFUND_PENDING','REFUNDED','REFUND_FAILED') THEN c.id END) AS paid
       FROM conversations c
       LEFT JOIN sessions s ON s.conversation_id = c.id AND s.service_key IN ('tarot_quick','tarot_full')
       LEFT JOIN payments p ON p.target_id = s.id AND p.purpose = 'SESSION'
       WHERE c.source IS NOT NULL AND UPPER(c.source) GLOB 'F[A-Z0-9][A-Z0-9]*' AND length(c.source) BETWEEN 3 AND 12
       GROUP BY UPPER(c.source) ORDER BY paid DESC, came DESC LIMIT 50`,
    )
    .all<{ code: string; came: number; paid: number }>();
  return r.results;
}
