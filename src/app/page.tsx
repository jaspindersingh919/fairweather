import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";

const STEPS = [
  {
    icon: "✍️",
    title: "Describe it",
    body: "“Sunny, 60–75°F and not windy on weekend mornings.” AI turns it into rules you can tweak.",
  },
  {
    icon: "🛰️",
    title: "We watch the forecast",
    body: "Every hour, Fairweather checks the next 3 days of hourly forecasts for each of your places.",
  },
  {
    icon: "📬",
    title: "Get a message",
    body: "When a good stretch shows up, you get a Telegram message or email with when and why.",
  },
  {
    icon: "🧠",
    title: "It learns your taste",
    body: "Tap 👍 or 👎. A personal model learns what you actually enjoy and adjusts future alerts.",
  },
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");
  return (
    <div className="space-y-12">
      <section className="pt-8 text-center">
        <p className="chip mb-4">Personal weather alerts</p>
        <h1 className="mx-auto max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">
          Know when the weather is <span className="text-sky-600">your kind of nice</span>.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-slate-600">
          Tell Fairweather what perfect running, hiking or patio weather means to you. It messages you when it&apos;s coming,
          and gets smarter every time you rate an alert.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/signup" className="btn btn-primary px-5 py-2.5">Create a free account</Link>
          <Link href="/login" className="btn px-5 py-2.5">Log in</Link>
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s) => (
          <div key={s.title} className="card">
            <div className="text-2xl" aria-hidden>{s.icon}</div>
            <h2 className="mt-2 font-semibold">{s.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{s.body}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
