import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { rateAlertByToken } from "@/app/actions/alerts";
import { getDb, schema } from "@/db";
import { formatInstantWindow } from "@/lib/format";

/**
 * Landing page for 👍/👎 links in alert emails. Recording happens on a button
 * press (POST), not on page load, because email scanners pre-fetch links.
 */
export default async function FeedbackPage({ params, searchParams }: PageProps<"/feedback/[token]">) {
  const { token } = await params;
  const { v } = await searchParams;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) notFound();

  const [row] = await getDb()
    .select({ alert: schema.alerts, profile: schema.alertProfiles })
    .from(schema.alerts)
    .innerJoin(schema.alertProfiles, eq(schema.alerts.profileId, schema.alertProfiles.id))
    .where(eq(schema.alerts.feedbackToken, token));
  if (!row) notFound();
  const { alert, profile } = row;
  const suggested = v === "-1" ? "-1" : "1";

  return (
    <div className="mx-auto max-w-md space-y-4 text-center">
      <h1 className="text-2xl font-bold">How was this alert?</h1>
      <div className="card text-left">
        <p className="font-semibold">{profile.name}</p>
        <p className="text-sm text-slate-600">{formatInstantWindow(alert.windowStart, alert.windowEnd, profile.timezone)} · {profile.locationName}</p>
      </div>
      {alert.feedback !== null ? (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800">
          Thanks! Recorded {alert.feedback === 1 ? "👍" : "👎"}. You can change it below.
        </p>
      ) : null}
      <form action={rateAlertByToken} className="flex justify-center gap-3">
        <input type="hidden" name="token" value={token} />
        <button name="value" value="1" className={`btn px-6 text-lg ${suggested === "1" ? "btn-primary" : ""}`}>👍 Good call</button>
        <button name="value" value="-1" className={`btn px-6 text-lg ${suggested === "-1" ? "btn-primary" : ""}`}>👎 Not for me</button>
      </form>
    </div>
  );
}
