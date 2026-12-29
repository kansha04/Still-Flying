import csv
from datetime import date
from pathlib import Path
import re

from config import get_config
from connect import connect
from insert import insert_aircraft_type

REPO_ROOT = Path(__file__).resolve().parent
CSV_PATH = REPO_ROOT / "aircraft_types.csv"
WEEK3_SCHEMA_PATH = REPO_ROOT / "migrations" / "week3_schema_updates.sql"


def parse_first_flight(value: str | None) -> date | None:
    """Parse an ISO YYYY-MM-DD date string, returning None if blank or invalid."""
    raw = (value or "").strip()
    if not raw or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw):
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


def apply_week3_schema(conn) -> None:
    """Idempotently apply Week 3 schema updates so metadata columns exist."""
    sql = WEEK3_SCHEMA_PATH.read_text(encoding="utf-8")
    with conn.cursor() as cur:
        cur.execute(sql)


def main() -> None:
    config = get_config()
    conn = connect(config)
    if not conn:
        return

    try:
        apply_week3_schema(conn)
        with CSV_PATH.open(newline="", encoding="utf-8") as csvfile:
            reader = csv.DictReader(csvfile, delimiter=";")
            for row in reader:
                units_built_text = (row.get("Units Built") or "").strip() or None
                first_flight = parse_first_flight(row.get("First Flight"))
                insert_aircraft_type(
                    row["Manufacturer"],
                    row["Aircraft Type"],
                    row["Variants"],
                    row["ICAO"],
                    units_built_text=units_built_text,
                    first_flight=first_flight,
                    conn=conn,
                )
        conn.commit()
        print("Successfully seeded aircraft types.")
    except Exception as e:
        conn.rollback()
        print(f"Error during seeding: {e}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()

