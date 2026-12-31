// Shared formatters, label lookups, and map station coordinates.

export type RegistryStatus = "faa_active" | "opensky_only" | "deregistered";

export type EstimatedStatus =
  | "active"
  | "stored"
  | "retired"
  | "museum"
  | "scrapped"
  | "unknown";

export type StatusConfidence = "high" | "medium" | "low";

export const ROLE_LABELS: Record<string, string> = {
  passenger: "Passenger",
  freighter: "Freighter",
  convertible: "Convertible",
  combi: "Combi",
  military: "Military",
  other: "Utility / Other",
};

export const SOURCE_LABELS: Record<string, string> = {
  faa_master: "FAA Active Registry",
  opensky: "OpenSky Aug 2025",
  faa_dereg: "FAA Deregistered",
};

export function formatBuiltDate(builtDate: string | null | undefined): string {
  if (!builtDate) return "—";
  // FAA year_mfr is stored as YYYY-01-01; display only the year so we never fabricate Jan 1.
  if (builtDate.endsWith("-01-01")) {
    return builtDate.slice(0, 4);
  }
  return builtDate;
}

export function formatEventDate(value: Date | string | null | undefined): string {
  if (!value) return "Date unknown";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "Date unknown";
  return d.toISOString().slice(0, 10);
}

export function isPrivateOwner(name: string | null | undefined): boolean {
  return Boolean(name && name.startsWith("Privately owned"));
}

export function deriveRegistryStatus(flags: {
  hasFaaMaster: boolean;
  hasOpenSky: boolean;
  hasFaaDereg: boolean;
}): RegistryStatus {
  if (flags.hasFaaMaster) return "faa_active";
  if (flags.hasOpenSky) return "opensky_only";
  return "deregistered";
}

export function statusLabel(status: RegistryStatus): string {
  switch (status) {
    case "faa_active":
      return "FAA Active";
    case "opensky_only":
      return "OpenSky Listed";
    case "deregistered":
      return "FAA Deregistered";
  }
}

export function estimatedStatusLabel(
  status: string | null | undefined
): string {
  if (!status) return "Unestimated";
  switch (status.trim().toLowerCase()) {
    case "active":
      return "Active";
    case "stored":
      return "Stored";
    case "retired":
      return "Retired";
    case "museum":
      return "Museum / Preserved";
    case "scrapped":
      return "Scrapped";
    case "unknown":
      return "Unknown";
    default:
      return status;
  }
}

export function confidenceLabel(
  confidence: string | null | undefined
): string {
  if (!confidence) return "Unknown";
  switch (confidence.trim().toLowerCase()) {
    case "high":
      return "High";
    case "medium":
      return "Medium";
    case "low":
      return "Low";
    default:
      return confidence;
  }
}

export function statusSourceLabel(source: string | null | undefined): string {
  if (!source) return "Unknown source";
  switch (source.trim().toLowerCase()) {
    case "curated_override":
      return "Curated Override";
    case "opensky_adsb":
      return "OpenSky ADS-B";
    case "registry_heuristic":
      return "Registry Heuristic";
    default:
      return source;
  }
}

export function classifyTypeCategory(
  icao: string | null,
  totalAirframes: number
): ("civil" | "military" | "historic")[] {
  const code = (icao || "").toUpperCase();
  const militaryCodes = new Set([
    "MG21",
    "F4",
    "F104",
    "B52",
    "B1",
    "B2",
    "LTNG",
    "VULC",
    "MOSQ",
    "LANC",
    "VC10",
  ]);
  const historicCodes = new Set([
    "CONC",
    "T144",
    "JU52",
    "TRIM",
    "B377",
    "COMT",
    "S210",
    "CONI",
    "DC3",
    "DC4",
    "DC6",
    "C46",
    "L101",
    "VC10",
    "VULC",
    "LANC",
    "MOSQ",
    "LTNG",
  ]);

  const tags: ("civil" | "military" | "historic")[] = [];
  if (militaryCodes.has(code)) {
    tags.push("military");
  } else {
    tags.push("civil");
  }
  if (historicCodes.has(code) || (totalAirframes > 0 && totalAirframes <= 60)) {
    tags.push("historic");
  }
  return tags;
}

// Normalize mixed 2-letter ISO codes (FAA) and full country names (OpenSky)
const COUNTRY_ALIASES: Record<string, string> = {
  US: "United States",
  USA: "United States",
  "UNITED STATES": "United States",
  "UNITED STATES OF AMERICA": "United States",
  CA: "Canada",
  CANADA: "Canada",
  GB: "United Kingdom",
  UK: "United Kingdom",
  "UNITED KINGDOM": "United Kingdom",
  DE: "Germany",
  GERMANY: "Germany",
  FR: "France",
  FRANCE: "France",
  AU: "Australia",
  AUSTRALIA: "Australia",
  RU: "Russia",
  RUSSIA: "Russia",
  "RUSSIAN FEDERATION": "Russia",
  CN: "China",
  CHINA: "China",
  JP: "Japan",
  JAPAN: "Japan",
  MX: "Mexico",
  MEXICO: "Mexico",
  BR: "Brazil",
  BRAZIL: "Brazil",
  NL: "Netherlands",
  NETHERLANDS: "Netherlands",
  ES: "Spain",
  SPAIN: "Spain",
  IT: "Italy",
  ITALY: "Italy",
  CH: "Switzerland",
  SWITZERLAND: "Switzerland",
  SE: "Sweden",
  SWEDEN: "Sweden",
  PL: "Poland",
  POLAND: "Poland",
  UA: "Ukraine",
  UKRAINE: "Ukraine",
  AE: "United Arab Emirates",
  "UNITED ARAB EMIRATES": "United Arab Emirates",
  QA: "Qatar",
  QATAR: "Qatar",
  SA: "Saudi Arabia",
  "SAUDI ARABIA": "Saudi Arabia",
  ZA: "South Africa",
  "SOUTH AFRICA": "South Africa",
  CO: "Colombia",
  COLOMBIA: "Colombia",
  VE: "Venezuela",
  VENEZUELA: "Venezuela",
  AR: "Argentina",
  ARGENTINA: "Argentina",
  CL: "Chile",
  CHILE: "Chile",
  IR: "Iran",
  IRAN: "Iran",
  TR: "Turkey",
  TURKEY: "Turkey",
  KR: "South Korea",
  "SOUTH KOREA": "South Korea",
  "REPUBLIC OF KOREA": "South Korea",
  IN: "India",
  INDIA: "India",
  ID: "Indonesia",
  INDONESIA: "Indonesia",
  NZ: "New Zealand",
  "NEW ZEALAND": "New Zealand",
  BE: "Belgium",
  BELGIUM: "Belgium",
  AT: "Austria",
  AUSTRIA: "Austria",
  IE: "Ireland",
  IRELAND: "Ireland",
  LU: "Luxembourg",
  LUXEMBOURG: "Luxembourg",
  SG: "Singapore",
  SINGAPORE: "Singapore",
  HK: "Hong Kong",
  "HONG KONG": "Hong Kong",
  TW: "Taiwan",
  TAIWAN: "Taiwan",
  TH: "Thailand",
  THAILAND: "Thailand",
  MY: "Malaysia",
  MALAYSIA: "Malaysia",
  PH: "Philippines",
  PHILIPPINES: "Philippines",
  KE: "Kenya",
  KENYA: "Kenya",
  NG: "Nigeria",
  NIGERIA: "Nigeria",
  EG: "Egypt",
  EGYPT: "Egypt",
  IL: "Israel",
  ISRAEL: "Israel",
  NO: "Norway",
  NORWAY: "Norway",
  DK: "Denmark",
  DENMARK: "Denmark",
  FI: "Finland",
  FINLAND: "Finland",
  CZ: "Czechia",
  "CZECH REPUBLIC": "Czechia",
  CZECHIA: "Czechia",
  HU: "Hungary",
  HUNGARY: "Hungary",
  PT: "Portugal",
  PORTUGAL: "Portugal",
  GR: "Greece",
  GREECE: "Greece",
  KZ: "Kazakhstan",
  KAZAKHSTAN: "Kazakhstan",
  BY: "Belarus",
  BELARUS: "Belarus",
};

export function normalizeCountry(raw: string | null | undefined): string {
  if (!raw) return "Unknown";
  const key = raw.trim().toUpperCase();
  if (!key) return "Unknown";
  return COUNTRY_ALIASES[key] ?? raw.trim();
}

// Approximate SVG projection coordinates on the 1000x500 Stitch architectural world map
export const COUNTRY_MAP_COORDS: Record<
  string,
  { x: number; y: number; coordsLabel: string }
> = {
  "United States": { x: 205, y: 145, coordsLabel: "39.8° N, 98.6° W" },
  Canada: { x: 215, y: 105, coordsLabel: "56.1° N, 106.3° W" },
  Mexico: { x: 185, y: 195, coordsLabel: "23.6° N, 102.6° W" },
  Colombia: { x: 262, y: 248, coordsLabel: "4.6° N, 74.1° W" },
  Venezuela: { x: 280, y: 242, coordsLabel: "6.4° N, 66.6° W" },
  Brazil: { x: 300, y: 315, coordsLabel: "14.2° S, 51.9° W" },
  Argentina: { x: 278, y: 392, coordsLabel: "38.4° S, 63.6° W" },
  Chile: { x: 258, y: 375, coordsLabel: "35.7° S, 71.5° W" },
  "United Kingdom": { x: 462, y: 108, coordsLabel: "55.4° N, 3.4° W" },
  Ireland: { x: 452, y: 110, coordsLabel: "53.1° N, 7.7° W" },
  France: { x: 472, y: 128, coordsLabel: "46.2° N, 2.2° E" },
  Spain: { x: 458, y: 145, coordsLabel: "40.5° N, 3.7° W" },
  Portugal: { x: 448, y: 146, coordsLabel: "39.4° N, 8.2° W" },
  Netherlands: { x: 482, y: 112, coordsLabel: "52.1° N, 5.3° E" },
  Belgium: { x: 478, y: 117, coordsLabel: "50.5° N, 4.5° E" },
  Luxembourg: { x: 482, y: 121, coordsLabel: "49.8° N, 6.1° E" },
  Germany: { x: 496, y: 115, coordsLabel: "51.2° N, 10.5° E" },
  Switzerland: { x: 490, y: 128, coordsLabel: "46.8° N, 8.2° E" },
  Austria: { x: 508, y: 126, coordsLabel: "47.5° N, 14.6° E" },
  Italy: { x: 502, y: 142, coordsLabel: "41.9° N, 12.6° E" },
  Sweden: { x: 515, y: 88, coordsLabel: "60.1° N, 18.6° E" },
  Norway: { x: 498, y: 86, coordsLabel: "60.5° N, 8.5° E" },
  Denmark: { x: 496, y: 100, coordsLabel: "56.3° N, 9.5° E" },
  Finland: { x: 534, y: 84, coordsLabel: "61.9° N, 25.7° E" },
  Poland: { x: 520, y: 112, coordsLabel: "51.9° N, 19.1° E" },
  Czechia: { x: 510, y: 118, coordsLabel: "49.8° N, 15.5° E" },
  Hungary: { x: 520, y: 127, coordsLabel: "47.2° N, 19.5° E" },
  Ukraine: { x: 552, y: 118, coordsLabel: "48.4° N, 31.2° E" },
  Belarus: { x: 542, y: 105, coordsLabel: "53.7° N, 27.9° E" },
  Greece: { x: 528, y: 150, coordsLabel: "39.1° N, 21.8° E" },
  Turkey: { x: 558, y: 150, coordsLabel: "39.0° N, 35.2° E" },
  Israel: { x: 562, y: 174, coordsLabel: "31.0° N, 34.9° E" },
  Egypt: { x: 545, y: 188, coordsLabel: "26.8° N, 30.8° E" },
  "Saudi Arabia": { x: 585, y: 196, coordsLabel: "23.9° N, 45.1° E" },
  "United Arab Emirates": { x: 615, y: 194, coordsLabel: "23.4° N, 53.8° E" },
  Qatar: { x: 604, y: 192, coordsLabel: "25.4° N, 51.2° E" },
  Iran: { x: 612, y: 168, coordsLabel: "32.4° N, 53.7° E" },
  Russia: { x: 685, y: 98, coordsLabel: "61.5° N, 105.3° E" },
  Kazakhstan: { x: 645, y: 126, coordsLabel: "48.0° N, 66.9° E" },
  India: { x: 695, y: 205, coordsLabel: "20.6° N, 79.0° E" },
  China: { x: 765, y: 158, coordsLabel: "35.9° N, 104.2° E" },
  "Hong Kong": { x: 792, y: 198, coordsLabel: "22.3° N, 114.2° E" },
  Taiwan: { x: 810, y: 194, coordsLabel: "23.7° N, 121.0° E" },
  "South Korea": { x: 822, y: 152, coordsLabel: "35.9° N, 127.8° E" },
  Japan: { x: 852, y: 154, coordsLabel: "36.2° N, 138.3° E" },
  Thailand: { x: 752, y: 222, coordsLabel: "15.9° N, 100.9° E" },
  Malaysia: { x: 762, y: 250, coordsLabel: "4.2° N, 101.9° E" },
  Singapore: { x: 768, y: 258, coordsLabel: "1.4° N, 103.8° E" },
  Indonesia: { x: 792, y: 278, coordsLabel: "0.8° S, 113.9° E" },
  Philippines: { x: 818, y: 222, coordsLabel: "12.9° N, 121.8° E" },
  Australia: { x: 838, y: 360, coordsLabel: "25.3° S, 133.8° E" },
  "New Zealand": { x: 912, y: 405, coordsLabel: "40.9° S, 174.9° E" },
  "South Africa": { x: 525, y: 358, coordsLabel: "30.6° S, 22.9° E" },
  Kenya: { x: 562, y: 268, coordsLabel: "0.0° N, 37.9° E" },
  Nigeria: { x: 495, y: 242, coordsLabel: "9.1° N, 8.7° E" },
};

export const ESTIMATED_STATUS_OPTIONS: {
  id: EstimatedStatus;
  label: string;
}[] = [
  { id: "active", label: "Active" },
  { id: "stored", label: "Stored" },
  { id: "museum", label: "Museum" },
  { id: "retired", label: "Retired" },
  { id: "scrapped", label: "Scrapped" },
  { id: "unknown", label: "Unknown" },
];

export function getEstimatedTotal(counts: {
  estActiveCount: number;
  estStoredCount: number;
  estMuseumCount: number;
  estRetiredCount: number;
  estScrappedCount: number;
  estUnknownCount: number;
}): number {
  return (
    counts.estActiveCount +
    counts.estStoredCount +
    counts.estMuseumCount +
    counts.estRetiredCount +
    counts.estScrappedCount +
    counts.estUnknownCount
  );
}

/**
 * Expand aircraft_types.icao_type_code strings like "DC81–DC87" or "A30B / A306"
 * into normalized uppercase ICAO codes (mirrors pipeline/estimate_status.py).
 */
export function expandIcaoCodes(rawCode: string | null | undefined): string[] {
  if (!rawCode) return [];
  const upper = rawCode.toUpperCase();
  const rng = /^\s*([A-Z]+)(\d+)\s*[–-]\s*\1(\d+)\s*$/.exec(upper);
  if (rng) {
    const prefix = rng[1];
    const start = Number(rng[2]);
    const end = Number(rng[3]);
    if (start <= end) {
      const out: string[] = [];
      for (let n = start; n <= end; n++) {
        out.push(`${prefix}${n}`);
      }
      return out;
    }
  }
  return upper
    .split(/[/–]/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter(Boolean);
}

export function safeExternalUrl(
  rawUrl: string | null | undefined
): { href: string; hostname: string } | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return {
      href: parsed.toString(),
      hostname: parsed.hostname.replace(/^www\./, ""),
    };
  } catch {
    return null;
  }
}

export interface RegistryDiscrepancy {
  severity: "critical" | "warning";
  headline: string;
  explanation: string;
}

export function getRegistryDiscrepancy(data: {
  hasFaaMaster: boolean;
  hasOpenSky: boolean;
  hasFaaDereg: boolean;
  estimatedStatus: string | null;
  statusSource: string | null;
}): RegistryDiscrepancy | null {
  const est = (data.estimatedStatus ?? "").trim().toLowerCase();
  if (!est || est === "unknown") return null;

  const nonActive = new Set(["scrapped", "retired", "museum", "stored"]);

  // 1. FAA Active certificate contradicts non-active estimated status
  if (data.hasFaaMaster && nonActive.has(est)) {
    const estText = estimatedStatusLabel(est);
    const srcText =
      data.statusSource === "curated_override"
        ? "Curated Override"
        : "FAA / Registry Heuristics";
    return {
      severity: est === "scrapped" ? "critical" : "warning",
      headline: `Registry Lag Detected · FAA Active vs. ${estText}`,
      explanation: `This airframe still appears on the US FAA MASTER active register, but is estimated as ${estText} via ${srcText}. FAA certificates remain open for up to 7 years and frequently lag scrapping, retirement, or museum placement.`,
    };
  }

  // 2. OpenSky listing contradicts curated non-active override
  if (
    !data.hasFaaMaster &&
    data.hasOpenSky &&
    data.statusSource === "curated_override" &&
    nonActive.has(est)
  ) {
    const estText = estimatedStatusLabel(est);
    return {
      severity: est === "scrapped" ? "critical" : "warning",
      headline: `Registry Lag Detected · OpenSky Listed vs. ${estText}`,
      explanation: `This hull still appears in the OpenSky August 2025 metadata snapshot, but a curated override marks it as ${estText}. Static metadata snapshots lag real-world fleet retirements.`,
    };
  }

  // 3. Deregistered-only record contradicts active ADS-B / curated estimate
  if (!data.hasFaaMaster && !data.hasOpenSky && data.hasFaaDereg && est === "active") {
    return {
      severity: "warning",
      headline: "Registry Lag Detected · FAA Deregistered vs. Active",
      explanation:
        "US FAA records show this hull as deregistered, but recent ADS-B telemetry or a curated override indicates active operations (for example, under a foreign registration).",
    };
  }

  return null;
}

export function buildStaleStatusIssueUrl(data: {
  id: number;
  manufacturer: string;
  model: string;
  icaoTypeCode: string | null;
  variant: string | null;
  registration: string | null;
  icao24Hex: string | null;
  serialNumber: string | null;
  registryStatus: RegistryStatus;
  estimatedStatus: string | null;
  statusConfidence: string | null;
  statusSource: string | null;
}): string {
  const ident =
    data.registration ??
    (data.icao24Hex ? data.icao24Hex.toUpperCase() : null) ??
    (data.serialNumber ? `MSN ${data.serialNumber}` : `Airframe #${data.id}`);

  const title = `Status update: ${ident} (${data.manufacturer} ${data.model})`;
  const body = [
    "### Airframe Reference",
    `- **Page:** \`/airframes/${data.id}\``,
    `- **Type:** ${data.manufacturer} ${data.model}${data.icaoTypeCode ? ` (\`${data.icaoTypeCode}\`)` : ""}`,
    `- **Variant:** ${data.variant ?? "—"}`,
    `- **Registration:** ${data.registration ?? "—"}`,
    `- **ICAO24 Hex:** ${data.icao24Hex ?? "—"}`,
    `- **Serial / MSN:** ${data.serialNumber ?? "—"}`,
    `- **Current Registry Status:** ${statusLabel(data.registryStatus)}`,
    `- **Current Estimated Status:** ${estimatedStatusLabel(data.estimatedStatus)}${data.statusConfidence ? ` (${confidenceLabel(data.statusConfidence)})` : ""}${data.statusSource ? ` via ${statusSourceLabel(data.statusSource)}` : ""}`,
    "",
    "### Proposed Correction",
    "- **Suggested status:** `active | stored | retired | museum | scrapped`",
    "- **Effective date (YYYY-MM-DD):** ",
    "- **Public source URL (Wikipedia, news, FAA, museum — no scraped paywalled DBs):** ",
    "- **Notes:** ",
  ].join("\n");

  const params = new URLSearchParams({ title, body });
  return `https://github.com/kansha04/Still-Flying/issues/new?${params.toString()}`;
}

export interface TypeContextNote {
  badge: string;
  summary: string;
  detail: string;
}

export const TYPE_CONTEXT_NOTES: Record<string, TypeContextNote> = {
  T144: {
    badge: "No Civil Registry Records",
    summary:
      "Retired Soviet supersonic transport with no FAA or OpenSky registry entries.",
    detail:
      "Sixteen Tu-144 airframes were built between 1968 and 1983. Commercial passenger service ended in 1978, with the final Tu-144LL research flights concluding in 1999. Because no hulls hold active civil registrations or Mode-S entries in FAA or OpenSky August 2025 snapshots, 0 airframes appear in the ledger; several survivors are preserved in museums in Russia and Germany.",
  },
  B2: {
    badge: "Outside Open Registries",
    summary:
      "Active USAF stealth bomber fleet omitted from public civil and OpenSky registries.",
    detail:
      "Twenty-one B-2A Spirit aircraft were built for the United States Air Force. As a classified strategic bomber operating outside civil aviation registries and omitted from public OpenSky aircraft metadata snapshots, 0 airframes appear in FAA or OpenSky August 2025 records.",
  },
  B52: {
    badge: "Typecode-Only Military Telemetry",
    summary:
      "Matched via OpenSky ICAO typecode (B52); operator, MSN, and build dates are omitted in raw military metadata.",
    detail:
      "OpenSky records these 59 USAF B-52 airframes by Mode-S hex code and military tail number (e.g., 60-xxxx) under typecode B52, while leaving manufacturer, model, operator, and build-year fields blank. Because no operator records are attached, regional map pins and custodian counts are unavailable.",
  },
  B1: {
    badge: "Typecode-Only Military Telemetry",
    summary:
      "Matched via OpenSky ICAO typecode (B1); operator, MSN, and build dates are omitted in raw military metadata.",
    detail:
      "OpenSky lists 7 USAF B-1B airframes by Mode-S hex code and military tail number (e.g., 85-xxxx / 86-xxxx) under typecode B1, with blank manufacturer, model, operator, and build-year fields. Because no operator records are attached, regional map pins and custodian counts are unavailable.",
  },
};

export function getTypeContextNote(
  icaoTypeCode: string | null | undefined
): TypeContextNote | null {
  if (!icaoTypeCode) return null;
  for (const code of expandIcaoCodes(icaoTypeCode)) {
    if (TYPE_CONTEXT_NOTES[code]) {
      return TYPE_CONTEXT_NOTES[code];
    }
  }
  return null;
}
