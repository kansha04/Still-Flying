from pathlib import Path
import re
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))

# Anchored regex rules for Boeing 757-200 (B752), 767-300 (B763), and 707 (B701 / B703).
RULES = [
    # 757-200 (B752)
    (r"^C-32[AB]$",                                        "B752", "C-32",       "military"),
    (r"^C-23B\s+\(757-2[0-9A-Z]{2}\)$",                    "B752", "757-200",    "military"),
    (r"^757-2(?:00|[0-9A-Z]{2})(?:PF|PCF|SF|F)$",          "B752", "757-200F",   "freighter"),
    (r"^757-2(?:00|[0-9A-Z]{2})(?:CB|C)$",                 "B752", "757-200CB",  "combi"),
    (r"^757-2(?:00|[0-9A-Z]{2})(?:ER)?$",                  "B752", "757-200",    "passenger"),

    # 767-300 (B763)
    (r"^C-767$",                                           "B763", "C-767",      "military"),
    (r"^767-3(?:00|[0-9A-Z]{2})(?:ER)?(?:BCF|BDSF|SF|F)(?:ER)?$", "B763", "767-300F", "freighter"),
    (r"^767-3(?:00|[0-9A-Z]{2})ER$",                       "B763", "767-300ER",  "passenger"),
    (r"^767-3(?:00|[0-9A-Z]{2})$",                         "B763", "767-300",    "passenger"),

    # 707 (B701 / B703)
    (r"^T?E-8[AC](?:\s+JOINT\s+STARS)?$",                  "B703", "E-8",        "military"),
    (r"^KC-707[-\s]3[0-9A-Z]{2}[BC]?$",                "B703", "KC-707",     "military"),
    (r"^707-1(?:00|[0-9A-Z]{2})B$",                    "B701", "707-100B",   "passenger"),
    (r"^707-1(?:00|[0-9A-Z]{2})$",                     "B701", "707-100",    "passenger"),
    (r"^707-2(?:00|[0-9A-Z]{2})$",                     "B701", "707-200",    "passenger"),
    (r"^707-3(?:00|[0-9A-Z]{2})C$",                    "B703", "707-300C",   "convertible"),
    (r"^707-3(?:00|[0-9A-Z]{2})B$",                    "B703", "707-300B",   "passenger"),
    (r"^707-3(?:00|[0-9A-Z]{2})$",                     "B703", "707-300",    "passenger"),
    (r"^707-4(?:00|[0-9A-Z]{2})$",                     "B703", "707-400",    "passenger"),
    (r"^707-700C$",                                    "B703", "707-700C",   "convertible"),
]


def _clean_model(model: str) -> str:
    """Normalize raw Boeing 757-200 / 767-300 / 707 model strings before regex matching."""
    model = " ".join(model.upper().split())
    # Strip leading manufacturer prefixes like "BOEING ", "B-", or "B757-" -> "757-"
    model = re.sub(r"^(?:BOEING\s+|B-)", "", model)
    model = re.sub(r"^B(707|757|767)([-\s])", r"\1\2", model)
    # Strip trailing manufacturer / series / winglet markers
    model = re.sub(r"\s*\(BOEING\)$", "", model)
    model = re.sub(r"\s+SERIES$", "", model)
    model = re.sub(r"(?:/W|\s*\(W\))+$", "", model)
    # Standardize space after series number ("757 222" -> "757-222", "707 321B" -> "707-321B")
    model = re.sub(r"^(707|757|767)\s+([12347][0-9A-Z])", r"\1-\2", model)
    # Flatten slash/parenthesized tags like " /PCF", "(ER)(BCF)" -> "ERBCF", "(PCF)" -> "PCF"
    model = re.sub(r"\s*/(PCF|PF|SF|F|CB)$", r"\1", model)
    model = re.sub(r"\s*\((ER|BCF|BDSF|PCF|PF|SF|F|CB)\)", r"\1", model)
    # Strip trailing winglets again in case "(PCF)(W)" left "(W)" earlier
    model = re.sub(r"(?:/W|\s*\(W\))+$", "", model)
    return model.strip()


def classify(model: str):
    """Classify a Boeing 757-200, 767-300, or 707 model string into (type_code, variant, role), or None."""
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

    queries = [
        ("757-200", "a.mfr ILIKE '%BOEING%' AND (a.model ILIKE '%757-2%' OR a.model ILIKE '%757 2%')",
         "UPPER(TRIM(COALESCE(typecode,'')))='B752'"),
        ("767-300", "a.mfr ILIKE '%BOEING%' AND (a.model ILIKE '%767-3%' OR a.model ILIKE '%767 3%')",
         "UPPER(TRIM(COALESCE(typecode,'')))='B763'"),
        ("707", "a.mfr ILIKE '%BOEING%' AND a.model ILIKE '%707%'",
         "UPPER(TRIM(COALESCE(typecode,''))) IN ('B701','B703')"),
    ]
    try:
        with conn.cursor() as cur:
            for label, faa_w, os_w in queries:
                cur.execute(f"""
                    SELECT DISTINCT REGEXP_REPLACE(UPPER(TRIM(a.model)), '\\s+', ' ', 'g')
                    FROM raw_faa_acftref a WHERE {faa_w} ORDER BY 1
                """)
                faa_mdls = [r[0] for r in cur.fetchall()]
                faa_unm = [m for m in faa_mdls if not classify(m)]
                print(f"{label} FAA: {len(faa_mdls)-len(faa_unm)}/{len(faa_mdls)} matched, unmatched={faa_unm[:20]}")

                cur.execute(f"""
                    SELECT DISTINCT REGEXP_REPLACE(UPPER(TRIM(COALESCE(manufacturer_name,''))), '\\s+', ' ', 'g'),
                                    REGEXP_REPLACE(UPPER(TRIM(COALESCE(model,''))), '\\s+', ' ', 'g')
                    FROM raw_opensky_aircraft WHERE {os_w} ORDER BY 1, 2
                """)
                os_rows = [(m, d) for m, d in cur.fetchall() if d]
                os_unm = [(m, d) for m, d in os_rows if not classify(d)]
                print(f"{label} OS : {len(os_rows)-len(os_unm)}/{len(os_rows)} matched, unmatched={os_unm[:20]}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
