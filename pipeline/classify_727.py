import csv
from pathlib import Path
import re

# (pattern, type_code, variant, role) -- all anchored, so order doesn't matter
RULES = [
    (r"^727-\d{2}$",           "B721", "727-100",   "passenger"),
    (r"^727-\d{2}C$",          "B721", "727-100C",  "convertible"),
    (r"^727-1[0-9A-Z]{2}$",    "B721", "727-100",   "passenger"),
    (r"^727-1[0-9A-Z]{2}C$",   "B721", "727-100C",  "convertible"),
    (r"^727-1[0-9A-Z]{2}QC$",  "B721", "727-100QC", "convertible"),
    (r"^727-2[0-9A-Z]{2}$",    "B722", "727-200",   "passenger"),
    (r"^727-2[0-9A-Z]{2}F$",   "B722", "727-200F",  "freighter"),
]


def classify(model: str):
    """Classify a Boeing 727 model string into (type_code, variant, role), or None."""
    model = " ".join(model.upper().split())
    for pattern, type_code, variant, role in RULES:
        if re.match(pattern, model):
            return type_code, variant, role
    return None


def main():
    csv_path = Path(__file__).resolve().parent / "mappings" / "distinct_727.csv"
    matched, unmatched = [], []
    with open(csv_path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            mfr = " ".join(row["mfr"].upper().split())
            model = " ".join(row["model"].upper().split())
            result = classify(model)
            if result:
                type_code, variant, role = result
                matched.append(f"faa,{mfr},{model},{type_code},{variant},{role},")
            else:
                unmatched.append(f"{mfr},{model}")

    print("\n".join(matched))
    print("\n--- UNMATCHED, handle by hand ---")
    print("\n".join(unmatched))


if __name__ == "__main__":
    main()
