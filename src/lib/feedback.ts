import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

/** Records 👍/👎 on an alert owned by `userId`. Returns false if not found. */
export async function recordFeedback(alertId: string, userId: string, value: 1 | -1): Promise<boolean> {
  const rows = await getDb()
    .update(schema.alerts)
    .set({ feedback: value, feedbackAt: new Date() })
    .where(and(eq(schema.alerts.id, alertId), eq(schema.alerts.userId, userId)))
    .returning({ id: schema.alerts.id });
  return rows.length > 0;
}
