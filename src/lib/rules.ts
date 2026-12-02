import { z } from "zod";

/**
 * Alert rules are stored in canonical metric units (°C, km/h, %) and in the
 * location's local time. The Python worker (worker/fairweather_worker/matching.py)
 * implements the exact same matching; shared/fixtures/matching.json keeps the
 * two implementations honest.
 */
export const RulesSchema = z.object({
  tempMin: z.number().min(-60).max(60).nullable(),
  tempMax: z.number().min(-60).max(60).nullable(),
  windMax: z.number().min(0).max(200).nullable(),
  precipProbMax: z.number().min(0).max(100).nullable(),
  cloudMin: z.number().min(0).max(100).nullable(),
  cloudMax: z.number().min(0).max(100).nullable(),
  humidityMax: z.number().min(0).max(100).nullable(),
  /** 0 = Sunday ... 6 = Saturday. Empty means every day. */
  days: z.array(z.number().int().min(0).max(6)),
  /** Local hour window [hourStart, hourEnd). */
  hourStart: z.number().int().min(0).max(23),
  hourEnd: z.number().int().min(1).max(24),
  /** Minimum length of a matching stretch, in hours. */
  minDuration: z.number().int().min(1).max(12),
});

export type Rules = z.infer<typeof RulesSchema>;

export const DEFAULT_RULES: Rules = {
  tempMin: null,
  tempMax: null,
  windMax: null,
  precipProbMax: null,
  cloudMin: null,
  cloudMax: null,
  humidityMax: null,
  days: [],
  hourStart: 7,
  hourEnd: 21,
  minDuration: 2,
};

/** One hour of forecast, in local time ("2026-12-02T14:00"). */
export type HourForecast = {
  time: string;
  temp: number;
  wind: number;
  precipProb: number;
  cloud: number;
  humidity: number;
};

export type WindowFeatures = {
  temp: number;
  windMax: number;
  precipProbMax: number;
  cloud: number;
  humidity: number;
  startHour: number;
  isWeekend: number;
};

export type MatchWindow = {
  localDate: string;
  start: string;
  /** Exclusive end (the hour after the last matching hour). */
  end: string;
  hours: HourForecast[];
  features: WindowFeatures;
};

/** How far a "near miss" can be from your rules and still be scored by the model. */
export const RELAX = { temp: 3, wind: 10, precip: 15, cloud: 15, humidity: 10 } as const;

export function relaxRules(r: Rules): Rules {
  const lower = (v: number | null, d: number, min: number) => (v === null ? null : Math.max(min, v - d));
  const upper = (v: number | null, d: number, max: number) => (v === null ? null : Math.min(max, v + d));
  return {
    ...r,
    tempMin: lower(r.tempMin, RELAX.temp, -60),
    tempMax: upper(r.tempMax, RELAX.temp, 60),
    windMax: upper(r.windMax, RELAX.wind, 200),
    precipProbMax: upper(r.precipProbMax, RELAX.precip, 100),
    cloudMin: lower(r.cloudMin, RELAX.cloud, 0),
    cloudMax: upper(r.cloudMax, RELAX.cloud, 100),
    humidityMax: upper(r.humidityMax, RELAX.humidity, 100),
  };
}

function parseLocal(time: string): { date: string; hour: number; weekday: number } {
  const [date, hm] = time.split("T");
  const [y, m, d] = date.split("-").map(Number);
  // Day-of-week from the calendar date alone, independent of the server's timezone.
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { date, hour: Number(hm.slice(0, 2)), weekday };
}

/** Returns the names of the conditions this hour fails (empty = match). */
export function failedConditions(r: Rules, h: HourForecast): string[] {
  const failed: string[] = [];
  const { hour, weekday } = parseLocal(h.time);
  if (r.days.length > 0 && !r.days.includes(weekday)) failed.push("day");
  if (hour < r.hourStart || hour >= r.hourEnd) failed.push("time");
  if (r.tempMin !== null && h.temp < r.tempMin) failed.push("tempMin");
  if (r.tempMax !== null && h.temp > r.tempMax) failed.push("tempMax");
  if (r.windMax !== null && h.wind > r.windMax) failed.push("windMax");
  if (r.precipProbMax !== null && h.precipProb > r.precipProbMax) failed.push("precipProbMax");
  if (r.cloudMin !== null && h.cloud < r.cloudMin) failed.push("cloudMin");
  if (r.cloudMax !== null && h.cloud > r.cloudMax) failed.push("cloudMax");
  if (r.humidityMax !== null && h.humidity > r.humidityMax) failed.push("humidityMax");
  return failed;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function windowFeatures(hours: HourForecast[]): WindowFeatures {
  const { hour, weekday } = parseLocal(hours[0].time);
  return {
    temp: round1(mean(hours.map((h) => h.temp))),
    windMax: round1(Math.max(...hours.map((h) => h.wind))),
    precipProbMax: Math.max(...hours.map((h) => h.precipProb)),
    cloud: round1(mean(hours.map((h) => h.cloud))),
    humidity: round1(mean(hours.map((h) => h.humidity))),
    startHour: hour,
    isWeekend: weekday === 0 || weekday === 6 ? 1 : 0,
  };
}

function nextHour(time: string): string {
  const { date, hour } = parseLocal(time);
  if (hour < 23) return `${date}T${String(hour + 1).padStart(2, "0")}:00`;
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return `${next.toISOString().slice(0, 10)}T00:00`;
}

/**
 * Finds the best (longest, then earliest) stretch of consecutive matching hours
 * for each local day. Hours must be sorted and contiguous.
 */
export function findWindows(r: Rules, hours: HourForecast[]): MatchWindow[] {
  const runs: HourForecast[][] = [];
  let current: HourForecast[] = [];
  for (const h of hours) {
    const sameDay = current.length > 0 && parseLocal(current[0].time).date === parseLocal(h.time).date;
    if (failedConditions(r, h).length === 0 && (current.length === 0 || sameDay)) {
      current.push(h);
    } else {
      if (current.length) runs.push(current);
      current = failedConditions(r, h).length === 0 ? [h] : [];
    }
  }
  if (current.length) runs.push(current);

  const bestPerDay = new Map<string, HourForecast[]>();
  for (const run of runs) {
    if (run.length < r.minDuration) continue;
    const date = parseLocal(run[0].time).date;
    const best = bestPerDay.get(date);
    if (!best || run.length > best.length) bestPerDay.set(date, run);
  }

  return [...bestPerDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([localDate, run]) => ({
      localDate,
      start: run[0].time,
      end: nextHour(run[run.length - 1].time),
      hours: run,
      features: windowFeatures(run),
    }));
}

// ---------- Units ----------

export type Units = "imperial" | "metric";

export const cToF = (c: number) => Math.round((c * 9) / 5 + 32);
export const fToC = (f: number) => round1(((f - 32) * 5) / 9);
export const kmhToMph = (k: number) => Math.round(k / 1.609344);
export const mphToKmh = (m: number) => round1(m * 1.609344);

export function formatTemp(c: number, units: Units) {
  return units === "imperial" ? `${cToF(c)}°F` : `${Math.round(c)}°C`;
}

export function formatWind(kmh: number, units: Units) {
  return units === "imperial" ? `${kmhToMph(kmh)} mph` : `${Math.round(kmh)} km/h`;
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function hourLabel(h: number) {
  if (h === 0 || h === 24) return "12am";
  if (h === 12) return "12pm";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

/** Human-readable one-line summary of a rule set. */
export function describeRules(r: Rules, units: Units): string {
  const parts: string[] = [];
  if (r.tempMin !== null && r.tempMax !== null)
    parts.push(`${formatTemp(r.tempMin, units)}–${formatTemp(r.tempMax, units)}`);
  else if (r.tempMin !== null) parts.push(`at least ${formatTemp(r.tempMin, units)}`);
  else if (r.tempMax !== null) parts.push(`at most ${formatTemp(r.tempMax, units)}`);
  if (r.windMax !== null) parts.push(`wind ≤ ${formatWind(r.windMax, units)}`);
  if (r.precipProbMax !== null) parts.push(`rain chance ≤ ${r.precipProbMax}%`);
  if (r.cloudMax !== null) parts.push(`clouds ≤ ${r.cloudMax}%`);
  if (r.cloudMin !== null) parts.push(`clouds ≥ ${r.cloudMin}%`);
  if (r.humidityMax !== null) parts.push(`humidity ≤ ${r.humidityMax}%`);
  const days = r.days.length === 0 || r.days.length === 7 ? "any day" : r.days.map((d) => DAY_NAMES[d]).join(", ");
  parts.push(`${days}, ${hourLabel(r.hourStart)}–${hourLabel(r.hourEnd)}`);
  parts.push(`for ${r.minDuration}+ h`);
  return parts.join(" · ");
}

export { DAY_NAMES, hourLabel };
