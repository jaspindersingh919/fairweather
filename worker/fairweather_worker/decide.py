"""Pure decision logic: given a forecast, rules and (maybe) a model, which alerts to send?

Kept free of I/O so it can be unit-tested with fixed forecasts.
"""

from __future__ import annotations

from dataclasses import dataclass

from .matching import Hour, Rules, Window, find_windows, relax_rules
from .model import THRESHOLD, ModelParams, contributions, predict_proba
from .text import FEATURE_PHRASES, fmt_temp, fmt_wind

# Only alert about stretches starting within this many hours (forecasts further out are shakier).
LOOKAHEAD_HOURS = 36
# Don't send messages in the middle of the night (location's local time).
SEND_FROM_HOUR, SEND_UNTIL_HOUR = 7, 22


@dataclass
class Candidate:
    window: Window
    rule_match: bool
    probability: float | None
    mode: str  # "rules" | "model"
    reasons: list[str]


def _hours_between(a: str, b: str) -> float:
    from datetime import datetime

    return (datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds() / 3600


def in_quiet_hours(local_now: str) -> bool:
    hour = int(local_now[11:13])
    return not (SEND_FROM_HOUR <= hour < SEND_UNTIL_HOUR)


def rule_reasons(w: Window, units: str) -> list[str]:
    f = w.features
    return [
        f"matches all your rules ({fmt_temp(f['temp'], units)}, wind {fmt_wind(f['windMax'], units)}, "
        f"{int(f['precipProbMax'])}% rain chance)"
    ]


def model_reasons(params: ModelParams, w: Window, rule_match: bool) -> list[str]:
    contrib = contributions(params, w.features)
    top = sorted(contrib.items(), key=lambda kv: -abs(kv[1]))[:2]
    reasons = ["matches your rules" if rule_match else "just outside your rules, but similar to alerts you liked"]
    for name, value in top:
        if abs(value) < 0.15:
            continue
        up, down = FEATURE_PHRASES[name]
        phrase = up if (w.features[name] - params.means[params.feature_names.index(name)]) >= 0 else down
        reasons.append(f"{phrase} {'(you like that)' if value > 0 else '(you tend to dislike that)'}")
    return reasons


def choose_alerts(
    rules: Rules,
    hours: list[Hour],
    local_now: str,
    units: str,
    model: ModelParams | None,
) -> list[Candidate]:
    """Returns at most one candidate per local day, in date order."""
    upcoming = [h for h in hours if h["time"] >= local_now]
    soon = lambda w: _hours_between(local_now, w.start) <= LOOKAHEAD_HOURS  # noqa: E731

    strict = {w.local_date: w for w in find_windows(rules, upcoming) if soon(w)}
    if model is None:
        return [Candidate(w, True, None, "rules", rule_reasons(w, units)) for w in strict.values()]

    # With a model: also consider near misses, and let the model veto strict matches you'd dislike.
    relaxed = {w.local_date: w for w in find_windows(relax_rules(rules), upcoming) if soon(w)}
    out: list[Candidate] = []
    for day in sorted(set(strict) | set(relaxed)):
        rule_match = day in strict
        w = strict[day] if rule_match else relaxed[day]
        p = predict_proba(model, w.features)
        if p >= THRESHOLD:
            out.append(Candidate(w, rule_match, p, "model", model_reasons(model, w, rule_match)))
    return out
