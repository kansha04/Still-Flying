import Link from "next/link";
import { Globe } from "lucide-react";
import { getAllTypesWithStats } from "@/lib/queries";

export const dynamic = "force-dynamic";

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
            {populatedCount} of {types.length} curated aircraft types populated from FAA Active, FAA Deregistered, and OpenSky August 2025 snapshots.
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
        <table className="w-full text-left border-collapse min-w-[760px]">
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
                FAA Active
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                OpenSky Listed
              </th>
              <th className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant text-right">
                FAA Dereg Only
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant">
            {types.map((t) => (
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
                </td>
                <td className="px-4 py-3.5 font-mono text-[13px] tabular-nums text-right text-on-surface">
                  {t.totalAirframes.toLocaleString()}
                </td>
                <td className="px-4 py-3.5 font-mono text-[13px] tabular-nums text-right text-status-airworthy">
                  {t.faaActiveCount.toLocaleString()}
                </td>
                <td className="px-4 py-3.5 font-mono text-[13px] tabular-nums text-right text-status-stored">
                  {t.openskyCount.toLocaleString()}
                </td>
                <td className="px-4 py-3.5 font-mono text-[13px] tabular-nums text-right text-on-surface-variant">
                  {t.deregCount.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
