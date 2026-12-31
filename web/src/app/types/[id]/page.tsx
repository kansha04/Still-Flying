import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  Globe,
  Info,
  MapPin,
} from "lucide-react";
import {
  EstimatedStatusBadge,
  OperatorName,
  RoleBadge,
  StatusBadge,
} from "@/components/Badges";
import {
  ESTIMATED_STATUS_OPTIONS,
  formatBuiltDate,
  getEstimatedTotal,
  getTypeContextNote,
  ROLE_LABELS,
  type EstimatedStatus,
} from "@/lib/format";
import {
  getAllTypesWithStats,
  getTypeAirframes,
  getTypeDetail,
} from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const typeId = Number(id);
  if (!Number.isInteger(typeId) || typeId <= 0) {
    return { title: "Aircraft Type Not Found" };
  }

  const detail = await getTypeDetail(typeId);
  if (!detail) {
    return { title: "Aircraft Type Not Found" };
  }

  const { type } = detail;
  const title = `${type.manufacturer} ${type.model}${
    type.icaoTypeCode ? ` (${type.icaoTypeCode})` : ""
  }`;
  const estTotal = getEstimatedTotal(type);
  const contextNote = getTypeContextNote(type.icaoTypeCode);

  let description: string;
  if (type.totalAirframes === 0) {
    description = contextNote
      ? `${type.manufacturer} ${type.model}: ${contextNote.summary}`
      : `${type.manufacturer} ${type.model} provenance profile — no individual airframes matched in FAA or OpenSky August 2025 civil registry snapshots.`;
  } else {
    const countryPhrase =
      detail.distinctCountryCount > 0
        ? ` across ${detail.distinctCountryCount} ${
            detail.distinctCountryCount === 1 ? "country" : "countries"
          }`
        : "";
    if (estTotal > 0) {
      description = `${type.estActiveCount.toLocaleString()} estimated active out of ${type.totalAirframes.toLocaleString()} indexed ${type.manufacturer} ${type.model} airframes${countryPhrase} (${type.faaActiveCount.toLocaleString()} FAA Active, ${type.openskyCount.toLocaleString()} OpenSky).`;
    } else {
      description = `${type.totalAirframes.toLocaleString()} indexed ${type.manufacturer} ${type.model} airframes${countryPhrase} (${type.faaActiveCount.toLocaleString()} FAA Active, ${type.openskyCount.toLocaleString()} OpenSky).`;
    }
  }

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
  };
}

export default async function TypeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    q?: string;
    status?: string;
    est?: string;
    role?: string;
    page?: string;
  }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const typeId = Number(id);
  if (!Number.isInteger(typeId) || typeId <= 0) notFound();

  const q = sp.q ?? "";
  const status = sp.status ?? "all";
  const est = (sp.est ?? "all").trim().toLowerCase() || "all";
  const role = sp.role ?? "all";
  const page = Math.max(Number(sp.page ?? "1") || 1, 1);

  const [detail, ledger, allTypes] = await Promise.all([
    getTypeDetail(typeId),
    getTypeAirframes(typeId, { q, status, est, role, page, pageSize: 50 }),
    getAllTypesWithStats(),
  ]);

  if (!detail) notFound();

  const { type } = detail;
  const isRare = type.totalAirframes > 0 && type.totalAirframes <= 60;
  const totalPages = Math.max(1, Math.ceil(ledger.total / ledger.pageSize));
  const estTotal = getEstimatedTotal(type);
  const contextNote = getTypeContextNote(type.icaoTypeCode);
  const storedMuseumCount = type.estStoredCount + type.estMuseumCount;
  const retiredScrappedCount = type.estRetiredCount + type.estScrappedCount;
  const hasEstimatedStatus =
    estTotal > 0 || ledger.rows.some((r) => Boolean(r.estimatedStatus));

  const estCountsByStatus: Record<EstimatedStatus, number> = {
    active: type.estActiveCount,
    stored: type.estStoredCount,
    museum: type.estMuseumCount,
    retired: type.estRetiredCount,
    scrapped: type.estScrappedCount,
    unknown: type.estUnknownCount,
  };

  // Featured switcher pills (keep current type first if not in featured set)
  const switcherCodes = ["DC10", "B722", "CONI", "CONC", "VC10", "A310"];
  const switcherTypes = switcherCodes
    .map((code) => allTypes.find((t) => t.icaoTypeCode === code))
    .filter((x): x is (typeof allTypes)[number] => Boolean(x));
  if (!switcherTypes.some((t) => t.id === type.id)) {
    switcherTypes.unshift(type);
  }

  function buildUrl(overrides: Record<string, string | number | undefined>) {
    const next = new URLSearchParams();
    const merged = {
      q,
      status,
      est,
      role,
      page: String(page),
      ...overrides,
    };
    if (merged.q) next.set("q", String(merged.q));
    if (merged.status && merged.status !== "all")
      next.set("status", String(merged.status));
    if (merged.est && merged.est !== "all")
      next.set("est", String(merged.est));
    if (merged.role && merged.role !== "all")
      next.set("role", String(merged.role));
    if (merged.page && Number(merged.page) > 1)
      next.set("page", String(merged.page));
    const qs = next.toString();
    return qs ? `/types/${type.id}?${qs}` : `/types/${type.id}`;
  }

  const topCountriesText =
    detail.topCountries.length > 0
      ? detail.topCountries
          .slice(0, 5)
          .map((c) => `${c.country} (${c.count.toLocaleString()})`)
          .join(", ")
      : "No operator countries recorded";

  const topOperatorsText =
    detail.topOperators.length > 0
      ? detail.topOperators
          .slice(0, 3)
          .map((o) => o.name)
          .join(" · ")
      : "No registry operators recorded";

  return (
    <div className="flex flex-col gap-10">
      {/* Type Switcher & Quick Map Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-outline-variant">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Quick switch aircraft type"
        >
          <span className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant mr-2">
            Active Type:
          </span>
          {switcherTypes.slice(0, 5).map((t) => {
            const active = t.id === type.id;
            return (
              <Link
                key={t.id}
                href={`/types/${t.id}`}
                className={`px-3 py-1.5 rounded-[2px] border font-mono text-[12px] transition-colors duration-120 ${
                  active
                    ? "border-primary bg-primary text-on-primary"
                    : "border-outline-variant bg-surface-lowest text-on-surface hover:border-primary"
                }`}
              >
                {t.icaoTypeCode ?? "—"} · {t.model}
              </Link>
            );
          })}
        </div>

        {type.totalAirframes > 0 && (
          <Link
            href={`/explorer?type=${type.id}`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded border border-outline-variant bg-surface-lowest text-on-surface text-[14px] font-medium hover:border-primary transition-colors duration-120 self-start md:self-auto shrink-0"
          >
            <Globe className="w-4 h-4" aria-hidden="true" />
            <span>Open global map</span>
          </Link>
        )}
      </div>

      {/* Hero Aircraft Identity & Verdict */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[12px] font-medium px-2.5 py-1 rounded-[2px] bg-surface-container text-on-surface">
              ICAO: {type.icaoTypeCode ?? "—"}
            </span>
            {type.variant && (
              <span className="font-mono text-[12px] text-on-surface-variant">
                VARIANTS: {type.variant}
              </span>
            )}
            {isRare && (
              <span className="font-mono text-[11px] uppercase px-2 py-0.5 rounded-[2px] border border-secondary text-secondary">
                Rare Type · Full Hull List
              </span>
            )}
          </div>

          <h1 className="font-display text-[32px] md:text-[42px] font-medium leading-[1.1] tracking-[-0.02em] text-on-surface">
            {type.manufacturer} {type.model}
          </h1>

          {(type.unitsBuiltText || type.firstFlight) && (
            <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-[12px]">
              {type.unitsBuiltText && (
                <div className="flex items-center gap-2">
                  <dt className="font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    Units Built
                  </dt>
                  <dd className="font-mono text-on-surface tabular-nums">
                    {type.unitsBuiltText}
                  </dd>
                </div>
              )}
              {type.firstFlight && (
                <div className="flex items-center gap-2">
                  <dt className="font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    First Flight
                  </dt>
                  <dd className="font-mono text-on-surface tabular-nums">
                    {type.firstFlight}
                  </dd>
                </div>
              )}
            </dl>
          )}

          <p className="text-[16px] leading-[24px] text-on-surface-variant max-w-prose">
            {type.totalAirframes === 0
              ? contextNote?.summary ??
                `No individual airframes for the ${type.manufacturer} ${type.model} matched string rules in the FAA or OpenSky August 2025 snapshots (military/Soviet types may appear with blank model strings or remain outside civil registries).`
              : estTotal > 0
              ? `${
                  type.estActiveCount === 0 &&
                  (type.faaActiveCount > 0 || type.openskyCount > 0)
                    ? `Estimated 0 active airframes remaining despite open civil registry entries (${type.estStoredCount.toLocaleString()} stored, ${type.estMuseumCount.toLocaleString()} museum, ${retiredScrappedCount.toLocaleString()} retired/scrapped, ${type.estUnknownCount.toLocaleString()} unknown).`
                    : `Estimated current status across ${type.totalAirframes.toLocaleString()} indexed hulls: ${type.estActiveCount.toLocaleString()} active, ${type.estStoredCount.toLocaleString()} stored, ${type.estMuseumCount.toLocaleString()} museum, ${retiredScrappedCount.toLocaleString()} retired/scrapped, and ${type.estUnknownCount.toLocaleString()} unknown.`
                } Raw registry records list ${type.faaActiveCount.toLocaleString()} on the US FAA active register, ${type.openskyCount.toLocaleString()} in OpenSky (Aug 2025), and ${type.deregCount.toLocaleString()} historical US deregistrations — registry records lag real-world retirements.`
              : `${type.totalAirframes.toLocaleString()} deduplicated airframes indexed across FAA and OpenSky records: ${type.faaActiveCount.toLocaleString()} active on the US FAA register, ${type.openskyCount.toLocaleString()} listed in OpenSky (Aug 2025), and ${type.deregCount.toLocaleString()} historical US deregistrations. Registry records lag real-world retirements.`}
          </p>

          {contextNote && type.totalAirframes > 0 && (
            <div className="p-4 rounded border border-outline-variant bg-surface-low flex flex-col gap-1.5 max-w-prose">
              <div className="flex items-center gap-2">
                <Info
                  className="w-4 h-4 text-secondary shrink-0"
                  aria-hidden="true"
                />
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface">
                  Registry Coverage Notice · {contextNote.badge}
                </span>
              </div>
              <p className="text-[13px] leading-[20px] text-on-surface-variant">
                {contextNote.detail}
              </p>
            </div>
          )}
        </div>

        {/* Built-as Role Distribution Spec Plate */}
        <aside className="lg:col-span-4 rounded border border-outline-variant bg-surface-lowest overflow-hidden">
          <div className="px-4 py-3 border-b border-outline-variant bg-surface-low flex items-center justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              Built-as Role Breakdown
            </span>
            <span className="font-mono text-[11px] text-on-surface-variant">
              STATIC VARIANT ROLE
            </span>
          </div>
          {detail.roles.length === 0 ? (
            <div className="px-4 py-4 text-[13px] text-on-surface-variant">
              {type.totalAirframes === 0
                ? "Not represented in civil registries."
                : "No mapped airframes yet."}
            </div>
          ) : (
            <dl className="divide-y divide-outline-variant">
              {detail.roles.map((r) => {
                const pct =
                  type.totalAirframes > 0
                    ? Math.round((r.count / type.totalAirframes) * 100)
                    : 0;
                return (
                  <div
                    key={r.role}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <dt className="flex items-center gap-2">
                      <RoleBadge role={r.role} />
                    </dt>
                    <dd className="font-mono text-[13px] tabular-nums text-on-surface">
                      {r.count.toLocaleString()}{" "}
                      <span className="text-on-surface-variant">({pct}%)</span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
        </aside>
      </section>

      {/* Three Core Questions Telemetry Strip */}
      <section
        aria-label="Survival summary"
        className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch"
      >
        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              01 · Do any still exist?
            </h2>
            <span
              className={`w-2 h-2 rounded-full ${
                estTotal > 0
                  ? type.estActiveCount > 0
                    ? "bg-status-airworthy"
                    : storedMuseumCount > 0
                    ? "bg-status-stored"
                    : "bg-status-static"
                  : type.faaActiveCount > 0 || type.openskyCount > 0
                  ? "bg-status-airworthy"
                  : "bg-status-static"
              }`}
              aria-hidden="true"
            />
          </header>
          <div className="flex flex-col gap-1.5">
            {estTotal > 0 ? (
              <>
                <p className="font-display text-[32px] xl:text-[36px] font-medium leading-[1.1] tabular-nums text-on-surface">
                  {type.estActiveCount.toLocaleString()} Est. Active
                </p>
                <p className="text-[13px] text-on-surface-variant tabular-nums">
                  {type.estStoredCount.toLocaleString()} stored ·{" "}
                  {type.estMuseumCount.toLocaleString()} museum ·{" "}
                  {retiredScrappedCount.toLocaleString()} retired/scrapped ·{" "}
                  {type.estUnknownCount.toLocaleString()} unknown
                </p>
                <p className="font-mono text-[11px] text-on-surface-variant tabular-nums pt-1.5 border-t border-outline-variant mt-0.5">
                  {type.totalAirframes.toLocaleString()} indexed ·{" "}
                  {type.faaActiveCount.toLocaleString()} FAA Active ·{" "}
                  {type.openskyCount.toLocaleString()} OpenSky ·{" "}
                  {type.deregCount.toLocaleString()} Dereg
                </p>
              </>
            ) : (
              <>
                <p className="font-display text-[36px] font-medium leading-[1.1] tabular-nums text-on-surface">
                  {type.totalAirframes.toLocaleString()}
                </p>
                <p className="text-[14px] text-on-surface-variant">
                  {type.faaActiveCount.toLocaleString()} FAA Active ·{" "}
                  {type.openskyCount.toLocaleString()} OpenSky ·{" "}
                  {type.deregCount.toLocaleString()} Deregistered
                </p>
              </>
            )}
          </div>
        </article>

        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              02 · Where are they?
            </h2>
            <MapPin
              className="w-4 h-4 text-on-surface-variant"
              aria-hidden="true"
            />
          </header>
          <div className="flex flex-col gap-1">
            <p className="font-display text-[36px] font-medium leading-[1.1] tabular-nums text-on-surface">
              {detail.distinctCountryCount}{" "}
              {detail.distinctCountryCount === 1 ? "Country" : "Countries"}
            </p>
            <p className="text-[14px] text-on-surface-variant line-clamp-2">
              {topCountriesText}
            </p>
          </div>
        </article>

        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              03 · Who operates them?
            </h2>
            <Building2
              className="w-4 h-4 text-on-surface-variant"
              aria-hidden="true"
            />
          </header>
          <div className="flex flex-col gap-1">
            <p className="font-display text-[36px] font-medium leading-[1.1] tabular-nums text-on-surface">
              {detail.distinctOperatorCount.toLocaleString()} Custodians
            </p>
            <p className="text-[14px] text-on-surface-variant line-clamp-2">
              {topOperatorsText}
            </p>
          </div>
        </article>
      </section>

      {/* Aggregates Strip for Common Types (> 60 hulls) */}
      {!isRare && type.totalAirframes > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded border border-outline-variant bg-surface-lowest overflow-hidden">
            <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-low flex items-center justify-between">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Top Registry Operators &amp; Custodians
              </h2>
              <span className="font-mono text-[11px] text-on-surface-variant">
                BY INDEXED HULLS
              </span>
            </div>
            <div className="divide-y divide-outline-variant">
              {detail.topOperators.slice(0, 8).map((op) => {
                const maxCount = detail.topOperators[0]?.count || 1;
                const barPct = Math.max(4, Math.round((op.count / maxCount) * 100));
                return (
                  <div key={op.id} className="px-5 py-3 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="truncate">
                        <OperatorName name={op.name} />
                      </span>
                      <span className="font-mono text-[12px] tabular-nums text-on-surface-variant shrink-0">
                        {op.count.toLocaleString()} · {op.country}
                      </span>
                    </div>
                    <div className="w-full h-1 bg-surface-container overflow-hidden">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded border border-outline-variant bg-surface-lowest overflow-hidden">
            <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-low flex items-center justify-between">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Variant Distribution
              </h2>
              <span className="font-mono text-[11px] text-on-surface-variant">
                CANONICAL VARIANTS
              </span>
            </div>
            <div className="divide-y divide-outline-variant">
              {detail.variants.slice(0, 8).map((v) => (
                <div
                  key={`${v.variant}-${v.role}`}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[13px] text-on-surface truncate">
                      {v.variant}
                    </span>
                    <RoleBadge role={v.role} />
                  </div>
                  <span className="font-mono text-[13px] tabular-nums text-on-surface-variant shrink-0">
                    {v.count.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Airframe Ledger Table or Intentional Empty State */}
      {type.totalAirframes === 0 ? (
        <section className="rounded border border-outline-variant bg-surface-lowest p-6 md:p-8 flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.8px] text-secondary">
              {contextNote?.badge ?? "Outside Civil Registries"}
            </span>
            <h2 className="font-display text-[24px] font-medium text-on-surface">
              No civil registry airframes indexed
            </h2>
            <p className="text-[15px] leading-[23px] text-on-surface-variant max-w-prose">
              {contextNote?.detail ??
                `No individual ${type.manufacturer} ${type.model} airframes appear in the FAA Active, FAA Deregistered, or OpenSky August 2025 public snapshots.`}
            </p>
          </div>

          {(type.unitsBuiltText || type.firstFlight) && (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-outline-variant max-w-lg">
              {type.unitsBuiltText && (
                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    Units Built
                  </dt>
                  <dd className="font-mono text-[15px] tabular-nums text-on-surface">
                    {type.unitsBuiltText}
                  </dd>
                </div>
              )}
              {type.firstFlight && (
                <div className="flex flex-col gap-1">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    First Flight
                  </dt>
                  <dd className="font-mono text-[15px] tabular-nums text-on-surface">
                    {type.firstFlight}
                  </dd>
                </div>
              )}
            </dl>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/types"
              className="inline-flex items-center gap-2 px-4 py-2 rounded bg-primary text-on-primary text-[14px] font-medium hover:bg-primary-container transition-colors duration-120"
            >
              Browse Type Registry
            </Link>
            <Link
              href="/about"
              className="inline-flex items-center gap-2 px-4 py-2 rounded border border-outline-variant bg-surface-lowest text-on-surface text-[14px] font-medium hover:border-primary transition-colors duration-120"
            >
              Read Data Methodology
            </Link>
          </div>
        </section>
      ) : (
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <h2 className="font-display text-[24px] font-medium text-on-surface">
                  Airframe ledger
                </h2>
                <span className="font-mono text-[12px] px-2 py-0.5 rounded-[2px] bg-surface-container text-on-surface tabular-nums">
                  {ledger.total.toLocaleString()} MATCHING
                </span>
              </div>

              {/* Registry Source Filter Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant mr-1">
                  Registry:
                </span>
                {[
                  { id: "all", label: "All Sources" },
                  { id: "faa_active", label: "FAA Active" },
                  { id: "opensky_only", label: "OpenSky Listed" },
                  { id: "deregistered", label: "Deregistered" },
                ].map((pill) => {
                  const active = status === pill.id;
                  return (
                    <Link
                      key={pill.id}
                      href={buildUrl({ status: pill.id, page: 1 })}
                      className={`px-3 py-1.5 rounded-[2px] border text-[12px] font-semibold uppercase tracking-[0.8px] transition-colors duration-120 ${
                        active
                          ? "border-primary bg-primary text-on-primary"
                          : "border-outline-variant bg-surface-lowest text-on-surface-variant hover:border-primary hover:text-on-surface"
                      }`}
                    >
                      {pill.label}
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Estimated Current-Use Filter Pills */}
            {(estTotal > 0 || est !== "all") && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant mr-1">
                  Est. Use:
                </span>
                <Link
                  href={buildUrl({ est: "all", page: 1 })}
                  className={`px-2.5 py-1 rounded-[2px] border font-mono text-[11px] uppercase tracking-[0.6px] tabular-nums transition-colors duration-120 ${
                    est === "all"
                      ? "border-primary bg-primary text-on-primary"
                      : "border-outline-variant bg-surface-lowest text-on-surface-variant hover:border-primary hover:text-on-surface"
                  }`}
                >
                  All ({type.totalAirframes.toLocaleString()})
                </Link>
                {ESTIMATED_STATUS_OPTIONS.map((opt) => {
                  const count = estCountsByStatus[opt.id];
                  const active = est === opt.id;
                  return (
                    <Link
                      key={opt.id}
                      href={buildUrl({ est: opt.id, page: 1 })}
                      className={`px-2.5 py-1 rounded-[2px] border font-mono text-[11px] uppercase tracking-[0.6px] tabular-nums transition-colors duration-120 ${
                        active
                          ? "border-primary bg-primary text-on-primary"
                          : "border-outline-variant bg-surface-lowest text-on-surface-variant hover:border-primary hover:text-on-surface"
                      }`}
                    >
                      {opt.label} ({count.toLocaleString()})
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {/* Search + Built-as Role Filter Form */}
          <form
            action={`/types/${type.id}`}
            method="get"
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
          >
            {status !== "all" && (
              <input type="hidden" name="status" value={status} />
            )}
            {est !== "all" && <input type="hidden" name="est" value={est} />}
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Filter by registration, MSN, ICAO24 hex, variant, or operator..."
              className="flex-1 px-3.5 py-2 rounded border border-outline-variant bg-surface-lowest text-[14px] text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
            />
            <select
              name="role"
              defaultValue={role}
              aria-label="Filter by built-as role"
              className="px-3 py-2 rounded border border-outline-variant bg-surface-lowest text-[14px] text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="all">All built-as roles</option>
              {Object.entries(ROLE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="px-5 py-2 rounded bg-primary text-on-primary text-[14px] font-medium hover:bg-primary-container transition-colors duration-120 cursor-pointer"
            >
              Apply
            </button>
            {(q || status !== "all" || est !== "all" || role !== "all") && (
              <Link
                href={`/types/${type.id}`}
                className="px-3 py-2 rounded border border-outline-variant text-[13px] text-on-surface-variant hover:text-on-surface text-center"
              >
                Reset
              </Link>
            )}
          </form>

          {/* Interactive Ledger Table */}
          <div className="rounded border border-outline-variant bg-surface-lowest overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[840px]">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-low">
                  <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    Registration
                  </th>
                  <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    MSN / Hex
                  </th>
                  <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    Variant &amp; Built-as Role
                  </th>
                  <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    Built
                  </th>
                  <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    {hasEstimatedStatus ? "Registry / Est. Status" : "Registry Status"}
                  </th>
                  <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                    Operator / Custodian
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {ledger.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-[14px] text-on-surface-variant"
                    >
                      No airframes match the current filters.
                    </td>
                  </tr>
                ) : (
                  ledger.rows.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-surface-low transition-colors duration-120"
                    >
                      <td className="px-4 py-3.5 font-mono text-[13px] font-medium tabular-nums">
                        <Link
                          href={`/airframes/${row.id}`}
                          className="text-on-surface hover:text-secondary underline-offset-4 hover:underline"
                        >
                          {row.registration ?? "Unregistered"}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[12px] tabular-nums text-on-surface-variant">
                        <div>{row.serialNumber ? `MSN ${row.serialNumber}` : "—"}</div>
                        {row.icao24Hex && (
                          <div className="text-[11px] text-outline">
                            {row.icao24Hex}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[12px] text-on-surface">
                            {row.variant ?? "—"}
                          </span>
                          <RoleBadge role={row.role} />
                        </div>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[12px] tabular-nums text-on-surface-variant">
                        {formatBuiltDate(row.builtDate)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1.5">
                          <StatusBadge status={row.registryStatus} />
                          {row.estimatedStatus && (
                            <EstimatedStatusBadge
                              status={row.estimatedStatus}
                              confidence={row.statusConfidence}
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[13px]">
                        <div>
                          <OperatorName name={row.operatorName} />
                        </div>
                        {row.operatorCountry !== "Unknown" && (
                          <div className="font-mono text-[11px] text-on-surface-variant">
                            {row.operatorCountry}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="font-mono text-[12px] tabular-nums text-on-surface-variant">
                PAGE {ledger.page} OF {totalPages}
              </span>
              <div className="flex items-center gap-2">
                {ledger.page > 1 && (
                  <Link
                    href={buildUrl({ page: ledger.page - 1 })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-outline-variant bg-surface-lowest text-[13px] text-on-surface hover:border-primary"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Previous
                  </Link>
                )}
                {ledger.page < totalPages && (
                  <Link
                    href={buildUrl({ page: ledger.page + 1 })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-outline-variant bg-surface-lowest text-[13px] text-on-surface hover:border-primary"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
