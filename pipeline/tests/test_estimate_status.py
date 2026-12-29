import copy
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "pipeline"))

import estimate_status as es  # noqa: E402

OVERRIDES_CSV = REPO_ROOT / "pipeline" / "mappings" / "status_overrides.csv"
NOW = datetime(2026, 12, 29, 12, 0, 0, tzinfo=timezone.utc)


def test_load_real_status_overrides_csv():
    overrides = es.load_overrides(OVERRIDES_CSV)
    assert len(overrides) >= 5
    keys = {(ov["match_scope"], ov["match_value"]) for ov in overrides}
    assert ("type_variant", "KC-10A") in keys
    assert ("type_code", "CONC") in keys
    assert ("type_code", "VULC") in keys
    assert ("type_code", "COMT") in keys
    assert ("type_code", "LTNG") in keys


def test_load_overrides_normalizes_values(tmp_path):
    csv_file = tmp_path / "overrides.csv"
    csv_file.write_text(
        "match_scope,match_value,estimated_status,confidence,notes,source_url,effective_date\n"
        "icao24_hex, AB3DEF ,museum,high,Museum hull,https://example.com,2024-01-15\n"
        "registration,  n123ab  ,stored,medium,,,\n"
        "type_variant,  kc-10a  ,retired,high,,,\n"
        "type_code,  conc  ,retired,high,,,\n",
        encoding="utf-8",
    )
    rows = es.load_overrides(csv_file)
    assert [r["match_value"] for r in rows] == ["ab3def", "N123AB", "KC-10A", "CONC"]
    assert str(rows[0]["effective_date"]) == "2024-01-15"
    assert rows[1]["effective_date"] is None
    assert rows[1]["notes"] is None


@pytest.mark.parametrize(
    "bad_row",
    [
        "bad_scope,ABC,retired,high,,,\n",
        "icao24_hex,nothex,retired,high,,,\n",
        "type_code,   ,retired,high,,,\n",
        "type_code,CONC,flying,high,,,\n",
        "type_code,CONC,retired,certain,,,\n",
        "type_code,CONC,retired,high,,,not-a-date\n",
    ],
)
def test_load_overrides_rejects_invalid_rows(tmp_path, bad_row):
    csv_file = tmp_path / "bad.csv"
    csv_file.write_text(
        "match_scope,match_value,estimated_status,confidence,notes,source_url,effective_date\n"
        + bad_row,
        encoding="utf-8",
    )
    with pytest.raises(ValueError):
        es.load_overrides(csv_file)


def test_load_overrides_rejects_duplicates(tmp_path):
    csv_file = tmp_path / "dupes.csv"
    csv_file.write_text(
        "match_scope,match_value,estimated_status,confidence,notes,source_url,effective_date\n"
        "type_code,conc,retired,high,,,\n"
        "type_code, CONC ,museum,medium,,,\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="duplicate"):
        es.load_overrides(csv_file)


def test_override_precedence():
    index = es.build_overrides_index(
        [
            {"match_scope": "type_code", "match_value": "DC10", "estimated_status": "unknown", "confidence": "low"},
            {"match_scope": "type_variant", "match_value": "KC-10A", "estimated_status": "retired", "confidence": "high"},
            {"match_scope": "registration", "match_value": "N123AA", "estimated_status": "stored", "confidence": "medium"},
            {"match_scope": "icao24_hex", "match_value": "abcdef", "estimated_status": "museum", "confidence": "high"},
        ]
    )

    af_all = {
        "icao24_hex": "ABCDEF",
        "registration": "n123aa",
        "variant": "KC-10A",
        "icao_type_code": "DC10",
    }
    assert es.resolve_override(af_all, index)["match_scope"] == "icao24_hex"

    af_reg = {**af_all, "icao24_hex": "111111"}
    assert es.resolve_override(af_reg, index)["match_scope"] == "registration"

    af_var = {**af_reg, "registration": "N999ZZ"}
    assert es.resolve_override(af_var, index)["match_scope"] == "type_variant"

    af_type = {**af_var, "variant": "DC-10-30"}
    assert es.resolve_override(af_type, index)["match_scope"] == "type_code"


def test_resolve_override_expands_icao_ranges():
    index = es.build_overrides_index(
        [{"match_scope": "type_code", "match_value": "DC86", "estimated_status": "stored", "confidence": "medium"}]
    )
    af = {"icao_type_code": "DC81–DC87"}
    assert es.resolve_override(af, index)["estimated_status"] == "stored"


def test_kc10a_override_wins_over_opensky_and_faa_master():
    overrides = es.load_overrides(OVERRIDES_CSV)
    index = es.build_overrides_index(overrides)
    af = {
        "icao24_hex": "ae0123",
        "registration": "84-0185",
        "variant": "KC-10A",
        "role": "military",
        "icao_type_code": "DC10",
        "operator_name": "AIR MOBILITY COMMAND",
        "has_faa_master": True,
        "has_opensky": True,
        "last_seen_at": NOW - timedelta(days=5),
    }
    est = es.estimate_airframe_status(af, index, now=NOW)
    assert est.estimated_status == "retired"
    assert est.status_confidence == "high"
    assert est.status_source == "curated_override"


def test_adsb_fresh_vs_stale_threshold():
    empty_index = es.build_overrides_index([])

    fresh = {
        "last_seen_at": NOW - timedelta(days=90),
        "has_faa_dereg": True,
    }
    est_fresh = es.estimate_airframe_status(fresh, empty_index, now=NOW, adsb_fresh_days=90)
    assert est_fresh.estimated_status == "active"
    assert est_fresh.status_confidence == "high"
    assert est_fresh.status_source == "opensky_adsb"

    stale = {
        "last_seen_at": NOW - timedelta(days=91),
        "has_faa_dereg": True,
    }
    est_stale = es.estimate_airframe_status(stale, empty_index, now=NOW, adsb_fresh_days=90)
    assert est_stale.estimated_status == "retired"
    assert est_stale.status_confidence == "medium"
    assert est_stale.status_source == "registry_heuristic"
    assert est_stale.last_seen_at == stale["last_seen_at"]


@pytest.mark.parametrize(
    "payload,expected_ts",
    [
        (
            [{"lastSeen": 1700000000}, {"lastSeen": 1700005000}, {"lastSeen": 1700001000}],
            1700005000,
        ),
        ([{"lastSeen": None}, {"lastSeen": "bad"}, {"lastSeen": True}, {"lastSeen": 1700000100}], 1700000100),
        ([], None),
        (None, None),
        ({"error": "not a list"}, None),
        ([{"lastSeen": -5}, {"lastSeen": float("nan")}, {"lastSeen": float("inf")}], None),
    ],
)
def test_parse_opensky_last_seen(payload, expected_ts):
    result = es.parse_opensky_last_seen(payload)
    if expected_ts is None:
        assert result is None
    else:
        assert result == datetime.fromtimestamp(expected_ts, tz=timezone.utc)


@pytest.mark.parametrize(
    "operator,expected",
    [
        ("National Air and Space Museum", True),
        ("Imperial War Museum Duxford", True),
        ("Collings Foundation Warbird Foundation", True),
        ("Canadian Heritage Warplane", True),
        ("Smithsonian Collection", True),
        ("Commemorative Air Force Memorial", True),
        ("Historic Flight Preservation", True),
        ("FEDEX EXPRESS", False),
        ("Privately owned, Texas", False),
        (None, False),
        ("", False),
    ],
)
def test_is_museum_operator(operator, expected):
    assert es.is_museum_operator(operator) is expected


def test_registry_heuristics_precedence():
    empty_index = es.build_overrides_index([])

    museum = es.estimate_airframe_status(
        {"operator_name": "Aviation Heritage Center", "has_faa_master": True},
        empty_index,
        now=NOW,
    )
    assert (museum.estimated_status, museum.status_confidence, museum.status_source) == (
        "museum",
        "medium",
        "registry_heuristic",
    )

    faa_master = es.estimate_airframe_status(
        {"has_faa_master": True, "has_opensky": True, "has_faa_dereg": True},
        empty_index,
        now=NOW,
    )
    assert (faa_master.estimated_status, faa_master.status_confidence, faa_master.status_source) == (
        "active",
        "medium",
        "registry_heuristic",
    )

    opensky_only = es.estimate_airframe_status(
        {"has_faa_master": False, "has_opensky": True, "has_faa_dereg": True},
        empty_index,
        now=NOW,
    )
    assert (opensky_only.estimated_status, opensky_only.status_confidence, opensky_only.status_source) == (
        "unknown",
        "low",
        "registry_heuristic",
    )

    faa_dereg_only = es.estimate_airframe_status(
        {"has_faa_master": False, "has_opensky": False, "has_faa_dereg": True},
        empty_index,
        now=NOW,
    )
    assert (faa_dereg_only.estimated_status, faa_dereg_only.status_confidence, faa_dereg_only.status_source) == (
        "retired",
        "medium",
        "registry_heuristic",
    )

    fallback = es.estimate_airframe_status({}, empty_index, now=NOW)
    assert (fallback.estimated_status, fallback.status_confidence, fallback.status_source) == (
        "unknown",
        "low",
        "registry_heuristic",
    )


def test_estimate_does_not_mutate_static_role():
    overrides = es.load_overrides(OVERRIDES_CSV)
    index = es.build_overrides_index(overrides)
    airframe = {
        "id": 42,
        "icao24_hex": "a12345",
        "registration": "N12345",
        "variant": "KC-10A",
        "role": "military",
        "icao_type_code": "DC10",
        "has_faa_master": True,
    }
    snapshot = copy.deepcopy(airframe)
    est = es.estimate_airframe_status(airframe, index, now=NOW)
    assert airframe == snapshot
    assert airframe["role"] == "military"
    assert not hasattr(est, "role")
