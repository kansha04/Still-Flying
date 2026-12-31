-- Incremental, idempotent Week 3 schema updates.
-- Safe to run on populated tables; never modifies raw_* staging tables.

-- 1. aircraft_types: store CSV reference facts (units built & first flight)
ALTER TABLE aircraft_types
    ADD COLUMN IF NOT EXISTS units_built_text TEXT,
    ADD COLUMN IF NOT EXISTS first_flight DATE;

-- 2. airframes: dynamic estimated current-use status (separate from static built-as role)
ALTER TABLE airframes
    ADD COLUMN IF NOT EXISTS estimated_status TEXT,
    ADD COLUMN IF NOT EXISTS status_confidence TEXT,
    ADD COLUMN IF NOT EXISTS status_source TEXT,
    ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS status_notes TEXT,
    ADD COLUMN IF NOT EXISTS faa_status_code TEXT,
    ADD COLUMN IF NOT EXISTS faa_air_worth_date TEXT,
    ADD COLUMN IF NOT EXISTS faa_expiration_date TEXT,
    ADD COLUMN IF NOT EXISTS opensky_checked_at TIMESTAMPTZ;

-- 3. Curated override table for sourced retirements / museum survivors
CREATE TABLE IF NOT EXISTS status_overrides (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    match_scope TEXT NOT NULL,         -- 'icao24_hex', 'registration', 'type_variant', or 'type_code'
    match_value TEXT NOT NULL,         -- e.g. 'KC-10A', 'ab3def', 'N823VV'
    estimated_status TEXT NOT NULL,    -- 'active', 'stored', 'retired', 'museum', 'scrapped', 'unknown'
    confidence TEXT NOT NULL,          -- 'high', 'medium', 'low'
    notes TEXT,
    source_url TEXT,
    effective_date DATE,
    CONSTRAINT unique_status_override UNIQUE (match_scope, match_value)
);

CREATE INDEX IF NOT EXISTS idx_airframes_estimated_status ON airframes(estimated_status);
CREATE INDEX IF NOT EXISTS idx_airframes_opensky_checked_at ON airframes(opensky_checked_at);
