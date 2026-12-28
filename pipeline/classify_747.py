from pathlib import Path
import re
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))

# (pattern, type_code, variant, role)
# Boeing customer codes are 2 alphanumeric chars (e.g. 21A, 2B5, 4R7, 8KZ),
# so anchoring the 2-char code before the suffix prevents letters inside the
# customer code from matching F/C/B/M.
RULES = [
    # 747-200 (B742)
    (r"^E-4B$",                                              "B742", "E-4B",       "military"),
    (r"^VC-25A$",                                            "B742", "VC-25A",     "military"),
    (r"^747-200$",                                           "B742", "747-200",    "passenger"),
    (r"^747-200B$",                                          "B742", "747-200B",   "passenger"),
    (r"^747-200F$",                                          "B742", "747-200F",   "freighter"),
    (r"^747-2[0-9A-Z]{2}$",                                  "B742", "747-200",    "passenger"),
    (r"^747-2[0-9A-Z]{2}B$",                                 "B742", "747-200B",   "passenger"),
    (r"^747-2[0-9A-Z]{2}C(?:SCD)?$",                         "B742", "747-200C",   "convertible"),
    (r"^747-2[0-9A-Z]{2}(?:F|BF|SF|B\(SF\))$",               "B742", "747-200F",   "freighter"),
    # 747-400 (B744)
    (r"^747-400D$",                                                       "B744", "747-400D",   "passenger"),
    (r"^747-4(?:00|[0-9A-Z]{2})(?:M|\s*SCD)$",                            "B744", "747-400M",   "combi"),
    (r"^747-4(?:00|[0-9A-Z]{2})(?:BCF|BDSF|SF|ERF|UF|FSCD|F)(?:\(ER\))?$", "B744", "747-400F",  "freighter"),
    (r"^747-4(?:00|[0-9A-Z]{2})ER\(?F\)?$",                               "B744", "747-400F",   "freighter"),
    (r"^747-4(?:00|[0-9A-Z]{2})\((?:BCF|BDSF|SF|ERF|F)\)$",               "B744", "747-400F",   "freighter"),
    (r"^747-4(?:00|[0-9A-Z]{2})(?:B|ER|\(ER\))?$",                        "B744", "747-400",    "passenger"),
    (r"^747-400$",                                                        "B744", "747-400",    "passenger"),
    # 747-8 (B748)
    (r"^747-8$",                                             "B748", "747-8",      "passenger"),
    (r"^747-8I$",                                            "B748", "747-8I",     "passenger"),
    (r"^747-8F$",                                            "B748", "747-8F",     "freighter"),
    (r"^747-8[0-9A-Z]{2}$",                                  "B748", "747-8I",     "passenger"),
    (r"^747-8[0-9A-Z]{2}\s+\(?BBJ\)?$",                      "B748", "747-8 BBJ",  "passenger"),
    (r"^747-8[0-9A-Z]{2}\(?F\)?$",                           "B748", "747-8F",     "freighter"),
]


def _clean_model(model: str) -> str:
    """Normalize a raw 747-200 / -400 / -8 model string before regex matching."""
    model = " ".join(model.upper().split())
    if model == "B748F":
        return "747-8F"
    if model == "B744F":
        return "747-400F"
    if model == "B744":
        return "747-400"
    # Strip leading manufacturer prefixes (including common "BOIENG" typo) and "B747-" -> "747-"
    model = re.sub(r"^(?:BOEING\s+|BOIENG\s+|B-)", "", model)
    model = re.sub(r"^B747[-\s]+", "747-", model)
    # Strip trailing manufacturer tags like " (BOEING)"
    model = re.sub(r"\s*\(BOEING\)$", "", model)
    # Standardize "747 2XX" / "747 4XX" / "747 8XX" (space separator) to hyphenated form
    model = re.sub(r"^747\s+([248][0-9A-Z])", r"747-\1", model)
    # Normalize "747-45E BDSF" -> "747-45EBDSF" and "747-412 (BCF)" -> "747-412(BCF)"
    model = re.sub(r"\s+(BCF|BDSF|SF|FSCD|ERF|SCD)$", r"\1", model)
    model = re.sub(r"\s+\((BCF|BDSF|SF|ERF|F|ER)\)$", r"(\1)", model)
    return model


def classify(model: str):
    """Classify a Boeing 747-200, -400, or -8 model string into (type_code, variant, role), or None."""
    cleaned = _clean_model(model)
    for pattern, type_code, variant, role in RULES:
        if re.match(pattern, cleaned):
            return type_code, variant, role
    return None


def main():
    from config import get_config
    from connect import connect

    conn = connect(get_config())
    if not conn:
        print("Database connection failed.")
        sys.exit(1)

    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT
                    REGEXP_REPLACE(UPPER(TRIM(mfr)), '\\s+', ' ', 'g') AS norm_mfr,
                    REGEXP_REPLACE(UPPER(TRIM(model)), '\\s+', ' ', 'g') AS norm_mdl
                FROM raw_faa_acftref
                WHERE model ILIKE '%747-2%' OR model ILIKE '%747 2%'
                   OR model ILIKE '%747-4%' OR model ILIKE '%747 4%'
                   OR model ILIKE '%747-8%' OR model ILIKE '%747 8%'
                   OR model ILIKE '%E-4B%' OR model ILIKE '%VC-25%'
                ORDER BY 1, 2
                """
            )
            faa_rows = cur.fetchall()

            cur.execute(
                """
                SELECT DISTINCT
                    REGEXP_REPLACE(UPPER(TRIM(COALESCE(manufacturer_name, ''))), '\\s+', ' ', 'g') AS norm_mfr,
                    REGEXP_REPLACE(UPPER(TRIM(COALESCE(model, ''))), '\\s+', ' ', 'g') AS norm_mdl
                FROM raw_opensky_aircraft
                WHERE UPPER(TRIM(COALESCE(typecode, ''))) IN ('B742', 'B744', 'B748')
                   OR model ILIKE '%747-2%' OR model ILIKE '%747 2%'
                   OR model ILIKE '%747-4%' OR model ILIKE '%747 4%'
                   OR model ILIKE '%747-8%' OR model ILIKE '%747 8%'
                   OR model ILIKE '%E-4B%' OR model ILIKE '%VC-25%'
                ORDER BY 1, 2
                """
            )
            opensky_rows = cur.fetchall()
    finally:
        conn.close()

    for source, rows in (("faa", faa_rows), ("opensky", opensky_rows)):
        matched, unmatched = 0, []
        for mfr, model in rows:
            if not model:
                unmatched.append((mfr, model))
                continue
            if classify(model):
                matched += 1
            else:
                unmatched.append((mfr, model))
        print(f"{source}: {matched} matched, {len(unmatched)} unmatched")
        for mfr, model in unmatched[:30]:
            print(f"  UNMATCHED: {mfr!r}, {model!r}")
        if len(unmatched) > 30:
            print(f"  ... ({len(unmatched) - 30} more)")


if __name__ == "__main__":
    main()
