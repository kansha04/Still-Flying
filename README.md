# Still-Flying?

## A short intro
In the past few months I've been binge-watching videos on aviation, both military and commercial, and one of them was about the DC-10 and its infamous reputation. While watching, I thought to myself, "Does this plane still fly passengers around?" This started a trend. Whenever I discovered an older aircraft that sparked curiosity, I would look up whether any airframes still existed — leading to this project.

The main purpose of **Still-Flying?** is to showcase the history of aviation and help people find out whether a classic aircraft type still exists, where surviving airframes are registered, and who operates them — backed by an honest, reproducible open-data pipeline.

## Project status

The **data ingestion**, **mapping & normalization**, **core airframe reconciliation**, **estimated current-use status engine**, **GitHub Actions CI & scheduled refresh workflows**, and **Next.js web UI** are complete across all mappable curated types (**50 of 52** types populated — **16,205 airframes**, **3,481 operators**, **20,582 status events**, **503 `type_map` rows**, and **59 curated `status_overrides`** covering fleet retirements and a ghost-registration audit in PostgreSQL). Only `Tu-144` and `B-2 Spirit` remain at 0 raw rows (neither appears in FAA civil registries or the OpenSky August 2025 snapshot).

| Area | Status |
| --- | --- |
| Core schema (`aircraft_types`, `operators`, `airframes`, `status_events`, `type_map`, `status_overrides`) | Done |
| Curated list of 52 classic aircraft types + seeding script | Done |
| FAA (`MASTER`, `ACFTREF`, `DEREG`) & OpenSky staging pipelines | Done |
| Hybrid mapping (`type_map.csv` — 503 rows + Boeing/classic regex classifiers + `B52`/`B1` OpenSky `typecode` fallback) | Done (50/52 populated; only `Tu-144` & `B-2 Spirit` have 0 raw rows) |
| Idempotent airframe & operator builder (`pipeline/build_airframes.py`) | Done (16,205 airframes, privacy-filtered) |
| Estimated current-use status (`pipeline/estimate_status.py` + 59 curated `status_overrides` + FAA heuristics + OpenSky ADS-B) | Done |
| Automated test suite (`pipeline/tests/`) & GitHub Actions CI / scheduled refresh | Done (162+ pytest checks passing) |
| Web UI (`web/` — Next.js App Router, Tailwind v4, read-only Drizzle) | Done (Light & Dark Cockpit modes, SEO metadata, discrepancy callouts) |
| Live production deployment (Supabase/Neon + Vercel) | Next / Optional (see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)) |

## Architecture

See [`docs/PIPELINE.md`](docs/PIPELINE.md) for visual Mermaid diagrams of the full pipeline, single-aircraft merge flow, and database schema, and [`docs/REFERENCE.md`](docs/REFERENCE.md) for schema and classifier reference details.

```
 FAA registry (.txt)          OpenSky aircraft DB (.csv)        aircraft_types.csv
  MASTER / ACFTREF / DEREG              │                       type_map.csv
          │                             │                       status_overrides.csv
  faa_staging.py               opensky_staging.py                      │
  dereg_staging.py                      │                   seed_aircraft_types.py
          ▼                             ▼                   pipeline/load_type_map.py
 ┌──────────────────────── PostgreSQL ────────────────────────────────────────────┐
 │  Staging (all TEXT, ~1.4M rows)               Reference & Core schema          │
 │   raw_faa_master        (317,506)              aircraft_types     (52)         │
 │   raw_faa_acftref        (94,113)              type_map          (503)         │
 │   raw_faa_dereg         (383,553)              status_overrides   (59)         │
 │   raw_opensky_aircraft  (616,675)                  │                           │
 │               │                                    ▼                           │
 │               └── pipeline/build_airframes.py ──▶ operators     (3,481)        │
 │                                                   airframes    (16,205)        │
 │                                                   status_events(20,582)        │
 │                                                        │                       │
 │         pipeline/estimate_status.py (overrides + ADS-B + FAA heuristics) ──────┤
 └────────────────────────────────────────────────────┬───────────────────────────┘
                                                      │ (read-only Drizzle)
                                                      ▼
                                        web/ (Next.js 15 App Router UI)
```

**Staging layer.** Each source gets a `raw_*` table where every column is `TEXT`, plus a `loaded_at` timestamp, so malformed dates or blanks never break bulk loads. Each loader streams the file with `csv.reader`, trims whitespace, and bulk-inserts in batches of 5,000 rows inside a single transaction.

**Hybrid matching & reconciliation (`pipeline/build_airframes.py`).**
1. Exact normalized lookups in `type_map` (503 rows across DC-10, A310, A300, A340, A380, VC10, L-1011, MD-11, MD-90, MiG-21, Saab 340, L-188, Fokker 70/100, Dash 7, C-46, CV-580, Concorde, An-2, An-12, warbirds, and more).
2. Anchored regex classifiers for systematic families: `classify_727.py` (727-100/200), `classify_747.py` (747-200/400/8), `classify_boeing.py` (757-200, 767-300, 707), and manufacturer-gated `classify_classic.py` (DC-3/4/6/8/9, MD-80, BAe 146 / Avro RJ, Constellation).
3. OpenSky `typecode`-only fallback for military types (`B52` — 59 USAF B-52 hulls, `B1` — 7 USAF B-1B hulls) where OpenSky records Mode-S hex and tail numbers under `typecode` while leaving manufacturer/model blank. Only `Tu-144` and `B-2 Spirit` remain at 0 raw rows.
4. Scoped deduplication (`sn:<type_id>:<serial>`, with hex/registration fallback when serial is blank) and per-type serial normalization prevent cross-manufacturer collisions while keeping distinct hulls separate when N-numbers are reused after deregistration.
5. Privacy filtering ensures private individuals' names and addresses from the FAA registry are never stored or displayed (`Privately owned, <State>`).
6. Idempotent upserts (`INSERT ... ON CONFLICT`) allow safe re-runs with zero duplicate airframes or status events.

**Estimated current-use status (`pipeline/estimate_status.py`).**
Because civil registries often lag scrapping, retirement, or museum placement by years, `estimate_status.py` computes `estimated_status`, `status_confidence`, `status_source`, and `status_notes` per airframe using a 3-tier waterfall:
1. **Tier 1 — Curated overrides (`pipeline/mappings/status_overrides.csv`, 59 rules):** Exact `icao24_hex`, `registration`, `type_variant`, or `type_code` overrides with source URLs and effective dates covering retired fleets (e.g., Concorde, Comet, Vulcan, VC10, Caravelle) and a ghost-registration audit (e.g., scrapped/museum hulls still carrying open FAA certificates).
2. **Tier 2 — Live OpenSky ADS-B last-seen telemetry (optional):** Queries recent transponder activity for active Mode-S hexes (can be skipped offline via `--skip-adsb`).
3. **Tier 3 — FAA & registry heuristics:** Uses `raw_faa_master.status_code` (valid `V` vs. expired/revoked/sale-reported codes), `air_worth_date` recency, OpenSky presence, and FAA `DEREG` history to distinguish `active`, `stored`, `retired`, and `unknown` hulls honestly without overclaiming certainty.

**Web UI (`web/`).**
Built with Next.js 15 (App Router), TypeScript, Tailwind CSS v4, and read-only Drizzle ORM (`postgres-js`), implementing the *Precision Aviation Index* design system (`web/stitch/DESIGN.md`) with Light Gallery and Dark Cockpit themes, dynamic per-route SEO metadata (`generateMetadata`, OpenGraph/Twitter tags, custom SVG favicon), and keyboard accessibility:
- `/` — Hero search (types + live registration/ICAO24/MSN autocomplete via `/api/search`), category filters, telemetry summary, and 52-type index with estimated-status verdicts.
- `/types` & `/types/[id]` — Full Type Registry, `Units Built` and `First Flight` historical metadata, 3 Core Questions telemetry strip, estimated-status verdicts & filter pills, static built-as role breakdown, operator/variant aggregates, and paginated/filterable airframe ledger.
- `/explorer` — Architectural SVG global map with keyboard-accessible region pins, operator/custodian directory, and context-aware empty states for operator-less military types (`B52`, `B1`).
- `/airframes/[id]` — Technical specification plate, estimated-status verdict & source citation, registry-lag discrepancy callouts (e.g., FAA Active vs. Scrapped/Museum), source coverage, and chronological `status_events` timeline.
- `/about` — Methodology, role vs. registry vs. estimated status legends, privacy guarantee, and data attribution.

## Data sources

| Source | Files | Loaded into |
| --- | --- | --- |
| [FAA Releasable Aircraft Registry](https://www.faa.gov/licenses_certificates/aircraft_certification/aircraft_registry/releasable_aircraft_download) | `FAA_data/MASTER.txt` | `raw_faa_master` |
| | `FAA_data/ACFTREF.txt` | `raw_faa_acftref` |
| | `FAA_data/DEREG.txt` | `raw_faa_dereg` |
| [OpenSky Network aircraft database](https://opensky-network.org/datasets/metadata/) (Aug 2025 snapshot) | `aircraft-database-complete-2025-08.csv` | `raw_opensky_aircraft` |
| Hand-curated list | `aircraft_types.csv` (`;`-delimited, 52 types) | `aircraft_types` |
| Hand-curated status overrides | `pipeline/mappings/status_overrides.csv` (59 rules) | `status_overrides` |

Raw source files (100 MB+ each) are gitignored and downloaded separately.

## Repository layout

```
.env.example                        # pipeline & DB environment template
.github/workflows/
  ci.yml                            # pytest offline suite + Next.js typecheck & build
  update-status.yml                 # scheduled/manual status estimation refresh
config.py, connect.py, insert.py    # Postgres connection & insert helpers
seed_aircraft_types.py              # seeds aircraft_types.csv into aircraft_types
faa_staging.py                      # loads FAA MASTER + ACFTREF
opensky_staging.py                  # loads OpenSky CSV
dereg_staging.py                    # loads FAA DEREG
pipeline/
  mappings/type_map.csv             # 503 normalized exact-match rows
  mappings/status_overrides.csv     # 59 curated fleet & ghost-registration overrides
  load_type_map.py                  # loads type_map.csv into Postgres
  classify_727.py                   # Boeing 727-100/200 regex classifier
  classify_747.py                   # Boeing 747-200/400/8 regex classifier
  classify_boeing.py                # Boeing 757-200, 767-300, 707 regex classifier
  classify_classic.py               # Douglas DC-3..9, MD-80, BAe 146/RJ, Constellation
  build_airframes.py                # reconciles staging -> operators, airframes, status_events
  estimate_status.py                # 3-tier status estimator (overrides, ADS-B, FAA heuristics)
  tests/                            # 162+ pytest checks (mappings, classifiers, estimator, DB)
migrations/
  initial_schema.sql                # core tables + indexes
  core_schema_updates.sql           # idempotent core schema updates
  week3_schema_updates.sql          # estimated status columns + status_overrides table
  type_map.sql                      # type_map table definition
  *_staging.sql                     # raw staging table definitions
queries/
  faa_master_acftref_join.sql       # reference join
  explore_727.sql                   # 727 discovery queries
  unmapped_candidates.sql           # anti-join to spot unmapped spellings
docs/
  PIPELINE.md                       # Mermaid diagrams of the pipeline & schema
  DATA_NOTES.md                     # per-batch quirks, counts, and false positives
  DEPLOYMENT.md                     # production setup guide (Supabase/Neon + Vercel + Actions)
  HANDOFF.md                        # current state, rules, and roadmap
  REFERENCE.md                      # full schema, classifier, and query reference
  WEB_UI_PLAN.md                    # UI planning notes
  writeup.md                        # project build journal
web/                                # Next.js 15 + Drizzle web app (+ .env.example & stitch/ assets)
```

## Running it

### 1. Python pipeline
Requirements: Python 3.12+ and PostgreSQL.

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

Configure database access using `DATABASE_URL` (see `.env.example`) or create `database.ini` in the project root (gitignored):

```ini
[postgresql]
host=localhost
port=5432
database=stillflying
user=...
password=...
```

Load staging tables, seed mappings, build core tables, estimate current status, and run tests:

```bash
psql -f migrations/initial_schema.sql        # create core tables (drops existing ones!)
psql -f migrations/core_schema_updates.sql   # idempotent core indexes & constraints
psql -f migrations/week3_schema_updates.sql  # estimated status columns + status_overrides
python seed_aircraft_types.py                # seed 52 aircraft types
python faa_staging.py                        # stage FAA MASTER + ACFTREF
python opensky_staging.py                    # stage OpenSky aircraft DB
python dereg_staging.py                      # stage FAA DEREG
python pipeline/load_type_map.py             # load 503 type_map rows
python pipeline/build_airframes.py           # populate operators, airframes, status_events
python pipeline/estimate_status.py           # load overrides + estimate operational status (add --skip-adsb for offline runs)
pytest -v                                    # run full 162+ check suite (requires local Postgres + staging)
pytest -v -k "not raw_faa_acftref and not postgres"  # offline CI test filter (no DB required)
```

### 2. Web UI
Requirements: Node.js 20+.

Copy `web/.env.example` to `web/.env.local` (gitignored):

```env
DATABASE_URL=postgresql://user:password@localhost:5432/stillflying
```

Install and start the dev server:

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:3000`.

### 3. Production deployment
For deploying PostgreSQL (Supabase or Neon), the Next.js frontend (Vercel), and scheduled GitHub Actions refreshes, follow [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).
