from datetime import date, datetime, timezone
from pathlib import Path
import sys

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "pipeline"))

from build_airframes import (  # noqa: E402
    StatusEvent,
    _merge_airframe,
    normalize_faa_registration,
    normalize_hex,
    normalize_serial,
    parse_faa_date,
    parse_iso_date,
    parse_year_as_date,
    resolve_opensky_typecode_fallback,
    sanitize_faa_operator,
    OperatorInfo,
)


def test_normalizers():
    assert normalize_hex(" A0BEF1 ") == "a0bef1"
    assert normalize_hex("nothex") is None
    assert normalize_hex("") is None
    assert normalize_faa_registration("823vv") == "N823VV"
    assert normalize_faa_registration("N823VV") == "N823VV"
    assert normalize_faa_registration("   ") is None
    assert normalize_serial("  47823  ") == "47823"
    assert normalize_serial("0014") == "14"
    assert normalize_serial("340B-403", "SF34") == "403"
    assert normalize_serial("340B424", "SF34") == "424"
    assert normalize_serial("340A-102", "SF34") == "102"
    assert normalize_serial("188A1123", "L188") == "1123"
    assert normalize_serial("188C-1078", "L188") == "1078"
    assert normalize_serial("") is None


def test_date_parsers():
    assert parse_faa_date("20250131") == datetime(2025, 1, 31, tzinfo=timezone.utc)
    assert parse_faa_date("20250230") is None
    assert parse_faa_date("") is None
    assert parse_year_as_date("1979") == date(1979, 1, 1)
    assert parse_year_as_date("99") is None
    assert parse_iso_date("1979-05-14") == date(1979, 5, 14)
    assert parse_iso_date("1979") == date(1979, 1, 1)


def test_sanitize_faa_operator_privacy():
    # MASTER individual (type_registrant == '1') must never expose name
    op = sanitize_faa_operator("DOE JOHN", "1", "TX", "US")
    assert op is not None
    assert op.name == "Privately owned, Texas"
    assert "DOE" not in op.name

    # MASTER corporation keeps org name
    op_corp = sanitize_faa_operator("Omega Air Inc", "3", "TX", "US")
    assert op_corp is not None
    assert op_corp.name == "OMEGA AIR INC"

    # DEREG (no type_registrant) hides likely person names, keeps orgs
    op_dereg_person = sanitize_faa_operator("SMITH JANE", None, "FL", "US")
    assert op_dereg_person is not None
    assert op_dereg_person.name == "Privately owned, Florida"
    assert "SMITH" not in op_dereg_person.name

    op_dereg_org = sanitize_faa_operator("FEDERAL EXPRESS CORPORATION", None, "TN", "US")
    assert op_dereg_org is not None
    assert op_dereg_org.name == "FEDERAL EXPRESS CORPORATION"


def test_merge_keeps_reused_registration_separate_when_serials_differ():
    records, hex_idx, reg_idx = {}, {}, {}
    _merge_airframe(
        records, hex_idx, reg_idx,
        type_id=14, serial="21455", icao24="a2d23a", reg="N281FL",
        built_date=date(1977, 1, 1), variant="727-200", role="passenger",
        operator=None, operator_priority=99,
        event=StatusEvent("deregistered", None, "faa_dereg"),
    )
    _merge_airframe(
        records, hex_idx, reg_idx,
        type_id=14, serial="20153", icao24="a2d23a", reg="N281FL",
        built_date=date(1970, 1, 1), variant="727-200", role="passenger",
        operator=None, operator_priority=99,
        event=StatusEvent("deregistered", None, "faa_dereg"),
    )
    assert len(records) == 2


def test_merge_links_blank_serial_opensky_row_by_type_and_hex():
    records, hex_idx, reg_idx = {}, {}, {}
    _merge_airframe(
        records, hex_idx, reg_idx,
        type_id=12, serial="47823", icao24="ab3def", reg="N823VV",
        built_date=date(1975, 1, 1), variant="DC-10-30", role="passenger",
        operator=OperatorInfo("OMEGA AIR INC", "US"), operator_priority=2,
        event=StatusEvent("registered", None, "faa_master"),
        prefer_ids=True,
    )
    _merge_airframe(
        records, hex_idx, reg_idx,
        type_id=12, serial=None, icao24="ab3def", reg="N823VV",
        built_date=date(1975, 6, 15), variant="DC-10-30", role="passenger",
        operator=OperatorInfo("OMEGA TANKER", "US", "OAE", None), operator_priority=1,
        event=StatusEvent("listed", None, "opensky"),
    )
    assert len(records) == 1
    rec = next(iter(records.values()))
    # Full OpenSky date beats FAA Jan 1 approximation; priority 1 beats priority 2
    assert rec.built_date == date(1975, 6, 15)
    assert rec.operator is not None and rec.operator.name == "OMEGA TANKER"
    assert len(rec.events) == 2


def test_merge_prevents_cross_type_serial_collision():
    records, hex_idx, reg_idx = {}, {}, {}
    _merge_airframe(
        records, hex_idx, reg_idx,
        type_id=14, serial="19283", icao24="aaaaaa", reg="N7033U",
        built_date=date(1967, 1, 1), variant="727-200", role="passenger",
        operator=None, operator_priority=99, event=None,
    )
    _merge_airframe(
        records, hex_idx, reg_idx,
        type_id=99, serial="19283", icao24="bbbbbb", reg="N123GL",
        built_date=date(1972, 1, 1), variant="ASW-19B", role="other",
        operator=None, operator_priority=99, event=None,
    )
    assert len(records) == 2


def test_resolve_opensky_typecode_fallback():
    # Blank mfr and mdl match known military typecodes (case/whitespace insensitive)
    assert resolve_opensky_typecode_fallback("B52", "", "") == ("B52", "B-52", "military")
    assert resolve_opensky_typecode_fallback(" b52 ", None, "   ") == ("B52", "B-52", "military")
    assert resolve_opensky_typecode_fallback("B1", "", "") == ("B1", "B-1B", "military")
    assert resolve_opensky_typecode_fallback("b1", None, None) == ("B1", "B-1B", "military")

    # Non-blank mfr or mdl must never trigger fallback (avoid false positives like Buccaneer)
    assert resolve_opensky_typecode_fallback("B1", "ADVANCED AVIATION", "BUCCANEER") is None
    assert resolve_opensky_typecode_fallback("B1", "ROCKWELL", "") is None
    assert resolve_opensky_typecode_fallback("B1", "", "B1B") is None
    assert resolve_opensky_typecode_fallback("B52", "BOEING", "") is None

    # Blank mfr and mdl with unknown/unsupported typecodes return None
    for code in ("C172", "B2", "T144", "", None):
        assert resolve_opensky_typecode_fallback(code, "", "") is None
