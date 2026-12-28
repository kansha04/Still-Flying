import csv
import re
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "pipeline"))

from classify_727 import classify as classify_727  # noqa: E402
from classify_747 import classify as classify_747  # noqa: E402
from classify_boeing import classify as classify_boeing  # noqa: E402
from config import get_config  # noqa: E402
from connect import connect  # noqa: E402

TYPE_MAP_PATH = REPO_ROOT / "pipeline" / "mappings" / "type_map.csv"
AIRCRAFT_TYPES_PATH = REPO_ROOT / "aircraft_types.csv"
ALLOWED_ROLES = {"passenger", "freighter", "convertible", "combi", "military", "other"}


def normalize(value: str) -> str:
    return " ".join(value.upper().split())


def load_type_map_rows():
    with open(TYPE_MAP_PATH, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def load_known_icao_codes_from_csv():
    codes = set()
    with open(AIRCRAFT_TYPES_PATH, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter=";"):
            raw = row["ICAO"].strip()
            for part in re.split(r"[/–]", raw):
                part = part.strip()
                if part:
                    codes.add(part)
    return codes


def test_type_map_codes_exist_in_aircraft_types_csv():
    known_codes = load_known_icao_codes_from_csv()
    rows = load_type_map_rows()
    assert rows, "type_map.csv should not be empty"
    missing = {row["type_code"].strip() for row in rows if row["type_code"].strip() not in known_codes}
    assert not missing, f"type_code values missing from aircraft_types.csv: {sorted(missing)}"


def test_type_map_has_no_duplicate_keys():
    seen = set()
    dupes = []
    for row in load_type_map_rows():
        key = (
            row["source"].strip().lower(),
            normalize(row["raw_mfr"]),
            normalize(row["raw_mdl"]),
        )
        if key in seen:
            dupes.append(key)
        seen.add(key)
    assert not dupes, f"Duplicate (source, raw_mfr, raw_mdl) keys in type_map.csv: {dupes}"


def test_type_map_roles_are_valid():
    invalid = [
        (row["source"], row["raw_mfr"], row["raw_mdl"], row["role"])
        for row in load_type_map_rows()
        if row["role"].strip() not in ALLOWED_ROLES
    ]
    assert not invalid, f"Invalid role values in type_map.csv: {invalid}"


def test_faa_mappings_match_raw_faa_acftref():
    faa_rows = [row for row in load_type_map_rows() if row["source"].strip().lower() == "faa"]
    assert faa_rows, "Expected at least one FAA row in type_map.csv"

    conn = connect(get_config())
    assert conn is not None, "Could not connect to Postgres"
    try:
        with conn.cursor() as cur:
            missing = []
            for row in faa_rows:
                mfr = normalize(row["raw_mfr"])
                mdl = normalize(row["raw_mdl"])
                cur.execute(
                    """
                    SELECT 1
                    FROM raw_faa_acftref
                    WHERE REGEXP_REPLACE(UPPER(TRIM(mfr)), '\\s+', ' ', 'g') = %s
                      AND REGEXP_REPLACE(UPPER(TRIM(model)), '\\s+', ' ', 'g') = %s
                    LIMIT 1
                    """,
                    (mfr, mdl),
                )
                if cur.fetchone() is None:
                    missing.append((mfr, mdl))
        assert not missing, f"FAA mappings not found in raw_faa_acftref: {missing}"
    finally:
        conn.close()


def test_type_map_codes_exist_in_postgres():
    rows = load_type_map_rows()
    conn = connect(get_config())
    assert conn is not None, "Could not connect to Postgres"
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT icao_type_code FROM aircraft_types")
            db_codes = set()
            for (raw,) in cur.fetchall():
                if not raw:
                    continue
                for part in re.split(r"[/–]", raw):
                    part = part.strip()
                    if part:
                        db_codes.add(part)
        missing = {row["type_code"].strip() for row in rows if row["type_code"].strip() not in db_codes}
        assert not missing, f"type_code values missing from Postgres aircraft_types: {sorted(missing)}"
    finally:
        conn.close()


@pytest.mark.parametrize(
    ("raw_model", "expected"),
    [
        ("727-22", ("B721", "727-100", "passenger")),
        ("727-22C", ("B721", "727-100C", "convertible")),
        ("727-121C", ("B721", "727-100C", "convertible")),
        ("727-100QC", ("B721", "727-100QC", "convertible")),
        ("727-1F8", ("B721", "727-100", "passenger")),
        ("727-2F2", ("B722", "727-200", "passenger")),
        ("727-2S2F", ("B722", "727-200F", "freighter")),
        ("  727-121c  ", ("B721", "727-100C", "convertible")),
        ("727-C", None),
        ("727-C3", None),
        ("727", None),
    ],
)
def test_classify_727(raw_model, expected):
    assert classify_727(raw_model) == expected


@pytest.mark.parametrize(
    ("raw_model", "expected"),
    [
        ("747-200", ("B742", "747-200", "passenger")),
        ("747-200B", ("B742", "747-200B", "passenger")),
        ("747-200F", ("B742", "747-200F", "freighter")),
        ("B-747-200F", ("B742", "747-200F", "freighter")),
        ("747 251B", ("B742", "747-200B", "passenger")),
        ("747-238B (BOEING)", ("B742", "747-200B", "passenger")),
        ("747-2D7B", ("B742", "747-200B", "passenger")),
        ("747-21AC", ("B742", "747-200C", "convertible")),
        ("747 21AC SCD", ("B742", "747-200C", "convertible")),
        ("747-2B5F", ("B742", "747-200F", "freighter")),
        ("747 222BF", ("B742", "747-200F", "freighter")),
        ("747-236SF", ("B742", "747-200F", "freighter")),
        ("747-236B(SF)", ("B742", "747-200F", "freighter")),
        ("BOEING 747-2D7B(SF)", ("B742", "747-200F", "freighter")),
        ("E-4B", ("B742", "E-4B", "military")),
        ("VC-25A", ("B742", "VC-25A", "military")),
        ("747-8", ("B748", "747-8", "passenger")),
        ("747 8I", ("B748", "747-8I", "passenger")),
        ("747-8F", ("B748", "747-8F", "freighter")),
        ("B748F", ("B748", "747-8F", "freighter")),
        ("747-830", ("B748", "747-8I", "passenger")),
        ("747-83QF", ("B748", "747-8F", "freighter")),
        ("BOEING 747-87U(F)", ("B748", "747-8F", "freighter")),
        ("BOEING 747-8Z5 (BBJ)", ("B748", "747-8 BBJ", "passenger")),
        ("747 8H0 BBJ", ("B748", "747-8 BBJ", "passenger")),
        ("747-400", ("B744", "747-400", "passenger")),
        ("747-400D", ("B744", "747-400D", "passenger")),
        ("747-400M", ("B744", "747-400M", "combi")),
        ("747 406 SCD", ("B744", "747-400M", "combi")),
        ("747 446FSCD", ("B744", "747-400F", "freighter")),
        ("BOEING 747-412(BCF)", ("B744", "747-400F", "freighter")),
        ("BOEING 747-433(BDSF)", ("B744", "747-400F", "freighter")),
        ("BOEING 747-467ER(F)", ("B744", "747-400F", "freighter")),
        ("BOIENG 747-4H6F", ("B744", "747-400F", "freighter")),
        ("B747- 446(F)", ("B744", "747-400F", "freighter")),
        ("B744", ("B744", "747-400", "passenger")),
        ("747-300", None),
        ("", None),
    ],
)
def test_classify_747(raw_model, expected):
    assert classify_747(raw_model) == expected


@pytest.mark.parametrize(
    ("raw_model", "expected"),
    [
        ("757-200 SERIES", ("B752", "757-200", "passenger")),
        ("757 222/W", ("B752", "757-200", "passenger")),
        ("757-23APF", ("B752", "757-200F", "freighter")),
        ("757-26A /PCF", ("B752", "757-200F", "freighter")),
        ("757-2F8CB", ("B752", "757-200CB", "combi")),
        ("757 2F8C", ("B752", "757-200CB", "combi")),
        ("C-32A", ("B752", "C-32", "military")),
        ("767-323ER", ("B763", "767-300ER", "passenger")),
        ("767-33AER (W)", ("B763", "767-300ER", "passenger")),
        ("BOEING 767-323(ER)(BCF)", ("B763", "767-300F", "freighter")),
        ("BOEING 767-3JHF(ER)", ("B763", "767-300F", "freighter")),
        ("BOEING C-767", ("B763", "C-767", "military")),
        ("707-138B", ("B701", "707-100B", "passenger")),
        ("707-323C", ("B703", "707-300C", "convertible")),
        ("707-436", ("B703", "707-400", "passenger")),
        ("KC-707 3J6C", ("B703", "KC-707", "military")),
        ("TE-8A JOINT STARS", ("B703", "E-8", "military")),
        ("757-300", None),
        ("767-200ER", None),
    ],
)
def test_classify_boeing(raw_model, expected):
    assert classify_boeing(raw_model) == expected
