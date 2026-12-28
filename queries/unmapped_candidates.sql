-- Unmapped candidate spellings for hero aircraft families across FAA and OpenSky.
-- Requires type_map to be loaded first (python pipeline/load_type_map.py).
-- Normalizes manufacturer and model (UPPER, TRIM, collapse spaces) on both sides.

-- 1. FAA unmapped candidates (with separate MASTER and DEREG counts)
WITH master_counts AS (
    SELECT TRIM(mfr_mdl_code) AS code, COUNT(*) AS n
    FROM raw_faa_master
    GROUP BY TRIM(mfr_mdl_code)
),
dereg_counts AS (
    SELECT TRIM(mfr_mdl_code) AS code, COUNT(*) AS n
    FROM raw_faa_dereg
    GROUP BY TRIM(mfr_mdl_code)
),
acftref_norm AS (
    SELECT
        TRIM(a.code) AS code,
        REGEXP_REPLACE(UPPER(TRIM(a.mfr)), '\s+', ' ', 'g') AS norm_mfr,
        REGEXP_REPLACE(UPPER(TRIM(a.model)), '\s+', ' ', 'g') AS norm_mdl,
        COALESCE(m.n, 0) AS in_master,
        COALESCE(d.n, 0) AS in_dereg
    FROM raw_faa_acftref a
    LEFT JOIN master_counts m ON m.code = TRIM(a.code)
    LEFT JOIN dereg_counts d ON d.code = TRIM(a.code)
    WHERE (
        a.model ILIKE '%DC-10%' OR a.model ILIKE '%DC10%' OR a.model ILIKE '%DC 10%'
        OR a.model ILIKE '%MD-10%' OR a.model ILIKE '%KC-10%' OR a.model ILIKE '%KDC-10%'
        OR a.model ILIKE '%727%'
        OR a.model ILIKE '%A310%' OR a.model ILIKE '%A-310%'
        OR a.model ILIKE '%VC10%' OR a.model ILIKE '%VC-10%'
        OR a.model ILIKE '%MIG-21%' OR a.model ILIKE '%MIG 21%' OR a.model ILIKE '%MIG21%'
        OR a.model ILIKE '%L-1011%' OR a.model ILIKE '%L1011%' OR a.model ILIKE '%TRISTAR%'
        OR a.model ILIKE '%747-2%' OR a.model ILIKE '%747 2%' OR a.model ILIKE '%E-4B%' OR a.model ILIKE '%VC-25%'
    )
)
SELECT
    'faa' AS source,
    a.norm_mfr,
    a.norm_mdl,
    a.in_master,
    a.in_dereg
FROM acftref_norm a
LEFT JOIN type_map t
    ON t.source = 'faa'
   AND t.raw_mfr = a.norm_mfr
   AND t.raw_mdl = a.norm_mdl
WHERE t.id IS NULL
  AND (a.in_master > 0 OR a.in_dereg > 0)
ORDER BY (a.in_master + a.in_dereg) DESC, a.norm_mfr, a.norm_mdl;


-- 2. OpenSky unmapped candidates
WITH opensky_norm AS (
    SELECT
        REGEXP_REPLACE(UPPER(TRIM(COALESCE(manufacturer_name, ''))), '\s+', ' ', 'g') AS norm_mfr,
        REGEXP_REPLACE(UPPER(TRIM(COALESCE(model, ''))), '\s+', ' ', 'g') AS norm_mdl,
        UPPER(TRIM(COALESCE(typecode, ''))) AS typecode,
        COUNT(*) AS row_count
    FROM raw_opensky_aircraft
    WHERE UPPER(TRIM(COALESCE(typecode, ''))) IN ('DC10', 'B721', 'B722', 'A310', 'VC10', 'MG21', 'L101', 'B742')
       OR model ILIKE '%DC-10%' OR model ILIKE '%DC10%' OR model ILIKE '%DC 10%'
       OR model ILIKE '%MD-10%' OR model ILIKE '%KC-10%' OR model ILIKE '%KDC-10%'
       OR model ILIKE '%727%'
       OR model ILIKE '%A310%' OR model ILIKE '%A-310%'
       OR model ILIKE '%VC10%' OR model ILIKE '%VC-10%'
       OR model ILIKE '%MIG-21%' OR model ILIKE '%MIG 21%' OR model ILIKE '%MIG21%'
       OR model ILIKE '%L-1011%' OR model ILIKE '%L1011%' OR model ILIKE '%TRISTAR%'
       OR model ILIKE '%747-2%' OR model ILIKE '%747 2%' OR model ILIKE '%E-4B%' OR model ILIKE '%VC-25%'
    GROUP BY 1, 2, 3
)
SELECT
    'opensky' AS source,
    o.norm_mfr,
    o.norm_mdl,
    o.typecode,
    o.row_count
FROM opensky_norm o
LEFT JOIN type_map t
    ON t.source = 'opensky'
   AND t.raw_mfr = o.norm_mfr
   AND t.raw_mdl = o.norm_mdl
WHERE t.id IS NULL
ORDER BY o.row_count DESC, o.norm_mfr, o.norm_mdl;
