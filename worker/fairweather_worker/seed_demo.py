"""Local development only: fill an account with rated past alerts so the model and
History page can be demoed without waiting weeks for real feedback.

    python -m fairweather_worker.seed_demo demo@fairweather.test
"""

from __future__ import annotations

import random
import secrets
import sys
from datetime import datetime, timedelta, timezone

from psycopg.types.json import Jsonb

from .main import _load_env_file, connect


def main() -> None:
    _load_env_file()
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    email = sys.argv[1]
    rng = random.Random(7)
    with connect() as conn:
        profile = conn.execute(
            "select p.id, p.user_id from alert_profiles p join users u on u.id = p.user_id "
            "where u.email = %s order by p.created_at limit 1",
            (email,),
        ).fetchone()
        if not profile:
            sys.exit(f"No alert found for {email}. Create one in the web app first.")
        today = datetime.now(timezone.utc).replace(hour=18, minute=0, second=0, microsecond=0)
        created = 0
        for days_ago in range(30, 2, -1):
            if rng.random() < 0.35:
                continue
            temp = rng.uniform(4, 26)
            wind = rng.uniform(2, 35)
            features = {
                "temp": round(temp, 1),
                "windMax": round(wind, 1),
                "precipProbMax": rng.randint(0, 20),
                "cloud": round(rng.uniform(0, 100), 1),
                "humidity": round(rng.uniform(35, 90), 1),
                "startHour": rng.randint(12, 15),
                "isWeekend": int(rng.random() < 0.3),
            }
            # This demo user enjoys mild, calm afternoons and dislikes gusty or cold ones.
            liked = temp > 12 and wind < 18
            if rng.random() < 0.1:
                liked = not liked  # people are noisy
            start = today - timedelta(days=days_ago)
            row = conn.execute(
                """
                insert into alerts (user_id, profile_id, local_date, window_start, window_end, features, rule_match,
                                    explanation, channels, feedback, feedback_at, feedback_token, created_at)
                values (%s, %s, %s, %s, %s, %s, true, %s, %s, %s, %s, %s, %s)
                on conflict (profile_id, local_date) do nothing
                returning id
                """,
                (
                    profile["user_id"],
                    profile["id"],
                    start.date().isoformat(),
                    start,
                    start + timedelta(hours=3),
                    Jsonb(features),
                    Jsonb({"mode": "rules", "reasons": ["demo data"]}),
                    ["telegram"],
                    1 if liked else -1,
                    start + timedelta(hours=4),
                    secrets.token_urlsafe(24),
                    start - timedelta(hours=6),
                ),
            ).fetchone()
            created += row is not None
        print(f"Inserted {created} rated demo alerts for {email}. Now run: python -m fairweather_worker.main train")


if __name__ == "__main__":
    main()
