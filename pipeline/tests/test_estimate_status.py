import copy
from datetime import datetime, timedelta, timezone
from email.message import Message
import io
import json
from pathlib import Path
import sys
import urllib.error
import urllib.parse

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
        ("Historical Aircraft Restoration Society LLC", True),
        ("KC Aviation STEM Inc", True),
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


def test_faa_master_ghost_heuristics():
    empty_index = es.build_overrides_index([])

    # Revoked (status_code=9) and sale reported - canceled (18) -> retired/high
    revoked = es.estimate_airframe_status(
        {"has_faa_master": True, "faa_status_code": "9", "faa_air_worth_date": ""},
        empty_index,
        now=NOW,
    )
    assert (revoked.estimated_status, revoked.status_confidence) == ("retired", "high")

    canceled = es.estimate_airframe_status(
        {"has_faa_master": True, "faa_status_code": "18"},
        empty_index,
        now=NOW,
    )
    assert (canceled.estimated_status, canceled.status_confidence) == ("retired", "high")

    # DEREG newer than MASTER -> retired/medium (stale ghost)
    superseded = es.estimate_airframe_status(
        {
            "has_faa_master": True,
            "has_faa_dereg": True,
            "faa_status_code": "V",
            "faa_air_worth_date": "19800101",
            "latest_faa_master_at": datetime(1989, 3, 31, tzinfo=timezone.utc),
            "latest_faa_dereg_at": datetime(2013, 8, 23, tzinfo=timezone.utc),
        },
        empty_index,
        now=NOW,
    )
    assert (superseded.estimated_status, superseded.status_confidence) == ("retired", "medium")

    # Legit re-registration (MASTER newer than DEREG) -> active/medium
    reregistered = es.estimate_airframe_status(
        {
            "has_faa_master": True,
            "has_faa_dereg": True,
            "faa_status_code": "V",
            "faa_air_worth_date": "20200501",
            "latest_faa_master_at": datetime(2020, 5, 1, tzinfo=timezone.utc),
            "latest_faa_dereg_at": datetime(1995, 1, 1, tzinfo=timezone.utc),
        },
        empty_index,
        now=NOW,
    )
    assert (reregistered.estimated_status, reregistered.status_confidence) == ("active", "medium")

    # Expired status_code=N -> retired/medium
    expired_n = es.estimate_airframe_status(
        {
            "has_faa_master": True,
            "faa_status_code": "N",
            "faa_expiration_date": "20220731",
            "faa_air_worth_date": "",
        },
        empty_index,
        now=NOW,
    )
    assert (expired_n.estimated_status, expired_n.status_confidence) == ("retired", "medium")

    # Dealer certificate (status_code=M) -> stored/medium
    dealer = es.estimate_airframe_status(
        {"has_faa_master": True, "faa_status_code": "M", "faa_air_worth_date": ""},
        empty_index,
        now=NOW,
    )
    assert (dealer.estimated_status, dealer.status_confidence) == ("stored", "medium")

    # Blank airworthiness date without ADS-B -> unknown/low (downgrades paper regs)
    blank_aw = es.estimate_airframe_status(
        {"has_faa_master": True, "faa_status_code": "V", "faa_air_worth_date": "   "},
        empty_index,
        now=NOW,
    )
    assert (blank_aw.estimated_status, blank_aw.status_confidence) == ("unknown", "low")


def test_real_vc10_and_n707jt_overrides():
    overrides = es.load_overrides(OVERRIDES_CSV)
    index = es.build_overrides_index(overrides)

    n241zd = es.estimate_airframe_status(
        {
            "registration": "N241ZD",
            "icao24_hex": "a235f9",
            "icao_type_code": "VC10",
            "has_faa_master": True,
            "has_opensky": True,
            "faa_status_code": "V",
            "faa_air_worth_date": "",
        },
        index,
        now=NOW,
    )
    assert (n241zd.estimated_status, n241zd.status_confidence, n241zd.status_source) == (
        "scrapped",
        "high",
        "curated_override",
    )

    n707jt = es.estimate_airframe_status(
        {"registration": "N707JT", "icao_type_code": "B701 / B703", "has_faa_master": True},
        index,
        now=NOW,
    )
    assert (n707jt.estimated_status, n707jt.status_confidence, n707jt.status_source) == (
        "museum",
        "high",
        "curated_override",
    )


class _FakeHTTPResponse:
    def __init__(self, payload_obj):
        self._raw = json.dumps(payload_obj).encode("utf-8")

    def read(self):
        return self._raw

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


def _make_http_error(code: int, headers: dict[str, str] | None = None) -> urllib.error.HTTPError:
    msg = Message()
    for k, v in (headers or {}).items():
        msg[k] = v
    return urllib.error.HTTPError(
        url=es.OPENSKY_FLIGHTS_URL,
        code=code,
        msg=f"HTTP {code}",
        hdrs=msg,
        fp=io.BytesIO(b""),
    )


def test_fetch_opensky_last_seen_result_hit_and_window_cap(monkeypatch):
    captured_urls: list[str] = []

    def fake_urlopen(req, timeout=10):
        captured_urls.append(req.full_url)
        return _FakeHTTPResponse([{"lastSeen": 1700001000}, {"lastSeen": 1700005000}])

    monkeypatch.setattr(es.urllib.request, "urlopen", fake_urlopen)

    result = es.fetch_opensky_last_seen_result("AB12CD", token="tok", lookback_days=30)
    assert result.status == "hit"
    assert result.last_seen_at == datetime.fromtimestamp(1700005000, tz=timezone.utc)
    assert result.retry_after is None

    # Verify strict <48h window cap even when lookback_days=30 is passed
    parsed = urllib.parse.urlparse(captured_urls[0])
    params = urllib.parse.parse_qs(parsed.query)
    assert params["icao24"] == ["ab12cd"]
    begin_ts = int(params["begin"][0])
    end_ts = int(params["end"][0])
    assert 0 < (end_ts - begin_ts) <= (172800 - 60)
    assert (end_ts - begin_ts) == (172800 - 60)

    # Backwards-compatible wrapper returns the datetime directly
    assert es.fetch_opensky_last_seen("ab12cd", lookback_days=30) == result.last_seen_at


def test_fetch_opensky_last_seen_result_empty_200_is_not_found(monkeypatch):
    monkeypatch.setattr(es.urllib.request, "urlopen", lambda req, timeout=10: _FakeHTTPResponse([]))
    result = es.fetch_opensky_last_seen_result("ab12cd")
    assert result == es.OpenSkyLookupResult(status="not_found", last_seen_at=None, retry_after=None)


@pytest.mark.parametrize(
    "http_code,headers,expected_status,expected_retry",
    [
        (404, None, "not_found", None),
        (400, None, "bad_request", None),
        (401, None, "auth_error", None),
        (403, None, "auth_error", None),
        (429, {"Retry-After": "12"}, "rate_limited", 12.0),
        (429, {"Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT"}, "rate_limited", None),
        (429, None, "rate_limited", None),
        (503, None, "network_error", None),
    ],
)
def test_fetch_opensky_last_seen_result_http_errors(
    monkeypatch, http_code, headers, expected_status, expected_retry
):
    def fake_urlopen(req, timeout=10):
        raise _make_http_error(http_code, headers=headers)

    monkeypatch.setattr(es.urllib.request, "urlopen", fake_urlopen)
    result = es.fetch_opensky_last_seen_result("ab12cd")
    assert result.status == expected_status
    assert result.last_seen_at is None
    assert result.retry_after == expected_retry


def test_fetch_opensky_last_seen_result_network_and_invalid_hex(monkeypatch):
    called = False

    def fake_urlopen(req, timeout=10):
        nonlocal called
        called = True
        raise urllib.error.URLError("dns failure")

    monkeypatch.setattr(es.urllib.request, "urlopen", fake_urlopen)

    bad_hex = es.fetch_opensky_last_seen_result("not-hex")
    assert bad_hex.status == "bad_request"
    assert bad_hex.last_seen_at is None
    assert called is False

    net_err = es.fetch_opensky_last_seen_result("ab12cd")
    assert net_err.status == "network_error"
    assert net_err.last_seen_at is None
    assert called is True


def test_lookup_opensky_with_retry_backoff_cap(monkeypatch):
    responses = [
        es.OpenSkyLookupResult(status="rate_limited", last_seen_at=None, retry_after=120.0),
        es.OpenSkyLookupResult(status="hit", last_seen_at=NOW),
    ]
    sleeps: list[float] = []

    monkeypatch.setattr(
        es,
        "fetch_opensky_last_seen_result",
        lambda *args, **kwargs: responses.pop(0),
    )

    result = es.lookup_opensky_with_retry("ab12cd", sleep_fn=sleeps.append)
    assert result.status == "hit"
    assert result.last_seen_at == NOW
    assert sleeps == [30.0]

    # Default 5.0s backoff when retry_after is None
    responses_default = [
        es.OpenSkyLookupResult(status="rate_limited", last_seen_at=None, retry_after=None),
        es.OpenSkyLookupResult(status="rate_limited", last_seen_at=None, retry_after=None),
    ]
    sleeps_default: list[float] = []
    monkeypatch.setattr(
        es,
        "fetch_opensky_last_seen_result",
        lambda *args, **kwargs: responses_default.pop(0),
    )
    result2 = es.lookup_opensky_with_retry("ab12cd", sleep_fn=sleeps_default.append)
    assert result2.status == "rate_limited"
    assert sleeps_default == [5.0]


def _make_db_row(
    *,
    airframe_id: int = 1,
    icao24_hex: str | None = "a12345",
    registration: str | None = "N12345",
    variant: str | None = "B707-320B",
    last_seen_at: datetime | None = None,
    icao_type_code: str = "B703",
    operator_name: str | None = "ACME AIR",
    has_faa_master: bool = True,
    has_faa_dereg: bool = False,
    has_opensky: bool = False,
    latest_faa_master_at: datetime | None = None,
    latest_faa_dereg_at: datetime | None = None,
    faa_status_code: str | None = None,
    faa_air_worth_date: str | None = None,
    faa_expiration_date: str | None = None,
    opensky_checked_at: datetime | None = None,
) -> tuple:
    return (
        airframe_id,
        icao24_hex,
        registration,
        variant,
        last_seen_at,
        icao_type_code,
        operator_name,
        has_faa_master,
        has_faa_dereg,
        has_opensky,
        latest_faa_master_at,
        latest_faa_dereg_at,
        faa_status_code,
        faa_air_worth_date,
        faa_expiration_date,
        opensky_checked_at,
    )


def test_build_airframe_dict_core_only_avoids_silent_downgrade():
    empty_index = es.build_overrides_index([])

    # Unenriched core-only row: no raw_faa_master, DB faa_* columns are NULL
    unenriched_row = _make_db_row(has_faa_master=True)
    af_unenriched = es.build_airframe_dict(unenriched_row, faa_by_n={})
    assert "faa_air_worth_date" not in af_unenriched
    assert af_unenriched["persist_faa"] is None

    est_unenriched = es.estimate_airframe_status(af_unenriched, empty_index, now=NOW)
    assert (est_unenriched.estimated_status, est_unenriched.status_confidence) == ("active", "medium")

    # Core-only enriched row with persisted blank air_worth_date -> unknown/low
    blank_aw_row = _make_db_row(
        has_faa_master=True,
        faa_status_code="V",
        faa_air_worth_date="",
        faa_expiration_date="20280101",
    )
    af_blank = es.build_airframe_dict(blank_aw_row, faa_by_n={})
    assert "faa_air_worth_date" in af_blank
    assert af_blank["faa_air_worth_date"] == ""
    assert af_blank["persist_faa"] == ("V", "", "20280101")
    est_blank = es.estimate_airframe_status(af_blank, empty_index, now=NOW)
    assert (est_blank.estimated_status, est_blank.status_confidence) == ("unknown", "low")


@pytest.mark.parametrize(
    "status_code,air_worth_date,expiration_date,expected_status,expected_conf",
    [
        ("9", None, None, "retired", "high"),
        ("M", "", None, "stored", "medium"),
        ("N", "", "20220101", "retired", "medium"),
        ("V", "20200101", "20280101", "active", "medium"),
    ],
)
def test_build_airframe_dict_persisted_faa_codes_in_core_only_db(
    status_code, air_worth_date, expiration_date, expected_status, expected_conf
):
    empty_index = es.build_overrides_index([])
    row = _make_db_row(
        has_faa_master=True,
        faa_status_code=status_code,
        faa_air_worth_date=air_worth_date,
        faa_expiration_date=expiration_date,
    )
    af = es.build_airframe_dict(row, faa_by_n={})
    assert "faa_air_worth_date" in af
    assert af["persist_faa"] == (status_code, air_worth_date, expiration_date)
    est = es.estimate_airframe_status(af, empty_index, now=NOW)
    assert (est.estimated_status, est.status_confidence) == (expected_status, expected_conf)


def test_build_airframe_dict_live_raw_faa_master_overlays_db():
    empty_index = es.build_overrides_index([])
    row = _make_db_row(
        registration="N555AB",
        has_faa_master=True,
        faa_status_code=None,
        faa_air_worth_date=None,
        faa_expiration_date=None,
    )
    af_live = es.build_airframe_dict(row, faa_by_n={"555AB": ("V", "20190615", "20290615")})
    assert af_live["faa_status_code"] == "V"
    assert af_live["faa_air_worth_date"] == "20190615"
    assert af_live["faa_expiration_date"] == "20290615"
    assert af_live["persist_faa"] == ("V", "20190615", "20290615")
    est_live = es.estimate_airframe_status(af_live, empty_index, now=NOW)
    assert (est_live.estimated_status, est_live.status_confidence) == ("active", "medium")

    # Live raw_faa_master blank air_worth_date triggers unknown/low
    af_live_blank = es.build_airframe_dict(row, faa_by_n={"555AB": ("V", "   ", "20290615")})
    est_live_blank = es.estimate_airframe_status(af_live_blank, empty_index, now=NOW)
    assert (est_live_blank.estimated_status, est_live_blank.status_confidence) == ("unknown", "low")


class _FakeCursor:
    def __init__(self, *, rows=None, has_raw_faa=False, raw_faa_rows=None):
        self._rows = rows or []
        self._has_raw_faa = has_raw_faa
        self._raw_faa_rows = raw_faa_rows or []
        self.executed: list[tuple[str, tuple | None]] = []
        self._last_mode: str = ""

    def execute(self, sql, params=None):
        self.executed.append((sql, params))
        if "to_regclass('public.raw_faa_master')" in sql:
            self._last_mode = "regclass"
        elif "FROM raw_faa_master" in sql:
            self._last_mode = "raw_faa"
        elif "FROM airframes a" in sql:
            self._last_mode = "airframes"
        else:
            self._last_mode = "other"

    def fetchone(self):
        if self._last_mode == "regclass":
            return (self._has_raw_faa,)
        return None

    def fetchall(self):
        if self._last_mode == "airframes":
            return self._rows
        if self._last_mode == "raw_faa":
            return self._raw_faa_rows
        return []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class _FakeConn:
    def __init__(self, cursor: _FakeCursor):
        self._cursor = cursor
        self.committed = False
        self.rolled_back = False
        self.closed = False

    def cursor(self):
        return self._cursor

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        self.closed = True


def test_fetch_airframes_skips_raw_faa_master_when_absent_and_filters_opensky():
    row = _make_db_row(airframe_id=10, registration="N100AA", has_faa_master=True)
    cur = _FakeCursor(rows=[row], has_raw_faa=False)
    conn = _FakeConn(cur)

    airframes = es.fetch_airframes(conn, limit=25, opensky_only=True)
    assert len(airframes) == 1
    assert "faa_air_worth_date" not in airframes[0]

    sqls = [sql for sql, _ in cur.executed]
    assert any("to_regclass('public.raw_faa_master')" in s for s in sqls)
    assert not any("FROM raw_faa_master" in s for s in sqls)

    main_sql = sqls[0]
    assert "a.opensky_checked_at ASC NULLS FIRST" in main_sql
    assert "COALESCE(a.status_source, '') <> 'curated_override'" in main_sql
    assert "('scrapped', 'museum')" in main_sql
    assert "HAVING COALESCE(BOOL_OR(se.source = 'faa_master'), FALSE)" in main_sql
    assert "LIMIT %s" in main_sql


def test_update_airframe_statuses_persists_faa_and_opensky_never_role():
    cur = _FakeCursor()
    conn = _FakeConn(cur)
    est = es.StatusEstimate(
        estimated_status="active",
        status_confidence="high",
        status_source="opensky_adsb",
        last_seen_at=NOW,
        status_notes="Observed via OpenSky ADS-B.",
    )
    count = es.update_airframe_statuses(
        conn,
        [(7, est, ("V", "20200101", "20280101"), NOW)],
        updated_at=NOW,
    )
    assert count == 1
    sql, params = cur.executed[0]
    assert "role" not in sql.lower()
    assert "faa_status_code" in sql
    assert "faa_air_worth_date" in sql
    assert "faa_expiration_date" in sql
    assert "opensky_checked_at" in sql
    assert params[-1] == 7
    assert params[-2] == NOW


def test_parse_args_defaults_and_flags():
    defaults = es.parse_args([])
    assert defaults.dry_run is False
    assert defaults.skip_migrations is False
    assert defaults.fetch_opensky is False
    assert defaults.limit is None
    assert defaults.lookback_days == 2
    assert defaults.request_delay == pytest.approx(0.3)
    assert defaults.adsb_fresh_days == 90

    custom = es.parse_args(
        [
            "--skip-migrations",
            "--fetch-opensky",
            "--limit",
            "50",
            "--lookback-days",
            "1",
            "--request-delay",
            "0.5",
            "--dry-run",
        ]
    )
    assert custom.skip_migrations is True
    assert custom.fetch_opensky is True
    assert custom.limit == 50
    assert custom.lookback_days == 1
    assert custom.request_delay == pytest.approx(0.5)
    assert custom.dry_run is True


def test_main_skip_migrations_and_opensky_short_circuit_commits_hits(monkeypatch, capsys):
    cur = _FakeCursor()
    conn = _FakeConn(cur)
    migrations_called = False
    captured_updates: list[tuple] = []

    def fake_apply_migrations(_conn):
        nonlocal migrations_called
        migrations_called = True

    monkeypatch.setattr(es, "get_db_connection", lambda: conn)
    monkeypatch.setattr(es, "apply_schema_updates", fake_apply_migrations)
    monkeypatch.setattr(es, "upsert_status_overrides", lambda _c, ovs: len(ovs))
    monkeypatch.setattr(es, "get_opensky_bearer_token", lambda: "fake-token")
    monkeypatch.setattr(es.time, "sleep", lambda _s: None)

    airframes = [
        # Newly overridden in CSV -> should NOT eat into OpenSky --limit or call OpenSky
        {
            "id": 1,
            "icao24_hex": "aa0001",
            "registration": "N707JT",
            "variant": None,
            "last_seen_at": None,
            "icao_type_code": "B703",
            "operator_name": None,
            "has_faa_master": True,
            "has_faa_dereg": False,
            "has_opensky": True,
            "latest_faa_master_at": None,
            "latest_faa_dereg_at": None,
            "opensky_checked_at": None,
            "persist_faa": None,
        },
        # Hit -> stamped opensky_checked_at, committed
        {
            "id": 2,
            "icao24_hex": "aa0002",
            "registration": "N10002",
            "variant": None,
            "last_seen_at": None,
            "icao_type_code": "B703",
            "operator_name": None,
            "has_faa_master": True,
            "has_faa_dereg": False,
            "has_opensky": True,
            "latest_faa_master_at": None,
            "latest_faa_dereg_at": None,
            "opensky_checked_at": None,
            "persist_faa": ("V", "20200101", "20280101"),
        },
        # Not found -> stamped opensky_checked_at, committed
        {
            "id": 3,
            "icao24_hex": "aa0003",
            "registration": "N10003",
            "variant": None,
            "last_seen_at": None,
            "icao_type_code": "B703",
            "operator_name": None,
            "has_faa_master": True,
            "has_faa_dereg": False,
            "has_opensky": True,
            "latest_faa_master_at": None,
            "latest_faa_dereg_at": None,
            "opensky_checked_at": None,
            "persist_faa": None,
        },
        # Rate limited -> short-circuits; NOT stamped, NOT committed
        {
            "id": 4,
            "icao24_hex": "aa0004",
            "registration": "N10004",
            "variant": None,
            "last_seen_at": None,
            "icao_type_code": "B703",
            "operator_name": None,
            "has_faa_master": True,
            "has_faa_dereg": False,
            "has_opensky": True,
            "latest_faa_master_at": None,
            "latest_faa_dereg_at": None,
            "opensky_checked_at": None,
            "persist_faa": None,
        },
        # Never queried because of short-circuit
        {
            "id": 5,
            "icao24_hex": "aa0005",
            "registration": "N10005",
            "variant": None,
            "last_seen_at": None,
            "icao_type_code": "B703",
            "operator_name": None,
            "has_faa_master": True,
            "has_faa_dereg": False,
            "has_opensky": True,
            "latest_faa_master_at": None,
            "latest_faa_dereg_at": None,
            "opensky_checked_at": None,
            "persist_faa": None,
        },
    ]

    monkeypatch.setattr(es, "fetch_airframes", lambda _c, limit=None, opensky_only=False: airframes)

    queried_hexes: list[str] = []
    lookup_map = {
        "aa0002": es.OpenSkyLookupResult(status="hit", last_seen_at=datetime.now(timezone.utc)),
        "aa0003": es.OpenSkyLookupResult(status="not_found", last_seen_at=None),
        "aa0004": es.OpenSkyLookupResult(status="rate_limited", last_seen_at=None, retry_after=1.0),
    }

    def fake_lookup(icao24_hex, **kwargs):
        queried_hexes.append(icao24_hex)
        return lookup_map[icao24_hex]

    monkeypatch.setattr(es, "lookup_opensky_with_retry", fake_lookup)
    monkeypatch.setattr(
        es,
        "update_airframe_statuses",
        lambda _c, updates, updated_at: captured_updates.extend(updates) or len(updates),
    )

    es.main(["--skip-migrations", "--fetch-opensky", "--limit", "5", "--request-delay", "0"])

    assert migrations_called is False
    assert conn.committed is True
    assert queried_hexes == ["aa0002", "aa0003", "aa0004"]

    by_id = {item[0]: item for item in captured_updates}
    assert set(by_id.keys()) == {1, 2, 3}
    # Overridden row not stamped with opensky_checked_at
    assert by_id[1][1].status_source == "curated_override"
    assert by_id[1][3] is None
    # Hit row stamped and updated to opensky_adsb active/high
    assert by_id[2][1].status_source == "opensky_adsb"
    assert by_id[2][3] is not None
    # Not found row stamped
    assert by_id[3][3] is not None
    # Rate-limited row #4 and unqueried #5 not stamped or updated
    assert 4 not in by_id
    assert 5 not in by_id

    out = capsys.readouterr().out
    assert "checked=3, hits=1, not_found=1, rate_limited=1, errors=0, short_circuited=True." in out
