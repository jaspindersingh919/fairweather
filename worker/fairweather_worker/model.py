"""Per-user preference model.

A logistic regression over 7 interpretable weather features, trained on the
user's 👍/👎 ratings. The fitted parameters are stored as plain JSON numbers
(means, scales, coefficients, intercept) instead of a pickle, so:
  * inference is a dot product: no scikit-learn needed at alert time,
  * the web app can show exactly what the model learned,
  * nothing executable is ever loaded from the database.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

FEATURES = ["temp", "windMax", "precipProbMax", "cloud", "humidity", "startHour", "isWeekend"]
MIN_LABELS = 6
THRESHOLD = 0.5


@dataclass
class ModelParams:
    feature_names: list[str]
    coefficients: list[float]
    intercept: float
    means: list[float]
    scales: list[float]
    n_samples: int
    cv_accuracy: float | None


def to_vector(features: dict[str, float]) -> list[float]:
    return [float(features[name]) for name in FEATURES]


def can_train(labels: list[int]) -> bool:
    return len(labels) >= MIN_LABELS and 1 in labels and -1 in labels


def train(feature_rows: list[dict[str, float]], labels: list[int]) -> ModelParams | None:
    """labels are +1 (liked) / -1 (disliked). Returns None if there isn't enough data."""
    if not can_train(labels):
        return None
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import StratifiedKFold, cross_val_score
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    X = np.array([to_vector(f) for f in feature_rows])
    y = np.array([1 if v == 1 else 0 for v in labels])

    # Strong-ish regularisation (C=0.5) because per-user datasets are tiny.
    def make():
        return make_pipeline(StandardScaler(), LogisticRegression(C=0.5, class_weight="balanced"))

    cv_accuracy = None
    minority = int(min(y.sum(), len(y) - y.sum()))
    if len(y) >= 10 and minority >= 3:
        folds = min(5, minority)
        scores = cross_val_score(make(), X, y, cv=StratifiedKFold(folds, shuffle=True, random_state=0))
        cv_accuracy = float(scores.mean())

    pipe = make().fit(X, y)
    scaler, clf = pipe[0], pipe[1]
    return ModelParams(
        feature_names=list(FEATURES),
        coefficients=[float(c) for c in clf.coef_[0]],
        intercept=float(clf.intercept_[0]),
        means=[float(m) for m in scaler.mean_],
        scales=[float(s) for s in scaler.scale_],
        n_samples=len(y),
        cv_accuracy=cv_accuracy,
    )


def contributions(params: ModelParams, features: dict[str, float]) -> dict[str, float]:
    """Each feature's push on the log-odds (positive = towards 👍)."""
    out = {}
    for name, coef, mean, scale in zip(params.feature_names, params.coefficients, params.means, params.scales):
        out[name] = coef * (float(features[name]) - mean) / (scale or 1.0)
    return out


def predict_proba(params: ModelParams, features: dict[str, float]) -> float:
    z = params.intercept + sum(contributions(params, features).values())
    return 1.0 / (1.0 + math.exp(-z))
