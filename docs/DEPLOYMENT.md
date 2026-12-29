# Deployment Runbook

This guide covers hosting PostgreSQL, loading the Still-Flying schema and data, deploying the `web/` Next.js app on Vercel, and enabling weekly status refreshes via GitHub Actions.

## 1. Host PostgreSQL (Supabase or Neon)

1. Create a new PostgreSQL 15+ database on [Supabase](https://supabase.com) or [Neon](https://neon.tech).
2. Copy the **direct** (non-pooled) SSL connection string for migrations and pipeline loads:
   ```text
   postgresql://USER:PASSWORD@HOST:5432/stillflying?sslmode=require
   ```
3. Store this connection string securely as `DATABASE_URL` (never commit real credentials).
   - For **local Python development**, `database.ini` (gitignored) continues to work.
   - For **CI / hosted runs**, copy [`.env.example`](../.env.example) to `.env` or set `DATABASE_URL` in your platform's secret manager.

## 2. Run Migrations and Load Data

Raw FAA (`FAA_data/MASTER.txt`, `ACFTREF.txt`, `DEREG.txt`) and OpenSky (`aircraft-database-complete-2025-08.csv`) source files are 100 MB+ each and stay local (gitignored). You have two options for populating a hosted database:

- **Option A (Recommended for smaller hosted tiers):** Load and reconcile locally, then dump only the compact core tables (`aircraft_types`, `type_map`, `operators`, `airframes`, `status_events`, `status_overrides`) with `pg_dump` and restore them into the hosted database via `pg_restore` / `psql`.
- **Option B:** Run staging and reconciliation directly against the hosted `DATABASE_URL`.

### Core SQL migrations (run in order)

> **Warning:** `migrations/initial_schema.sql` starts with `DROP TABLE IF EXISTS ...`. Only run it on a fresh, empty database.

```bash
export DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/stillflying?sslmode=require"

# Fresh database only:
psql "$DATABASE_URL" -f migrations/initial_schema.sql

# Idempotent incremental schema updates:
psql "$DATABASE_URL" -f migrations/core_schema_updates.sql
psql "$DATABASE_URL" -f migrations/type_map.sql
psql "$DATABASE_URL" -f migrations/week3_schema_updates.sql
```

If using **Option B** (staging directly in the hosted database), also apply the staging table definitions (`migrations/faa_staging.sql`, `migrations/opensky_staging.sql`, `migrations/dereg_staging.sql`) before running the staging loaders.

### Python loaders (run in order)

```bash
source .venv/bin/activate
pip install -r requirements.txt

python seed_aircraft_types.py
python faa_staging.py
python opensky_staging.py
python dereg_staging.py
python pipeline/load_type_map.py
python pipeline/build_airframes.py
python pipeline/estimate_status.py
```

When running against a hosted DB locally, note that the existing local loaders read `database.ini` by default unless configured for `DATABASE_URL`. Run them locally against your local Postgres and push core tables (Option A), or temporarily point `database.ini` at the hosted instance.

## 3. Deploy `web/` on Vercel

1. Import the repository in [Vercel](https://vercel.com).
2. Set **Root Directory** to `web`.
3. Keep the default Next.js build settings (`npm run build`).
4. Add Environment Variable:
   - `DATABASE_URL` = your hosted Postgres SSL connection string (**use a read-only role** for the web app).
5. For local development of the UI, copy [`web/.env.example`](../web/.env.example) to `web/.env.local`.

### Recommended read-only Postgres role for `web/`

```sql
CREATE ROLE stillflying_ro WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
GRANT CONNECT ON DATABASE stillflying TO stillflying_ro;
GRANT USAGE ON SCHEMA public TO stillflying_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO stillflying_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO stillflying_ro;
```

## 4. Enable GitHub Actions Scheduled Updates

The repository includes two workflows:

- [`.github/workflows/ci.yml`](../.github/workflows/ci.yml): runs on pushes and pull requests to `main`. Executes offline Python tests (`pytest -v -k "not raw_faa_acftref and not postgres"`) and web checks (`typecheck`, `lint`, `build`).
- [`.github/workflows/update-status.yml`](../.github/workflows/update-status.yml): runs weekly on Sundays at `06:00 UTC` (and supports manual `workflow_dispatch`). It executes `python pipeline/estimate_status.py --fetch-opensky --limit 100`.

To enable `update-status.yml`, add these secrets under **GitHub Repository -> Settings -> Secrets and variables -> Actions**:

| Secret | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Hosted Postgres SSL URL (write role for updating `estimated_status`). |
| `OPENSKY_CLIENT_ID` | No | OpenSky Network OAuth2 client ID for higher API rate limits. |
| `OPENSKY_CLIENT_SECRET` | No | OpenSky Network OAuth2 client secret. |

If `DATABASE_URL` is not configured, `update-status.yml` writes a notice to the job summary and exits `0` cleanly instead of failing.

## 5. Privacy & Security Checklist

- [ ] No real credentials, connection strings, or API tokens committed to Git (`.env`, `database.ini`, and `web/.env*.local` remain gitignored).
- [ ] `.env.example` and `web/.env.example` contain placeholders only.
- [ ] Production `web/` uses a dedicated **read-only** PostgreSQL role (`SELECT` only).
- [ ] GitHub Actions secrets are passed through `env:`, never interpolated directly into shell commands.
- [ ] FAA private individual owner names and street addresses are never stored or displayed (`Privately owned, <State>` only).
- [ ] OpenSky Network data attribution and non-commercial research/educational terms are honored (see `/about` in the web app).
- [ ] Verify offline tests pass before pushing: `pytest -v -k "not raw_faa_acftref and not postgres"`.
