import { connectTelegram, disconnectTelegram, updatePreferences } from "@/app/actions/settings";
import { requireUser } from "@/lib/session";

export default async function SettingsPage() {
  const user = await requireUser();
  const telegramConfigured = Boolean(process.env.TELEGRAM_BOT_USERNAME);

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold">Settings</h1>

      <section className="card space-y-3">
        <h2 className="font-semibold">📱 Telegram</h2>
        {user.telegramChatId ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-emerald-700">Connected. Alerts arrive as Telegram messages with 👍/👎 buttons.</p>
            <form action={disconnectTelegram}><button className="btn btn-danger">Disconnect</button></form>
          </div>
        ) : telegramConfigured ? (
          <>
            <p className="text-sm text-slate-600">
              Press the button, then press <strong>Start</strong> in Telegram. This links the chat to your account (the link works once).
            </p>
            <form action={connectTelegram}><button className="btn btn-primary">Connect Telegram</button></form>
          </>
        ) : (
          <p className="text-sm text-slate-500">Telegram isn&apos;t configured on this server.</p>
        )}
      </section>

      <form action={updatePreferences} className="card space-y-4">
        <h2 className="font-semibold">Preferences</h2>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="emailAlerts" defaultChecked={user.emailAlerts} className="mt-1" />
          <span>
            Email alerts to <strong>{user.email}</strong>
            <span className="block text-xs text-slate-500">On the free email plan, the demo server can only email its owner&apos;s address.</span>
          </span>
        </label>
        <fieldset>
          <legend className="label">Units</legend>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="units" value="imperial" defaultChecked={user.units === "imperial"} /> °F, mph</label>
            <label className="flex items-center gap-2"><input type="radio" name="units" value="metric" defaultChecked={user.units === "metric"} /> °C, km/h</label>
          </div>
        </fieldset>
        <button className="btn btn-primary">Save preferences</button>
      </form>
    </div>
  );
}
