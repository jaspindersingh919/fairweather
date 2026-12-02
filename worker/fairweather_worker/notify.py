"""Telegram + email (Resend) delivery."""

from __future__ import annotations

import logging
import os

import httpx

from .text import conditions_line, esc, format_local_window

log = logging.getLogger(__name__)


def build_message(alert: dict, units: str, app_url: str) -> dict:
    """Returns {'title', 'telegram_html', 'email_html', 'email_text'} for one alert."""
    when = format_local_window(alert["start"], alert["end"])
    cond = conditions_line(alert["features"], units)
    if alert["probability"] is not None:
        badge = f"🧠 {round(alert['probability'] * 100)}% match, based on your ratings"
    else:
        badge = "✅ Matches your rules"
    why = "; ".join(alert["reasons"])
    title = f"{alert['profile_name']}: {when}"
    fb = f"{app_url.rstrip('/')}/feedback/{alert['feedback_token']}"

    telegram_html = (
        f"⛅ <b>{esc(alert['profile_name'])}</b> · {esc(alert['location'])}\n"
        f"<b>{esc(when)}</b>\n{esc(cond)}\n{esc(badge)}\n<i>Why: {esc(why)}</i>"
    )
    email_html = f"""
<div style="font-family:system-ui,sans-serif;max-width:520px">
  <h2 style="margin:0 0 4px">⛅ {esc(alert["profile_name"])}</h2>
  <p style="margin:0;color:#475569">{esc(alert["location"])}</p>
  <p style="font-size:18px;margin:16px 0 4px"><b>{esc(when)}</b></p>
  <p style="margin:0">{esc(cond)}</p>
  <p style="margin:8px 0">{esc(badge)}</p>
  <p style="margin:8px 0;color:#64748b;font-size:13px">Why: {esc(why)}</p>
  <p style="margin:20px 0 8px">Was this a good call? Your answer trains your personal model.</p>
  <a href="{esc(fb)}?v=1" style="padding:8px 16px;background:#0284c7;color:#fff;border-radius:8px;text-decoration:none">👍 Good call</a>
  &nbsp;
  <a href="{esc(fb)}?v=-1" style="padding:8px 16px;border:1px solid #cbd5e1;color:#334155;border-radius:8px;text-decoration:none">👎 Not for me</a>
</div>"""
    email_text = f"{alert['profile_name']} ({alert['location']})\n{when}\n{cond}\n{badge}\nWhy: {why}\n\nRate it: {fb}"
    return {"title": title, "telegram_html": telegram_html, "email_html": email_html, "email_text": email_text}


def send_telegram(client: httpx.Client, chat_id: str, html: str, alert_id: str) -> bool:
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if not token:
        return False
    res = client.post(
        f"https://api.telegram.org/bot{token}/sendMessage",
        json={
            "chat_id": chat_id,
            "text": html,
            "parse_mode": "HTML",
            "reply_markup": {
                "inline_keyboard": [
                    [
                        {"text": "👍 Good call", "callback_data": f"fb:{alert_id}:1"},
                        {"text": "👎 Not for me", "callback_data": f"fb:{alert_id}:-1"},
                    ]
                ]
            },
        },
        timeout=20,
    )
    if res.status_code != 200:
        log.warning("Telegram send failed: %s %s", res.status_code, res.text[:200])
    return res.status_code == 200


def send_email(client: httpx.Client, to: str, subject: str, html: str, text: str) -> bool:
    key = os.environ.get("RESEND_API_KEY")
    if not key:
        return False
    res = client.post(
        "https://api.resend.com/emails",
        headers={"Authorization": f"Bearer {key}"},
        json={
            "from": os.environ.get("EMAIL_FROM") or "Fairweather <onboarding@resend.dev>",
            "to": [to],
            "subject": f"⛅ {subject}",
            "html": html,
            "text": text,
        },
        timeout=20,
    )
    if res.status_code >= 300:
        log.warning("Email send failed: %s %s", res.status_code, res.text[:200])
    return res.status_code < 300
