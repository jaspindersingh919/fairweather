"""Fairweather worker.

    python -m fairweather_worker.main check [--dry-run]   # hourly: find matches and send alerts
    python -m fairweather_worker.main train               # nightly: retrain per-user models

Runs on a GitHub Actions schedule (see .github/workflows/alerts.yml).
"""

from __future__ import annotations

import argparse
import logging
import os
import secrets
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import psycopg
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from .decide import choose_alerts, in_quiet_hours
from .model import ModelParams, train
from .notify import build_message, send_email, send_telegram
from .weather import fetch_forecasts

log = logging.getLogger("fairweather")


def _load_env_file() -> None:
    """For local runs: read ../.env.local if present (GitHub Actions uses repo secrets instead)."""
    path = Path(__file__).resolve().parents[2] / ".env.local"
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip())


def connect() -> psycopg.Connection:
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL is not set")
    return psycopg.connect(url, row_factory=dict_row, autocommit=True, prepare_threshold=None)


def load_models(conn: psycopg.Connection) -> dict[str, ModelParams]:
    rows = conn.execute("select * from user_models").fetchall()
    return {
        str(r["user_id"]): ModelParams(
            feature_names=r["feature_names"],
            coefficients=r["coefficients"],
            intercept=r["intercept"],
            means=r["means"],
            scales=r["scales"],
            n_samples=r["n_samples"],
            cv_accuracy=r["cv_accuracy"],
        )
        for r in rows
    }


def check(dry_run: bool = False, ignore_quiet_hours: bool = False) -> None:
    app_url = os.environ.get("APP_URL") or "http://localhost:3000"
    with connect() as conn, httpx.Client() as http:
        profiles = conn.execute(
            """
            select p.id, p.user_id, p.name, p.location_name, p.latitude, p.longitude, p.timezone, p.rules,
                   u.units, u.email, u.email_alerts, u.telegram_chat_id
            from alert_profiles p join users u on u.id = p.user_id
            where p.active
            """
        ).fetchall()
        log.info("Checking %d active profiles", len(profiles))
        if not profiles:
            return
        models = load_models(conn)

        # One forecast per distinct location, fetched in batches of 50.
        coords = sorted({(round(p["latitude"], 4), round(p["longitude"], 4)) for p in profiles})
        forecasts: dict[tuple[float, float], list[dict]] = {}
        for i in range(0, len(coords), 50):
            batch = coords[i : i + 50]
            forecasts.update(zip(batch, fetch_forecasts(http, batch)))

        sent = 0
        for p in profiles:
            tz = ZoneInfo(p["timezone"])
            local_now = datetime.now(tz).strftime("%Y-%m-%dT%H:00")
            if in_quiet_hours(local_now) and not (dry_run or ignore_quiet_hours):
                continue
            hours = forecasts[(round(p["latitude"], 4), round(p["longitude"], 4))]
            model = models.get(str(p["user_id"]))
            for c in choose_alerts(p["rules"], hours, local_now, p["units"], model):
                w = c.window
                if dry_run:
                    log.info("[dry-run] %s: %s-%s p=%s %s", p["name"], w.start, w.end, c.probability, c.reasons)
                    continue
                token = secrets.token_urlsafe(24)
                row = conn.execute(
                    """
                    insert into alerts (user_id, profile_id, local_date, window_start, window_end, features,
                                        rule_match, model_probability, explanation, feedback_token)
                    values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    on conflict (profile_id, local_date) do nothing
                    returning id
                    """,
                    (
                        p["user_id"],
                        p["id"],
                        w.local_date,
                        datetime.fromisoformat(w.start).replace(tzinfo=tz),
                        datetime.fromisoformat(w.end).replace(tzinfo=tz),
                        Jsonb(w.features),
                        c.rule_match,
                        c.probability,
                        Jsonb({"mode": c.mode, "reasons": c.reasons}),
                        token,
                    ),
                ).fetchone()
                if row is None:
                    continue  # already alerted for this profile today
                alert_id = str(row["id"])
                msg = build_message(
                    {
                        "profile_name": p["name"],
                        "location": p["location_name"],
                        "start": w.start,
                        "end": w.end,
                        "features": w.features,
                        "probability": c.probability,
                        "reasons": c.reasons,
                        "feedback_token": token,
                    },
                    p["units"],
                    app_url,
                )
                channels = []
                if p["telegram_chat_id"] and send_telegram(http, p["telegram_chat_id"], msg["telegram_html"], alert_id):
                    channels.append("telegram")
                if p["email_alerts"] and send_email(
                    http, p["email"], msg["title"], msg["email_html"], msg["email_text"]
                ):
                    channels.append("email")
                conn.execute("update alerts set channels = %s where id = %s", (channels, alert_id))
                sent += 1
                log.info("Alert %s for %s (%s) via %s", alert_id, p["name"], w.local_date, channels or "web only")
        log.info("Done: %d new alerts", sent)


def train_all() -> None:
    with connect() as conn:
        rows = conn.execute(
            "select user_id, features, feedback from alerts where feedback is not null order by created_at"
        ).fetchall()
        by_user: dict[str, tuple[list, list]] = {}
        for r in rows:
            feats, labels = by_user.setdefault(str(r["user_id"]), ([], []))
            feats.append(r["features"])
            labels.append(r["feedback"])

        trained = 0
        for user_id, (feats, labels) in by_user.items():
            params = train(feats, labels)
            if params is None:
                continue
            conn.execute(
                """
                insert into user_models (user_id, feature_names, coefficients, intercept, means, scales,
                                         n_samples, cv_accuracy, trained_at)
                values (%s, %s, %s, %s, %s, %s, %s, %s, now())
                on conflict (user_id) do update set
                  feature_names = excluded.feature_names, coefficients = excluded.coefficients,
                  intercept = excluded.intercept, means = excluded.means, scales = excluded.scales,
                  n_samples = excluded.n_samples, cv_accuracy = excluded.cv_accuracy, trained_at = now()
                """,
                (
                    user_id,
                    Jsonb(params.feature_names),
                    Jsonb(params.coefficients),
                    params.intercept,
                    Jsonb(params.means),
                    Jsonb(params.scales),
                    params.n_samples,
                    params.cv_accuracy,
                ),
            )
            trained += 1
            log.info("Trained model for %s on %d labels (cv=%s)", user_id, params.n_samples, params.cv_accuracy)
        log.info("Done: %d models trained", trained)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    _load_env_file()
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "train"], nargs="?", default="check")
    parser.add_argument("--dry-run", action="store_true", help="print decisions without saving or sending")
    parser.add_argument("--ignore-quiet-hours", action="store_true", help="send even at night (for testing)")
    args = parser.parse_args()
    if args.command == "train":
        train_all()
    else:
        check(dry_run=args.dry_run, ignore_quiet_hours=args.ignore_quiet_hours)


if __name__ == "__main__":
    main()
