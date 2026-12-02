"use client";

import { useActionState, useState, useTransition } from "react";
import { parseDescriptionAction, saveProfile } from "@/app/actions/profiles";
import { DAY_NAMES, hourLabel, type Units } from "@/lib/rules";
import { mergeParsed, type RuleFormValues } from "@/lib/rules-form";

type Props = {
  units: Units;
  initial: {
    id?: string;
    name: string;
    location: string;
    description: string;
    values: RuleFormValues;
  };
};

const EXAMPLES = [
  "Sunny, 60–75°F and not windy on weekend mornings for a run",
  "Dry evenings after work above 65°F, light wind, for a patio dinner",
  "A clear, cool Saturday or Sunday for a 4 hour hike, under 70% humidity",
];

const HOURS = Array.from({ length: 25 }, (_, h) => h);

export function ProfileForm({ units, initial }: Props) {
  const [values, setValues] = useState<RuleFormValues>(initial.values);
  const [name, setName] = useState(initial.name);
  const [location, setLocation] = useState(initial.location);
  const [description, setDescription] = useState(initial.description);
  const [parseInfo, setParseInfo] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [parsing, startParsing] = useTransition();
  const [state, formAction, saving] = useActionState(saveProfile, undefined);

  const tempUnit = units === "imperial" ? "°F" : "°C";
  const windUnit = units === "imperial" ? "mph" : "km/h";
  const set = <K extends keyof RuleFormValues>(key: K, value: RuleFormValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  // The description text the rules were last filled from. Saving with a newer,
  // un-applied description fills the rules first, so "Sunny" is never silently ignored.
  const [appliedDescription, setAppliedDescription] = useState(initial.description);
  const pendingDescription = description.trim() !== "" && description.trim() !== appliedDescription.trim();

  function fillFromDescription(afterSave = false) {
    startParsing(async () => {
      const result = await parseDescriptionAction(description);
      if (!result.ok) {
        setParseInfo({ kind: "error", text: result.error });
        return;
      }
      // Merge: only take what the description actually mentions; keep anything else you set by hand.
      setValues((current) => mergeParsed(current, result.values));
      setAppliedDescription(description);
      if (result.name && !name) setName(result.name);
      if (result.location && !location) setLocation(result.location);
      const via = result.source === "claude" ? "Filled in by Claude." : "Filled in by the keyword parser.";
      const next = afterSave ? "We updated the rules from your description: check them, then press Save again." : "Check the values below, then save.";
      setParseInfo({ kind: "ok", text: `${via} ${next}${result.note ? ` Note: ${result.note}` : ""}` });
    });
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (pendingDescription) {
      e.preventDefault();
      fillFromDescription(true);
    }
  }

  const numberField = (key: "tempMin" | "tempMax" | "windMax" | "precipProbMax" | "cloudMin" | "cloudMax" | "humidityMax", label: string, unit: string) => (
    <div>
      <label className="label" htmlFor={key}>{label}</label>
      <div className="relative">
        <input
          id={key}
          name={key}
          type="number"
          step="any"
          inputMode="decimal"
          placeholder="any"
          value={values[key]}
          onChange={(e) => set(key, e.target.value)}
          className="input pr-12"
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-slate-400">{unit}</span>
      </div>
    </div>
  );

  return (
    <form action={formAction} onSubmit={onSubmit} className="space-y-6">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}

      <section className="card space-y-3 border-sky-200 bg-sky-50/50">
        <label className="label text-base" htmlFor="description">✍️ Describe your perfect weather</label>
        <textarea
          id="description"
          name="description"
          rows={3}
          maxLength={1000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={EXAMPLES[0]}
          className="input"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary" onClick={() => fillFromDescription()} disabled={parsing || !description.trim()}>
            {parsing ? "Reading…" : "Fill in the rules for me"}
          </button>
          <span className="text-xs text-slate-500">Try:</span>
          {EXAMPLES.slice(1).map((ex) => (
            <button key={ex} type="button" className="chip hover:bg-slate-200" onClick={() => setDescription(ex)}>
              {ex}
            </button>
          ))}
        </div>
        {parseInfo && (
          <p className={`rounded-lg px-3 py-2 text-sm ${parseInfo.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
            {parseInfo.text}
          </p>
        )}
      </section>

      <section className="card grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">Alert name</label>
          <input id="name" name="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Weekend run" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="location">City</label>
          <input id="location" name="location" required value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Saint John, NB" className="input" />
        </div>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">Conditions <span className="text-sm font-normal text-slate-500">(leave blank for “don’t care”)</span></h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {numberField("tempMin", "Min temperature", tempUnit)}
          {numberField("tempMax", "Max temperature", tempUnit)}
          {numberField("windMax", "Max wind", windUnit)}
          {numberField("precipProbMax", "Max rain chance", "%")}
          {numberField("cloudMin", "Min cloud cover", "%")}
          {numberField("cloudMax", "Max cloud cover", "%")}
          {numberField("humidityMax", "Max humidity", "%")}
        </div>
      </section>

      <section className="card space-y-4">
        <h2 className="font-semibold">When</h2>
        <fieldset>
          <legend className="label">Days <span className="font-normal text-slate-500">(none selected = every day)</span></legend>
          <div className="flex flex-wrap gap-2">
            {DAY_NAMES.map((d, i) => {
              const checked = values.days.includes(i);
              return (
                <label key={d} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${checked ? "border-sky-600 bg-sky-600 text-white" : "border-slate-300 bg-white"}`}>
                  <input
                    type="checkbox"
                    name="days"
                    value={i}
                    checked={checked}
                    onChange={() => set("days", checked ? values.days.filter((x) => x !== i) : [...values.days, i].sort())}
                    className="sr-only"
                  />
                  {d}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="hourStart">From</label>
            <select id="hourStart" name="hourStart" value={values.hourStart} onChange={(e) => set("hourStart", Number(e.target.value))} className="input">
              {HOURS.slice(0, 24).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="hourEnd">Until</label>
            <select id="hourEnd" name="hourEnd" value={values.hourEnd} onChange={(e) => set("hourEnd", Number(e.target.value))} className="input">
              {HOURS.slice(1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="minDuration">For at least</label>
            <select id="minDuration" name="minDuration" value={values.minDuration} onChange={(e) => set("minDuration", Number(e.target.value))} className="input">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} hour{n > 1 ? "s" : ""}</option>)}
            </select>
          </div>
        </div>
      </section>

      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <div className="flex gap-3">
        <button className="btn btn-primary px-6" disabled={saving || parsing}>{saving ? "Saving…" : parsing ? "Reading description…" : "Save alert"}</button>
        <a href="/dashboard" className="btn">Cancel</a>
      </div>
    </form>
  );
}
