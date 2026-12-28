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
  },
  (t) => [
    index("idx_airframes_icao24_hex").on(t.icao24Hex),
    index("idx_airframes_registration").on(t.registration),
    index("idx_airframes_type_id").on(t.typeId),
  ]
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
