// Tickets 92–96: the daily card channel. Synthetic data only.
import { describe, expect, it } from "vitest";
import { channelFrom, channelTo, dayNumber, dayPlan } from "../src/tarot/channel";

const allDays = () => {
  const out: string[] = [];
  for (let t = Date.parse(`${channelFrom}T00:00:00Z`); t <= Date.parse(`${channelTo}T00:00:00Z`); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

describe("the channel calendar (ticket 92)", () => {
  it("covers every day of 2027 to 2030 and nothing outside", () => {
    const d = allDays();
    expect(d.length).toBe(1461);
    expect(d.every((x) => dayPlan(x) !== null)).toBe(true);
    expect(dayPlan("2026-12-31")).toBe(null);
    expect(dayPlan("2031-01-01")).toBe(null);
    expect(dayPlan("nonsense")).toBe(null);
  });
  it("draws all 78 cards evenly, never twice within 70 days, never the same date a year on, never a hard card on a festival", () => {
    const plans = allDays().map((x) => dayPlan(x)!);
    const counts: Record<string, number> = {};
    plans.forEach((p, i) => {
      counts[p.card.id] = (counts[p.card.id] ?? 0) + 1;
      for (let j = Math.max(0, i - 70); j < i; j++) expect(plans[j].card.id === p.card.id, `${p.day} repeats ${plans[j].day}`).toBe(false);
      if (i >= 365) { const ly = plans.find((q) => q.day === `${Number(p.day.slice(0, 4)) - 1}${p.day.slice(4)}`); if (ly) expect(ly.card.id).not.toBe(p.card.id); }
      if (p.kind === "Festival") expect(["m13", "m15", "m16", "swords03", "swords05", "swords07", "swords08", "swords09", "swords10", "cups05", "pentacles05"]).not.toContain(p.card.id);
    });
    expect(Object.keys(counts).length).toBe(78);
    expect(Math.min(...Object.values(counts))).toBeGreaterThanOrEqual(18);
    expect(Math.max(...Object.values(counts))).toBeLessThanOrEqual(19);
  });
  it("names festivals on Drik Panchang's dates, with the post kind, opening line and facts of the day", () => {
    expect(dayPlan("2027-10-29")).toMatchObject({ kind: "Festival", festival: "Diwali (Lakshmi Puja)", weekday: "Friday" });
    expect(dayPlan("2028-03-11")!.festivals).toContain("Holi");
    expect(dayPlan("2029-08-23")!.festivals).toContain("Raksha Bandhan");
    expect(dayPlan("2030-10-06")!.festivals).toContain("Dussehra (Vijayadashami)");
    const s = dayPlan("2027-01-15")!;
    expect(s).toMatchObject({ card: { name: "Five of Wands" }, sunSign: "Makara", number: 9, numberWords: "completion and compassion", kind: "Festival" });
    expect(s.opening).toBe("Makar Sankranti / Pongal: today's card is Five of Wands. " + s.card.ask);
    const full = allDays().map((x) => dayPlan(x)!).filter((p) => p.kind === "Full Moon");
    expect(full.length).toBeGreaterThan(30);
    expect(full.every((p) => p.tithi === "Purnima" || p.phase === "Full Moon")).toBe(true);
    expect(allDays().map((x) => dayPlan(x)!).filter((p) => p.events.some((e) => /eclipse/.test(e))).length).toBe(20);
  });
  it("adds the date's digits for the universal day number, keeping 11, 22 and 33", () => {
    expect(dayNumber("2027-01-15")).toBe(9);
    expect(dayNumber("2027-01-01")).toBe(4); // 13, then 1 + 3
    expect(dayNumber("2029-09-29")).toBe(33);
  });
});
