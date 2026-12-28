-- Incremental, idempotent updates to the core schema (safe on populated aircraft_types).

-- 1. operators: allow unknown country and enforce unique name for idempotent upserts
ALTER TABLE operators
    ALTER COLUMN country DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'unique_operator_name'
    ) THEN
        ALTER TABLE operators
            ADD CONSTRAINT unique_operator_name UNIQUE (name);
    END IF;
END $$;

-- 2. airframes: allow unknown operator, store static built-as variant/role, add dedup_key
ALTER TABLE airframes
    ALTER COLUMN operator_id DROP NOT NULL;

ALTER TABLE airframes
    ADD COLUMN IF NOT EXISTS variant TEXT,
    ADD COLUMN IF NOT EXISTS role TEXT,
    ADD COLUMN IF NOT EXISTS dedup_key TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'unique_airframe_dedup_key'
    ) THEN
        ALTER TABLE airframes
            ADD CONSTRAINT unique_airframe_dedup_key UNIQUE (dedup_key);
    END IF;
END $$;

-- 3. status_events: fix column typo occured_at -> occurred_at and prevent duplicate events
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'status_events'
          AND column_name = 'occured_at'
    ) THEN
        ALTER TABLE status_events RENAME COLUMN occured_at TO occurred_at;
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_status_events_unique
    ON status_events (
        airframe_id,
        status,
        COALESCE(occurred_at, '1900-01-01'::timestamptz),
        source
    );
