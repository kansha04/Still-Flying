# Hero Types

## 1. McDonnell Douglas DC-10
In `raw_opensky_aircraft` the model is usually noted as `DC-10-XX`, for example, 'DC-10-40' sometimes also followed by an 'F'(freight) or 'I'(intercontinental). `typecode` is generally consistent as 'DC10'.
*Additional Quirk:* The `DC10` typecode in Opensky also heavily features upgraded or military variants like `MD-10-10F`, `MD-10-30F`, and the `KC-10A Extender`. In the FAA databases, there are only ~26 active DC-10 registrations but over 250 deregistered records.
## 2. Boeing 727
In `raw_opensky_aircraft` the model is usually noted as `727-2XX`, where XX is a customer code suffix added by Boeing. For example, '727-225' is a 727-200 made for Eastern Airlines. Customer code is generally followed by a feature modifier such as 'RE'(re-engined) or 'W'(winglets). `typecode` also consistent as 'B722'. Missing quite a few `built` values.

*Additional FAA quirks:*
- Customer codes later shifted from 2 digits to 2 alphanumeric characters (e.g., `727-1A0`, `727-1F8`, `727-2F2`, `727-2S2F`), so regex rules must match `[0-9A-Z]{2}` on 3-character series models (`-1XX` / `-2XX`) while keeping `\d{2}` on the legacy 2-character short form (`727-XX`).
- `727-C` (`1384022`) and `727-C3` (`1384023`) appear in `raw_faa_acftref` but have **0 rows** in both `raw_faa_master` and `raw_faa_dereg` (left unmapped).
- Generic `('BOEING', '727')` (`1384001`) has 0 `MASTER` rows and **4 `DEREG` rows** (`N745EV`, `N797AJ`, `N7033U`, `N7035U`). Cross-checking OpenSky shows mixed series (e.g. serial `22609` is a `B722` `727 2X3F`), so `'727'` is left unmapped rather than guessing `B721` vs. `B722`.
- That same 4-row check caught two key reconciliation hazards for airframe deduplication: N-numbers/ICAO24 hexes get reused after deregistration (`a96287` / `N7033U` later belongs to a Beechcraft `B300C`), and bare `serial_number` collides across manufacturers (`19283` also matches a glider `ASW 19 B`).
## 3. Airbus A310
Manufacturer ICAO is mostly consistent. In `raw_opensky_aircraft` the model is usually noted as `A310-XXX` or `A310 XXX` (e.g. `A310-304`, `A310 304`), sometimes with an `AIRBUS` prefix, `(AIRBUS)` suffix, or modifiers like `MRTT`, `ET`, or `F`. Military tanker conversions also appear as `CC-150 304/MRTT`. Missing quite a few `registered` values. *Data-quality quirks:* OpenSky contains 1 false positive (`DIAMOND AIRCRAFT INDUSTRIES GMBH / DA 62 (DIAMOND)`) mistagged with `typecode = A310`, 2 real `AIRBUS INDUSTRIE / A310-308 (AIRBUS)` rows mistagged with `B350` and `CL60`, and 14 rows with blank manufacturer and model under `typecode = A310`.
## 4. Vickers VC10
Only 4 found in `raw_opensky_aircraft`, and the same 4 appear as active US registrations in `raw_faa_master` (all registered to `AEROVISION LLC`: `N147ZA`, `N148ZA`, `N150ZA`, `N241ZD`). Manufacturer ICAO is not listed in any database; the manufacturer name appears as `VICKERS-ARMSTRONGS (ACFT) LTD` or `VICKERS-ARMSTRONGS LTD`. The model is usually noted as `VC10 K3` with one exception being `VC10 TYPE 1151`. Registration is filled along with `reg_until` (ex. `2029-01-31`), which corresponds to `expiration_date` (ex. `20290131`) in `raw_faa_master`. Serial numbers also match across tables.
## 5. Mikoyan Gurevich MIG-21
Around 29 examples found in `raw_opensky_aircraft`. Mfr ICAO is consistent (`MIKOYAN`) as well as mfr name. The `model` has a few variants which are identified using feature identifiers like the other planes mentioned above. Examples include, `MIG-21 UM`, `MIG-21R` or `MiG-21 MF-75`. `registration` or in the `raw_faa_master` table's `n_number` is also very consistent and matches. *Serial-prefix quirk:* `N9307` (`ace8f6`) appears with serial `96004307` in one source and `004307` in the other (suffix matches, prefix truncated), leaving 2 rows when keying on exact `(type_id, serial_number)`.



## 6. Lockheed L-1011 TriStar
Very sparse in the active databases. In `raw_opensky_aircraft`, there are only about 11 records mentioning L-1011 or TriStar (and only 7 under the `L101` typecode, with 100% of them missing the `built` field). The model formatting is usually `L-1011-XXX` (e.g., `L-1011-385-1`). In `raw_faa_master` there are only 4 active registrations, but significantly more (187) appear in the `raw_faa_dereg` deregistered table. *False positive:* `BASTROP AIRCRAFT INC / TRISTAR DBL 1000` (1 dereg row) matches `ILIKE '%TRISTAR%'` but is not an L-1011.

## 7. Boeing 747-200
In `raw_opensky_aircraft`, the 747-200 follows the same naming convention as the 727, using a Boeing customer code suffix as `747-2XX` (e.g., `747-251F`, `747-230F`, `747-281B`). Opensky models sometimes use a space instead of a hyphen (`747 251B`), add a `BOEING ` prefix or `(BOEING)` suffix, or append freighter/combi tags like `BF`, `SF`, `B(SF)`, or `SCD`. The typecode is typically `B742`, which also notably covers military variants like the `E-4B` and `VC-25A` (Air Force One), and 16 records have a completely blank model string. In FAA `raw_faa_acftref`, `747-243B` appears under two distinct codes (`1384830` and `1384861`), and `B-747-200F` uses a leading `B-`. `B742` was initially missing from `aircraft_types.csv` and has now been added. In the FAA `raw_faa_master` table, there are only 5 active registrations, compared to 226 in `raw_faa_dereg`.

## General Data Quirks & Missing Fields
*   **Missing Built/Registration Dates (Opensky):** Missing data is a significant issue in Opensky. For example, across all records, `built` is blank in ~73% of rows, `registered` is blank in ~90%, and `reg_until` is blank in ~51%.
*   **Missing Year of Mfr (FAA):** While much more complete, the FAA `raw_faa_master` table still has the `year_mfr` missing or blank in about 22% of its records.

> [!note]
ICAO24 Hex Addresses
> In the `raw_opensky_aircraft` database these are found under the `icao24` columns and are always in lowercase (ex. a0bef1) however in the FAA databases these are found under the column `mode_s_code_hex` and are all in uppercase (ex. A0BEF1). This is likely a source-format convention. When doing PostgresQL JOINs will be best to standardize lowercase.

## Record Counts by Hero Type

Counts queried from `raw_opensky_aircraft` (by typecode), `raw_faa_master` (active registrations), and `raw_faa_dereg` (deregistered records).

| Hero Type         | Typecode / Filter          | OpenSky | FAA Master (active) | FAA Dereg |
|-------------------|----------------------------|--------:|--------------------:|----------:|
| McDonnell Douglas DC-10   | `DC10`              |     149 |                  26 |       258 |
| Boeing 727        | `B722`                     |     109 |                  37 |     1,571 |
| Airbus A310       | `A310`                     |     103 |                   4 |       109 |
| Vickers VC10      | model ILIKE `VC10%`        |       4 |                   4 |         0 |
| Mikoyan MiG-21    | `MG21`                     |      29 |                  23 |        21 |
| Lockheed L-1011 TriStar | `L101`             |       7 |                   4 |       187 |
| Boeing 747-200    | `B742`                     |      56 |                   7 |       238 |

> [!note] 
Foreign Aircraft
> Vickers VC10 was previously noted as having 0 FAA records, but `raw_faa_master` actually contains all 4 airframes under `AEROVISION LLC` (`N147ZA`, `N148ZA`, `N150ZA`, `N241ZD`). MiG-21 FAA counts use model name matching (`MIG 21%` / `MIG-21%`) across `raw_faa_acftref`.*


## Batch 2 Notes (MD-11, MD-90, A300, Concorde, L-188, Fokker 70/100, 747-8)
- **A300 false positives:** `STARDUSTER SA300` / `STARDUSTER TOO SA300` (homebuilt biplane), `EXTRA EA-300`, and `CAMERON A-300` (balloon) match `%A300%` / `%A-300%` unless filtered by Airbus manufacturer. `A300 B4-608ST` Beluga (`A3ST`) is excluded from `A306`.
- **MD-90 false positives:** OpenSky matches `MD-900`/`MD-902` Explorer helicopters and `IL-76 MD-90A` unless filtered to McDonnell Douglas / Boeing.
- **L-188 Electra serial quirk:** Reconciled count is **176** vs. 170 built due to inconsistent serial formatting across FAA/OpenSky (e.g. `188A1123` vs `188C-1078` on `N5538`, `1091` vs `188C1080` on `N5539`, and `188A-XXXX` vs bare `XXXX` serials).
- **Fokker 100 false positives:** FAA `F.27MK 100` (F27 turboprop) and `F.28 MK 1000` (F28 Fellowship) are excluded; only `F.28 MK 0100` maps to `F100`.
- **747-8 (`B748`):** Extended `pipeline/classify_747.py` to handle both `B742` and `B748` (`101/101` FAA matched, `79/80` OpenSky matched; only blank `('', '')` unmatched). Note reconciled count is **159** vs. 155 production units — worth checking for serial prefix mismatches in a later pass.

## Batch 3 Notes (A380-800, A340-600, A340-300, Dash 7, F-104, F-4, CV-580, C-46, Saab 340)
- **OpenSky mistagged false positives excluded:** `AMAZON.COM SERVICES LLC / MK27-2` (drone), `CESSNA 340A`, `AMATEUR BUILT / HEVLE CLASSIC`, and a `BD-500-1A10` (A220) were tagged `SF34`. `DOUGLAS TRUDEAU / DJI PHANTOM 2 VISION` matched `DOUGLAS` + `PHANTOM`. `AIRBUS S A S / A380-841` has 1 row mistagged `C750` (not mapped with `typecode`, matched safely by manufacturer+model).
- **Saab 340 (`SF34`) serial format overcount:** Reconciled count is **575** vs. 459 built because FAA/OpenSky disagree on prefixes (e.g., `340B-403` vs `403`, `340A-102` vs `102`, `340B424` vs `424` sharing the exact same `icao24_hex` and registration). A future `normalize_serial` pass stripping `340[AB]-?` / `188[AC]-?` prefixes and leading zeros on numeric serials will collapse SF34, L-188, and A388 duplicates cleanly.
- **A380-800 (`A388`):** Reconciled count is **263** vs. 254 built (0 duplicate registrations; check leading-zero serials like `0014` vs `14` and test/re-registered airframes in the dedup polish pass).
- **CV-580 (`CVLT`):** OpenSky tags converted Convair 340/440 airframes as `CVLT` under `CONSOLIDATED VULTEE` / `GENERAL DYNAMICS`; mapped explicitly with conversion notes.
- **Notable role splits:** `DHC-7 RC-7B` → `military`; `Saab 340 AEW` → `military`; `Saab 340AF/BF` → `freighter`; `C-46` military transports (`A/D/E/F`) → `military`, civil conversions (`CW-20T`, `C-46R`) → `freighter`.

## Serial Normalization Polish & Batch 4 Notes (11 rare/classic types)
- **Serial-normalization polish (`normalize_serial` in `pipeline/build_airframes.py`):** Stripping `340[AB]-?` (`SF34`), `188[AC]-?` (`L188`), and leading zeros on purely numeric serials collapsed **138 duplicate airframes** across existing types: `SF34` **575 → 455** (459 built), `L188` **176 → 167** (170 built), `A388` **263 → 258** (254 built), `A300` **409 → 404**, `A343` **170 → 165**, `DHC7` **82 → 80**, `A346` **94 → 93**.
- **False positives excluded:** `BOEING / 737-377` (737-300, not Stratocruiser), `FLIGHTSTAR FS21000` / `PS21000` / `CARAVELLE CLIPPER` (ultralights), `MOSQUITO XE` / `XET` / `AIR` (ultralight helicopters), and `BUCCANEER` ultralights matching `B1B`.
- **Blank-only OpenSky military types:** `B-52` (59 rows) and `B-1B` (7 rows) exist in OpenSky with blank manufacturer and model (only `typecode = B52` / `B1`), so they remain unmapped by string lookup. `B-2` and `Tu-144` have **0 rows** in both FAA and OpenSky.
- **License-built mappings included:** Spanish `CASA 352L` under `JU52`, Polish `PZL-MIELEC` / `WSK-MIELEC` under `AN2`, Canadian `VICTORY AIRCRAFT` Mk.X under `LANC`.
- **Notable role splits:** `377 SG`/`MG`/`PG` (Guppy conversions) → `freighter`, `HP-B-377` → `other`, `AN-12 PPS` → `military`, `An-2P`/`TP` → `passenger`, agricultural/utility An-2s → `other`.

## Batch 5 Notes (Boeing 747-400, 757-200, 767-300, 707)
- **Extended `pipeline/classify_747.py` to `B744`:** Handles `747-400D`, `M`/`SCD` (combi), `F`/`BCF`/`BDSF`/`SF`/`ERF`/`UF`/`FSCD` (freighter), `B744` / `B744F`, plus OpenSky typos (`BOIENG`, `BEOING`, `B747- 446(F)`). Verified **163/163** FAA and **276/277** OpenSky (only blank `('', '')` unmatched).
- **Added `pipeline/classify_boeing.py` (`B752`, `B763`, `B701`/`B703`):**
  - `757-200`: **53/53** FAA, **164/164** real OpenSky (`C-32A/B`, `C-23B` → `military`; `CB`/`C` → `combi`; `PF`/`PCF`/`SF`/`F` → `freighter`). Mistagged `Cessna 177B`, `Cirrus SR20`, `727-225` excluded.
  - `767-300`: **83/83** FAA, **212/212** real OpenSky (`C-767` → `military`; `ER`/`(W)` handled; `F`/`BCF`/`BDSF`/`SF` incl. `F(ER)` → `freighter`). Mistagged `Bell 429`, `Cessna 525`, `Sonex Legacy`, `SGS 1-26E`, and `"BOEING (VARIOUS 767 777 787 MODELS)"` excluded.
  - `707`: **79/79** FAA, **24/24** OpenSky (`KC-707`, `E-8C`, `TE-8A` → `military`; `707-1XX`/`2XX` → `B701`; `707-3XX`/`4XX`/`700C` → `B703`).
- **Count check:** `757-200` = **988** (matches ~994 built across -200/-200PF/-200M), `767-300` = **987** (1,000+ built), `747-400` = **595** (694 built), `707` = **557** (865 built).

## Batch 6 Notes (DC-8, DC-9, MD-80, BAe 146 / Avro RJ, DC-3, DC-4, DC-6, Constellation)
- **Added manufacturer-gated `pipeline/classify_classic.py`** (+ 46 tests in `pipeline/tests/test_classify_classic.py`) and expanded ICAO range parsing (`DC81–DC87`, `DC91–DC95`) in `pipeline/build_airframes.py`.
- **Why manufacturer gating matters here:** Short model strings like `RJ-32`, `C-97` (Boeing Stratofreighter), `EMD8R9`, and `EMB-500` (mistagged `B461` in OpenSky) collide with homebuilts or other types if matched without manufacturer checks.
- **Count check (all 8 under real-world production totals):** `DC-3` **2,027**, `MD-80` **1,103** (1,191 built), `DC-9` **806** (976 built), `DC-6` **529** (704 built), `DC-4` **522** (1,241 built), `DC-8` **494** (556 built), `Constellation` **312** (856 built), `BAe 146 / Avro RJ` **293** (394 built).
- **Catalog complete (`48 / 52` populated):** The only 4 remaining types with 0 mapped airframes are `Tu-144` (0 raw rows), `B-2 Spirit` (0 raw rows), `B-52 Stratofortress` (59 blank-model OpenSky rows), and `B-1B Lancer` (7 blank-model OpenSky rows).

## Week 3 Status & Coverage Notes

*(Implemented in code; run `migrations/week3_schema_updates.sql`, `seed_aircraft_types.py`, `pipeline/build_airframes.py`, and `pipeline/estimate_status.py` locally to populate Postgres.)*

- **Curated fleet retirements (`pipeline/mappings/status_overrides.csv`):** Registry and OpenSky metadata lag real-world retirements (for example, OpenSky still lists KC-10A airframes under Air Mobility Command after the USAF retired them in September 2024). Curated overrides cover verified fleet-wide retirements so dynamic `estimated_status` does not overstate active fleets:
  - **KC-10A** (retired September 2024)
  - **Concorde** (retired 2003)
  - **Avro Vulcan** (last flight / retired 2015)
  - **de Havilland Comet** (retired)
  - **English Electric Lightning** (retired)
- **Blank-model `B-52` / `B-1B` fallback vs. zero-row types:** `pipeline/build_airframes.py` now includes an OpenSky `typecode`-only fallback for blank-model **`B52`** (**59** rows) and **`B1`** (**7** rows), tagged in `status_events.notes` so downstream consumers can distinguish them from full manufacturer+model matches. **`Tu-144`** and **`B-2 Spirit`** still have **0** raw rows in both FAA and OpenSky staging tables.
- **`N9307` MiG-21 serial quirk:** As noted in §5 above, `N9307` (`ace8f6`) appears with serial `96004307` in one source and truncated `004307` in the other. This single edge case is intentionally left documented rather than riskily generalizing arbitrary serial-prefix stripping across other types.
