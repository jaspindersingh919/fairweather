import json
from pathlib import Path

import pytest

from fairweather_worker.matching import find_windows, relax_rules

FIXTURES = json.loads(
    (Path(__file__).resolve().parents[2] / "shared" / "fixtures" / "matching.json").read_text("utf-8")
)


def to_hour(row):
    time, temp, wind, precip, cloud, humidity = row
    return {"time": time, "temp": temp, "wind": wind, "precipProb": precip, "cloud": cloud, "humidity": humidity}


@pytest.mark.parametrize("case", FIXTURES["cases"], ids=lambda c: c["name"])
def test_shared_fixtures(case):
    rules = {**FIXTURES["defaults"], **case["rules"]}
    windows = find_windows(rules, [to_hour(h) for h in case["hours"]])
    assert [(w.local_date, w.start, w.end) for w in windows] == [
        (e["localDate"], e["start"], e["end"]) for e in case["expected"]
    ]
    for w, e in zip(windows, case["expected"]):
        if "features" in e:
            assert w.features == e["features"]


def test_relax_rules_clamps_to_valid_ranges():
    rules = {**FIXTURES["defaults"], **FIXTURES["relax"]["rules"]}
    relaxed = relax_rules(rules)
    for key, value in FIXTURES["relax"]["expected"].items():
        assert relaxed[key] == value
    assert relax_rules(FIXTURES["defaults"])["tempMin"] is None
