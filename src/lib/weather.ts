import type { HourForecast } from "./rules";

/** Open-Meteo: free, no API key. https://open-meteo.com */
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";

export type Place = {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
};

export async function geocode(query: string): Promise<Place | null> {
  // "Toronto, Canada" -> search "Toronto", then prefer results matching "Canada".
  const [city, ...rest] = query.split(",").map((s) => s.trim());
  const hint = rest.join(" ").toLowerCase();
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(city)}&count=10&language=en&format=json`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
  const data = (await res.json()) as {
    results?: { name: string; latitude: number; longitude: number; timezone: string; admin1?: string; country?: string; country_code?: string }[];
  };
  const results = data.results ?? [];
  const pick =
    (hint &&
      results.find((r) =>
        [r.admin1, r.country, r.country_code].some((v) => v && (v.toLowerCase() === hint || v.toLowerCase().includes(hint))),
      )) ||
    results[0];
  if (!pick) return null;
  return {
    name: [pick.name, pick.admin1, pick.country].filter(Boolean).join(", "),
    latitude: pick.latitude,
    longitude: pick.longitude,
    timezone: pick.timezone,
  };
}

type OpenMeteoHourly = {
  time: string[];
  temperature_2m: number[];
  wind_speed_10m: number[];
  precipitation_probability: (number | null)[];
  cloud_cover: number[];
  relative_humidity_2m: number[];
};

export function toHours(hourly: OpenMeteoHourly): HourForecast[] {
  return hourly.time.map((time, i) => ({
    time,
    temp: hourly.temperature_2m[i],
    wind: hourly.wind_speed_10m[i],
    precipProb: hourly.precipitation_probability[i] ?? 0,
    cloud: hourly.cloud_cover[i],
    humidity: hourly.relative_humidity_2m[i],
  }));
}

/** Hourly forecast for the next `days` days, in the location's local time, metric units. */
export async function getForecast(latitude: number, longitude: number, days = 3): Promise<HourForecast[]> {
  const params = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    hourly: "temperature_2m,wind_speed_10m,precipitation_probability,cloud_cover,relative_humidity_2m",
    timezone: "auto",
    forecast_days: String(days),
  });
  // Cache for 30 minutes: forecasts don't change faster than that.
  const res = await fetch(`${FORECAST_URL}?${params}`, { next: { revalidate: 1800 } });
  if (!res.ok) throw new Error(`Forecast failed (${res.status})`);
  const data = (await res.json()) as { hourly: OpenMeteoHourly };
  return toHours(data.hourly);
}

/** Current hour in a timezone as "YYYY-MM-DDTHH:00", comparable with forecast times. */
export function localHourNow(timezone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:00`;
}
