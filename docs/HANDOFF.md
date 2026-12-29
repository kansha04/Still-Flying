# Still Flying? — Agent Handoff

Read this first, then work through **Next tasks**. Ask the human before doing anything listed under **Do not**.

For exact file-by-file layout, verified table/column schemas, CSV formats, and SQL snippets, see [`REFERENCE.md`](REFERENCE.md).

---

## 1. What this project is

**Still Flying?** is a personal portfolio web app (owner: Tino) that answers: for any aircraft type, do any airframes still exist, where are they, and who operates them?

- Scope: a **curated list of 30–50 classic types** (DC-10, L-1011, 747 Classic, 727, MD-11, Concorde, etc.), done well. Not every type ever.
- Rare types show an individual airframe list; common types show aggregates (counts, top operators, countries).
- It is a portfolio piece, so an honest, visible data pipeline and clear confidence labels matter more than breadth.
- Planned timeline: 6 weeks. Week 1 (setup, schema, raw data staged) and Week 2 (mapping, normalization, 48/52 types reconciled, v1 Web UI) are complete. **Week 3 code (estimated current-use status, curated overrides, `Units Built`/`First Flight`, `B52`/`B1` fallback, CI/deploy setup) is implemented in code; run the migration and scripts locally to populate Postgres.**

---

## 2. Stack and environment (verified)

| Layer | Planned | Actual right now |
| --- | --- | --- |
| Pipeline | Python 3.14 in `.venv`, pandas or Polars, psycopg, pytest | Python **3.14.2** in `.venv`; **`psycopg2-binary==2.9.13`** and **`pytest==9.2.0`** in `requirements.txt` (125 pytest checks passing before Week 3 additions; Week 3 adds `pipeline/tests/test_estimate_status.py`) |
| Database | Local Postgres `stillflying`, schema `public` (hosted Supabase/Neon planned) | Local Postgres `public` schema, connected via **`database.ini`** read by `config.py` (`.env` also exists, both gitignored; `.env.example` and `web/.env.example` added in Week 3) |
| Web | Next.js (App Router) + TypeScript + Tailwind + Drizzle, in `/web` | **`web/` is live locally**: Next.js 15 App Router, TypeScript, Tailwind CSS v4, read-only Drizzle (`postgres-js`); routes `/`, `/types`, `/types/[id]`, `/explorer`, `/airframes/[id]`, `/about`, `/api/search` |
| Scheduling & CI | GitHub Actions nightly cron (Week 3) | Implemented in code: `.github/workflows/ci.yml` (skips the 2 live-Postgres tests via `-k "not raw_faa_acftref and not postgres"`), `.github/workflows/update-status.yml`, and `docs/DEPLOYMENT.md` |
| IDE | PyCharm; database browsed via Database Explorer | Confirmed (`.idea/` present) |

**Secrets:** `database.ini` and `.env` are gitignored. Never print or commit connection strings or credentials.

---

## 3. Current repo & git state

> Note: the repo root currently holds the Week 1 scripts and migrations directly — not under `/pipeline/sql/`. See [`REFERENCE.md`](REFERENCE.md) for the full tree.

**Git status (as of Week 3 sync):**
- `main` is at `08c1f7a` (synced with `origin/main`): full pipeline complete (48/52 types, 16,139 airframes), `web/` v1 Next.js UI built, and `README.md` updated.
- **Modified:**
  - `pipeline/mappings/distinct_727.csv` — kept; CSV header cleaned from `indereg` to `in_dereg`.
  - Docs synced (`docs/HANDOFF.md`, `docs/REFERENCE.md`, `docs/writeup.md`, `docs/DATA_NOTES.md`).
- **Week 3 additions (implemented in code; run migration & scripts locally to populate DB):**
  - `migrations/week3_schema_updates.sql` — adds `units_built_text`, `first_flight` on `aircraft_types`; `estimated_status`, `status_confidence`, `status_source`, `last_seen_at`, `status_updated_at`, `status_notes` on `airframes`; and `status_overrides` table.
  - `pipeline/mappings/status_overrides.csv`, `pipeline/estimate_status.py`, `pipeline/tests/test_estimate_status.py` (offline-first with optional `--fetch-opensky`).
  - `insert.py` + `seed_aircraft_types.py` updated to load `Units Built` and `First Flight`.
  - `pipeline/build_airframes.py` updated with blank-model `B52`/`B1` OpenSky `typecode`-only fallback (tagged in `status_events.notes`).
  - `web/` updated to mirror Week 3 columns, render `EstimatedStatusBadge` on `/airframes/[id]`, and show `Units Built`/`First Flight` on `/types/[id]`.
  - `.github/workflows/ci.yml`, `.github/workflows/update-status.yml`, `.env.example`, `web/.env.example`, `docs/DEPLOYMENT.md`.

---

## 4. Database state (verified read-only)

Schema `public`, **9 populated tables** currently in local Postgres (+ `status_overrides` table pending `migrations/week3_schema_updates.sql`):

| Table | Role | Live rows |
| --- | --- | ---: |
| `raw_faa_master` | Active US registrations (`MASTER.txt`, all `TEXT` + `loaded_at`) | 317,506 |
| `raw_faa_dereg` | Deregistered US aircraft (`DEREG.txt`, all `TEXT` + `loaded_at`) | 383,553 |
| `raw_faa_acftref` | FAA make/model lookup (`ACFTREF.txt`, all `TEXT` + `loaded_at`) | 94,113 |
| `raw_opensky_aircraft` | OpenSky Aug 2025 snapshot (all `TEXT` + `loaded_at`) | 616,675 |
| `aircraft_types` | Curated types table (seeded from `aircraft_types.csv`) | **52** |
| `type_map` | Normalized exact-match mappings (loaded from `pipeline/mappings/type_map.csv`) | **503** |
| `operators` | Core table (organizations + privacy-sanitized private owners) | **3,481** |
| `airframes` | Core table (**48 / 52** `aircraft_types` populated — 100% of mappable types) | **16,139** |
| `status_events` | Core table (`occurred_at` typo fixed; unique index prevents duplicates) | **20,516** |

**Verified gotchas & pending Week 3 DB state:**
- **`aircraft_types`:** **52** rows (`B721` and `B742` seeded from `aircraft_types.csv`; the leftover `X-59` test row has been removed). Week 3 columns `units_built_text` and `first_flight` are pending `migrations/week3_schema_updates.sql` + re-seeding via `seed_aircraft_types.py`.
- **`type_map`:** created and loaded with **503** rows via `migrations/type_map.sql` and `pipeline/load_type_map.py`.
- **`airframes` & `status_events`:** **16,139** airframes across **48/52** types (100% of mappable types before optional `B52`/`B1` typecode fallback), **3,481** operators, and **20,516** status events. Week 3 estimated-status columns and `status_overrides` table are implemented in code and pending local migration/script execution.
- **Join pattern:** `MASTER` and `DEREG` both link to `ACFTREF` via `TRIM(mfr_mdl_code) = TRIM(code)`.
- **OpenSky has both `icao24` and `modes` columns** (lowercase hex). FAA uses `mode_s_code_hex` (uppercase hex). Standardize to lowercase when joining.
- **`aircraft_variants` table is still deferred** (not created yet; see §9).

Full column lists are in [`REFERENCE.md`](REFERENCE.md).

---

## 5. Matching approach (key design)

Raw sources spell the same aircraft many ways, so we map spellings to curated types in a **hybrid** scheme:

1. **Exact-string overrides** in `pipeline/mappings/type_map.csv` (oddballs like DC-10 rows).
2. **Regex rules** per family for systematic names (Boeing customer codes: `727-121C`, `727-2S2F`).
3. Anything unmatched goes into an **unmapped report** for human review.

Normalize both sides before comparing: **uppercase, trim, collapse repeated spaces**.

Target `pipeline/mappings/type_map.csv` header (adding `role`):

```
source,raw_mfr,raw_mdl,type_code,variant,role,notes
```

- `type_code` = ICAO type designator that must exist in `aircraft_types`. **The 727-100 is `B721` and the 727-200 is `B722`** — separate types, not one `B727`.
- `variant` = clean display name (e.g. `727-100C`, `DC-10-30F`, `KC-10A`). One form per variant, used everywhere.
- `role` = what the variant was built as: `passenger`, `freighter`, `convertible`, `combi`, `military`, `other`. Drives the UI variant filter. Freighters are treated as models of their own.

**Boeing designation note** (verify any edge case against data): model number = series digit + two-character alphanumeric customer code + optional suffix (`C` convertible, `QC` quick change, `F` freighter). `F` or `C` can appear inside the customer code itself (e.g. `727-1F8`, `727-2F2`), which anchored patterns handle because they require exactly two code characters before the suffix.

---

## 6. Target rule set for the 727

```python
RULES = [
    (r"^727-\d{2}$",           "B721", "727-100",   "passenger"),
    (r"^727-\d{2}C$",          "B721", "727-100C",  "convertible"),
    (r"^727-1[0-9A-Z]{2}$",    "B721", "727-100",   "passenger"),
    (r"^727-1[0-9A-Z]{2}C$",   "B721", "727-100C",  "convertible"),
    (r"^727-1[0-9A-Z]{2}QC$",  "B721", "727-100QC", "convertible"),
    (r"^727-2[0-9A-Z]{2}$",    "B722", "727-200",   "passenger"),
    (r"^727-2[0-9A-Z]{2}F$",   "B722", "727-200F",  "freighter"),
]
```

Verified against `pipeline/mappings/distinct_727.csv` (145 rows):
- Consolidated `pipeline/classify_727.py` uses the target rules above: **2 unmatched** (`727-C`, `727-C3`).

**Already checked in the DB for `727-C` and `727-C3`:**
- Both exist in `raw_faa_acftref`: `('BOEING', '727-C', '1384022')` and `('BOEING', '727-C3', '1384023')`.
- Both have **0 rows** in `raw_faa_master` and **0 rows** in `raw_faa_dereg`.
- There is also one extra FAA spelling not in `distinct_727.csv`: **`('BOEING', '727')`** (didn't match `ILIKE '727-%'`).

---

## 7. Known issues (verified against files & DB)

### `pipeline/mappings/type_map.csv` (503 rows)

- **Done:** `role` column added (`source,raw_mfr,raw_mdl,type_code,variant,role,notes`); `(KDC-10)` and `MCDONNELL-DOUGLAS` mismatches fixed; expanded across all hero and batch 2–4 types (**503** verified rows in DB, zero duplicate keys), with systematic families handled by regex classifiers (`classify_727.py`, `classify_747.py`, `classify_boeing.py`, `classify_classic.py`).
- **Intentionally excluded false positives:** documented per batch in [`DATA_NOTES.md`](DATA_NOTES.md) (e.g., FAA/OpenSky `AIRCRAFT BUILDERS ASSOC LLC / DC10`, FAA `DASSAULT / AMD-100-C`, OpenSky `RMD 100 / SD (RMD 100)`).
- Note: OpenSky casing varies (`Mcdonnell Douglas`, `Douglas`, `Mcdonnell-douglas`) — normalized in code rather than adding duplicate casing rows.

### Other verified issues
- **`distinct_727.csv` header & counts:** kept for reference; CSV header was cleaned from `indereg` to `in_dereg`. Note its legacy `in_master`/`in_dereg` counts were inflated by a cross-join in an old query — re-export using [queries/explore_727.sql](file:///Users/tinomushayi/PycharmProjects/Still-Flying/queries/explore_727.sql) if exact counts are needed.
- **`aircraft_types.csv` quirks:** semicolon-delimited (`;`) while `type_map.csv` is comma-delimited (`,`); `Units Built` contains text like `More than 1,000` and `181 conversions` (stored as `units_built_text` in Week 3). All 52 types are seeded in Postgres; re-run `seed_aircraft_types.py` after applying `migrations/week3_schema_updates.sql` to populate `units_built_text` and `first_flight`.

---

## 8. Next tasks (in order)

1. ~~**Resolve git housekeeping:**~~ Done — pulled `origin/main`, unstaged `distinct_727`, moved cleaned queries to `queries/explore_727.sql`.
2. ~~**Fix the DC-10 section** of `pipeline/mappings/type_map.csv`~~ Done — 30 rows (`role` added, typos/missing FAA & OpenSky DC-10 rows fixed, verified 100% against DB).
3. **Finish the 727:**
   - ~~Consolidate `type_rules.py` and `pipeline/classify_727.py` into one script/module using the section 6 rules.~~ Done.
   - Rerun `pipeline/classify_727.py` against `distinct_727.csv` (and re-export via `queries/explore_727.sql` if you want exact counts).
   - Confirm only `727-C` and `727-C3` are unmatched, and spot-check `727-1F8` / `727-2F2` come out as `passenger`.
   - ~~Note in `docs/DATA_NOTES.md` that `727-C` and `727-C3` exist in `raw_faa_acftref` with 0 `MASTER`/0 `DEREG` rows, and decide how to handle `('BOEING', '727')`.~~ Done.
4. ~~**Update `aircraft_types`:**~~ Done — `727` split into `B721` and `B722`, `B742` added, leftover `X-59` test row removed (52 types seeded in DB).
- ~~**Install `pytest` and add tests**~~ Done — `pytest==9.2.0` in `requirements.txt`; 34/34 passing in `pipeline/tests/test_mappings.py` (covers `type_map.csv`, Postgres sync, `classify_727`, and `classify_747`).
6. ~~**Loader:**~~ Done — `migrations/type_map.sql` + `pipeline/load_type_map.py` (initially loaded 110 rows; now 503 rows).
7. ~~**Unmapped-candidates query**~~ Done — `queries/unmapped_candidates.sql` (covers all 7 hero families; uses `manufacturer_name` for OpenSky and avoids `%A 310%` matching Cessna 310).
8. ~~**Map the remaining hero types**~~ Done — all 7 hero types covered: DC-10, VC10, L-1011, MiG-21, and A310 mapped in `type_map.csv` (0 real unmapped spellings left); 727 covered by `pipeline/classify_727.py`; 747-200 covered by `pipeline/classify_747.py` (78/78 FAA, 37/38 OpenSky — only blank `('', '')` left) plus `E-4B`/`VC-25A` overrides. Next: map the rest of the curated list in batches of ~10, and build the airframe/operator transform pipeline (`pipeline/`).
9. ~~**Airframe builder (hero types):**~~ Done — `migrations/core_schema_updates.sql` fixed `occured_at` → `occurred_at`, made `operators.country` and `airframes.operator_id` nullable, added `variant`/`role`/`dedup_key`, and enforced idempotency via unique constraints. `pipeline/build_airframes.py` populates **2,673 airframes, 704 operators, 2,976 status_events** (verified 0 new events on re-run; privacy-filters FAA individuals).
10. ~~**Batch 2 (8 types + Web UI plan):**~~ Done — mapped **MD-11, MD-90, A300 (`A30B`/`A306`), Concorde, L-188 Electra, Fokker 70, Fokker 100**, and **747-8** (via extended `classify_747.py`). Core DB now holds **3,962 airframes, 924 operators, 4,870 status_events** (49/49 pytest passing, verified idempotent). Design system & plan saved in [`WEB_UI_PLAN.md`](WEB_UI_PLAN.md).
11. ~~**Batch 3 (9 types):**~~ Done — mapped **A380-800, A340-600, A340-300, Dash 7, F-104, F-4, CV-580, C-46, Saab 340** (`type_map`: 399 rows; **25/52** types populated; **5,847 airframes, 1,420 operators, 7,007 status_events**; 49/49 pytest passing, idempotent).
12. ~~**Serial-normalization polish + Batch 4 (11 rare/classic types):**~~ Done — `normalize_serial` strips `340[AB]-?`, `188[AC]-?`, and leading zeros (collapsing **138 dupes**: `SF34` 575→455, `L188` 176→167, `A388` 263→258, etc.). Mapped **Ju 52, Ford Trimotor, Boeing 377, Comet, Caravelle, An-2, An-12, Lightning, Vulcan, Mosquito, Lancaster** (`type_map`: **503 rows**; **36/52** populated; **6,926 airframes, 1,619 operators, 8,303 status_events**; 49/49 pytest passing, idempotent).
13. ~~**Batch 5 (Boeing 747-400, 757-200, 767-300, 707):**~~ Done — extended `pipeline/classify_747.py` to `B744` (**163/163** FAA, **276/277** OS) and added `pipeline/classify_boeing.py` for `B752`, `B763`, `B701`/`B703` (100% FAA & real OS coverage). Core DB crossed 10k: **40/52** populated, **10,053 airframes, 2,004 operators, 13,403 status_events**; **79/79** pytest passing, idempotent.
14. ~~**Batch 6 (final 8 mappable families):**~~ Done — added manufacturer-gated `pipeline/classify_classic.py` + `pipeline/tests/test_classify_classic.py` and ICAO range expansion (`DC81–DC87`, `DC91–DC95`) in `pipeline/build_airframes.py`, mapping **DC-8, DC-9, MD-80, BAe 146 / Avro RJ, DC-3, DC-4, DC-6, Constellation**. Core DB now holds **16,139 airframes, 3,481 operators, 20,516 status_events** across **48/52** types (100% of mappable types; only `Tu-144`, `B-2`, and blank-model-only `B-52`/`B-1B` remain at 0); **125/125** pytest passing, verified idempotent.
15. ~~**Web UI (`web/`):**~~ Done — scaffolded Next.js 15 App Router + TypeScript + Tailwind v4 + read-only Drizzle (`postgres-js`) implementing the Stitch *Precision Aviation Index* design system (`web/stitch/DESIGN.md`, light gallery + dark cockpit toggle). Built and live-verified against Postgres (16,139 hulls): `/`, `/types`, `/types/[id]`, `/explorer`, `/airframes/[id]`, `/about`, and `/api/search`.
16. ~~**Week 3 code (estimated status, overrides, metadata, CI, deploy docs):**~~ Implemented in code (pending local DB migration & script runs):
    - `migrations/week3_schema_updates.sql` (`units_built_text`, `first_flight`, `airframes` estimated-status columns, `status_overrides` table).
    - `pipeline/mappings/status_overrides.csv`, `pipeline/estimate_status.py` (offline-first with optional `--fetch-opensky`), and `pipeline/tests/test_estimate_status.py`.
    - `insert.py` + `seed_aircraft_types.py` updated to load `Units Built` and `First Flight`.
    - `pipeline/build_airframes.py` updated with blank-model `B52`/`B1` OpenSky `typecode`-only fallback (tagged in `status_events.notes`).
    - `web/` updated to mirror Week 3 columns, show `EstimatedStatusBadge` on `/airframes/[id]`, and show `Units Built`/`First Flight` on `/types/[id]`.
    - `.github/workflows/ci.yml` (skips the 2 live-Postgres tests in `test_mappings.py` via `-k "not raw_faa_acftref and not postgres"`), `.github/workflows/update-status.yml`, `.env.example`, `web/.env.example`, and `docs/DEPLOYMENT.md`.
17. **Remaining manual steps (run locally):**
    - Apply `migrations/week3_schema_updates.sql` to local Postgres.
    - Re-run `python seed_aircraft_types.py` to populate `units_built_text` and `first_flight`.
    - Re-run `python pipeline/build_airframes.py` (picks up blank-model `B52`/`B1` fallback) and `python pipeline/estimate_status.py` (optionally `--fetch-opensky` for live ADS-B last-seen).
    - Run `pytest -v` and verify `web/` locally (`npm run typecheck`, `npm run build`, `npm run dev`).
    - Optional: follow `docs/DEPLOYMENT.md` to deploy Postgres (Supabase/Neon), Next.js (`web/` on Vercel), and GitHub Actions secrets for scheduled `update-status.yml` runs.

---

## 9. Decisions already made

- Load raw data first, clean later; staging tables stay separate from core tables.
- Only map types in the curated list. Unmapped aircraft simply do not appear in the app.
- Hybrid matching (exact overrides + regex rules + unmapped report).
- Variant `role` is static (built as). Airframe **current use** (passenger, cargo, firefighting, stored, museum, scrapped) is a separate, estimated status computed in Week 3 from operator data, OpenSky last-seen, and manual curation. Never conflate the two.
- **Role decisions for converted variants:** converted variants that carry their own variant name use the converted role (`MD-10-10F`/`MD-10-30F` → `freighter`; `KDC-10` → `military` alongside `KC-10A`; `DC-10-10CF`/`DC-10-30CF` → `convertible`). Original build lineage will live in `converted_from_variant_id` later.
- Variants will become their own table (`aircraft_variants`: `type_id`, `name`, `role`, nullable `converted_from_variant_id`) once the CSV approach works. Not needed yet; do not add it without asking.
- Registries lag reality (e.g. OpenSky still lists KC-10A with Air Mobility Command, though the USAF retired its KC-10s in 2024). Do not trust OpenSky operator fields alone for status.

---

## 10. Rules

**Do:**
- Keep changes small and runnable. Show diffs and run tests after each change.
- Normalize strings (upper, trim, collapse spaces) on both sides of every join.
- Record every quirk you find in `docs/DATA_NOTES.md`.
- Mark uncertain facts as uncertain; do not present guesses as sourced.

**Do not:**
- Scrape airfleets, planespotters, ch-aviation, or ATDB (paywalled or no-scrape terms). ATDB may be asked for non-commercial access by the owner, but nothing from it goes in the app without permission.
- Modify or delete the `raw_*` tables, or drop/recreate the database, without asking.
- Display private individuals' names or addresses from the FAA registry. Show organizations only; private owners appear as, e.g., "Privately owned, Texas".
- Commit `.env`, `database.ini`, or secrets.
- Build the web app or `aircraft_variants` table before the matching pipeline works, unless asked.

---

## 11. Data sources and licensing

- **FAA Releasable Aircraft Registry** (free bulk download): open foundation (`MASTER.txt`, `ACFTREF.txt`, `DEREG.txt`).
- **OpenSky Network aircraft metadata** (free for non-commercial use; check current terms) and OpenSky API for last-seen (Week 3). Snapshot currently staged: `aircraft-database-complete-2025-08.csv`.
- **Wikidata/Wikipedia** for type facts and museum survivors.
- Add an attribution page for every source used.

---

## 12. Working style

The owner is a student software engineer learning as they build: explain the *why* briefly, prefer simple solutions over clever ones, and avoid introducing many new concepts at once. Ask before large refactors.
