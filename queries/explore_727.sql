-- Exploration queries for Boeing 727 spellings across OpenSky and FAA staging tables.

-- 1. OpenSky distinct 727 models
SELECT DISTINCT
    'opensky' AS source,
    manufacturer_name AS raw_mfr,
    model AS raw_mdl
FROM raw_opensky_aircraft
WHERE model ILIKE '%727%' OR typecode IN ('B721', 'B722');

-- 2. FAA ACFTREF distinct 727 models
SELECT DISTINCT
    'faa' AS source,
    mfr AS raw_mfr,
    model AS raw_mdl
FROM raw_faa_acftref
WHERE model ILIKE '%727%';

-- 3. Individual deregistered 727 records in FAA DEREG
SELECT
    d.n_number,
    d.serial_number,
    r.mfr,
    r.model,
    d.cancel_date,
    d.mode_s_code_hex
FROM raw_faa_dereg d
JOIN raw_faa_acftref r
    ON TRIM(d.mfr_mdl_code) = TRIM(r.code)
WHERE r.mfr ILIKE '%BOEING%'
  AND (r.model ILIKE '%727%' OR r.model ILIKE 'B-727%');

-- 4. Accurate active (MASTER) vs. deregistered (DEREG) counts per FAA 727 spelling
WITH master_counts AS (
    SELECT TRIM(mfr_mdl_code) AS code, COUNT(*) AS cnt
    FROM raw_faa_master
    GROUP BY 1
),
dereg_counts AS (
    SELECT TRIM(mfr_mdl_code) AS code, COUNT(*) AS cnt
    FROM raw_faa_dereg
    GROUP BY 1
)
SELECT
    UPPER(TRIM(r.mfr))   AS mfr,
    UPPER(TRIM(r.model)) AS model,
    COALESCE(SUM(m.cnt), 0) AS in_master,
    COALESCE(SUM(d.cnt), 0) AS in_dereg
FROM raw_faa_acftref r
LEFT JOIN master_counts m ON m.code = TRIM(r.code)
LEFT JOIN dereg_counts  d ON d.code = TRIM(r.code)
WHERE r.model ILIKE '%727%'
GROUP BY 1, 2
ORDER BY 2;
