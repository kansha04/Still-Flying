# Still-Flying? — Web UI Design System & Plan

Design system and implementation plan for `web/` (Next.js App Router + TypeScript + Tailwind + Drizzle, read-only against PostgreSQL).

---

## 1. Aesthetic Direction: "Editorial Flight Archive"

Light-first archival reference style — think *Jane's* aircraft index / museum placard / crisp SaaS ledger rather than glowing dark radar gimmicks.

- **Theme:** Light-first default with optional dark mode toggle (via CSS variables in Tailwind).
- **Palette:**
  - Background `#F8FAFC` (`slate-50`), cards `#FFFFFF`, hairline borders `#E2E8F0` (`slate-200`).
  - Ink: `#0F172A` (`slate-900`), secondary `#475569`, muted `#64748B`.
  - Brand accent (Aviation Steel Blue): `#1D4ED8` (`blue-700`), hover `#1E40AF`, tint `#EFF6FF`.
- **Built-as `role` badges (static, solid outline, no status dots):**
  - `passenger`: `bg-sky-50 text-sky-800 border-sky-200`
  - `freighter`: `bg-amber-50 text-amber-800 border-amber-200`
  - `convertible`: `bg-indigo-50 text-indigo-800 border-indigo-200`
  - `combi`: `bg-teal-50 text-teal-800 border-teal-200`
  - `military`: `bg-stone-100 text-stone-700 border-stone-300`
  - `other`: `bg-zinc-100 text-zinc-700 border-zinc-200`
- **Registry / Source Confidence labels (pill with icon, visually separate from `role`):**
  - `FAA Active` (`faa_master` / `registered`): emerald + check-circle
  - `OpenSky Aug 2025` (`opensky` / `listed`): sky/blue + radio/database
  - `FAA Deregistered` (`faa_dereg` / `deregistered`): slate + archive
  - `Est. Current Status` *(Week 3 reserved)*: dashed violet border + sparkles/clock
- **Typography (`next/font/google`):**
  - Headings & UI: **Inter** (or **Plus Jakarta Sans** + **Inter**)
  - Codes & identifiers: **JetBrains Mono** (`tabular-nums`) strictly for `icao_type_code`, registrations, `icao24_hex`, and serial numbers.
- **Layout:** `max-w-6xl`, generous whitespace, 1px borders, hairline table dividers.

---

## 2. Recommended Stack

| Need | Choice | Why |
| --- | --- | --- |
| UI Primitives | **shadcn/ui** subset (`Button`, `Badge`, `Card`, `Input`, `Table`, `Tabs`, `Select`, `Separator`, `Tooltip`) | Tailwind-native, zero lock-in, code lives in `src/components/ui/`. |
| Icons | **`lucide-react`** | Standard with shadcn/ui. |
| Charts | **`recharts`** (horizontal bar for top operators/countries, stacked bar for role breakdown) | Lighter and simpler than Tremor. |
| Tables | Semantic `<Table>` + URL search params (`?role=&source=&q=&page=`) | Bookmarkable, fast, avoids premature TanStack Table complexity. |
| DB / ORM | **`drizzle-orm` + `postgres` (postgres-js)** | Type-safe, works with local Postgres and Supabase/Neon. |

**Skip:** Redux/Zustand, tRPC, Tremor, heavy animations, auth. Default to React Server Components; only search, filters, and charts use `'use client'`.

---

## 3. Core Pages

- **`/` — Home & Search:** Hero search across types/regs/hex/serial, summary strip (52 types, mapped count, operators, sources), filter pills (`All`, `Mapped`, `Mapping pending`), type cards.
- **`/types/[id]` — Aircraft Type Detail:**
  - Adaptive default tab: **Rare types (`<= 60` airframes)** open on individual `Airframes` list; **Common types (`> 60`)** open on `Overview` aggregates (top operators, countries, role breakdown, variants) with a paginated `Airframes` tab.
  - Render `YYYY-01-01` built dates as `YYYY` so FAA year-only rows don't look like fake Jan 1 birthdays.
- **`/airframes/[id]` — Airframe Detail & History:** Identifiers, privacy-annotated operator card (`Lock` icon on `"Privately owned, <State>"`), reserved dashed slot for Week 3 estimated status, chronological `status_events` timeline (`occurred_at DESC NULLS LAST, id DESC`).
- **`/about` — Methodology, Confidence & Attribution:** Hybrid matching explanation, Role vs. Status glossary, privacy policy, FAA + OpenSky attribution and known registry lag notes.

---

## 4. Data-Access Rules (Read-Only Drizzle)

- Python (`migrations/*.sql` + `pipeline/`) owns schema creation and writes. **Do not** run `drizzle-kit push` from `web/`.
- Use `DATABASE_URL` in `web/.env.local` (never read `database.ini` from Next.js) with a global singleton `postgres()` client in dev.
- Compute source flags per airframe with `EXISTS` / `bool_or(...)` or `array_agg(DISTINCT source)` so multi-event airframes don't multiply row counts.
- Link `/types/[id]` by numeric `id` (or slug) because some `icao_type_code` values are ranges/lists (`B701 / B703`, `DC81–DC87`).
- `aircraft_types` currently does not store `Units Built` or `First Flight` from the CSV — omit in Milestone 1 or add via a small SQL migration later.
- Server-side paginate common types (`LIMIT 50 OFFSET ...`).

---

## 5. Phased MVP Build Order

1. **Milestone 1 — Scaffold & Read-Only Foundation:** Init Next.js + Tailwind + Drizzle + shadcn/ui basics; wire `src/db/schema.ts` and `src/lib/format.ts`; ship layout shell + `/` listing all 52 types with live counts and `"Mapping pending"` badges.
2. **Milestone 2 — Search & Type Detail (`/types/[id]`):** URL-driven search (redirect exact reg/hex hits to `/airframes/[id]`); adaptive Rare vs. Common tabs, role/source filters, paginated table.
3. **Milestone 3 — Airframe History & Aggregates:** Build `/airframes/[id]` timeline + privacy-safe operator card; add 2 `recharts` charts + countries/variants tables on `/types/[id]` Overview.
4. **Milestone 4 — Methodology, Polish & Deploy:** Build `/about`, `loading.tsx`, `not-found.tsx`, dark-mode toggle, contrast/keyboard audit, `export const dynamic = 'force-dynamic'` where DB-backed, and verify `npm run build`.
