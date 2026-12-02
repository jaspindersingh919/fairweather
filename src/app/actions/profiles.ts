"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { parseDescription } from "@/lib/nl-parse";
import { formToRules, rulesToForm, type RuleFormValues } from "@/lib/rules-form";
import { requireUser } from "@/lib/session";
import { geocode } from "@/lib/weather";

export type ParseState =
  | { ok: true; values: RuleFormValues; name: string | null; location: string | null; source: string; note: string | null }
  | { ok: false; error: string };

export async function parseDescriptionAction(text: string): Promise<ParseState> {
  const user = await requireUser();
  if (!text.trim()) return { ok: false, error: "Describe the weather you want first." };
  try {
    const result = await parseDescription(text, user.units);
    return {
      ok: true,
      values: rulesToForm(result.rules, user.units),
      name: result.name,
      location: result.location,
      source: result.source,
      note: result.note,
    };
  } catch (err) {
    console.error(err);
    return { ok: false, error: "Couldn't understand that. Try rephrasing, or fill the form in by hand." };
  }
}

export type SaveState = { error?: string } | undefined;

export async function saveProfile(_prev: SaveState, formData: FormData): Promise<SaveState> {
  const user = await requireUser();
  const db = getDb();
  const id = String(formData.get("id") ?? "") || null;
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const locationQuery = String(formData.get("location") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim().slice(0, 1000) || null;

  if (!name) return { error: "Give this alert a name." };
  if (!locationQuery) return { error: "Enter a city." };

  let rules;
  try {
    rules = formToRules(formData, user.units);
  } catch (err) {
    return { error: (err as Error).message };
  }

  let existing: typeof schema.alertProfiles.$inferSelect | undefined;
  if (id) {
    [existing] = await db
      .select()
      .from(schema.alertProfiles)
      .where(and(eq(schema.alertProfiles.id, id), eq(schema.alertProfiles.userId, user.id)));
    if (!existing) return { error: "Alert not found." };
  }

  // Only geocode again when the location text changed.
  let place = existing && existing.locationName === locationQuery
    ? { name: existing.locationName, latitude: existing.latitude, longitude: existing.longitude, timezone: existing.timezone }
    : null;
  if (!place) {
    try {
      place = await geocode(locationQuery);
    } catch {
      return { error: "Couldn't reach the location service. Try again in a moment." };
    }
    if (!place) return { error: `Couldn't find "${locationQuery}". Try "City, Province/State" or "City, Country".` };
  }

  const values = {
    name,
    description,
    rules,
    locationName: place.name,
    latitude: place.latitude,
    longitude: place.longitude,
    timezone: place.timezone,
  };
  if (existing) {
    await db.update(schema.alertProfiles).set(values).where(eq(schema.alertProfiles.id, existing.id));
  } else {
    await db.insert(schema.alertProfiles).values({ ...values, userId: user.id });
  }
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function deleteProfile(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id"));
  await getDb()
    .delete(schema.alertProfiles)
    .where(and(eq(schema.alertProfiles.id, id), eq(schema.alertProfiles.userId, user.id)));
  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function toggleProfile(formData: FormData) {
  const user = await requireUser();
  const id = String(formData.get("id"));
  const active = formData.get("active") === "true";
  await getDb()
    .update(schema.alertProfiles)
    .set({ active })
    .where(and(eq(schema.alertProfiles.id, id), eq(schema.alertProfiles.userId, user.id)));
  revalidatePath("/dashboard");
}
