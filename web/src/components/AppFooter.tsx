import Link from "next/link";

export function AppFooter() {
  return (
    <footer className="border-t border-outline-variant bg-surface-lowest mt-16">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[12px] text-on-surface-variant">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono">
          <span>STILL-FLYING? · PRECISION AVIATION INDEX</span>
          <span className="text-outline">·</span>
          <span>SOURCES: FAA RELEASABLE REGISTRY &amp; OPENSKY AUG 2025</span>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <Link
            href="/about"
            className="hover:text-on-surface transition-colors duration-120"
          >
            Methodology &amp; Attribution
          </Link>
          <Link
            href="/types"
            className="hover:text-on-surface transition-colors duration-120"
          >
            52 Curated Types
          </Link>
          <a
            href="https://github.com/kansha04/Still-Flying"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-on-surface transition-colors duration-120"
          >
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
