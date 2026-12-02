"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { recordFeedback } from "@/lib/feedback";
import { requireUser } from "@/lib/session";

export async function rateAlert(formData: FormData) {
  const user = await requireUser();
  const value = formData.get("value") === "1" ? 1 : -1;
  await recordFeedback(String(formData.get("id")), user.id, value);
  revalidatePath("/alerts");
}

/** Email links land on /feedback/[token]: the secret token identifies the alert without a login. */
export async function rateAlertByToken(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  if (token.length < 20) return;
  const value = formData.get("value") === "1" ? 1 : -1;
  await getDb()
    .update(schema.alerts)
    .set({ feedback: value, feedbackAt: new Date() })
    .where(eq(schema.alerts.feedbackToken, token));
  revalidatePath(`/feedback/${token}`);
}
