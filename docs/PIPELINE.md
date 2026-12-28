# Still-Flying? — Pipeline Architecture

A visual overview of how raw aviation registry datasets flow into the PostgreSQL core schema.

## 1. End-to-End Flow

```mermaid
flowchart TD
    Raw["Raw: FAA MASTER, ACFTREF, DEREG, OpenSky"] --> Stage["Stage 1: faa/dereg/opensky_staging.py"]
    Seeds["CSVs: aircraft_types (52), type_map (110)"] --> RefLoad["seed_aircraft_types + load_type_map"]
    Stage --> RawDB["Staging DB (all TEXT, ~1.4M rows)"]
    RefLoad --> RefDB["Ref DB: aircraft_types + type_map"]
    RawDB --> Match["Match: type_map + classify_727 / 747"]
    RefDB --> Match
    RawDB -.-> QA["QA: unmapped_candidates.sql + pytest"]
    RefDB -.-> QA
    Match --> Clean["Normalize: hex, N-reg, dates, privacy"]
    Clean --> Merge["Deduplicate via sn:type_id:serial"]
    Merge --> Upsert["Idempotent upsert (ON CONFLICT)"]
    Upsert --> Core["Core DB: 704 ops, 2,673 airframes, 2,976 events"]
```

---

## 2. How One Aircraft Merges (`N823VV` / DC-10)

When the same physical aircraft appears in multiple sources, `build_airframes.py` normalizes each record and merges it under a scoped `dedup_key` (`sn:{type_id}:{serial_number}`):

```mermaid
sequenceDiagram
    participant FAA as FAA
    participant OS as OpenSky
    participant P as Pipeline
    participant DB as Core DB

    FAA->>P: 823VV, AB3DEF, 47823
    P->>P: key sn:12:47823
    OS->>P: N823VV, ab3def, 47823
    P->>P: keep OMEGA AIR
    P->>DB: upsert + 2 events
```

---

## 3. Core Database Schema

```mermaid
erDiagram
    aircraft_types ||--o{ airframes : "classifies"
    operators |o--o{ airframes : "operates (nullable)"
    airframes ||--o{ status_events : "has history"

    aircraft_types {
        int id PK
        text manufacturer
        text model
        text variant
        text icao_type_code
    }

    operators {
        int id PK
        text name UK
        text country
        text icao_code
        text iata_code
    }

    airframes {
        int id PK
        int type_id FK
        int operator_id FK
        text registration
        varchar icao24_hex
        text serial_number
        date built_date
        text variant
        text role
        text dedup_key UK
    }

    status_events {
        int id PK
        int airframe_id FK
        text status
        timestamptz occurred_at
        text source
        text notes
    }

    type_map {
        int id PK
        text source
        text raw_mfr
        text raw_mdl
        text type_code
        text variant
        text role
        text notes
    }
```

---

## 4. Key Design Choices

- **Raw staging stays all `TEXT`:** Bad dates or missing fields never crash a bulk load; parsing happens later in `build_airframes.py`.
- **Hybrid matching:** Exact spellings (DC-10, A310, VC10, L-1011, MiG-21, plus military overrides like `E-4B` and `VC-25A`) live in `pipeline/mappings/type_map.csv`. Systematic Boeing customer-code variants are handled by anchored regexes in `pipeline/classify_727.py` and `pipeline/classify_747.py`.
- **Deduplication priority:**
  1. `sn:{type_id}:{serial}` (prevents cross-type serial collisions like `19283` and preserves distinct planes that reused an N-number).
  2. If `serial` is blank (e.g., some OpenSky rows), link to an existing record with the same `(type_id, icao24_hex)`, then `(type_id, registration)`.
  3. Otherwise fall back to `hex:{type_id}:{icao24}` or `reg:{type_id}:{reg}`.
- **Operator priority:** OpenSky `operator` (1) → FAA `MASTER` org (2) → OpenSky `owner` org (3) → FAA `DEREG` org (4).
- **Privacy:** Individual FAA registrants (`type_registrant = '1'` in `MASTER`, or non-org names in `DEREG`) are never stored by name — they appear as `"Privately owned, <State>"`.
- **Idempotency:** `UNIQUE (name)` on `operators`, `UNIQUE (dedup_key)` on `airframes`, and a functional unique index on `status_events` using `COALESCE(occurred_at, '1900-01-01'::timestamptz)` make re-runs safe (verified: 0 new events on second run).

---

## 5. Running the Pipeline

```bash
# 1. Seed reference tables
python seed_aircraft_types.py
python pipeline/load_type_map.py

# 2. Load raw staging tables (run when source files update)
python faa_staging.py
python dereg_staging.py
python opensky_staging.py

# 3. Apply incremental core schema updates and build hero airframes
python pipeline/build_airframes.py

# 4. Run validation tests
pytest -v
```
