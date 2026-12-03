// Ticket 92: the sky and calendar facts for each IST day (moon, tithi, amanta month, nakshatra, sun sign, sky events, festivals), for the
// channel calendar. Run through scripts/channel/build.cjs. Festival rules are checked against Drik Panchang (New Delhi) in the build.
const A = require("astronomy-engine");

const DELHI = new A.Observer(28.6139, 77.209, 216);
const KOCHI = new A.Observer(9.9312, 76.2673, 0);
const IST = 330 * 60000;
const DAY = 86400000;
const norm = (x) => ((x % 360) + 360) % 360;
const lahiri = (ms) => 23.853 + 0.0139689 * ((ms - Date.UTC(2000, 0, 1, 12)) / (365.25 * DAY)); // same as the app
const sunLon = (ms) => A.SunPosition(A.MakeTime(new Date(ms))).elon;
const moonLon = (ms) => A.EclipticGeoMoon(A.MakeTime(new Date(ms))).lon;
const sidSun = (ms) => norm(sunLon(ms) - lahiri(ms));
const sidMoon = (ms) => norm(moonLon(ms) - lahiri(ms));
const phaseDeg = (ms) => A.MoonPhase(A.MakeTime(new Date(ms)));
const tithiAt = (ms) => Math.floor(phaseDeg(ms) / 12); // 0..29
const istDate = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const istTime = (ms) => new Date(ms + IST).toISOString().slice(11, 16);
const dayStartUtc = (iso) => Date.parse(iso + "T00:00:00Z") - IST; // IST midnight

const RASHIS = ["Mesha", "Vrishabha", "Mithuna", "Karka", "Simha", "Kanya", "Tula", "Vrishchika", "Dhanu", "Makara", "Kumbha", "Meena"];
const RASHI_EN = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];
const MONTHS = ["Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashvin", "Kartika", "Margashirsha", "Pausha", "Magha", "Phalguna"];
const NAKS = ["Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha", "Magha", "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula", "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada", "Revati"];
const TITHI = ["Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi"];
const tithiName = (t) => (t === 14 ? "Purnima" : t === 29 ? "Amavasya" : `${t < 15 ? "Shukla" : "Krishna"} ${TITHI[t % 15]}`);

// ---- sunrise / sunset for Delhi
const riseSet = new Map();
function sun(iso, obs = DELHI) {
  const k = iso + (obs === DELHI ? "" : "k");
  if (riseSet.has(k)) return riseSet.get(k);
  const t0 = A.MakeTime(new Date(dayStartUtc(iso)));
  const sr = A.SearchRiseSet(A.Body.Sun, obs, +1, t0, 1).date.getTime();
  const ss = A.SearchRiseSet(A.Body.Sun, obs, -1, t0, 1).date.getTime();
  const v = { sr, ss };
  riseSet.set(k, v);
  return v;
}
const nextIso = (iso, n = 1) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);

// ---- moon quarters, sankrantis, amanta months
function quarters(fromMs, toMs) {
  const out = [];
  let q = A.SearchMoonQuarter(A.MakeTime(new Date(fromMs)));
  while (q.time.date.getTime() < toMs) { out.push({ q: q.quarter, ms: q.time.date.getTime() }); q = A.NextMoonQuarter(q); }
  return out;
}
function sankrantis(fromMs, toMs) {
  const out = [];
  let ms = fromMs;
  while (ms < toMs) {
    const k = Math.floor(sidSun(ms) / 30), target = (k + 1) * 30;
    const f = (t) => { let d = sidSun(t.date.getTime()) - target; d = ((d + 540) % 360) - 180; return d; };
    const hit = A.Search(f, A.MakeTime(new Date(ms)), A.MakeTime(new Date(ms + 35 * DAY)), { dt_tolerance_seconds: 1 });
    const t = hit.date.getTime();
    out.push({ rashi: (k + 1) % 12, ms: t });
    ms = t + DAY;
  }
  return out;
}
function lunarMonths(fromMs, toMs) {
  const nms = quarters(fromMs - 40 * DAY, toMs + 40 * DAY).filter((x) => x.q === 0).map((x) => x.ms);
  const sk = sankrantis(fromMs - 80 * DAY, toMs + 80 * DAY);
  const months = [];
  for (let i = 0; i + 1 < nms.length; i++) {
    const inside = sk.filter((s) => s.ms >= nms[i] && s.ms < nms[i + 1]);
    months.push({ start: nms[i], end: nms[i + 1], rashi: inside.length ? inside[0].rashi : null });
  }
  for (let i = 0; i < months.length; i++) {
    const m = months[i];
    if (m.rashi !== null) { m.name = MONTHS[m.rashi]; m.adhik = false; }
    else { const nx = months.slice(i + 1).find((x) => x.rashi !== null); m.name = MONTHS[nx.rashi]; m.adhik = true; }
  }
  return { months, sk };
}

function build(fromYear, toYear) {
  const from = Date.UTC(fromYear, 0, 1) - IST, to = Date.UTC(toYear + 1, 0, 1) - IST;
  const { months, sk } = lunarMonths(from, to);
  const monthAt = (ms) => months.find((m) => ms >= m.start && ms < m.end);
  const qs = quarters(from - DAY, to + DAY);

  // days
  const days = [];
  for (let iso = `${fromYear}-01-01`; iso < `${toYear + 1}-01-01`; iso = nextIso(iso)) {
    const s = sun(iso), six = dayStartUtc(iso) + 6 * 3600000;
    const t = tithiAt(s.sr), m = monthAt(s.sr);
    const ill = A.Illumination(A.Body.Moon, A.MakeTime(new Date(six))).phase_fraction;
    const ph = phaseDeg(six);
    days.push({
      date: iso, sr: s.sr, ss: s.ss, tithi: t, tithiName: tithiName(t), month: (m.adhik ? "Adhik " : "") + m.name, paksha: t < 15 ? "Shukla" : "Krishna",
      nak: NAKS[Math.floor(sidMoon(six) / (360 / 27))], moonRashi: RASHIS[Math.floor(sidMoon(six) / 30)], sunRashi: RASHIS[Math.floor(sidSun(six) / 30)],
      illum: Math.round(ill * 100), phaseDeg: ph, events: [], festivals: [],
    });
  }
  const byDate = new Map(days.map((d) => [d.date, d]));

  // exact moon quarters
  const QN = ["New Moon", "First Quarter", "Full Moon", "Last Quarter"];
  for (const q of qs) { const d = byDate.get(istDate(q.ms)); if (d) { d.events.push(`${QN[q.q]} ${istTime(q.ms)} IST`); d.quarter = q.q; } }
  for (const d of days) d.phase = phaseName(d);

  // sankrantis
  for (const s of sk) {
    const d = byDate.get(istDate(s.ms));
    if (d) d.events.push(`Sun enters ${RASHIS[s.rashi]} (${RASHI_EN[s.rashi]}, sidereal) ${istTime(s.ms)} IST`);
  }
  // equinoxes / solstices
  for (let y = fromYear; y <= toYear; y++) {
    const se = A.Seasons(y);
    [["March equinox", se.mar_equinox], ["June solstice", se.jun_solstice], ["September equinox", se.sep_equinox], ["December solstice", se.dec_solstice]].forEach(([n, t]) => {
      const d = byDate.get(istDate(t.date.getTime())); if (d) d.events.push(`${n} ${istTime(t.date.getTime())} IST`);
    });
  }
  // eclipses
  let le = A.SearchLunarEclipse(A.MakeTime(new Date(from)));
  while (le.peak.date.getTime() < to) {
    const ms = le.peak.date.getTime(), d = byDate.get(istDate(ms));
    const eq = A.Equator(A.Body.Moon, le.peak, DELHI, true, true), hz = A.Horizon(le.peak, DELHI, eq.ra, eq.dec, "normal");
    if (d) d.events.push(`${cap(le.kind)} lunar eclipse, peak ${istTime(ms)} IST (${hz.altitude > 0 ? "visible from India at its peak" : "not visible from India at its peak"})`);
    le = A.NextLunarEclipse(le.peak);
  }
  let ge = A.SearchGlobalSolarEclipse(A.MakeTime(new Date(from)));
  while (ge.peak.date.getTime() < to) {
    const ms = ge.peak.date.getTime(), d = byDate.get(istDate(ms));
    let vis = "not visible from Delhi";
    try { const loc = A.SearchLocalSolarEclipse(A.MakeTime(new Date(ms - 2 * DAY)), DELHI); if (Math.abs(loc.peak.time.date.getTime() - ms) < DAY && loc.peak.altitude > 0) vis = `visible from Delhi (${loc.kind})`; } catch (e) {}
    if (d) d.events.push(`${cap(ge.kind)} solar eclipse, peak ${istTime(ms)} IST (${vis})`);
    ge = A.NextGlobalSolarEclipse(ge.peak);
  }

  // ---- festivals by panchang rule
  const ruleTime = (iso, rule) => {
    const s = sun(iso), n = sun(nextIso(iso));
    if (rule === "sunrise") return s.sr;
    if (rule === "madhyahna") return s.sr + 0.5 * (s.ss - s.sr);
    if (rule === "aparahna") return s.sr + 0.7 * (s.ss - s.sr);
    if (rule === "pradosh") return s.ss + 72 * 60000;
    if (rule === "nishita") return s.ss + 0.5 * (n.sr - s.ss);
    if (rule === "moonrise") { try { return A.SearchRiseSet(A.Body.Moon, DELHI, +1, A.MakeTime(new Date(s.sr + 6 * 3600000)), 1).date.getTime(); } catch (e) { return s.ss + 3600000; } }
  };
  function lunarFest(name, month, tithi, rule, pick = "first", shift = 0) {
    const hits = [];
    for (const d of days) {
      // "pradoshWin": the tithi holds at any moment of Pradosh (sunset to 2 h 24 min after); otherwise one moment per rule
      const ts = rule === "pradoshWin" ? Array.from({ length: 13 }, (_, i) => sun(d.date).ss + i * 12 * 60000) : [ruleTime(d.date, rule)];
      if (ts.some((t) => { const m = monthAt(t); return !m.adhik && m.name === month && tithiAt(t) === tithi; })) hits.push(d.date);
    }
    // group runs of consecutive days per year
    const groups = [];
    for (const h of hits) { const g = groups.at(-1); if (g && nextIso(g.at(-1)) === h) g.push(h); else groups.push([h]); }
    for (const g of groups) { const iso = nextIso(pick === "first" ? g[0] : g.at(-1), shift); byDate.get(iso)?.festivals.push(name); }
    // kshaya: the tithi is never in force at the rule time in that month -> the day on which it begins
    for (const m of months) {
      if (m.adhik || m.name !== month || m.end < from || m.start > to) continue;
      if (groups.some((g) => { const t = Date.parse(g[0] + "T12:00:00Z"); return t >= m.start - DAY && t <= m.end + DAY; })) continue;
      // the tithi is never in force at the rule time: take the day it holds at sunrise (udaya), else the day it begins
      const udaya = days.find((d) => d.tithi === tithi && sun(d.date).sr >= m.start && sun(d.date).sr < m.end);
      if (udaya) { byDate.get(nextIso(udaya.date, shift))?.festivals.push(name); continue; }
      const start = tithi === 0 ? { date: new Date(m.start) } : A.Search((tt) => { const d = phaseDeg(tt.date.getTime()) - tithi * 12; return ((d + 540) % 360) - 180; }, A.MakeTime(new Date(m.start)), A.MakeTime(new Date(m.end)), { dt_tolerance_seconds: 10 });
      if (start) { const iso = nextIso(istDate(start.date.getTime()), shift); byDate.get(iso)?.festivals.push(name); }
    }
  }
  // Amanta months (the month ends with Amavasya). Rules follow common North Indian (Smarta) practice for New Delhi.
  lunarFest("Vasant Panchami", "Magha", 4, "madhyahna");
  lunarFest("Maha Shivaratri", "Magha", 28, "nishita");
  for (const m of months) {
    if (m.adhik || m.name !== "Phalguna" || m.end < from || m.start > to) continue;
    const f = (k) => (tt) => { const d = phaseDeg(tt.date.getTime()) - k; return ((d + 540) % 360) - 180; };
    const pStart = A.Search(f(168), A.MakeTime(new Date(m.start)), A.MakeTime(new Date(m.end)), { dt_tolerance_seconds: 10 }).date.getTime();
    const pEnd = A.Search(f(180), A.MakeTime(new Date(pStart)), A.MakeTime(new Date(m.end)), { dt_tolerance_seconds: 10 }).date.getTime();
    const bhadraEnd = pStart + (pEnd - pStart) / 2;
    let iso = istDate(pStart);
    if (pStart > ruleTime(iso, "pradosh")) iso = nextIso(iso); // Purnima begins after that evening
    // Bhadra (the first half of Purnima) is avoided: after it, the same night if it ends by midnight; else the next evening if Purnima
    // still holds then; else the first evening anyway (Drik Panchang practice).
    if (bhadraEnd > ruleTime(iso, "nishita") && pEnd > ruleTime(nextIso(iso), "pradosh")) iso = nextIso(iso);
    byDate.get(iso)?.festivals.push("Holika Dahan");
    byDate.get(nextIso(iso))?.festivals.push("Holi");
  }
  lunarFest("Ugadi / Gudi Padwa", "Chaitra", 0, "sunrise");
  lunarFest("Chaitra Navratri begins", "Chaitra", 0, "sunrise");
  lunarFest("Ram Navami", "Chaitra", 8, "madhyahna");
  lunarFest("Hanuman Jayanti", "Chaitra", 14, "sunrise");
  lunarFest("Akshaya Tritiya", "Vaishakha", 2, "sunrise");
  lunarFest("Buddha Purnima", "Vaishakha", 14, "sunrise");
  lunarFest("Guru Purnima", "Ashadha", 14, "sunrise");
  // Raksha Bandhan: Purnima at sunrise, if it lasts at least 6 ghatis (2 h 24 min) after sunrise; otherwise the day before.
  for (const m of months) {
    if (m.adhik || m.name !== "Shravana" || m.end < from || m.start > to) continue;
    const d = days.find((x) => x.tithi === 14 && sun(x.date).sr >= m.start && sun(x.date).sr < m.end);
    let iso;
    if (d) iso = tithiAt(sun(d.date).sr + 144 * 60000) === 14 ? d.date : nextIso(d.date, -1);
    else iso = days.find((x) => tithiAt(ruleTime(x.date, "aparahna")) === 14 && sun(x.date).sr >= m.start && sun(x.date).sr < m.end)?.date;
    if (iso) byDate.get(iso)?.festivals.push("Raksha Bandhan");
  }
  lunarFest("Krishna Janmashtami", "Shravana", 22, "sunrise");
  lunarFest("Ganesh Chaturthi", "Bhadrapada", 3, "madhyahna");
  lunarFest("Sharad Navratri begins", "Ashvin", 0, "sunrise");
  lunarFest("Dussehra (Vijayadashami)", "Ashvin", 9, "aparahna");
  lunarFest("Sharad Purnima", "Ashvin", 14, "nishita");
  lunarFest("Karwa Chauth", "Ashvin", 18, "moonrise");
  lunarFest("Dhanteras", "Ashvin", 27, "pradoshWin");
  lunarFest("Diwali (Lakshmi Puja)", "Ashvin", 29, "pradosh", "last");
  lunarFest("Govardhan Puja", "Kartika", 0, "sunrise");
  lunarFest("Bhai Dooj", "Kartika", 1, "aparahna");
  lunarFest("Chhath Puja", "Kartika", 5, "sunrise");
  lunarFest("Kartik Purnima (Dev Deepawali)", "Kartika", 14, "sunrise");
  // solar
  for (const s of sk) {
    const iso = istDate(s.ms), d = byDate.get(iso); if (!d) continue;
    const after = s.ms > sun(iso).ss; // after sunset: kept the next day
    const day = after ? byDate.get(nextIso(iso)) : d;
    if (s.rashi === 9 && day) day.festivals.push("Makar Sankranti / Pongal");
    if (s.rashi === 0 && day) day.festivals.push("Baisakhi / Vishu / Puthandu (solar new year)");
  }
  // Onam: Thiruvonam (Shravana) nakshatra at Kochi sunrise during the solar month Simha (Chingam)
  for (let y = fromYear; y <= toYear; y++) {
    const cand = days.filter((d) => d.date.startsWith(String(y)) && (() => { const sr = sun(d.date, KOCHI).sr; return Math.floor(sidSun(sr) / 30) === 4 && Math.floor(sidMoon(sr) / (360 / 27)) === 21; })());
    if (cand.length) byDate.get(cand[0].date).festivals.push("Onam (Thiruvonam)");
  }
  // fixed civil and world days
  const fixed = { "01-01": "New Year's Day", "01-26": "Republic Day", "02-14": "Valentine's Day", "03-08": "International Women's Day", "06-21": "International Day of Yoga", "08-15": "Independence Day", "09-05": "Teachers' Day", "10-02": "Gandhi Jayanti", "10-10": "World Mental Health Day", "11-14": "Children's Day", "12-25": "Christmas", "12-31": "New Year's Eve" };
  for (const d of days) { const f = fixed[d.date.slice(5)]; if (f) d.festivals.push(f); }
  const nthSunday = (y, mo, n) => { let c = 0; for (let dd = 1; dd <= 31; dd++) { const dt = new Date(Date.UTC(y, mo, dd)); if (dt.getUTCMonth() !== mo) break; if (dt.getUTCDay() === 0 && ++c === n) return dt.toISOString().slice(0, 10); } };
  for (let y = fromYear; y <= toYear; y++) {
    byDate.get(nthSunday(y, 4, 2))?.festivals.push("Mother's Day");
    byDate.get(nthSunday(y, 5, 3))?.festivals.push("Father's Day");
    byDate.get(nthSunday(y, 7, 1))?.festivals.push("Friendship Day");
  }
  return days;
}
function phaseName(d) {
  if (d.quarter === 0) return "New Moon";
  if (d.quarter === 1) return "First Quarter";
  if (d.quarter === 2) return "Full Moon";
  if (d.quarter === 3) return "Last Quarter";
  const p = d.phaseDeg;
  if (p < 90) return "Waxing Crescent";
  if (p < 180) return "Waxing Gibbous";
  if (p < 270) return "Waning Gibbous";
  return "Waning Crescent";
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

module.exports = { build, lunarMonths, istDate, RASHIS, NAKS, MONTHS };
if (require.main === module) {
  const [a, b] = process.argv.slice(2).map(Number);
  process.stdout.write(JSON.stringify(build(a, b)));
}
