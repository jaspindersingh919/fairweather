/**
 * Registers the Telegram webhook so the bot forwards messages to the web app.
 * Usage: npm run telegram:webhook  (reads TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, APP_URL)
 */
import { config } from "dotenv";

config({ path: ".env.local" });

async function main() {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret, APP_URL: appUrl } = process.env;
  if (!token || !secret || !appUrl) throw new Error("Set TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET and APP_URL first.");
  if (!appUrl.startsWith("https://")) throw new Error("APP_URL must be your public https:// URL (Telegram can't reach localhost).");
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: `${appUrl.replace(/\/$/, "")}/api/telegram/webhook`,
      secret_token: secret,
      allowed_updates: ["message", "callback_query"],
    }),
  });
  console.log(await res.json());
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
