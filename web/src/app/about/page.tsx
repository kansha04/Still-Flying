import { getGlobalStats } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const stats = await getGlobalStats();

  return (
    <div className="max-w-4xl flex flex-col gap-10">
      <header className="flex flex-col gap-3 pb-6 border-b border-outline-variant">
        <span className="text-[12px] font-semibold uppercase tracking-[0.8px] text-secondary">
          Methodology &amp; Attribution
        </span>
        <h1 className="font-display text-[36px] md:text-[44px] font-medium leading-[1.1] tracking-[-0.02em] text-on-surface">
          Honest aviation provenance.
        </h1>
        <p className="text-[16px] leading-[24px] text-on-surface-variant">
          Still-Flying? tracks a curated index of 52 classic civil, military,
          and historic aircraft types using open registry datasets. Every number
          on this site comes directly from our PostgreSQL pipeline—no scraped
          paywalled databases and no fabricated flight logs.
        </p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-2">
          <h2 className="font-display text-[20px] font-medium text-on-surface">
            Hybrid Matching Pipeline
          </h2>
          <p className="text-[14px] leading-[21px] text-on-surface-variant">
            Raw registry strings vary wildly across sources. We combine{" "}
            <span className="font-mono text-on-surface">
              {stats.totalTypeMapRows.toLocaleString()}
            </span>{" "}
            exact normalized rows in <code className="font-mono">type_map</code>{" "}
            with anchored regex classifiers for Boeing customer codes and
            manufacturer-gated Douglas, BAe, and Lockheed families.
          </p>
        </article>

        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-2">
          <h2 className="font-display text-[20px] font-medium text-on-surface">
            Deduplication &amp; Reconciliation
          </h2>
          <p className="text-[14px] leading-[21px] text-on-surface-variant">
            Airframes are reconciled across FAA Active, FAA Deregistered, and
            OpenSky using a scoped{" "}
            <code className="font-mono">sn:type_id:serial</code> key. Scoping by
            aircraft type prevents cross-manufacturer serial collisions and
            keeps distinct hulls separate when N-numbers are reused after
            deregistration.
          </p>
        </article>

        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-2">
          <h2 className="font-display text-[20px] font-medium text-on-surface">
            Built-as Role vs. Current Status
          </h2>
          <p className="text-[14px] leading-[21px] text-on-surface-variant">
            A variant&apos;s <strong className="text-on-surface">role</strong>{" "}
            (passenger, freighter, convertible, combi, military) is static.
            Registry listings (<strong className="text-on-surface">FAA Active</strong>,{" "}
            <strong className="text-on-surface">OpenSky Listed</strong>,{" "}
            <strong className="text-on-surface">FAA Deregistered</strong>) lag
            real-world retirements (for example, KC-10As retired in 2024 still
            appear in OpenSky metadata).
          </p>
        </article>

        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-2">
          <h2 className="font-display text-[20px] font-medium text-on-surface">
            Privacy Protection
          </h2>
          <p className="text-[14px] leading-[21px] text-on-surface-variant">
            Private individuals&apos; names and mailing addresses from the FAA
            registry are never stored in our core tables or displayed in the UI.
            Individual owners appear only as{" "}
            <code className="font-mono">Privately owned, &lt;State&gt;</code>.
          </p>
        </article>
      </section>

      <section className="rounded border border-outline-variant bg-surface-lowest overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-low">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
            Data Sources &amp; Attribution
          </h2>
        </div>
        <div className="divide-y divide-outline-variant text-[14px]">
          <div className="p-5 flex flex-col gap-1">
            <div className="font-semibold text-on-surface">
              FAA Releasable Aircraft Registry
            </div>
            <p className="text-on-surface-variant">
              Public bulk datasets (<code className="font-mono">MASTER.txt</code>,{" "}
              <code className="font-mono">ACFTREF.txt</code>,{" "}
              <code className="font-mono">DEREG.txt</code>) published by the
              Federal Aviation Administration.
            </p>
          </div>
          <div className="p-5 flex flex-col gap-1">
            <div className="font-semibold text-on-surface">
              OpenSky Network Aircraft Metadata (August 2025 Snapshot)
            </div>
            <p className="text-on-surface-variant">
              Global ICAO24 aircraft database provided by the OpenSky Network
              for non-commercial research and educational use.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
