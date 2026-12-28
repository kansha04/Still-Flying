import type { Metadata } from "next";
import { Jost, Radio_Canada_Big, Red_Hat_Mono } from "next/font/google";
import "./globals.css";
import { AppHeader } from "@/components/AppHeader";
import { AppFooter } from "@/components/AppFooter";
import { getGlobalStats } from "@/lib/queries";

const jost = Jost({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jost",
});

const radioCanada = Radio_Canada_Big({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-radio-canada",
});

const redHatMono = Red_Hat_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-red-hat-mono",
});

export const metadata: Metadata = {
  title: "Still-Flying? — Precision Aviation Index",
  description:
    "Registry-backed archive tracking 52 classic civil, military, and historic aircraft types across FAA and OpenSky data.",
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
        <AppHeader totalAirframes={totalAirframes} />
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 md:px-8 py-10">
          {children}
        </main>
        <AppFooter />
      </body>
    </html>
  );
}
