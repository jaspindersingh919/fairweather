"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireUser } from "@/lib/session";

export async function updatePreferences(formData: FormData) {
  const user = await requireUser();
  await getDb()
    .update(schema.users)
    .set({
      units: formData.get("units") === "metric" ? "metric" : "imperial",
      emailAlerts: formData.get("emailAlerts") === "on",
    })
    .where(eq(schema.users.id, user.id));
  revalidatePath("/", "layout");
}

/** Creates a one-time token and sends the user to t.me/<bot>?start=<token>. */
export async function connectTelegram() {
  const user = await requireUser();
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  if (!bot) throw new Error("Telegram is not configured on this server");
  const token = randomBytes(24).toString("base64url");
  await getDb().update(schema.users).set({ telegramLinkToken: token }).where(eq(schema.users.id, user.id));
  redirect(`https://t.me/${bot}?start=${token}`);
}

export async function disconnectTelegram() {
  const user = await requireUser();
  await getDb()
    .update(schema.users)
    .set({ telegramChatId: null, telegramLinkToken: null })
    .where(eq(schema.users.id, user.id));
  revalidatePath("/settings");
}
