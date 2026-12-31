import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Database,
  ExternalLink,
  Flag,
  Globe,
  Radio,
} from "lucide-react";
import {
  EstimatedStatusBadge,
  OperatorName,
  RoleBadge,
  StatusBadge,
} from "@/components/Badges";
import {
  buildStaleStatusIssueUrl,
  confidenceLabel,
  estimatedStatusLabel,
  formatBuiltDate,
  formatEventDate,
  getRegistryDiscrepancy,
  safeExternalUrl,
  SOURCE_LABELS,
  statusLabel,
  statusSourceLabel,
} from "@/lib/format";
import { getAirframeDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

function airframeHeadline(data: {
  id: number;
  registration: string | null;
  serialNumber: string | null;
}): string {
  return (
    data.registration ??
    (data.serialNumber ? `MSN ${data.serialNumber}` : `Airframe #${data.id}`)
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const airframeId = Number(id);
  if (!Number.isInteger(airframeId) || airframeId <= 0) {
    return { title: "Airframe Not Found" };
  }

  const data = await getAirframeDetail(airframeId);
  if (!data) {
    return { title: "Airframe Not Found" };
  }

  const headline = airframeHeadline(data);
  const title = `${headline} — ${data.manufacturer} ${data.model}`;

  const identifiers: string[] = [];
  if (data.variant) identifiers.push(data.variant);
  if (data.serialNumber) identifiers.push(`MSN ${data.serialNumber}`);
  if (data.icao24Hex) identifiers.push(`ICAO24 ${data.icao24Hex.toUpperCase()}`);
  const identBlock = identifiers.length > 0 ? ` (${identifiers.join(" · ")})` : "";
  const estimatedBlock = data.estimatedStatus
    ? ` · Estimated: ${estimatedStatusLabel(data.estimatedStatus)}${data.statusConfidence ? ` (${confidenceLabel(data.statusConfidence)})` : ""}`
    : "";
  const description = `${headline} — ${data.manufacturer} ${data.model}${identBlock}. Registry: ${statusLabel(data.registryStatus)}${estimatedBlock}.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
    },
  };
}

export default async function AirframeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const airframeId = Number(id);
  if (!Number.isInteger(airframeId) || airframeId <= 0) notFound();

  const data = await getAirframeDetail(airframeId);
  if (!data) notFound();

  const headline = airframeHeadline(data);
  const discrepancy = getRegistryDiscrepancy(data);
  const overrideSource = safeExternalUrl(data.statusOverride?.sourceUrl);
  const reportIssueUrl = buildStaleStatusIssueUrl(data);

  const latestEvent = data.events[0] ?? null;
  const activeSources = [
    data.hasFaaMaster ? "FAA Active" : null,
    data.hasOpenSky ? "OpenSky Aug 2025" : null,
    data.hasFaaDereg ? "FAA Deregistered" : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-10">
      {/* Contextual Back & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-outline-variant">
        <Link
          href={`/types/${data.typeId}`}
          className="inline-flex items-center gap-2 text-[14px] font-medium text-on-surface-variant hover:text-on-surface transition-colors duration-120"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>
            Back to {data.manufacturer} {data.model} Registry
          </span>
        </Link>

        <Link
          href={`/explorer?type=${data.typeId}`}
          className="inline-flex items-center gap-2 px-4 py-2 rounded border border-outline-variant bg-surface-lowest text-on-surface text-[14px] font-medium hover:border-primary transition-colors duration-120 self-start sm:self-auto"
        >
          <Globe className="w-4 h-4" aria-hidden="true" />
          <span>Locate fleet on global map</span>
        </Link>
      </div>

      {/* Airframe Hero & Technical Specification Plate */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {data.registration && (
              <span className="font-mono text-[12px] font-medium px-2.5 py-1 rounded-[2px] bg-surface-container text-on-surface">
                REG: {data.registration}
              </span>
            )}
            <span className="font-mono text-[12px] text-on-surface-variant tabular-nums">
              {data.serialNumber ? `MSN ${data.serialNumber}` : "MSN —"} · BUILT{" "}
              {formatBuiltDate(data.builtDate)}
            </span>
            <span className="px-2.5 py-1 rounded-[2px] border border-outline-variant bg-surface-lowest">
              <StatusBadge status={data.registryStatus} />
            </span>
            {data.estimatedStatus && (
              <EstimatedStatusBadge
                status={data.estimatedStatus}
                confidence={data.statusConfidence}
              />
            )}
            <RoleBadge role={data.role} />
          </div>

          <h1 className="font-display text-[36px] md:text-[44px] font-medium leading-[1.1] tracking-[-0.02em] text-on-surface">
            {headline}
          </h1>

          <p className="text-[16px] leading-[24px] text-on-surface-variant max-w-prose">
            {data.manufacturer} {data.model}
            {data.variant ? ` (${data.variant})` : ""}
            {data.operator
              ? ` linked to ${data.operator.name}${data.operator.country !== "Unknown" ? ` (${data.operator.country})` : ""} in registry records.`
              : " with no operator listed in current staging snapshots."}
          </p>

          <p className="text-[13px] text-on-surface-variant border-l-2 border-outline-variant pl-4">
            Built-as role reflects the variant&apos;s factory configuration.
            Registry entries may lag real-world retirements, conversions, or
            storage.
          </p>
        </div>

        {/* Technical Specification Plate */}
        <aside className="lg:col-span-5 rounded border border-outline-variant bg-surface-lowest overflow-hidden">
          <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-low flex items-center justify-between">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              Airframe Specification Plate
            </h2>
            <span className="font-mono text-[12px] text-on-surface">
              ICAO: {data.icaoTypeCode ?? "—"}
            </span>
          </div>
          <dl className="divide-y divide-outline-variant">
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Registration
              </dt>
              <dd className="font-mono text-[13px] tabular-nums text-on-surface">
                {data.registration ?? "—"}
              </dd>
            </div>
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Serial / MSN
              </dt>
              <dd className="font-mono text-[13px] tabular-nums text-on-surface">
                {data.serialNumber ?? "—"}
              </dd>
            </div>
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                ICAO24 Hex
              </dt>
              <dd className="font-mono text-[13px] tabular-nums text-on-surface">
                {data.icao24Hex ?? "—"}
              </dd>
            </div>
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Variant (Built-as)
              </dt>
              <dd className="flex items-center gap-2">
                <span className="font-mono text-[13px] text-on-surface">
                  {data.variant ?? "—"}
                </span>
                <RoleBadge role={data.role} />
              </dd>
            </div>
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Built Year
              </dt>
              <dd className="font-mono text-[13px] tabular-nums text-on-surface">
                {formatBuiltDate(data.builtDate)}
              </dd>
            </div>
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Operator / Custodian
              </dt>
              <dd className="text-[14px] text-right">
                <OperatorName name={data.operator?.name} />
              </dd>
            </div>
            <div className="px-5 py-3.5 flex items-center justify-between gap-4">
              <dt className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Country / Codes
              </dt>
              <dd className="font-mono text-[13px] text-on-surface text-right">
                {data.operator?.country ?? "—"}
                {data.operator?.icaoCode ? ` · ${data.operator.icaoCode}` : ""}
                {data.operator?.iataCode ? ` / ${data.operator.iataCode}` : ""}
              </dd>
            </div>
          </dl>
        </aside>
      </section>

      {/* Registry Lag Discrepancy Callout */}
      {discrepancy && (
        <section
          role="note"
          aria-label="Registry lag notice"
          className={`p-5 rounded border flex items-start gap-4 ${
            discrepancy.severity === "critical"
              ? "border-secondary/60 bg-secondary/5"
              : "border-status-stored/60 bg-status-stored/5"
          }`}
        >
          <AlertTriangle
            className={`w-5 h-5 shrink-0 mt-0.5 ${
              discrepancy.severity === "critical"
                ? "text-secondary"
                : "text-status-stored"
            }`}
            aria-hidden="true"
          />
          <div className="flex flex-col gap-2 min-w-0">
            <h2
              className={`font-mono text-[12px] font-semibold uppercase tracking-[0.6px] ${
                discrepancy.severity === "critical"
                  ? "text-secondary"
                  : "text-status-stored"
              }`}
            >
              {discrepancy.headline}
            </h2>
            <p className="text-[14px] leading-[21px] text-on-surface">
              {discrepancy.explanation}
            </p>
            {data.statusNotes && (
              <p className="text-[13px] leading-[20px] text-on-surface-variant">
                {data.statusNotes}
              </p>
            )}
            {(overrideSource || data.statusOverride?.effectiveDate) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[12px] font-mono text-on-surface-variant">
                {data.statusOverride?.effectiveDate && (
                  <span className="tabular-nums">
                    Effective {data.statusOverride.effectiveDate}
                  </span>
                )}
                {overrideSource && (
                  <a
                    href={overrideSource.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-on-surface underline decoration-outline-variant underline-offset-4 hover:decoration-primary transition-colors duration-120"
                  >
                    <span>Source: {overrideSource.hostname}</span>
                    <ExternalLink
                      className="w-3 h-3 shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Telemetry & Confidence Strip */}
      <section
        aria-label="Registry telemetry"
        className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch"
      >
        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              Latest Registry Event
            </h2>
            <Clock
              className="w-4 h-4 text-on-surface-variant"
              aria-hidden="true"
            />
          </header>
          <div className="flex flex-col gap-1">
            <p className="font-display text-[28px] font-medium tabular-nums text-on-surface">
              {latestEvent ? formatEventDate(latestEvent.occurredAt) : "—"}
            </p>
            <p className="text-[14px] text-on-surface-variant">
              {latestEvent
                ? `${latestEvent.status} · ${SOURCE_LABELS[latestEvent.source] ?? latestEvent.source}`
                : "No events recorded"}
            </p>
          </div>
        </article>

        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col justify-between gap-3">
          <header className="flex items-center justify-between">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              Source Coverage
            </h2>
            <Database
              className="w-4 h-4 text-on-surface-variant"
              aria-hidden="true"
            />
          </header>
          <div className="flex flex-col gap-1">
            <p className="font-display text-[28px] font-medium tabular-nums text-on-surface">
              {activeSources.length}{" "}
              {activeSources.length === 1 ? "Source" : "Sources"}
            </p>
            <p className="text-[14px] text-on-surface-variant">
              {activeSources.join(" · ") || "None"}
            </p>
          </div>
        </article>

        {data.estimatedStatus ? (
          <article className="p-6 rounded border border-dashed border-outline-variant bg-surface-lowest flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Estimated Current Use
              </h2>
              <Radio
                className="w-4 h-4 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
            </header>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="font-display text-[28px] font-medium leading-[1.1] text-on-surface">
                  {estimatedStatusLabel(data.estimatedStatus)}
                </p>
                <EstimatedStatusBadge
                  status={data.estimatedStatus}
                  confidence={data.statusConfidence}
                />
              </div>
              <dl className="flex flex-col gap-1 text-[13px] text-on-surface-variant">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.6px]">
                    Source
                  </dt>
                  <dd className="font-mono text-[12px] text-on-surface text-right">
                    {statusSourceLabel(data.statusSource)}
                  </dd>
                </div>
                {data.statusConfidence && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.6px]">
                      Confidence
                    </dt>
                    <dd className="font-mono text-[12px] text-on-surface text-right">
                      {confidenceLabel(data.statusConfidence)}
                    </dd>
                  </div>
                )}
                {data.statusOverride?.effectiveDate && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.6px]">
                      Effective
                    </dt>
                    <dd className="font-mono text-[12px] tabular-nums text-on-surface text-right">
                      {data.statusOverride.effectiveDate}
                    </dd>
                  </div>
                )}
                {overrideSource && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.6px]">
                      Source Citation
                    </dt>
                    <dd className="font-mono text-[12px] text-right min-w-0">
                      <a
                        href={overrideSource.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-on-surface underline decoration-outline-variant underline-offset-4 hover:decoration-primary transition-colors duration-120"
                      >
                        <span className="truncate max-w-[160px]">
                          {overrideSource.hostname}
                        </span>
                        <ExternalLink
                          className="w-3 h-3 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                    </dd>
                  </div>
                )}
                {data.lastSeenAt && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.6px]">
                      Last Seen
                    </dt>
                    <dd className="font-mono text-[12px] tabular-nums text-on-surface text-right">
                      {formatEventDate(data.lastSeenAt)}
                    </dd>
                  </div>
                )}
                {data.statusUpdatedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.6px]">
                      Updated
                    </dt>
                    <dd className="font-mono text-[12px] tabular-nums text-on-surface text-right">
                      {formatEventDate(data.statusUpdatedAt)}
                    </dd>
                  </div>
                )}
              </dl>
              {data.statusNotes && (
                <p className="text-[12px] leading-[18px] text-on-surface-variant border-t border-outline-variant/60 pt-2">
                  {data.statusNotes}
                </p>
              )}
              <div className="pt-2 border-t border-outline-variant/60 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-on-surface-variant/80">
                  Separate from static built-as variant role.
                </p>
                <a
                  href={reportIssueUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-on-surface-variant hover:text-on-surface transition-colors duration-120 shrink-0"
                >
                  <Flag className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Report stale status</span>
                </a>
              </div>
            </div>
          </article>
        ) : (
          <article className="p-6 rounded border border-dashed border-outline-variant bg-surface-low/50 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Estimated Current Use
              </h2>
              <Radio
                className="w-4 h-4 text-on-surface-variant shrink-0"
                aria-hidden="true"
              />
            </header>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <p className="font-display text-[22px] font-medium text-on-surface">
                  Not yet estimated
                </p>
                <EstimatedStatusBadge status={null} />
              </div>
              <p className="text-[13px] text-on-surface-variant">
                Run{" "}
                <code className="font-mono text-[12px] px-1 py-0.5 rounded-[2px] bg-surface-container text-on-surface">
                  pipeline/estimate_status.py
                </code>{" "}
                to populate live status and curated overrides (tracked
                separately from static built-as role).
              </p>
              <div className="pt-2 border-t border-outline-variant/60 flex items-center justify-end">
                <a
                  href={reportIssueUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono text-on-surface-variant hover:text-on-surface transition-colors duration-120"
                >
                  <Flag className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Report stale status</span>
                </a>
              </div>
            </div>
          </article>
        )}
      </section>

      {/* Provenance & Registry History Timeline */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[24px] font-medium text-on-surface">
            Registry &amp; Provenance History
          </h2>
          <span className="font-mono text-[12px] text-on-surface-variant">
            {data.events.length} {data.events.length === 1 ? "EVENT" : "EVENTS"}
          </span>
        </div>

        <div className="rounded border border-outline-variant bg-surface-lowest divide-y divide-outline-variant">
          {data.events.length === 0 ? (
            <div className="p-5 text-[14px] text-on-surface-variant">
              No status events recorded for this airframe.
            </div>
          ) : (
            data.events.map((ev, idx) => (
              <div
                key={ev.id}
                className="p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-baseline"
              >
                <span
                  className={`md:col-span-2 font-mono text-[13px] tabular-nums ${
                    idx === 0 ? "text-secondary font-medium" : "text-on-surface"
                  }`}
                >
                  {formatEventDate(ev.occurredAt)}
                </span>
                <span className="md:col-span-3 font-mono text-[12px] uppercase text-on-surface">
                  {ev.status}
                </span>
                <span className="md:col-span-3 text-[14px] font-medium text-on-surface">
                  {SOURCE_LABELS[ev.source] ?? ev.source}
                </span>
                <span className="md:col-span-4 font-mono text-[12px] text-on-surface-variant">
                  {ev.notes ?? "—"}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
