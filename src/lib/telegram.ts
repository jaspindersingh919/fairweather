/** Minimal Telegram Bot API client + update parsing (no SDK needed). */

const API = "https://api.telegram.org";

async function call(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error(`Telegram ${method} failed: ${res.status} ${await res.text()}`);
  return res.ok;
}

export const sendMessage = (chatId: string | number, text: string) =>
  call("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", link_preview_options: { is_disabled: true } });

export const answerCallback = (callbackQueryId: string, text: string) =>
  call("answerCallbackQuery", { callback_query_id: callbackQueryId, text });

export const clearButtons = (chatId: string | number, messageId: number) =>
  call("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });

export type TelegramUpdate = {
  message?: { chat: { id: number }; text?: string };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number }; message_id: number } };
};

export type ParsedUpdate =
  | { kind: "link"; chatId: string; token: string }
  | { kind: "start"; chatId: string }
  | { kind: "feedback"; chatId: string; callbackId: string; messageId: number | null; alertId: string; value: 1 | -1 }
  | { kind: "ignore" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pure function: turns a raw webhook update into something we can act on. */
export function parseUpdate(update: TelegramUpdate): ParsedUpdate {
  const cb = update.callback_query;
  if (cb?.data && cb.message) {
    const [tag, alertId, value] = cb.data.split(":");
    if (tag === "fb" && UUID.test(alertId ?? "") && (value === "1" || value === "-1")) {
      return {
        kind: "feedback",
        chatId: String(cb.message.chat.id),
        callbackId: cb.id,
        messageId: cb.message.message_id ?? null,
        alertId,
        value: value === "1" ? 1 : -1,
      };
    }
    return { kind: "ignore" };
  }
  const msg = update.message;
  if (msg?.text?.startsWith("/start")) {
    const token = msg.text.split(/\s+/)[1];
    const chatId = String(msg.chat.id);
    return token && /^[A-Za-z0-9_-]{16,64}$/.test(token) ? { kind: "link", chatId, token } : { kind: "start", chatId };
  }
  return { kind: "ignore" };
}
