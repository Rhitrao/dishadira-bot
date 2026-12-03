// Ticket 92: the daily card channel's calendar, read from src/tarot/channel-days.json (made by scripts/channel/build.cjs, 2027 to 2030).
// For one IST day: the card of the day, the sky and calendar facts (moon at 6 am IST, tithi at New Delhi sunrise, amanta month, nakshatra,
// sidereal sun sign, festivals checked against Drik Panchang, exact sky events), the universal day number, the kind of post, its opening
// line and its call to action. Before 2027 (and after 2030) there is no plan: dayPlan() gives null.
import data from "./channel-days.json";
import { BY_ID, type Card } from "./deck";

type Row = [string, number, number, number, number, number, number, string, string];
const ROWS = data.days as Row[];
const START = Date.parse(`${data.from}T00:00:00Z`);

export const DAY_NUMBER_WORDS: Record<number, string> = {
  1: "new beginnings", 2: "patience and partnership", 3: "joy and expression", 4: "steady work and foundations", 5: "change and freedom",
  6: "care, home and love", 7: "reflection and inner wisdom", 8: "strength and follow-through", 9: "completion and compassion",
  11: "intuition", 22: "building something lasting", 33: "compassion and service",
};
// The universal day number: every digit of the date added, reduced to 1-9, keeping 11, 22 and 33.
export function dayNumber(iso: string): number {
  let n = [...iso.replace(/-/g, "")].reduce((a, b) => a + Number(b), 0);
  while (n > 9 && n !== 11 && n !== 22 && n !== 33) n = [...String(n)].reduce((a, b) => a + Number(b), 0);
  return n;
}
const MOON_WORDS: Record<string, string> = {
  "New Moon": "set a quiet intention", "Waxing Crescent": "take one small first step", "First Quarter": "decide and act", "Waxing Gibbous": "refine and keep going",
  "Full Moon": "see clearly and let go", "Waning Gibbous": "share and give thanks", "Last Quarter": "release what is finished", "Waning Crescent": "rest and reflect",
};
const TITHI = ["Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi"];
const tithiName = (t: number) => (t === 14 ? "Purnima" : t === 29 ? "Amavasya" : `${t < 15 ? "Shukla" : "Krishna"} ${TITHI[t % 15]}`);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// The weekly rhythm (Sunday first).
export const WEEKLY = ["Week's reflection", "Week ahead", "Learn this card", "Poll", "Affirmation", "Ask your own question", "Voice note"] as const;
// Festivals big enough to take the day's post. Civil days that are only noted (Teachers' Day, Children's Day…) keep the weekday post.
const MAJOR = /Diwali|Holi\b|Raksha|Janmashtami|Ganesh|Navratri|Dussehra|Karwa|Bhai Dooj|Ugadi|Sankranti|Baisakhi|Onam|Christmas|New Year's Day|Valentine|Mother's Day|Ram Navami|Chhath|Vasant|Shivaratri|Guru Purnima|Buddha Purnima|Akshaya|Hanuman|Dhanteras|Govardhan|Kartik|Sharad Purnima|Friendship|Father's Day|Women's Day|Mental Health/;

export type PostKind = (typeof WEEKLY)[number] | "Festival" | "Full Moon" | "New Moon";
export type DayPlan = {
  day: string; weekday: string; card: Card; phase: string; lit: number; tithi: string; month: string; nakshatra: string; sunSign: string;
  festivals: string[]; events: string[]; number: number; numberWords: string; kind: PostKind; festival: string | null;
  theme: string; opening: string; cta: "reading" | "learn" | "share" | "journal"; notes: string[];
};

export function dayPlan(iso: string): DayPlan | null {
  const i = Math.round((Date.parse(`${iso}T00:00:00Z`) - START) / 86_400_000);
  const r = ROWS[i];
  if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [cardId, ph, lit, t, m, nak, sun, fest, ev] = r;
  const card = BY_ID.get(cardId)!;
  const phase = data.phases[ph], wd = new Date(`${iso}T12:00:00Z`).getUTCDay();
  const festivals = fest ? fest.split("; ") : [], events = ev ? ev.split("; ") : [];
  const festival = festivals.find((f) => MAJOR.test(f)) ?? null;
  const n = dayNumber(iso);
  const month = `${m >= 12 ? "Adhik " : ""}${data.months[m % 12]}`;
  const kind: PostKind = festival ? "Festival" : t === 14 || phase === "Full Moon" ? "Full Moon" : t === 29 || phase === "New Moon" ? "New Moon" : WEEKLY[wd];
  const notes: string[] = [];
  if (festival) notes.push("Festival: the warm meaning of the day and the card; no rituals, remedies or muhurat advice.");
  if (kind === "Full Moon") notes.push("Full moon: what am I ready to let go of?");
  if (kind === "New Moon") notes.push("New moon: one quiet intention for this cycle.");
  if (events.some((e) => /eclipse/.test(e))) notes.push("Eclipse day: calm, nothing to fear, no do's and don'ts.");
  if (events.some((e) => /Sun enters/.test(e))) notes.push("The Sun changes sign today: a fresh chapter.");
  const ask = card.ask;
  const opening =
    kind === "Festival" ? `${festival}: today's card is ${card.name}. ${ask}`
    : kind === "Full Moon" ? `Full Moon (${month} Purnima): today's card is ${card.name}. What am I ready to let go of?`
    : kind === "New Moon" ? `New Moon (${month} Amavasya): today's card is ${card.name}. What would I like to begin?`
    : kind === "Week ahead" ? `Your card for the week ahead is ${card.name}. ${ask}`
    : `${WEEKDAYS[wd]}'s card is ${card.name}. ${ask}`;
  const cta = kind === "Learn this card" ? "learn" : kind === "Poll" || kind === "Affirmation" ? "share" : kind === "Week's reflection" ? "journal" : "reading";
  return {
    day: iso, weekday: WEEKDAYS[wd], card, phase, lit, tithi: tithiName(t), month, nakshatra: data.nakshatras[nak], sunSign: data.rashis[sun],
    festivals, events, number: n, numberWords: DAY_NUMBER_WORDS[n], kind, festival,
    theme: `${card.up[0][0].toUpperCase()}${card.up[0].slice(1)} under a ${phase.toLowerCase()} moon, on a ${n} day: ${MOON_WORDS[phase]}.`,
    opening, cta, notes,
  };
}
export const channelFrom = data.from;
export const channelTo = data.to;
