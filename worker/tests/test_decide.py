from fairweather_worker.decide import choose_alerts, in_quiet_hours
from fairweather_worker.model import FEATURES, ModelParams
from fairweather_worker.notify import build_message

RULES = {
    "tempMin": 15,
    "tempMax": 25,
    "windMax": None,
    "precipProbMax": None,
    "cloudMin": None,
    "cloudMax": None,
    "humidityMax": None,
    "days": [],
    "hourStart": 8,
    "hourEnd": 20,
    "minDuration": 2,
}


def day(date, temps):
    """Hourly forecast for 08:00.. with the given temperatures."""
    return [
        {"time": f"{date}T{8 + i:02d}:00", "temp": t, "wind": 5, "precipProb": 0, "cloud": 20, "humidity": 50}
        for i, t in enumerate(temps)
    ]


def warm_lover() -> ModelParams:
    """Hand-built model: only temperature matters, warmer is better."""
    coef = [2.0 if f == "temp" else 0.0 for f in FEATURES]
    return ModelParams(FEATURES, coef, 0.0, [16.0] + [0.0] * 6, [2.0] + [1.0] * 6, 10, None)


def test_rules_only_mode_alerts_strict_matches():
    hours = day("2026-12-05", [10, 16, 18, 19, 12])
    out = choose_alerts(RULES, hours, "2026-12-05T07:00", "imperial", None)
    assert len(out) == 1
    c = out[0]
    assert (c.window.start, c.window.end, c.rule_match, c.probability, c.mode) == (
        "2026-12-05T09:00",
        "2026-12-05T12:00",
        True,
        None,
        "rules",
    )
    assert "matches all your rules" in c.reasons[0]


def test_ignores_past_hours_and_far_future():
    hours = day("2026-12-05", [16, 17, 18]) + day("2026-12-08", [16, 17, 18])
    # At 09:00 only 09-10 remain today (still 2h); Dec 8 is beyond the 36h lookahead.
    out = choose_alerts(RULES, hours, "2026-12-05T09:00", "metric", None)
    assert [c.window.start for c in out] == ["2026-12-05T09:00"]


def test_model_can_promote_near_miss_and_veto_match():
    model = warm_lover()
    # Dec 5: 26-27°C is just above tempMax 25 -> near miss, but this user loves warmth.
    # Dec 6: 15°C strictly matches but is cold for this user -> vetoed.
    hours = day("2026-12-05", [26, 27, 27]) + day("2026-12-06", [15, 15, 15])
    out = choose_alerts(RULES, hours, "2026-12-05T07:00", "metric", model)
    assert len(out) == 1
    c = out[0]
    assert c.window.local_date == "2026-12-05" and not c.rule_match and c.mode == "model"
    assert c.probability > 0.9
    assert any("warmer" in r for r in c.reasons)


def test_quiet_hours():
    assert in_quiet_hours("2026-12-05T03:00")
    assert not in_quiet_hours("2026-12-05T07:00")
    assert in_quiet_hours("2026-12-05T22:00")


def test_message_escapes_user_text():
    msg = build_message(
        {
            "profile_name": "<b>Run</b>",
            "location": "Chicago",
            "start": "2026-12-05T09:00",
            "end": "2026-12-05T12:00",
            "features": {"temp": 17, "windMax": 8, "precipProbMax": 0, "cloud": 20},
            "probability": None,
            "reasons": ["matches"],
            "feedback_token": "tok",
        },
        "imperial",
        "https://example.com/",
    )
    assert "&lt;b&gt;Run&lt;/b&gt;" in msg["telegram_html"]
    assert "Sat Dec 5, 9am–12pm" in msg["telegram_html"]
    assert "63°F" in msg["telegram_html"]
    assert "https://example.com/feedback/tok?v=1" in msg["email_html"]
