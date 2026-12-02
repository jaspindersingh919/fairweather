# ⛅ Fairweather

**Personal weather alerts that learn what you like.** Describe your ideal weather in plain English ("sunny, 60–75°F and not windy on weekend mornings"). Fairweather checks the forecast every hour and messages you on **Telegram** or **email** when a good stretch is coming. Every alert has 👍/👎 buttons, and a **per-user machine-learning model** trained on those ratings decides which future alerts are worth sending.

**Live app:** https://fairweather-ten.vercel.app · **Stack:** Next.js 16 (App Router, Server Actions) · TypeScript · PostgreSQL (Neon) · Drizzle ORM · Python · scikit-learn · Claude API · GitHub Actions · Vercel

[![CI](https://github.com/jaspindersingh919/fairweather/actions/workflows/ci.yml/badge.svg)](https://github.com/jaspindersingh919/fairweather/actions/workflows/ci.yml)

| Dashboard with live forecast matches | What the personal model learned |
|---|---|
| ![Fairweather dashboard](docs/screenshot-dashboard.jpg) | ![Alert history and model weights](docs/screenshot-history.jpg) |

<sub>Screenshots use demo data: the ratings behind the model view were generated with `worker/fairweather_worker/seed_demo.py`.</sub>

## Features

- **Plain-English rules (LLM).** Claude turns a free-text description into structured, validated rules (temperature range, wind, rain chance, cloud cover, humidity, days, hours, minimum duration). The output is schema-constrained (structured outputs + Zod) and only *pre-fills* the form, so you review it before saving. If no API key is configured or the call fails, a deterministic keyword parser takes over.
- **Hourly forecast matching.** A scheduled worker fetches hourly forecasts from [Open-Meteo](https://open-meteo.com) (one batched request for all locations), finds the best stretch of matching hours per day, and sends at most one alert per alert per day, never during the night (location's local time).
- **Telegram + email delivery.** A Telegram bot with inline 👍/👎 buttons, linked to your account with a one-time deep link, and HTML email via Resend with feedback links.
- **A model that learns your taste.** After 6 ratings (at least one of each), a nightly job trains a logistic regression per user on 7 interpretable features. Once trained, the model can **veto** rule matches you'd probably dislike and **promote** "near misses" just outside your rules that look like days you liked.
- **Explainable.** Every alert says why it was sent, and the History page shows what the model learned (e.g. "Windier → 👎, Warmer → 👍") plus its cross-validated accuracy.
- **Live preview.** The dashboard shows upcoming matching windows for each alert, straight from the forecast.

## Architecture

```mermaid
flowchart LR
  U[User / browser] -->|Server Actions| W[Next.js app on Vercel]
  W -->|Drizzle ORM| DB[(Neon Postgres)]
  W -->|describe in plain English| C[Claude API]
  W -->|geocoding + preview| OM[Open-Meteo]
  TG[Telegram] -->|webhook: /start, 👍/👎| W

  subgraph GitHub Actions
    H[hourly: check] --> DB
    N[nightly: train] --> DB
  end
  H -->|batched forecasts| OM
  H -->|alerts with buttons| TG
  H -->|email| R[Resend]
```

| Piece | Where | What it does |
|---|---|---|
| `src/app` | Vercel | Pages (dashboard, alert editor, history, settings), Server Actions, Telegram webhook |
| `src/lib/rules.ts` | shared logic | Rule schema, matching, units. Used by the dashboard preview |
| `src/lib/nl-parse.ts` | Vercel | Claude structured-output parser + keyword fallback |
| `worker/` | GitHub Actions | Python: forecast fetch, matching, ML scoring, notifications, training |
| `shared/fixtures/matching.json` | tests | Golden test cases run by **both** the TypeScript and Python test suites |

### Data model

`users` → `alert_profiles` (rules stored as JSONB in canonical metric units) → `alerts` (features snapshot, rule match, model probability, explanation, feedback) and `user_models` (one row per user: coefficients, scaler means/scales, sample count, CV accuracy).

## Design decisions

- **Rules in TypeScript and Python, kept honest by shared fixtures.** The web preview (TS) and the alert worker (Python) both need to match forecasts. Instead of an extra API hop, both implement the same small algorithm, and one JSON file of golden cases runs in both test suites, so they can't drift apart.
- **Model parameters stored as JSON, not pickles.** The fitted scaler and logistic-regression weights are plain numbers in Postgres. Inference is a dot product (no scikit-learn needed at alert time), the web app can display exactly what was learned, and nothing executable is ever loaded from the database.
- **Logistic regression, on purpose.** Each user has tens of labels, not thousands. A regularised linear model with 7 meaningful features is hard to overfit, trains in milliseconds and is explainable, which matters more here than squeezing out accuracy.
- **Human-in-the-loop LLM.** The LLM never writes to the database directly: it fills a form the user confirms, its output is constrained to a schema, and values are clamped and validated again with Zod.
- **GitHub Actions as the scheduler.** Free, hourly, and the logs are public. Vercel's free cron runs only once a day.
- **Idempotent alerts.** A unique index on `(profile_id, local_date)` plus `INSERT … ON CONFLICT DO NOTHING` means a retried or overlapping run can never double-send.
- **Security basics.** bcrypt (cost 12) password hashing, signed HTTP-only session cookies (HS256 JWT, 7 days), constant-time login responses, every Server Action re-checks the session and scopes queries by user id, the Telegram webhook verifies a secret header with a constant-time compare, one-time Telegram link tokens, and email feedback links record a vote only on a button press (so email scanners pre-fetching links can't vote).

## Run it locally

Prerequisites: Node.js 22+, Python 3.12, Docker Desktop.

```bash
git clone https://github.com/<you>/fairweather.git
cd fairweather
cp .env.example .env.local        # then set SESSION_SECRET to a long random string
npm install
npm run db:up                     # starts Postgres in Docker on port 5434
npm run db:migrate
npm run dev                       # http://localhost:3000
```

Worker (in another terminal):

```bash
cd worker
python -m venv .venv
.venv/Scripts/activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
python -m fairweather_worker.main check --dry-run   # print what would be sent
python -m fairweather_worker.main check             # save + send alerts
python -m fairweather_worker.main train             # retrain models
python -m fairweather_worker.seed_demo you@example.com   # local only: add rated demo alerts to try the model
```

Optional integrations (all read from `.env.local` locally, or from Vercel / GitHub secrets in production): `ANTHROPIC_API_KEY` for the AI parser, `TELEGRAM_BOT_TOKEN` + `TELEGRAM_BOT_USERNAME` + `TELEGRAM_WEBHOOK_SECRET` for Telegram, `RESEND_API_KEY` for email.

### Deployment

- **Web app:** Vercel, imported from this repo. Environment variables: `DATABASE_URL` (Neon pooled URL), `SESSION_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, optional `ANTHROPIC_API_KEY`. The build runs pending migrations first.
- **Worker:** GitHub Actions secrets `DATABASE_URL`, `APP_URL`, `TELEGRAM_BOT_TOKEN`, optional `RESEND_API_KEY`.
- **Telegram:** after the first deploy, run `npm run telegram:webhook` once with `APP_URL` set to the public URL.

## Tests and CI

```bash
npm test                          # Vitest: matching (shared fixtures), NL parser, auth, Telegram parsing, forms
cd worker && pytest               # pytest: matching (shared fixtures), model training, alert decisions, message escaping
```

GitHub Actions runs lint, type-checking, both test suites and a production build on every push (`.github/workflows/ci.yml`), the hourly alert check (`alerts.yml`) and nightly retraining (`train.yml`).

## What I'd do next

- Wind-*minimum* rules for sailing and kiting, plus UV, snow and air quality.
- Calibrate probabilities and compare against a "rules only" baseline with a holdout set.
- Web push notifications, and a custom email domain so anyone (not just the owner) can receive email on the free tier.
