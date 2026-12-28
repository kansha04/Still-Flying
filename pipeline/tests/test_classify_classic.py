import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "pipeline"))

from classify_classic import classify  # noqa: E402


@pytest.mark.parametrize(
    ("mfr", "model", "expected"),
    [
        # DC-8
        ("DOUGLAS", "DC-8-63CF", ("DC86", "DC-8-63CF", "convertible")),
        ("MCDONNELL DOUGLAS", "DC-8-73F", ("DC87", "DC-8-73F", "freighter")),
        ("DOUGLAS", "DOUGLAS DC-8-73(F)", ("DC87", "DC-8-73F", "freighter")),
        ("DOUGLAS", "DC-8 73AF", ("DC87", "DC-8-73AF", "freighter")),
        ("DOUGLAS", "DC-8F-54", ("DC85", "DC-8-54", "convertible")),
        ("DOUGLAS", "DC-8-32", ("DC82", "DC-8-32", "passenger")),
        # DC-9
        ("DOUGLAS", "DC9-15", ("DC91", "DC-9-15", "passenger")),
        ("MCDONNELL DOUGLAS", "DC-9 15RC", ("DC91", "DC-9-15RC", "convertible")),
        ("MCDONNELL DOUGLAS", "DC-9-32F", ("DC93", "DC-9-32F", "freighter")),
        ("BOEING", "DC-9-51", ("DC95", "DC-9-51", "passenger")),
        # MD-80
        ("MCDONNELL DOUGLAS", "DC-9-83 (MD-83)", ("MD83", "MD-83", "passenger")),
        ("MCDONNELL DOUGLAS", "DC-9 82SF", ("MD82", "MD-82", "freighter")),
        ("MCDONNELL DOUGLAS", "MCDONNELL DOUGLAS MD-88(SF)", ("MD88", "MD-88", "freighter")),
        ("MCDONNELL DOUGLAS", "MD 83", ("MD83", "MD-83", "passenger")),
        ("DOUGLAS", "DC-9-80", ("MD81", "MD-80", "passenger")),
        # DC-3 family
        ("DOUGLAS", "DC3C-S1C3G", ("DC3", "DC-3", "passenger")),
        ("DOUGLAS", "C-47A", ("DC3", "C-47 Skytrain", "military")),
        ("DOUGLAS", "DOUGLAS C-47 SKYTRAIN", ("DC3", "C-47 Skytrain", "military")),
        ("DOUGLAS", "R4D-6Q", ("DC3", "R4D", "military")),
        ("DOUGLAS", "SUPER R4D-8Z", ("DC3", "Super DC-3 (R4D-8)", "military")),
        ("LISUNOV", "LISUNOV LI-2 P", ("DC3", "Lisunov Li-2", "passenger")),
        # DC-4 / DC-6
        ("CANADAIR", "DC-4-M2", ("DC4", "Canadair North Star", "passenger")),
        ("DOUGLAS AIRCRAFT CO", "C54E-DC (DOUGLAS)", ("DC4", "C-54 Skymaster", "military")),
        ("DOUGLAS", "DC-6 A", ("DC6", "DC-6A", "freighter")),
        ("DOUGLAS", "C-118 B", ("DC6", "C-118 Liftmaster", "military")),
        # BAe 146 / Avro RJ
        ("BRITISH AEROSPACE", "BAE 146 SERIES 200A", ("B462", "BAe 146-200", "passenger")),
        ("BAE SYSTEMS", "BAE.146-300", ("B463", "BAe 146-300", "passenger")),
        ("BAE", "146 300QT", ("B463", "BAe 146-300QT", "freighter")),
        ("BAE SYSTEMS PLC", "AVRO 146-RJ85A", ("RJ85", "Avro RJ85", "passenger")),
        ("BRITISH AEROSPACE", "AVRO 146 SERIES RJ100 (BRITISH AEROSPACE)", ("RJ1H", "Avro RJ100", "passenger")),
        ("BAE", "BAE 146 CC.3", ("B462", "BAe 146 CC.2/CC.3", "military")),
        ("BAE SYSTEMS (OPERATIONS) LIMITED", "BAE SYSTEMS RJ85 (BAE SYSTEMS (OPERATIONS) LIMIT)", ("RJ85", "Avro RJ85", "passenger")),
        ("DOUGLAS", "C-117D Super", ("DC3", "Super DC-3 (C-117D)", "military")),
        # Constellation
        ("LOCKHEED", "1049G", ("CONI", "L-1049G Super Constellation", "passenger")),
        ("LOCKHEED", "1049H-82", ("CONI", "L-1049H Super Constellation", "convertible")),
        ("LOCKHEED", "749A-79", ("CONI", "L-749A Constellation", "passenger")),
        ("LOCKHEED", "1649A-98", ("CONI", "L-1649A Starliner", "passenger")),
        ("LOCKHEED", "EC-121K", ("CONI", "EC-121K", "military")),
        ("LOCKHEED", "C-121C", ("CONI", "C-121C", "military")),
        # Manufacturer gating rejects homebuilts / unrelated aircraft
        ("JOHNSON RICKY L", "RJ-32", None),
        ("BOEING", "C-97", None),
        ("DUNNAVANT EDWARD MORGAN", "EMD8R9", None),
        ("EMBRAER EXECUTIVE AIRCRAFT, INC.", "EMB-500", None),
        ("LOCKHEED", "F-104A", None),
        ("MCDONNELL DOUGLAS", "DC-10-30", None),
        ("DOUGLAS", "", None),
    ],
)
def test_classify_classic(mfr, model, expected):
    assert classify(mfr, model) == expected
