# Deployment Runbook

This guide covers hosting PostgreSQL, loading the Still-Flying schema and data, deploying the `web/` Next.js app on Vercel, and enabling daily status refreshes via GitHub Actions.

## 1. Host PostgreSQL (Supabase or Neon)

1. Create a new PostgreSQL 15+ database on [Supabase](https://supabase.com) or [Neon](https://neon.tech).
2. Note the distinction between **direct** and **pooled** connection strings — use the right one for each workload:
   - **Direct (`:5432`) connection string** — use for SQL migrations (`psql -f`), `pg_restore`, and bulk Python loaders:
     ```text
     postgresql://USER:PASSWORD@HOST:5432/stillflying?sslmode=require
     ```
   - **Pooled connection string** — use for the Vercel serverless `web/` app so short-lived serverless functions do not exhaust Postgres connections:
     - **Supabase Supavisor (transaction pooler, port `6543`)**:
       ```text
       postgresql://stillflying_ro:PASSWORD@aws-0-REGION.pooler.supabase.com:6543/postgres?sslmode=require
       ```
     - **Neon pooled endpoint (`-pooler` hostname)**:
       ```text
       postgresql://stillflying_ro:PASSWORD@ep-NAME-pooler.REGION.aws.neon.tech/stillflying?sslmode=require
       ```
     `web/src/db/index.ts` automatically configures `prepare: false` (required for transaction poolers), `max: 5` in production, `idle_timeout: 20`, `connect_timeout: 10`, and `ssl: "require"` for non-local hosts.
3. Store connection strings securely as `DATABASE_URL` (never commit real credentials).
   - For **local Python development**, `database.ini` (gitignored) continues to work.
   - For **CI / hosted runs**, copy [`.env.example`](../.env.example) to `.env` or set `DATABASE_URL` in your platform's secret manager.

## 2. Run Migrations and Load Data

Raw FAA (`FAA_data/MASTER.txt`, `ACFTREF.txt`, `DEREG.txt`) and OpenSky (`aircraft-database-complete-2025-08.csv`) source files are 100 MB+ each and stay local (gitignored). You have two options for populating a hosted database:

- **Option A (Recommended for smaller hosted tiers):** Run the full staging, reconciliation, and initial status estimation **locally first**, then dump only the 6 compact core tables (`aircraft_types`, `type_map`, `operators`, `airframes`, `status_events`, `status_overrides`) with `pg_dump` and restore them into the hosted database via `pg_restore` over the **direct (`:5432`)** connection string.
- **Option B:** Run staging and reconciliation directly against the hosted **direct (`:5432`)** `DATABASE_URL`.

### Core SQL migrations (run in order against the direct `:5432` URL)

> **Warning:** `migrations/initial_schema.sql` starts with `DROP TABLE IF EXISTS ...`. Only run it on a fresh, empty database.

```bash
export DIRECT_DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/stillflying?sslmode=require"

# Fresh database only:
psql "$DIRECT_DATABASE_URL" -f migrations/initial_schema.sql

# Idempotent incremental schema updates:
psql "$DIRECT_DATABASE_URL" -f migrations/core_schema_updates.sql
psql "$DIRECT_DATABASE_URL" -f migrations/type_map.sql
psql "$DIRECT_DATABASE_URL" -f migrations/week3_schema_updates.sql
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

> **Important (Option A):** Always run `python pipeline/estimate_status.py` locally **before** dumping core tables so persisted FAA status flags (`faa_status_code`, `faa_air_worth_date`, `faa_expiration_date`) and initial `estimated_status` values are included in the dump. Without staging tables in the hosted database, subsequent hosted runs rely on those persisted columns.

### Option A: Dump and restore core tables only

After applying the core SQL migrations to the hosted database and running all Python loaders (including `pipeline/estimate_status.py`) locally:

```bash
export LOCAL_DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/stillflying"
export DIRECT_DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/stillflying?sslmode=require"

# Dump data for the 6 compact core tables only:
pg_dump "$LOCAL_DATABASE_URL" \
  --format=custom \
  --data-only \
  --table=public.aircraft_types \
  --table=public.type_map \
  --table=public.operators \
  --table=public.airframes \
  --table=public.status_events \
  --table=public.status_overrides \
  --file=stillflying_core.dump

# Restore into the hosted database using the DIRECT (:5432) connection string:
pg_restore \
  --dbname="$DIRECT_DATABASE_URL" \
  --data-only \
  --single-transaction \
  --no-owner \
  --no-privileges \
  stillflying_core.dump

# Clean up the local dump file once verified:
rm -f stillflying_core.dump
```

When running against a hosted DB locally, note that the existing local loaders read `database.ini` by default unless configured for `DATABASE_URL`. Run them locally against your local Postgres and push core tables (Option A), or temporarily point `database.ini` at the hosted instance.

## 3. Deploy `web/` on Vercel

1. Import the repository in [Vercel](https://vercel.com).
2. Set **Root Directory** to `web`.
3. Keep the default Next.js build settings (`npm run build`).
4. Add Environment Variable:
   - `DATABASE_URL` = your **pooled** hosted Postgres SSL connection string (Supabase Supavisor `:6543` or Neon `-pooler`) using a **read-only role**.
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
- [`.github/workflows/update-status.yml`](../.github/workflows/update-status.yml): runs **daily at `06:00 UTC`** (`0 6 * * *`) and supports manual `workflow_dispatch` with optional `limit` (default `100`), `lookback_days` (default `2`, max `2`), and `dry_run` (default `false`) inputs.
  - Because OpenSky's `/api/flights/aircraft` endpoint only covers a 2-day lookback window, running daily ensures continuous coverage while rotating through airframes by staleness (`opensky_checked_at`).
  - Executes `python pipeline/estimate_status.py --fetch-opensky --skip-migrations --limit "$LIMIT" --lookback-days "$LOOKBACK_DAYS"` (appending `--dry-run` when requested). Passing `--skip-migrations` lets the job run with a least-privilege role that has no DDL permissions.

### Recommended least-privilege write role for GitHub Actions

```sql
CREATE ROLE stillflying_updater WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
GRANT CONNECT ON DATABASE stillflying TO stillflying_updater;
GRANT USAGE ON SCHEMA public TO stillflying_updater;
GRANT SELECT, UPDATE ON TABLE public.airframes TO stillflying_updater;
GRANT SELECT, INSERT, UPDATE ON TABLE public.status_overrides TO stillflying_updater;
GRANT SELECT ON TABLE public.aircraft_types, public.operators, public.status_events TO stillflying_updater;
```

To enable `update-status.yml`, add these secrets under **GitHub Repository -> Settings -> Secrets and variables -> Actions**:

| Secret | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Hosted Postgres SSL URL for the least-privilege `stillflying_updater` role (direct `:5432` or session pooler). |
| `OPENSKY_CLIENT_ID` | No | OpenSky Network OAuth2 client ID for higher API rate limits. |
| `OPENSKY_CLIENT_SECRET` | No | OpenSky Network OAuth2 client secret. |

If `DATABASE_URL` is not configured, `update-status.yml` writes a notice to the job summary and exits `0` cleanly instead of failing.

## 5. Privacy & Security Checklist

- [ ] No real credentials, connection strings, or API tokens committed to Git (`.env`, `.env.*`, `database.ini`, and `web/.env*.local` remain gitignored).
- [ ] `.env.example` and `web/.env.example` contain placeholders only.
- [ ] Production `web/` uses the **pooled** endpoint with a dedicated **read-only** PostgreSQL role (`SELECT` only).
- [ ] GitHub Actions `update-status.yml` uses a least-privilege updater role (`SELECT/UPDATE` on `airframes`, `SELECT/INSERT/UPDATE` on `status_overrides`, `SELECT` on `aircraft_types`/`operators`/`status_events`) and runs with `--skip-migrations`.
- [ ] GitHub Actions secrets and workflow inputs are passed through `env:`, never interpolated directly into shell commands.
- [ ] FAA private individual owner names and street addresses are never stored or displayed (`Privately owned, <State>` only).
- [ ] OpenSky Network data attribution and non-commercial research/educational terms are honored (see `/about` in the web app).
- [ ] Verify offline tests pass before pushing: `pytest -v -k "not raw_faa_acftref and not postgres"`.
