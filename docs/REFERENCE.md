# Still Flying? — Project Reference

Quick-reference guide to the actual codebase, verified PostgreSQL schema, file formats, conventions, and reusable SQL. For current tasks and decisions, see [`HANDOFF.md`](HANDOFF.md); for per-aircraft data quirks, see [`DATA_NOTES.md`](DATA_NOTES.md).

---

## 1. Repository Layout

```
Still-Flying/
├── aircraft_types.csv                    # 52 curated types (;-delimited)
├── aircraft-database-complete-2025-08.csv # OpenSky snapshot (~108 MB, gitignored)
├── FAA_data/                             # FAA bulk downloads (gitignored)
│   ├── ACFTREF.txt                       # loaded -> raw_faa_acftref
│   ├── MASTER.txt                        # loaded -> raw_faa_master
│   ├── DEREG.txt                         # loaded -> raw_faa_dereg
│   └── DEALER, DOCINDEX, ENGINE, RESERVED.txt  # not used yet
├── .github/workflows/                    # Week 3 additions
│   ├── ci.yml                            # pytest CI (skips live-Postgres tests)
│   └── update-status.yml                 # scheduled status estimation workflow
├── .env.example                          # root DB env template (Week 3)
├── config.py                             # reads database.ini [postgresql] section
├── connect.py                            # opens psycopg2 connection
├── insert.py                             # insert_aircraft_type() helper (ON CONFLICT; Week 3 loads Units Built & First Flight)
├── seed_aircraft_types.py                # loads aircraft_types.csv -> aircraft_types
├── faa_staging.py                        # loads ACFTREF + MASTER -> raw_faa_*
├── dereg_staging.py                      # loads DEREG -> raw_faa_dereg
├── opensky_staging.py                    # loads OpenSky CSV -> raw_opensky_aircraft
├── requirements.txt                      # psycopg2-binary==2.9.13, pytest==9.2.0
├── database.ini                          # local DB creds (gitignored — NEVER commit/print)
├── .env                                  # secrets (gitignored — NEVER commit/print)
├── migrations/
│   ├── initial_schema.sql                # core schema (drops & recreates core tables!)
│   ├── core_schema_updates.sql           # idempotent core updates (variant, role, dedup_key, occurred_at fix)
│   ├── type_map.sql                      # type_map table definition
│   ├── week3_schema_updates.sql          # Week 3: units_built_text, first_flight, estimated_status*, status_overrides
│   ├── faa_staging.sql                   # raw_faa_master, raw_faa_acftref
│   ├── dereg_staging.sql                 # raw_faa_dereg
│   └── opensky_staging.sql               # raw_opensky_aircraft
├── pipeline/
│   ├── load_type_map.py                  # loads type_map.csv -> type_map
│   ├── classify_727.py                   # Boeing 727-100/200 regex classifier
│   ├── classify_747.py                   # Boeing 747-200/400/8 regex classifier
│   ├── classify_boeing.py                # Boeing 757-200, 767-300, 707 regex classifier
│   ├── classify_classic.py               # Douglas DC-3..9, MD-80, BAe 146/RJ, Constellation
│   ├── build_airframes.py                # reconciles staging -> operators, airframes, status_events (+ Week 3 B52/B1 fallback)
│   ├── estimate_status.py                # Week 3: estimated current-use status (offline-first, optional --fetch-opensky)
│   ├── mappings/
│   │   ├── type_map.csv                  # exact-match mapping table (503 rows)
│   │   ├── status_overrides.csv          # Week 3: curated retirements / museum overrides
│   │   └── distinct_727.csv              # exported FAA 727-% spellings (145 rows; header cleaned to in_dereg)
│   └── tests/
│       ├── test_mappings.py              # mapping & classifier tests (incl. 2 live-Postgres checks)
│       ├── test_build_airframes.py       # airframe transform tests
│       ├── test_classify_classic.py      # classic family classifier tests
│       └── test_estimate_status.py       # Week 3: status estimation tests
├── queries/
│   ├── explore_727.sql                   # cleaned 727 discovery + count queries
│   ├── faa_master_acftref_join.sql       # reference MASTER <-> ACFTREF join
│   └── unmapped_candidates.sql           # anti-join to spot unmapped spellings
├── docs/
│   ├── HANDOFF.md                        # agent handoff & next tasks
│   ├── REFERENCE.md                      # this file
│   ├── DATA_NOTES.md                     # per-batch quirks, counts, false positives
│   ├── PIPELINE.md                       # Mermaid diagrams of pipeline & schema
│   ├── WEB_UI_PLAN.md                    # UI planning notes
│   ├── DEPLOYMENT.md                     # Week 3: hosted Postgres/Vercel/Actions guide
│   └── writeup.md                        # day-by-day project journal
└── web/                                  # Next.js 15 App Router + TypeScript + Tailwind v4 + Drizzle
    ├── .env.example                      # DATABASE_URL template (Week 3)
    ├── .env.local                        # local DATABASE_URL (gitignored)
    ├── src/app/                          # /, /types, /types/[id], /explorer, /airframes/[id], /about, /api/search
    ├── src/components/                   # Header, Footer, Badges, GlobalMapClient, SearchLandingClient, ThemeToggle
    ├── src/db/                           # Drizzle client & schema mirror
    ├── src/lib/                          # format helpers & read-only queries
    └── stitch/                           # DESIGN.md & reference screen assets
```

---

## 2. Environment & Commands

- **Python:** `.venv/bin/python` (Python **3.14.2**)
- **Python packages (`requirements.txt`):** `psycopg2-binary==2.9.13`, `pytest==9.2.0`.
- **Node.js:** Node.js 20+ for `web/` (Next.js 15, React 19, TypeScript 5.8, Tailwind CSS v4, Drizzle ORM 0.41, `postgres` 3.4).
- **DB config:** `config.py` reads `database.ini` section `[postgresql]`. Do **not** run `python config.py` in shared logs because its `__main__` block prints the parsed config dict.

```bash
# Activate venv & install dependencies
source .venv/bin/activate
pip install -r requirements.txt

# Staging loaders (CAUTION: each script DROPS and recreates its raw_* table!)
python faa_staging.py
python opensky_staging.py
python dereg_staging.py

# Incremental core migrations (safe on populated tables; never touches raw_*)
psql -f migrations/core_schema_updates.sql
psql -f migrations/type_map.sql
psql -f migrations/week3_schema_updates.sql   # Week 3: run locally to add status columns & status_overrides

# Seed core types & load exact-match type_map (safe to re-run)
python seed_aircraft_types.py
python pipeline/load_type_map.py

# Reconcile staging -> operators, airframes, status_events (idempotent)
python pipeline/build_airframes.py

# Week 3: compute estimated current-use status (offline-first; optional --fetch-opensky)
python pipeline/estimate_status.py
# python pipeline/estimate_status.py --fetch-opensky

# Tests (125 baseline checks passing before Week 3 additions)
pytest -v
# CI command (skips the 2 live-Postgres checks in test_mappings.py):
pytest -v -k "not raw_faa_acftref and not postgres"

# Web UI (requires web/.env.local with DATABASE_URL)
cd web
npm install
npm run typecheck
npm run build
npm run dev

# CAUTION: drops and recreates all core tables
# psql -f migrations/initial_schema.sql
```

All staging scripts share the same pattern:
1. Run `migrations/*_staging.sql` (drop + recreate table).
2. Stream source file with `csv.reader`, strip whitespace, skip blank/short rows.
3. Bulk insert in batches of `5,000` via `psycopg2.extras.execute_values`.
4. Commit once at the end, or rollback on error.

---

## 3. Verified PostgreSQL Schema (`public`)

### Core & Reference Tables (`migrations/initial_schema.sql`, `core_schema_updates.sql`, `type_map.sql`)

| Table | Live Rows | Columns | Constraints / Notes |
| --- | ---: | --- | --- |
| `aircraft_types` | **52** | `id` (int identity PK), `manufacturer` (text NN), `model` (text NN), `variant` (text), `icao_type_code` (text) | `UNIQUE(manufacturer, model)`. Leftover `X-59` row removed; `B721` and `B742` seeded. |
| `type_map` | **503** | `id` (serial PK), `source` (text NN), `raw_mfr` (text NN), `raw_mdl` (text NN), `type_code` (text NN), `variant` (text NN), `role` (text NN, CHECK enum), `notes` (text), `loaded_at` (timestamptz) | `UNIQUE(source, raw_mfr, raw_mdl)`. |
| `operators` | **3,481** | `id` (int identity PK), `name` (text NN), `country` (text, nullable), `icao_code` (text), `iata_code` (text) | `UNIQUE(name)` (`unique_operator_name`). FAA individuals privacy-filtered. |
| `airframes` | **16,139** | `id` (int identity PK), `type_id` (int NN FK→`aircraft_types.id`), `operator_id` (int nullable FK→`operators.id`), `registration` (text), `icao24_hex` (varchar(6)), `serial_number` (text), `built_date` (date), `variant` (text), `role` (text), `dedup_key` (text) | **48/52** types populated. `UNIQUE(dedup_key)`. Indexes: `idx_airframes_icao24_hex`, `idx_airframes_registration`, `idx_airframes_type_id`. |
| `status_events` | **20,516** | `id` (int identity PK), `airframe_id` (int NN FK→`airframes.id` ON DELETE CASCADE), `status` (text NN), `occurred_at` (timestamptz), `source` (text NN), `notes` (text) | Typo fixed (`occured_at` → `occurred_at`). Unique index `idx_status_events_unique` on `(airframe_id, status, COALESCE(occurred_at, '1900-01-01'::timestamptz), source)`. |

### Week 3 Schema Additions (`migrations/week3_schema_updates.sql` — run locally to apply)

- **`aircraft_types`** adds: `units_built_text` (`TEXT`), `first_flight` (`DATE`).
- **`airframes`** adds: `estimated_status` (`TEXT`, indexed via `idx_airframes_estimated_status`), `status_confidence` (`TEXT`), `status_source` (`TEXT`), `last_seen_at` (`TIMESTAMPTZ`), `status_updated_at` (`TIMESTAMPTZ`), `status_notes` (`TEXT`).
- **New table `status_overrides`**: `id` (int identity PK), `match_scope` (`TEXT NN`), `match_value` (`TEXT NN`), `estimated_status` (`TEXT NN`), `confidence` (`TEXT NN`), `notes` (`TEXT`), `source_url` (`TEXT`), `effective_date` (`DATE`), `UNIQUE(match_scope, match_value)`.

### Staging Tables (all data columns `TEXT` + `loaded_at TIMESTAMPTZ DEFAULT NOW()`)

| Table | Live Rows | Data Cols | Source File / Loader | Key Columns |
| --- | ---: | ---: | --- | --- |
| `raw_faa_master` | 317,506 | 34 (+`loaded_at`) | `FAA_data/MASTER.txt` (`faa_staging.py`) | `n_number`, `serial_number`, `mfr_mdl_code`, `eng_mfr_mdl`, `year_mfr`, `type_registrant`, `name`, `street`/`street2`/`city`/`state`/`zip_code`/`region`/`county`/`country`, `last_action_date`, `cert_issue_date`, `certification`, `type_aircraft`, `type_engine`, `status_code`, `mode_s_code`, `fract_owner`, `air_worth_date`, `other_names_1..5`, `expiration_date`, `unique_id`, `kit_mfr`, `kit_model`, `mode_s_code_hex` |
| `raw_faa_acftref` | 94,113 | 13 (+`loaded_at`) | `FAA_data/ACFTREF.txt` (`faa_staging.py`) | `code`, `mfr`, `model`, `type_acft`, `type_eng`, `ac_cat`, `build_cert_ind`, `no_eng`, `no_seats`, `ac_weight`, `speed`, `tc_data_sheet`, `tc_data_holder` |
| `raw_faa_dereg` | 383,553 | 38 (+`loaded_at`) | `FAA_data/DEREG.txt` (`dereg_staging.py`) | `n_number`, `serial_number`, `mfr_mdl_code`, `status_code`, `name`, mail address cols (`*_mail`), `eng_mfr_mdl`, `year_mfr`, `certification`, `region`, `air_worth_date`, `cancel_date`, `mode_s_code`, `indicator_group`, `exp_country`, `last_act_date`, `cert_issue_date`, physical address cols (`*_physical`), `other_names_1..5`, `kit_mfr`, `kit_model`, `mode_s_code_hex` |
| `raw_opensky_aircraft` | 616,675 | 32 (+`loaded_at`) | `aircraft-database-complete-2025-08.csv` (`opensky_staging.py`) | `icao24`, `timestamp`, `acars`, `adsb`, `built`, `category_description`, `country`, `engines`, `first_flight_date`, `first_seen`, `icao_aircraft_class`, `line_number`, `manufacturer_icao`, `manufacturer_name`, `model`, `modes`, `next_reg`, `notes`, `operator`, `operator_callsign`, `operator_iata`, `operator_icao`, `owner`, `prev_reg`, `reg_until`, `registered`, `registration`, `sel_cal`, `serial_number`, `status`, `typecode`, `vdl` |

---

## 4. CSV & Source File Formats

| File | Delimiter / Quoting | Columns | Quirks |
| --- | --- | --- | --- |
| `aircraft_types.csv` | `;` (semicolon), UTF-8 | `Manufacturer;Aircraft Type;ICAO;Variants;Units Built;First Flight` | `Units Built` contains non-numeric text (e.g. `More than 1,000`, `181 conversions`). `ICAO` can contain multiple codes separated by `/` or `–`. Local copy includes both `727-100` (`B721`) and `727-200` (`B722`). |
| `pipeline/mappings/type_map.csv` | `,` (comma) | `source,raw_mfr,raw_mdl,type_code,variant,role,notes` | **503** data rows across curated exact-match mappings; loaded into `type_map`. |
| `pipeline/mappings/status_overrides.csv` | `,` (comma) | Week 3 curated override CSV | Implemented in code; loaded by `pipeline/estimate_status.py` into `status_overrides` (pending local migration). |
| `pipeline/mappings/distinct_727.csv` | `,` (comma) | `mfr,model,in_master,in_dereg` | 145 rows from `WHERE r.model ILIKE '727-%'`. Header cleaned from `indereg` to `in_dereg`. Misses `('BOEING', '727')`. Counts inflated where both tables match due to cross-join. |
| `FAA_data/*.txt` | `,` (comma), UTF-8 BOM (`utf-8-sig`) | Fixed positions (see loader scripts) | Space-padded fields (stripped during load). `mode_s_code_hex` is **uppercase**. Dates are `YYYYMMDD`. |
| OpenSky CSV | `,` (comma), **`quotechar="'"`**, `utf-8-sig` | 32 columns | `icao24` is **lowercase**. `built` blank ~73%, `registered` blank ~90%, `reg_until` blank ~51%. Dates are `YYYY-MM-DD`. |

---

## 5. Normalization & Matching Conventions

**String normalization** (apply to both sides of every comparison/join):
```python
def normalize(value: str) -> str:
    return " ".join(value.upper().split())
```
In SQL: `REGEXP_REPLACE(UPPER(TRIM(col)), '\s+', ' ', 'g')`.

**Identifiers across sources:**
- **ICAO24 hex:** lowercase everywhere (`LOWER(TRIM(mode_s_code_hex))` in FAA matches `LOWER(TRIM(icao24))` in OpenSky).
- **FAA model lookup:** `TRIM(mfr_mdl_code) = TRIM(code)`.
- **Airframe dedup priority (planned):** manufacturer serial number → ICAO24 hex (lowercase) → registration.

**Allowed `role` values** (static "built as", distinct from dynamic "current use"):
`passenger` · `freighter` · `convertible` · `combi` · `military` · `other`

**Boeing 727 target regex rules** (all anchored):

| Pattern | `type_code` | `variant` | `role` | Example |
| --- | --- | --- | --- | --- |
| `^727-\d{2}$` | `B721` | `727-100` | `passenger` | `727-22` |
| `^727-\d{2}C$` | `B721` | `727-100C` | `convertible` | `727-22C` |
| `^727-1[0-9A-Z]{2}$` | `B721` | `727-100` | `passenger` | `727-122`, `727-1F8` |
| `^727-1[0-9A-Z]{2}C$` | `B721` | `727-100C` | `convertible` | `727-121C`, `727-1A7C` |
| `^727-1[0-9A-Z]{2}QC$` | `B721` | `727-100QC` | `convertible` | `727-100QC` |
| `^727-2[0-9A-Z]{2}$` | `B722` | `727-200` | `passenger` | `727-232`, `727-2F2` |
| `^727-2[0-9A-Z]{2}F$` | `B722` | `727-200F` | `freighter` | `727-2S2F` |

---

## 6. Reusable SQL Snippets

### Accurate FAA active vs. deregistered counts (avoids cross-join inflation)

```sql
WITH master_counts AS (
    SELECT TRIM(mfr_mdl_code) AS code, COUNT(*) AS cnt
    FROM raw_faa_master
    GROUP BY 1
),
dereg_counts AS (
    SELECT TRIM(mfr_mdl_code) AS code, COUNT(*) AS cnt
    FROM raw_faa_dereg
    GROUP BY 1
)
SELECT
    UPPER(TRIM(r.mfr))   AS mfr,
    UPPER(TRIM(r.model)) AS model,
    COALESCE(SUM(m.cnt), 0) AS in_master,
    COALESCE(SUM(d.cnt), 0) AS in_dereg
FROM raw_faa_acftref r
LEFT JOIN master_counts m ON m.code = TRIM(r.code)
LEFT JOIN dereg_counts  d ON d.code = TRIM(r.code)
WHERE r.model ILIKE '%727%'
GROUP BY 1, 2
ORDER BY 2;
```

### Find raw spellings for a family (example: DC-10)

```sql
-- FAA ACFTREF
SELECT DISTINCT
    REGEXP_REPLACE(UPPER(TRIM(mfr)), '\s+', ' ', 'g')   AS raw_mfr,
    REGEXP_REPLACE(UPPER(TRIM(model)), '\s+', ' ', 'g') AS raw_mdl
FROM raw_faa_acftref
WHERE model ILIKE '%DC-10%' OR model ILIKE '%DC10%'
   OR model ILIKE '%MD-10%' OR model ILIKE '%KC-10%'
ORDER BY 1, 2;

-- OpenSky
SELECT DISTINCT
    REGEXP_REPLACE(UPPER(TRIM(manufacturer_name)), '\s+', ' ', 'g') AS raw_mfr,
    REGEXP_REPLACE(UPPER(TRIM(model)), '\s+', ' ', 'g')             AS raw_mdl,
    UPPER(TRIM(typecode))                                           AS typecode
FROM raw_opensky_aircraft
WHERE typecode = 'DC10'
   OR model ILIKE '%DC-10%' OR model ILIKE '%DC 10%'
   OR model ILIKE '%MD-10%' OR model ILIKE '%KC-10%'
ORDER BY 1, 2, 3;
```

---

## 7. Data Governance & Hard Rules

- **No destructive DB ops** (`raw_*` edits, drops, schema resets) without owner approval.
- **No secrets in output or git** (`database.ini`, `.env`).
- **Privacy:** never display private individuals' names or addresses from FAA data — organizations only; private owners render as e.g. `"Privately owned, Texas"`.
- **No scraping:** never scrape airfleets, planespotters, ch-aviation, or ATDB.
- **Attribution:** cite FAA Releasable Aircraft Registry, OpenSky Network metadata (non-commercial terms), and Wikidata/Wikipedia.
- **Known lag:** registry/OpenSky operator fields lag retirements (e.g. KC-10A listed under Air Mobility Command after 2024 USAF retirement). Treat current-use status separately from built-as `role`.
