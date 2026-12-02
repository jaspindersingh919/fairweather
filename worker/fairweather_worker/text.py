"""Formatting helpers shared by alerts and explanations (mirrors src/lib/rules.ts + format.ts)."""

from __future__ import annotations

import html
import math
from datetime import date

DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

FEATURE_PHRASES = {
    "temp": ("warmer", "cooler"),
    "windMax": ("windier", "calmer"),
    "precipProbMax": ("higher rain chance", "drier"),
    "cloud": ("cloudier", "sunnier"),
    "humidity": ("more humid", "less humid"),
    "startHour": ("later in the day", "earlier in the day"),
    "isWeekend": ("on a weekend", "on a weekday"),
}


def _js_round(x: float) -> int:
    return math.floor(x + 0.5)


def fmt_temp(c: float, units: str) -> str:
    return f"{_js_round(c * 9 / 5 + 32)}°F" if units == "imperial" else f"{_js_round(c)}°C"


def fmt_wind(kmh: float, units: str) -> str:
    return f"{_js_round(kmh / 1.609344)} mph" if units == "imperial" else f"{_js_round(kmh)} km/h"


def hour_label(h: int) -> str:
    if h in (0, 24):
        return "12am"
    if h == 12:
        return "12pm"
    return f"{h}am" if h < 12 else f"{h - 12}pm"


def format_local_window(start: str, end: str) -> str:
    d, t = start.split("T")
    day = date.fromisoformat(d)
    weekday = DAY_NAMES[(day.weekday() + 1) % 7]
    end_hour = int(end.split("T")[1][:2])
    end_label = "midnight" if end.split("T")[0] != d and end_hour == 0 else hour_label(end_hour)
    return f"{weekday} {MONTHS[day.month - 1]} {day.day}, {hour_label(int(t[:2]))}–{end_label}"


def conditions_line(f: dict[str, float], units: str) -> str:
    return (
        f"{fmt_temp(f['temp'], units)} · wind {fmt_wind(f['windMax'], units)} · "
        f"rain {int(f['precipProbMax'])}% · clouds {_js_round(f['cloud'])}%"
    )


def esc(s: str) -> str:
    return html.escape(s, quote=True)
