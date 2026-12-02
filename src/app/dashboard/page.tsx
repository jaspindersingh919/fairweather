import Link from "next/link";
import { Suspense } from "react";
import { desc, eq } from "drizzle-orm";
import { toggleProfile } from "@/app/actions/profiles";
import { getDb, schema } from "@/db";
import type { AlertProfile } from "@/db/schema";
import { formatLocalWindow } from "@/lib/format";
import { describeRules, findWindows, formatTemp, formatWind, type Units } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { getForecast, localHourNow } from "@/lib/weather";

async function Preview({ profile, units }: { profile: AlertProfile; units: Units }) {
  let windows;
  try {
    const now = localHourNow(profile.timezone);
    const hours = (await getForecast(profile.latitude, profile.longitude, 4)).filter((h) => h.time >= now);
    windows = findWindows(profile.rules, hours).slice(0, 3);
  } catch {
    return <p className="text-sm text-amber-700">Couldn&apos;t load the forecast right now.</p>;
  }
  if (windows.length === 0) {
    return <p className="text-sm text-slate-500">No matching weather in the next few days.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {windows.map((w) => (
        <li key={w.start} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
          <span className="font-medium text-emerald-900">{formatLocalWindow(w.start, w.end)}</span>
          <span className="text-emerald-800">
            {formatTemp(w.features.temp, units)} · wind {formatWind(w.features.windMax, units)} · rain {w.features.precipProbMax}% ·
            clouds {Math.round(w.features.cloud)}%
          </span>
        </li>
      ))}
    </ul>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  const profiles = await getDb()
    .select()
    .from(schema.alertProfiles)
    .where(eq(schema.alertProfiles.userId, user.id))
    .orderBy(desc(schema.alertProfiles.createdAt));
  const hasChannel = Boolean(user.telegramChatId) || user.emailAlerts;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Your alerts</h1>
          <p className="text-slate-600">Checked against the forecast every hour.</p>
        </div>
        <Link href="/profiles/new" className="btn btn-primary">+ New alert</Link>
      </div>

      {!user.telegramChatId && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {hasChannel ? "Alerts will arrive by email. " : "You have no way to receive alerts yet. "}
          <Link href="/settings" className="font-medium underline">Connect Telegram</Link> for instant messages with 👍/👎 buttons.
        </div>
      )}

      {profiles.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-4xl" aria-hidden>🌤️</p>
          <p className="mt-2 font-medium">No alerts yet</p>
          <p className="text-sm text-slate-600">Create one to start watching the forecast.</p>
          <Link href="/profiles/new" className="btn btn-primary mt-4">Create your first alert</Link>
        </div>
      ) : (
        <div className="space-y-4">
          {profiles.map((p) => (
            <article key={p.id} className={`card space-y-3 ${p.active ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{p.name}</h2>
                  <p className="text-sm text-slate-500">📍 {p.locationName}</p>
                </div>
                <div className="flex gap-2">
                  <form action={toggleProfile}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="active" value={String(!p.active)} />
                    <button className="btn py-1.5">{p.active ? "Pause" : "Resume"}</button>
                  </form>
                  <Link href={`/profiles/${p.id}`} className="btn py-1.5">Edit</Link>
                </div>
              </div>
              <p className="text-sm text-slate-700">{describeRules(p.rules, user.units)}</p>
              {p.description && <p className="text-sm italic text-slate-500">“{p.description}”</p>}
              <div>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Upcoming matches (by your rules)</h3>
                <Suspense fallback={<p className="text-sm text-slate-400">Checking the forecast…</p>}>
                  <Preview profile={p} units={user.units} />
                </Suspense>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
