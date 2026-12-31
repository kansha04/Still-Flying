"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { OperatorName } from "./Badges";
import { getTypeContextNote } from "@/lib/format";
import type {
  ExplorerOperator,
  ExplorerStation,
  TypeSummary,
} from "@/lib/queries";

export function GlobalMapClient({
  types,
  selectedType,
  stations,
  operators,
}: {
  types: TypeSummary[];
  selectedType: TypeSummary;
  stations: ExplorerStation[];
  operators: ExplorerOperator[];
}) {
  const router = useRouter();
  const [selectedCountry, setSelectedCountry] = useState<string | null>(
    stations[0]?.country ?? null
  );

  const validSelectedCountry =
    selectedCountry && stations.some((st) => st.country === selectedCountry)
      ? selectedCountry
      : null;

  const activeStation =
    stations.find((st) => st.country === validSelectedCountry) ??
    stations[0] ??
    null;

  const visibleOperators = validSelectedCountry
    ? operators.filter((o) => o.country === validSelectedCountry)
    : operators;

  const contextNote = getTypeContextNote(selectedType.icaoTypeCode);

  return (
    <div className="flex flex-col gap-6">
      {/* Page Title & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-outline-variant">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold uppercase tracking-[0.8px] text-secondary">
            Spatial Distribution &amp; Custodians
          </span>
          <h1 className="font-display text-[28px] md:text-[36px] font-medium text-on-surface">
            Global Map &amp; Operator Explorer
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded border border-outline-variant bg-surface-lowest">
            <span className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              Type:
            </span>
            <select
              aria-label="Select aircraft type"
              value={selectedType.id}
              onChange={(e) => router.push(`/explorer?type=${e.target.value}`)}
              className="border-0 bg-transparent p-0 pr-4 font-mono text-[12px] text-on-surface focus:outline-none cursor-pointer"
            >
              {types
                .filter((t) => t.totalAirframes > 0)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.icaoTypeCode ?? "—"} · {t.manufacturer} {t.model} (
                    {t.totalAirframes.toLocaleString()})
                  </option>
                ))}
            </select>
          </div>

          <div className="flex items-center gap-4 px-3 py-2 rounded border border-outline-variant bg-surface-lowest">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-status-airworthy">
              <span className="w-2 h-2 rounded-full bg-status-airworthy" />
              FAA Active
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-status-stored">
              <span className="w-2 h-2 rounded-full bg-status-stored" />
              OpenSky
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase text-status-static">
              <span className="w-2 h-2 rounded-full bg-status-static" />
              Historical
            </span>
          </div>
        </div>
      </div>

      {/* Split Map & Operator Directory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Precision Architectural SVG World Map */}
        <section
          aria-label="Global airframe distribution map"
          className="lg:col-span-8 rounded border border-outline-variant bg-surface-lowest flex flex-col justify-between overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-low flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[12px] text-on-surface-variant">
              PROJECTION: WGS84 · PLOTTED REGIONS: {stations.length}
            </span>
            <span className="font-mono text-[12px] tabular-nums text-on-surface">
              {activeStation
                ? `${activeStation.country.toUpperCase()} · ${activeStation.coordsLabel} (${activeStation.totalCount.toLocaleString()} HULLS)`
                : "NO COUNTRY COORDINATES RECORDED"}
            </span>
          </div>

          <div className="relative w-full bg-surface-lowest p-4">
            <svg
              viewBox="0 0 1000 500"
              className="w-full h-auto"
              role="img"
              aria-label="World map showing airframe distribution by operator country"
            >
              {/* Subtle Graticule */}
              <g
                className="stroke-outline-variant"
                strokeWidth="0.5"
                strokeDasharray="2 4"
              >
                <line x1="0" y1="125" x2="1000" y2="125" />
                <line x1="0" y1="250" x2="1000" y2="250" />
                <line x1="0" y1="375" x2="1000" y2="375" />
                <line x1="250" y1="0" x2="250" y2="500" />
                <line x1="500" y1="0" x2="500" y2="500" />
                <line x1="750" y1="0" x2="750" y2="500" />
              </g>

              {/* Architectural Landmass Silhouettes (from Stitch GlobalMapExplorer) */}
              <g
                className="fill-surface-variant stroke-outline-variant"
                strokeWidth="1"
              >
                <path d="M110,75 L240,65 L290,105 L265,155 L220,175 L195,215 L155,205 L130,155 L95,125 Z" />
                <path d="M235,235 L295,245 L335,295 L305,385 L265,445 L245,425 L235,325 Z" />
                <path d="M445,85 L540,70 L565,115 L525,155 L465,150 L440,120 Z" />
                <path d="M450,175 L545,175 L595,235 L565,335 L515,385 L475,325 L445,245 Z" />
                <path d="M565,70 L820,75 L875,145 L830,215 L735,235 L655,215 L585,175 L560,120 Z" />
                <path d="M775,315 L870,315 L895,375 L845,405 L770,385 Z" />
              </g>

              {/* Interactive Country Pins */}
              {stations.map((st) => {
                const isSelected = activeStation?.country === st.country;
                const fillClass = isSelected
                  ? "fill-secondary"
                  : st.activeCount > 0
                    ? "fill-status-airworthy"
                    : st.openskyCount > 0
                      ? "fill-status-stored"
                      : "fill-status-static";
                const haloR = Math.min(
                  20,
                  Math.max(8, 6 + Math.round(Math.log2(st.totalCount + 1) * 2))
                );
                const handleToggle = () =>
                  setSelectedCountry(
                    validSelectedCountry === st.country ? null : st.country
                  );

                return (
                  <g
                    key={st.country}
                    transform={`translate(${st.x}, ${st.y})`}
                    role="button"
                    tabIndex={0}
                    aria-label={`Select ${st.country}: ${st.totalCount} indexed hulls`}
                    onClick={handleToggle}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleToggle();
                      }
                    }}
                    className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <title>
                      {st.country}: {st.totalCount} hulls ({st.activeCount} FAA
                      active, {st.openskyCount} OpenSky)
                    </title>
                    <circle
                      r={isSelected ? haloR + 4 : haloR}
                      className={`${fillClass} opacity-20`}
                    />
                    <circle
                      r={isSelected ? 6.5 : 4.5}
                      className={`${fillClass} stroke-surface-lowest`}
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="px-5 py-3.5 border-t border-outline-variant bg-surface-low flex flex-wrap items-center justify-between gap-2">
            <span className="text-[13px] text-on-surface-variant">
              {validSelectedCountry
                ? `Filtering custodians in ${validSelectedCountry}. Click the pin again to show all regions.`
                : stations.length > 0
                  ? "Select any region pin on the map to filter operators & custodians."
                  : "No operator country coordinates are recorded for this type."}
            </span>
            <Link
              href={`/types/${selectedType.id}`}
              className="inline-flex items-center gap-1 text-[14px] font-medium text-on-surface hover:text-secondary transition-colors duration-120"
            >
              <span>Full ledger</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Right: Operator & Custodian Directory */}
        <aside
          aria-label="Operators and custodians"
          className="lg:col-span-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-[18px] font-medium text-on-surface">
              Operators &amp; Custodians
            </h2>
            {validSelectedCountry ? (
              <button
                type="button"
                onClick={() => setSelectedCountry(null)}
                className="font-mono text-[11px] uppercase text-secondary hover:underline cursor-pointer"
              >
                Clear ({validSelectedCountry})
              </button>
            ) : (
              <span className="font-mono text-[12px] text-on-surface-variant">
                {operators.length > 0 ? `TOP ${operators.length}` : "0 LISTED"}
              </span>
            )}
          </div>

          {operators.length === 0 ? (
            <div className="p-5 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-3">
              <span className="self-start px-2 py-0.5 rounded bg-surface-low border border-outline-variant font-mono text-[11px] uppercase tracking-[0.6px] text-secondary">
                {contextNote?.badge ?? "No Operator Metadata"}
              </span>
              <p className="text-[13px] leading-relaxed text-on-surface-variant">
                {contextNote?.detail ??
                  `None of the ${selectedType.totalAirframes.toLocaleString()} indexed ${selectedType.manufacturer} ${selectedType.model} airframes carry operator or country attribution in FAA or OpenSky metadata, so regional pins and custodian cards cannot be plotted.`}
              </p>
              <Link
                href={`/types/${selectedType.id}`}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-on-surface hover:text-secondary transition-colors duration-120 pt-1"
              >
                <span>
                  Inspect {selectedType.totalAirframes.toLocaleString()} individual tail &amp; hex records
                </span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-[540px] overflow-y-auto pr-1">
              {(visibleOperators.length > 0 ? visibleOperators : operators).map(
                (op) => {
                  const highlight = validSelectedCountry === op.country;
                  return (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setSelectedCountry(op.country)}
                      className={`text-left p-4 rounded border bg-surface-lowest flex flex-col gap-1.5 transition-colors duration-120 cursor-pointer ${
                        highlight
                          ? "border-primary"
                          : "border-outline-variant hover:border-primary"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-2">
                        <span className="font-mono text-[12px] tabular-nums text-on-surface-variant">
                          {op.totalCount.toLocaleString()}{" "}
                          {op.totalCount === 1 ? "HULL" : "HULLS"}
                          {op.icaoCode ? ` · ${op.icaoCode}` : ""}
                        </span>
                        <span
                          className={`font-mono text-[11px] uppercase ${
                            op.activeCount > 0
                              ? "text-status-airworthy"
                              : op.openskyCount > 0
                                ? "text-status-stored"
                                : "text-status-static"
                          }`}
                        >
                          {op.activeCount > 0
                            ? `${op.activeCount} FAA Active`
                            : op.openskyCount > 0
                              ? `${op.openskyCount} OpenSky`
                              : "Historical"}
                        </span>
                      </div>
                      <div className="text-[15px] font-semibold text-on-surface">
                        <OperatorName name={op.name} />
                      </div>
                      <div className="text-[13px] text-on-surface-variant">
                        {op.country}
                      </div>
                    </button>
                  );
                }
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
