import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { AppFooter } from "@/components/AppFooter";
import { getGlobalStats } from "@/lib/queries";

const jost = localFont({
  src: "./fonts/jost-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-jost",
});

const radioCanada = localFont({
  src: "./fonts/radio-canada-big-latin.woff2",
  weight: "400 700",
  style: "normal",
  display: "swap",
  variable: "--font-radio-canada",
});

const redHatMono = localFont({
  src: "./fonts/red-hat-mono-latin.woff2",
  weight: "300 700",
  style: "normal",
  display: "swap",
  variable: "--font-red-hat-mono",
});

const SITE_TITLE = "Still-Flying? — Precision Aviation Index";
const SITE_DESCRIPTION =
  "Registry-backed archive tracking 52 classic civil, military, and historic aircraft types across FAA and OpenSky data.";

export const metadata: Metadata = {
  title: {
    default: SITE_TITLE,
    template: "%s | Still-Flying?",
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "Still-Flying?",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

// Prevent flash of wrong theme before hydration
const THEME_INIT_SCRIPT = `
(function() {
  try {
    var saved = localStorage.getItem('sf-theme');
    if (saved === 'dark' || (!saved && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let totalAirframes = 0;
  try {
    const stats = await getGlobalStats();
    totalAirframes = stats.totalAirframes;
  } catch {
    totalAirframes = 0;
  }

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${jost.variable} ${radioCanada.variable} ${redHatMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen flex flex-col bg-surface text-on-surface font-body antialiased selection:bg-secondary/20">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded focus:bg-primary focus:text-on-primary focus:text-[13px] focus:font-medium"
        >
          Skip to main content
        </a>
        <AppHeader totalAirframes={totalAirframes} />
        <main
          id="main-content"
          className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-10"
        >
          {children}
        </main>
        <AppFooter />
      </body>
    </html>
  );
}
