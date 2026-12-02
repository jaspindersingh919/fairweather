import random

from fairweather_worker.model import FEATURES, can_train, contributions, predict_proba, train


def synthetic(n=40, seed=1):
    """A user who likes warm (>18°C), calm (<15 km/h) weather and doesn't care about the rest."""
    rng = random.Random(seed)
    rows, labels = [], []
    for _ in range(n):
        f = {
            "temp": rng.uniform(5, 30),
            "windMax": rng.uniform(0, 35),
            "precipProbMax": rng.uniform(0, 40),
            "cloud": rng.uniform(0, 100),
            "humidity": rng.uniform(30, 90),
            "startHour": rng.randint(7, 20),
            "isWeekend": rng.randint(0, 1),
        }
        rows.append(f)
        labels.append(1 if f["temp"] > 18 and f["windMax"] < 15 else -1)
    return rows, labels


def test_needs_enough_labels_of_both_classes():
    assert not can_train([1, 1, 1, 1, 1, 1, 1])
    assert not can_train([1, -1, 1])
    assert can_train([1, -1, 1, 1, -1, 1])
    rows, _ = synthetic(5)
    assert train(rows, [1, -1, 1, -1, 1]) is None


def test_learns_direction_of_preferences():
    rows, labels = synthetic()
    params = train(rows, labels)
    assert params is not None
    coef = dict(zip(params.feature_names, params.coefficients))
    assert coef["temp"] > 0, "warmer should push towards 👍"
    assert coef["windMax"] < 0, "windier should push towards 👎"
    assert params.cv_accuracy is not None and params.cv_accuracy > 0.7
    assert params.feature_names == FEATURES


def test_json_params_reproduce_predictions():
    rows, labels = synthetic()
    params = train(rows, labels)
    nice = {"temp": 24, "windMax": 5, "precipProbMax": 10, "cloud": 30, "humidity": 50, "startHour": 10, "isWeekend": 1}
    nasty = {**nice, "temp": 6, "windMax": 30}
    assert predict_proba(params, nice) > 0.5
    assert predict_proba(params, nasty) < 0.2
    contrib = contributions(params, nasty)
    assert contrib["temp"] < 0 and contrib["windMax"] < 0
