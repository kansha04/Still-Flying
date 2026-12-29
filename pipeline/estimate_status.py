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


def fetch_opensky_last_seen(
    icao24_hex: str,
    *,
    token: str | None = None,
    lookback_days: int = 30,
    timeout: int = 10,
) -> datetime | None:
    """Query OpenSky /api/flights/aircraft for the latest ADS-B lastSeen timestamp."""
    norm_hex = normalize_hex(icao24_hex)
    if not norm_hex:
        return None

    days = max(1, int(lookback_days))
    end_ts = int(datetime.now(timezone.utc).timestamp())
    begin_ts = end_ts - (days * 86400)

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
        return parse_opensky_last_seen(payload)
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError, OSError):
        return None


def _ensure_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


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
      4. has_faa_master -> 'active', 'medium', 'registry_heuristic'
      5. has_opensky (without faa_master) -> 'unknown', 'low', 'registry_heuristic'
      6. has_faa_dereg (only) -> 'retired', 'medium', 'registry_heuristic'
      7. fallback -> 'unknown', 'low', 'registry_heuristic'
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

    if has_faa_master:
        return StatusEstimate(
            estimated_status="active",
            status_confidence="medium",
            status_source="registry_heuristic",
            last_seen_at=last_seen_at,
            status_notes="Listed in FAA MASTER active registry.",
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


def fetch_airframes(conn, *, limit: int | None = None) -> list[dict]:
    base_sql = """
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
            COALESCE(BOOL_OR(se.source = 'opensky'), FALSE) AS has_opensky
        FROM airframes a
        JOIN aircraft_types t ON a.type_id = t.id
        LEFT JOIN operators o ON a.operator_id = o.id
        LEFT JOIN status_events se ON se.airframe_id = a.id
        GROUP BY
            a.id,
            a.icao24_hex,
            a.registration,
            a.variant,
            a.last_seen_at,
            t.icao_type_code,
            o.name
        ORDER BY a.id
    """
    with conn.cursor() as cur:
        if limit is not None:
            cur.execute(base_sql + " LIMIT %s", (limit,))
        else:
            cur.execute(base_sql)
        rows = cur.fetchall()

    return [
        {
            "id": row[0],
            "icao24_hex": row[1],
            "registration": row[2],
            "variant": row[3],
            "last_seen_at": row[4],
            "icao_type_code": row[5],
            "operator_name": row[6],
            "has_faa_master": row[7],
            "has_faa_dereg": row[8],
            "has_opensky": row[9],
        }
        for row in rows
    ]


def update_airframe_statuses(
    conn,
    updates: list[tuple[int, StatusEstimate]],
    *,
    updated_at: datetime,
) -> int:
    """Update ONLY estimated status columns on airframes (never modifies role)."""
    query = """
        UPDATE airframes
        SET estimated_status = %s,
            status_confidence = %s,
            status_source = %s,
            last_seen_at = %s,
            status_updated_at = %s,
            status_notes = %s
        WHERE id = %s
    """
    with conn.cursor() as cur:
        for airframe_id, est in updates:
            cur.execute(
                query,
                (
                    est.estimated_status,
                    est.status_confidence,
                    est.status_source,
                    est.last_seen_at,
                    updated_at,
                    est.status_notes,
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
        "--fetch-opensky",
        action="store_true",
        help="Fetch recent ADS-B last_seen_at from OpenSky API for airframes with icao24_hex.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=None,
        help="Limit number of airframes processed (useful for testing).",
    )
    parser.add_argument(
        "--lookback-days",
        type=int,
        default=30,
        help="Days to look back when calling OpenSky /api/flights/aircraft (default: 30).",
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
        apply_schema_updates(conn)
        n_overrides = upsert_status_overrides(conn, overrides)
        airframes = fetch_airframes(conn, limit=args.limit)

        token = get_opensky_bearer_token() if args.fetch_opensky else None
        now = datetime.now(timezone.utc)
        opensky_checked = 0
        opensky_hits = 0

        updates: list[tuple[int, StatusEstimate]] = []
        status_counts: Counter[str] = Counter()
        source_counts: Counter[str] = Counter()

        for af in airframes:
            candidate = af
            if (
                args.fetch_opensky
                and af.get("icao24_hex")
                and resolve_override(af, overrides_index) is None
            ):
                opensky_checked += 1
                fetched = fetch_opensky_last_seen(
                    af["icao24_hex"],
                    token=token,
                    lookback_days=args.lookback_days,
                )
                if fetched is not None:
                    opensky_hits += 1
                    existing = _ensure_utc(af.get("last_seen_at"))
                    if existing is None or fetched > existing:
                        candidate = {**af, "last_seen_at": fetched}

            est = estimate_airframe_status(
                candidate,
                overrides_index,
                now=now,
                adsb_fresh_days=args.adsb_fresh_days,
            )
            updates.append((af["id"], est))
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
            print(f"OpenSky lookups: checked={opensky_checked}, hits={opensky_hits}.")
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
