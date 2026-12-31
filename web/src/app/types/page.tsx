import type { Metadata } from "next";
import Link from "next/link";
import { Globe } from "lucide-react";
import { getEstimatedTotal, getTypeContextNote } from "@/lib/format";
import { getAllTypesWithStats } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Type Registry",
  description:
    "Browse all 52 curated classic civil, military, and historic aircraft types with estimated current-use counts alongside FAA Active, FAA Deregistered, and OpenSky August 2025 snapshots.",
};

export default async function TypeRegistryIndexPage() {
  const types = await getAllTypesWithStats();
  const populatedCount = types.filter((t) => t.totalAirframes > 0).length;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-outline-variant">
        <div className="flex flex-col gap-1">
          <span className="text-[12px] font-semibold uppercase tracking-[0.8px] text-secondary">
            Curated Fleet Directory
          </span>
          <h1 className="font-display text-[32px] md:text-[40px] font-medium leading-[1.1] tracking-[-0.02em] text-on-surface">
            Type Registry
          </h1>
          <p className="text-[15px] text-on-surface-variant">
            {populatedCount} of {types.length} curated aircraft types populated with estimated current-use counts alongside FAA Active, FAA Deregistered, and OpenSky August 2025 snapshots.
          </p>
        </div>
        <Link
          href="/explorer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded border border-outline-variant bg-surface-lowest text-on-surface text-[14px] font-medium hover:border-primary transition-colors duration-120 self-start sm:self-auto"
        >
          <Globe className="w-4 h-4" aria-hidden="true" />
          <span>Open global map</span>
        </Link>
      </div>

      <div className="rounded border border-outline-variant bg-surface-lowest overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[920px]">
          <thead>
            <tr className="border-b border-outline-variant bg-surface-low">
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                ICAO
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
                Manufacturer &amp; Type
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                Total Indexed
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                Est. Active
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                Stored / Museum
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                Retired / Scrapped
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                FAA Active
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                OpenSky
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {types.map((t) => {
              const estTotal = getEstimatedTotal(t);
              const contextNote = getTypeContextNote(t.icaoTypeCode);
              const hasEstimate = t.totalAirframes > 0 && estTotal > 0;
              const storedMuseum = t.estStoredCount + t.estMuseumCount;
              const retiredScrapped = t.estRetiredCount + t.estScrappedCount;

              return (
                <tr
                  key={t.id}
                  className="hover:bg-surface-low transition-colors duration-120"
                >
                  <td className="px-4 py-3.5 font-mono text-[12px] text-on-surface">
                    <span className="px-2 py-0.5 rounded-[2px] bg-surface-container">
                      {t.icaoTypeCode ?? "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <Link
                      href={`/types/${t.id}`}
                      className="font-medium text-on-surface hover:text-secondary transition-colors duration-120"
                    >
                      {t.manufacturer} {t.model}
                    </Link>
                    {t.variant && (
                      <div className="text-[12px] text-on-surface-variant truncate max-w-md">
                        {t.variant}
                      </div>
                    )}
                    {t.totalAirframes === 0 && (
                      <div className="font-mono text-[11px] text-on-surface-variant mt-0.5">
                        {contextNote?.badge ?? "Outside civil registries"}
                      </div>
                    )}
                  </td>
                  <td
                    className={`px-4 py-3.5 font-mono text-[13px] tabular-nums text-right ${
                      t.totalAirframes > 0
                        ? "text-on-surface"
                        : "text-on-surface-variant"
                    }`}
                  >
                    {t.totalAirframes.toLocaleString()}
                  </td>
                  <td
                    className={`px-4 py-3.5 font-mono text-[13px] tabular-nums text-right ${
                      hasEstimate && t.estActiveCount > 0
                        ? "text-status-airworthy font-medium"
                        : "text-on-surface-variant"
                    }`}
                  >
                    {hasEstimate ? t.estActiveCount.toLocaleString() : "—"}
                  </td>
                  <td
                    title={
                      hasEstimate
                        ? `${t.estStoredCount.toLocaleString()} stored · ${t.estMuseumCount.toLocaleString()} museum`
                        : undefined
                    }
                    className={`px-4 py-3.5 font-mono text-[13px] tabular-nums text-right ${
                      hasEstimate && storedMuseum > 0
                        ? "text-status-stored"
                        : "text-on-surface-variant"
                    }`}
                  >
                    {hasEstimate ? storedMuseum.toLocaleString() : "—"}
                  </td>
                  <td
                    title={
                      hasEstimate
                        ? `${t.estRetiredCount.toLocaleString()} retired · ${t.estScrappedCount.toLocaleString()} scrapped${
                            t.estUnknownCount > 0
                              ? ` · ${t.estUnknownCount.toLocaleString()} unknown`
                              : ""
                          }`
                        : undefined
                    }
                    className="px-4 py-3.5 font-mono text-[13px] tabular-nums text-right text-on-surface-variant"
                  >
                    {hasEstimate ? retiredScrapped.toLocaleString() : "—"}
                  </td>
                  <td
                    className={`px-4 py-3.5 font-mono text-[13px] tabular-nums text-right ${
                      t.faaActiveCount > 0
                        ? "text-on-surface"
                        : "text-on-surface-variant"
                    }`}
                  >
                    {t.faaActiveCount.toLocaleString()}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-[13px] tabular-nums text-right text-on-surface-variant">
                    {t.openskyCount.toLocaleString()}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
