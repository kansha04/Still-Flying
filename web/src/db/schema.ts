import {
  pgTable,
  integer,
  serial,
  text,
  varchar,
  date,
  timestamp,
  unique,
  index,
} from "drizzle-orm/pg-core";

// Read-only mirror of the PostgreSQL schema managed by Python migrations/*.sql.
// Do NOT run drizzle-kit push against the database.

export const aircraftTypes = pgTable(
  "aircraft_types",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    manufacturer: text("manufacturer").notNull(),
    model: text("model").notNull(),
    variant: text("variant"),
    icaoTypeCode: text("icao_type_code"),
    unitsBuiltText: text("units_built_text"),
    firstFlight: date("first_flight"),
  },
  (t) => [unique("unique_manufacturer_model").on(t.manufacturer, t.model)]
);

export const operators = pgTable("operators", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique("unique_operator_name"),
  country: text("country"),
  icaoCode: text("icao_code"),
  iataCode: text("iata_code"),
});

export const airframes = pgTable(
  "airframes",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    typeId: integer("type_id")
      .notNull()
      .references(() => aircraftTypes.id),
    operatorId: integer("operator_id").references(() => operators.id),
    registration: text("registration"),
    icao24Hex: varchar("icao24_hex", { length: 6 }),
    serialNumber: text("serial_number"),
    builtDate: date("built_date"),
    variant: text("variant"),
    role: text("role"),
    dedupKey: text("dedup_key").unique("unique_airframe_dedup_key"),
    estimatedStatus: text("estimated_status"),
    statusConfidence: text("status_confidence"),
    statusSource: text("status_source"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    statusUpdatedAt: timestamp("status_updated_at", { withTimezone: true }),
    statusNotes: text("status_notes"),
    faaStatusCode: text("faa_status_code"),
    faaAirWorthDate: text("faa_air_worth_date"),
    faaExpirationDate: text("faa_expiration_date"),
    openskyCheckedAt: timestamp("opensky_checked_at", { withTimezone: true }),
  },
  (t) => [
    index("idx_airframes_icao24_hex").on(t.icao24Hex),
    index("idx_airframes_registration").on(t.registration),
    index("idx_airframes_type_id").on(t.typeId),
    index("idx_airframes_estimated_status").on(t.estimatedStatus),
    index("idx_airframes_opensky_checked_at").on(t.openskyCheckedAt),
  ]
);

export const statusOverrides = pgTable(
  "status_overrides",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    matchScope: text("match_scope").notNull(),
    matchValue: text("match_value").notNull(),
    estimatedStatus: text("estimated_status").notNull(),
    confidence: text("confidence").notNull(),
    notes: text("notes"),
    sourceUrl: text("source_url"),
    effectiveDate: date("effective_date"),
  },
  (t) => [unique("unique_status_override").on(t.matchScope, t.matchValue)]
);

export const statusEvents = pgTable("status_events", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  airframeId: integer("airframe_id")
    .notNull()
    .references(() => airframes.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }),
  source: text("source").notNull(),
  notes: text("notes"),
});

export const typeMap = pgTable(
  "type_map",
  {
    id: serial("id").primaryKey(),
    source: text("source").notNull(),
    rawMfr: text("raw_mfr").notNull(),
    rawMdl: text("raw_mdl").notNull(),
    typeCode: text("type_code").notNull(),
    variant: text("variant").notNull(),
    role: text("role").notNull(),
    notes: text("notes"),
    loadedAt: timestamp("loaded_at", { withTimezone: true }).defaultNow(),
  },
  (t) => [unique().on(t.source, t.rawMfr, t.rawMdl)]
);
