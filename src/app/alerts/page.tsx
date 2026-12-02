import { desc, eq } from "drizzle-orm";
import { rateAlert } from "@/app/actions/alerts";
import { getDb, schema } from "@/db";
import type { UserModel } from "@/db/schema";
import { formatInstantWindow } from "@/lib/format";
import { formatTemp, formatWind } from "@/lib/rules";
import { requireUser } from "@/lib/session";

/** Each label describes "more of this feature"; the bar colour says whether that helps or hurts. */
const FEATURE_LABELS: Record<string, string> = {
  temp: "Warmer",
  windMax: "Windier",
  precipProbMax: "Higher rain chance",
  cloud: "Cloudier",
  humidity: "More humid",
  startHour: "Later in the day",
  isWeekend: "Weekend",
};

/** Minimum ratings (with at least one 👍 and one 👎) before the worker trains a model. */
const MIN_LABELS = 6;

function ModelCard({ model, labelled }: { model: UserModel | undefined; labelled: number }) {
  if (!model) {
    return (
      <section className="card">
        <h2 className="font-semibold">🧠 Your personal model</h2>
        <p className="mt-1 text-sm text-slate-600">
          Rate alerts with 👍/👎. After {MIN_LABELS} ratings (including at least one of each), Fairweather trains a model
          nightly that learns what <em>you</em> consider nice, and starts using it to decide which alerts to send.
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-sky-500" style={{ width: `${Math.min(100, (labelled / MIN_LABELS) * 100)}%` }} />
        </div>
        <p className="mt-1 text-xs text-slate-500">{Math.min(labelled, MIN_LABELS)} / {MIN_LABELS} ratings</p>
      </section>
    );
  }
  const weights = model.featureNames
    .map((name, i) => ({ name, w: model.coefficients[i] }))
    .sort((a, b) => Math.abs(b.w) - Math.abs(a.w));
  const maxAbs = Math.max(...weights.map((x) => Math.abs(x.w)), 1e-6);
  return (
    <section className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">🧠 What your model has learned</h2>
        <p className="text-xs text-slate-500">
          Trained on {model.nSamples} ratings
          {model.cvAccuracy !== null && ` · ${Math.round(model.cvAccuracy * 100)}% cross-validated accuracy`} · updated{" "}
          {model.trainedAt.toISOString().slice(0, 10)}
        </p>
      </div>
      <p className="mt-1 text-sm text-slate-600">Longer bars matter more. Green means you tend to like more of it, red means you tend to dislike it.</p>
      <ul className="mt-3 space-y-1.5">
        {weights.map(({ name, w }) => {
          return (
            <li key={name} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="text-slate-700">{FEATURE_LABELS[name] ?? name}</span>
              <div className="h-2.5 rounded-full bg-slate-100">
                <div
                  className={`h-full rounded-full ${w >= 0 ? "bg-emerald-500" : "bg-rose-400"}`}
                  style={{ width: `${(Math.abs(w) / maxAbs) * 100}%` }}
                />
              </div>
              <span aria-label={w >= 0 ? "you like this" : "you dislike this"}>{w >= 0 ? "👍" : "👎"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default async function AlertsPage() {
  const user = await requireUser();
  const db = getDb();
  const rows = await db
    .select({ alert: schema.alerts, profile: schema.alertProfiles })
    .from(schema.alerts)
    .innerJoin(schema.alertProfiles, eq(schema.alerts.profileId, schema.alertProfiles.id))
    .where(eq(schema.alerts.userId, user.id))
    .orderBy(desc(schema.alerts.createdAt))
    .limit(100);
  const [model] = await db.select().from(schema.userModels).where(eq(schema.userModels.userId, user.id));
  const labelled = rows.filter((r) => r.alert.feedback !== null).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Alert history</h1>
        <p className="text-slate-600">Rate each alert so Fairweather learns what you like.</p>
      </div>
      <ModelCard model={model} labelled={labelled} />
      {rows.length === 0 ? (
        <p className="card text-center text-sm text-slate-500">No alerts sent yet. They&apos;ll show up here.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ alert: a, profile: p }) => (
            <li key={a.id} className="card space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{p.name} <span className="font-normal text-slate-500">· {p.locationName}</span></p>
                  <p className="text-sm text-slate-700">{formatInstantWindow(a.windowStart, a.windowEnd, p.timezone)}</p>
                </div>
                <div className="flex items-center gap-2">
                  {a.modelProbability !== null && (
                    <span className="chip" title="Model's estimate that you'll like this">🧠 {Math.round(a.modelProbability * 100)}% match</span>
                  )}
                  {!a.ruleMatch && <span className="chip bg-violet-100 text-violet-800">near miss</span>}
                </div>
              </div>
              <p className="text-sm text-slate-600">
                {formatTemp(a.features.temp, user.units)} · wind {formatWind(a.features.windMax, user.units)} · rain{" "}
                {a.features.precipProbMax}% · clouds {Math.round(a.features.cloud)}% · humidity {Math.round(a.features.humidity)}%
              </p>
              {a.explanation.reasons.length > 0 && (
                <p className="text-xs text-slate-500">Why: {a.explanation.reasons.join("; ")}</p>
              )}
              <form action={rateAlert} className="flex items-center gap-2 pt-1">
                <input type="hidden" name="id" value={a.id} />
                <span className="text-sm text-slate-600">Good call?</span>
                <button name="value" value="1" className={`btn py-1 ${a.feedback === 1 ? "border-emerald-500 bg-emerald-50" : ""}`} aria-pressed={a.feedback === 1}>👍</button>
                <button name="value" value="-1" className={`btn py-1 ${a.feedback === -1 ? "border-rose-400 bg-rose-50" : ""}`} aria-pressed={a.feedback === -1}>👎</button>
                <span className="ml-auto text-xs text-slate-400">via {a.channels.length ? a.channels.join(", ") : "web only"}</span>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
