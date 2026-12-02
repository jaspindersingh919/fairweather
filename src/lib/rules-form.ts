import { RulesSchema, cToF, fToC, kmhToMph, mphToKmh, type Rules, type Units } from "./rules";

/** Rule values as shown in the form, in the user's display units. */
export type RuleFormValues = {
  tempMin: string;
  tempMax: string;
  windMax: string;
  precipProbMax: string;
  cloudMin: string;
  cloudMax: string;
  humidityMax: string;
  days: number[];
  hourStart: number;
  hourEnd: number;
  minDuration: number;
};

const str = (v: number | null, conv: (n: number) => number = (n) => Math.round(n)) => (v === null ? "" : String(conv(v)));

export function rulesToForm(r: Rules, units: Units): RuleFormValues {
  const imperial = units === "imperial";
  return {
    tempMin: str(r.tempMin, imperial ? cToF : Math.round),
    tempMax: str(r.tempMax, imperial ? cToF : Math.round),
    windMax: str(r.windMax, imperial ? kmhToMph : Math.round),
    precipProbMax: str(r.precipProbMax),
    cloudMin: str(r.cloudMin),
    cloudMax: str(r.cloudMax),
    humidityMax: str(r.humidityMax),
    days: r.days,
    hourStart: r.hourStart,
    hourEnd: r.hourEnd,
    minDuration: r.minDuration,
  };
}

function num(fd: FormData, key: string): number | null {
  const raw = String(fd.get(key) ?? "").trim();
  if (raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`"${key}" must be a number`);
  return n;
}

/** Parses form fields (display units) into validated canonical rules. Throws on invalid input. */
export function formToRules(fd: FormData, units: Units): Rules {
  const imperial = units === "imperial";
  const t = (v: number | null) => (v === null ? null : imperial ? fToC(v) : v);
  const w = (v: number | null) => (v === null ? null : imperial ? mphToKmh(v) : v);
  const rules = {
    tempMin: t(num(fd, "tempMin")),
    tempMax: t(num(fd, "tempMax")),
    windMax: w(num(fd, "windMax")),
    precipProbMax: num(fd, "precipProbMax"),
    cloudMin: num(fd, "cloudMin"),
    cloudMax: num(fd, "cloudMax"),
    humidityMax: num(fd, "humidityMax"),
    days: fd.getAll("days").map(Number).sort(),
    hourStart: num(fd, "hourStart") ?? 7,
    hourEnd: num(fd, "hourEnd") ?? 21,
    minDuration: num(fd, "minDuration") ?? 2,
  };
  const parsed = RulesSchema.safeParse(rules);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`${issue.path.join(".")}: ${issue.message}`);
  }
  const r = parsed.data;
  if (r.hourEnd <= r.hourStart) throw new Error("The end time must be after the start time");
  if (r.tempMin !== null && r.tempMax !== null && r.tempMin > r.tempMax)
    throw new Error("Minimum temperature is above the maximum");
  if (r.cloudMin !== null && r.cloudMax !== null && r.cloudMin > r.cloudMax)
    throw new Error("Minimum cloud cover is above the maximum");
  return r;
}

const FORM_DEFAULTS = { hourStart: 7, hourEnd: 21, minDuration: 2 };

/**
 * Merges rules parsed from a description into what's already in the form:
 * a parsed value wins only if the description actually mentioned it
 * (non-empty condition, non-empty days, non-default hours/duration).
 */
export function mergeParsed(current: RuleFormValues, parsed: RuleFormValues): RuleFormValues {
  const out = { ...current };
  for (const key of ["tempMin", "tempMax", "windMax", "precipProbMax", "cloudMin", "cloudMax", "humidityMax"] as const) {
    if (parsed[key] !== "") out[key] = parsed[key];
  }
  if (parsed.days.length) out.days = parsed.days;
  if (parsed.hourStart !== FORM_DEFAULTS.hourStart || parsed.hourEnd !== FORM_DEFAULTS.hourEnd) {
    out.hourStart = parsed.hourStart;
    out.hourEnd = parsed.hourEnd;
  }
  if (parsed.minDuration !== FORM_DEFAULTS.minDuration) out.minDuration = parsed.minDuration;
  return out;
}
