# Still Flying? — Project Reference

Quick-reference guide to the actual codebase, verified PostgreSQL schema, file formats, conventions, and reusable SQL. For current tasks and decisions, see [`HANDOFF.md`](HANDOFF.md); for per-aircraft data quirks, see [`DATA_NOTES.md`](DATA_NOTES.md).

---

## 1. Repository Layout

```
Still-Flying/
├── aircraft_types.csv                    # 50 curated types (;-delimited)
├── aircraft-database-complete-2025-08.csv # OpenSky snapshot (~108 MB, gitignored)
├── FAA_data/                             # FAA bulk downloads (gitignored)
│   ├── ACFTREF.txt                       # loaded -> raw_faa_acftref
│   ├── MASTER.txt                        # loaded -> raw_faa_master
│   ├── DEREG.txt                         # loaded -> raw_faa_dereg
│   └── DEALER, DOCINDEX, ENGINE, RESERVED.txt  # not used yet
├── config.py                             # reads database.ini [postgresql] section
├── connect.py                            # opens psycopg2 connection
├── insert.py                             # insert_aircraft_type() helper (ON CONFLICT DO NOTHING)
├── seed_aircraft_types.py                # loads aircraft_types.csv -> aircraft_types
├── faa_staging.py                        # loads ACFTREF + MASTER -> raw_faa_*
├── dereg_staging.py                      # loads DEREG -> raw_faa_dereg
├── opensky_staging.py                    # loads OpenSky CSV -> raw_opensky_aircraft
├── requirements.txt                      # psycopg2-binary==2.9.13
├── database.ini                          # local DB creds (gitignored — NEVER commit/print)
├── .env                                  # secrets (gitignored — NEVER commit/print)
├── migrations/
│   ├── initial_schema.sql                # core schema (drops & recreates core tables!)
│   ├── faa_staging.sql                   # raw_faa_master, raw_faa_acftref
│   ├── dereg_staging.sql                 # raw_faa_dereg
│   └── opensky_staging.sql               # raw_opensky_aircraft
├── pipeline/
│   ├── classify_727.py                   # consolidated 727 classifier (uses Path(__file__) relative lookup)
│   └── mappings/
│       ├── type_map.csv                  # exact-match mapping table (30 rows)
│       └── distinct_727.csv              # exported FAA 727-% spellings (145 rows; counts inflated)
├── queries/
│   ├── explore_727.sql                   # cleaned 727 discovery + count queries
│   └── faa_master_acftref_join.sql       # reference MASTER <-> ACFTREF join
├── docs/
│   ├── HANDOFF.md                        # agent handoff & next tasks
│   ├── REFERENCE.md                      # this file
│   ├── DATA_NOTES.md                     # hero-type quirks & counts
│   └── writeup.md                        # day-by-day project journal
└── web/                                  # empty (reserved for future Next.js app)
```

---

## 2. Environment & Commands

- **Python:** `.venv/bin/python` (Python **3.14.2**)
- **Installed packages:** `psycopg2-binary==2.9.13` (`pip` 26.2.1). Not yet installed: `pytest`, `pandas`/`polars`.
- **DB config:** `config.py` reads `database.ini` section `[postgresql]`. Do **not** run `python config.py` in shared logs because its `__main__` block prints the parsed config dict.

```bash
# Activate venv
source .venv/bin/activate

# Seed core types (safe to re-run; ON CONFLICT DO NOTHING)
python seed_aircraft_types.py

# Staging loaders (CAUTION: each script DROPS and recreates its raw_* table!)
python faa_staging.py
python opensky_staging.py
python dereg_staging.py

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

### Core Tables (`migrations/initial_schema.sql`)

| Table | Live Rows | Columns | Constraints / Notes |
| --- | ---: | --- | --- |
| `aircraft_types` | **51** | `id` (int identity PK), `manufacturer` (text NN), `model` (text NN), `variant` (text), `icao_type_code` (text) | `UNIQUE(manufacturer, model)`. Row `id=1` is a leftover test row (`Skunk Works` / `X-59` / `abc9f4`). `id=14` is `Boeing` / `727-200` / `B722` (no `B721` yet). |
| `operators` | 0 | `id` (int identity PK), `name` (text NN), `country` (text NN), `icao_code` (text), `iata_code` (text) | — |
| `airframes` | 0 | `id` (int identity PK), `type_id` (int NN FK→`aircraft_types.id`), `operator_id` (int NN FK→`operators.id`), `registration` (text), `icao24_hex` (varchar(6)), `serial_number` (text), `built_date` (date) | Indexes: `idx_airframes_icao24_hex`, `idx_airframes_registration`, `idx_airframes_type_id`. **`operator_id` is `NOT NULL`** (review before loading unknown/deregistered airframes). |
| `status_events` | 0 | `id` (int identity PK), `airframe_id` (int NN FK→`airframes.id` ON DELETE CASCADE), `status` (text NN), **`occured_at`** (timestamptz), `source` (text NN), `notes` (text) | Note typo: `occured_at` (single `r`). |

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
| `pipeline/mappings/type_map.csv` | `,` (comma) | `source,raw_mfr,raw_mdl,type_code,variant,role,notes` | 30 rows (28 DC-10/MD-10/KC-10 + 2 Boeing 727); verified against DB. |
| `pipeline/mappings/distinct_727.csv` | `,` (comma) | `mfr,model,in_master,indereg` | 145 rows from `WHERE r.model ILIKE '727-%'`. Misses `('BOEING', '727')`. Counts inflated where both tables match due to cross-join. |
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
