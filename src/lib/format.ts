import { DAY_NAMES, hourLabel } from "./rules";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-05T08:00" + "2026-12-05T11:00" -> "Sat Dec 5, 8am–11am" (location's local time). */
export function formatLocalWindow(start: string, end: string): string {
  const [date, time] = start.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const weekday = DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const endHour = Number(end.split("T")[1].slice(0, 2));
  const endLabel = end.split("T")[0] !== date && endHour === 0 ? "midnight" : hourLabel(endHour);
  return `${weekday} ${MONTHS[m - 1]} ${d}, ${hourLabel(Number(time.slice(0, 2)))}–${endLabel}`;
}

/** Formats a UTC instant in a timezone, matching formatLocalWindow's style. */
export function formatInstantWindow(start: Date, end: Date, timezone: string): string {
  const local = (dt: Date) => {
    const p = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
    }).formatToParts(dt);
    const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
    return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:00`;
  };
  return formatLocalWindow(local(start), local(end));
}
