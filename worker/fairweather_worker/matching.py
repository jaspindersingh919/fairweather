"""Rule matching. A line-for-line port of src/lib/rules.ts.

shared/fixtures/matching.json is run by both the TypeScript and Python test
suites so the web preview and the alert worker can never disagree.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

Rules = dict[str, Any]
Hour = dict[str, Any]  # {time, temp, wind, precipProb, cloud, humidity}

RELAX = {"temp": 3, "wind": 10, "precip": 15, "cloud": 15, "humidity": 10}


@dataclass
class Window:
    local_date: str
    start: str
    end: str  # exclusive
    hours: list[Hour]
    features: dict[str, float]


def _parse_local(time: str) -> tuple[str, int, int]:
    """'2026-12-05T08:00' -> (date, hour, weekday with 0=Sunday)."""
    d, hm = time.split("T")
    weekday = (date.fromisoformat(d).weekday() + 1) % 7  # Python: Monday=0
    return d, int(hm[:2]), weekday


def relax_rules(r: Rules) -> Rules:
    def lower(v, d, lo):
        return None if v is None else max(lo, v - d)

    def upper(v, d, hi):
        return None if v is None else min(hi, v + d)

    return {
        **r,
        "tempMin": lower(r["tempMin"], RELAX["temp"], -60),
        "tempMax": upper(r["tempMax"], RELAX["temp"], 60),
        "windMax": upper(r["windMax"], RELAX["wind"], 200),
        "precipProbMax": upper(r["precipProbMax"], RELAX["precip"], 100),
        "cloudMin": lower(r["cloudMin"], RELAX["cloud"], 0),
        "cloudMax": upper(r["cloudMax"], RELAX["cloud"], 100),
        "humidityMax": upper(r["humidityMax"], RELAX["humidity"], 100),
    }


def failed_conditions(r: Rules, h: Hour) -> list[str]:
    failed: list[str] = []
    _, hour, weekday = _parse_local(h["time"])
    if r["days"] and weekday not in r["days"]:
        failed.append("day")
    if hour < r["hourStart"] or hour >= r["hourEnd"]:
        failed.append("time")
    checks = [
        ("tempMin", lambda v: h["temp"] < v),
        ("tempMax", lambda v: h["temp"] > v),
        ("windMax", lambda v: h["wind"] > v),
        ("precipProbMax", lambda v: h["precipProb"] > v),
        ("cloudMin", lambda v: h["cloud"] < v),
        ("cloudMax", lambda v: h["cloud"] > v),
        ("humidityMax", lambda v: h["humidity"] > v),
    ]
    for key, fails in checks:
        if r[key] is not None and fails(r[key]):
            failed.append(key)
    return failed


def _round1(x: float) -> float:
    # Match JavaScript's Math.round(x * 10) / 10 (rounds .5 up, unlike Python's round()).
    import math

    return math.floor(x * 10 + 0.5) / 10


def window_features(hours: list[Hour]) -> dict[str, float]:
    _, hour, weekday = _parse_local(hours[0]["time"])
    n = len(hours)
    return {
        "temp": _round1(sum(h["temp"] for h in hours) / n),
        "windMax": _round1(max(h["wind"] for h in hours)),
        "precipProbMax": max(h["precipProb"] for h in hours),
        "cloud": _round1(sum(h["cloud"] for h in hours) / n),
        "humidity": _round1(sum(h["humidity"] for h in hours) / n),
        "startHour": hour,
        "isWeekend": 1 if weekday in (0, 6) else 0,
    }


def _next_hour(time: str) -> str:
    d, hour, _ = _parse_local(time)
    if hour < 23:
        return f"{d}T{hour + 1:02d}:00"
    return f"{(date.fromisoformat(d) + timedelta(days=1)).isoformat()}T00:00"


def find_windows(r: Rules, hours: list[Hour]) -> list[Window]:
    """Best (longest, then earliest) run of consecutive matching hours per local day."""
    runs: list[list[Hour]] = []
    current: list[Hour] = []
    for h in hours:
        ok = not failed_conditions(r, h)
        same_day = bool(current) and _parse_local(current[0]["time"])[0] == _parse_local(h["time"])[0]
        if ok and (not current or same_day):
            current.append(h)
        else:
            if current:
                runs.append(current)
            current = [h] if ok else []
    if current:
        runs.append(current)

    best: dict[str, list[Hour]] = {}
    for run in runs:
        if len(run) < r["minDuration"]:
            continue
        d = _parse_local(run[0]["time"])[0]
        if d not in best or len(run) > len(best[d]):
            best[d] = run

    return [
        Window(
            local_date=d,
            start=run[0]["time"],
            end=_next_hour(run[-1]["time"]),
            hours=run,
            features=window_features(run),
        )
        for d, run in sorted(best.items())
    ]
