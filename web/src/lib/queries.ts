import { cache } from "react";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  COUNTRY_MAP_COORDS,
  deriveRegistryStatus,
  expandIcaoCodes,
  normalizeCountry,
  type RegistryStatus,
} from "./format";

export interface GlobalStats {
  totalAirframes: number;
  totalOperators: number;
  totalTypes: number;
  populatedTypes: number;
  totalEvents: number;
  totalTypeMapRows: number;
  totalStatusOverrides: number;
}

export interface TypeSummary {
  id: number;
  manufacturer: string;
  model: string;
  variant: string | null;
  icaoTypeCode: string | null;
  unitsBuiltText: string | null;
  firstFlight: string | null;
  totalAirframes: number;
  faaActiveCount: number;
  openskyCount: number;
  deregCount: number;
  estActiveCount: number;
  estStoredCount: number;
  estMuseumCount: number;
  estRetiredCount: number;
  estScrappedCount: number;
  estUnknownCount: number;
}

export interface DirectAirframeHit {
  id: number;
  registration: string | null;
  icao24Hex: string | null;
  serialNumber: string | null;
  variant: string | null;
  typeName: string;
  icaoTypeCode: string | null;
  operatorName: string | null;
  estimatedStatus: string | null;
  statusConfidence: string | null;
}

export interface TypeDetailData {
  type: TypeSummary;
  roles: { role: string; count: number }[];
  variants: { variant: string; role: string; count: number }[];
  topCountries: { country: string; count: number }[];
  topOperators: {
    id: number;
    name: string;
    country: string;
    count: number;
  }[];
  distinctCountryCount: number;
  distinctOperatorCount: number;
}

export interface AirframeRow {
  id: number;
  registration: string | null;
  icao24Hex: string | null;
  serialNumber: string | null;
  builtDate: string | null;
  variant: string | null;
  role: string | null;
  operatorName: string | null;
  operatorCountry: string;
  hasFaaMaster: boolean;
  hasOpenSky: boolean;
  hasFaaDereg: boolean;
  registryStatus: RegistryStatus;
  estimatedStatus: string | null;
  statusConfidence: string | null;
}

export interface AirframeDetailData {
  id: number;
  typeId: number;
  manufacturer: string;
  model: string;
  icaoTypeCode: string | null;
  registration: string | null;
  icao24Hex: string | null;
  serialNumber: string | null;
  builtDate: string | null;
  variant: string | null;
  role: string | null;
  dedupKey: string | null;
  estimatedStatus: string | null;
  statusConfidence: string | null;
  statusSource: string | null;
  lastSeenAt: string | null;
  statusUpdatedAt: string | null;
  statusNotes: string | null;
  statusOverride: {
    matchScope: string;
    matchValue: string;
    sourceUrl: string | null;
    effectiveDate: string | null;
  } | null;
  operator: {
    id: number;
    name: string;
    country: string;
    icaoCode: string | null;
    iataCode: string | null;
  } | null;
  events: {
    id: number;
    status: string;
    occurredAt: string | null;
    source: string;
    notes: string | null;
  }[];
  hasFaaMaster: boolean;
  hasOpenSky: boolean;
  hasFaaDereg: boolean;
  registryStatus: RegistryStatus;
}

export const getGlobalStats = cache(async (): Promise<GlobalStats> => {
  const result = await db.execute<{
    total_airframes: string;
    total_operators: string;
    total_types: string;
    populated_types: string;
    total_events: string;
    total_type_map: string;
    total_status_overrides: string;
  }>(sql`
    SELECT
      (SELECT COUNT(*) FROM airframes)::text AS total_airframes,
      (SELECT COUNT(*) FROM operators)::text AS total_operators,
      (SELECT COUNT(*) FROM aircraft_types)::text AS total_types,
      (SELECT COUNT(DISTINCT type_id) FROM airframes)::text AS populated_types,
      (SELECT COUNT(*) FROM status_events)::text AS total_events,
      (SELECT COUNT(*) FROM type_map)::text AS total_type_map,
      (SELECT COUNT(*) FROM status_overrides)::text AS total_status_overrides
  `);
  const row = result[0];
  return {
    totalAirframes: Number(row?.total_airframes ?? 0),
    totalOperators: Number(row?.total_operators ?? 0),
    totalTypes: Number(row?.total_types ?? 0),
    populatedTypes: Number(row?.populated_types ?? 0),
    totalEvents: Number(row?.total_events ?? 0),
    totalTypeMapRows: Number(row?.total_type_map ?? 0),
    totalStatusOverrides: Number(row?.total_status_overrides ?? 0),
  };
});

export const getAllTypesWithStats = cache(async (): Promise<TypeSummary[]> => {
  const rows = await db.execute<{
    id: number;
    manufacturer: string;
    model: string;
    variant: string | null;
    icao_type_code: string | null;
    units_built_text: string | null;
    first_flight: string | null;
    total_airframes: string;
    faa_active_count: string;
    opensky_count: string;
    dereg_count: string;
    est_active_count: string;
    est_stored_count: string;
    est_museum_count: string;
    est_retired_count: string;
    est_scrapped_count: string;
    est_unknown_count: string;
  }>(sql`
    WITH per_airframe AS (
      SELECT
        a.id,
        a.type_id,
        a.estimated_status,
        BOOL_OR(se.source = 'faa_master') AS has_master,
        BOOL_OR(se.source = 'opensky') AS has_opensky,
        BOOL_OR(se.source = 'faa_dereg') AS has_dereg
      FROM airframes a
      LEFT JOIN status_events se ON se.airframe_id = a.id
      GROUP BY a.id, a.type_id, a.estimated_status
    )
    SELECT
      t.id,
      t.manufacturer,
      t.model,
      t.variant,
      t.icao_type_code,
      t.units_built_text,
      t.first_flight::text AS first_flight,
      COUNT(p.id)::text AS total_airframes,
      COUNT(p.id) FILTER (WHERE p.has_master)::text AS faa_active_count,
      COUNT(p.id) FILTER (WHERE p.has_opensky)::text AS opensky_count,
      COUNT(p.id) FILTER (WHERE p.has_dereg AND NOT COALESCE(p.has_master, FALSE))::text AS dereg_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'active')::text AS est_active_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'stored')::text AS est_stored_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'museum')::text AS est_museum_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'retired')::text AS est_retired_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'scrapped')::text AS est_scrapped_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'unknown')::text AS est_unknown_count
    FROM aircraft_types t
    LEFT JOIN per_airframe p ON p.type_id = t.id
    GROUP BY t.id, t.manufacturer, t.model, t.variant, t.icao_type_code, t.units_built_text, t.first_flight
    ORDER BY COUNT(p.id) DESC, t.manufacturer ASC, t.model ASC
  `);

  return rows.map((r) => ({
    id: Number(r.id),
    manufacturer: r.manufacturer,
    model: r.model,
    variant: r.variant,
    icaoTypeCode: r.icao_type_code,
    unitsBuiltText: r.units_built_text ?? null,
    firstFlight: r.first_flight ?? null,
    totalAirframes: Number(r.total_airframes),
    faaActiveCount: Number(r.faa_active_count),
    openskyCount: Number(r.opensky_count),
    deregCount: Number(r.dereg_count),
    estActiveCount: Number(r.est_active_count),
    estStoredCount: Number(r.est_stored_count),
    estMuseumCount: Number(r.est_museum_count),
    estRetiredCount: Number(r.est_retired_count),
    estScrappedCount: Number(r.est_scrapped_count),
    estUnknownCount: Number(r.est_unknown_count),
  }));
});

export async function searchDirectAirframes(
  rawQuery: string,
  limit = 12
): Promise<DirectAirframeHit[]> {
  const q = rawQuery.trim();
  if (q.length < 2) return [];
  const pattern = `%${q}%`;
  const exactUpper = q.toUpperCase();
  const exactLower = q.toLowerCase();

  const rows = await db.execute<{
    id: number;
    registration: string | null;
    icao24_hex: string | null;
    serial_number: string | null;
    variant: string | null;
    manufacturer: string;
    model: string;
    icao_type_code: string | null;
    operator_name: string | null;
    estimated_status: string | null;
    status_confidence: string | null;
  }>(sql`
    SELECT
      a.id,
      a.registration,
      a.icao24_hex,
      a.serial_number,
      a.variant,
      t.manufacturer,
      t.model,
      t.icao_type_code,
      o.name AS operator_name,
      a.estimated_status,
      a.status_confidence
    FROM airframes a
    JOIN aircraft_types t ON t.id = a.type_id
    LEFT JOIN operators o ON o.id = a.operator_id
    WHERE a.registration ILIKE ${pattern}
       OR a.icao24_hex ILIKE ${pattern}
       OR a.serial_number ILIKE ${pattern}
    ORDER BY
      CASE
        WHEN UPPER(COALESCE(a.registration, '')) = ${exactUpper}
          OR LOWER(COALESCE(a.icao24_hex, '')) = ${exactLower}
          OR UPPER(COALESCE(a.serial_number, '')) = ${exactUpper}
        THEN 0 ELSE 1
      END,
      a.registration ASC NULLS LAST
    LIMIT ${limit}
  `);

  return rows.map((r) => ({
    id: Number(r.id),
    registration: r.registration,
    icao24Hex: r.icao24_hex,
    serialNumber: r.serial_number,
    variant: r.variant,
    typeName: `${r.manufacturer} ${r.model}`,
    icaoTypeCode: r.icao_type_code,
    operatorName: r.operator_name,
    estimatedStatus: r.estimated_status ?? null,
    statusConfidence: r.status_confidence ?? null,
  }));
}

export const getTypeDetail = cache(async (
  typeId: number
): Promise<TypeDetailData | null> => {
  const summaryRows = await db.execute<{
    id: number;
    manufacturer: string;
    model: string;
    variant: string | null;
    icao_type_code: string | null;
    units_built_text: string | null;
    first_flight: string | null;
    total_airframes: string;
    faa_active_count: string;
    opensky_count: string;
    dereg_count: string;
    est_active_count: string;
    est_stored_count: string;
    est_museum_count: string;
    est_retired_count: string;
    est_scrapped_count: string;
    est_unknown_count: string;
  }>(sql`
    WITH per_airframe AS (
      SELECT
        a.id,
        a.type_id,
        a.estimated_status,
        BOOL_OR(se.source = 'faa_master') AS has_master,
        BOOL_OR(se.source = 'opensky') AS has_opensky,
        BOOL_OR(se.source = 'faa_dereg') AS has_dereg
      FROM airframes a
      LEFT JOIN status_events se ON se.airframe_id = a.id
      WHERE a.type_id = ${typeId}
      GROUP BY a.id, a.type_id, a.estimated_status
    )
    SELECT
      t.id,
      t.manufacturer,
      t.model,
      t.variant,
      t.icao_type_code,
      t.units_built_text,
      t.first_flight::text AS first_flight,
      COUNT(p.id)::text AS total_airframes,
      COUNT(p.id) FILTER (WHERE p.has_master)::text AS faa_active_count,
      COUNT(p.id) FILTER (WHERE p.has_opensky)::text AS opensky_count,
      COUNT(p.id) FILTER (WHERE p.has_dereg AND NOT COALESCE(p.has_master, FALSE))::text AS dereg_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'active')::text AS est_active_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'stored')::text AS est_stored_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'museum')::text AS est_museum_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'retired')::text AS est_retired_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'scrapped')::text AS est_scrapped_count,
      COUNT(p.id) FILTER (WHERE p.estimated_status = 'unknown')::text AS est_unknown_count
    FROM aircraft_types t
    LEFT JOIN per_airframe p ON p.type_id = t.id
    WHERE t.id = ${typeId}
    GROUP BY t.id, t.manufacturer, t.model, t.variant, t.icao_type_code, t.units_built_text, t.first_flight
  `);

  const s = summaryRows[0];
  if (!s) return null;

  const [roleRows, variantRows, countryRows, operatorRows, opCountRows] =
    await Promise.all([
      db.execute<{ role: string; count: string }>(sql`
        SELECT COALESCE(role, 'other') AS role, COUNT(*)::text AS count
        FROM airframes
        WHERE type_id = ${typeId}
        GROUP BY 1
        ORDER BY COUNT(*) DESC
      `),
      db.execute<{ variant: string; role: string; count: string }>(sql`
        SELECT
          COALESCE(variant, 'Unspecified') AS variant,
          COALESCE(role, 'other') AS role,
          COUNT(*)::text AS count
        FROM airframes
        WHERE type_id = ${typeId}
        GROUP BY 1, 2
        ORDER BY COUNT(*) DESC
        LIMIT 20
      `),
      db.execute<{ country: string | null; count: string }>(sql`
        SELECT o.country, COUNT(*)::text AS count
        FROM airframes a
        JOIN operators o ON o.id = a.operator_id
        WHERE a.type_id = ${typeId}
          AND TRIM(COALESCE(o.country, '')) <> ''
        GROUP BY o.country
      `),
      db.execute<{
        id: number;
        name: string;
        country: string | null;
        count: string;
      }>(sql`
        SELECT o.id, o.name, o.country, COUNT(*)::text AS count
        FROM airframes a
        JOIN operators o ON o.id = a.operator_id
        WHERE a.type_id = ${typeId}
        GROUP BY o.id, o.name, o.country
        ORDER BY COUNT(*) DESC, o.name ASC
        LIMIT 12
      `),
      db.execute<{ count: string }>(sql`
        SELECT COUNT(DISTINCT operator_id)::text AS count
        FROM airframes
        WHERE type_id = ${typeId} AND operator_id IS NOT NULL
      `),
    ]);

  // Merge country aliases ("US" + "United States" -> "United States")
  const countryTotals = new Map<string, number>();
  for (const r of countryRows) {
    const label = normalizeCountry(r.country);
    if (label === "Unknown") continue;
    countryTotals.set(label, (countryTotals.get(label) ?? 0) + Number(r.count));
  }
  const topCountries = [...countryTotals.entries()]
    .map(([country, count]) => ({ country, count }))
    .sort((a, b) => b.count - a.count);

  return {
    type: {
      id: Number(s.id),
      manufacturer: s.manufacturer,
      model: s.model,
      variant: s.variant,
      icaoTypeCode: s.icao_type_code,
      unitsBuiltText: s.units_built_text ?? null,
      firstFlight: s.first_flight ?? null,
      totalAirframes: Number(s.total_airframes),
      faaActiveCount: Number(s.faa_active_count),
      openskyCount: Number(s.opensky_count),
      deregCount: Number(s.dereg_count),
      estActiveCount: Number(s.est_active_count),
      estStoredCount: Number(s.est_stored_count),
      estMuseumCount: Number(s.est_museum_count),
      estRetiredCount: Number(s.est_retired_count),
      estScrappedCount: Number(s.est_scrapped_count),
      estUnknownCount: Number(s.est_unknown_count),
    },
    roles: roleRows.map((r) => ({ role: r.role, count: Number(r.count) })),
    variants: variantRows.map((r) => ({
      variant: r.variant,
      role: r.role,
      count: Number(r.count),
    })),
    topCountries,
    topOperators: operatorRows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      country: normalizeCountry(r.country),
      count: Number(r.count),
    })),
    distinctCountryCount: topCountries.length,
    distinctOperatorCount: Number(opCountRows[0]?.count ?? 0),
  };
});

export async function getTypeAirframes(
  typeId: number,
  options: {
    q?: string;
    status?: string;
    est?: string;
    role?: string;
    page?: number;
    pageSize?: number;
  }
): Promise<{ rows: AirframeRow[]; total: number; page: number; pageSize: number }> {
  const pageSize = Math.min(Math.max(options.pageSize ?? 50, 1), 100);
  const page = Math.max(options.page ?? 1, 1);
  const offset = (page - 1) * pageSize;

  const q = (options.q ?? "").trim();
  const qPattern = q ? `%${q}%` : "";
  const status = (options.status ?? "all").trim().toLowerCase();
  const est = (options.est ?? "all").trim().toLowerCase();
  const role = (options.role ?? "all").trim().toLowerCase();

  const rows = await db.execute<{
    id: number;
    registration: string | null;
    icao24_hex: string | null;
    serial_number: string | null;
    built_date: string | null;
    variant: string | null;
    role: string | null;
    estimated_status: string | null;
    status_confidence: string | null;
    operator_name: string | null;
    operator_country: string | null;
    has_master: boolean;
    has_opensky: boolean;
    has_dereg: boolean;
    total_count: string;
  }>(sql`
    WITH enriched AS (
      SELECT
        a.id,
        a.registration,
        a.icao24_hex,
        a.serial_number,
        a.built_date::text AS built_date,
        a.variant,
        a.role,
        a.estimated_status,
        a.status_confidence,
        o.name AS operator_name,
        o.country AS operator_country,
        COALESCE(BOOL_OR(se.source = 'faa_master'), FALSE) AS has_master,
        COALESCE(BOOL_OR(se.source = 'opensky'), FALSE) AS has_opensky,
        COALESCE(BOOL_OR(se.source = 'faa_dereg'), FALSE) AS has_dereg
      FROM airframes a
      LEFT JOIN operators o ON o.id = a.operator_id
      LEFT JOIN status_events se ON se.airframe_id = a.id
      WHERE a.type_id = ${typeId}
      GROUP BY
        a.id, a.registration, a.icao24_hex, a.serial_number,
        a.built_date, a.variant, a.role,
        a.estimated_status, a.status_confidence,
        o.name, o.country
    ),
    filtered AS (
      SELECT *
      FROM enriched
      WHERE (${role} = 'all' OR COALESCE(role, 'other') = ${role})
        AND (
          ${status} = 'all'
          OR (${status} = 'faa_active' AND has_master)
          OR (${status} = 'opensky_only' AND has_opensky AND NOT has_master)
          OR (${status} = 'deregistered' AND has_dereg AND NOT has_master AND NOT has_opensky)
        )
        AND (
          ${est} = 'all'
          OR (${est} = 'unestimated' AND estimated_status IS NULL)
          OR estimated_status = ${est}
        )
        AND (
          ${qPattern} = ''
          OR COALESCE(registration, '') ILIKE ${qPattern}
          OR COALESCE(serial_number, '') ILIKE ${qPattern}
          OR COALESCE(icao24_hex, '') ILIKE ${qPattern}
          OR COALESCE(operator_name, '') ILIKE ${qPattern}
          OR COALESCE(variant, '') ILIKE ${qPattern}
        )
    )
    SELECT *, COUNT(*) OVER()::text AS total_count
    FROM filtered
    ORDER BY
      CASE estimated_status
        WHEN 'active' THEN 0
        WHEN 'stored' THEN 1
        WHEN 'museum' THEN 2
        WHEN 'unknown' THEN 3
        WHEN 'retired' THEN 4
        WHEN 'scrapped' THEN 5
        ELSE 6
      END,
      CASE
        WHEN has_master THEN 0
        WHEN has_opensky THEN 1
        ELSE 2
      END,
      registration ASC NULLS LAST,
      serial_number ASC NULLS LAST
    LIMIT ${pageSize} OFFSET ${offset}
  `);

  const total = Number(rows[0]?.total_count ?? 0);
  return {
    total,
    page,
    pageSize,
    rows: rows.map((r) => {
      const hasFaaMaster = Boolean(r.has_master);
      const hasOpenSky = Boolean(r.has_opensky);
      const hasFaaDereg = Boolean(r.has_dereg);
      return {
        id: Number(r.id),
        registration: r.registration,
        icao24Hex: r.icao24_hex,
        serialNumber: r.serial_number,
        builtDate: r.built_date,
        variant: r.variant,
        role: r.role,
        operatorName: r.operator_name,
        operatorCountry: normalizeCountry(r.operator_country),
        hasFaaMaster,
        hasOpenSky,
        hasFaaDereg,
        registryStatus: deriveRegistryStatus({
          hasFaaMaster,
          hasOpenSky,
          hasFaaDereg,
        }),
        estimatedStatus: r.estimated_status ?? null,
        statusConfidence: r.status_confidence ?? null,
      };
    }),
  };
}

export const getAirframeDetail = cache(async (
  id: number
): Promise<AirframeDetailData | null> => {
  const rows = await db.execute<{
    id: number;
    type_id: number;
    manufacturer: string;
    model: string;
    icao_type_code: string | null;
    registration: string | null;
    icao24_hex: string | null;
    serial_number: string | null;
    built_date: string | null;
    variant: string | null;
    role: string | null;
    dedup_key: string | null;
    estimated_status: string | null;
    status_confidence: string | null;
    status_source: string | null;
    last_seen_at: string | null;
    status_updated_at: string | null;
    status_notes: string | null;
    op_id: number | null;
    op_name: string | null;
    op_country: string | null;
    op_icao: string | null;
    op_iata: string | null;
  }>(sql`
    SELECT
      a.id,
      a.type_id,
      t.manufacturer,
      t.model,
      t.icao_type_code,
      a.registration,
      a.icao24_hex,
      a.serial_number,
      a.built_date::text AS built_date,
      a.variant,
      a.role,
      a.dedup_key,
      a.estimated_status,
      a.status_confidence,
      a.status_source,
      a.last_seen_at::text AS last_seen_at,
      a.status_updated_at::text AS status_updated_at,
      a.status_notes,
      o.id AS op_id,
      o.name AS op_name,
      o.country AS op_country,
      o.icao_code AS op_icao,
      o.iata_code AS op_iata
    FROM airframes a
    JOIN aircraft_types t ON t.id = a.type_id
    LEFT JOIN operators o ON o.id = a.operator_id
    WHERE a.id = ${id}
    LIMIT 1
  `);

  const r = rows[0];
  if (!r) return null;

  const eventRows = await db.execute<{
    id: number;
    status: string;
    occurred_at: string | null;
    source: string;
    notes: string | null;
  }>(sql`
    SELECT
      id,
      status,
      occurred_at::text AS occurred_at,
      source,
      notes
    FROM status_events
    WHERE airframe_id = ${id}
    ORDER BY occurred_at DESC NULLS LAST, id DESC
  `);

  const hasFaaMaster = eventRows.some((e) => e.source === "faa_master");
  const hasOpenSky = eventRows.some((e) => e.source === "opensky");
  const hasFaaDereg = eventRows.some((e) => e.source === "faa_dereg");

  let statusOverride: AirframeDetailData["statusOverride"] = null;
  if (r.status_source === "curated_override") {
    const clauses: SQL[] = [];
    const normHex = (r.icao24_hex ?? "").trim().toLowerCase();
    if (/^[0-9a-f]{6}$/.test(normHex)) {
      clauses.push(
        sql`(match_scope = 'icao24_hex' AND match_value = ${normHex})`
      );
    }
    const normReg = (r.registration ?? "").trim().toUpperCase().replace(/\s+/g, " ");
    if (normReg) {
      clauses.push(
        sql`(match_scope = 'registration' AND match_value = ${normReg})`
      );
    }
    const normVariant = (r.variant ?? "").trim().toUpperCase().replace(/\s+/g, " ");
    if (normVariant) {
      clauses.push(
        sql`(match_scope = 'type_variant' AND match_value = ${normVariant})`
      );
    }
    const codes = expandIcaoCodes(r.icao_type_code);
    if (codes.length > 0) {
      const codeList = sql.join(
        codes.map((c) => sql`${c}`),
        sql`, `
      );
      clauses.push(
        sql`(match_scope = 'type_code' AND match_value IN (${codeList}))`
      );
    }

    if (clauses.length > 0) {
      const whereClause = sql.join(clauses, sql` OR `);
      const ovRows = await db.execute<{
        match_scope: string;
        match_value: string;
        source_url: string | null;
        effective_date: string | null;
      }>(sql`
        SELECT
          match_scope,
          match_value,
          source_url,
          effective_date::text AS effective_date
        FROM status_overrides
        WHERE ${whereClause}
        ORDER BY
          CASE match_scope
            WHEN 'icao24_hex' THEN 1
            WHEN 'registration' THEN 2
            WHEN 'type_variant' THEN 3
            WHEN 'type_code' THEN 4
            ELSE 5
          END
        LIMIT 1
      `);
      const ov = ovRows[0];
      if (ov) {
        statusOverride = {
          matchScope: ov.match_scope,
          matchValue: ov.match_value,
          sourceUrl: ov.source_url ?? null,
          effectiveDate: ov.effective_date ?? null,
        };
      }
    }
  }

  return {
    id: Number(r.id),
    typeId: Number(r.type_id),
    manufacturer: r.manufacturer,
    model: r.model,
    icaoTypeCode: r.icao_type_code,
    registration: r.registration,
    icao24Hex: r.icao24_hex,
    serialNumber: r.serial_number,
    builtDate: r.built_date,
    variant: r.variant,
    role: r.role,
    dedupKey: r.dedup_key,
    estimatedStatus: r.estimated_status ?? null,
    statusConfidence: r.status_confidence ?? null,
    statusSource: r.status_source ?? null,
    lastSeenAt: r.last_seen_at ?? null,
    statusUpdatedAt: r.status_updated_at ?? null,
    statusNotes: r.status_notes ?? null,
    statusOverride,
    operator: r.op_id
      ? {
          id: Number(r.op_id),
          name: r.op_name ?? "Unknown",
          country: normalizeCountry(r.op_country),
          icaoCode: r.op_icao,
          iataCode: r.op_iata,
        }
      : null,
    events: eventRows.map((e) => ({
      id: Number(e.id),
      status: e.status,
      occurredAt: e.occurred_at,
      source: e.source,
      notes: e.notes,
    })),
    hasFaaMaster,
    hasOpenSky,
    hasFaaDereg,
    registryStatus: deriveRegistryStatus({
      hasFaaMaster,
      hasOpenSky,
      hasFaaDereg,
    }),
  };
});

export interface ExplorerStation {
  country: string;
  totalCount: number;
  activeCount: number;
  openskyCount: number;
  x: number;
  y: number;
  coordsLabel: string;
}

export interface ExplorerOperator {
  id: number;
  name: string;
  country: string;
  icaoCode: string | null;
  iataCode: string | null;
  totalCount: number;
  activeCount: number;
  openskyCount: number;
}

export async function getExplorerData(typeId: number): Promise<{
  stations: ExplorerStation[];
  operators: ExplorerOperator[];
}> {
  const [countryRows, opRows] = await Promise.all([
    db.execute<{
      country: string | null;
      total_count: string;
      active_count: string;
      opensky_count: string;
    }>(sql`
      WITH per_airframe AS (
        SELECT
          a.id,
          a.operator_id,
          COALESCE(BOOL_OR(se.source = 'faa_master'), FALSE) AS has_master,
          COALESCE(BOOL_OR(se.source = 'opensky'), FALSE) AS has_opensky
        FROM airframes a
        LEFT JOIN status_events se ON se.airframe_id = a.id
        WHERE a.type_id = ${typeId}
        GROUP BY a.id, a.operator_id
      )
      SELECT
        o.country,
        COUNT(p.id)::text AS total_count,
        COUNT(p.id) FILTER (WHERE p.has_master)::text AS active_count,
        COUNT(p.id) FILTER (WHERE p.has_opensky)::text AS opensky_count
      FROM per_airframe p
      JOIN operators o ON o.id = p.operator_id
      WHERE TRIM(COALESCE(o.country, '')) <> ''
      GROUP BY o.country
    `),
    db.execute<{
      id: number;
      name: string;
      country: string | null;
      icao_code: string | null;
      iata_code: string | null;
      total_count: string;
      active_count: string;
      opensky_count: string;
    }>(sql`
      WITH per_airframe AS (
        SELECT
          a.id,
          a.operator_id,
          COALESCE(BOOL_OR(se.source = 'faa_master'), FALSE) AS has_master,
          COALESCE(BOOL_OR(se.source = 'opensky'), FALSE) AS has_opensky
        FROM airframes a
        LEFT JOIN status_events se ON se.airframe_id = a.id
        WHERE a.type_id = ${typeId}
        GROUP BY a.id, a.operator_id
      )
      SELECT
        o.id,
        o.name,
        o.country,
        o.icao_code,
        o.iata_code,
        COUNT(p.id)::text AS total_count,
        COUNT(p.id) FILTER (WHERE p.has_master)::text AS active_count,
        COUNT(p.id) FILTER (WHERE p.has_opensky)::text AS opensky_count
      FROM per_airframe p
      JOIN operators o ON o.id = p.operator_id
      GROUP BY o.id, o.name, o.country, o.icao_code, o.iata_code
      ORDER BY COUNT(p.id) FILTER (WHERE p.has_master OR p.has_opensky) DESC, COUNT(p.id) DESC
      LIMIT 18
    `),
  ]);

  const merged = new Map<
    string,
    { totalCount: number; activeCount: number; openskyCount: number }
  >();
  for (const r of countryRows) {
    const label = normalizeCountry(r.country);
    if (label === "Unknown") continue;
    const prev = merged.get(label) ?? {
      totalCount: 0,
      activeCount: 0,
      openskyCount: 0,
    };
    prev.totalCount += Number(r.total_count);
    prev.activeCount += Number(r.active_count);
    prev.openskyCount += Number(r.opensky_count);
    merged.set(label, prev);
  }

  const stations: ExplorerStation[] = [];
  for (const [country, counts] of merged.entries()) {
    const coords = COUNTRY_MAP_COORDS[country];
    if (!coords) continue;
    stations.push({
      country,
      ...counts,
      ...coords,
    });
  }
  stations.sort((a, b) => b.totalCount - a.totalCount);

  return {
    stations,
    operators: opRows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      country: normalizeCountry(r.country),
      icaoCode: r.icao_code,
      iataCode: r.iata_code,
      totalCount: Number(r.total_count),
      activeCount: Number(r.active_count),
      openskyCount: Number(r.opensky_count),
    })),
  };
}
