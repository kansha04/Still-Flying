import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { getGlobalStats } from "@/lib/queries";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Methodology & Attribution",
  description:
    "How Still-Flying? reconciles FAA and OpenSky registries, estimates current operational status via curated overrides, ADS-B sightings, and registry heuristics, and protects private owner privacy.",
};

const NEW_ISSUE_URL = "https://github.com/kansha04/Still-Flying/issues/new";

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
          Still-Flying? tracks a curated index of{" "}
          <span className="font-mono text-on-surface tabular-nums">
            {stats.populatedTypes} of {stats.totalTypes}
          </span>{" "}
          classic civil, military, and historic aircraft types (
          <span className="font-mono text-on-surface tabular-nums">
            {stats.totalAirframes.toLocaleString()}
          </span>{" "}
          indexed airframes) using open registry datasets. Every number on this
          site comes directly from our PostgreSQL pipeline—no scraped paywalled
          databases and no fabricated flight logs.
        </p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <article className="p-6 rounded border border-outline-variant bg-surface-lowest flex flex-col gap-2">
          <h2 className="font-display text-[20px] font-medium text-on-surface">
            Hybrid Matching Pipeline
          </h2>
          <p className="text-[14px] leading-[21px] text-on-surface-variant">
            Raw registry strings vary wildly across sources. We combine{" "}
            <span className="font-mono text-on-surface tabular-nums">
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
            We keep three status dimensions strictly separate. A variant&apos;s
            factory <code className="font-mono text-on-surface">role</code>{" "}
            (passenger, freighter, convertible, combi, military) is static. Raw
            registry snapshots (
            <strong className="text-on-surface">FAA Active</strong>,{" "}
            <strong className="text-on-surface">OpenSky Listed</strong>,{" "}
            <strong className="text-on-surface">FAA Deregistered</strong>)
            reflect paperwork that frequently lags real-world events. Dynamic{" "}
            <code className="font-mono text-on-surface">estimated_status</code>{" "}
            synthesizes curated overrides, ADS-B sightings, and registry
            heuristics with explicit confidence tiers.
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

      {/* Estimated Current Use & Precedence */}
      <section className="rounded border border-outline-variant bg-surface-lowest overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant bg-surface-low flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
            Estimated Current Use &amp; Precedence
          </h2>
          <span className="font-mono text-[11px] text-on-surface-variant">
            pipeline/estimate_status.py
          </span>
        </div>

        <div className="p-6 flex flex-col gap-6">
          <p className="text-[14px] leading-[21px] text-on-surface-variant">
            Each airframe&apos;s{" "}
            <code className="font-mono text-on-surface">estimated_status</code>{" "}
            is evaluated top-down through four deterministic tiers. The first
            matching tier wins, recording both its provenance source and
            confidence level without mutating the airframe&apos;s static
            built-as <code className="font-mono text-on-surface">role</code>.
          </p>

          <ol className="flex flex-col gap-4">
            <li className="p-4 rounded border border-outline-variant bg-surface-low/40 flex gap-4">
              <span className="font-mono text-[13px] font-semibold text-secondary tabular-nums shrink-0 mt-0.5">
                01
              </span>
              <div className="flex flex-col gap-1 text-[14px] leading-[21px]">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-on-surface">
                    Curated Overrides
                  </h3>
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded-[2px] bg-surface-container text-on-surface">
                    curated_override
                  </code>
                </div>
                <p className="text-on-surface-variant">
                  <span className="font-mono text-on-surface tabular-nums">
                    {stats.totalStatusOverrides.toLocaleString()}
                  </span>{" "}
                  sourced rules checked from most specific to broadest scope (
                  <code className="font-mono text-on-surface">icao24_hex</code>{" "}
                  &rarr;{" "}
                  <code className="font-mono text-on-surface">
                    registration
                  </code>{" "}
                  &rarr;{" "}
                  <code className="font-mono text-on-surface">
                    type_variant
                  </code>{" "}
                  &rarr;{" "}
                  <code className="font-mono text-on-surface">type_code</code>),
                  each backed by public citations and effective dates.
                </p>
              </div>
            </li>

            <li className="p-4 rounded border border-outline-variant bg-surface-low/40 flex gap-4">
              <span className="font-mono text-[13px] font-semibold text-secondary tabular-nums shrink-0 mt-0.5">
                02
              </span>
              <div className="flex flex-col gap-1 text-[14px] leading-[21px]">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-on-surface">
                    OpenSky ADS-B Sightings
                  </h3>
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded-[2px] bg-surface-container text-on-surface">
                    opensky_adsb
                  </code>
                </div>
                <p className="text-on-surface-variant">
                  Transponder flights observed within the last 90 days promote
                  an airframe directly to{" "}
                  <span className="font-mono text-status-airworthy">
                    Active (High)
                  </span>
                  .
                </p>
              </div>
            </li>

            <li className="p-4 rounded border border-outline-variant bg-surface-low/40 flex gap-4">
              <span className="font-mono text-[13px] font-semibold text-secondary tabular-nums shrink-0 mt-0.5">
                03
              </span>
              <div className="flex flex-col gap-1 text-[14px] leading-[21px]">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-on-surface">
                    Museum &amp; Heritage Keywords
                  </h3>
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded-[2px] bg-surface-container text-on-surface">
                    registry_heuristic
                  </code>
                </div>
                <p className="text-on-surface-variant">
                  Conservative whole-word matching on operator/custodian names (
                  <code className="font-mono text-[12px] text-on-surface">
                    MUSEUM
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    COLLECTION
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    HERITAGE
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    MEMORIAL
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    PRESERVATION
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    HISTORIC
                  </code>
                  /
                  <code className="font-mono text-[12px] text-on-surface">
                    HISTORICAL
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    RESTORATION SOCIETY
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    AVIATION STEM
                  </code>
                  ,{" "}
                  <code className="font-mono text-[12px] text-on-surface">
                    WARBIRD FOUNDATION
                  </code>
                  ) &rarr;{" "}
                  <span className="font-mono text-on-surface">
                    Museum / Preserved (Medium)
                  </span>
                  .
                </p>
              </div>
            </li>

            <li className="p-4 rounded border border-outline-variant bg-surface-low/40 flex gap-4">
              <span className="font-mono text-[13px] font-semibold text-secondary tabular-nums shrink-0 mt-0.5">
                04
              </span>
              <div className="flex flex-col gap-2 text-[14px] leading-[21px]">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-on-surface">
                    FAA &amp; Cross-Source Heuristics
                  </h3>
                  <code className="font-mono text-[11px] px-1.5 py-0.5 rounded-[2px] bg-surface-container text-on-surface">
                    registry_heuristic
                  </code>
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[13px] text-on-surface-variant">
                  <li>
                    Revoked/canceled{" "}
                    <code className="font-mono text-on-surface">
                      status_code
                    </code>{" "}
                    (<code className="font-mono">9</code>/
                    <code className="font-mono">18</code>) &rarr;{" "}
                    <span className="font-mono text-on-surface">
                      Retired (High)
                    </span>
                  </li>
                  <li>
                    <code className="font-mono text-on-surface">
                      DEREG &gt; MASTER
                    </code>{" "}
                    supersession &rarr;{" "}
                    <span className="font-mono text-on-surface">
                      Retired (Medium)
                    </span>
                  </li>
                  <li>
                    Expired non-citizen cert (
                    <code className="font-mono text-on-surface">
                      status_code = N
                    </code>
                    ) &rarr;{" "}
                    <span className="font-mono text-on-surface">
                      Retired (Medium)
                    </span>
                  </li>
                  <li>
                    Dealer Certificate (
                    <code className="font-mono text-on-surface">
                      status_code = M
                    </code>
                    ) &rarr;{" "}
                    <span className="font-mono text-status-stored">
                      Stored (Medium)
                    </span>
                  </li>
                  <li>
                    <code className="font-mono text-on-surface">
                      FAA MASTER
                    </code>{" "}
                    missing{" "}
                    <code className="font-mono text-on-surface">
                      air_worth_date
                    </code>{" "}
                    &rarr;{" "}
                    <span className="font-mono text-on-surface">
                      Unknown (Low)
                    </span>
                  </li>
                  <li>
                    <code className="font-mono text-on-surface">
                      FAA MASTER
                    </code>{" "}
                    with airworthiness date &rarr;{" "}
                    <span className="font-mono text-status-airworthy">
                      Active (Medium)
                    </span>
                  </li>
                  <li>
                    <code className="font-mono text-on-surface">OpenSky</code>{" "}
                    metadata only &rarr;{" "}
                    <span className="font-mono text-on-surface">
                      Unknown (Low)
                    </span>
                  </li>
                  <li>
                    <code className="font-mono text-on-surface">FAA DEREG</code>{" "}
                    only &rarr;{" "}
                    <span className="font-mono text-on-surface">
                      Retired (Medium)
                    </span>
                  </li>
                </ul>
              </div>
            </li>
          </ol>

          {/* Real-World Registry Lag Examples */}
          <div className="p-5 rounded border border-dashed border-outline-variant bg-surface-low/60 flex flex-col gap-3">
            <h3 className="text-[12px] font-semibold uppercase tracking-[0.8px] text-on-surface-variant">
              Real-World Registry Lag Examples
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px] leading-[20px]">
              <div className="flex flex-col gap-1">
                <div className="font-semibold text-on-surface">
                  USAF KC-10A Extender
                </div>
                <p className="text-on-surface-variant">
                  Retired by the USAF in September 2024; 10 ex-USAF hulls were
                  acquired from AMARG by Omega Air and remain in non-flyable
                  storage. Handled via a{" "}
                  <code className="font-mono text-on-surface">
                    type_variant=KC-10A
                  </code>{" "}
                  retirement rule plus per-tail{" "}
                  <code className="font-mono text-status-stored">stored</code>{" "}
                  overrides.
                </p>
              </div>
              <div className="flex flex-col gap-1">
                <div className="font-semibold text-on-surface">
                  Ex-RAF Vickers VC10
                </div>
                <p className="text-on-surface-variant">
                  Four civil N-registered ex-RAF hulls (
                  <code className="font-mono text-on-surface">N147ZA</code>,{" "}
                  <code className="font-mono text-on-surface">N148ZA</code>,{" "}
                  <code className="font-mono text-on-surface">N150ZA</code>,{" "}
                  <code className="font-mono text-on-surface">N241ZD</code>)
                  still carry FAA certificates valid through 2029 even though
                  three were scrapped between 2021 and 2023 and one is preserved
                  at Brooklands Museum.
                </p>
              </div>
            </div>
          </div>
        </div>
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
              OpenSky Network Aircraft Metadata &amp; Live ADS-B Telemetry
            </div>
            <p className="text-on-surface-variant">
              Global ICAO24 aircraft database (August 2025 metadata snapshot)
              and optional live ADS-B flight queries via{" "}
              <code className="font-mono text-on-surface">
                /api/flights/aircraft
              </code>{" "}
              provided by the OpenSky Network for non-commercial research and
              educational use.
            </p>
          </div>
          <div className="p-5 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-on-surface">
                Curated Status Overrides (
                <code className="font-mono text-[13px] font-normal">
                  status_overrides
                </code>
                )
              </div>
              <span className="font-mono text-[12px] text-on-surface-variant tabular-nums">
                {stats.totalStatusOverrides.toLocaleString()} sourced rules
              </span>
            </div>
            <p className="text-on-surface-variant">
              Hand-verified corrections backed solely by public citations
              (official retirement notices, museum records, public news, and
              open registries—never scraped paywalled databases). Spot an
              outdated entry?{" "}
              <a
                href={NEW_ISSUE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-on-surface underline decoration-outline-variant underline-offset-4 hover:decoration-primary transition-colors duration-120"
              >
                <span>Report stale status on GitHub</span>
                <ExternalLink
                  className="w-3.5 h-3.5 shrink-0"
                  aria-hidden="true"
                />
              </a>
              .
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
