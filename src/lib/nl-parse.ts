import * as z from "zod/v4";
import { DEFAULT_RULES, RulesSchema, fToC, mphToKmh, type Rules, type Units } from "./rules";

/**
 * Turns "text me when it's sunny, 60-75°F and not windy on weekend mornings"
 * into structured rules. Uses Claude when ANTHROPIC_API_KEY is set, otherwise
 * (or if the API call fails) falls back to a small keyword parser.
 * The result only pre-fills the form: the user always reviews it before saving.
 */

export type ParseResult = {
  rules: Rules;
  name: string | null;
  location: string | null;
  source: "claude" | "keywords";
  note: string | null;
};

/** What we ask Claude for: values in the user's own units, converted afterwards. */
const ClaudeOutput = z.object({
  name: z.string().describe("Short title for this alert, e.g. 'Weekend run'"),
  location: z.string().nullable().describe("City mentioned in the text, or null"),
  tempUnit: z.enum(["F", "C"]),
  tempMin: z.number().nullable(),
  tempMax: z.number().nullable(),
  windUnit: z.enum(["mph", "kmh"]),
  windMax: z.number().nullable(),
  precipProbMax: z.number().nullable().describe("Max chance of precipitation, 0-100"),
  cloudMin: z.number().nullable().describe("Min cloud cover %, 0-100"),
  cloudMax: z.number().nullable().describe("Max cloud cover %, 0-100"),
  humidityMax: z.number().nullable(),
  days: z.array(z.number().int()).describe("0=Sunday..6=Saturday; empty array = every day"),
  hourStart: z.number().int(),
  hourEnd: z.number().int(),
  minDuration: z.number().int(),
  note: z.string().nullable().describe("Anything in the request that could not be expressed, or null"),
});
type ClaudeOutput = z.infer<typeof ClaudeOutput>;

const SYSTEM_PROMPT = `You convert a person's plain-English description of weather they want to be alerted about into structured alert rules.

Conventions:
- Use null for any condition the person did not ask about. Do not invent constraints.
- Report temperatures and wind in the units the person used. If they gave no unit, use their default units.
- "sunny"/"clear" means cloudMax 30. "mostly sunny" means cloudMax 50. "overcast"/"cloudy" means cloudMin 70.
- "dry"/"no rain" means precipProbMax 20. "might rain is ok" means no rain constraint.
- "calm"/"not windy" means windMax 15 mph (24 km/h). "breezy" for sailing/kites means a windMin they want, which is not supported: mention it in note.
- "warm" with no number means tempMin 70°F (21°C). "cool" means tempMax 60°F (16°C). "not too hot" means tempMax 85°F (29°C).
- Times are local 24h hours, hourEnd exclusive: morning 6-12, afternoon 12-17, evening 17-21, "after work" 17-21, all day 7-21 (the default).
- days: "weekend" = [0,6], "weekdays" = [1,2,3,4,5]. Empty array means every day.
- minDuration is how many consecutive hours must match; default 2. "for a run" or "a walk" = 1-2, "a hike" or "beach day" = 4.
- If the request asks for something these rules cannot express (snow depth, UV, pollen, wind direction...), keep the parts that can be expressed and explain the rest in note.`;

function clampInt(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Converts Claude's unit-tagged output into canonical metric rules, then validates. */
export function normalizeClaudeOutput(o: ClaudeOutput): Rules {
  const t = (v: number | null) => (v === null ? null : o.tempUnit === "F" ? fToC(v) : v);
  const w = (v: number | null) => (v === null ? null : o.windUnit === "mph" ? mphToKmh(v) : v);
  const pct = (v: number | null) => (v === null ? null : clampInt(v, 0, 100));
  const hourStart = clampInt(o.hourStart, 0, 23);
  const rules: Rules = {
    tempMin: t(o.tempMin),
    tempMax: t(o.tempMax),
    windMax: w(o.windMax),
    precipProbMax: pct(o.precipProbMax),
    cloudMin: pct(o.cloudMin),
    cloudMax: pct(o.cloudMax),
    humidityMax: pct(o.humidityMax),
    days: [...new Set(o.days.filter((d) => d >= 0 && d <= 6))].sort(),
    hourStart,
    hourEnd: Math.max(hourStart + 1, clampInt(o.hourEnd, 1, 24)),
    minDuration: clampInt(o.minDuration, 1, 12),
  };
  return RulesSchema.parse(rules);
}

async function parseWithClaude(text: string, units: Units): Promise<ParseResult> {
  // Imported lazily so the SDK is only loaded when the feature is used.
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const client = new Anthropic({ timeout: 30_000, maxRetries: 1 });

  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    // A tiny extraction task: low effort keeps it fast and cheap.
    output_config: { effort: "low", format: betaZodOutputFormat(ClaudeOutput) },
    // If a safety classifier ever declines, the API retries on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Default units: ${units === "imperial" ? "°F and mph" : "°C and km/h"}.\n\n<request>\n${text}\n</request>`,
      },
    ],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`Claude returned no usable output (stop_reason=${response.stop_reason})`);
  }
  const out = response.parsed_output;
  return {
    rules: normalizeClaudeOutput(out),
    name: out.name || null,
    location: out.location,
    source: "claude",
    note: out.note,
  };
}

// ---------------- Keyword fallback ----------------

const DAY_WORDS: Record<string, number> = {
  sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6,
};

/** Best-effort keyword parser. Deliberately simple and predictable. */
export function parseWithKeywords(input: string, units: Units): ParseResult {
  const text = input.toLowerCase();
  const rules: Rules = { ...DEFAULT_RULES, days: [] };

  const tempUnitFor = (unit: string | undefined): "F" | "C" => {
    if (unit?.startsWith("c")) return "C";
    if (unit?.startsWith("f")) return "F";
    return units === "imperial" ? "F" : "C";
  };
  const toC = (n: number, unit: string | undefined) => (tempUnitFor(unit) === "F" ? fToC(n) : n);
  const deg = String.raw`\s*(?:°|degrees?|deg)?\s*(f|c|fahrenheit|celsius)?`;

  const range = text.match(new RegExp(String.raw`(-?\d+)${deg}\s*(?:-|–|to|and)\s*(-?\d+)${deg}`));
  if (range) {
    const unit = range[4] ?? range[2];
    rules.tempMin = toC(Number(range[1]), unit);
    rules.tempMax = toC(Number(range[3]), unit);
  } else {
    const above = text.match(new RegExp(String.raw`(?:above|over|at least|warmer than|more than|>)\s*(-?\d+)${deg}`));
    if (above) rules.tempMin = toC(Number(above[1]), above[2]);
    const below = text.match(new RegExp(String.raw`(?:below|under|at most|cooler than|less than|<)\s*(-?\d+)${deg}`));
    if (below) rules.tempMax = toC(Number(below[1]), below[2]);
  }
  if (rules.tempMin === null && rules.tempMax === null) {
    if (/\bwarm\b/.test(text)) rules.tempMin = 21;
    if (/\bnot too hot\b/.test(text)) rules.tempMax = 29;
    else if (/\bcool\b/.test(text)) rules.tempMax = 16;
  }

  const wind = text.match(/wind(?:s|y)?\s*(?:under|below|less than|<)\s*(\d+)\s*(mph|km\/?h|kph)?/);
  if (wind) {
    const kmh = wind[2] ? wind[2] !== "mph" : units === "metric";
    rules.windMax = kmh ? Number(wind[1]) : mphToKmh(Number(wind[1]));
  } else if (/\b(calm|not windy|no wind|light wind)\b/.test(text)) {
    rules.windMax = 24;
  }

  if (/\b(dry|no rain|not raining|without rain)\b/.test(text)) rules.precipProbMax = 20;
  if (/\bmostly sunny\b/.test(text)) rules.cloudMax = 50;
  else if (/\b(sunny|clear|sunshine|blue sky)\b/.test(text)) rules.cloudMax = 30;
  if (/\b(overcast|cloudy|grey|gray)\b/.test(text) && rules.cloudMax === null) rules.cloudMin = 70;
  if (/\b(not humid|low humidity|not muggy)\b/.test(text)) rules.humidityMax = 60;

  const days = new Set<number>();
  if (/\bweekends?\b/.test(text)) [0, 6].forEach((d) => days.add(d));
  if (/\bweekdays?\b/.test(text)) [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  for (const [word, d] of Object.entries(DAY_WORDS)) {
    if (new RegExp(String.raw`\b${word}s?\b`).test(text)) days.add(d);
  }
  rules.days = [...days].sort();

  if (/\bmornings?\b/.test(text)) [rules.hourStart, rules.hourEnd] = [6, 12];
  else if (/\bafternoons?\b/.test(text)) [rules.hourStart, rules.hourEnd] = [12, 17];
  else if (/\b(evenings?|after work)\b/.test(text)) [rules.hourStart, rules.hourEnd] = [17, 21];

  if (/\b(hike|hiking|beach|picnic|bbq|barbecue)\b/.test(text)) rules.minDuration = 4;
  else if (/\b(run|running|walk|jog)\b/.test(text)) rules.minDuration = 1;

  const loc = input.match(/\bin ([A-Z][a-zA-Z.'-]+(?:[ ,]+[A-Z][a-zA-Z.'-]+)*)/);
  return {
    rules: RulesSchema.parse(rules),
    name: null,
    location: loc ? loc[1].trim() : null,
    source: "keywords",
    note: null,
  };
}

export async function parseDescription(text: string, units: Units): Promise<ParseResult> {
  const trimmed = text.trim().slice(0, 1000);
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      return await parseWithClaude(trimmed, units);
    } catch (err) {
      console.error("Claude parse failed, using keyword parser:", err);
      const result = parseWithKeywords(trimmed, units);
      return { ...result, note: "The AI parser was unavailable, so a simpler keyword parser filled this in." };
    }
  }
  return parseWithKeywords(trimmed, units);
}
