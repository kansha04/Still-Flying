"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./ThemeToggle";

const NAV_ITEMS = [
  { href: "/", label: "Search", match: (p: string) => p === "/" },
  {
    href: "/types",
    label: "Type Registry",
    match: (p: string) => p.startsWith("/types") || p.startsWith("/airframes"),
  },
  {
    href: "/explorer",
    label: "Global Map",
    match: (p: string) => p.startsWith("/explorer"),
  },
  {
    href: "/about",
    label: "About",
    match: (p: string) => p.startsWith("/about"),
  },
];

export function AppHeader({ totalAirframes }: { totalAirframes: number }) {
  const pathname = usePathname();

  return (
    <header className="border-b border-outline-variant bg-surface-lowest sticky top-0 z-30">
      <div className="max-w-[1440px] mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        <Link
          href="/"
          className="flex items-center gap-2 sm:gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm shrink-0"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-on-surface"
          >
            <path
              d="M12 2L21 20H15.5L12 13L8.5 20H3L12 2Z"
              fill="currentColor"
            />
            <rect
              x="10.5"
              y="16"
              width="3"
              height="4"
              className="text-secondary"
              fill="currentColor"
            />
          </svg>
          <span className="font-display text-[15px] sm:text-[18px] font-medium tracking-tight text-on-surface">
            STILL-FLYING?
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="flex items-center gap-3 sm:gap-5 md:gap-8 h-full min-w-0 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`h-full inline-flex items-center whitespace-nowrap border-b-2 text-[13px] sm:text-[14px] font-medium tracking-[0.2px] transition-colors duration-120 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm ${
                  active
                    ? "border-secondary text-on-surface"
                    : "border-transparent text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-4 shrink-0">
          {totalAirframes > 0 && (
            <div className="hidden lg:flex items-center gap-2">
              <span
                className="w-1.5 h-1.5 rounded-full bg-status-airworthy"
                aria-hidden="true"
              />
              <span className="font-mono text-[12px] font-medium tabular-nums text-on-surface-variant">
                {totalAirframes.toLocaleString()} HULLS INDEXED
              </span>
            </div>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
