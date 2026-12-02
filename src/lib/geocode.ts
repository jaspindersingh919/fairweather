/**
 * Turning what people type ("Saint John, NB", "portland maine", "Paris") into one place.
 * Pure helpers here; the network call lives in weather.ts.
 */

export type GeoResult = {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
  admin1?: string;
  country?: string;
  country_code?: string;
  population?: number;
};

const REGION_ABBREVIATIONS: Record<string, string> = {
  // Canada
  ab: "alberta", bc: "british columbia", mb: "manitoba", nb: "new brunswick", nl: "newfoundland and labrador",
  ns: "nova scotia", nt: "northwest territories", nu: "nunavut", on: "ontario", pe: "prince edward island",
  pei: "prince edward island", qc: "quebec", sk: "saskatchewan", yt: "yukon",
  // United States
  al: "alabama", ak: "alaska", az: "arizona", ar: "arkansas", ca: "california", co: "colorado", ct: "connecticut",
  de: "delaware", dc: "district of columbia", fl: "florida", ga: "georgia", hi: "hawaii", id: "idaho", il: "illinois",
  in: "indiana", ia: "iowa", ks: "kansas", ky: "kentucky", la: "louisiana", me: "maine", md: "maryland",
  ma: "massachusetts", mi: "michigan", mn: "minnesota", ms: "mississippi", mo: "missouri", mt: "montana",
  ne: "nebraska", nv: "nevada", nh: "new hampshire", nj: "new jersey", nm: "new mexico", ny: "new york",
  nc: "north carolina", nd: "north dakota", oh: "ohio", ok: "oklahoma", or: "oregon", pa: "pennsylvania",
  ri: "rhode island", sc: "south carolina", sd: "south dakota", tn: "tennessee", tx: "texas", ut: "utah",
  vt: "vermont", va: "virginia", wa: "washington", wv: "west virginia", wi: "wisconsin", wy: "wyoming",
};

const COUNTRY_ALIASES: Record<string, string> = {
  usa: "us", "united states of america": "us", america: "us", uk: "gb", england: "gb", britain: "gb",
};

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();

/** Does one hint part ("nb", "canada", "new brunswick", "us") describe this result? */
function matchesPart(r: GeoResult, rawPart: string): boolean {
  const part = norm(rawPart);
  if (!part) return true;
  const admin = norm(r.admin1 ?? "");
  const country = norm(r.country ?? "");
  const code = norm(r.country_code ?? "");
  const candidates = new Set([part]);
  if (REGION_ABBREVIATIONS[part]) candidates.add(REGION_ABBREVIATIONS[part]);
  if (COUNTRY_ALIASES[part]) candidates.add(COUNTRY_ALIASES[part]);
  for (const c of candidates) {
    if (c === code) return true;
    if (admin && (admin === c || (c.length >= 3 && admin.startsWith(c)))) return true;
    if (country && (country === c || (c.length >= 3 && country.startsWith(c)))) return true;
  }
  return false;
}

/**
 * Picks the best result for a hint like "NB" or "New Brunswick, Canada".
 * With a hint, only matching results count (null if none match: better than guessing).
 * Ties go to the most populous place.
 */
export function pickPlace(results: GeoResult[], hint: string): GeoResult | null {
  const parts = hint.split(",").map((p) => p.trim()).filter(Boolean);
  const matching = parts.length ? results.filter((r) => parts.every((p) => matchesPart(r, p))) : results;
  if (!matching.length) return null;
  return [...matching].sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0];
}

/**
 * Ways to split a query into (city, region hint), most likely first.
 * "Saint John, NB" -> [["Saint John", "NB"]]
 * "saint john nb"  -> [["saint john nb", ""], ["saint john", "nb"], ["saint", "john nb"]]
 */
export function splitQuery(query: string): [string, string][] {
  const q = query.replace(/\s+/g, " ").trim();
  if (!q) return [];
  if (q.includes(",")) {
    const [city, ...rest] = q.split(",");
    return [[city.trim(), rest.join(",").trim()]];
  }
  const words = q.split(" ");
  const out: [string, string][] = [[q, ""]];
  for (let i = words.length - 1; i >= 1 && out.length < 3; i--) {
    out.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
  }
  return out;
}

export function placeLabel(r: GeoResult): string {
  return [r.name, r.admin1, r.country].filter(Boolean).join(", ");
}
