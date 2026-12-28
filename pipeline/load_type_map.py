import csv
from pathlib import Path
import sys

from psycopg2.extras import execute_values

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))

from config import get_config  # noqa: E402
from connect import connect  # noqa: E402

SCHEMA_PATH = REPO_ROOT / "migrations" / "type_map.sql"
CSV_PATH = REPO_ROOT / "pipeline" / "mappings" / "type_map.csv"


def normalize_key(value: str) -> str:
    """Uppercase, trim, and collapse repeated whitespace."""
    return " ".join(value.upper().split())


def ensure_type_map_table(conn, schema_path=SCHEMA_PATH):
    with open(schema_path, "r", encoding="utf-8") as f:
        schema_sql = f.read()
    with conn.cursor() as cur:
        cur.execute(schema_sql)


def load_type_map(conn, csv_path=CSV_PATH):
    """Truncate and reload type_map from pipeline/mappings/type_map.csv."""
    rows = []
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            source = row["source"].strip().lower()
            raw_mfr = normalize_key(row["raw_mfr"])
            raw_mdl = normalize_key(row["raw_mdl"])
            type_code = row["type_code"].strip().upper()
            variant = " ".join(row["variant"].split())
            role = row["role"].strip().lower()
            notes = row["notes"].strip() or None
            rows.append((source, raw_mfr, raw_mdl, type_code, variant, role, notes))

    query = """
        INSERT INTO type_map (
            source, raw_mfr, raw_mdl, type_code, variant, role, notes
        ) VALUES %s
        ON CONFLICT (source, raw_mfr, raw_mdl) DO UPDATE SET
            type_code = EXCLUDED.type_code,
            variant = EXCLUDED.variant,
            role = EXCLUDED.role,
            notes = EXCLUDED.notes,
            loaded_at = NOW()
    """

    with conn.cursor() as cur:
        cur.execute("TRUNCATE TABLE type_map RESTART IDENTITY;")
        if rows:
            execute_values(cur, query, rows)

    return len(rows)


def main():
    conn = connect(get_config())
    if not conn:
        print("Database connection failed. Aborting type_map load.")
        sys.exit(1)

    try:
        ensure_type_map_table(conn)
        count = load_type_map(conn)
        conn.commit()
        print(f"Loaded {count} rows into type_map.")
    except Exception as e:
        conn.rollback()
        print(f"Error loading type_map. Rolled back: {e}")
        sys.exit(1)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
