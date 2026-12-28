"""Regex classifier for Batch 6 classic families.

Covers Douglas DC-3 / DC-4 / DC-6 / DC-8 / DC-9, McDonnell Douglas MD-80,
BAe 146 / Avro RJ, and the Lockheed Constellation family.

Unlike the Boeing classifiers, these model strings are short and generic
("RJ", "C-47", "1049G"), so every rule is gated on the manufacturer to avoid
homebuilts and unrelated aircraft that happen to share a model string.
"""
from pathlib import Path
import re
import sys

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))

DOUGLAS_MFRS = ("DOUGLAS", "BOEING", "CANADAIR", "LISUNOV")
BAE_MFRS = ("BAE", "BRITISH AEROSPACE", "AVRO")
LOCKHEED_MFRS = ("LOCKHEED",)

# Prefixes allowed when OpenSky leaves manufacturer_name blank but embeds it in the model.
BLANK_MFR_PREFIXES = ("MCDONNELL DOUGLAS", "DOUGLAS", "LISUNOV", "AVRO", "BAE", "BRITISH AEROSPACE", "LOCKHEED")

DC8_CODES = {"1": "DC81", "2": "DC82", "3": "DC82", "4": "DC82", "5": "DC85", "6": "DC86", "7": "DC87"}
DC9_CODES = {"1": "DC91", "2": "DC92", "3": "DC93", "4": "DC94", "5": "DC95"}
BAE_CODES = {"1": "B461", "2": "B462", "3": "B463"}
RJ_CODES = {"70": ("RJ70", "Avro RJ70"), "85": ("RJ85", "Avro RJ85"), "100": ("RJ1H", "Avro RJ100")}


def _family(mfr: str, model: str) -> str | None:
    """Decide which manufacturer family a row belongs to (or None to skip it)."""
    if not mfr:
        mfr = next((p for p in BLANK_MFR_PREFIXES if model.startswith(p)), "")
    if "EMBRAER" in mfr:
        return None
    if any(k in mfr for k in DOUGLAS_MFRS):
        return "douglas"
    if any(k in mfr for k in BAE_MFRS):
        return "bae"
    if any(k in mfr for k in LOCKHEED_MFRS):
        return "lockheed"
    return None


def _clean(model: str) -> str:
    m = " ".join(model.upper().split())
    for prefix in ("MCDONNELL DOUGLAS ", "DOUGLAS ", "LISUNOV ", "BAE SYSTEMS ", "BRITISH AEROSPACE ", "AVRO "):
        if m.startswith(prefix):
            m = m[len(prefix):]
    # Drop trailing parentheticals except freighter tags, e.g. "(MD-83)", "(DOUGLAS)", "(C-121C)",
    # including nested ones like "(BAE SYSTEMS (OPERATIONS) LIMIT)".
    m = re.sub(r"\s*\((?!F\)$|SF\)$).*$", "", m)
    m = re.sub(r"\((F|SF)\)$", r"\1", m)
    # Space/hyphen normalization: "DC-9 82" -> "DC-9-82", "DC9-15" -> "DC-9-15", "MD 83" -> "MD-83".
    m = re.sub(r"^DC-?([89])[\s-]+", r"DC-\1-", m)
    m = re.sub(r"^MD[\s-]?8", "MD-8", m)
    m = re.sub(r"^DC-6 ([AB])", r"DC-6\1", m)
    m = re.sub(r"^C-118 ([AB])$", r"C-118\1", m)
    return m.strip()


def _suffix_role(suffix: str, default: str = "passenger") -> str:
    if "CF" in suffix or "RC" in suffix:
        return "convertible"
    if suffix.endswith("F") or "SF" in suffix:
        return "freighter"
    return default


def _douglas(m: str):
    # DC-8
    if m == "DC-8":
        return "DC81", "DC-8", "passenger"
    if (x := re.fullmatch(r"DC-8(F)?-(\d)(\d)([A-Z]*)", m)):
        jet_trader, s, d, suf = x.groups()
        code = DC8_CODES.get(s)
        if not code:
            return None
        role = "convertible" if jet_trader else _suffix_role(suf)
        return code, f"DC-8-{s}{d}{suf}", role

    # DC-9 and DC-9-80 / MD-80
    if m == "DC-9":
        return "DC91", "DC-9", "passenger"
    if m == "DC-9-80":
        return "MD81", "MD-80", "passenger"
    if (x := re.fullmatch(r"DC-9-(\d)(\d)([A-Z]*)", m)):
        s, d, suf = x.groups()
        if s == "8":
            return f"MD8{d}" if d in "12378" else "MD81", f"MD-8{d}", _suffix_role(suf)
        code = DC9_CODES.get(s)
        if not code:
            return None
        return code, f"DC-9-{s}{d}" + (suf if suf else ""), _suffix_role(suf)
    if (x := re.fullmatch(r"MD-8([12378])(SF)?", m)):
        d, suf = x.groups()
        return f"MD8{d}", f"MD-8{d}", _suffix_role(suf or "")

    # DC-3 family
    if re.fullmatch(r"SUPER\s+R4D-8Z?|DC-3S/R4D-8", m):
        return "DC3", "Super DC-3 (R4D-8)", "military"
    if re.fullmatch(r"C-117D(?:\s+SUPER)?", m):
        return "DC3", "Super DC-3 (C-117D)", "military"
    if m == "SUPER DC-3":
        return "DC3", "Super DC-3", "passenger"
    if re.fullmatch(r"DC-?3/C-?47B?", m) or re.fullmatch(r"(?:VC-|SC-|TC-)?C-?47[A-Z]{0,2}(?:\s+SKYTRAIN)?", m):
        return "DC3", "C-47 Skytrain", "military"
    if re.fullmatch(r"C-53[A-D]?", m):
        return "DC3", "C-53 Skytrooper", "military"
    if re.fullmatch(r"R4D-\d[A-Z]?", m):
        return "DC3", "R4D", "military"
    if m.startswith("DAKOTA"):
        return "DC3", "Dakota", "military"
    if m.startswith("LI-2"):
        return "DC3", "Lisunov Li-2", "passenger"
    if re.fullmatch(r"DC-?3[A-D]?(?:[-\s/].*)?", m):
        return "DC3", "DC-3", "passenger"

    # DC-4 family
    if re.fullmatch(r"DC-4-M[12]", m):
        return "DC4", "Canadair North Star", "passenger"
    if re.fullmatch(r"DC-4(?:B|[-\s].*)?", m):
        return "DC4", "DC-4", "passenger"
    if re.fullmatch(r"C-?54[A-Z]?(?:-[A-Z]{1,2})?", m):
        return "DC4", "C-54 Skymaster", "military"

    # DC-6 family
    if re.fullmatch(r"DC-6A(?:\s+LIFTMASTER)?", m):
        return "DC6", "DC-6A", "freighter"
    if m == "DC-6B":
        return "DC6", "DC-6B", "passenger"
    if re.fullmatch(r"DC-6.*", m):
        return "DC6", "DC-6", "passenger"
    if re.fullmatch(r"C-118[AB]?|R6D-\d", m):
        return "DC6", "C-118 Liftmaster", "military"
    return None


def _bae(m: str):
    for prefix in ("BAE.", "BAE-", "BAE "):
        if m.startswith(prefix):
            m = m[len(prefix):]
    m = re.sub(r"SERIES\s+(?=RJ)", "", m)
    if re.fullmatch(r"146\s*CC\.[23]", m):
        return "B462", "BAe 146 CC.2/CC.3", "military"
    if (x := re.fullmatch(r"(?:146[-\s]?)?RJ[-\s]?(70|85|100)A?", m)):
        code, variant = RJ_CODES[x.group(1)]
        return code, variant, "passenger"
    if (x := re.fullmatch(r"146(?:[-\s]?(?:SERIES\s+)?(\d)\d{0,2})?(A|QT|QC)?", m)):
        series, suf = x.groups()
        code = BAE_CODES.get(series or "1")
        if not code:
            return None
        variant = f"BAe 146-{series}00" if series else "BAe 146"
        if suf == "QT":
            return code, variant + "QT", "freighter"
        if suf == "QC":
            return code, variant + "QC", "convertible"
        return code, variant, "passenger"
    return None


def _lockheed(m: str):
    if (x := re.fullmatch(r"(EC|VC|RC|C)-121([A-Z])?", m)):
        prefix, letter = x.groups()
        return "CONI", f"{prefix}-121{letter or ''}", "military"
    if (x := re.fullmatch(r"L?-?(049|649|749|1049|1649)([A-Z])?(?:[-/].*)?", m)):
        base, letter = x.groups()
        letter = letter or ""
        if base == "1649":
            return "CONI", f"L-1649{letter} Starliner", "passenger"
        if base == "1049":
            role = {"D": "freighter", "H": "convertible"}.get(letter, "passenger")
            return "CONI", f"L-1049{letter} Super Constellation", role
        return "CONI", f"L-{base}{letter} Constellation", "passenger"
    return None


def classify(mfr: str, model: str):
    """Classify a Batch 6 (manufacturer, model) pair into (type_code, variant, role), or None."""
    norm_mfr = " ".join((mfr or "").upper().split())
    norm_mdl = " ".join((model or "").upper().split())
    if not norm_mdl:
        return None
    family = _family(norm_mfr, norm_mdl)
    if family is None:
        return None
    cleaned = _clean(norm_mdl)
    if family == "douglas":
        return _douglas(cleaned)
    if family == "bae":
        return _bae(cleaned)
    return _lockheed(cleaned)
