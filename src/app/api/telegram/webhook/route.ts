import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { recordFeedback } from "@/lib/feedback";
import { answerCallback, clearButtons, parseUpdate, sendMessage, type TelegramUpdate } from "@/lib/telegram";

function validSecret(header: string | null): boolean {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  if (!expected || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Telegram calls this for every message and button press sent to the bot. */
export async function POST(request: Request) {
  // Telegram echoes the secret we registered with setWebhook, proving the call is genuine.
  if (!validSecret(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return new Response("forbidden", { status: 403 });
  }
  const update = parseUpdate((await request.json()) as TelegramUpdate);
  const db = getDb();

  switch (update.kind) {
    case "link": {
      const rows = await db
        .update(schema.users)
        .set({ telegramChatId: update.chatId, telegramLinkToken: null })
        .where(eq(schema.users.telegramLinkToken, update.token))
        .returning({ id: schema.users.id });
      await sendMessage(
        update.chatId,
        rows.length
          ? "✅ Connected! Fairweather will message you here when the weather matches your alerts."
          : "That link has expired. Open Settings in Fairweather and press “Connect Telegram” again.",
      );
      break;
    }
    case "start":
      await sendMessage(update.chatId, "Hi! To connect this chat, open Settings in Fairweather and press “Connect Telegram”.");
      break;
    case "feedback": {
      const [user] = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.telegramChatId, update.chatId));
      const ok = user ? await recordFeedback(update.alertId, user.id, update.value) : false;
      await answerCallback(update.callbackId, ok ? (update.value === 1 ? "Thanks! 👍 noted" : "Thanks! 👎 noted") : "Alert not found");
      if (ok && update.messageId !== null) await clearButtons(update.chatId, update.messageId);
      break;
    }
  }
  return Response.json({ ok: true });
}
