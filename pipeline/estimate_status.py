"""Estimate current-use status for airframes without modifying static built-as role.

Offline by default: reads curated overrides, existing last_seen_at values, operator
keywords, and registry source flags. Pass --fetch-opensky to query the OpenSky
Network /api/flights/aircraft endpoint (stdlib urllib only).
"""

import argparse
from collections import Counter
import csv
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import json
import math
import os
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "pipeline"))

SCHEMA_UPDATE_PATH = REPO_ROOT / "migrations" / "week3_schema_updates.sql"
OVERRIDES_CSV_PATH = REPO_ROOT / "pipeline" / "mappings" / "status_overrides.csv"

OPENSKY_FLIGHTS_URL = "https://opensky-network.org/api/flights/aircraft"
OPENSKY_TOKEN_URL = (
    "https://auth.opensky-network.org/auth/realms/opensky-network"
    "/protocol/openid-connect/token"
)
OPENSKY_MAX_WINDOW_SECONDS = 172800 - 60

VALID_MATCH_SCOPES = ("icao24_hex", "registration", "type_variant", "type_code")
VALID_STATUSES = ("active", "stored", "retired", "museum", "scrapped", "unknown")
VALID_CONFIDENCES = ("high", "medium", "low")
VALID_SOURCES = ("curated_override", "opensky_adsb", "registry_heuristic")

REQUIRED_OVERRIDE_COLUMNS = (
    "match_scope",
    "match_value",
    "estimated_status",
    "confidence",
)

MUSEUM_KEYWORDS = (
    "MUSEUM",
    "COLLECTION",
    "HERITAGE",
    "MEMORIAL",
    "PRESERVATION",
    "HISTORIC",
    "HISTORICAL",
    "RESTORATION SOCIETY",
    "AVIATION STEM",
    "WARBIRD FOUNDATION",
)
MUSEUM_KEYWORD_RE = re.compile(
    r"\b(" + "|".join(re.escape(word) for word in MUSEUM_KEYWORDS) + r")\b"
)
HEX_RE = re.compile(r"^[0-9a-f]{6}$")


@dataclass(frozen=True)
class StatusEstimate:
    estimated_status: str
    status_confidence: str
    status_source: str
    last_seen_at: datetime | None
    status_notes: str | None


@dataclass(frozen=True)
class OpenSkyLookupResult:
    status: str  # "hit" | "not_found" | "bad_request" | "auth_error" | "rate_limited" | "network_error"
    last_seen_at: datetime | None
    retry_after: float | None = None


def normalize_key(value: str | None) -> str:
    """Uppercase, trim, and collapse repeated whitespace."""
    if not value:
        return ""
    return " ".join(value.upper().split())


def normalize_hex(value: str | None) -> str | None:
    """Normalize a 24-bit ICAO hex code to lowercase 6-char hex, or None."""
    if not value:
        return None
    h = value.strip().lower()
    return h if HEX_RE.fullmatch(h) else None


def expand_icao_codes(raw_code: str | None) -> list[str]:
    """Expand aircraft_types.icao_type_code strings like 'DC81–DC87' or 'A30B / A306'."""
    if not raw_code:
        return []
    upper = raw_code.upper()
    rng = re.fullmatch(r"\s*([A-Z]+)(\d+)\s*[–-]\s*\1(\d+)\s*", upper)
    if rng:
        prefix, start, end = rng.group(1), int(rng.group(2)), int(rng.group(3))
        if start <= end:
            return [f"{prefix}{n}" for n in range(start, end + 1)]
    codes = []
    for part in re.split(r"[/–]", upper):
        cleaned = normalize_key(part)
        if cleaned:
            codes.append(cleaned)
    return codes


def _normalize_override_value(match_scope: str, raw_value: str) -> str:
    if match_scope == "icao24_hex":
        normalized = normalize_hex(raw_value)
        if not normalized:
            raise ValueError(f"Invalid icao24_hex override value: {raw_value!r}")
        return normalized
    normalized = normalize_key(raw_value)
    if not normalized:
        raise ValueError(f"Empty match_value for scope {match_scope!r}")
    return normalized


def load_overrides(csv_path: Path | str = OVERRIDES_CSV_PATH) -> list[dict]:
    """Load and validate curated status overrides from CSV."""
    path = Path(csv_path)
    overrides: list[dict] = []
    seen_keys: set[tuple[str, str]] = set()

    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        fieldnames = reader.fieldnames or []
        missing_cols = [col for col in REQUIRED_OVERRIDE_COLUMNS if col not in fieldnames]
        if missing_cols:
            raise ValueError(f"Missing required override columns: {missing_cols}")

        for line_num, row in enumerate(reader, start=2):
            match_scope = (row.get("match_scope") or "").strip().lower()
            if match_scope not in VALID_MATCH_SCOPES:
                raise ValueError(
                    f"Line {line_num}: invalid match_scope {match_scope!r} "
                    f"(expected one of {VALID_MATCH_SCOPES})"
                )

            raw_value = row.get("match_value") or ""
            try:
                match_value = _normalize_override_value(match_scope, raw_value)
            except ValueError as exc:
                raise ValueError(f"Line {line_num}: {exc}") from exc

            key = (match_scope, match_value)
            if key in seen_keys:
                raise ValueError(f"Line {line_num}: duplicate override key {key}")
            seen_keys.add(key)

            estimated_status = (row.get("estimated_status") or "").strip().lower()
            if estimated_status not in VALID_STATUSES:
                raise ValueError(
                    f"Line {line_num}: invalid estimated_status {estimated_status!r} "
                    f"(expected one of {VALID_STATUSES})"
                )

            confidence = (row.get("confidence") or "").strip().lower()
            if confidence not in VALID_CONFIDENCES:
                raise ValueError(
                    f"Line {line_num}: invalid confidence {confidence!r} "
                    f"(expected one of {VALID_CONFIDENCES})"
                )

            raw_date = (row.get("effective_date") or "").strip()
            effective_date: date | None = None
            if raw_date:
                try:
                    effective_date = date.fromisoformat(raw_date)
                except ValueError as exc:
                    raise ValueError(
                        f"Line {line_num}: invalid effective_date {raw_date!r}"
                    ) from exc

            overrides.append(
                {
                    "match_scope": match_scope,
                    "match_value": match_value,
                    "estimated_status": estimated_status,
                    "confidence": confidence,
                    "notes": (row.get("notes") or "").strip() or None,
                    "source_url": (row.get("source_url") or "").strip() or None,
                    "effective_date": effective_date,
                }
            )

    return overrides


def build_overrides_index(overrides: list[dict]) -> dict[str, dict[str, dict]]:
    """Index overrides by match_scope -> {normalized_match_value: override_dict}."""
    index: dict[str, dict[str, dict]] = {scope: {} for scope in VALID_MATCH_SCOPES}
    for ov in overrides:
        scope = ov["match_scope"]
        value = _normalize_override_value(scope, ov["match_value"])
        index[scope][value] = ov
    return index


def resolve_override(
    airframe: dict,
    overrides_index: dict[str, dict[str, dict]],
) -> dict | None:
    """Resolve highest-precedence curated override for an airframe.

    Precedence: icao24_hex > registration > type_variant > type_code.
    """
    hex_code = normalize_hex(airframe.get("icao24_hex"))
    if hex_code:
        ov = overrides_index.get("icao24_hex", {}).get(hex_code)
        if ov:
            return ov

    reg = normalize_key(airframe.get("registration"))
    if reg:
        ov = overrides_index.get("registration", {}).get(reg)
        if ov:
            return ov

    variant = normalize_key(airframe.get("variant"))
    if variant:
        ov = overrides_index.get("type_variant", {}).get(variant)
        if ov:
            return ov

    raw_type_code = airframe.get("type_code") or airframe.get("icao_type_code")
    for code in expand_icao_codes(raw_type_code):
        ov = overrides_index.get("type_code", {}).get(code)
        if ov:
            return ov

    return None


def is_museum_operator(operator_name: str | None) -> bool:
    """Return True if operator name matches conservative museum/heritage keywords."""
    normalized = normalize_key(operator_name)
    if not normalized:
        return False
    return bool(MUSEUM_KEYWORD_RE.search(normalized))


def parse_opensky_last_seen(payload) -> datetime | None:
    """Extract the latest lastSeen UTC datetime from an OpenSky flights list."""
    if not isinstance(payload, list) or not payload:
        return None

    latest_ts: float | None = None
    for item in payload:
        if not isinstance(item, dict):
            continue
        raw_ts = item.get("lastSeen")
        if isinstance(raw_ts, bool) or not isinstance(raw_ts, (int, float)):
            continue
        if not math.isfinite(raw_ts) or raw_ts < 0:
            continue
        if latest_ts is None or raw_ts > latest_ts:
            latest_ts = float(raw_ts)

    if latest_ts is None:
        return None

    try:
        return datetime.fromtimestamp(latest_ts, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return None


def get_opensky_bearer_token(*, timeout: int = 10) -> str | None:
    """Fetch optional OpenSky OAuth2 bearer token using env vars; return None if unset."""
    client_id = (os.environ.get("OPENSKY_CLIENT_ID") or "").strip()
    client_secret = (os.environ.get("OPENSKY_CLIENT_SECRET") or "").strip()
    if not client_id or not client_secret:
        return None

    body = urllib.parse.urlencode(
        {
            "grant_type": "client_credentials",
            "client_id": client_id,
            "client_secret": client_secret,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        OPENSKY_TOKEN_URL,
        data=body,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "Still-Flying-Pipeline/1.0",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        token = data.get("access_token") if isinstance(data, dict) else None
        return token if isinstance(token, str) and token else None
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError, OSError):
        return None


def _parse_retry_after(raw_value: str | None) -> float | None:
    if raw_value is None:
        return None
    try:
        parsed = float(str(raw_value).strip())
    except ValueError:
        return None
    if not math.isfinite(parsed) or parsed < 0:
        return None
    return parsed


def fetch_opensky_last_seen_result(
    icao24_hex: str,
    *,
    token: str | None = None,
    lookback_days: int = 2,
    timeout: int = 10,
) -> OpenSkyLookupResult:
    """Query OpenSky /api/flights/aircraft and return a structured lookup result."""
    norm_hex = normalize_hex(icao24_hex)
    if not norm_hex:
        return OpenSkyLookupResult(status="bad_request", last_seen_at=None)

    days = max(1, int(lookback_days))
    window_seconds = min(days * 86400, OPENSKY_MAX_WINDOW_SECONDS)
    end_ts = int(datetime.now(timezone.utc).timestamp())
    begin_ts = end_ts - window_seconds

    query = urllib.parse.urlencode(
        {"icao24": norm_hex, "begin": begin_ts, "end": end_ts}
    )
    url = f"{OPENSKY_FLIGHTS_URL}?{query}"

    headers = {"User-Agent": "Still-Flying-Pipeline/1.0"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, headers=headers, method="GET")

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        last_seen = parse_opensky_last_seen(payload)
        if last_seen is not None:
            return OpenSkyLookupResult(status="hit", last_seen_at=last_seen)
        return OpenSkyLookupResult(status="not_found", last_seen_at=None)
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return OpenSkyLookupResult(status="not_found", last_seen_at=None)
        if exc.code == 400:
            return OpenSkyLookupResult(status="bad_request", last_seen_at=None)
        if exc.code in (401, 403):
            return OpenSkyLookupResult(status="auth_error", last_seen_at=None)
        if exc.code == 429:
            raw_retry = exc.headers.get("Retry-After") if exc.headers else None
            return OpenSkyLookupResult(
                status="rate_limited",
                last_seen_at=None,
                retry_after=_parse_retry_after(raw_retry),
            )
        return OpenSkyLookupResult(status="network_error", last_seen_at=None)
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        return OpenSkyLookupResult(status="network_error", last_seen_at=None)


def fetch_opensky_last_seen(
    icao24_hex: str,
    *,
    token: str | None = None,
    lookback_days: int = 2,
    timeout: int = 10,
) -> datetime | None:
    """Query OpenSky /api/flights/aircraft for the latest ADS-B lastSeen timestamp."""
    result = fetch_opensky_last_seen_result(
        icao24_hex,
        token=token,
        lookback_days=lookback_days,
        timeout=timeout,
    )
    return result.last_seen_at


def lookup_opensky_with_retry(
    icao24_hex: str,
    *,
    token: str | None = None,
    lookback_days: int = 2,
    timeout: int = 10,
    sleep_fn=time.sleep,
) -> OpenSkyLookupResult:
    """Call OpenSky once, retrying once with bounded backoff on HTTP 429."""
    result = fetch_opensky_last_seen_result(
        icao24_hex,
        token=token,
        lookback_days=lookback_days,
        timeout=timeout,
    )
    if result.status == "rate_limited":
        backoff = min(result.retry_after or 5.0, 30.0)
        sleep_fn(backoff)
        result = fetch_opensky_last_seen_result(
            icao24_hex,
            token=token,
            lookback_days=lookback_days,
            timeout=timeout,
        )
    return result


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _parse_faa_yyyymmdd(value: str | None) -> date | None:
    """Parse FAA YYYYMMDD date string into a date, or None."""
    if not value:
        return None
    s = value.strip()
    if len(s) == 8 and s.isdigit():
        try:
            return date(int(s[:4]), int(s[4:6]), int(s[6:8]))
        except ValueError:
            return None
    return None


def estimate_airframe_status(
    airframe: dict,
    overrides_index: dict[str, dict[str, dict]],
    *,
    now: datetime | None = None,
    adsb_fresh_days: int = 90,
) -> StatusEstimate:
    """Estimate current-use status for a single airframe without mutating it.

    Precedence:
      1. Curated override -> status_source='curated_override'
      2. Recent ADS-B last_seen_at -> 'active', 'high', 'opensky_adsb'
      3. Museum operator keyword -> 'museum', 'medium', 'registry_heuristic'
      4. Revoked / sale-canceled FAA status_code ('9', '18') -> 'retired', 'high'
      5. Superseded FAA MASTER (faa_dereg event newer than faa_master) -> 'retired', 'medium'
      6. Expired non-citizen cert (status_code='N' + expiration_date < today) -> 'retired', 'medium'
      7. FAA Dealer Certificate (status_code='M') -> 'stored', 'medium'
      8. has_faa_master without airworthiness cert date -> 'unknown', 'low'
      9. has_faa_master -> 'active', 'medium', 'registry_heuristic'
     10. has_opensky (without faa_master) -> 'unknown', 'low', 'registry_heuristic'
     11. has_faa_dereg (only) -> 'retired', 'medium', 'registry_heuristic'
     12. fallback -> 'unknown', 'low', 'registry_heuristic'
    """
    ref_now = _ensure_utc(now) or datetime.now(timezone.utc)
    last_seen_at = _ensure_utc(airframe.get("last_seen_at"))

    override = resolve_override(airframe, overrides_index)
    if override is not None:
        notes = override.get("notes") or (
            f"Override matched {override['match_scope']}={override['match_value']}."
        )
        return StatusEstimate(
            estimated_status=override["estimated_status"],
            status_confidence=override["confidence"],
            status_source="curated_override",
            last_seen_at=last_seen_at,
            status_notes=notes,
        )

    if last_seen_at is not None and (ref_now - last_seen_at) <= timedelta(days=adsb_fresh_days):
        return StatusEstimate(
            estimated_status="active",
            status_confidence="high",
            status_source="opensky_adsb",
            last_seen_at=last_seen_at,
            status_notes=f"Observed via OpenSky ADS-B on {last_seen_at.date().isoformat()}.",
        )

    operator_name = airframe.get("operator_name")
    if is_museum_operator(operator_name):
        return StatusEstimate(
            estimated_status="museum",
            status_confidence="medium",
            status_source="registry_heuristic",
            last_seen_at=last_seen_at,
            status_notes="Operator name matches museum or heritage keyword.",
        )

    has_faa_master = bool(airframe.get("has_faa_master"))
    has_opensky = bool(airframe.get("has_opensky"))
    has_faa_dereg = bool(airframe.get("has_faa_dereg"))

    faa_status_code = normalize_key(airframe.get("faa_status_code"))
    latest_master_at = _ensure_utc(airframe.get("latest_faa_master_at"))
    latest_dereg_at = _ensure_utc(airframe.get("latest_faa_dereg_at"))
    exp_date = _parse_faa_yyyymmdd(airframe.get("faa_expiration_date"))

    if has_faa_master:
        if faa_status_code in ("9", "18"):
            reason = (
                "revoked" if faa_status_code == "9" else "sale reported - canceled"
            )
            return StatusEstimate(
                estimated_status="retired",
                status_confidence="high",
                status_source="registry_heuristic",
                last_seen_at=last_seen_at,
                status_notes=f"FAA MASTER status_code={faa_status_code} ({reason}).",
            )

        if (
            latest_dereg_at is not None
            and latest_master_at is not None
            and latest_dereg_at > latest_master_at
        ):
            return StatusEstimate(
                estimated_status="retired",
                status_confidence="medium",
                status_source="registry_heuristic",
                last_seen_at=last_seen_at,
                status_notes=(
                    f"FAA DEREG event ({latest_dereg_at.date().isoformat()}) is newer "
                    f"than FAA MASTER record ({latest_master_at.date().isoformat()})."
                ),
            )

        if faa_status_code == "N" and exp_date is not None and exp_date < ref_now.date():
            return StatusEstimate(
                estimated_status="retired",
                status_confidence="medium",
                status_source="registry_heuristic",
                last_seen_at=last_seen_at,
                status_notes=(
                    f"FAA registration expired on {exp_date.isoformat()} "
                    "(status_code=N, non-citizen corp flight-hour report missing)."
                ),
            )

        if faa_status_code == "M":
            return StatusEstimate(
                estimated_status="stored",
                status_confidence="medium",
                status_source="registry_heuristic",
                last_seen_at=last_seen_at,
                status_notes="FAA Dealer Certificate (status_code=M; pending delivery).",
            )

        if "faa_air_worth_date" in airframe:
            aw_raw = (airframe.get("faa_air_worth_date") or "").strip()
            if not aw_raw:
                return StatusEstimate(
                    estimated_status="unknown",
                    status_confidence="low",
                    status_source="registry_heuristic",
                    last_seen_at=last_seen_at,
                    status_notes=(
                        "Listed in FAA MASTER without an airworthiness certificate date; "
                        "unverified without recent ADS-B sighting."
                    ),
                )

        return StatusEstimate(
            estimated_status="active",
            status_confidence="medium",
            status_source="registry_heuristic",
            last_seen_at=last_seen_at,
            status_notes=(
                "Listed in FAA MASTER active registry with airworthiness date."
                if "faa_air_worth_date" in airframe
                else "Listed in FAA MASTER active registry."
            ),
        )

    if has_opensky:
        return StatusEstimate(
            estimated_status="unknown",
            status_confidence="low",
            status_source="registry_heuristic",
            last_seen_at=last_seen_at,
            status_notes="Listed in OpenSky metadata snapshot without recent ADS-B sighting.",
        )

    if has_faa_dereg:
        return StatusEstimate(
            estimated_status="retired",
            status_confidence="medium",
            status_source="registry_heuristic",
            last_seen_at=last_seen_at,
            status_notes="Listed in FAA DEREG only (no active registry record).",
        )

    return StatusEstimate(
        estimated_status="unknown",
        status_confidence="low",
        status_source="registry_heuristic",
        last_seen_at=last_seen_at,
        status_notes="Insufficient registry or ADS-B evidence.",
    )


def get_db_connection():
    """Connect using DATABASE_URL env var if set, otherwise config.get_config()."""
    import psycopg2

    database_url = (os.environ.get("DATABASE_URL") or "").strip()
    if database_url:
        try:
            conn = psycopg2.connect(database_url)
            print("Connected to PostgreSQL via DATABASE_URL.")
            return conn
        except Exception:
            print("Failed to connect to PostgreSQL via DATABASE_URL.")
            return None

    from config import get_config
    from connect import connect

    return connect(get_config())


def apply_schema_updates(conn, schema_path: Path = SCHEMA_UPDATE_PATH) -> None:
    with open(schema_path, "r", encoding="utf-8") as f:
        sql = f.read()
    with conn.cursor() as cur:
        cur.execute(sql)


def upsert_status_overrides(conn, overrides: list[dict]) -> int:
    if not overrides:
        return 0
    query = """
        INSERT INTO status_overrides (
            match_scope,
            match_value,
            estimated_status,
            confidence,
            notes,
            source_url,
            effective_date
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (match_scope, match_value) DO UPDATE SET
            estimated_status = EXCLUDED.estimated_status,
            confidence = EXCLUDED.confidence,
            notes = EXCLUDED.notes,
            source_url = EXCLUDED.source_url,
            effective_date = EXCLUDED.effective_date
    """
    with conn.cursor() as cur:
        for ov in overrides:
            cur.execute(
                query,
                (
                    ov["match_scope"],
                    ov["match_value"],
                    ov["estimated_status"],
                    ov["confidence"],
                    ov["notes"],
                    ov["source_url"],
                    ov["effective_date"],
                ),
            )
    return len(overrides)


def build_airframe_dict(
    row: tuple,
    faa_by_n: dict[str, tuple[str | None, str | None, str | None]] | None = None,
) -> dict:
    """Map a fetch_airframes DB row and optional live raw_faa_master map into a dict.

    Only includes 'faa_air_worth_date' when FAA metadata was actually observed (either
    matched from raw_faa_master or persisted on airframes) so unenriched core-only rows
    are not silently downgraded to unknown/low.
    """
    reg_key = re.sub(r"^N", "", normalize_key(row[2])) if row[2] else ""
    has_faa_master = bool(row[7])
    live_faa = faa_by_n.get(reg_key) if (faa_by_n and has_faa_master and reg_key) else None

    db_status_code = row[12]
    db_air_worth_date = row[13]
    db_expiration_date = row[14]
    opensky_checked_at = row[15]

    airframe: dict = {
        "id": row[0],
        "icao24_hex": row[1],
        "registration": row[2],
        "variant": row[3],
        "last_seen_at": row[4],
        "icao_type_code": row[5],
        "operator_name": row[6],
        "has_faa_master": has_faa_master,
        "has_faa_dereg": bool(row[8]),
        "has_opensky": bool(row[9]),
        "latest_faa_master_at": row[10],
        "latest_faa_dereg_at": row[11],
        "opensky_checked_at": opensky_checked_at,
    }

    if live_faa is not None:
        faa_status_code, faa_air_worth_date, faa_expiration_date = live_faa
        airframe["faa_status_code"] = faa_status_code
        airframe["faa_air_worth_date"] = faa_air_worth_date
        airframe["faa_expiration_date"] = faa_expiration_date
        airframe["persist_faa"] = (faa_status_code, faa_air_worth_date, faa_expiration_date)
    elif db_status_code is not None or db_air_worth_date is not None:
        airframe["faa_status_code"] = db_status_code
        airframe["faa_air_worth_date"] = db_air_worth_date
        airframe["faa_expiration_date"] = db_expiration_date
        airframe["persist_faa"] = (db_status_code, db_air_worth_date, db_expiration_date)
    else:
        airframe["persist_faa"] = None

    return airframe


def fetch_airframes(
    conn,
    *,
    limit: int | None = None,
    opensky_only: bool = False,
) -> list[dict]:
    where_clause = ""
    having_clause = ""
    order_clause = "ORDER BY a.id"
    if opensky_only:
        where_clause = """
        WHERE a.icao24_hex IS NOT NULL
          AND a.icao24_hex ~ '^[0-9a-fA-F]{6}$'
          AND COALESCE(a.status_source, '') <> 'curated_override'
          AND COALESCE(a.estimated_status, '') NOT IN ('scrapped', 'museum')
        """
        having_clause = """
        HAVING COALESCE(BOOL_OR(se.source = 'faa_master'), FALSE)
            OR COALESCE(BOOL_OR(se.source = 'opensky'), FALSE)
        """
        order_clause = (
            "ORDER BY a.opensky_checked_at ASC NULLS FIRST, "
            "a.last_seen_at ASC NULLS FIRST, a.id ASC"
        )

    base_sql = f"""
        SELECT
            a.id,
            a.icao24_hex,
            a.registration,
            a.variant,
            a.last_seen_at,
            t.icao_type_code,
            o.name AS operator_name,
            COALESCE(BOOL_OR(se.source = 'faa_master'), FALSE) AS has_faa_master,
            COALESCE(BOOL_OR(se.source = 'faa_dereg'), FALSE) AS has_faa_dereg,
            COALESCE(BOOL_OR(se.source = 'opensky'), FALSE) AS has_opensky,
            MAX(se.occurred_at) FILTER (WHERE se.source = 'faa_master') AS latest_faa_master_at,
            MAX(se.occurred_at) FILTER (WHERE se.source = 'faa_dereg') AS latest_faa_dereg_at,
            a.faa_status_code,
            a.faa_air_worth_date,
            a.faa_expiration_date,
            a.opensky_checked_at
        FROM airframes a
        JOIN aircraft_types t ON a.type_id = t.id
        LEFT JOIN operators o ON a.operator_id = o.id
        LEFT JOIN status_events se ON se.airframe_id = a.id
        {where_clause}
        GROUP BY
            a.id,
            a.icao24_hex,
            a.registration,
            a.variant,
            a.last_seen_at,
            t.icao_type_code,
            o.name,
            a.faa_status_code,
            a.faa_air_worth_date,
            a.faa_expiration_date,
            a.opensky_checked_at
        {having_clause}
        {order_clause}
    """
    with conn.cursor() as cur:
        if limit is not None:
            cur.execute(base_sql + " LIMIT %s", (limit,))
        else:
            cur.execute(base_sql)
        rows = cur.fetchall()

        # Fetch FAA MASTER fields once when raw_faa_master exists (avoids LATERAL scans
        # and stays compatible with core-only production DBs without raw_* tables).
        faa_by_n: dict[str, tuple[str | None, str | None, str | None]] = {}
        n_numbers = sorted(
            {
                re.sub(r"^N", "", normalize_key(row[2]))
                for row in rows
                if row[7] and row[2]
            }
        )
        if n_numbers:
            cur.execute("SELECT to_regclass('public.raw_faa_master') IS NOT NULL")
            has_raw_faa_master = bool(cur.fetchone()[0])
            if has_raw_faa_master:
                cur.execute(
                    """
                    SELECT
                        UPPER(TRIM(n_number)) AS n_key,
                        status_code,
                        air_worth_date,
                        expiration_date,
                        last_action_date
                    FROM raw_faa_master
                    WHERE UPPER(TRIM(n_number)) = ANY(%s)
                    ORDER BY last_action_date ASC NULLS FIRST
                    """,
                    (n_numbers,),
                )
                for n_key, status_code, air_worth_date, expiration_date, _ in cur.fetchall():
                    faa_by_n[n_key] = (status_code, air_worth_date, expiration_date)

    return [build_airframe_dict(row, faa_by_n) for row in rows]


def update_airframe_statuses(
    conn,
    updates: list[tuple],
    *,
    updated_at: datetime,
) -> int:
    """Update ONLY estimated status, FAA metadata, and OpenSky check columns (never role)."""
    query = """
        UPDATE airframes
        SET estimated_status = %s,
            status_confidence = %s,
            status_source = %s,
            last_seen_at = %s,
            status_updated_at = %s,
            status_notes = %s,
            faa_status_code = CASE WHEN %s THEN %s ELSE faa_status_code END,
            faa_air_worth_date = CASE WHEN %s THEN %s ELSE faa_air_worth_date END,
            faa_expiration_date = CASE WHEN %s THEN %s ELSE faa_expiration_date END,
            opensky_checked_at = COALESCE(%s, opensky_checked_at)
        WHERE id = %s
    """
    with conn.cursor() as cur:
        for item in updates:
            if len(item) == 2:
                airframe_id, est = item
                persist_faa = None
                opensky_checked_at = None
            else:
                airframe_id, est, persist_faa, opensky_checked_at = item

            has_faa_meta = persist_faa is not None
            faa_status_code = persist_faa[0] if has_faa_meta else None
            faa_air_worth_date = persist_faa[1] if has_faa_meta else None
            faa_expiration_date = persist_faa[2] if has_faa_meta else None

            cur.execute(
                query,
                (
                    est.estimated_status,
                    est.status_confidence,
                    est.status_source,
                    est.last_seen_at,
                    updated_at,
                    est.status_notes,
                    has_faa_meta,
                    faa_status_code,
                    has_faa_meta,
                    faa_air_worth_date,
                    has_faa_meta,
                    faa_expiration_date,
                    opensky_checked_at,
                    airframe_id,
                ),
            )
    return len(updates)


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Estimate current-use status for Still-Flying airframes."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Compute and print summary counts without committing database writes.",
    )
    parser.add_argument(
        "--skip-migrations",
        action="store_true",
        help="Skip applying migrations/week3_schema_updates.sql (for least-privilege DB roles).",
    )
    parser.add_argument(
        "--fetch-opensky",
        action="store_true",
        help="Fetch recent ADS-B last_seen_at from OpenSky API for eligible airframes.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limit number of airframes processed (or OpenSky lookups when --fetch-opensky is set).",
    )
    parser.add_argument(
        "--lookback-days",
        type=int,
        default=2,
        help="Days to look back when calling OpenSky /api/flights/aircraft (default: 2, capped <48h).",
    )
    parser.add_argument(
        "--request-delay",
        type=float,
        default=0.3,
        help="Seconds to sleep between consecutive OpenSky HTTP requests (default: 0.3).",
    )
    parser.add_argument(
        "--adsb-fresh-days",
        type=int,
        default=90,
        help="Max age in days for last_seen_at to count as active via ADS-B (default: 90).",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    if args.limit is not None and args.limit < 0:
        print("--limit must be non-negative.")
        sys.exit(1)

    overrides = load_overrides(OVERRIDES_CSV_PATH)
    overrides_index = build_overrides_index(overrides)

    conn = get_db_connection()
    if not conn:
        print("Database connection failed. Aborting status estimation.")
        sys.exit(1)

    try:
        if not args.skip_migrations:
            apply_schema_updates(conn)
        n_overrides = upsert_status_overrides(conn, overrides)

        if args.fetch_opensky:
            if args.limit == 0:
                fetch_limit: int | None = 0
            elif args.limit is not None:
                fetch_limit = max(args.limit * 4, args.limit + 500)
            else:
                fetch_limit = None
            airframes = fetch_airframes(conn, limit=fetch_limit, opensky_only=True)
        else:
            airframes = fetch_airframes(conn, limit=args.limit, opensky_only=False)

        token = get_opensky_bearer_token() if args.fetch_opensky else None
        now = datetime.now(timezone.utc)
        opensky_checked = 0
        opensky_hits = 0
        opensky_not_found = 0
        opensky_rate_limited = 0
        opensky_errors = 0
        opensky_short_circuited = False

        updates: list[tuple] = []
        status_counts: Counter[str] = Counter()
        source_counts: Counter[str] = Counter()

        for af in airframes:
            candidate = af
            checked_at: datetime | None = None

            if args.fetch_opensky:
                if args.limit is not None and opensky_checked >= args.limit:
                    break

                if resolve_override(af, overrides_index) is None and af.get("icao24_hex"):
                    if opensky_checked > 0 and args.request_delay > 0:
                        time.sleep(args.request_delay)
                    opensky_checked += 1
                    result = lookup_opensky_with_retry(
                        af["icao24_hex"],
                        token=token,
                        lookback_days=args.lookback_days,
                    )
                    if result.status == "hit":
                        opensky_hits += 1
                        checked_at = now
                        existing = _ensure_utc(af.get("last_seen_at"))
                        if result.last_seen_at is not None and (
                            existing is None or result.last_seen_at > existing
                        ):
                            candidate = {**af, "last_seen_at": result.last_seen_at}
                    elif result.status == "not_found":
                        opensky_not_found += 1
                        checked_at = now
                    elif result.status == "rate_limited":
                        opensky_rate_limited += 1
                        opensky_short_circuited = True
                        break
                    elif result.status == "auth_error":
                        opensky_errors += 1
                        opensky_short_circuited = True
                        break
                    else:
                        opensky_errors += 1

            est = estimate_airframe_status(
                candidate,
                overrides_index,
                now=now,
                adsb_fresh_days=args.adsb_fresh_days,
            )
            updates.append((af["id"], est, af.get("persist_faa"), checked_at))
            status_counts[est.estimated_status] += 1
            source_counts[est.status_source] += 1

        if args.dry_run:
            conn.rollback()
        else:
            update_airframe_statuses(conn, updates, updated_at=now)
            conn.commit()

        mode = "DRY RUN (rolled back)" if args.dry_run else "COMMITTED"
        print(f"Status estimation {mode}: {len(updates)} airframes, {n_overrides} overrides.")
        if args.fetch_opensky:
            print(
                "OpenSky lookups: "
                f"checked={opensky_checked}, "
                f"hits={opensky_hits}, "
                f"not_found={opensky_not_found}, "
                f"rate_limited={opensky_rate_limited}, "
                f"errors={opensky_errors}, "
                f"short_circuited={opensky_short_circuited}."
            )
        print("By estimated_status:", dict(sorted(status_counts.items())))
        print("By status_source:", dict(sorted(source_counts.items())))
    except Exception as exc:
        conn.rollback()
        print(f"Error estimating statuses. Rolled back: {type(exc).__name__}")
        sys.exit(1)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
