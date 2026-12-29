from dataclasses import dataclass, field
from datetime import date, datetime, timezone
from pathlib import Path
import re
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "pipeline"))

from classify_727 import classify as classify_727  # noqa: E402
from classify_747 import classify as classify_747  # noqa: E402
from classify_boeing import classify as classify_boeing  # noqa: E402
from classify_classic import classify as classify_classic  # noqa: E402
from config import get_config  # noqa: E402
from connect import connect  # noqa: E402

SCHEMA_UPDATE_PATH = REPO_ROOT / "migrations" / "core_schema_updates.sql"

# Conservative list of words indicating an organization rather than a private individual
# (used for FAA DEREG rows, which lack MASTER's type_registrant column).
ORG_KEYWORDS = (
    "LLC", "INC", "CORP", "CORPORATION", "LTD", "LIMITED", "COMPANY", "CO",
    "AIRLINES", "AIRLINE", "AIRWAYS", "AVIATION", "AERO", "AIR", "JET", "JETS",
    "CARGO", "EXPRESS", "FREIGHT", "TRANSPORT", "SERVICES", "MANAGEMENT",
    "TRUST", "TRUSTEE", "BANK", "CAPITAL", "LEASING", "FINANCIAL", "HOLDINGS",
    "PARTNERS", "GROUP", "ENTERPRISES", "ASSOCIATES", "FOUNDATION", "MUSEUM",
    "UNIVERSITY", "COLLEGE", "SCHOOL", "DEPARTMENT", "GOVERNMENT", "AUTHORITY",
    "FORCE", "ARMY", "NAVY", "MINISTRY", "STATE", "CITY", "COUNTY", "US",
    "USA", "UNITED STATES", "FEDERAL", "NATIONAL", "INTERNATIONAL", "SYSTEMS",
    "INDUSTRIES", "VENTURES", "INVESTMENTS", "DEVELOPMENT", "FLIGHT", "FLYING",
)
ORG_KEYWORD_RE = re.compile(r"\b(" + "|".join(re.escape(w) for w in ORG_KEYWORDS) + r")\b")

# Two-letter US state abbreviations for friendlier private-owner labels (e.g. "TX" -> "Texas")
US_STATES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas",
    "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware",
    "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii",
    "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa",
    "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine",
    "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota",
    "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska",
    "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico",
    "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio",
    "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island",
    "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas",
    "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington",
    "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}


@dataclass
class OperatorInfo:
    name: str
    country: str | None = None
    icao_code: str | None = None
    iata_code: str | None = None


@dataclass
class StatusEvent:
    status: str
    occurred_at: datetime | None
    source: str
    notes: str | None = None


@dataclass
class AirframeRecord:
    dedup_key: str
    type_id: int
    serial_number: str | None = None
    icao24_hex: str | None = None
    registration: str | None = None
    built_date: date | None = None
    variant: str | None = None
    role: str | None = None
    operator: OperatorInfo | None = None
    operator_priority: int = 99  # lower wins
    events: list[StatusEvent] = field(default_factory=list)


def normalize_key(value: str | None) -> str:
    if not value:
        return ""
    return " ".join(value.upper().split())


def normalize_serial(value: str | None, type_code: str | None = None) -> str | None:
    s = normalize_key(value)
    if not s:
        return None
    if type_code == "SF34":
        s = re.sub(r"^340[AB]-?(\d+)$", r"\1", s)
    elif type_code == "L188":
        s = re.sub(r"^188[AC]-?(\d+)$", r"\1", s)
    if s.isdigit():
        s = s.lstrip("0") or "0"
    return s


def normalize_hex(value: str | None) -> str | None:
    if not value:
        return None
    h = value.strip().lower()
    if re.fullmatch(r"[0-9a-f]{6}", h):
        return h
    return None


def normalize_faa_registration(n_number: str | None) -> str | None:
    if not n_number:
        return None
    n = n_number.strip().upper()
    if not n:
        return None
    return n if n.startswith("N") else f"N{n}"


def normalize_registration(reg: str | None) -> str | None:
    if not reg:
        return None
    r = reg.strip().upper()
    return r if r else None


def parse_faa_date(value: str | None) -> datetime | None:
    """Parse FAA YYYYMMDD date string into UTC midnight datetime, or None."""
    if not value:
        return None
    s = value.strip()
    if len(s) == 8 and s.isdigit():
        try:
            dt = date(int(s[:4]), int(s[4:6]), int(s[6:8]))
            return datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def parse_year_as_date(value: str | None) -> date | None:
    """Parse a 4-digit manufacturing year into Jan 1 of that year."""
    if not value:
        return None
    s = value.strip()
    if len(s) == 4 and s.isdigit():
        year = int(s)
        if 1900 <= year <= 2100:
            return date(year, 1, 1)
    return None


def parse_iso_date(value: str | None) -> date | None:
    """Parse OpenSky YYYY-MM-DD (or YYYY) built string into a date."""
    if not value:
        return None
    s = value.strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        try:
            return date.fromisoformat(s)
        except ValueError:
            return None
    return parse_year_as_date(s)


def parse_iso_timestamp(value: str | None) -> datetime | None:
    """Parse OpenSky timestamp/first_seen string into UTC datetime."""
    if not value:
        return None
    s = value.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(s)
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        d = parse_iso_date(s)
        if d:
            return datetime(d.year, d.month, d.day, tzinfo=timezone.utc)
        return None


def format_private_owner(state: str | None, country: str | None = None) -> str:
    st = (state or "").strip().upper()
    if st in US_STATES:
        return f"Privately owned, {US_STATES[st]}"
    if st:
        return f"Privately owned, {st}"
    ctry = (country or "").strip().upper()
    if ctry and ctry != "US":
        return f"Privately owned, {ctry}"
    return "Privately owned"


def sanitize_faa_operator(
    name: str | None,
    type_registrant: str | None,
    state: str | None,
    country: str | None,
) -> OperatorInfo | None:
    """
    Never store private individuals' names from the FAA registry.
    - In MASTER, type_registrant == '1' identifies individuals.
    - In DEREG (no type_registrant column), keep only names matching org keywords.
    """
    cleaned = " ".join((name or "").split()).upper()
    if not cleaned:
        return None

    ctry = (country or "").strip().upper() or None
    reg_type = (type_registrant or "").strip()

    if reg_type == "1":
        return OperatorInfo(name=format_private_owner(state, ctry), country=ctry or "US")
    if not reg_type and not ORG_KEYWORD_RE.search(cleaned):
        return OperatorInfo(name=format_private_owner(state, ctry), country=ctry or "US")

    return OperatorInfo(name=cleaned, country=ctry or "US")


def resolve_match(source: str, mfr: str, mdl: str, type_map: dict):
    """Return (type_code, variant, role) via exact type_map lookup or Boeing regex fallback."""
    norm_mfr = normalize_key(mfr)
    norm_mdl = normalize_key(mdl)

    exact = type_map.get((source, norm_mfr, norm_mdl))
    if exact:
        return exact

    is_boeing = "BOEING" in norm_mfr or "BEOING" in norm_mfr
    if norm_mdl and "727" in norm_mdl and is_boeing:
        return classify_727(norm_mdl)
    if norm_mdl and ("747" in norm_mdl or norm_mdl in ("E-4B", "VC-25A", "B744", "B744F", "B748F")) and is_boeing:
        return classify_747(norm_mdl)
    if norm_mdl and is_boeing and (
        "757" in norm_mdl or "767" in norm_mdl or "707" in norm_mdl
        or norm_mdl.startswith(("C-32", "C-23B", "E-8", "TE-8", "KC-707"))
    ):
        return classify_boeing(norm_mdl)
    if source == "opensky" and not norm_mfr and norm_mdl:
        if "747" in norm_mdl or norm_mdl in ("B744F", "B748F"):
            return classify_747(norm_mdl)
        if "757" in norm_mdl or "767" in norm_mdl or "707" in norm_mdl:
            return classify_boeing(norm_mdl)

    # Batch 6: Douglas DC-3/4/6/8/9, MD-80, BAe 146 / Avro RJ, Constellation (manufacturer-gated)
    return classify_classic(norm_mfr, norm_mdl)


OPENSKY_BLANK_TYPECODE_MAP = {
    "B52": ("B52", "B-52", "military"),
    "B1": ("B1", "B-1B", "military"),
}


def resolve_opensky_typecode_fallback(
    typecode: str | None,
    mfr: str | None,
    mdl: str | None,
) -> tuple[str, str, str] | None:
    """Fallback for OpenSky rows with blank mfr and model that carry a known military typecode."""
    if normalize_key(mfr) or normalize_key(mdl):
        return None
    code = normalize_key(typecode)
    return OPENSKY_BLANK_TYPECODE_MAP.get(code)


def _pick_dedup_key(
    type_id: int,
    serial: str | None,
    icao24: str | None,
    reg: str | None,
) -> str | None:
    if serial:
        return f"sn:{type_id}:{serial}"
    if icao24:
        return f"hex:{type_id}:{icao24}"
    if reg:
        return f"reg:{type_id}:{reg}"
    return None


def _merge_airframe(
    records: dict[str, AirframeRecord],
    hex_index: dict[tuple[int, str], str],
    reg_index: dict[tuple[int, str], str],
    *,
    type_id: int,
    serial: str | None,
    icao24: str | None,
    reg: str | None,
    built_date: date | None,
    variant: str,
    role: str,
    operator: OperatorInfo | None,
    operator_priority: int,
    event: StatusEvent | None,
    prefer_ids: bool = False,
):
    """Insert or merge a single source row into the in-memory reconciled airframe map."""
    key = None
    if serial:
        cand = f"sn:{type_id}:{serial}"
        if cand in records:
            key = cand
    if key is None and icao24 and (type_id, icao24) in hex_index and not serial:
        key = hex_index[(type_id, icao24)]
    if key is None and reg and (type_id, reg) in reg_index and not serial:
        key = reg_index[(type_id, reg)]
    if key is None:
        key = _pick_dedup_key(type_id, serial, icao24, reg)
    if key is None:
        return False

    rec = records.get(key)
    if rec is None:
        rec = AirframeRecord(
            dedup_key=key,
            type_id=type_id,
            serial_number=serial,
            icao24_hex=icao24,
            registration=reg,
            built_date=built_date,
            variant=variant,
            role=role,
            operator=operator,
            operator_priority=operator_priority if operator else 99,
        )
        records[key] = rec
    else:
        if serial and not rec.serial_number:
            rec.serial_number = serial
        if icao24 and (not rec.icao24_hex or prefer_ids):
            rec.icao24_hex = icao24
        if reg and (not rec.registration or prefer_ids):
            rec.registration = reg
        # Prefer a non-Jan-1 full date over a year-only approximation
        if built_date and (
            rec.built_date is None
            or (rec.built_date.month == 1 and rec.built_date.day == 1 and (built_date.month != 1 or built_date.day != 1))
        ):
            rec.built_date = built_date
        if variant and not rec.variant:
            rec.variant = variant
        if role and not rec.role:
            rec.role = role
        if operator and operator_priority < rec.operator_priority:
            rec.operator = operator
            rec.operator_priority = operator_priority

    if icao24 and (type_id, icao24) not in hex_index:
        hex_index[(type_id, icao24)] = key
    if reg and (type_id, reg) not in reg_index:
        reg_index[(type_id, reg)] = key
    if event:
        rec.events.append(event)
    return True


def load_reference_maps(conn):
    """Load aircraft_types (icao_type_code -> id) and type_map lookup dict."""
    with conn.cursor() as cur:
        cur.execute("SELECT id, icao_type_code FROM aircraft_types WHERE icao_type_code IS NOT NULL")
        type_ids = {}
        for type_id, raw_code in cur.fetchall():
            # Expand ICAO ranges like "DC81–DC87" into DC81, DC82, ..., DC87
            rng = re.fullmatch(r"\s*([A-Z]+)(\d+)\s*–\s*\1(\d+)\s*", raw_code.upper())
            if rng:
                prefix, start, end = rng.group(1), int(rng.group(2)), int(rng.group(3))
                for n in range(start, end + 1):
                    type_ids[f"{prefix}{n}"] = type_id
                continue
            for part in re.split(r"[/–]", raw_code):
                part = part.strip().upper()
                if part:
                    type_ids[part] = type_id

        cur.execute("SELECT source, raw_mfr, raw_mdl, type_code, variant, role FROM type_map")
        type_map = {
            (source, raw_mfr, raw_mdl): (type_code, variant, role)
            for source, raw_mfr, raw_mdl, type_code, variant, role in cur.fetchall()
        }
    return type_ids, type_map


def apply_schema_updates(conn):
    with open(SCHEMA_UPDATE_PATH, "r", encoding="utf-8") as f:
        sql = f.read()
    with conn.cursor() as cur:
        cur.execute(sql)


def build_airframes(conn):
    type_ids, type_map = load_reference_maps(conn)
    records: dict[str, AirframeRecord] = {}
    hex_index: dict[tuple[int, str], str] = {}
    reg_index: dict[tuple[int, str], str] = {}
    stats = {"faa_master": 0, "faa_dereg": 0, "opensky": 0}

    with conn.cursor() as cur:
        # 1. FAA MASTER (active registrations)
        cur.execute(
            """
            SELECT m.n_number, m.serial_number, m.mode_s_code_hex, m.year_mfr,
                   m.type_registrant, m.name, m.state, m.country,
                   m.cert_issue_date, m.last_action_date, m.status_code,
                   a.mfr, a.model
            FROM raw_faa_master m
            JOIN raw_faa_acftref a ON TRIM(m.mfr_mdl_code) = TRIM(a.code)
            """
        )
        for row in cur.fetchall():
            (n_number, serial, hex_code, year_mfr, type_reg, name, state,
             country, cert_date, last_act, status_code, mfr, mdl) = row
            match = resolve_match("faa", mfr, mdl, type_map)
            if not match:
                continue
            type_code, variant, role = match
            type_id = type_ids.get(type_code)
            if not type_id:
                continue
            event = StatusEvent(
                status="registered",
                occurred_at=parse_faa_date(cert_date) or parse_faa_date(last_act),
                source="faa_master",
                notes=f"status_code={(status_code or '').strip()}" if (status_code or "").strip() else None,
            )
            op = sanitize_faa_operator(name, type_reg, state, country)
            if _merge_airframe(
                records, hex_index, reg_index,
                type_id=type_id,
                serial=normalize_serial(serial, type_code),
                icao24=normalize_hex(hex_code),
                reg=normalize_faa_registration(n_number),
                built_date=parse_year_as_date(year_mfr),
                variant=variant,
                role=role,
                operator=op,
                operator_priority=2,
                event=event,
                prefer_ids=True,
            ):
                stats["faa_master"] += 1

        # 2. FAA DEREG (historical deregistrations)
        cur.execute(
            """
            SELECT d.n_number, d.serial_number, d.mode_s_code_hex, d.year_mfr,
                   d.name, d.state_abbrev_mail, d.country_mail,
                   d.cancel_date, d.last_act_date, d.status_code,
                   a.mfr, a.model
            FROM raw_faa_dereg d
            JOIN raw_faa_acftref a ON TRIM(d.mfr_mdl_code) = TRIM(a.code)
            """
        )
        for row in cur.fetchall():
            (n_number, serial, hex_code, year_mfr, name, state,
             country, cancel_date, last_act, status_code, mfr, mdl) = row
            match = resolve_match("faa", mfr, mdl, type_map)
            if not match:
                continue
            type_code, variant, role = match
            type_id = type_ids.get(type_code)
            if not type_id:
                continue
            event = StatusEvent(
                status="deregistered",
                occurred_at=parse_faa_date(cancel_date) or parse_faa_date(last_act),
                source="faa_dereg",
                notes=f"status_code={(status_code or '').strip()}" if (status_code or "").strip() else None,
            )
            op = sanitize_faa_operator(name, None, state, country)
            if _merge_airframe(
                records, hex_index, reg_index,
                type_id=type_id,
                serial=normalize_serial(serial, type_code),
                icao24=normalize_hex(hex_code),
                reg=normalize_faa_registration(n_number),
                built_date=parse_year_as_date(year_mfr),
                variant=variant,
                role=role,
                operator=op,
                operator_priority=4,
                event=event,
                prefer_ids=False,
            ):
                stats["faa_dereg"] += 1

        # 3. OpenSky (global coverage, richer built dates and airline operator codes)
        cur.execute(
            """
            SELECT icao24, registration, serial_number, built,
                   operator, operator_icao, operator_iata, owner, country,
                   timestamp, first_seen, manufacturer_name, model, typecode
            FROM raw_opensky_aircraft
            WHERE COALESCE(manufacturer_name, '') <> ''
               OR COALESCE(model, '') <> ''
               OR UPPER(TRIM(COALESCE(typecode, ''))) IN ('B52', 'B1')
            """
        )
        for row in cur.fetchall():
            (icao24, reg, serial, built, operator, op_icao, op_iata,
             owner, country, ts, first_seen, mfr, mdl, typecode) = row
            event_notes = None
            match = resolve_match("opensky", mfr, mdl, type_map)
            if not match:
                match = resolve_opensky_typecode_fallback(typecode, mfr, mdl)
                if match:
                    event_notes = "matched via opensky typecode only (blank mfr/model)"
            if not match:
                continue
            type_code, variant, role = match
            type_id = type_ids.get(type_code)
            if not type_id:
                continue
            op_name = " ".join((operator or "").split()).upper()
            owner_name = " ".join((owner or "").split()).upper()
            ctry = (country or "").strip() or None
            op = None
            op_priority = 99
            if op_name:
                op = OperatorInfo(
                    name=op_name,
                    country=ctry,
                    icao_code=(op_icao or "").strip().upper() or None,
                    iata_code=(op_iata or "").strip().upper() or None,
                )
                op_priority = 1
            elif owner_name:
                # Only treat OpenSky owner as org if it has an org keyword (privacy-safe)
                if ORG_KEYWORD_RE.search(owner_name):
                    op = OperatorInfo(name=owner_name, country=ctry)
                    op_priority = 3
            event = StatusEvent(
                status="listed",
                occurred_at=parse_iso_timestamp(ts) or parse_iso_timestamp(first_seen),
                source="opensky",
                notes=event_notes,
            )
            if _merge_airframe(
                records, hex_index, reg_index,
                type_id=type_id,
                serial=normalize_serial(serial, type_code),
                icao24=normalize_hex(icao24),
                reg=normalize_registration(reg),
                built_date=parse_iso_date(built),
                variant=variant,
                role=role,
                operator=op,
                operator_priority=op_priority,
                event=event,
                prefer_ids=False,
            ):
                stats["opensky"] += 1

    # Upsert into core tables
    operator_ids: dict[str, int] = {}
    event_count = 0
    with conn.cursor() as cur:
        for rec in records.values():
            op_id = None
            if rec.operator:
                op_id = operator_ids.get(rec.operator.name)
                if op_id is None:
                    cur.execute(
                        """
                        INSERT INTO operators (name, country, icao_code, iata_code)
                        VALUES (%s, %s, %s, %s)
                        ON CONFLICT (name) DO UPDATE SET
                            country = COALESCE(operators.country, EXCLUDED.country),
                            icao_code = COALESCE(operators.icao_code, EXCLUDED.icao_code),
                            iata_code = COALESCE(operators.iata_code, EXCLUDED.iata_code)
                        RETURNING id
                        """,
                        (rec.operator.name, rec.operator.country, rec.operator.icao_code, rec.operator.iata_code),
                    )
                    op_id = cur.fetchone()[0]
                    operator_ids[rec.operator.name] = op_id

            cur.execute(
                """
                INSERT INTO airframes (
                    type_id, operator_id, registration, icao24_hex,
                    serial_number, built_date, variant, role, dedup_key
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (dedup_key) DO UPDATE SET
                    operator_id = COALESCE(EXCLUDED.operator_id, airframes.operator_id),
                    registration = COALESCE(EXCLUDED.registration, airframes.registration),
                    icao24_hex = COALESCE(EXCLUDED.icao24_hex, airframes.icao24_hex),
                    serial_number = COALESCE(EXCLUDED.serial_number, airframes.serial_number),
                    built_date = COALESCE(EXCLUDED.built_date, airframes.built_date),
                    variant = COALESCE(EXCLUDED.variant, airframes.variant),
                    role = COALESCE(EXCLUDED.role, airframes.role)
                RETURNING id
                """,
                (
                    rec.type_id, op_id, rec.registration, rec.icao24_hex,
                    rec.serial_number, rec.built_date, rec.variant, rec.role, rec.dedup_key,
                ),
            )
            airframe_id = cur.fetchone()[0]

            for ev in rec.events:
                cur.execute(
                    """
                    INSERT INTO status_events (airframe_id, status, occurred_at, source, notes)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT DO NOTHING
                    """,
                    (airframe_id, ev.status, ev.occurred_at, ev.source, ev.notes),
                )
                event_count += cur.rowcount

    return stats, len(records), len(operator_ids), event_count


def main():
    conn = connect(get_config())
    if not conn:
        print("Database connection failed. Aborting airframe build.")
        sys.exit(1)

    try:
        apply_schema_updates(conn)
        stats, n_airframes, n_operators, n_events = build_airframes(conn)
        conn.commit()
        print(f"Matched rows: faa_master={stats['faa_master']}, faa_dereg={stats['faa_dereg']}, opensky={stats['opensky']}")
        print(f"Upserted {n_airframes} airframes, {n_operators} operators, {n_events} new status_events.")
    except Exception as e:
        conn.rollback()
        print(f"Error building airframes. Rolled back: {e}")
        sys.exit(1)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
