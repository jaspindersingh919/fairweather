"""Open-Meteo forecast client (free, no API key)."""

from __future__ import annotations

import httpx

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
HOURLY = "temperature_2m,wind_speed_10m,precipitation_probability,cloud_cover,relative_humidity_2m"


def to_hours(hourly: dict) -> list[dict]:
    return [
        {
            "time": t,
            "temp": hourly["temperature_2m"][i],
            "wind": hourly["wind_speed_10m"][i],
            "precipProb": hourly["precipitation_probability"][i] or 0,
            "cloud": hourly["cloud_cover"][i],
            "humidity": hourly["relative_humidity_2m"][i],
        }
        for i, t in enumerate(hourly["time"])
        if hourly["temperature_2m"][i] is not None
    ]


def fetch_forecasts(client: httpx.Client, coords: list[tuple[float, float]], days: int = 3) -> list[list[dict]]:
    """One request for many locations (Open-Meteo accepts comma-separated lists)."""
    if not coords:
        return []
    params = {
        "latitude": ",".join(f"{lat:.4f}" for lat, _ in coords),
        "longitude": ",".join(f"{lon:.4f}" for _, lon in coords),
        "hourly": HOURLY,
        "timezone": "auto",
        "forecast_days": days,
    }
    res = client.get(FORECAST_URL, params=params, timeout=30)
    res.raise_for_status()
    data = res.json()
    items = data if isinstance(data, list) else [data]
    return [to_hours(item["hourly"]) for item in items]
