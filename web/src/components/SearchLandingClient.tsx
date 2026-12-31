"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import { EstimatedStatusBadge } from "@/components/Badges";
import {
  classifyTypeCategory,
  getEstimatedTotal,
  getTypeContextNote,
} from "@/lib/format";
import type { DirectAirframeHit, GlobalStats, TypeSummary } from "@/lib/queries";

type Scope = "all" | "civil" | "military" | "historic";

const SCOPES: { id: Scope; label: string }[] = [
  { id: "all", label: "All Types" },
  { id: "civil", label: "Civil Airliners" },
  { id: "military", label: "Military" },
  { id: "historic", label: "Historic / Rare" },
];

export function SearchLandingClient({
  types,
  stats,
}: {
  types: TypeSummary[];
  stats: GlobalStats;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [directHits, setDirectHits] = useState<DirectAirframeHit[]>([]);
  const [loadingHits, setLoadingHits] = useState(false);

  const filteredTypes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return types.filter((t) => {
      const cats = classifyTypeCategory(t.icaoTypeCode, t.totalAirframes);
      if (scope !== "all" && !cats.includes(scope)) return false;
      if (!q) return true;
      const hay = `${t.manufacturer} ${t.model} ${t.icaoTypeCode ?? ""} ${t.variant ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [types, query, scope]);

  const suggestions = useMemo(() => {
    if (query.trim()) return filteredTypes.slice(0, 6);
    // Default featured highlights mirroring the Stitch landing sheet
    const featuredCodes = ["DC10", "B722", "CONI", "CONC", "VC10", "A310"];
    const featured = featuredCodes
      .map((code) => filteredTypes.find((t) => t.icaoTypeCode === code))
      .filter((x): x is TypeSummary => Boolean(x));
    return featured.length > 0 ? featured.slice(0, 5) : filteredTypes.slice(0, 5);
  }, [filteredTypes, query]);

  // Live lookup for registration / ICAO24 hex / MSN when typing >= 3 chars
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setDirectHits([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingHits(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setDirectHits(data.hits ?? []);
        }
      } catch {
        // ignore abort/network error
      } finally {
        setLoadingHits(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim().toUpperCase();
    if (!trimmed) return;
    // Exact airframe hit wins if present
    const exactHit = directHits.find(
      (h) =>
        h.registration?.toUpperCase() === trimmed ||
        h.icao24Hex?.toUpperCase() === trimmed ||
        h.serialNumber?.toUpperCase() === trimmed
    );
    if (exactHit) {
      router.push(`/airframes/${exactHit.id}`);
      return;
    }
    if (filteredTypes.length > 0) {
      router.push(`/types/${filteredTypes[0].id}`);
      return;
    }
    if (directHits.length > 0) {
      router.push(`/airframes/${directHits[0].id}`);
    }
  }

  return (
    <div className="flex flex-col gap-12">
      {/* Hero Search Section */}
      <section className="max-w-3xl flex flex-col gap-6 pt-2">
        <div className="flex flex-col gap-3">
          <span className="font-body text-[12px] font-semibold uppercase tracking-[0.8px] text-secondary">
            Global Aircraft Provenance
          </span>
          <h1 className="font-display text-[36px] md:text-[56px] font-medium leading-[1.08] tracking-[-0.02em] text-on-surface text-balance">
            Every surviving airframe, located.
          </h1>
          <p className="text-[16px] leading-[24px] text-on-surface-variant max-w-prose">
            Query 52 curated civil, military, and historic aircraft types across FAA active registrations, historical deregistrations, and the OpenSky August 2025 database.
          </p>
        </div>

        {/* Canonical Searchbar with Live Suggestions */}
        <form onSubmit={handleSubmit} role="search" className="relative w-full">
          <div className="flex items-center w-full rounded border border-outline-variant bg-surface-lowest focus-within:border-primary transition-colors duration-120">
            <Search
              className="w-5 h-5 text-on-surface-variant ml-4 shrink-0"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search aircraft type, ICAO code, registration, hex, or serial"
              placeholder="Search type, ICAO code, tail, or hex (e.g., DC-10, CONC, N823VV, ab3def)..."
              className="w-full border-0 bg-transparent px-3 py-4 text-[16px] text-on-surface placeholder:text-on-surface-variant focus:outline-none"
            />
            <button
              type="submit"
              className="mr-2 px-6 py-2.5 bg-primary text-on-primary text-[14px] font-medium rounded hover:bg-primary-container transition-colors duration-120 cursor-pointer shrink-0"
            >
              Search
            </button>
          </div>

          {/* Scope Filter Chips */}
          <div
            className="flex flex-wrap items-center gap-2 pt-3"
            role="group"
            aria-label="Aircraft category filter"
          >
            {SCOPES.map((s) => {
              const active = scope === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScope(s.id)}
                  className={`px-3 py-1 rounded-[2px] border text-[12px] font-semibold uppercase tracking-[0.8px] transition-colors duration-120 cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-on-primary"
                      : "border-outline-variant bg-surface-lowest text-on-surface-variant hover:border-primary hover:text-on-surface"
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* Live Suggestions Box */}
          <div className="mt-3 rounded border border-outline-variant bg-surface-lowest divide-y divide-outline-variant">
            {suggestions.map((t) => {
              const estTotal = getEstimatedTotal(t);
              const contextNote = getTypeContextNote(t.icaoTypeCode);
              const isGreen =
                estTotal > 0 ? t.estActiveCount > 0 : t.faaActiveCount > 0;
              const summaryText =
                t.totalAirframes === 0
                  ? contextNote?.badge ?? "0 registry records"
                  : estTotal > 0
                  ? `${t.estActiveCount.toLocaleString()} est. active · ${t.totalAirframes.toLocaleString()} indexed`
                  : `${t.totalAirframes.toLocaleString()} indexed · ${t.faaActiveCount.toLocaleString()} FAA active`;

              return (
                <Link
                  key={t.id}
                  href={`/types/${t.id}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 hover:bg-surface-low transition-colors duration-120"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[12px] font-medium px-2 py-0.5 rounded-[2px] bg-surface-container text-on-surface shrink-0">
                      {t.icaoTypeCode ?? "—"}
                    </span>
                    <span className="text-[14px] text-on-surface truncate">
                      {t.manufacturer} {t.model}
                    </span>
                  </div>
                  <span
                    className={`font-mono text-[12px] tabular-nums shrink-0 ${
                      isGreen ? "text-status-airworthy" : "text-on-surface-variant"
                    }`}
                  >
                    {summaryText}
                  </span>
                </Link>
              );
            })}

            {query.trim().length >= 3 && (directHits.length > 0 || loadingHits) && (
              <div className="bg-surface-low/60">
                <div className="px-4 py-2 text-[11px] font-mono uppercase tracking-[0.6px] text-on-surface-variant">
                  {loadingHits
                    ? "Searching individual airframes..."
                    : `Matching airframes (${directHits.length})`}
                </div>
                <div className="divide-y divide-outline-variant">
                  {directHits.map((h) => (
                    <Link
                      key={h.id}
                      href={`/airframes/${h.id}`}
                      className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 hover:bg-surface-low transition-colors duration-120"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[13px] font-medium tabular-nums text-on-surface shrink-0">
                          {h.registration ?? h.icao24Hex ?? `MSN ${h.serialNumber}`}
                        </span>
                        {h.icao24Hex && (
                          <span className="font-mono text-[11px] text-on-surface-variant shrink-0">
                            {h.icao24Hex}
                          </span>
                        )}
                        <span className="text-[13px] text-on-surface-variant truncate">
                          {h.variant ?? h.typeName}
                        </span>
                        {h.estimatedStatus && (
                          <EstimatedStatusBadge
                            status={h.estimatedStatus}
                            confidence={h.statusConfidence}
                            showConfidence={false}
                          />
                        )}
                      </div>
                      <span className="text-[12px] text-on-surface-variant truncate max-w-[200px]">
                        {h.operatorName ?? "—"}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {suggestions.length === 0 && directHits.length === 0 && !loadingHits && (
              <div className="px-4 py-4 text-[14px] text-on-surface-variant">
                No matching types or airframes found for “{query}”.
              </div>
            )}
          </div>
        </form>
      </section>

      {/* Telemetry Summary Strip */}
      <section
        aria-label="Registry totals"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="p-5 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
            Curated Types
          </span>
          <span className="font-display text-[32px] font-medium tabular-nums text-on-surface">
            {stats.populatedTypes} / {stats.totalTypes}
          </span>
          <span className="font-mono text-[12px] text-on-surface-variant">
            Populated from registry
          </span>
        </div>
        <div className="p-5 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
            Indexed Airframes
          </span>
          <span className="font-display text-[32px] font-medium tabular-nums text-on-surface">
            {stats.totalAirframes.toLocaleString()}
          </span>
          <span className="font-mono text-[12px] text-on-surface-variant">
            Deduplicated hulls
          </span>
        </div>
        <div className="p-5 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
            Operators &amp; Custodians
          </span>
          <span className="font-display text-[32px] font-medium tabular-nums text-on-surface">
            {stats.totalOperators.toLocaleString()}
          </span>
          <span className="font-mono text-[12px] text-on-surface-variant">
            Individuals privacy-redacted
          </span>
        </div>
        <div className="p-5 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
            Status Events
          </span>
          <span className="font-display text-[32px] font-medium tabular-nums text-on-surface">
            {stats.totalEvents.toLocaleString()}
          </span>
          <span className="font-mono text-[12px] text-on-surface-variant">
            FAA + OpenSky Aug 2025
          </span>
        </div>
      </section>

      {/* Curated Aircraft Type Directory Grid */}
      <section className="flex flex-col gap-5">
        <div className="flex items-end justify-between gap-4 border-b border-outline-variant pb-4">
          <div>
            <span className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              Curated Index
            </span>
            <h2 className="font-display text-[24px] font-medium text-on-surface mt-1">
              Aircraft types ({filteredTypes.length})
            </h2>
          </div>
          <Link
            href="/types"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-on-surface hover:text-secondary transition-colors duration-120"
          >
            <span>Full registry table</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredTypes.map((t) => {
            const populated = t.totalAirframes > 0;
            const estTotal = getEstimatedTotal(t);
            const contextNote = getTypeContextNote(t.icaoTypeCode);
            const storedMuseumCount = t.estStoredCount + t.estMuseumCount;

            let pillTone = "text-on-surface-variant";
            let dotTone = "bg-status-static";
            let pillLabel = "Indexed";

            if (estTotal > 0) {
              if (t.estActiveCount > 0) {
                pillTone = "text-status-airworthy";
                dotTone = "bg-status-airworthy";
                pillLabel = `${t.estActiveCount.toLocaleString()} est. active`;
              } else if (storedMuseumCount > 0) {
                pillTone = "text-status-stored";
                dotTone = "bg-status-stored";
                pillLabel = `${storedMuseumCount.toLocaleString()} stored / museum`;
              } else {
                pillTone = "text-status-static";
                dotTone = "bg-status-static";
                pillLabel = "0 est. active";
              }
            } else if (t.faaActiveCount > 0) {
              pillTone = "text-status-airworthy";
              dotTone = "bg-status-airworthy";
              pillLabel = `${t.faaActiveCount.toLocaleString()} FAA`;
            }

            return (
              <Link
                key={t.id}
                href={`/types/${t.id}`}
                className="group p-5 rounded border border-outline-variant bg-surface-lowest hover:border-primary transition-colors duration-120 flex flex-col justify-between gap-4"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-medium px-2 py-0.5 rounded-[2px] bg-surface-container text-on-surface truncate max-w-[130px]">
                      {t.icaoTypeCode ?? "—"}
                    </span>
                    {populated ? (
                      <span
                        className={`inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tabular-nums whitespace-nowrap shrink-0 ${pillTone}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotTone}`}
                          aria-hidden="true"
                        />
                        {pillLabel}
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] uppercase text-outline whitespace-nowrap shrink-0">
                        0 indexed hulls
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-[12px] text-on-surface-variant">
                      {t.manufacturer}
                    </div>
                    <div className="font-display text-[20px] font-medium text-on-surface group-hover:text-secondary transition-colors duration-120">
                      {t.model}
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-outline-variant flex items-center justify-between gap-2 font-mono text-[12px] tabular-nums text-on-surface-variant">
                  <span className="truncate">
                    {populated
                      ? `${t.totalAirframes.toLocaleString()} indexed`
                      : contextNote?.badge ?? "Outside civil registries"}
                  </span>
                  <span className="shrink-0">
                    {populated ? `${t.faaActiveCount.toLocaleString()} FAA` : "→"}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
