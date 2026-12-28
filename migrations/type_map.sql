CREATE TABLE IF NOT EXISTS type_map (
    id SERIAL PRIMARY KEY,
    source TEXT NOT NULL,
    raw_mfr TEXT NOT NULL,
    raw_mdl TEXT NOT NULL,
    type_code TEXT NOT NULL,
    variant TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('passenger', 'freighter', 'convertible', 'combi', 'military', 'other')),
    notes TEXT,
    loaded_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (source, raw_mfr, raw_mdl)
);
