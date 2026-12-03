// Ticket 92: builds src/tarot/channel-days.json, the channel calendar the Worker reads: for each IST day, the card of the day and the sky and
// calendar facts. Run: node scripts/channel/build.cjs 2027 2030 (astronomy-engine is a dev dependency; nothing here ships to the Worker
// but the JSON). It refuses to write if any festival date differs from Drik Panchang (New Delhi) for the years listed in DRIK below.
const fs = require("node:fs");
const path = require("node:path");
const { build, RASHIS, NAKS, MONTHS } = require("./sky.cjs");

const [from, to] = process.argv.slice(2).map(Number);
if (!from || !to || to < from) throw new Error("usage: node scripts/channel/build.cjs FROM_YEAR TO_YEAR");
const days = build(from, to);

// ---- the card of each day
const IDS = [...Array.from({ length: 22 }, (_, i) => `m${String(i).padStart(2, "0")}`), ...["wands", "cups", "swords", "pentacles"].flatMap((s) => Array.from({ length: 14 }, (_, i) => `${s}${String(i + 1).padStart(2, "0")}`))];
// Hard-looking cards (Death, the Devil, the Tower; 3, 5, 7, 8, 9, 10 of Swords; 5 of Cups; 5 of Pentacles) never fall on a festival.
const HARD = new Set(["m13", "m15", "m16", "swords03", "swords05", "swords07", "swords08", "swords09", "swords10", "cups05", "pentacles05"]);
const FESTIVE = /New Year|Women.s Day|Mental Health|Diwali|Holi\b|Raksha|Janmashtami|Ganesh|Navratri|Dussehra|Karwa|Bhai Dooj|Govardhan|Ugadi|Sankranti|Baisakhi|Onam|Christmas|Valentine|Mother|Father|Friendship|Ram Navami|Chhath|Vasant|Shivaratri|Guru Purnima|Buddha|Akshaya|Hanuman|Dhanteras|Kartik|Sharad|Teachers|Children/;
const GAP = 70; // no card again within 70 days
const festive = (i) => days[i].festivals.some((f) => FESTIVE.test(f));
const byDate = new Map(days.map((d, i) => [d.date, i]));
const yearBefore = (i) => byDate.get(`${Number(days[i].date.slice(0, 4)) - 1}${days[i].date.slice(4)}`);
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Day by day: only cards not seen in GAP days, not this date's card a year ago, not hard on a festival; the least-used first, so all 78
// come up evenly; a seeded random breaks ties, so the build is the same every time.
function draw(seed) {
  const r = mulberry32(seed), last = {}, used = {}, out = [];
  IDS.forEach((id) => { last[id] = -1e9; used[id] = 0; });
  for (let i = 0; i < days.length; i++) {
    const yb = yearBefore(i);
    const ok = IDS.filter((id) => i - last[id] > GAP && (yb === undefined || out[yb] !== id) && !(HARD.has(id) && festive(i)));
    if (!ok.length) return null;
    const min = Math.min(...ok.map((id) => used[id]));
    const pool = ok.filter((id) => used[id] === min);
    const id = pool[Math.floor(r() * pool.length)];
    out.push(id); last[id] = i; used[id]++;
  }
  return out;
}
let cards = null;
for (let seed = from * 10000 + 101; !cards; seed++) cards = draw(seed);

// ---- check festivals against Drik Panchang (New Delhi), read on 3 Dec 2026
const DRIK = {
  2027: { "Makar Sankranti": "01-15", "Vasant Panchami": "02-11", "Maha Shivaratri": "03-06", "Holika Dahan": "03-21", Holi: "03-22", Ugadi: "04-07", "Ram Navami": "04-15", "Hanuman Jayanti": "04-20", "Akshaya Tritiya": "05-09", "Buddha Purnima": "05-20", "Guru Purnima": "07-18", "Raksha Bandhan": "08-17", Janmashtami: "08-25", "Ganesh Chaturthi": "09-04", Onam: "09-12", "Sharad Navratri": "09-30", Dussehra: "10-09", "Sharad Purnima": "10-14", "Karwa Chauth": "10-18", Dhanteras: "10-27", Diwali: "10-29", Govardhan: "10-30", "Bhai Dooj": "10-31", Chhath: "11-04", "Kartik Purnima": "11-14" },
  2028: { "Makar Sankranti": "01-15", "Vasant Panchami": "01-31", "Maha Shivaratri": "02-23", "Holika Dahan": "03-10", Holi: "03-11", Ugadi: "03-27", "Ram Navami": "04-03", "Hanuman Jayanti": "04-09", "Akshaya Tritiya": "04-27", "Buddha Purnima": "05-08", "Guru Purnima": "07-06", "Raksha Bandhan": "08-05", Janmashtami: "08-13", "Ganesh Chaturthi": "08-23", Onam: "09-01", "Sharad Navratri": "09-19", Dussehra: "09-27", "Sharad Purnima": "10-02", "Karwa Chauth": "10-07", Dhanteras: "10-15", Diwali: "10-17", Govardhan: "10-18", "Bhai Dooj": "10-19", Chhath: "10-23", "Kartik Purnima": "11-02" },
  2029: { "Makar Sankranti": "01-14", "Vasant Panchami": "01-19", "Maha Shivaratri": "02-11", "Holika Dahan": "02-28", Holi: "03-01", Ugadi: "04-14", "Ram Navami": "04-23", "Hanuman Jayanti": "04-28", "Akshaya Tritiya": "05-16", "Buddha Purnima": "05-27", "Guru Purnima": "07-25", "Raksha Bandhan": "08-23", Janmashtami: "09-01", "Ganesh Chaturthi": "09-11", Onam: "08-22", "Sharad Navratri": "10-08", Dussehra: "10-16", "Sharad Purnima": "10-21", "Karwa Chauth": "10-26", Dhanteras: "11-04", Diwali: "11-05", Govardhan: "11-06", "Bhai Dooj": "11-07", Chhath: "11-11", "Kartik Purnima": "11-21" },
  2030: { "Makar Sankranti": "01-14", "Vasant Panchami": "02-07", "Maha Shivaratri": "03-02", "Holika Dahan": "03-19", Holi: "03-20", Ugadi: "04-03", "Ram Navami": "04-12", "Hanuman Jayanti": "04-18", "Akshaya Tritiya": "05-05", "Buddha Purnima": "05-17", "Guru Purnima": "07-15", "Raksha Bandhan": "08-13", Janmashtami: "08-21", "Ganesh Chaturthi": "09-01", Onam: "09-09", "Sharad Navratri": "09-28", Dussehra: "10-06", "Sharad Purnima": "10-10", "Karwa Chauth": "10-15", Dhanteras: "10-24", Diwali: "10-26", Govardhan: "10-27", "Bhai Dooj": "10-28", Chhath: "11-01", "Kartik Purnima": "11-10" },
};
const misses = [];
for (const [y, list] of Object.entries(DRIK)) {
  if (Number(y) < from || Number(y) > to) continue;
  for (const [name, md] of Object.entries(list)) {
    const d = days[byDate.get(`${y}-${md}`)];
    const hit = name === "Holi" ? d.festivals.includes("Holi") : d.festivals.some((f) => f.includes(name));
    if (!hit) misses.push(`${y}-${md} ${name}`);
  }
}
if (misses.length) throw new Error(`festival dates differ from Drik Panchang: ${misses.join(", ")}`);

// ---- the compact file: one row per day
const PHASES = ["New Moon", "Waxing Crescent", "First Quarter", "Waxing Gibbous", "Full Moon", "Waning Gibbous", "Last Quarter", "Waning Crescent"];
const out = {
  note: "Ticket 92: made by scripts/channel/build.cjs; do not edit by hand. Each day: [card, phase, lit %, tithi 0-29, month (12+ = Adhik), nakshatra, sidereal sun sign, festivals, sky events (IST)].",
  from: days[0].date, to: days.at(-1).date, phases: PHASES, months: MONTHS, nakshatras: NAKS, rashis: RASHIS,
  days: days.map((d, i) => [cards[i], PHASES.indexOf(d.phase), d.illum, d.tithi, MONTHS.indexOf(d.month.replace("Adhik ", "")) + (d.month.startsWith("Adhik") ? 12 : 0), NAKS.indexOf(d.nak), RASHIS.indexOf(d.sunRashi), d.festivals.join("; "), d.events.join("; ")]),
};
const file = path.join(__dirname, "../../src/tarot/channel-days.json");
fs.writeFileSync(file, JSON.stringify(out));
const counts = {}; cards.forEach((c) => (counts[c] = (counts[c] || 0) + 1));
console.log(`wrote ${path.relative(process.cwd(), file)}: ${days.length} days, ${Object.values(DRIK).length * 25 - misses.length} festival dates checked, each card ${Math.min(...Object.values(counts))}-${Math.max(...Object.values(counts))} times, gap ${GAP} days`);
